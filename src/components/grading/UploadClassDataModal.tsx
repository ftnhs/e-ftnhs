import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import type {
  AcademicTerm,
  ClassRecord,
  CurriculumType,
  Learner,
  Profile,
  Section,
  Subject,
} from "../../types";
import {
  detectAndParseClassFile,
  type ECRParseResult,
} from "../../services/ecrParserService";
import {
  assignOptimalECRLearners,
  importECRToClass,
  inferCurriculumFromECR,
  matchSubjectFromMetadata,
  matchTeacherFromMetadata,
  resolveBestSectionForECR,
  type ECRLearnerMatchInfo,
} from "../../services/classImportService";
import { fetchLearnersBySection } from "../../services/classManagementService";
import {
  getDescriptorBadgeClass,
  getSF9PerformanceDescriptor,
  inferCurriculumAndUnits,
  isOldShsCurriculum,
} from "../../services/transmutationEngine";
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";

interface UploadClassDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTerm: AcademicTerm | null;
  syTerms: AcademicTerm[];
  currentUser: Profile;
  isPrivileged: boolean;
  sections: Section[];
  subjects: Subject[];
  facultyList: Profile[];
  defaultSectionId?: string;
  onImportComplete: (summary: {
    message: string;
    primaryRecord: ClassRecord | null;
  }) => Promise<void> | void;
}

interface QueuedECRItem {
  id: string;
  kind: "ecr";
  fileName: string;
  ecr: ECRParseResult;
  sectionId: string;
  subjectId: string;
  teacherId: string;
  curriculumType: CurriculumType;
  unitsPerTerm: number;
  selectedTerms: Array<1 | 2 | 3>;
  previewTerm: 1 | 2 | 3;
  includeEnrolledSectionLearners: boolean;
  connectSectionSubject: boolean;
}

type QueuedImportItem = QueuedECRItem;

const CURRICULUM_OPTIONS: Array<{ value: CurriculumType; label: string }> = [
  { value: "MATATAG JHS", label: "JHS MATATAG Core (20/50/30)" },
  { value: "MATATAG JHS Skill-Based", label: "JHS MATATAG MAPEH/TLE (20/60/20)" },
  { value: "SSHS Core", label: "SSHS Core (20/50/30)" },
  { value: "SSHS Academic Elective", label: "SSHS Academic Elective (20/50/30)" },
  { value: "SSHS Field Exposure", label: "SSHS Field Exposure (15/70/15)" },
  { value: "SSHS Arts Sports Health", label: "SSHS Arts, Sports & Health (20/60/20)" },
  { value: "SSHS Research Design", label: "SSHS Research & Design (40/60/0)" },
  { value: "SSHS TechPro Elective", label: "SSHS TechPro Elective (15/65/20)" },
  { value: "SSHS Work Immersion", label: "SSHS Work Immersion (20/80/0)" },
  { value: "Old SHS Core", label: "Old SHS Core — Gr. 12 (25/50/25)" },
  { value: "Old SHS Applied", label: "Old SHS Applied — Gr. 12 (25/45/30)" },
  { value: "Old SHS Specialized", label: "Old SHS Specialized — Gr. 12 (25/45/30)" },
  { value: "Old SHS TVL", label: "Old SHS TVL — Gr. 12 (20/60/20)" },
  { value: "Old SHS Immersion", label: "Old SHS Immersion / Research — Gr. 12 (35/40/25)" },
];

export const UploadClassDataModal: React.FC<UploadClassDataModalProps> = ({
  isOpen,
  onClose,
  activeTerm,
  syTerms,
  currentUser,
  isPrivileged,
  sections,
  subjects,
  facultyList,
  defaultSectionId,
  onImportComplete,
}) => {
  const [queuedItems, setQueuedItems] = useState<QueuedImportItem[]>([]);
  const [activeItemId, setActiveItemId] = useState<string>("");
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [parsingFileName, setParsingFileName] = useState<string>("");
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sectionLearners, setSectionLearners] = useState<Learner[]>([]);
  const [isLoadingRoster, setIsLoadingRoster] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeItem =
    queuedItems.find((item) => item.id === activeItemId) || queuedItems[0] || null;
  const activeSectionId = activeItem?.sectionId || "";

  useEffect(() => {
    if (!isOpen || !activeSectionId) {
      setSectionLearners([]);
      return;
    }
    let cancelled = false;
    setIsLoadingRoster(true);
    fetchLearnersBySection(activeSectionId)
      .then((rows) => {
        if (!cancelled) {
          setSectionLearners(
            rows.filter(
              (l) =>
                l.enrollment_status === "Enrolled" ||
                l.enrollment_status === "Transferred In"
            )
          );
        }
      })
      .catch(() => {
        if (!cancelled) setSectionLearners([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingRoster(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeSectionId]);

  const previewTermSheet = useMemo(() => {
    if (!activeItem) return null;
    return (
      activeItem.ecr.terms.find((t) => t.termNumber === activeItem.previewTerm) ||
      activeItem.ecr.terms[0] ||
      null
    );
  }, [activeItem]);

  const aiMatchMap = useMemo(() => {
    if (!previewTermSheet || sectionLearners.length === 0) {
      return new Map<number, ECRLearnerMatchInfo>();
    }
    return assignOptimalECRLearners(previewTermSheet.students, sectionLearners);
  }, [previewTermSheet, sectionLearners]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isImporting) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isImporting, onClose]);

  const buildQueuedItem = useCallback(
    async (file: File): Promise<QueuedImportItem> => {
      const parseWithTimeout = async () => {
        // Yield briefly so the "Analyzing..." UI state renders cleanly before XLSX CPU parsing
        await new Promise((resolve) => setTimeout(resolve, 25));
        let timerId: ReturnType<typeof setTimeout> | undefined;
        try {
          return await Promise.race([
            detectAndParseClassFile(file),
            new Promise<never>((_, reject) => {
              timerId = setTimeout(() => {
                reject(
                  new Error(
                    `Timed out analyzing "${file.name}". If the workbook is currently open in Excel or synced via OneDrive, close Excel or save a local copy and try again.`
                  )
                );
              }, 20000);
            }),
          ]);
        } finally {
          if (timerId !== undefined) clearTimeout(timerId);
        }
      };

      const parsed = await parseWithTimeout();
      const id = `${file.name}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      if (parsed.kind !== "ecr") {
        throw new Error(
          `Only E-Class Record (.xlsx, .xls, .xlsm) files are accepted in Subject E-Class Record. "${file.name}" was detected as DepEd SF1 — to enroll students from SF1, use Class Management → Bulk Import / Paste.`
        );
      }

      if (parsed.ecr.terms.length === 0 && parsed.ecr.roster.length === 0) {
        throw new Error(
          `"${file.name}" does not appear to contain DepEd E-Class Record Term sheets or learner grades.`
        );
      }

      const ecr = parsed.ecr;
      const resolvedSection = await resolveBestSectionForECR(
        sections,
        ecr,
        defaultSectionId
      );
      const matchedSec =
        resolvedSection.section ||
        sections.find((s) => s.id === defaultSectionId) ||
        sections[0];

      const matchedSub =
        matchSubjectFromMetadata(
          subjects,
          ecr.metadata.subjectName,
          matchedSec?.grade_level || ecr.metadata.gradeLevel
        ) ||
        subjects.find((s) => s.grade_level === (matchedSec?.grade_level || ecr.metadata.gradeLevel)) ||
        subjects[0];

      const matchedTeacher = matchTeacherFromMetadata(facultyList, ecr.metadata.teacherName);
      const teacherId = isPrivileged
        ? matchedTeacher?.id || currentUser.id
        : currentUser.id;

      const inferredCurriculum = inferCurriculumFromECR(
        ecr,
        matchedSec,
        matchedSub,
        activeTerm?.school_year
      );

      const units =
        ecr.metadata.unitsPerTerm ||
        (matchedSub && matchedSec
          ? inferCurriculumAndUnits(
              matchedSec.grade_level,
              matchedSub,
              matchedSec,
              activeTerm?.school_year
            ).units
          : 1);

      const gradedTerms = ecr.terms
        .filter((t) => t.hasScores)
        .map((t) => t.termNumber);
      const defaultSelectedTerms: Array<1 | 2 | 3> =
        gradedTerms.length > 0
          ? gradedTerms
          : ecr.terms[0]
            ? [ecr.terms[0].termNumber]
            : [activeTerm?.term_number || 1];

      return {
        id,
        kind: "ecr",
        fileName: file.name,
        ecr,
        sectionId: matchedSec?.id || "",
        subjectId: matchedSub?.id || "",
        teacherId,
        curriculumType: inferredCurriculum,
        unitsPerTerm: units,
        selectedTerms: defaultSelectedTerms,
        previewTerm: defaultSelectedTerms[0] || 1,
        includeEnrolledSectionLearners: true,
        connectSectionSubject: true,
      };
    },
    [
      sections,
      subjects,
      facultyList,
      defaultSectionId,
      isPrivileged,
      currentUser.id,
      activeTerm,
    ]
  );

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setIsParsing(true);
    setParsingFileName(files[0]?.name || "");
    setErrorMessage(null);

    try {
      const nextItems: QueuedImportItem[] = [];
      for (const f of files) {
        setParsingFileName(f.name);
        const item = await buildQueuedItem(f);
        nextItems.push(item);
      }

      setQueuedItems((prev) => [...prev, ...nextItems]);
      if (nextItems[0]) {
        setActiveItemId(nextItems[0].id);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Unable to parse the selected file. Please check that it is a valid DepEd E-Class Record (.xlsx, .xls, .xlsm).";
      setErrorMessage(msg);
    } finally {
      setIsParsing(false);
      setParsingFileName("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const updateItem = (id: string, updater: (prev: QueuedImportItem) => QueuedImportItem) => {
    setQueuedItems((prev) => prev.map((item) => (item.id === id ? updater(item) : item)));
  };

  const removeItem = (id: string) => {
    setQueuedItems((prev) => {
      const remaining = prev.filter((item) => item.id !== id);
      if (activeItemId === id) {
        setActiveItemId(remaining[0]?.id || "");
      }
      return remaining;
    });
  };

  const handleImportAll = async () => {
    if (queuedItems.length === 0) return;
    setIsImporting(true);
    setErrorMessage(null);

    try {
      let primaryRecord: ClassRecord | null = null;
      const summaryParts: string[] = [];

      for (const item of queuedItems) {
        const targetSection = sections.find((s) => s.id === item.sectionId);
        if (!targetSection) {
          throw new Error(`Please select a target Grade & Section for "${item.fileName}".`);
        }

        const targetSubject = subjects.find((s) => s.id === item.subjectId);
        if (!targetSubject) {
          throw new Error(`Please select a target Subject for "${item.fileName}".`);
        }
        if (item.selectedTerms.length === 0) {
          throw new Error(`Select at least one Term (Term 1–3) to import for "${item.fileName}".`);
        }

        const res = await importECRToClass({
          ecr: item.ecr,
          targetSection,
          targetSubject,
          targetTeacherId: item.teacherId || currentUser.id,
          curriculumType: item.curriculumType,
          unitsPerTerm: item.unitsPerTerm,
          selectedTermNumbers: item.selectedTerms,
          preferredTermNumber: item.selectedTerms.includes(item.previewTerm)
            ? item.previewTerm
            : item.selectedTerms[0],
          syTerms,
          currentUser,
          isPrivileged,
          syncLearnersToMasterlist: false,
          includeEnrolledSectionLearners: item.includeEnrolledSectionLearners,
          connectSectionSubject: item.connectSectionSubject,
        });

        if (res.primaryRecord && !primaryRecord) {
          primaryRecord = res.primaryRecord;
        }
        const notes: string[] = [];
        if (res.deduplicatedCount > 0) {
          notes.push(`merged ${res.deduplicatedCount} duplicate row(s)`);
        }
        if (res.skippedUnmatchedNames.length > 0) {
          notes.push(
            `skipped ${res.skippedUnmatchedNames.length} not enrolled in Class Management (${res.skippedUnmatchedNames.slice(0, 3).join("; ")}${res.skippedUnmatchedNames.length > 3 ? "..." : ""})`
          );
        }
        summaryParts.push(
          `${targetSubject.subject_name} (Gr. ${targetSection.grade_level}-${targetSection.section_name}): Terms ${res.importedTerms.join(", ")} • ${res.studentsProcessed} learners${notes.length > 0 ? ` (${notes.join(", ")})` : ""}`
        );
      }

      const finalMsg =
        summaryParts.length === 1
          ? `Auto-filled ${summaryParts[0]}`
          : `Auto-filled ${summaryParts.length} class files: ${summaryParts.join(" | ")}`;

      setQueuedItems([]);
      setActiveItemId("");
      await onImportComplete({ message: finalMsg, primaryRecord });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to import uploaded class file.";
      setErrorMessage(msg);
    } finally {
      setIsImporting(false);
    }
  };

  if (!isOpen) return null;

  const activeSection = activeItem
    ? sections.find((s) => s.id === activeItem.sectionId) || null
    : null;
  const canManageActiveSection = Boolean(
    activeSection &&
      (currentUser.role === "Super Admin" ||
        (currentUser.role === "Adviser" && activeSection.adviser_id === currentUser.id))
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-class-data-title"
    >
      <div className="bg-white border border-sand-200 rounded-3xl w-full max-w-5xl p-6 shadow-2xl space-y-5 my-6 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-sand-200 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#0F3D2E] text-white flex items-center justify-center shadow-xs shrink-0">
              <FileSpreadsheet className="w-5 h-5 text-sand-200" />
            </div>
            <div>
              <h2
                id="upload-class-data-title"
                className="text-lg font-bold text-cyprus-900 font-display"
              >
                Upload Current E-Class Record
              </h2>
              <p className="text-xs text-sand-700">
                Upload your DepEd E-Class Record (.xlsx / .xls / .xlsm) to automatically migrate grades, weights, and sync with enrolled learners in this class.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isImporting}
            aria-label="Close upload dialog"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-sand-600 hover:text-cyprus-900 hover:bg-sand-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto space-y-4 pr-1 flex-1">
          {errorMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-crimson-50 border border-crimson-200 text-crimson-900 text-xs flex items-center gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-crimson-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Drag & Drop / File Picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                handleFilesSelected(e.dataTransfer.files);
              }
            }}
            className={`border-2 border-dashed rounded-2xl p-5 text-center transition-colors ${
              isDragging
                ? "border-[#0F3D2E] bg-emerald-50/70"
                : "border-sand-300 bg-[#FAF8F5] hover:border-cyprus-700"
            }`}
          >
            <input
              ref={fileInputRef}
              id="class-data-file-input"
              type="file"
              multiple
              accept=".xlsx,.xls,.xlsm"
              disabled={isParsing || isImporting}
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleFilesSelected(e.target.files);
                }
              }}
              className="sr-only"
            />
            <div className="flex flex-col items-center gap-2">
              <div className="w-10 h-10 rounded-full bg-white border border-sand-200 flex items-center justify-center text-crimson-600 shadow-2xs">
                <Upload className="w-5 h-5" />
              </div>
              <label
                htmlFor="class-data-file-input"
                className="text-xs font-bold text-cyprus-900 cursor-pointer hover:underline"
              >
                {isParsing
                  ? `Analyzing ${parsingFileName ? `"${parsingFileName}"` : "E-Class Record sheets, headers, and scores"}...`
                  : "Drop your current E-Class Record (.xlsx, .xls, .xlsm) here"}
              </label>
              <button
                type="button"
                disabled={isParsing || isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-1.5 rounded-xl bg-white border border-sand-300 hover:bg-sand-100 text-xs font-semibold text-cyprus-900 shadow-2xs cursor-pointer disabled:opacity-50"
              >
                Choose File(s)
              </button>
              <div className="text-[11px] text-sand-600 flex flex-wrap items-center justify-center gap-3">
                <span>Supports multiple files at once</span>
                <span>•</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  CWE-1236 Formula Sanitization Active
                </span>
              </div>
            </div>
          </div>

          {/* File Tabs if multiple files queued */}
          {queuedItems.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {queuedItems.map((item) => {
                const isSelected = activeItem?.id === item.id;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center gap-1.5 rounded-xl border text-xs transition-colors ${
                      isSelected
                        ? "bg-[#0F3D2E] text-white border-[#0F3D2E]"
                        : "bg-sand-50 text-cyprus-900 border-sand-300 hover:bg-sand-100"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveItemId(item.id)}
                      className="px-3 py-2 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <span
                        className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                          isSelected
                            ? "bg-white/20 text-white"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        ECR
                      </span>
                      <span className="truncate max-w-[200px]">{item.fileName}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label={`Remove ${item.fileName}`}
                      className={`p-1.5 mr-1 rounded-lg cursor-pointer ${
                        isSelected
                          ? "hover:bg-white/20 text-white/80"
                          : "hover:bg-sand-200 text-sand-600"
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Active Item Configuration & Preview */}
          {activeItem && (
            <div className="space-y-4 border border-sand-200 rounded-2xl p-4 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-sand-200">
                <div className="flex items-center gap-2 text-xs text-teal-900 bg-teal-50 border border-teal-200 px-3 py-1.5 rounded-xl">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>
                    Detected: <strong>{activeItem.ecr.detectedFormat}</strong> •{" "}
                    {activeItem.ecr.roster.length} learners •{" "}
                    {activeItem.ecr.terms.length} term sheet(s)
                  </span>
                </div>
                {activeItem.ecr.metadata.teacherName && (
                  <span className="text-[11px] text-sand-700">
                    File Teacher: <strong>{activeItem.ecr.metadata.teacherName}</strong>
                  </span>
                )}
              </div>

              {activeItem.ecr.warnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                  {activeItem.ecr.warnings.join(" ")}
                </div>
              )}

              {/* Mapping Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label
                    htmlFor={`ecr-sec-${activeItem.id}`}
                    className="block text-[11px] font-semibold text-cyprus-900 mb-1"
                  >
                    Target Grade &amp; Section
                    {activeItem.ecr.metadata.sectionName && (
                      <span className="ml-1 font-normal text-sand-600">
                        (File: Gr.{activeItem.ecr.metadata.gradeLevel || "?"} {activeItem.ecr.metadata.sectionName})
                      </span>
                    )}
                  </label>
                  <select
                    id={`ecr-sec-${activeItem.id}`}
                    value={activeItem.sectionId}
                    onChange={(e) => {
                      const nextSecId = e.target.value;
                      const nextSec = sections.find((s) => s.id === nextSecId);
                      const nextSub = subjects.find((s) => s.id === activeItem.subjectId);
                      const nextCurr = inferCurriculumFromECR(
                        activeItem.ecr,
                        nextSec,
                        nextSub,
                        activeTerm?.school_year
                      );
                      updateItem(activeItem.id, (prev) =>
                        prev.kind === "ecr"
                          ? { ...prev, sectionId: nextSecId, curriculumType: nextCurr }
                          : prev
                      );
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-sand-300 bg-white text-xs text-cyprus-900"
                  >
                    {sections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        Grade {sec.grade_level} - {sec.section_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={`ecr-sub-${activeItem.id}`}
                    className="block text-[11px] font-semibold text-cyprus-900 mb-1"
                  >
                    Target Subject
                  </label>
                  <select
                    id={`ecr-sub-${activeItem.id}`}
                    value={activeItem.subjectId}
                    onChange={(e) => {
                      const nextSubId = e.target.value;
                      const nextSub = subjects.find((s) => s.id === nextSubId);
                      const nextCurr = inferCurriculumFromECR(
                        activeItem.ecr,
                        activeSection,
                        nextSub,
                        activeTerm?.school_year
                      );
                      updateItem(activeItem.id, (prev) =>
                        prev.kind === "ecr"
                          ? { ...prev, subjectId: nextSubId, curriculumType: nextCurr }
                          : prev
                      );
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-sand-300 bg-white text-xs text-cyprus-900"
                  >
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        Gr.{sub.grade_level} • {sub.subject_name} ({sub.subject_code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={`ecr-curr-${activeItem.id}`}
                    className="block text-[11px] font-semibold text-cyprus-900 mb-1"
                  >
                    Curriculum Standard
                  </label>
                  <select
                    id={`ecr-curr-${activeItem.id}`}
                    value={activeItem.curriculumType}
                    onChange={(e) =>
                      updateItem(activeItem.id, (prev) =>
                        prev.kind === "ecr"
                          ? { ...prev, curriculumType: e.target.value as CurriculumType }
                          : prev
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-sand-300 bg-white text-xs text-cyprus-900"
                  >
                    {CURRICULUM_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={`ecr-teacher-${activeItem.id}`}
                    className="block text-[11px] font-semibold text-cyprus-900 mb-1"
                  >
                    Subject Teacher
                  </label>
                  {isPrivileged ? (
                    <select
                      id={`ecr-teacher-${activeItem.id}`}
                      value={activeItem.teacherId}
                      onChange={(e) =>
                        updateItem(activeItem.id, (prev) =>
                          prev.kind === "ecr" ? { ...prev, teacherId: e.target.value } : prev
                        )
                      }
                      className="w-full px-3 py-2 rounded-xl border border-sand-300 bg-white text-xs text-cyprus-900"
                    >
                      {facultyList.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.full_name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={`ecr-teacher-${activeItem.id}`}
                      type="text"
                      readOnly
                      value={currentUser.full_name}
                      className="w-full px-3 py-2 rounded-xl border border-sand-200 bg-sand-50 text-xs font-semibold text-cyprus-900"
                    />
                  )}
                </div>
              </div>

              {/* Terms to Import */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-cyprus-900 uppercase tracking-wide">
                  Detected Term Sheets to Import
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {activeItem.ecr.terms.map((t) => {
                    const checked = activeItem.selectedTerms.includes(t.termNumber);
                    const isPreviewing = activeItem.previewTerm === t.termNumber;
                    return (
                      <div
                        key={t.termNumber}
                        className={`rounded-xl border p-3 text-xs transition-colors ${
                          checked
                            ? "border-[#0F3D2E] bg-emerald-50/40"
                            : "border-sand-200 bg-sand-50/50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2 font-bold text-cyprus-900 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const isChecked = e.target.checked;
                                updateItem(activeItem.id, (prev) => {
                                  if (prev.kind !== "ecr") return prev;
                                  const next = isChecked
                                    ? Array.from(new Set([...prev.selectedTerms, t.termNumber])).sort()
                                    : prev.selectedTerms.filter((n) => n !== t.termNumber);
                                  return {
                                    ...prev,
                                    selectedTerms: next as Array<1 | 2 | 3>,
                                  };
                                });
                              }}
                              className="rounded border-sand-300 text-[#0F3D2E]"
                            />
                            <span>Term {t.termNumber}</span>
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              updateItem(activeItem.id, (prev) =>
                                prev.kind === "ecr" ? { ...prev, previewTerm: t.termNumber } : prev
                              )
                            }
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                              isPreviewing
                                ? "bg-cyprus-900 text-white"
                                : "bg-white border border-sand-300 text-sand-700 hover:bg-sand-100"
                            }`}
                          >
                            {isPreviewing ? "Viewing" : "Preview"}
                          </button>
                        </div>
                        <div className="mt-1.5 text-[11px] text-sand-700">
                          {t.hasScores ? (
                            <>
                              WW: {t.wwMaxScores.length} ({Math.round(t.wwWeight * 100)}%) • PT:{" "}
                              {t.ptMaxScores.length} ({Math.round(t.ptWeight * 100)}%) • EX:{" "}
                              {Math.round(t.qaWeight * 100)}%
                            </>
                          ) : (
                            <span className="italic text-sand-600">
                              Roster only (no scores entered yet)
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Class Management Sync Options */}
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap gap-4 text-xs text-cyprus-900">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeItem.includeEnrolledSectionLearners}
                      onChange={(e) =>
                        updateItem(activeItem.id, (prev) => ({
                          ...prev,
                          includeEnrolledSectionLearners: e.target.checked,
                        }))
                      }
                      className="rounded border-sand-300 text-[#0F3D2E]"
                    />
                    <span>
                      Include all already-enrolled learners in Grade {activeSection?.grade_level} - {activeSection?.section_name} in this ECR
                    </span>
                  </label>
                  {canManageActiveSection && (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeItem.connectSectionSubject}
                        onChange={(e) =>
                          updateItem(activeItem.id, (prev) => ({
                            ...prev,
                            connectSectionSubject: e.target.checked,
                          }))
                        }
                        className="rounded border-sand-300 text-[#0F3D2E]"
                      />
                      <span>Connect Subject &amp; Teacher in Class Management</span>
                    </label>
                  )}
                </div>
                {!canManageActiveSection && (
                  <div className="text-[11px] text-sand-600 bg-sand-50 border border-sand-200 rounded-xl px-3 py-2">
                    Enrolling new learners is done via SF1 in Class Management. Your Subject E-Class Record scores are saved directly and linked to the section&apos;s already-enrolled learners.
                  </div>
                )}
              </div>

              {/* AI-Assisted Match & Preview Table for Active Term */}
              {(() => {
                if (!previewTermSheet) return null;
                const parsedCount = previewTermSheet.students.length;
                const matchedCount = aiMatchMap.size;
                const aiFuzzyCount = Array.from(aiMatchMap.values()).filter(
                  (m) => m.matchReason === "ai-fuzzy"
                ).length;
                const unmatchedCount =
                  sectionLearners.length > 0 ? Math.max(0, parsedCount - matchedCount) : 0;

                return (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-[11px]">
                      <div className="flex items-center gap-2 text-cyprus-900 font-semibold">
                        <Sparkles className="w-3.5 h-3.5 text-crimson-600 shrink-0" />
                        <span>
                          AI-Assisted Auto-Fill &amp; Roster Alignment:{" "}
                          {isLoadingRoster ? (
                            "Checking enrolled class roster..."
                          ) : sectionLearners.length > 0 ? (
                            <>
                              <strong>{matchedCount}</strong> / {parsedCount} uploaded rows
                              matched to enrolled learners
                              {aiFuzzyCount > 0 ? ` (${aiFuzzyCount} fuzzy/initial resolved)` : ""}
                            </>
                          ) : (
                            `${parsedCount} uploaded learners ready (no enrolled roster in section yet)`
                          )}
                        </span>
                      </div>
                      {sectionLearners.length > 0 && unmatchedCount > 0 && (
                        <span className="text-amber-700 font-semibold">
                          {unmatchedCount} row{unmatchedCount > 1 ? "s" : ""} unmatched
                        </span>
                      )}
                    </div>

                    <div className="border border-sand-200 rounded-xl overflow-x-auto max-h-60">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead className="bg-sand-100 sticky top-0 border-b border-sand-200 font-bold text-cyprus-900">
                          <tr>
                            <th className="py-2 px-2.5">#</th>
                            <th className="py-2 px-2.5 sticky left-0 bg-sand-100 z-10 border-r border-sand-200">
                              Uploaded ECR Name
                            </th>
                            <th className="py-2 px-2.5 whitespace-nowrap">
                              Matched Class Learner (AI)
                            </th>
                            <th className="py-2 px-2.5">Sex</th>
                            <th className="py-2 px-2.5 text-center">WW Total</th>
                            <th className="py-2 px-2.5 text-center">PT Total</th>
                            <th className="py-2 px-2.5 text-center">ST 1</th>
                            <th className="py-2 px-2.5 text-center">ST 2</th>
                            <th className="py-2 px-2.5 text-center">TE</th>
                            <th className="py-2 px-2.5 text-center">EX PS</th>
                            <th className="py-2 px-2.5 text-center">Initial Grade</th>
                            <th className="py-2 px-2.5 text-center">Term Grade</th>
                            <th className="py-2 px-2.5 text-center">Descriptor</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-sand-200">
                          {previewTermSheet.students.map((st, idx) => {
                            const wwTot = st.wwScores.reduce((a, b) => a + b, 0);
                            const ptTot = st.ptScores.reduce((a, b) => a + b, 0);
                            const descriptor = getSF9PerformanceDescriptor(
                              st.computedTransmutedGrade,
                              isOldShsCurriculum(activeItem.curriculumType)
                            ).descriptor;
                            const aiMatch = aiMatchMap.get(idx);
                            return (
                              <tr key={`${st.fullName}-${idx}`} className="group hover:bg-sand-50">
                                <td className="py-1.5 px-2.5 font-mono text-sand-600">{idx + 1}</td>
                                <td className="py-1.5 px-2.5 font-semibold text-cyprus-900 sticky left-0 bg-white group-hover:bg-sand-50 z-10 whitespace-nowrap border-r border-sand-200">
                                  {st.fullName}
                                </td>
                                <td className="py-1.5 px-2.5 whitespace-nowrap">
                                  {sectionLearners.length === 0 ? (
                                    <span className="text-sand-500 italic">New from file</span>
                                  ) : aiMatch ? (
                                    <div className="flex flex-col">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-cyprus-900 font-medium">
                                          {aiMatch.learner.full_name}
                                        </span>
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                            aiMatch.matchReason === "lrn"
                                              ? "bg-emerald-100 text-emerald-800"
                                              : aiMatch.matchReason === "exact"
                                                ? "bg-cyprus-100 text-cyprus-800"
                                                : "bg-amber-100 text-amber-800"
                                          }`}
                                        >
                                          {aiMatch.matchReason === "lrn"
                                            ? "LRN"
                                            : aiMatch.matchReason === "exact"
                                              ? "Exact"
                                              : `AI ${Math.round(aiMatch.score * 100)}%`}
                                        </span>
                                      </div>
                                      {aiMatch.learner.lrn && (
                                        <span className="text-[10px] font-mono text-sand-500">
                                          LRN: {aiMatch.learner.lrn}
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-semibold">
                                      Unmatched
                                    </span>
                                  )}
                                </td>
                                <td className="py-1.5 px-2.5">{st.gender === "Male" ? "M" : "F"}</td>
                                <td className="py-1.5 px-2.5 text-center font-mono">{wwTot}</td>
                                <td className="py-1.5 px-2.5 text-center font-mono">{ptTot}</td>
                                <td className="py-1.5 px-2.5 text-center font-mono">
                                  {st.exBreakdown?.st1 ?? "—"}
                                </td>
                                <td className="py-1.5 px-2.5 text-center font-mono">
                                  {st.exBreakdown?.st2 ?? "—"}
                                </td>
                                <td className="py-1.5 px-2.5 text-center font-mono">
                                  {st.exBreakdown?.te ?? "—"}
                                </td>
                                <td className="py-1.5 px-2.5 text-center font-mono">
                                  {st.qaScore.toFixed(2)}
                                </td>
                                <td className="py-1.5 px-2.5 text-center font-mono">
                                  {st.computedInitialGrade.toFixed(2)}
                                </td>
                                <td className="py-1.5 px-2.5 text-center font-mono font-bold text-cyprus-950">
                                  {st.computedTransmutedGrade}
                                </td>
                                <td className="py-1.5 px-2.5 text-center">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${getDescriptorBadgeClass(
                                      st.computedTransmutedGrade
                                    )}`}
                                  >
                                    {descriptor}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-sand-200 flex items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-sand-600">
            {queuedItems.length > 0
              ? `${queuedItems.length} file${queuedItems.length > 1 ? "s" : ""} ready to auto-fill`
              : "Upload an E-Class Record (.xlsx, .xls, .xlsm) to preview detected details"}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isImporting}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold border border-sand-300 text-sand-800 hover:bg-sand-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImportAll}
              disabled={isImporting || isParsing || queuedItems.length === 0}
              className="px-5 py-2.5 rounded-xl text-xs font-bold bg-crimson-600 hover:bg-crimson-700 disabled:opacity-50 text-white shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {isImporting
                  ? "Auto-Filling Class Details..."
                  : `Auto-Fill & Save${queuedItems.length > 1 ? ` (${queuedItems.length} Files)` : ""}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

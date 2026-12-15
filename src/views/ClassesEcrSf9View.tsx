import React, { useState, useEffect, useCallback, useMemo, useRef } from"react";
import { useAuth } from"../context/AuthContext";
import { supabase } from"../lib/supabase";
import {
  fetchClassRecords,
  fetchClassRecordDetails,
  updateStudentGradeRecord,
  updateClassRecordHpsAndRecalculate,
  initializeClassRecordData,
  syncEnrolledLearnersToClassRecord,
  updateClassRecordStatus,
} from"../services/classRecordService";
import {
  computeExamBreakdown,
  computeStudentRowGrades,
  EXAM_SUBWEIGHTS,
  getDepEdStandardExamHps,
  getDescriptorBadgeClass,
  getSF9PerformanceDescriptor,
  isOldShsCurriculum,
} from "../services/transmutationEngine";
import {
  fetchTeacherAssignedClassSubjects,
  fetchSchoolTermsAndFaculty,
  type AssignedClassSubjectItem,
} from "../services/classManagementService";
import { schoolReferenceService } from "../services/schoolReferenceService";
import type {
  ClassRecord,
  StudentGrade,
  Subject,
  Section,
  AcademicTerm,
  CurriculumType,
  Profile,
} from"../types";
import { PageHeader } from"../components/common/PageHeader";
import { CreateClassRecordModal } from"../components/grading/CreateClassRecordModal";
import { ClassManagementPanel } from "../components/grading/ClassManagementPanel";
import { ConsolidatedSF9Panel } from "../components/grading/ConsolidatedSF9Panel";
import { UploadClassDataModal } from "../components/grading/UploadClassDataModal";
import {
  FileSpreadsheet,
  PlusCircle,
  RefreshCw,
  Users,
  Award,
  BookOpen,
  Upload,
  Plus,
  Minus,
  RotateCcw,
  AlertTriangle,
  Lock,
  Unlock,
} from"lucide-react";

function formatCurriculumLabel(type: CurriculumType): string {
  const map: Record<CurriculumType, string> = {
    "MATATAG JHS": "JHS MATATAG",
    "MATATAG JHS Skill-Based": "JHS MATATAG (MAPEH/TLE)",
    "SHS Core": "Old SHS Core",
    "SHS Academic": "Old SHS Academic",
    "SHS TVL": "Old SHS TVL",
    "SSHS Core": "SSHS Core (Gr. 11)",
    "SSHS Academic Elective": "SSHS Academic Elective (Gr. 11)",
    "SSHS Field Exposure": "SSHS Field Exposure / Apprenticeship (Gr. 11)",
    "SSHS Arts Sports Health": "SSHS Arts, Sports & Health (Gr. 11)",
    "SSHS Research Design": "SSHS Research & Design (Gr. 11)",
    "SSHS TechPro Elective": "SSHS TechPro Elective (Gr. 11)",
    "SSHS Work Immersion": "SSHS Work Immersion (Gr. 11)",
    "Old SHS Core": "Old SHS Core (Gr. 12)",
    "Old SHS Applied": "Old SHS Applied (Gr. 12)",
    "Old SHS Specialized": "Old SHS Specialized (Gr. 12)",
    "Old SHS TVL": "Old SHS TVL (Gr. 12)",
    "Old SHS Immersion": "Old SHS Immersion (Gr. 12)",
  };
  return map[type] ?? type;
}

export const ClassesEcrSf9View: React.FC = () => {
  const { profile, isAdmin, isSchoolHead } = useAuth();
  const isPrivileged = isAdmin || isSchoolHead;

  const [activeTab, setActiveTab] = useState<"ecr" | "classes" | "sf9">("ecr");
  const [records, setRecords] = useState<ClassRecord[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<ClassRecord | null>(null);
  const [grades, setGrades] = useState<StudentGrade[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeTermNumber, setActiveTermNumber] = useState<1 | 2 | 3>(1);

  // Aux catalogs & Class Management integration
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [allSySections, setAllSySections] = useState<Section[]>([]);
  const [facultyList, setFacultyList] = useState<Profile[]>([]);
  const [assignedLoadsByTerm, setAssignedLoadsByTerm] = useState<
    Record<1 | 2 | 3, AssignedClassSubjectItem[]>
  >({ 1: [], 2: [], 3: [] });
  const [activeTerm, setActiveTerm] = useState<AcademicTerm | null>(null);
  const [syTerms, setSyTerms] = useState<AcademicTerm[]>([]);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState<number>(0);
  const scoreSaveTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const hpsSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingGradesRef = useRef<Record<string, StudentGrade>>({});
  const latestRecordRef = useRef<ClassRecord | null>(null);

  useEffect(() => {
    latestRecordRef.current = selectedRecord;
  }, [selectedRecord]);

  // Modals & prefill state
  const [isCreateRecordOpen, setIsCreateRecordOpen] = useState<boolean>(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);
  const [isInitializeConfirmOpen, setIsInitializeConfirmOpen] = useState<boolean>(false);
  const [isInitializingEcr, setIsInitializingEcr] = useState<boolean>(false);
  const [isUnlockConfirmOpen, setIsUnlockConfirmOpen] = useState<boolean>(false);
  const [isUpdatingLock, setIsUpdatingLock] = useState<boolean>(false);
  const [createPrefill, setCreatePrefill] = useState<{
    subjectId?: string;
    sectionId?: string;
    curriculumType?: CurriculumType;
  }>({});

  const recalculateGradeRows = useCallback(
    (record: ClassRecord, rows: StudentGrade[]): StudentGrade[] => {
      const exMaxScores = record.ex_max_scores ?? [0, 0, 0];
      const effectiveQaMax = record.qa_weight > 0 ? record.qa_max_score || 100 : 0;

      return rows
        .map((g) => {
          const paddedWW = record.ww_max_scores.map((_, idx) => Number(g.ww_scores[idx]) || 0);
          const paddedPT = record.pt_max_scores.map((_, idx) => Number(g.pt_scores[idx]) || 0);
          const stEx = [
            Number(g.ex_scores?.[0]) || 0,
            Number(g.ex_scores?.[1]) || 0,
            Number(g.ex_scores?.[2]) || 0,
          ];
          const calc = computeStudentRowGrades(
            paddedWW,
            paddedPT,
            g.qa_score,
            record.ww_max_scores,
            record.pt_max_scores,
            effectiveQaMax,
            record.ww_weight,
            record.pt_weight,
            record.qa_weight,
            stEx,
            exMaxScores
          );
          const nextQaScore =
            calc.examBreakdown && (exMaxScores.some((m) => m > 0) || stEx.some((s) => s > 0))
              ? calc.examBreakdown.exPS
              : g.qa_score;

          return {
            ...g,
            ww_scores: paddedWW,
            pt_scores: paddedPT,
            ex_scores: stEx,
            qa_score: nextQaScore,
            ww_total: calc.wwTotal,
            ww_percentage_score: calc.wwPS,
            ww_weighted_score: calc.wwWS,
            pt_total: calc.ptTotal,
            pt_percentage_score: calc.ptPS,
            pt_weighted_score: calc.ptWS,
            qa_percentage_score: calc.qaPS,
            qa_weighted_score: calc.qaWS,
            initial_grade: calc.initialGrade,
            transmuted_grade: calc.transmutedGrade,
            remarks: calc.remarks,
          };
        })
        .sort((a, b) =>
          (a.student_name || "")
            .trim()
            .localeCompare((b.student_name || "").trim(), undefined, {
              sensitivity: "base",
            })
        );
    },
    []
  );

  const loadDetailedRecordWithEnrolledRoster = useCallback(
    async (recordId: string, fallbackRecord?: ClassRecord) => {
      if (fallbackRecord) {
        if (profile?.id && fallbackRecord.teacher_id !== profile.id) {
          setSyncNotice("Only the assigned subject teacher can view and edit this Subject E-Class Record.");
          setTimeout(() => setSyncNotice(null), 4000);
          return;
        }
        latestRecordRef.current = fallbackRecord;
        setSelectedRecord(fallbackRecord);
        setActiveTermNumber(fallbackRecord.term_number);
      }
      const detailed = await fetchClassRecordDetails(recordId);
      const target = detailed || fallbackRecord || null;
      if (!target) return;
      if (profile?.id && target.teacher_id !== profile.id) {
        setSyncNotice("Only the assigned subject teacher can view and edit this Subject E-Class Record.");
        setTimeout(() => setSyncNotice(null), 4000);
        return;
      }
      latestRecordRef.current = target;
      setSelectedRecord(target);
      setActiveTermNumber(target.term_number);
      if (detailed && profile?.id && detailed.teacher_id === profile.id) {
        try {
          const syncRes = await syncEnrolledLearnersToClassRecord(detailed);
          setGrades(recalculateGradeRows(target, syncRes.grades));
          return;
        } catch (syncErr) {
          console.error("Auto-sync enrolled learners failed:", syncErr);
        }
      }
      setGrades(recalculateGradeRows(target, detailed?.grades || []));
    },
    [profile?.id, recalculateGradeRows]
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data: termData } = await supabase
        .from("academic_terms")
        .select("*")
        .eq("is_active", true)
        .single();

      let allSyTerms: AcademicTerm[] = [];
      if (termData) {
        setActiveTerm(termData);
        setActiveTermNumber(termData.term_number as 1 | 2 | 3);
        const { data: syTermsData } = await supabase
          .from("academic_terms")
          .select("*")
          .eq("school_year", termData.school_year)
          .order("term_number", { ascending: true });
        allSyTerms = (syTermsData || [termData]) as AcademicTerm[];
        setSyTerms(allSyTerms);
      }

      const syTermIds = allSyTerms.map((t) => t.id);
      let sectionsQuery = supabase.from("sections").select("*").order("grade_level").order("section_name");
      if (syTermIds.length > 0) {
        sectionsQuery = sectionsQuery.in("term_id", syTermIds);
      } else if (termData?.id) {
        sectionsQuery = sectionsQuery.eq("term_id", termData.id);
      }

      const effectiveTermNum = (termData?.term_number as 1 | 2 | 3) || 1;
      const [subjectsRes, termSubjectMeta, sectionsRes, recordsList, metaRes, ...perTermLoads] =
        await Promise.all([
          supabase.from("subjects_catalog").select("*").order("subject_name"),
          termData?.id
            ? schoolReferenceService.fetchTermSubjectIds(termData.id)
            : Promise.resolve({ subjectIds: [], tableMissing: true }),
          sectionsQuery,
          // Strictly filter Subject ECR records by the signed-in subject teacher
          profile?.id
            ? fetchClassRecords(
                syTermIds.length > 0 ? syTermIds : termData?.id,
                profile.id
              )
            : Promise.resolve([]),
          fetchSchoolTermsAndFaculty(),
          ...([1, 2, 3] as const).map((tNum) => {
            const matchedTerm = allSyTerms.find((t) => t.term_number === tNum);
            if (!profile?.id || !matchedTerm?.id) {
              return Promise.resolve([] as AssignedClassSubjectItem[]);
            }
            return fetchTeacherAssignedClassSubjects(
              profile.id,
              matchedTerm.id,
              tNum,
              matchedTerm.school_year
            );
          }),
        ]);

      if (subjectsRes.data) {
        const allSubs = subjectsRes.data as Subject[];
        const termSubSet = new Set(termSubjectMeta.subjectIds);
        setSubjects(
          !termSubjectMeta.tableMissing && termSubSet.size > 0
            ? allSubs.filter((s) => termSubSet.has(s.id))
            : allSubs
        );
      }
      if (sectionsRes.data) {
        const allSecs = sectionsRes.data as Section[];
        setAllSySections(allSecs);
        const activeSecs = termData?.id
          ? allSecs.filter((s) => s.term_id === termData.id)
          : allSecs;
        setSections(activeSecs.length > 0 ? activeSecs : allSecs);
      }
      setFacultyList(metaRes.faculty);
      setAssignedLoadsByTerm({
        1: perTermLoads[0] || [],
        2: perTermLoads[1] || [],
        3: perTermLoads[2] || [],
      });
      setRecords(recordsList);

      const initialTermRecords = recordsList.filter(
        (r) => (r.term_number || 1) === effectiveTermNum
      );
      if (initialTermRecords.length > 0) {
        const first = initialTermRecords[0];
        if (first) {
          await loadDetailedRecordWithEnrolledRoster(first.id, first);
        }
      } else {
        setSelectedRecord(null);
        setGrades([]);
      }
    } catch (err) {
      console.error("Error loading class records:", err);
    } finally {
      setIsLoading(false);
    }
  }, [profile?.id, loadDetailedRecordWithEnrolledRoster]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedTerm = useMemo(
    () => syTerms.find((t) => t.term_number === activeTermNumber) || activeTerm,
    [syTerms, activeTermNumber, activeTerm]
  );

  const currentTermSections = useMemo(() => {
    if (!selectedTerm?.id || allSySections.length === 0) return sections;
    const list = allSySections.filter((s) => s.term_id === selectedTerm.id);
    return list.length > 0 ? list : sections;
  }, [selectedTerm?.id, allSySections, sections]);

  const currentTermRecords = useMemo(() => {
    return records.filter(
      (r) =>
        (r.term_number || 1) === activeTermNumber &&
        (!profile?.id || r.teacher_id === profile.id)
    );
  }, [records, activeTermNumber, profile?.id]);

  const assignedLoads = useMemo(() => {
    const baseLoads = assignedLoadsByTerm[activeTermNumber] || [];
    const expanded: AssignedClassSubjectItem[] = [];

    for (const item of baseLoads) {
      const subText = `${item.subject.subject_code} ${item.subject.subject_name}`;
      const isJhsMapeh =
        item.section.grade_level <= 10 &&
        /\bmapeh\b/i.test(subText) &&
        !/music|arts|physical|health/i.test(subText);

      if (isJhsMapeh) {
        const grade = item.section.grade_level;
        const maSub = subjects.find(
          (s) =>
            s.grade_level === grade &&
            (/^ma-\d+/i.test(s.subject_code.trim()) ||
              /\bmusic\s*(?:and|&)\s*arts\b/i.test(s.subject_name))
        );
        const pehSub = subjects.find(
          (s) =>
            s.grade_level === grade &&
            (/^peh-\d+/i.test(s.subject_code.trim()) ||
              /\bphysical education\s*(?:and|&)\s*health\b/i.test(s.subject_name))
        );

        if (maSub || pehSub) {
          for (const compSub of [maSub, pehSub]) {
            if (!compSub) continue;
            const matchingCR = currentTermRecords.find(
              (r) =>
                r.subject_id === compSub.id &&
                r.section?.grade_level === item.section.grade_level &&
                r.section?.section_name?.trim().toLowerCase() ===
                  item.section.section_name.trim().toLowerCase()
            );
            expanded.push({
              ...item,
              subject: compSub,
              curriculumType: "MATATAG JHS Skill-Based",
              existingRecordId: matchingCR?.id,
            });
          }
          continue;
        }
      }

      const matchingCR =
        (item.existingRecordId
          ? currentTermRecords.find((r) => r.id === item.existingRecordId)
          : undefined) ||
        currentTermRecords.find(
          (r) =>
            r.subject_id === item.subject.id &&
            r.section?.grade_level === item.section.grade_level &&
            r.section?.section_name?.trim().toLowerCase() ===
              item.section.section_name.trim().toLowerCase()
        );
      expanded.push(
        matchingCR
          ? { ...item, existingRecordId: matchingCR.id }
          : { ...item, existingRecordId: undefined }
      );
    }

    return expanded;
  }, [assignedLoadsByTerm, activeTermNumber, currentTermRecords, subjects]);

  const isRecordOwner = Boolean(
    selectedRecord && profile?.id && selectedRecord.teacher_id === profile.id
  );
  const isLocked = selectedRecord?.status === "Locked";
  const canToggleLock = Boolean(
    selectedRecord && (isRecordOwner || profile?.role === "Super Admin")
  );
  const canEditActiveRecord = Boolean(isRecordOwner && !isLocked);

  const handleSelectTerm = async (targetTerm: 1 | 2 | 3) => {
    setActiveTermNumber(targetTerm);
    const termRecords = records.filter(
      (r) =>
        (r.term_number || 1) === targetTerm &&
        (!profile?.id || r.teacher_id === profile.id)
    );
    const matchingSameClass = selectedRecord
      ? termRecords.find(
          (r) =>
            r.subject_id === selectedRecord.subject_id &&
            r.section?.grade_level === selectedRecord.section?.grade_level &&
            r.section?.section_name === selectedRecord.section?.section_name
        )
      : undefined;
    const nextRecord = matchingSameClass || termRecords[0] || null;
    if (nextRecord) {
      await loadDetailedRecordWithEnrolledRoster(nextRecord.id, nextRecord);
    } else {
      setSelectedRecord(null);
      setGrades([]);
    }
  };

  const handleSelectRecord = async (record: ClassRecord) => {
    await loadDetailedRecordWithEnrolledRoster(record.id, record);
  };

  const handleSyncLearnersToActiveECR = async () => {
    if (!selectedRecord || selectedRecord.teacher_id !== profile?.id || selectedRecord.status === "Locked") return;
    const res = await syncEnrolledLearnersToClassRecord(selectedRecord);
    setGrades(recalculateGradeRows(selectedRecord, res.grades));
    setSyncNotice(
      res.addedCount > 0
        ? `Synced ${res.addedCount} enrolled learners from Class Management into this E-Class Record.`
        : "All enrolled learners in this section are already in this E-Class Record."
    );
    setTimeout(() => setSyncNotice(null), 4000);
  };

  const handleOpenOrCreateForLoad = async (item: AssignedClassSubjectItem) => {
    if (item.existingRecordId) {
      const existing = records.find((r) => r.id === item.existingRecordId);
      await loadDetailedRecordWithEnrolledRoster(item.existingRecordId, existing);
      setActiveTab("ecr");
      return;
    }
    setCreatePrefill({
      sectionId: item.section.id,
      subjectId: item.subject.id,
      curriculumType: item.curriculumType,
    });
    setActiveTab("ecr");
    setIsCreateRecordOpen(true);
  };

  const handleScoreChange = (
    gradeId: string,
    field: "ww" | "pt" | "ex",
    index: number,
    value: number
  ) => {
    if (!selectedRecord || selectedRecord.teacher_id !== profile?.id || selectedRecord.status === "Locked") return;
    const safeVal = Math.max(0, Number.isFinite(value) ? value : 0);
    const exMaxScores = selectedRecord.ex_max_scores ?? [0, 0, 0];
    const effectiveQaMax = selectedRecord.qa_weight > 0 ? selectedRecord.qa_max_score || 100 : 0;

    setGrades((prev) =>
      prev.map((g) => {
        if (g.id !== gradeId) return g;
        const newWW = [...g.ww_scores];
        const newPT = [...g.pt_scores];
        const newEX = [
          Number(g.ex_scores?.[0]) || 0,
          Number(g.ex_scores?.[1]) || 0,
          Number(g.ex_scores?.[2]) || 0,
        ];

        if (field === "ww") newWW[index] = safeVal;
        if (field === "pt") newPT[index] = safeVal;
        if (field === "ex") newEX[index] = safeVal;

        const calc = computeStudentRowGrades(
          newWW,
          newPT,
          g.qa_score,
          selectedRecord.ww_max_scores,
          selectedRecord.pt_max_scores,
          effectiveQaMax,
          selectedRecord.ww_weight,
          selectedRecord.pt_weight,
          selectedRecord.qa_weight,
          newEX,
          exMaxScores
        );

        const nextQaScore =
          calc.examBreakdown && (exMaxScores.some((m) => m > 0) || newEX.some((s) => s > 0))
            ? calc.examBreakdown.exPS
            : g.qa_score;

        const updated: StudentGrade = {
          ...g,
          ww_scores: newWW,
          pt_scores: newPT,
          ex_scores: newEX,
          qa_score: nextQaScore,
          ww_total: calc.wwTotal,
          ww_percentage_score: calc.wwPS,
          ww_weighted_score: calc.wwWS,
          pt_total: calc.ptTotal,
          pt_percentage_score: calc.ptPS,
          pt_weighted_score: calc.ptWS,
          qa_percentage_score: calc.qaPS,
          qa_weighted_score: calc.qaWS,
          initial_grade: calc.initialGrade,
          transmuted_grade: calc.transmutedGrade,
          remarks: calc.remarks,
        };
        pendingGradesRef.current[gradeId] = updated;
        return updated;
      })
    );

    if (scoreSaveTimersRef.current[gradeId]) {
      clearTimeout(scoreSaveTimersRef.current[gradeId]);
    }
    const recordSnapshot = selectedRecord;
    scoreSaveTimersRef.current[gradeId] = setTimeout(() => {
      const latest = pendingGradesRef.current[gradeId];
      if (!latest) return;
      const activeRec =
        latestRecordRef.current && latestRecordRef.current.id === recordSnapshot.id
          ? latestRecordRef.current
          : recordSnapshot;
      void updateStudentGradeRecord(
        gradeId,
        activeRec,
        latest.ww_scores,
        latest.pt_scores,
        latest.qa_score,
        latest.ex_scores,
        { learnerId: latest.learner_id, studentName: latest.student_name }
      );
    }, 300);
  };

  const applyRecalculatedHpsUpdate = (
    nextWwMax: number[],
    nextPtMax: number[],
    nextExMax: number[],
    immediate = false
  ) => {
    if (!selectedRecord || selectedRecord.teacher_id !== profile?.id || selectedRecord.status === "Locked") return;
    const effectiveQaMax = selectedRecord.qa_weight > 0 ? 100 : 0;

    const nextRecord: ClassRecord = {
      ...selectedRecord,
      ww_max_scores: nextWwMax,
      pt_max_scores: nextPtMax,
      ex_max_scores: nextExMax,
      qa_max_score: effectiveQaMax,
    };

    const nextGrades: StudentGrade[] = recalculateGradeRows(nextRecord, grades);

    latestRecordRef.current = nextRecord;
    setSelectedRecord(nextRecord);
    setRecords((prev) => prev.map((r) => (r.id === nextRecord.id ? nextRecord : r)));
    setGrades(nextGrades);

    if (hpsSaveTimerRef.current) {
      clearTimeout(hpsSaveTimerRef.current);
    }
    const persist = () => {
      void updateClassRecordHpsAndRecalculate(
        nextRecord,
        nextWwMax,
        nextPtMax,
        nextExMax,
        nextGrades
      );
    };
    if (immediate) {
      persist();
    } else {
      hpsSaveTimerRef.current = setTimeout(persist, 350);
    }
  };

  const handleHpsChange = (component: "ww" | "pt" | "ex", index: number, value: number) => {
    if (!selectedRecord || selectedRecord.teacher_id !== profile?.id || selectedRecord.status === "Locked") return;
    const safeVal = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
    const nextWw = [...selectedRecord.ww_max_scores];
    const nextPt = [...selectedRecord.pt_max_scores];
    const currEx = selectedRecord.ex_max_scores ?? [0, 0, 0];
    const nextEx = [Number(currEx[0]) || 0, Number(currEx[1]) || 0, Number(currEx[2]) || 0];

    if (component === "ww") nextWw[index] = safeVal;
    if (component === "pt") nextPt[index] = safeVal;
    if (component === "ex") nextEx[index] = safeVal;

    applyRecalculatedHpsUpdate(nextWw, nextPt, nextEx, false);
  };

  const handleAdjustTaskCount = (component: "ww" | "pt", delta: 1 | -1) => {
    if (!selectedRecord || selectedRecord.teacher_id !== profile?.id || selectedRecord.status === "Locked") return;
    const nextWw = [...selectedRecord.ww_max_scores];
    const nextPt = [...selectedRecord.pt_max_scores];
    const currEx = selectedRecord.ex_max_scores ?? [0, 0, 0];
    const nextEx = [Number(currEx[0]) || 0, Number(currEx[1]) || 0, Number(currEx[2]) || 0];

    if (component === "ww") {
      if (delta === 1 && nextWw.length < 10) nextWw.push(0);
      else if (delta === -1 && nextWw.length > 3) nextWw.pop();
      else return;
    } else {
      if (delta === 1 && nextPt.length < 10) nextPt.push(0);
      else if (delta === -1 && nextPt.length > 2) nextPt.pop();
      else return;
    }

    applyRecalculatedHpsUpdate(nextWw, nextPt, nextEx, true);
  };

  const handleApplyDepEdExamHps = () => {
    if (!selectedRecord || selectedRecord.teacher_id !== profile?.id || selectedRecord.status === "Locked") return;
    const std = getDepEdStandardExamHps(
      selectedRecord.section?.grade_level,
      selectedRecord.curriculum_type
    );
    applyRecalculatedHpsUpdate(
      [...selectedRecord.ww_max_scores],
      [...selectedRecord.pt_max_scores],
      [std.st1Max, std.st2Max, std.teMax],
      true
    );
    setSyncNotice(
      `Applied DepEd standard exam HPS (${std.st1Max} / ${std.st2Max} / ${std.teMax}) for ${std.isShs ? "SHS" : "JHS"}.`
    );
    setTimeout(() => setSyncNotice(null), 3500);
  };

  const handleRecordCreated = (newRecord: ClassRecord) => {
    setRecords((prev) => [newRecord, ...prev]);
    setSelectedRecord(newRecord);
    setGrades(newRecord.grades || []);
    setActiveTermNumber(newRecord.term_number);
  };

  const handleConfirmInitializeEcr = async () => {
    if (!selectedRecord || selectedRecord.teacher_id !== profile?.id || selectedRecord.status === "Locked") return;

    // Cancel any pending debounced score/HPS saves so stale values cannot overwrite the reset
    Object.values(scoreSaveTimersRef.current).forEach((t) => clearTimeout(t));
    scoreSaveTimersRef.current = {};
    pendingGradesRef.current = {};
    if (hpsSaveTimerRef.current) {
      clearTimeout(hpsSaveTimerRef.current);
      hpsSaveTimerRef.current = null;
    }

    setIsInitializingEcr(true);
    try {
      const res = await initializeClassRecordData(selectedRecord);
      if (!res.success) {
        setSyncNotice(res.error || "Failed to initialize E-Class Record data.");
        setTimeout(() => setSyncNotice(null), 5000);
        return;
      }
      setSelectedRecord(res.record);
      setRecords((prev) => prev.map((r) => (r.id === res.record.id ? res.record : r)));
      setGrades(res.grades);
      setIsInitializeConfirmOpen(false);
      setSyncNotice(
        `Initialized E-Class Record data for ${res.record.subject?.subject_name || "Subject"} (Term ${res.record.term_number}). All current scores and HPS were cleared while keeping enrolled learners.`
      );
      setTimeout(() => setSyncNotice(null), 5000);
    } finally {
      setIsInitializingEcr(false);
    }
  };

  // Group by Gender (always sorted alphabetically A-Z by learner name)
  const maleStudents = useMemo(() => {
    return grades
      .filter((g) => g.gender === "Male")
      .sort((a, b) =>
        (a.student_name || "")
          .trim()
          .localeCompare((b.student_name || "").trim(), undefined, {
            sensitivity: "base",
          })
      );
  }, [grades]);

  const femaleStudents = useMemo(() => {
    return grades
      .filter((g) => g.gender === "Female")
      .sort((a, b) =>
        (a.student_name || "")
          .trim()
          .localeCompare((b.student_name || "").trim(), undefined, {
            sensitivity: "base",
          })
      );
  }, [grades]);

  const handleToggleRecordLock = async (nextStatus: "Locked" | "Active") => {
    if (!selectedRecord || !canToggleLock) return;
    setIsUpdatingLock(true);
    try {
      const res = await updateClassRecordStatus(selectedRecord.id, nextStatus);
      if (!res.success) {
        setSyncNotice(res.error || "Failed to update E-Class Record lock status.");
        setTimeout(() => setSyncNotice(null), 5000);
        return;
      }
      const updatedRecord: ClassRecord = { ...selectedRecord, status: nextStatus };
      latestRecordRef.current = updatedRecord;
      setSelectedRecord(updatedRecord);
      setRecords((prev) =>
        prev.map((r) => (r.id === updatedRecord.id ? { ...r, status: nextStatus } : r))
      );
      setIsUnlockConfirmOpen(false);
      setSyncNotice(
        nextStatus === "Locked"
          ? `Term ${selectedRecord.term_number} E-Class Record is now LOCKED. Scores are protected against accidental changes.`
          : `Term ${selectedRecord.term_number} E-Class Record is now UNLOCKED for editing.`
      );
      setTimeout(() => setSyncNotice(null), 4500);
    } finally {
      setIsUpdatingLock(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 print:p-0 print:max-w-none">
      <div className="print:hidden space-y-4">
        <PageHeader
          title="Classes, E-Class Record & SF9"
          onRefresh={loadData}
          isRefreshing={isLoading}
          extraActions={
            activeTab === "ecr" ? (
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-crimson-600 hover:bg-crimson-700 text-white text-sm font-medium whitespace-nowrap transition-colors cursor-pointer shadow-xs"
              >
                <Upload className="w-4 h-4" />
                <span>Upload Current ECR</span>
              </button>
            ) : undefined
          }
          primaryAction={
            activeTab === "ecr"
              ? {
                  label: "New Class Record",
                  icon: <PlusCircle className="w-4 h-4" />,
                  onClick: () => {
                    setCreatePrefill({});
                    setIsCreateRecordOpen(true);
                  },
                }
              : undefined
          }
        />

        {/* Module Navigation Tabs */}
        <div className="border-b border-[#E3DDD1]">
          <nav className="flex items-center gap-6 overflow-x-auto" aria-label="Grading and Class Management Sections">
            <button
              type="button"
              onClick={() => setActiveTab("ecr")}
              className={`py-3 px-1 border-b-2 text-sm font-medium flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === "ecr"
                  ? "border-[#0F3D2E] text-[#0F3D2E] font-semibold"
                  : "border-transparent text-[#5C6660] hover:text-[#1C2420]"
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Subject E-Class Record</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("classes")}
              className={`py-3 px-1 border-b-2 text-sm font-medium flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === "classes"
                  ? "border-[#0F3D2E] text-[#0F3D2E] font-semibold"
                  : "border-transparent text-[#5C6660] hover:text-[#1C2420]"
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>Class Management (Advisers, Learners &amp; Subjects)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("sf9")}
              className={`py-3 px-1 border-b-2 text-sm font-medium flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === "sf9"
                  ? "border-[#0F3D2E] text-[#0F3D2E] font-semibold"
                  : "border-transparent text-[#5C6660] hover:text-[#1C2420]"
              }`}
            >
              <Award className="w-4 h-4 shrink-0" />
              <span>Class Summary &amp; SF9</span>
            </button>
          </nav>
        </div>
      </div>

      {syncNotice && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium"
        >
          {syncNotice}
        </div>
      )}

      {activeTab === "classes" && profile && (
        <ClassManagementPanel
          key={`cm-${refreshVersion}`}
          activeTerm={activeTerm}
          currentUser={profile}
          isPrivileged={isPrivileged}
          subjects={subjects}
          facultyList={facultyList}
          onCreateOrOpenECR={async ({ sectionId, subjectId, curriculumType }) => {
            const match = records.find(
              (r) =>
                r.section_id === sectionId &&
                r.subject_id === subjectId &&
                r.term_number === activeTermNumber &&
                r.teacher_id === profile.id
            );
            if (match) {
              await handleSelectRecord(match);
              setActiveTab("ecr");
            } else {
              setCreatePrefill({ sectionId, subjectId, curriculumType });
              setActiveTab("ecr");
              setIsCreateRecordOpen(true);
            }
          }}
          onDataSynced={loadData}
        />
      )}

      {activeTab === "sf9" && profile && (
        <ConsolidatedSF9Panel
          key={`sf9-${refreshVersion}`}
          activeTerm={activeTerm}
          currentUser={profile}
          isPrivileged={isPrivileged}
        />
      )}

      {activeTab === "ecr" && (
        <>
          {/* Teacher's Assigned Classes & Subjects Quick-Launch Strip (Scoped to Selected Term) */}
          <div className="bg-white rounded-xl border border-[#E3DDD1] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-cyprus-900 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-crimson-600" />
                <span>My Handled Classes &amp; Subjects (Term {activeTermNumber})</span>
              </div>
              <span className="text-[11px] text-sand-600">
                Showing only subjects assigned to you for Term {activeTermNumber}
              </span>
            </div>
            {assignedLoads.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {assignedLoads.map((item) => {
                  const isActive =
                    selectedRecord?.section_id === item.section.id &&
                    selectedRecord?.subject_id === item.subject.id;
                  return (
                    <button
                      key={`${item.section.id}_${item.subject.id}`}
                      type="button"
                      onClick={() => handleOpenOrCreateForLoad(item)}
                      className={`px-3 py-1.5 rounded-xl border text-left text-xs transition-all cursor-pointer flex items-center gap-2 ${
                        isActive
                          ? "bg-[#0F3D2E] text-white border-[#0F3D2E]"
                          : item.existingRecordId
                            ? "bg-[#FAF8F5] hover:bg-sand-100 text-cyprus-900 border-sand-300"
                            : "bg-crimson-50/60 hover:bg-crimson-50 text-crimson-900 border-crimson-200"
                      }`}
                    >
                      <span className="font-bold">
                        Gr. {item.section.grade_level}-{item.section.section_name}
                      </span>
                      <span className={isActive ? "text-sand-200" : "text-sand-600"}>•</span>
                      <span className="truncate max-w-[180px]">{item.subject.subject_name}</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          isActive
                            ? "bg-white/20 text-white"
                            : item.existingRecordId
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-crimson-100 text-crimson-800"
                        }`}
                      >
                        {item.existingRecordId ? "Open" : "+ Create ECR"}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] text-sand-600 italic">
                No pre-assigned subject loads found under your account for Term {activeTermNumber}. Switch terms or use Upload Current ECR / New Class Record if you teach a class in Term {activeTermNumber}.
              </p>
            )}
          </div>

      {/* Record Selector & Always-Available Term Switcher Toolbar */}
      <div className="bg-[#FFFFFF] p-4 rounded-xl border border-[#E3DDD1] flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 pr-3 border-r border-sand-200">
            <span className="text-xs font-semibold text-[#1C2420] mr-1">Term:</span>
            {([1, 2, 3] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleSelectTerm(t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTermNumber === t
                    ? "bg-cyprus-900 text-white shadow-xs"
                    : "bg-sand-100 text-sand-700 hover:text-cyprus-900 border border-sand-200"
                }`}
              >
                Term {t}
              </button>
            ))}
          </div>

          <label htmlFor="active-class-record" className="text-xs font-semibold text-[#1C2420] shrink-0">
            My Term {activeTermNumber} ECR:
          </label>
          <select
            id="active-class-record"
            value={selectedRecord?.id || ""}
            onChange={(e) => {
              const rec = currentTermRecords.find((r) => r.id === e.target.value);
              if (rec) handleSelectRecord(rec);
            }}
            className="min-w-[220px] px-3 py-2 rounded-lg text-xs border border-[#E3DDD1] bg-[#FAF8F5] text-[#1C2420] font-medium"
          >
            <option value="">
              {currentTermRecords.length > 0
                ? `Select Term ${activeTermNumber} record...`
                : `No Term ${activeTermNumber} records yet`}
            </option>
            {currentTermRecords.map((r) => (
              <option key={r.id} value={r.id}>
                {r.status === "Locked" ? "🔒 " : ""}
                {r.subject?.subject_name} • Gr. {r.section?.grade_level}-{r.section?.section_name} ({formatCurriculumLabel(r.curriculum_type)})
                {r.status === "Locked" ? " [Locked]" : ""}
              </option>
            ))}
          </select>
        </div>

        {/* Record Actions (Only for Subject Teacher Owner) */}
        <div className="flex items-center gap-2 flex-wrap">
          {selectedRecord && canEditActiveRecord && (
            <>
              <button
                type="button"
                onClick={handleSyncLearnersToActiveECR}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-sand-300 text-cyprus-900 hover:bg-sand-100 transition-colors cursor-pointer"
                title="Pull enrolled learners from Class Management into this E-Class Record"
              >
                <RefreshCw className="w-3.5 h-3.5 text-emerald-700" />
                <span>Sync Class Roster</span>
              </button>

              <button
                type="button"
                onClick={() => setIsInitializeConfirmOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100 transition-colors cursor-pointer"
                title="Reset all scores and Highest Possible Scores in this E-Class Record back to blank/0"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-700" />
                <span>Initialize ECR Data</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setIsUploadModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-crimson-50 border border-crimson-200 text-crimson-900 hover:bg-crimson-100 transition-colors cursor-pointer"
            title="Upload your current E-Class Record (.xlsx/.xlsm) to automatically migrate learners and Term 1–3 scores"
          >
            <Upload className="w-3.5 h-3.5 text-crimson-600" />
            <span>Upload Current ECR</span>
          </button>

          {selectedRecord && canToggleLock && (
            isLocked ? (
              <button
                type="button"
                onClick={() => setIsUnlockConfirmOpen(true)}
                disabled={isUpdatingLock}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-100 border border-amber-300 text-amber-950 hover:bg-amber-200 transition-colors cursor-pointer disabled:opacity-50"
                title="Unlock this E-Class Record to allow grade edits"
              >
                <Unlock className="w-3.5 h-3.5 text-amber-800" />
                <span>Unlock ECR</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleToggleRecordLock("Locked")}
                disabled={isUpdatingLock}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0F3D2E] hover:bg-[#0A2E22] text-white transition-colors cursor-pointer disabled:opacity-50"
                title="Lock this E-Class Record so announced / initial SF9 grades cannot be accidentally modified"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isUpdatingLock ? "Locking..." : "Lock ECR"}</span>
              </button>
            )
          )}
        </div>
      </div>

      {selectedRecord && isLocked && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950"
        >
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>E-Class Record Locked (Term {selectedRecord.term_number}):</strong>{" "}
              Scores and Highest Possible Scores are read-only to protect announced grades and initial SF9 outputs.
            </span>
          </div>
          {canToggleLock && (
            <button
              type="button"
              onClick={() => setIsUnlockConfirmOpen(true)}
              disabled={isUpdatingLock}
              className="px-3 py-1 rounded-lg bg-white border border-amber-300 text-amber-950 font-semibold hover:bg-amber-100 transition-colors cursor-pointer disabled:opacity-50"
            >
              Unlock to Edit
            </button>
          )}
        </div>
      )}

      {/* 3. Main Spreadsheet Matrix */}
      {isLoading ? (
        <div className="py-16 text-center text-sand-500 space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto text-cyprus-800" />
          <p className="text-xs">Loading E-Class Record and transmutation tables...</p>
        </div>
      ) : !selectedRecord ? (
        <div className="bg-white rounded-2xl border border-sand-200 p-12 text-center space-y-4">
          <FileSpreadsheet className="w-12 h-12 mx-auto text-sand-400" />
          <h3 className="text-sm font-bold text-cyprus-900">
            No active E-Class Record found
          </h3>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setIsUploadModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#0F3D2E] hover:bg-[#0A2E22] text-white shadow-xs transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Upload Current ECR</span>
            </button>
            <button
              type="button"
              onClick={() => setIsCreateRecordOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-crimson-600 hover:bg-crimson-700 text-white shadow-xs transition-colors cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Create First E-Class Record</span>
            </button>
          </div>
        </div>
      ) : (
        (() => {
          const exMaxScores = selectedRecord.ex_max_scores ?? [0, 0, 0];
          const st1Hps = Number(exMaxScores[0]) || 0;
          const st2Hps = Number(exMaxScores[1]) || 0;
          const teHps = Number(exMaxScores[2]) || 0;
          const stdExamHps = getDepEdStandardExamHps(
            selectedRecord.section?.grade_level,
            selectedRecord.curriculum_type
          );
          const totalGridColumns =
            1 +
            selectedRecord.ww_max_scores.length +
            3 +
            selectedRecord.pt_max_scores.length +
            3 +
            8 +
            3;
          const isOldShs = isOldShsCurriculum(selectedRecord.curriculum_type);

          const renderStudentRow = (st: StudentGrade) => {
            const stEx = [
              Number(st.ex_scores?.[0]) || 0,
              Number(st.ex_scores?.[1]) || 0,
              Number(st.ex_scores?.[2]) || 0,
            ];
            const exCalc = computeExamBreakdown(
              stEx,
              exMaxScores,
              selectedRecord.qa_weight,
              st.qa_score,
              selectedRecord.qa_weight > 0 ? selectedRecord.qa_max_score || 100 : 0
            );
            const descriptor = getSF9PerformanceDescriptor(
              st.transmuted_grade,
              isOldShs
            ).descriptor;

            return (
              <tr key={st.id} className="group hover:bg-sand-50 text-center">
                <td className="sticky left-0 z-10 bg-white group-hover:bg-sand-50 py-2 px-3 text-left font-semibold text-cyprus-900 whitespace-nowrap border-r border-sand-300 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                  {st.student_name}
                </td>

                {/* WW Inputs */}
                {selectedRecord.ww_max_scores.map((_, idx) => (
                  <td key={`ww-${idx}`} className="p-1">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      disabled={!canEditActiveRecord}
                      value={st.ww_scores[idx] ?? 0}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) =>
                        handleScoreChange(st.id, "ww", idx, parseFloat(e.target.value) || 0)
                      }
                      aria-label={`${st.student_name} Written Work ${idx + 1}`}
                      className="w-14 px-1 py-1 text-center font-mono text-xs rounded border border-sand-200 bg-white focus:ring-1 focus:ring-cyprus-700 disabled:bg-sand-50 disabled:opacity-70"
                    />
                  </td>
                ))}
                <td className="px-2.5 font-mono text-xs font-semibold border-l border-sand-200">
                  {st.ww_total}
                </td>
                <td className="px-2.5 font-mono text-xs text-sand-700">
                  {Number(st.ww_percentage_score).toFixed(2)}
                </td>
                <td className="px-2.5 font-mono text-xs font-bold text-cyprus-900 border-r border-sand-300">
                  {Number(st.ww_weighted_score).toFixed(2)}
                </td>

                {/* PT Inputs */}
                {selectedRecord.pt_max_scores.map((_, idx) => (
                  <td key={`pt-${idx}`} className="p-1">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      disabled={!canEditActiveRecord}
                      value={st.pt_scores[idx] ?? 0}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) =>
                        handleScoreChange(st.id, "pt", idx, parseFloat(e.target.value) || 0)
                      }
                      aria-label={`${st.student_name} Performance Task ${idx + 1}`}
                      className="w-14 px-1 py-1 text-center font-mono text-xs rounded border border-sand-200 bg-white focus:ring-1 focus:ring-cyprus-700 disabled:bg-sand-50 disabled:opacity-70"
                    />
                  </td>
                ))}
                <td className="px-2.5 font-mono text-xs font-semibold border-l border-sand-200">
                  {st.pt_total}
                </td>
                <td className="px-2.5 font-mono text-xs text-sand-700">
                  {Number(st.pt_percentage_score).toFixed(2)}
                </td>
                <td className="px-2.5 font-mono text-xs font-bold text-cyprus-900 border-r border-sand-300">
                  {Number(st.pt_weighted_score).toFixed(2)}
                </td>

                {/* Examinations: ST 1, ST 2, TE, WS ST1, WS ST2, WS TE, PS, WS */}
                <td className="p-1">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    disabled={!canEditActiveRecord || selectedRecord.qa_weight <= 0}
                    value={stEx[0] ?? 0}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) =>
                      handleScoreChange(st.id, "ex", 0, parseFloat(e.target.value) || 0)
                    }
                    aria-label={`${st.student_name} Summative Test 1`}
                    className="w-14 px-1 py-1 text-center font-mono text-xs rounded border border-sand-200 bg-white focus:ring-1 focus:ring-cyprus-700 disabled:bg-sand-50 disabled:opacity-60"
                  />
                </td>
                <td className="p-1">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    disabled={!canEditActiveRecord || selectedRecord.qa_weight <= 0}
                    value={stEx[1] ?? 0}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) =>
                      handleScoreChange(st.id, "ex", 1, parseFloat(e.target.value) || 0)
                    }
                    aria-label={`${st.student_name} Summative Test 2`}
                    className="w-14 px-1 py-1 text-center font-mono text-xs rounded border border-sand-200 bg-white focus:ring-1 focus:ring-cyprus-700 disabled:bg-sand-50 disabled:opacity-60"
                  />
                </td>
                <td className="p-1">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    disabled={!canEditActiveRecord || selectedRecord.qa_weight <= 0}
                    value={stEx[2] ?? 0}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) =>
                      handleScoreChange(st.id, "ex", 2, parseFloat(e.target.value) || 0)
                    }
                    aria-label={`${st.student_name} Term Examination`}
                    className="w-14 px-1 py-1 text-center font-mono text-xs rounded border border-sand-200 bg-white focus:ring-1 focus:ring-cyprus-700 disabled:bg-sand-50 disabled:opacity-60"
                  />
                </td>
                <td className="px-2.5 font-mono text-xs text-sand-700 border-l border-sand-200">
                  {exCalc.wsSt1.toFixed(2)}
                </td>
                <td className="px-2.5 font-mono text-xs text-sand-700">
                  {exCalc.wsSt2.toFixed(2)}
                </td>
                <td className="px-2.5 font-mono text-xs text-sand-700">
                  {exCalc.wsTe.toFixed(2)}
                </td>
                <td className="px-2.5 font-mono text-xs text-sand-800 font-semibold">
                  {Number(st.qa_percentage_score).toFixed(2)}
                </td>
                <td className="px-2.5 font-mono text-xs font-bold text-cyprus-900 border-r border-sand-300">
                  {Number(st.qa_weighted_score).toFixed(2)}
                </td>

                {/* Initial Grade, Term Grade, Descriptor */}
                <td className="px-2.5 font-mono text-xs font-semibold text-cyprus-900">
                  {Number(st.initial_grade).toFixed(2)}
                </td>
                <td className="px-3 font-mono text-sm font-extrabold bg-sand-100/70 text-cyprus-950">
                  {st.transmuted_grade}
                </td>
                <td className="px-2.5">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${getDescriptorBadgeClass(
                      st.transmuted_grade
                    )}`}
                  >
                    {descriptor}
                  </span>
                </td>
              </tr>
            );
          };

          return (
            <div className="bg-white rounded-2xl border border-sand-200 p-5 shadow-xs space-y-4 transition-colors">
              {/* Record Specification Bar */}
              <div className="flex items-center justify-between pb-3 border-b border-sand-200 text-xs flex-wrap gap-2">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="font-bold text-cyprus-900">
                    Curriculum: {formatCurriculumLabel(selectedRecord.curriculum_type)}
                  </span>
                  <span className="text-sand-600">
                    WW: <strong>{Math.round(selectedRecord.ww_weight * 100)}%</strong> ({selectedRecord.ww_max_scores.length} tasks) • PT:{" "}
                    <strong>{Math.round(selectedRecord.pt_weight * 100)}%</strong> ({selectedRecord.pt_max_scores.length} tasks) • EX:{" "}
                    <strong>{Math.round(selectedRecord.qa_weight * 100)}%</strong> (ST1/ST2/TE)
                  </span>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  {canEditActiveRecord && selectedRecord.qa_weight > 0 && (
                    <button
                      type="button"
                      onClick={handleApplyDepEdExamHps}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-sand-300 text-cyprus-900 hover:bg-sand-100 transition-colors cursor-pointer"
                      title={`Set ST1=${stdExamHps.st1Max}, ST2=${stdExamHps.st2Max}, TE=${stdExamHps.teMax}`}
                    >
                      Apply {stdExamHps.isShs ? "SHS" : "JHS"} Exam HPS ({stdExamHps.st1Max}/{stdExamHps.st2Max}/{stdExamHps.teMax})
                    </button>
                  )}
                  <span className="text-[11px] font-semibold text-teal-700">
                    SY 2026–2027 Transition: 70.00 Initial → 75 Term Grade
                  </span>
                </div>
              </div>

              {/* Grades Table (Horizontally scrollable with Frozen Learner Name column) */}
              <div className="overflow-x-auto rounded-xl border border-sand-200 relative">
                <table className="w-max min-w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-sand-100 text-cyprus-900 font-semibold border-b border-sand-300 text-center">
                      <th
                        rowSpan={2}
                        className="sticky left-0 z-30 bg-sand-100 py-2.5 px-3 text-left min-w-[235px] max-w-[260px] border-r border-sand-300 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]"
                      >
                        LEARNERS&apos; NAMES
                      </th>

                      {/* Written / Oral Works */}
                      <th
                        colSpan={selectedRecord.ww_max_scores.length + 3}
                        className="border-l border-sand-300 bg-sand-50 py-1.5 px-2"
                      >
                        <div className="inline-flex items-center gap-2">
                          <span>
                            WRITTEN / ORAL WORKS (WWs) — {Math.round(selectedRecord.ww_weight * 100)}%
                          </span>
                          {canEditActiveRecord && (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleAdjustTaskCount("ww", -1)}
                                disabled={selectedRecord.ww_max_scores.length <= 3}
                                aria-label="Remove Written Work column"
                                title="Remove Written Work (min 3)"
                                className="w-5 h-5 inline-flex items-center justify-center rounded border border-sand-300 bg-white text-cyprus-900 hover:bg-sand-100 disabled:opacity-40 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAdjustTaskCount("ww", 1)}
                                disabled={selectedRecord.ww_max_scores.length >= 10}
                                aria-label="Add Written Work column"
                                title="Add Written Work (DepEd memo: 3–5 per term)"
                                className="w-5 h-5 inline-flex items-center justify-center rounded border border-sand-300 bg-white text-cyprus-900 hover:bg-sand-100 disabled:opacity-40 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </span>
                          )}
                        </div>
                      </th>

                      {/* Product / Performance Tasks */}
                      <th
                        colSpan={selectedRecord.pt_max_scores.length + 3}
                        className="border-l border-sand-300 bg-sand-50 py-1.5 px-2"
                      >
                        <div className="inline-flex items-center gap-2">
                          <span>
                            PRODUCT / PERFORMANCE TASKS (PTs) — {Math.round(selectedRecord.pt_weight * 100)}%
                          </span>
                          {canEditActiveRecord && (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleAdjustTaskCount("pt", -1)}
                                disabled={selectedRecord.pt_max_scores.length <= 2}
                                aria-label="Remove Performance Task column"
                                title="Remove Performance Task (min 2)"
                                className="w-5 h-5 inline-flex items-center justify-center rounded border border-sand-300 bg-white text-cyprus-900 hover:bg-sand-100 disabled:opacity-40 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAdjustTaskCount("pt", 1)}
                                disabled={selectedRecord.pt_max_scores.length >= 10}
                                aria-label="Add Performance Task column"
                                title="Add Performance Task (DepEd memo: 2–3 per term)"
                                className="w-5 h-5 inline-flex items-center justify-center rounded border border-sand-300 bg-white text-cyprus-900 hover:bg-sand-100 disabled:opacity-40 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </span>
                          )}
                        </div>
                      </th>

                      {/* Examinations */}
                      <th
                        colSpan={8}
                        className="border-l border-sand-300 bg-sand-50 py-1.5 px-2"
                      >
                        EXAMINATIONS (EXs) — {Math.round(selectedRecord.qa_weight * 100)}%
                      </th>

                      <th
                        rowSpan={2}
                        className="border-l border-sand-300 px-2.5 font-bold bg-sand-100 min-w-[78px]"
                      >
                        Initial Grade
                      </th>
                      <th
                        rowSpan={2}
                        className="border-l border-sand-300 px-3 font-bold bg-sand-200/70 min-w-[78px]"
                      >
                        Term Grade
                      </th>
                      <th
                        rowSpan={2}
                        className="border-l border-sand-300 px-3 font-bold bg-sand-100 min-w-[116px]"
                      >
                        Descriptor
                      </th>
                    </tr>

                    {/* Column Numbers & Metric Subheaders */}
                    <tr className="bg-sand-100/80 text-[11px] text-cyprus-900 font-semibold border-b border-sand-300 text-center">
                      {selectedRecord.ww_max_scores.map((_, idx) => (
                        <th key={`ww-col-${idx}`} className="py-1.5 px-2 min-w-[58px] border-l border-sand-200">
                          {idx + 1}
                        </th>
                      ))}
                      <th className="px-2.5 min-w-[58px] border-l border-sand-300">Total</th>
                      <th className="px-2.5 min-w-[58px]">PS</th>
                      <th className="px-2.5 min-w-[58px] border-r border-sand-300">WS</th>

                      {selectedRecord.pt_max_scores.map((_, idx) => (
                        <th key={`pt-col-${idx}`} className="py-1.5 px-2 min-w-[58px] border-l border-sand-200">
                          {idx + 1}
                        </th>
                      ))}
                      <th className="px-2.5 min-w-[58px] border-l border-sand-300">Total</th>
                      <th className="px-2.5 min-w-[58px]">PS</th>
                      <th className="px-2.5 min-w-[58px] border-r border-sand-300">WS</th>

                      <th className="px-2 min-w-[58px] border-l border-sand-300">ST 1</th>
                      <th className="px-2 min-w-[58px]">ST 2</th>
                      <th className="px-2 min-w-[58px]">TE</th>
                      <th className="px-2.5 min-w-[64px] border-l border-sand-200">WS ST1</th>
                      <th className="px-2.5 min-w-[64px]">WS ST2</th>
                      <th className="px-2.5 min-w-[64px]">WS TE</th>
                      <th className="px-2.5 min-w-[58px]">PS</th>
                      <th className="px-2.5 min-w-[58px] border-r border-sand-300">WS</th>
                    </tr>

                    {/* Editable Highest Possible Score Subheader */}
                    <tr className="bg-sand-50 text-[11px] text-sand-700 border-b border-sand-300 text-center">
                      <td className="sticky left-0 z-20 bg-sand-50 py-1.5 px-3 text-left font-bold italic border-r border-sand-300 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                        HIGHEST POSSIBLE SCORE
                      </td>
                      {selectedRecord.ww_max_scores.map((max, idx) => (
                        <td key={`ww-max-${idx}`} className="p-1">
                          <input
                            type="number"
                            min="0"
                            disabled={!canEditActiveRecord}
                            value={max === 0 ? "" : max}
                            placeholder="0"
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) =>
                              handleHpsChange("ww", idx, parseFloat(e.target.value) || 0)
                            }
                            aria-label={`Highest Possible Score Written Work ${idx + 1}`}
                            className="w-14 px-1 py-0.5 text-center font-mono text-xs font-bold rounded border border-sand-300 bg-white focus:ring-1 focus:ring-cyprus-700 disabled:bg-sand-100 disabled:opacity-70"
                          />
                        </td>
                      ))}
                      <td className="px-2.5 font-bold font-mono border-l border-sand-200">
                        {selectedRecord.ww_max_scores.reduce((a, b) => a + b, 0)}
                      </td>
                      <td className="px-2.5">100</td>
                      <td className="px-2.5 font-bold border-r border-sand-300">
                        {Math.round(selectedRecord.ww_weight * 100)}%
                      </td>

                      {selectedRecord.pt_max_scores.map((max, idx) => (
                        <td key={`pt-max-${idx}`} className="p-1">
                          <input
                            type="number"
                            min="0"
                            disabled={!canEditActiveRecord}
                            value={max === 0 ? "" : max}
                            placeholder="0"
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) =>
                              handleHpsChange("pt", idx, parseFloat(e.target.value) || 0)
                            }
                            aria-label={`Highest Possible Score Performance Task ${idx + 1}`}
                            className="w-14 px-1 py-0.5 text-center font-mono text-xs font-bold rounded border border-sand-300 bg-white focus:ring-1 focus:ring-cyprus-700 disabled:bg-sand-100 disabled:opacity-70"
                          />
                        </td>
                      ))}
                      <td className="px-2.5 font-bold font-mono border-l border-sand-200">
                        {selectedRecord.pt_max_scores.reduce((a, b) => a + b, 0)}
                      </td>
                      <td className="px-2.5">100</td>
                      <td className="px-2.5 font-bold border-r border-sand-300">
                        {Math.round(selectedRecord.pt_weight * 100)}%
                      </td>

                      {/* ST1, ST2, TE HPS */}
                      <td className="p-1">
                        <input
                          type="number"
                          min="0"
                          disabled={!canEditActiveRecord || selectedRecord.qa_weight <= 0}
                          value={st1Hps === 0 ? "" : st1Hps}
                          placeholder="0"
                          title={`Summative Test 1 HPS (${stdExamHps.isShs ? "SHS standard: 30" : "JHS standard: 25"})`}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) =>
                            handleHpsChange("ex", 0, parseFloat(e.target.value) || 0)
                          }
                          aria-label="Highest Possible Score Summative Test 1"
                          className="w-14 px-1 py-0.5 text-center font-mono text-xs font-bold rounded border border-sand-300 bg-white focus:ring-1 focus:ring-cyprus-700 disabled:bg-sand-100 disabled:opacity-60"
                        />
                      </td>
                      <td className="p-1">
                        <input
                          type="number"
                          min="0"
                          disabled={!canEditActiveRecord || selectedRecord.qa_weight <= 0}
                          value={st2Hps === 0 ? "" : st2Hps}
                          placeholder="0"
                          title={`Summative Test 2 HPS (${stdExamHps.isShs ? "SHS standard: 30" : "JHS standard: 25"})`}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) =>
                            handleHpsChange("ex", 1, parseFloat(e.target.value) || 0)
                          }
                          aria-label="Highest Possible Score Summative Test 2"
                          className="w-14 px-1 py-0.5 text-center font-mono text-xs font-bold rounded border border-sand-300 bg-white focus:ring-1 focus:ring-cyprus-700 disabled:bg-sand-100 disabled:opacity-60"
                        />
                      </td>
                      <td className="p-1">
                        <input
                          type="number"
                          min="0"
                          disabled={!canEditActiveRecord || selectedRecord.qa_weight <= 0}
                          value={teHps === 0 ? "" : teHps}
                          placeholder="0"
                          title={`Term Examination HPS (${stdExamHps.isShs ? "SHS standard: 60" : "JHS standard: 50"})`}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) =>
                            handleHpsChange("ex", 2, parseFloat(e.target.value) || 0)
                          }
                          aria-label="Highest Possible Score Term Examination"
                          className="w-14 px-1 py-0.5 text-center font-mono text-xs font-bold rounded border border-sand-300 bg-white focus:ring-1 focus:ring-cyprus-700 disabled:bg-sand-100 disabled:opacity-60"
                        />
                      </td>
                      <td className="px-2.5 font-mono border-l border-sand-200">{EXAM_SUBWEIGHTS.st1}</td>
                      <td className="px-2.5 font-mono">{EXAM_SUBWEIGHTS.st2}</td>
                      <td className="px-2.5 font-mono">{EXAM_SUBWEIGHTS.te}</td>
                      <td className="px-2.5">100</td>
                      <td className="px-2.5 font-bold border-r border-sand-300">
                        {Math.round(selectedRecord.qa_weight * 100)}%
                      </td>

                      <td className="px-2.5">100</td>
                      <td className="px-2.5 font-bold">100</td>
                      <td className="px-2.5"></td>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-sand-200 bg-white">
                    {/* MALE Section Header */}
                    <tr className="bg-sand-100 font-bold text-xs text-cyprus-900">
                      <td className="sticky left-0 z-10 bg-sand-100 py-1.5 px-3 border-r border-sand-300 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                        MALE ({maleStudents.length})
                      </td>
                      <td colSpan={totalGridColumns - 1} className="bg-sand-100/70" />
                    </tr>

                    {maleStudents.map(renderStudentRow)}

                    {/* FEMALE Section Header */}
                    <tr className="bg-sand-100 font-bold text-xs text-cyprus-900">
                      <td className="sticky left-0 z-10 bg-sand-100 py-1.5 px-3 border-r border-sand-300 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                        FEMALE ({femaleStudents.length})
                      </td>
                      <td colSpan={totalGridColumns - 1} className="bg-sand-100/70" />
                    </tr>

                    {femaleStudents.map(renderStudentRow)}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()
      )}
        </>
      )}

      {/* Modals */}
      {isCreateRecordOpen && (selectedTerm || activeTerm) && profile && (
        <CreateClassRecordModal
          isOpen={isCreateRecordOpen}
          onClose={() => setIsCreateRecordOpen(false)}
          termId={(selectedTerm || activeTerm)!.id}
          syTerms={syTerms}
          teacherId={profile.id}
          subjects={subjects}
          sections={currentTermSections}
          allSySections={allSySections}
          assignedLoads={assignedLoads}
          isPrivileged={isPrivileged}
          initialSubjectId={createPrefill.subjectId}
          initialSectionId={createPrefill.sectionId}
          initialCurriculumType={createPrefill.curriculumType}
          initialTermNumber={activeTermNumber}
          onRecordCreated={handleRecordCreated}
        />
      )}

      {isUnlockConfirmOpen && selectedRecord && canToggleLock && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="unlock-ecr-confirm-title"
          aria-describedby="unlock-ecr-confirm-desc"
        >
          <div className="bg-white border border-sand-200 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <Unlock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3
                  id="unlock-ecr-confirm-title"
                  className="text-base font-bold text-cyprus-900 font-display"
                >
                  Unlock E-Class Record?
                </h3>
                <p id="unlock-ecr-confirm-desc" className="text-xs text-sand-700 leading-relaxed">
                  <strong>
                    {selectedRecord.subject?.subject_name} • Gr.{" "}
                    {selectedRecord.section?.grade_level}-{selectedRecord.section?.section_name}{" "}
                    (Term {selectedRecord.term_number})
                  </strong>{" "}
                  is currently locked to protect announced grades and initial SF9 values. Unlocking
                  will allow editing scores and Highest Possible Scores again.
                </p>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsUnlockConfirmOpen(false)}
                disabled={isUpdatingLock}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold border border-sand-300 text-cyprus-900 hover:bg-sand-100 transition-colors cursor-pointer disabled:opacity-50"
              >
                Keep Locked
              </button>
              <button
                type="button"
                onClick={() => void handleToggleRecordLock("Active")}
                disabled={isUpdatingLock}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                {isUpdatingLock ? "Unlocking..." : "Unlock ECR"}
              </button>
            </div>
          </div>
        </div>
      )}

      {isInitializeConfirmOpen && selectedRecord && canEditActiveRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="init-ecr-confirm-title"
          aria-describedby="init-ecr-confirm-desc"
        >
          <div className="bg-white border border-sand-200 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-crimson-100 text-crimson-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3
                  id="init-ecr-confirm-title"
                  className="text-base font-bold text-cyprus-900 font-display"
                >
                  Initialize ECR Data?
                </h3>
                <p id="init-ecr-confirm-desc" className="text-xs text-sand-700 leading-relaxed">
                  Initializing this E-Class Record will{" "}
                  <strong className="text-crimson-700">
                    permanently delete all current scores and Highest Possible Scores (HPS)
                  </strong>{" "}
                  for{" "}
                  <strong>
                    {selectedRecord.subject?.subject_name} • Gr.{" "}
                    {selectedRecord.section?.grade_level}-{selectedRecord.section?.section_name}{" "}
                    (Term {selectedRecord.term_number})
                  </strong>
                  .
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950 space-y-1">
              <p>
                <strong>What gets deleted:</strong> All Written Works, Performance Tasks,
                Summative Tests (ST 1 &amp; ST 2), Term Exam scores, computed Term Grades, and
                entered HPS values.
              </p>
              <p>
                <strong>What stays safe:</strong> Enrolled learners in Class Management remain
                attached and ready for fresh scores.
              </p>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsInitializeConfirmOpen(false)}
                disabled={isInitializingEcr}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold border border-sand-300 text-cyprus-900 hover:bg-sand-100 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmInitializeEcr}
                disabled={isInitializingEcr}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-crimson-600 hover:bg-crimson-700 text-white shadow-xs transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {isInitializingEcr ? "Initializing..." : "Delete Current Data & Initialize"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isUploadModalOpen && profile && (
        <UploadClassDataModal
          isOpen={isUploadModalOpen}
          onClose={() => setIsUploadModalOpen(false)}
          activeTerm={selectedTerm || activeTerm}
          syTerms={syTerms}
          currentUser={profile}
          isPrivileged={isPrivileged}
          sections={currentTermSections}
          subjects={subjects}
          facultyList={facultyList}
          defaultSectionId={selectedRecord?.section_id}
          onImportComplete={async ({ message, primaryRecord }) => {
            await loadData();
            setRefreshVersion((v) => v + 1);
            if (primaryRecord) {
              await loadDetailedRecordWithEnrolledRoster(primaryRecord.id, primaryRecord);
              setActiveTab("ecr");
            }
            setSyncNotice(message);
            setTimeout(() => setSyncNotice(null), 6000);
          }}
        />
      )}
    </div>
  );
};

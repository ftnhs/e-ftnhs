import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../lib/supabase";
import {
  createPMESPortfolioItem,
  deletePMESPortfolioItem,
  fetchCOTObservations,
  fetchPMESPortfolio,
  uploadPMESMovFile,
} from "../services/rpmsCotService";
import type {
  COTObservation,
  PMESPortfolioItem,
  Profile,
  Subject,
  Section,
  AcademicTerm,
} from "../types";
import {
  COT_BRACKETS,
  PPST_CAREER_STAGES,
  PPST_DOMAINS,
  PPST_STRANDS,
  PMES_BRACKET_ORDER,
  PMES_REFERENCE_DRIVE,
  PMES_YEAR_SCHEDULES,
  convertCotMeanToPmesRating,
  getDefaultPmesSchoolYear,
  getPmesIndicatorsForBracket,
  getPpstStrandType,
  getStrandSpec,
  inferCotScaleFromRatings,
  inferPmesBracketFromDesignation,
  resolveCotIndicatorMeta,
  type PMESCotBracketId,
  type PMESIndicatorType,
  type PMESSchoolYear,
  type PPSTCareerStage,
} from "../data/ppstPmesData";
import { PageHeader } from "../components/common/PageHeader";
import { NewCOTObservationModal } from "../components/rpms/NewCOTObservationModal";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Layers,
  PlusCircle,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";

type PmesTab = "cot" | "pmes" | "ppst";

interface SelectedMovFile {
  id: string;
  file: File;
  previewUrl: string | null;
}

const CUSTOM_MOV_OPTION = "__CUSTOM_MOV__";

function mapDomainToKraNumber(domainNumber: number): 1 | 2 | 3 | 4 | 5 {
  if (domainNumber === 1) return 1;
  if (domainNumber === 2) return 2;
  if (domainNumber === 3 || domainNumber === 4) return 3;
  if (domainNumber === 5) return 4;
  return 5;
}

export const PmesCotView: React.FC = () => {
  const { profile, isAdmin, isSchoolHead } = useAuth();
  const isPrivileged = isAdmin || isSchoolHead;

  // Dual role support: allows Super Admin who also teaches to manage personal PMES MOVs & view COT
  const [viewMode, setViewMode] = useState<"supervisor" | "my-portfolio">(
    isAdmin ? "my-portfolio" : isPrivileged ? "supervisor" : "my-portfolio"
  );
  const effectivePrivileged = isPrivileged && viewMode === "supervisor";

  const [activeTab, setActiveTab] = useState<PmesTab>("cot");
  const [observations, setObservations] = useState<COTObservation[]>([]);
  const [portfolioItems, setPortfolioItems] = useState<PMESPortfolioItem[]>([]);
  const [selectedObservation, setSelectedObservation] = useState<COTObservation | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // PMES Year-by-Year COI/NCOI & Career Stage controls (auto-detected from Profile position)
  const [selectedPmesYear, setSelectedPmesYear] = useState<PMESSchoolYear>("SY 2026-2027");
  const [selectedBracketId, setSelectedBracketId] = useState<PMESCotBracketId>("teacher_1_3");
  const [pmesTypeFilter, setPmesTypeFilter] = useState<"ALL" | PMESIndicatorType>("ALL");

  // PPST ("Teacher's Bible") controls
  const [ppstSearch, setPpstSearch] = useState<string>("");
  const [ppstDomainFilter, setPpstDomainFilter] = useState<number | "ALL">("ALL");
  const [ppstTypeFilter, setPpstTypeFilter] = useState<"ALL" | PMESIndicatorType>("ALL");
  const [ppstStageFilter, setPpstStageFilter] = useState<"ALL" | PPSTCareerStage>("ALL");

  // Aux catalogs
  const [teachers, setTeachers] = useState<Profile[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [activeTerm, setActiveTerm] = useState<AcademicTerm | null>(null);

  // Modals
  const [isNewObsModalOpen, setIsNewObsModalOpen] = useState<boolean>(false);
  const [movDraftTarget, setMovDraftTarget] = useState<{
    indicatorCode: string;
    domainNumber: number;
    strandCode: string;
    type: PMESIndicatorType;
    suggestedMovs: string;
    movOptions: string[];
  } | null>(null);
  const [movTypeSelection, setMovTypeSelection] = useState<string>("");
  const [customMovTypeInput, setCustomMovTypeInput] = useState<string>("");
  const [movDocNameInput, setMovDocNameInput] = useState<string>("");
  const [movFiles, setMovFiles] = useState<SelectedMovFile[]>([]);
  const [movUploadError, setMovUploadError] = useState<string | null>(null);
  const [isSavingMov, setIsSavingMov] = useState<boolean>(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data: termData } = await supabase
        .from("academic_terms")
        .select("*")
        .eq("is_active", true)
        .single();

      if (termData) {
        setActiveTerm(termData);
        setSelectedPmesYear(getDefaultPmesSchoolYear(termData.school_year));
      }

      let sectionsQuery = supabase
        .from("sections")
        .select("*")
        .order("grade_level")
        .order("section_name");
      if (termData?.id) {
        sectionsQuery = sectionsQuery.eq("term_id", termData.id);
      }

      const [obsList, portList, teachersRes, subjectsRes, sectionsRes] = await Promise.all([
        fetchCOTObservations(termData?.id, effectivePrivileged ? undefined : profile?.id),
        fetchPMESPortfolio(termData?.id, effectivePrivileged ? undefined : profile?.id),
        supabase.from("profiles").select("*").eq("status", "Approved").order("full_name"),
        supabase.from("subjects_catalog").select("*").order("subject_name"),
        sectionsQuery,
      ]);

      setObservations(obsList);
      setPortfolioItems(portList);
      if (teachersRes.data) setTeachers(teachersRes.data);
      if (subjectsRes.data) setSubjects(subjectsRes.data);
      if (sectionsRes.data) setSections(sectionsRes.data);

      setSelectedObservation((prev) => {
        if (prev && obsList.some((o) => o.id === prev.id)) return prev;
        return obsList[0] || null;
      });
    } catch (err) {
      console.error("Error loading PMES/COT data:", err);
    } finally {
      setIsLoading(false);
    }
  }, [effectivePrivileged, profile?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const profileCareerDetection = useMemo(
    () => inferPmesBracketFromDesignation(profile?.designation, profile?.role),
    [profile?.designation, profile?.role]
  );

  // Sync default Career Stage from current user's Profile position (or saved manual selection if unset)
  useEffect(() => {
    if (!profile) return;
    if (profileCareerDetection.bracketId) {
      setSelectedBracketId(profileCareerDetection.bracketId);
      setPpstStageFilter(COT_BRACKETS[profileCareerDetection.bracketId].careerStageKey);
      return;
    }
    const storageKey = `ftnhs_pmes_bracket_${profile.id}`;
    const saved =
      typeof window !== "undefined" ? window.localStorage.getItem(storageKey) : null;
    if (
      saved === "teacher_1_3" ||
      saved === "teacher_4_7" ||
      saved === "master_1_2" ||
      saved === "master_3_5"
    ) {
      setSelectedBracketId(saved);
      setPpstStageFilter(COT_BRACKETS[saved].careerStageKey);
    }
  }, [profile, profileCareerDetection.bracketId]);

  const handleSelectBracket = (nextBracket: PMESCotBracketId) => {
    setSelectedBracketId(nextBracket);
    if (ppstStageFilter !== "ALL") {
      setPpstStageFilter(COT_BRACKETS[nextBracket].careerStageKey);
    }
    if (profile?.id && typeof window !== "undefined") {
      window.localStorage.setItem(`ftnhs_pmes_bracket_${profile.id}`, nextBracket);
    }
  };

  const handleResetToProfileBracket = () => {
    if (!profileCareerDetection.bracketId) return;
    setSelectedBracketId(profileCareerDetection.bracketId);
    if (ppstStageFilter !== "ALL") {
      setPpstStageFilter(COT_BRACKETS[profileCareerDetection.bracketId].careerStageKey);
    }
    if (profile?.id && typeof window !== "undefined") {
      window.localStorage.removeItem(`ftnhs_pmes_bracket_${profile.id}`);
    }
  };

  const activeBracket = COT_BRACKETS[selectedBracketId];

  const handleObservationCreated = (newObs: COTObservation) => {
    setObservations((prev) => [newObs, ...prev]);
    setSelectedObservation(newObs);
  };

  const activeYearSchedule = useMemo(
    () =>
      PMES_YEAR_SCHEDULES.find((y) => y.schoolYear === selectedPmesYear) ||
      PMES_YEAR_SCHEDULES[1]!,
    [selectedPmesYear]
  );

  const allYearIndicators = useMemo(
    () => getPmesIndicatorsForBracket(selectedPmesYear, selectedBracketId),
    [selectedPmesYear, selectedBracketId]
  );

  const yearIndicatorsWithDetails = useMemo(
    () =>
      allYearIndicators.filter((item) =>
        pmesTypeFilter === "ALL" ? true : item.type === pmesTypeFilter
      ),
    [allYearIndicators, pmesTypeFilter]
  );

  const coiTotalCount = useMemo(
    () => allYearIndicators.filter((i) => i.type === "COI").length,
    [allYearIndicators]
  );
  const ncoiTotalCount = useMemo(
    () => allYearIndicators.filter((i) => i.type === "NCOI").length,
    [allYearIndicators]
  );

  // Map PPST strands to their PMES Year 1-3 COI/NCOI schedule tags tailored to the active Career Stage
  const strandScheduleTags = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        yearNumber: 1 | 2 | 3;
        schoolYear: PMESSchoolYear;
        type: PMESIndicatorType;
        fullCode: string;
        isCoreRepeating: boolean;
        isContextSpecific: boolean;
        isDualFunction: boolean;
      }>
    >();
    for (const yr of PMES_YEAR_SCHEDULES) {
      const resolved = getPmesIndicatorsForBracket(yr.schoolYear, selectedBracketId);
      for (const ind of resolved) {
        const list = map.get(ind.strandCode) || [];
        list.push({
          yearNumber: yr.yearNumber,
          schoolYear: yr.schoolYear,
          type: ind.type,
          fullCode: ind.fullCode,
          isCoreRepeating: ind.isCoreRepeating,
          isContextSpecific: ind.isContextSpecific,
          isDualFunction: ind.isDualFunction,
        });
        map.set(ind.strandCode, list);
      }
    }
    return map;
  }, [selectedBracketId]);

  const filteredPpstStrands = useMemo(() => {
    const q = ppstSearch.trim().toLowerCase();
    return PPST_STRANDS.filter((strand) => {
      if (ppstDomainFilter !== "ALL" && strand.domainNumber !== ppstDomainFilter) {
        return false;
      }
      if (ppstTypeFilter !== "ALL" && getPpstStrandType(strand.strandCode) !== ppstTypeFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        strand.strandCode,
        `${strand.strandCode}.1`,
        `${strand.strandCode}.2`,
        `${strand.strandCode}.3`,
        `${strand.strandCode}.4`,
        strand.domainTitle,
        strand.strandTitle,
        strand.stages.beginning,
        strand.stages.proficient,
        strand.stages.highly_proficient,
        strand.stages.distinguished,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [ppstSearch, ppstDomainFilter, ppstTypeFilter]);

  const ppstTotalCoiCount = useMemo(
    () => PPST_STRANDS.filter((s) => getPpstStrandType(s.strandCode) === "COI").length,
    []
  );
  const ppstTotalNcoiCount = useMemo(
    () => PPST_STRANDS.filter((s) => getPpstStrandType(s.strandCode) === "NCOI").length,
    []
  );

  const clearMovFileSelection = useCallback(() => {
    setMovFiles((prev) => {
      prev.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
      return [];
    });
    setMovUploadError(null);
  }, []);

  const handleCloseMovModal = () => {
    clearMovFileSelection();
    setMovDraftTarget(null);
  };

  const handleSelectMovFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = "";
    if (picked.length === 0) return;
    setMovUploadError(null);
    setMovFiles((prev) => {
      const existingKeys = new Set(
        prev.map((p) => `${p.file.name}|${p.file.size}|${p.file.lastModified}`)
      );
      const next = [...prev];
      for (const file of picked) {
        const key = `${file.name}|${file.size}|${file.lastModified}`;
        if (existingKeys.has(key)) continue;
        existingKeys.add(key);
        const isImg =
          file.type.startsWith("image/") || /\.(jpg|jpeg|png|webp)$/i.test(file.name);
        next.push({
          id: `${key}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          previewUrl: isImg ? URL.createObjectURL(file) : null,
        });
      }
      return next;
    });
  };

  const handleRemoveMovFile = (fileId: string) => {
    setMovFiles((prev) => {
      const target = prev.find((f) => f.id === fileId);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((f) => f.id !== fileId);
    });
  };

  const handleOpenMovModal = (item: (typeof yearIndicatorsWithDetails)[number]) => {
    clearMovFileSelection();
    const options = item.movOptions.length > 0 ? item.movOptions : [item.suggestedMovs];
    setMovDraftTarget({
      indicatorCode: item.fullCode,
      domainNumber: item.domainNumber,
      strandCode: item.strandCode,
      type: item.type,
      suggestedMovs: item.suggestedMovs,
      movOptions: options,
    });
    setMovTypeSelection(options[0] || CUSTOM_MOV_OPTION);
    setCustomMovTypeInput("");
    setMovDocNameInput("");
  };

  const handleSaveMov = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movDraftTarget || !activeTerm || !profile) return;

    const resolvedMovType =
      movTypeSelection === CUSTOM_MOV_OPTION
        ? customMovTypeInput.trim()
        : movTypeSelection.trim();

    if (!resolvedMovType) {
      setMovUploadError("Please select or enter a Means of Verification (MOV) Type.");
      return;
    }

    setIsSavingMov(true);
    setMovUploadError(null);
    try {
      const objIndex =
        activeYearSchedule.indicators.findIndex(
          (x) => x.strandCode === movDraftTarget.strandCode
        ) + 1;
      const safeObjNum = Math.min(15, Math.max(1, objIndex || 1));
      const tagPrefix = `[${selectedPmesYear} • ${movDraftTarget.indicatorCode} • ${movDraftTarget.type}]`;
      const desc = `${tagPrefix} ${getStrandSpec(movDraftTarget.strandCode)?.strandTitle || ""}`.trim();
      const linkedDocType = `${selectedPmesYear}|${movDraftTarget.strandCode}|${movDraftTarget.type}`;
      const kraNum = mapDomainToKraNumber(movDraftTarget.domainNumber);
      const noteInput = movDocNameInput.trim();

      if (movFiles.length === 0) {
        const res = await createPMESPortfolioItem({
          term_id: activeTerm.id,
          teacher_id: profile.id,
          kra_number: kraNum,
          objective_number: safeObjNum,
          objective_description: desc,
          mov_type: resolvedMovType,
          linked_document_type: linkedDocType,
          document_url: null,
          document_name: noteInput || null,
          status: "Submitted",
        });

        if (!res.success || !res.data) {
          setMovUploadError(res.error || "Failed to save PMES MOV entry.");
          return;
        }

        setPortfolioItems((prev) => [res.data!, ...prev]);
        clearMovFileSelection();
        setMovDraftTarget(null);
        return;
      }

      const uploadedIds = new Set<string>();
      const createdItems: PMESPortfolioItem[] = [];

      for (const queued of movFiles) {
        const uploadRes = await uploadPMESMovFile(queued.file, profile.id);
        if (!uploadRes.success || !uploadRes.publicUrl) {
          if (createdItems.length > 0) {
            setPortfolioItems((prev) => [...createdItems, ...prev]);
            setMovFiles((prev) => {
              prev.forEach((f) => {
                if (uploadedIds.has(f.id) && f.previewUrl) {
                  URL.revokeObjectURL(f.previewUrl);
                }
              });
              return prev.filter((f) => !uploadedIds.has(f.id));
            });
          }
          setMovUploadError(
            `${queued.file.name}: ${uploadRes.error || "Failed to upload supporting file."}`
          );
          return;
        }

        const displayName = noteInput
          ? movFiles.length > 1
            ? `${noteInput} — ${queued.file.name}`
            : noteInput
          : uploadRes.fileName || queued.file.name;

        const res = await createPMESPortfolioItem({
          term_id: activeTerm.id,
          teacher_id: profile.id,
          kra_number: kraNum,
          objective_number: safeObjNum,
          objective_description: desc,
          mov_type: resolvedMovType,
          linked_document_type: linkedDocType,
          document_url: uploadRes.publicUrl,
          document_name: displayName,
          status: "Submitted",
        });

        if (!res.success || !res.data) {
          if (createdItems.length > 0) {
            setPortfolioItems((prev) => [...createdItems, ...prev]);
            setMovFiles((prev) => prev.filter((f) => !uploadedIds.has(f.id)));
          }
          setMovUploadError(
            `${queued.file.name}: ${res.error || "Failed to save PMES MOV entry."}`
          );
          return;
        }

        uploadedIds.add(queued.id);
        createdItems.push(res.data);
      }

      setPortfolioItems((prev) => [...createdItems.reverse(), ...prev]);
      clearMovFileSelection();
      setMovDraftTarget(null);
    } finally {
      setIsSavingMov(false);
    }
  };

  const handleDeleteMov = async (mov: PMESPortfolioItem) => {
    const res = await deletePMESPortfolioItem(mov.id, mov.document_url);
    if (res.success) {
      setPortfolioItems((prev) => prev.filter((item) => item.id !== mov.id));
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <PageHeader
        title="PMES & COT"
        onRefresh={loadData}
        isRefreshing={isLoading}
        primaryAction={
          effectivePrivileged
            ? {
                label: "Log COT Observation",
                icon: <PlusCircle className="w-4 h-4" />,
                onClick: () => setIsNewObsModalOpen(true),
              }
            : undefined
        }
      />

      {/* Tabs + Inline Dual-Role Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="PMES, COT and PPST Sections"
          className="flex flex-wrap items-center gap-1 p-1 bg-[#FFFFFF] border border-[#E3DDD1] rounded-xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "cot"}
            onClick={() => setActiveTab("cot")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "cot"
                ? "bg-[#E6EFEA] text-[#0F3D2E]"
                : "text-[#5C6660] hover:text-[#1C2420]"
            }`}
          >
            <Award className="w-4 h-4" />
            <span>COT Observations ({observations.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "pmes"}
            onClick={() => setActiveTab("pmes")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "pmes"
                ? "bg-[#E6EFEA] text-[#0F3D2E]"
                : "text-[#5C6660] hover:text-[#1C2420]"
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>PMES COI &amp; NCOI ({portfolioItems.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "ppst"}
            onClick={() => setActiveTab("ppst")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "ppst"
                ? "bg-[#E6EFEA] text-[#0F3D2E]"
                : "text-[#5C6660] hover:text-[#1C2420]"
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>PPST (Teacher&apos;s Bible • 37 Strands)</span>
          </button>
        </div>

        {isPrivileged && (
          <div className="flex items-center p-1 bg-[#FFFFFF] border border-[#E3DDD1] rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode("my-portfolio")}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                viewMode === "my-portfolio"
                  ? "bg-[#0F3D2E] text-[#FFFFFF]"
                  : "text-[#5C6660] hover:text-[#1C2420]"
              }`}
            >
              My PMES &amp; MOVs
            </button>
            <button
              type="button"
              onClick={() => setViewMode("supervisor")}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                viewMode === "supervisor"
                  ? "bg-[#0F3D2E] text-[#FFFFFF]"
                  : "text-[#5C6660] hover:text-[#1C2420]"
              }`}
            >
              School COT Observer
            </button>
          </div>
        )}
      </div>

      {/* Official PMES & COT Reference Drive Citation */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E3DDD1] text-xs">
        <div className="flex items-center gap-2 text-[#5C6660] min-w-0 flex-wrap">
          <FileText className="w-4 h-4 text-[#0F3D2E] shrink-0" />
          <span>Official PMES &amp; COT Reference Repository:</span>
          <a
            href={PMES_REFERENCE_DRIVE.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${PMES_REFERENCE_DRIVE.title} in Google Drive (opens in a new tab)`}
            className="inline-flex items-center gap-1 font-bold text-[#0F3D2E] underline decoration-[#B8CEC5] underline-offset-2 hover:text-[#0A2B20] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#0F3D2E] rounded"
          >
            <span>{PMES_REFERENCE_DRIVE.title}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
        <a
          href={PMES_REFERENCE_DRIVE.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${PMES_REFERENCE_DRIVE.title} folder in Google Drive (opens in a new tab)`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E6EFEA] hover:bg-[#D4E6DC] text-[#0F3D2E] border border-[#B8CEC5] font-bold text-[11px] transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#0F3D2E] shrink-0"
        >
          <span>Open Reference Drive</span>
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      </div>

      {/* Main Content */}
      {isLoading ? (
        <div className="py-16 text-center text-sand-500 space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto text-cyprus-800" />
          <p className="text-xs">Loading PMES, COT &amp; PPST records...</p>
        </div>
      ) : activeTab === "cot" ? (
        /* ==================== TAB 1: COT OBSERVATIONS ==================== */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-sand-600">
                COT Observation Cycles
              </h3>
              <span className="text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                SY 2026–2027: 1 Evaluative COT
              </span>
            </div>

            {observations.length === 0 ? (
              <div className="p-6 rounded-2xl bg-white border border-sand-200 text-center text-xs text-sand-500 space-y-1">
                <p>No classroom observations recorded yet.</p>
                <p className="text-[11px] text-sand-400">
                  Under DM-OSEC-OUHRODI-2026-0003, 1 full-period evaluative COT in Term 2 or Term 3 satisfies SY 2026–2027.
                </p>
              </div>
            ) : (
              observations.map((obs) => (
                <div
                  key={obs.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedObservation(obs)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedObservation(obs);
                    }
                  }}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-2 ${
                    selectedObservation?.id === obs.id
                      ? "bg-white border-cyprus-900 shadow-sm"
                      : "bg-white/60 border-sand-200 hover:border-sand-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-cyprus-900">
                      {obs.observation_period}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E6EFEA] text-[#0F3D2E] border border-[#B8CEC5]">
                      COT Mean: {Number(obs.average_rating).toFixed(2)}
                    </span>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold text-cyprus-900">
                      {obs.teacher?.full_name || "Faculty Member"}
                    </h4>
                    <p className="text-[11px] text-sand-600 mt-0.5">
                      {obs.subject?.subject_name} • Gr. {obs.section?.grade_level}-
                      {obs.section?.section_name}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-sand-100 flex items-center justify-between text-[11px] text-sand-500">
                    <span>{obs.observation_date}</span>
                    <span className="font-medium text-teal-600">{obs.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="lg:col-span-2">
            {selectedObservation ? (
              (() => {
                const scale = inferCotScaleFromRatings(selectedObservation.indicator_ratings);
                const pmesConv = convertCotMeanToPmesRating(
                  Number(selectedObservation.average_rating),
                  scale.min,
                  scale.max
                );
                const entries = Object.entries(selectedObservation.indicator_ratings || {});

                return (
                  <div className="bg-white rounded-3xl border border-sand-200 p-6 shadow-xs space-y-6">
                    <div className="flex flex-wrap items-start justify-between pb-4 border-b border-sand-200 gap-4">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-cyprus-900 text-white shadow-xs">
                            {selectedObservation.observation_period}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sand-100 text-cyprus-900 border border-sand-200">
                            {scale.bracketLabel}
                          </span>
                        </div>
                        <h2 className="text-lg font-bold text-cyprus-900 font-display mt-1.5">
                          {selectedObservation.teacher?.full_name}
                        </h2>
                        <p className="text-xs text-sand-600 mt-0.5">
                          Observer: {selectedObservation.observer?.full_name || "School Head"} • Date:{" "}
                          {selectedObservation.observation_date}
                        </p>
                      </div>

                      <div className="text-right space-y-1">
                        <div className="text-[10px] uppercase font-bold text-sand-600">
                          COT Mean &amp; PMES Rating
                        </div>
                        <div className="text-2xl font-black text-crimson-600 font-display">
                          {Number(selectedObservation.average_rating).toFixed(2)}
                          <span className="text-xs font-normal text-sand-500">
                            {" "}
                            / {scale.max}.00
                          </span>
                        </div>
                        <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-900">
                          PMES: {pmesConv.pmesScore.toFixed(2)} • {pmesConv.adjectival}
                        </div>
                      </div>
                    </div>

                    {/* COI Indicators Rubric Grid */}
                    <div className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-cyprus-900">
                        {entries.length} Classroom Observable Indicators (COIs) Rating
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {entries.map(([ind, rating]) => {
                          const meta = resolveCotIndicatorMeta(ind);
                          return (
                            <div
                              key={ind}
                              className="p-3 rounded-xl bg-sand-50 border border-sand-200 flex items-start justify-between gap-2"
                              title={meta.description || meta.strandTitle}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-cyprus-900">
                                  COI {meta.code}
                                </div>
                                <div className="text-[11px] text-sand-700 line-clamp-2 leading-tight mt-0.5">
                                  {meta.strandTitle}
                                </div>
                              </div>
                              <span className="w-7 h-7 rounded-lg bg-cyprus-900 text-white font-bold text-xs flex items-center justify-center shrink-0">
                                {rating}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Qualitative Feedback */}
                    <div className="space-y-3 pt-2">
                      {selectedObservation.strengths && (
                        <div className="p-4 rounded-2xl bg-teal-50/70 border border-teal-200 space-y-1">
                          <h4 className="text-xs font-bold text-teal-900 uppercase tracking-wide">
                            Commendable Strengths
                          </h4>
                          <p className="text-xs text-teal-800 leading-relaxed">
                            {selectedObservation.strengths}
                          </p>
                        </div>
                      )}

                      {selectedObservation.areas_for_improvement && (
                        <div className="p-4 rounded-2xl bg-[#FBECEF]/60 border border-[#F3B8C2] space-y-1">
                          <h4 className="text-xs font-bold text-[#9E1B32] uppercase tracking-wide">
                            Instructional Growth Recommendations
                          </h4>
                          <p className="text-xs text-[#1C2420] leading-relaxed">
                            {selectedObservation.areas_for_improvement}
                          </p>
                        </div>
                      )}

                      {selectedObservation.post_conference_notes && (
                        <div className="p-4 rounded-2xl bg-sand-50 border border-sand-200 space-y-1">
                          <h4 className="text-xs font-bold text-cyprus-900 uppercase tracking-wide">
                            Post-Conference Agreement Notes
                          </h4>
                          <p className="text-xs text-sand-700 leading-relaxed">
                            {selectedObservation.post_conference_notes}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="p-12 text-center text-sand-500 bg-white rounded-2xl border border-sand-200 text-xs">
                Select an observation session to view COT rubric ratings, PMES equivalents, and post-conference notes.
              </div>
            )}
          </div>
        </div>
      ) : activeTab === "pmes" ? (
        /* ==================== TAB 2: PMES COI & NCOI YEAR-BY-YEAR MATRIX ==================== */
        <div className="space-y-5">
          {/* Multi-Year Selector + Career Stage + Profile Detection + COI/NCOI Filters */}
          <div className="bg-white rounded-2xl border border-[#E3DDD1] p-4 shadow-xs space-y-4">
            {/* Profile Position / Career Stage Status Strip */}
            <div
              className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 text-xs ${
                profileCareerDetection.isDetectedFromProfile
                  ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                  : "bg-amber-50 border-amber-200 text-amber-950"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <UserCheck className="w-4 h-4 shrink-0" />
                {profileCareerDetection.isDetectedFromProfile ? (
                  <span>
                    Profile Position:{" "}
                    <strong>{profile?.designation || profileCareerDetection.matchedPositionLabel}</strong>
                    {" → "}
                    <strong>
                      {COT_BRACKETS[profileCareerDetection.bracketId!].careerStageLabel}
                    </strong>{" "}
                    ({COT_BRACKETS[profileCareerDetection.bracketId!].positionLabel} •{" "}
                    {COT_BRACKETS[profileCareerDetection.bracketId!].ppstStageBadge})
                  </span>
                ) : (
                  <span>
                    Teaching position not yet tagged to a Teacher I–VII / Master Teacher I–V rank
                    {profile?.designation ? ` (Current profile: "${profile.designation}")` : ""}.{" "}
                    <strong>Choose your Career Stage below.</strong>
                  </span>
                )}
              </div>

              {profileCareerDetection.isDetectedFromProfile &&
                profileCareerDetection.bracketId !== selectedBracketId && (
                  <button
                    type="button"
                    onClick={handleResetToProfileBracket}
                    className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-bold text-[11px] hover:bg-emerald-100 cursor-pointer shrink-0"
                  >
                    Reset to Profile Position
                  </button>
                )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Year 1 / Year 2 / Year 3 Switcher */}
              <div className="flex flex-wrap items-center gap-1.5">
                {PMES_YEAR_SCHEDULES.map((yr) => {
                  const active = selectedPmesYear === yr.schoolYear;
                  return (
                    <button
                      key={yr.schoolYear}
                      type="button"
                      onClick={() => setSelectedPmesYear(yr.schoolYear)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border ${
                        active
                          ? "bg-[#0F3D2E] text-white border-[#0F3D2E] shadow-xs"
                          : "bg-sand-50 text-cyprus-900 border-sand-200 hover:bg-sand-100"
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>{yr.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* 4-Tier Career Stage Selector */}
              <div className="flex items-center gap-2 flex-wrap">
                <label
                  htmlFor="pmes-career-stage"
                  className="text-[11px] font-bold text-sand-700"
                >
                  Career Stage:
                </label>
                <select
                  id="pmes-career-stage"
                  value={selectedBracketId}
                  onChange={(e) => handleSelectBracket(e.target.value as PMESCotBracketId)}
                  className="px-3 py-1.5 rounded-xl border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
                >
                  {PMES_BRACKET_ORDER.map((id) => {
                    const b = COT_BRACKETS[id];
                    return (
                      <option key={id} value={id}>
                        {b.careerStageLabel} ({b.positionLabel} • .{b.indicatorSuffix} • COT{" "}
                        {b.scaleMin}–{b.scaleMax})
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {/* Yearly Policy Banner & Counts */}
            <div className="rounded-xl bg-[#FAF8F5] border border-sand-200 p-3 flex flex-wrap items-start justify-between gap-3 text-xs">
              <div className="space-y-1 max-w-3xl">
                <div className="font-bold text-cyprus-900 flex items-center gap-1.5 flex-wrap">
                  <Sparkles className="w-3.5 h-3.5 text-crimson-600 shrink-0" />
                  <span>{activeYearSchedule.policyBasis}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E6EFEA] text-[#0F3D2E] border border-[#B8CEC5]">
                    {activeBracket.careerStageLabel} ({activeBracket.positionLabel})
                  </span>
                </div>
                <p className="text-[11px] text-sand-700 leading-relaxed">
                  {activeYearSchedule.cotPolicyNote}
                </p>
                {selectedPmesYear === "SY 2026-2027" && (
                  <p className="text-[11px] text-emerald-950 bg-emerald-50/70 border border-emerald-200 rounded-lg px-2.5 py-1.5 leading-relaxed">
                    <strong>SY 2026–2027 Safeguards (Supplemental Guidance, Dec 1, 2026):</strong>{" "}
                    Term 1 evaluative observations count; teachers with 2 observations completed before Dec 1, 2026 may keep the higher COI rating; unrated COIs are covered via observer notes or Reflection Journal (Annex A) + existing MOVs.
                  </p>
                )}
                <p className="text-[11px] text-sand-600">
                  <strong>Stage Rubric &amp; Weights:</strong> {activeBracket.ppstStageBadge} •{" "}
                  {activeBracket.weightSummary}
                </p>
                {activeYearSchedule.suspendedNote && (
                  <p className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 inline-block">
                    {activeYearSchedule.suspendedNote}
                  </p>
                )}
              </div>

              {/* Type Filter Chips */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setPmesTypeFilter("ALL")}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border ${
                    pmesTypeFilter === "ALL"
                      ? "bg-cyprus-900 text-white border-cyprus-900"
                      : "bg-white text-cyprus-900 border-sand-300 hover:bg-sand-100"
                  }`}
                >
                  All ({allYearIndicators.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPmesTypeFilter("COI")}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border ${
                    pmesTypeFilter === "COI"
                      ? "bg-emerald-700 text-white border-emerald-700"
                      : "bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100"
                  }`}
                >
                  COI ({coiTotalCount})
                </button>
                <button
                  type="button"
                  onClick={() => setPmesTypeFilter("NCOI")}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border ${
                    pmesTypeFilter === "NCOI"
                      ? "bg-amber-700 text-white border-amber-700"
                      : "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100"
                  }`}
                >
                  NCOI ({ncoiTotalCount})
                </button>
              </div>
            </div>
          </div>

          {/* Indicator Cards for Selected School Year & Career Stage */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {yearIndicatorsWithDetails.map((item) => {
              const linkedMovs = portfolioItems.filter((p) => {
                const linkedTag = (p.linked_document_type || "").trim();
                if (linkedTag.startsWith(`${selectedPmesYear}|${item.strandCode}|`)) {
                  return true;
                }
                return (
                  p.objective_description.includes(item.fullCode) ||
                  p.objective_description.includes(`${item.strandCode}.`)
                );
              });

              return (
                <div
                  key={`${selectedPmesYear}-${selectedBracketId}-${item.fullCode}`}
                  className="bg-white rounded-2xl border border-sand-200 p-5 shadow-xs flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-cyprus-900 text-white">
                          {item.fullCode}
                          {item.isCoreRepeating ? "*" : ""}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                            item.type === "COI"
                              ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                              : "bg-amber-50 text-amber-900 border-amber-200"
                          }`}
                        >
                          {item.type}
                        </span>
                        {item.isContextSpecific && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-900 border border-sky-200">
                            {item.strandCode === "3.5" ? "Context-Specific (IP)" : "IP Rule Linked"}
                          </span>
                        )}
                        {item.isDualFunction && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-900 border border-purple-200">
                            COT + Mentoring MOV
                          </span>
                        )}
                        {item.isCoreRepeating && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sand-100 text-sand-700 border border-sand-200">
                            Repeating Core
                          </span>
                        )}
                      </div>

                      <span className="text-[11px] font-semibold text-sand-600">
                        Obj. {item.orderIndex} • {item.cotLevelsLabel}
                      </span>
                    </div>

                    <h3 className="text-xs font-bold text-cyprus-900 font-display">
                      {item.strandTitle}
                    </h3>
                    <p className="text-xs text-sand-800 leading-relaxed">
                      {item.statement}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-sand-100 space-y-2.5">
                    <div className="flex items-start justify-between gap-2 text-[11px]">
                      <div className="text-sand-600 space-y-1">
                        <strong className="text-cyprus-900 block">MOVs:</strong>
                        {item.movOptions.length > 1 ? (
                          <ul className="list-disc pl-4 space-y-0.5 text-sand-700">
                            {item.movOptions.map((opt) => (
                              <li key={opt}>{opt}</li>
                            ))}
                          </ul>
                        ) : (
                          <span>{item.suggestedMovs}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenMovModal(item)}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E6EFEA] hover:bg-[#D4E6DD] text-[#0F3D2E] font-bold text-[11px] transition-colors cursor-pointer"
                      >
                        <PlusCircle className="w-3 h-3" />
                        <span>Log MOV</span>
                      </button>
                    </div>

                    {linkedMovs.length > 0 && (
                      <div className="space-y-1.5">
                        {linkedMovs.map((mov) => {
                          const isPic = Boolean(
                            mov.document_url &&
                              /\.(jpg|jpeg|png|webp)(\?|$)/i.test(mov.document_url)
                          );
                          return (
                            <div
                              key={mov.id}
                              className="p-2 rounded-xl bg-sand-50 border border-sand-200 flex items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                {isPic && mov.document_url ? (
                                  <a
                                    href={mov.document_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-8 h-8 rounded-lg overflow-hidden border border-sand-300 shrink-0 block"
                                    title="Open attached picture"
                                  >
                                    <img
                                      src={mov.document_url}
                                      alt={mov.document_name || "MOV evidence"}
                                      className="w-full h-full object-cover"
                                    />
                                  </a>
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="font-semibold text-cyprus-900 truncate">
                                    {mov.mov_type}
                                  </div>
                                  {mov.document_url ? (
                                    <a
                                      href={mov.document_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[10px] font-semibold text-[#0F3D2E] hover:underline inline-flex items-center gap-1 max-w-full"
                                    >
                                      {isPic ? (
                                        <ImageIcon className="w-3 h-3 shrink-0" />
                                      ) : (
                                        <FileText className="w-3 h-3 shrink-0" />
                                      )}
                                      <span className="truncate">
                                        {mov.document_name || "View Attached Supporting File"}
                                      </span>
                                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                    </a>
                                  ) : (
                                    mov.document_name && (
                                      <span className="text-[10px] text-sand-600 block truncate">
                                        {mov.document_name}
                                      </span>
                                    )
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-bold">
                                  {mov.status}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteMov(mov)}
                                  aria-label="Remove MOV entry"
                                  className="p-1 text-sand-500 hover:text-crimson-600 cursor-pointer"
                                  title="Remove MOV entry"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* ==================== TAB 3: PPST ("TEACHER'S BIBLE") ==================== */
        <div className="space-y-5">
          {/* Overview Banner */}
          <div className="bg-white rounded-2xl border border-[#E3DDD1] p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-950 text-[10px] font-bold uppercase tracking-wider">
                  <BookOpen className="w-3 h-3" />
                  <span>DepEd Order No. 42, s. 2017</span>
                </div>
                <h2 className="text-base font-bold text-cyprus-900 font-display">
                  Philippine Professional Standards for Teachers (PPST) — Teacher&apos;s Bible
                </h2>
                <p className="text-xs text-sand-700 leading-relaxed">
                  Complete reference of all <strong>7 Domains</strong>,{" "}
                  <strong>37 Strands</strong>, and <strong>4 Career Stages</strong> (148 total
                  indicators), cross-tagged with their exact PMES Multi-Year COI/NCOI schedule
                  across SY 2025–2026, SY 2026–2027, and SY 2027–2028.
                </p>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center shrink-0">
                <div className="px-3 py-2 rounded-xl bg-sand-50 border border-sand-200">
                  <div className="text-base font-black text-cyprus-900">7</div>
                  <div className="text-[10px] font-semibold text-sand-600 uppercase">Domains</div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-sand-50 border border-sand-200">
                  <div className="text-base font-black text-cyprus-900">37</div>
                  <div className="text-[10px] font-semibold text-sand-600 uppercase">Strands</div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-base font-black text-emerald-900">{ppstTotalCoiCount}</div>
                  <div className="text-[10px] font-semibold text-emerald-800 uppercase">COIs</div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-base font-black text-amber-900">{ppstTotalNcoiCount}</div>
                  <div className="text-[10px] font-semibold text-amber-800 uppercase">NCOIs</div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-sand-50 border border-sand-200">
                  <div className="text-base font-black text-cyprus-900">4</div>
                  <div className="text-[10px] font-semibold text-sand-600 uppercase">Stages</div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-base font-black text-emerald-900">148</div>
                  <div className="text-[10px] font-semibold text-emerald-800 uppercase">
                    Indicators
                  </div>
                </div>
              </div>
            </div>

            {/* Search + Domain Pills + Career Stage Filter */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-sand-200">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-sand-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={ppstSearch}
                  onChange={(e) => setPpstSearch(e.target.value)}
                  placeholder="Search PPST strand (e.g. 1.5, literacy, ICT, HOTS, discipline, IP)..."
                  aria-label="Search PPST domains and indicators"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-sand-300 bg-white text-xs text-cyprus-900 focus:outline-hidden focus:ring-2 focus:ring-cyprus-700"
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <label
                  htmlFor="ppst-position-bracket"
                  className="text-[11px] font-bold text-sand-700"
                >
                  My Position / Career Stage:
                </label>
                <select
                  id="ppst-position-bracket"
                  value={selectedBracketId}
                  onChange={(e) => handleSelectBracket(e.target.value as PMESCotBracketId)}
                  className="px-3 py-2 rounded-xl border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
                >
                  {PMES_BRACKET_ORDER.map((id) => {
                    const b = COT_BRACKETS[id];
                    return (
                      <option key={id} value={id}>
                        {b.careerStageLabel} ({b.positionLabel} • .{b.indicatorSuffix})
                      </option>
                    );
                  })}
                </select>

                <label
                  htmlFor="ppst-stage-filter"
                  className="text-[11px] font-bold text-sand-700"
                >
                  PPST View:
                </label>
                <select
                  id="ppst-stage-filter"
                  value={ppstStageFilter}
                  onChange={(e) =>
                    setPpstStageFilter(e.target.value as "ALL" | PPSTCareerStage)
                  }
                  className="px-3 py-2 rounded-xl border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
                >
                  <option value="ALL">Compare All 4 Stages (.1–.4)</option>
                  {PPST_CAREER_STAGES.map((st) => (
                    <option key={st.key} value={st.key}>
                      {st.title} (.{st.suffix})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Domain Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPpstDomainFilter("ALL")}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border ${
                  ppstDomainFilter === "ALL"
                    ? "bg-[#0F3D2E] text-white border-[#0F3D2E]"
                    : "bg-sand-50 text-cyprus-900 border-sand-200 hover:bg-sand-100"
                }`}
              >
                All Domains ({PPST_STRANDS.length})
              </button>
              {PPST_DOMAINS.map((dom) => (
                <button
                  key={dom.domainNumber}
                  type="button"
                  onClick={() => setPpstDomainFilter(dom.domainNumber)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border ${
                    ppstDomainFilter === dom.domainNumber
                      ? "bg-[#0F3D2E] text-white border-[#0F3D2E]"
                      : "bg-sand-50 text-cyprus-900 border-sand-200 hover:bg-sand-100"
                  }`}
                  title={dom.title}
                >
                  D{dom.domainNumber}: {dom.shortTitle}
                </button>
              ))}

              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={() => setPpstTypeFilter("ALL")}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border ${
                    ppstTypeFilter === "ALL"
                      ? "bg-cyprus-900 text-white border-cyprus-900"
                      : "bg-white text-cyprus-900 border-sand-300 hover:bg-sand-100"
                  }`}
                >
                  All (37)
                </button>
                <button
                  type="button"
                  onClick={() => setPpstTypeFilter("COI")}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border ${
                    ppstTypeFilter === "COI"
                      ? "bg-emerald-700 text-white border-emerald-700"
                      : "bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100"
                  }`}
                >
                  COI ({ppstTotalCoiCount})
                </button>
                <button
                  type="button"
                  onClick={() => setPpstTypeFilter("NCOI")}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border ${
                    ppstTypeFilter === "NCOI"
                      ? "bg-amber-700 text-white border-amber-700"
                      : "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100"
                  }`}
                >
                  NCOI ({ppstTotalNcoiCount})
                </button>
              </div>
            </div>

            {/* Active Career Stage Guidance Strip inside PPST Bible */}
            <div className="rounded-xl bg-[#FAF8F5] border border-sand-200 px-3.5 py-2.5 text-[11px] text-sand-700 flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong className="text-cyprus-900">
                  Active Stage ({activeBracket.careerStageLabel} • {activeBracket.positionLabel}):
                </strong>{" "}
                {
                  PPST_CAREER_STAGES.find((s) => s.key === activeBracket.careerStageKey)
                    ?.pmesNote
                }
              </div>
              <span className="font-bold text-[#0F3D2E]">
                Schedule tags below reflect .{activeBracket.indicatorSuffix} ({activeBracket.careerStageLabel})
              </span>
            </div>
          </div>

          {/* 37 PPST Strands List */}
          <div className="space-y-3">
            {filteredPpstStrands.length === 0 ? (
              <div className="bg-white rounded-2xl border border-sand-200 p-10 text-center text-xs text-sand-600">
                No PPST indicators matched &ldquo;{ppstSearch}&rdquo;. Try another keyword or clear the domain filter.
              </div>
            ) : (
              filteredPpstStrands.map((strand) => {
                const yearTags = strandScheduleTags.get(strand.strandCode) || [];
                const visibleStages =
                  ppstStageFilter === "ALL"
                    ? PPST_CAREER_STAGES
                    : PPST_CAREER_STAGES.filter((s) => s.key === ppstStageFilter);

                return (
                  <div
                    key={strand.strandCode}
                    className="bg-white rounded-2xl border border-sand-200 p-5 shadow-xs space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-cyprus-900 text-white">
                            Strand {strand.strandCode}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              getPpstStrandType(strand.strandCode) === "COI"
                                ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                                : "bg-amber-50 text-amber-900 border-amber-200"
                            }`}
                          >
                            {getPpstStrandType(strand.strandCode)}
                          </span>
                          <span className="text-[11px] font-bold text-sand-600 uppercase">
                            Domain {strand.domainNumber} • {strand.domainTitle}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-cyprus-900 font-display mt-1">
                          {strand.strandTitle}
                        </h3>
                      </div>

                      {/* Multi-Year PMES Schedule Tags (Stage-Aware) */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {yearTags.map((tag) => (
                          <span
                            key={`${strand.strandCode}-y${tag.yearNumber}`}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              tag.type === "COI"
                                ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                                : "bg-amber-50 text-amber-900 border-amber-200"
                            }`}
                            title={`${tag.schoolYear} • ${tag.fullCode} (${tag.type})`}
                          >
                            Y{tag.yearNumber} ({tag.schoolYear.replace("SY ", "")}): {tag.fullCode} •{" "}
                            {tag.type}
                            {tag.isDualFunction ? " + Mentor" : ""}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div
                      className={`grid grid-cols-1 ${
                        visibleStages.length > 1 ? "md:grid-cols-2 lg:grid-cols-4" : ""
                      } gap-2.5`}
                    >
                      {visibleStages.map((stage) => {
                        const isActiveUserStage = stage.key === activeBracket.careerStageKey;
                        return (
                          <div
                            key={stage.key}
                            className={`p-3 rounded-xl border text-xs space-y-1 ${
                              isActiveUserStage
                                ? "bg-[#E6EFEA]/70 border-[#0F3D2E]/40 ring-1 ring-[#0F3D2E]/20"
                                : stage.key === "highly_proficient"
                                  ? "bg-amber-50/40 border-amber-200"
                                  : "bg-sand-50 border-sand-200"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-extrabold text-cyprus-900 text-[11px]">
                                {strand.strandCode}.{stage.suffix}
                                {isActiveUserStage ? " (Your Stage)" : ""}
                              </span>
                              <span className="text-[10px] font-semibold text-sand-600 text-right">
                                {stage.plantillaHint}
                              </span>
                            </div>
                            <p className="text-[11px] text-sand-800 leading-relaxed">
                              {strand.stages[stage.key]}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* New COT Observation Modal */}
      {isNewObsModalOpen && activeTerm && profile && (
        <NewCOTObservationModal
          isOpen={isNewObsModalOpen}
          onClose={() => setIsNewObsModalOpen(false)}
          termId={activeTerm.id}
          observerId={profile.id}
          teachers={teachers}
          subjects={subjects}
          sections={sections}
          defaultSchoolYear={getDefaultPmesSchoolYear(activeTerm.school_year)}
          defaultBracketId={selectedBracketId}
          onObservationCreated={handleObservationCreated}
        />
      )}

      {/* Log PMES MOV Modal */}
      {movDraftTarget && activeTerm && profile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="log-mov-title"
        >
          <div className="bg-white border border-sand-200 rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#0F3D2E] text-white flex items-center justify-center shrink-0">
                  <ClipboardCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="log-mov-title" className="text-sm font-bold text-cyprus-900">
                    Log PMES MOV Evidence ({movDraftTarget.indicatorCode})
                  </h3>
                  <p className="text-[11px] text-sand-600">
                    {selectedPmesYear} • {movDraftTarget.type}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseMovModal}
                aria-label="Close MOV modal"
                className="p-1.5 rounded-lg text-sand-500 hover:bg-sand-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {movUploadError && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-crimson-50 border border-crimson-200 text-crimson-900 text-xs flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 text-crimson-600" />
                <span>{movUploadError}</span>
              </div>
            )}

            <form onSubmit={handleSaveMov} className="space-y-3">
              <div>
                <label
                  htmlFor="mov-type-select"
                  className="block text-xs font-semibold text-cyprus-900 mb-1"
                >
                  Means of Verification (MOV) Type
                </label>
                <select
                  id="mov-type-select"
                  value={movTypeSelection}
                  onChange={(e) => setMovTypeSelection(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-sand-300 bg-white text-xs text-cyprus-900"
                >
                  {movDraftTarget.movOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                  <option value={CUSTOM_MOV_OPTION}>Other / Write manually...</option>
                </select>

                {movTypeSelection === CUSTOM_MOV_OPTION && (
                  <input
                    id="mov-type-custom-input"
                    type="text"
                    required
                    value={customMovTypeInput}
                    onChange={(e) => setCustomMovTypeInput(e.target.value)}
                    placeholder="Type custom MOV (e.g. Action Research Brief, Observation Notes)"
                    aria-label="Custom Means of Verification Type"
                    className="mt-2 w-full px-3 py-2 rounded-xl border border-sand-300 text-xs text-cyprus-900"
                  />
                )}
              </div>

              <div>
                <label
                  htmlFor="mov-doc-name"
                  className="block text-xs font-semibold text-cyprus-900 mb-1"
                >
                  Artifact Title / Reference Note (Optional)
                </label>
                <div className="relative">
                  <FileText className="w-3.5 h-3.5 text-sand-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="mov-doc-name"
                    type="text"
                    value={movDocNameInput}
                    onChange={(e) => setMovDocNameInput(e.target.value)}
                    placeholder="e.g. Term 2 Week 3 Approved DLL / Item Analysis Sheet"
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-sand-300 text-xs text-cyprus-900"
                  />
                </div>
              </div>

              {/* Supporting Document / PDF / Picture Upload (Multiple Files Allowed) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="mov-file-upload"
                    className="block text-xs font-semibold text-cyprus-900"
                  >
                    Upload Supporting Documents, PDFs, or Pictures
                  </label>
                  {movFiles.length > 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900">
                      {movFiles.length} {movFiles.length === 1 ? "file" : "files"} selected
                    </span>
                  )}
                </div>

                {movFiles.length > 0 && (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {movFiles.map((entry) => (
                      <div
                        key={entry.id}
                        className="p-2 rounded-xl border border-emerald-300 bg-emerald-50/70 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {entry.previewUrl ? (
                            <img
                              src={entry.previewUrl}
                              alt={entry.file.name}
                              className="w-9 h-9 rounded-lg object-cover border border-emerald-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-white border border-emerald-200 flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4 text-emerald-700" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-cyprus-900 truncate">
                              {entry.file.name}
                            </div>
                            <div className="text-[10px] text-emerald-800">
                              {(entry.file.size / (1024 * 1024) >= 0.1
                                ? `${(entry.file.size / (1024 * 1024)).toFixed(2)} MB`
                                : `${Math.max(1, Math.round(entry.file.size / 1024))} KB`)}{" "}
                              • Ready
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveMovFile(entry.id)}
                          aria-label={`Remove ${entry.file.name}`}
                          className="p-1.5 rounded-lg text-sand-600 hover:text-crimson-600 hover:bg-white cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <label
                  htmlFor="mov-file-upload"
                  className="flex flex-col items-center justify-center gap-1.5 p-3.5 rounded-xl border-2 border-dashed border-sand-300 bg-[#FAF8F5] hover:bg-sand-100/70 transition-colors cursor-pointer text-center"
                >
                  <Upload className="w-5 h-5 text-[#0F3D2E]" />
                  <span className="text-xs font-semibold text-cyprus-900">
                    {movFiles.length > 0
                      ? "Add more PDFs, Word/Excel/PPT, or Pictures"
                      : "Click to choose 1 or more PDFs, Docs, or Pictures"}
                  </span>
                  <span className="text-[10px] text-sand-600">
                    Multiple files supported (.pdf ≤ 25MB, docs ≤ 15MB, sheets ≤ 5MB, images ≤ 10MB)
                  </span>
                  <input
                    id="mov-file-upload"
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.jpg,.jpeg,.png,.webp"
                    onChange={handleSelectMovFiles}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCloseMovModal}
                  disabled={isSavingMov}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold border border-sand-300 text-cyprus-900 hover:bg-sand-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingMov}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold bg-[#0F3D2E] hover:bg-[#0A2E22] text-white cursor-pointer disabled:opacity-50"
                >
                  {isSavingMov
                    ? movFiles.length > 0
                      ? `Uploading ${movFiles.length} file${movFiles.length > 1 ? "s" : ""}...`
                      : "Saving..."
                    : movFiles.length > 1
                      ? `Upload & Save (${movFiles.length} Files)`
                      : "Save MOV"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

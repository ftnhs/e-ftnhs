import React, { useState, useEffect, useMemo, useCallback } from"react";
import { schoolReferenceService } from"../../../services/schoolReferenceService";
import type {
  SchoolSettings,
  AcademicTerm,
  Section,
  Department,
  Subject,
  TimeSlot,
  TimeSlotOverride,
  TimeSlotScopeType,
  ResolvedTimeSlot,
  Room,
  Profile,
  SubjectCategory,
  SubjectCurriculumVersion,
} from"../../../types";
import { resolveTimeSlotsForSection } from "../../../services/timetableService";
import {
  SSHS_TRACK_OPTIONS,
  defaultCategoryForGrade,
  defaultCurriculumVersionForGrade,
  isOldShsGrade12ForSchoolYear,
  isSshsGrade,
} from "../../../utils/shsCurriculum";
import { SelectTermSubjectsModal } from "./SelectTermSubjectsModal";
import {
  PopulateTermSubjectsModal,
  type PopulateTermSubjectsMode,
} from "./PopulateTermSubjectsModal";
import {
  School,
  Calendar,
  Users,
  BookOpen,
  Clock,
  Building2,
  Briefcase,
  Plus,
  Edit,
  Trash2,
  CheckCircle,
  Save,
  Search,
  AlertCircle,
  X,
  RotateCcw,
  Layers,
  CheckSquare,
} from"lucide-react";

interface SchoolSettingsDashboardProps {
  facultyList: Profile[];
  onRefresh?: () => void;
}

type SettingsTab =
  |"school_info"
  |"academic_terms"
  |"sections"
  |"departments"
  |"subjects"
  |"time_slots"
  |"rooms";

export const SchoolSettingsDashboard: React.FC<SchoolSettingsDashboardProps> = ({
  facultyList,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>("school_info");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [timeSlotOverrides, setTimeSlotOverrides] = useState<TimeSlotOverride[]>([]);
  const [bellSections, setBellSections] = useState<Section[]>([]);
  const [bellScope, setBellScope] = useState<"BASE" | TimeSlotScopeType>("BASE");
  const [selectedBellSectionId, setSelectedBellSectionId] = useState<string>("");
  const [toastMessage, setToastMessage] = useState<{
    text: string;
    type:"success" |"error";
  } | null>(null);

  // Data states
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings>({
    id:"default-settings",
    school_name:"FERMIN TAYABAS NATIONAL HIGH SCHOOL",
    school_id:"302851",
    region:"REGION VII",
    division:"DIVISION OF BOHOL",
    district:"DISTRICT OF CALAPE",
    address:"Cabayugan, Calape, Bohol",
    principal_name:"Pee Jay Baslan, EdD",
    principal_designation:"School-in-Charge",
    psds_name:"MA. TERESITA I. ALAMPAYAN, PhD",
    psds_designation:"Public Schools District Supervisor",
    sds_name:"FAY C. LUAREZ EdD, PhD TM, CESO V",
    sds_designation:"Schools Division Superintendent",
    jhs_coordinator_name:"MAURINE D. CUARIO",
    jhs_coordinator_designation:"Teacher III / JHS Coordinator",
    shs_coordinator_name:"DELLIE T. VIGONTE",
    shs_coordinator_designation:"Teacher III / SHS Coordinator",
  });
  const [terms, setTerms] = useState<AcademicTerm[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [allSections, setAllSections] = useState<Section[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [timeSlots, setTimeSlots] = useState<TimeSlot[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);

  // Search & Filter queries
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGradeFilter, setSelectedGradeFilter] = useState<string>("ALL");
  const [selectedTermFilter, setSelectedTermFilter] = useState<string>("");
  const [selectedSubjectTermId, setSelectedSubjectTermId] = useState<string>("");
  const [selectedSubjectLevel, setSelectedSubjectLevel] = useState<"ALL" | "JHS" | "SHS">("ALL");
  const [selectedSubjectSectionId, setSelectedSubjectSectionId] = useState<string>("ALL");
  const [termSubjectConfigs, setTermSubjectConfigs] = useState<
    Array<{ subject_id: string; minutes_per_week: number | null }>
  >([]);
  const [allTermSubjectRows, setAllTermSubjectRows] = useState<
    Array<{ term_id: string; subject_id: string; minutes_per_week: number | null }>
  >([]);
  const [allTermLoadRefs, setAllTermLoadRefs] = useState<
    Array<{
      id: string;
      term_id: string;
      subject_id: string;
      section_id: string;
      teacher_id: string | null;
      teaching_minutes_weekly: number | null;
      target_minutes_weekly: number | null;
      is_plotted: boolean;
    }>
  >([]);
  const termSubjectIds = useMemo(
    () => termSubjectConfigs.map((c) => c.subject_id),
    [termSubjectConfigs]
  );
  const [termSubjectsTableMissing, setTermSubjectsTableMissing] = useState<boolean>(false);
  const [isSelectTermSubjectsOpen, setIsSelectTermSubjectsOpen] = useState<boolean>(false);
  const [isPopulateTermSubjectsOpen, setIsPopulateTermSubjectsOpen] = useState<boolean>(false);

  // Modal states for CRUD operations
  const [isTermModalOpen, setIsTermModalOpen] = useState(false);
  const [editingTerm, setEditingTerm] = useState<AcademicTerm | null>(null);

  const [isSectionModalOpen, setIsSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<Section | null>(null);

  const [isDeptModalOpen, setIsDeptModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);

  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);

  const [isTimeSlotModalOpen, setIsTimeSlotModalOpen] = useState(false);
  const [editingTimeSlot, setEditingTimeSlot] = useState<TimeSlot | null>(null);

  const [isRoomModalOpen, setIsRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);

  const [isSaving, setIsSaving] = useState(false);

  const showToast = (text: string, type:"success" |"error" ="success") => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  const loadAllReferenceData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [
        settingsData,
        termsData,
        deptsData,
        subjectsData,
        slotsData,
        roomsData,
        allTermSubjectsMeta,
        allSectionsData,
        allLoadRefsData,
      ] = await Promise.all([
        schoolReferenceService.fetchSchoolSettings(),
        schoolReferenceService.fetchAcademicTerms(),
        schoolReferenceService.fetchDepartments(),
        schoolReferenceService.fetchSubjects(),
        schoolReferenceService.fetchTimeSlots(),
        schoolReferenceService.fetchRooms(),
        schoolReferenceService.fetchAllTermSubjects(),
        schoolReferenceService.fetchSections(),
        schoolReferenceService.fetchAllTermLoadRefs(),
      ]);

      // Fetch sections filtered to the active term to avoid showing all 3 terms (30 rows)
      const activeTermId = termsData.find((t) => t.is_active)?.id;
      const sectionsData = activeTermId
        ? allSectionsData.filter((s) => s.term_id === activeTermId)
        : allSectionsData;

      setSchoolSettings(settingsData);
      setTerms(termsData);
      setSections(sectionsData);
      setAllSections(allSectionsData);
      setDepartments(deptsData);
      setSubjects(subjectsData);
      setTimeSlots(slotsData);
      setRooms(roomsData);
      setAllTermSubjectRows(allTermSubjectsMeta.rows);
      setAllTermLoadRefs(allLoadRefsData);
      if (allTermSubjectsMeta.tableMissing) {
        setTermSubjectsTableMissing(true);
      }

      setSelectedTermFilter((prev) => {
        if (prev && (prev ==="ALL" || termsData.some((t) => t.id === prev))) {
          return prev;
        }
        const active = termsData.find((t) => t.is_active) || termsData[0];
        return active?.id ||"ALL";
      });

      setSelectedSubjectTermId((prev) => {
        if (prev && (prev === "MASTER" || termsData.some((t) => t.id === prev))) {
          return prev;
        }
        const active = termsData.find((t) => t.is_active) || termsData[0];
        return active?.id || "MASTER";
      });
    } catch (err) {
      console.error("Error loading school reference data:", err);
      showToast("Error loading reference settings.","error");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllReferenceData();
  }, [loadAllReferenceData]);

  // Re-fetch sections whenever the term filter changes (sections are stored per-term)
  useEffect(() => {
    if (!selectedTermFilter) return;
    const termId = selectedTermFilter === "ALL" ? undefined : selectedTermFilter;
    schoolReferenceService.fetchSections(termId).then(setSections).catch(console.error);
  }, [selectedTermFilter]);

  const refreshSelectedTermSubjects = useCallback(async (termId: string) => {
    if (!termId || termId === "MASTER") {
      setTermSubjectConfigs([]);
      setTermSubjectsTableMissing(false);
      return;
    }
    try {
      const res = await schoolReferenceService.fetchTermSubjectConfigs(termId);
      setTermSubjectConfigs(res.configs);
      setTermSubjectsTableMissing(res.tableMissing);
    } catch (err) {
      console.error("Failed to fetch term subjects:", err);
    }
  }, []);

  useEffect(() => {
    if (!selectedSubjectTermId) return;
    refreshSelectedTermSubjects(selectedSubjectTermId);
  }, [selectedSubjectTermId, refreshSelectedTermSubjects]);

  // Active Term helper
  const activeTerm = useMemo(() => terms.find((t) => t.is_active), [terms]);

  // Load Bell Schedule overrides & active-term sections for section-specific schedules
  const refreshTimeSlotOverrides = useCallback(async () => {
    try {
      const overridesData = await schoolReferenceService.fetchTimeSlotOverrides();
      setTimeSlotOverrides(overridesData);
    } catch (err) {
      console.error("Failed to fetch time slot overrides:", err);
    }
  }, []);

  useEffect(() => {
    refreshTimeSlotOverrides();
  }, [refreshTimeSlotOverrides]);

  useEffect(() => {
    const targetTermId = activeTerm?.id;
    schoolReferenceService
      .fetchSections(targetTermId)
      .then((secs) => {
        setBellSections(secs);
        setSelectedBellSectionId((prev) =>
          prev && secs.some((s) => s.id === prev) ? prev : secs[0]?.id || ""
        );
      })
      .catch(console.error);
  }, [activeTerm?.id, sections]);

  const selectedBellSection = useMemo(
    () => bellSections.find((s) => s.id === selectedBellSectionId) || null,
    [bellSections, selectedBellSectionId]
  );

  const displayedBellSlots = useMemo<ResolvedTimeSlot[]>(() => {
    if (bellScope === "BASE") {
      return timeSlots.map((slot) => ({
        ...slot,
        override_scope: null,
        override_id: null,
        is_overridden: false,
      }));
    }

    if (bellScope === "JHS" || bellScope === "SHS") {
      return [...timeSlots]
        .map((slot): ResolvedTimeSlot => {
          const ov = timeSlotOverrides.find(
            (o) => o.time_slot_id === slot.id && o.scope_type === bellScope && !o.section_id
          );
          if (ov) {
            return {
              ...slot,
              start_time: ov.start_time,
              end_time: ov.end_time,
              duration_minutes: ov.duration_minutes,
              slot_label: ov.slot_label || slot.slot_label,
              slot_type: ov.slot_type || slot.slot_type,
              override_scope: bellScope,
              override_id: ov.id,
              is_overridden: true,
            };
          }
          return {
            ...slot,
            override_scope: null,
            override_id: null,
            is_overridden: false,
          };
        })
        .sort((a, b) => a.sort_order - b.sort_order || a.start_time.localeCompare(b.start_time));
    }

    return resolveTimeSlotsForSection(timeSlots, timeSlotOverrides, selectedBellSection);
  }, [bellScope, timeSlots, timeSlotOverrides, selectedBellSection]);

  const jhsOverrideCount = useMemo(
    () => timeSlotOverrides.filter((o) => o.scope_type === "JHS" && !o.section_id).length,
    [timeSlotOverrides]
  );
  const shsOverrideCount = useMemo(
    () => timeSlotOverrides.filter((o) => o.scope_type === "SHS" && !o.section_id).length,
    [timeSlotOverrides]
  );
  const sectionOverrideCount = useMemo(
    () =>
      selectedBellSectionId
        ? timeSlotOverrides.filter(
            (o) => o.scope_type === "SECTION" && o.section_id === selectedBellSectionId
          ).length
        : 0,
    [timeSlotOverrides, selectedBellSectionId]
  );

  // =========================================================================
  // HANDLERS: SCHOOL INFO
  // =========================================================================
  const handleSaveSchoolInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const updated = await schoolReferenceService.updateSchoolSettings(schoolSettings);
      setSchoolSettings(updated);
      showToast("Institutional profile saved successfully.");
    } catch (err) {
      console.error("Failed to save school settings:", err);
      showToast("Failed to save school settings.","error");
    } finally {
      setIsSaving(false);
    }
  };

  // =========================================================================
  // HANDLERS: ACADEMIC TERMS
  // =========================================================================
  const handleSetActiveTerm = async (termId: string) => {
    try {
      await schoolReferenceService.setActiveAcademicTerm(termId);
      setTerms((prev) =>
        prev.map((t) => ({ ...t, is_active: t.id === termId }))
      );
      showToast("Active academic term updated successfully.");
    } catch (err) {
      console.error("Failed to activate term:", err);
      showToast("Failed to set active term.","error");
    }
  };

  const handleSaveTerm = async (termData: {
    school_year: string;
    term_number: 1 | 2 | 3;
    is_active: boolean;
    start_date: string | null;
    end_date: string | null;
  }) => {
    setIsSaving(true);
    try {
      if (editingTerm) {
        const updated = await schoolReferenceService.updateAcademicTerm(
          editingTerm.id,
          termData
        );
        setTerms((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        showToast("Academic term updated successfully.");
      } else {
        const created = await schoolReferenceService.createAcademicTerm(termData);
        setTerms((prev) => [created, ...prev]);
        showToast("New academic term created successfully.");
      }
      setIsTermModalOpen(false);
      setEditingTerm(null);
      loadAllReferenceData();
    } catch (err) {
      console.error("Failed to save academic term:", err);
      showToast("Failed to save academic term.","error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTerm = async (termId: string) => {
    if (!window.confirm("Are you sure you want to delete this academic term?")) return;
    try {
      await schoolReferenceService.deleteAcademicTerm(termId);
      setTerms((prev) => prev.filter((t) => t.id !== termId));
      showToast("Academic term deleted.");
    } catch (err) {
      console.error("Failed to delete term:", err);
      showToast("Cannot delete term with existing student records or timetables.","error");
    }
  };

  // =========================================================================
  // HANDLERS: SECTIONS
  // =========================================================================
  const handleSaveSection = async (sectionData: {
    term_id: string;
    grade_level: number;
    section_name: string;
    track_strand?: string | null;
    adviser_id: string | null;
    room_id: string | null;
  }) => {
    setIsSaving(true);
    try {
      if (editingSection) {
        const updated = await schoolReferenceService.updateSection(
          editingSection.id,
          sectionData
        );
        setSections((prev) =>
          prev.map((s) => (s.id === updated.id ? updated : s))
        );
        showToast("Section updated successfully.");
      } else {
        const created = await schoolReferenceService.createSection(sectionData);
        setSections((prev) => [...prev, created]);
        showToast("New section created successfully.");
      }
      setIsSectionModalOpen(false);
      setEditingSection(null);
      loadAllReferenceData();
    } catch (err) {
      console.error("Failed to save section:", err);
      showToast("Failed to save section. Ensure section name is unique for grade.","error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteSection = async (sectionId: string) => {
    if (!window.confirm("Delete this section? Timetable references will also be removed.")) return;
    try {
      await schoolReferenceService.deleteSection(sectionId);
      setSections((prev) => prev.filter((s) => s.id !== sectionId));
      showToast("Section removed.");
    } catch (err) {
      console.error("Failed to delete section:", err);
      showToast("Cannot delete section with existing schedule entries.","error");
    }
  };

  // =========================================================================
  // HANDLERS: DEPARTMENTS
  // =========================================================================
  const handleSaveDept = async (deptData: {
    dept_code: string;
    dept_name: string;
    dept_head_id: string | null;
    description: string | null;
    is_active: boolean;
    sort_order: number;
  }) => {
    setIsSaving(true);
    try {
      if (editingDept) {
        const updated = await schoolReferenceService.updateDepartment(
          editingDept.id,
          deptData
        );
        setDepartments((prev) =>
          prev.map((d) => (d.id === updated.id ? updated : d))
        );
        showToast("Department updated successfully.");
      } else {
        const created = await schoolReferenceService.createDepartment(deptData);
        setDepartments((prev) => [...prev, created]);
        showToast("New department created successfully.");
      }
      setIsDeptModalOpen(false);
      setEditingDept(null);
      loadAllReferenceData();
    } catch (err) {
      console.error("Failed to save department:", err);
      showToast("Failed to save department. Department code must be unique.","error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteDept = async (deptId: string) => {
    if (!window.confirm("Are you sure you want to delete this department?")) return;
    try {
      await schoolReferenceService.deleteDepartment(deptId);
      setDepartments((prev) => prev.filter((d) => d.id !== deptId));
      showToast("Department deleted.");
    } catch (err) {
      console.error("Failed to delete department:", err);
      showToast("Failed to delete department.","error");
    }
  };

  // =========================================================================
  // HANDLERS: SUBJECTS
  // =========================================================================
  const handleSaveSubject = async (subjectData: {
    subject_code: string;
    subject_name: string;
    grade_level: number;
    track_strand: string | null;
    category: SubjectCategory;
    curriculum_version: SubjectCurriculumVersion;
    minutes_per_week: number;
    requires_lab: boolean;
    term_offerings?: Array<{
      term_id: string;
      minutes_per_week: number | null;
      section_ids?: string[];
      section_minutes_by_id?: Record<string, number | null>;
    }>;
  }) => {
    setIsSaving(true);
    try {
      const { term_offerings, ...catalogData } = subjectData;
      let savedSubject: Subject;

      if (editingSubject) {
        savedSubject = await schoolReferenceService.updateSubject(
          editingSubject.id,
          catalogData
        );
        setSubjects((prev) =>
          prev.map((s) => (s.id === savedSubject.id ? savedSubject : s))
        );
      } else {
        savedSubject = await schoolReferenceService.createSubject(catalogData);
        setSubjects((prev) => [...prev, savedSubject]);
      }

      if (!termSubjectsTableMissing && term_offerings !== undefined) {
        await schoolReferenceService.setSubjectTerms(
          savedSubject.id,
          term_offerings,
          savedSubject.minutes_per_week,
          allSections
        );
        setAllTermSubjectRows((prev) => [
          ...prev.filter((r) => r.subject_id !== savedSubject.id),
          ...term_offerings.map((o) => ({
            term_id: o.term_id,
            subject_id: savedSubject.id,
            minutes_per_week: o.minutes_per_week,
          })),
        ]);
        if (selectedSubjectTermId && selectedSubjectTermId !== "MASTER") {
          const matchedForCurrent = term_offerings.find(
            (o) => o.term_id === selectedSubjectTermId
          );
          setTermSubjectConfigs((prev) => {
            const without = prev.filter((c) => c.subject_id !== savedSubject.id);
            return matchedForCurrent
              ? [
                  ...without,
                  {
                    subject_id: savedSubject.id,
                    minutes_per_week: matchedForCurrent.minutes_per_week,
                  },
                ]
              : without;
          });
        }
        const termCount = term_offerings.length;
        showToast(
          editingSubject
            ? `Updated ${savedSubject.subject_code} across ${termCount} term${termCount === 1 ? "" : "s"}.`
            : `Added ${savedSubject.subject_code} to ${termCount} term${termCount === 1 ? "" : "s"}.`
        );
      } else {
        showToast(editingSubject ? "Subject updated successfully." : "New subject added to catalog.");
      }

      setIsSubjectModalOpen(false);
      setEditingSubject(null);
      loadAllReferenceData();
    } catch (err: unknown) {
      console.error("Failed to save subject:", err);
      const rawMsg =
        err && typeof err === "object" && "message" in err && typeof err.message === "string"
          ? err.message
          : "";
      if (rawMsg.includes("subjects_catalog_category_check")) {
        showToast(
          "Run migration 033_add_elective_subject_category.sql in Supabase to allow the Elective category.",
          "error"
        );
      } else {
        showToast(rawMsg || "Failed to save subject. Code must be unique.", "error");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveSubjectFromTerm = async (subject: Subject) => {
    if (!selectedSubjectTermId || selectedSubjectTermId === "MASTER") return;
    if (
      !window.confirm(
        `Remove ${subject.subject_code} (${subject.subject_name}) from the selected term? It remains available in the Master Catalog.`
      )
    ) {
      return;
    }
    try {
      await schoolReferenceService.removeTermSubject(selectedSubjectTermId, subject.id);
      setTermSubjectConfigs((prev) => prev.filter((c) => c.subject_id !== subject.id));
      showToast(`${subject.subject_code} removed from this term.`);
    } catch (err) {
      console.error("Failed to remove subject from term:", err);
      showToast("Failed to remove subject from this term.", "error");
    }
  };

  const handleSaveTermSubjects = async (
    entries: Array<{ subject_id: string; minutes_per_week: number | null }>
  ) => {
    if (!selectedSubjectTermId || selectedSubjectTermId === "MASTER") return;
    setIsSaving(true);
    try {
      const catalogMinutesById: Record<string, number> = {};
      for (const s of subjects) {
        catalogMinutesById[s.id] = s.minutes_per_week;
      }
      await schoolReferenceService.setTermSubjects(
        selectedSubjectTermId,
        entries,
        catalogMinutesById
      );
      setTermSubjectConfigs(entries);
      setIsSelectTermSubjectsOpen(false);
      showToast(`Updated term subjects (${entries.length} selected).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save term subjects.";
      showToast(msg, "error");
    } finally {
      setIsSaving(false);
    }
  };

  const handlePopulateTermSubjects = async (params: {
    mode: PopulateTermSubjectsMode;
    sourceTermId?: string;
    includeJhs: boolean;
    includeShs: boolean;
    clearExisting: boolean;
  }) => {
    if (!selectedSubjectTermId || selectedSubjectTermId === "MASTER") return;
    setIsSaving(true);
    try {
      const res = await schoolReferenceService.populateTermSubjects({
        targetTermId: selectedSubjectTermId,
        ...params,
      });
      await refreshSelectedTermSubjects(selectedSubjectTermId);
      setIsPopulateTermSubjectsOpen(false);
      const levelsLabel =
        params.includeJhs && params.includeShs
          ? "JHS & SHS"
          : params.includeJhs
            ? "JHS"
            : "SHS";
      showToast(
        `Populated ${res.insertedCount} ${levelsLabel} subject(s)${
          res.skippedCount > 0 ? ` (${res.skippedCount} already present)` : ""
        }.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to populate term subjects.";
      showToast(msg, "error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteSubject = async (subjectId: string) => {
    if (!window.confirm("Delete this subject from the catalog?")) return;
    try {
      await schoolReferenceService.deleteSubject(subjectId);
      setSubjects((prev) => prev.filter((s) => s.id !== subjectId));
      showToast("Subject removed from catalog.");
    } catch (err) {
      console.error("Failed to delete subject:", err);
      showToast("Cannot delete subject with existing teaching loads.","error");
    }
  };

  // =========================================================================
  // HANDLERS: BELL SCHEDULE & TIME SLOTS
  // =========================================================================
  const handleSaveTimeSlotOrOverride = async (slotData: {
    slot_number: number;
    slot_label: string;
    start_time: string;
    end_time: string;
    duration_minutes: number;
    slot_type: "Academic" | "Flag Ceremony" | "Recess" | "Lunch" | "Homeroom";
    sort_order: number;
  }) => {
    if (bellScope === "BASE" || !editingTimeSlot) {
      await handleSaveTimeSlot(slotData);
      return;
    }

    if (bellScope === "SECTION" && !selectedBellSectionId) {
      showToast("Please select a section first.", "error");
      return;
    }

    setIsSaving(true);
    try {
      const saved = await schoolReferenceService.upsertTimeSlotOverride({
        time_slot_id: editingTimeSlot.id,
        scope_type: bellScope,
        section_id: bellScope === "SECTION" ? selectedBellSectionId : null,
        start_time: slotData.start_time,
        end_time: slotData.end_time,
        duration_minutes: slotData.duration_minutes,
        slot_label: slotData.slot_label,
        slot_type: slotData.slot_type,
      });

      setTimeSlotOverrides((prev) => {
        const filtered = prev.filter((o) => o.id !== saved.id);
        return [...filtered, saved];
      });
      setIsTimeSlotModalOpen(false);
      setEditingTimeSlot(null);
      showToast(
        bellScope === "SECTION"
          ? "Custom section time range saved."
          : `${bellScope} time range override saved.`
      );
    } catch (err) {
      console.error("Failed to save time slot override:", err);
      showToast("Failed to save time range override.", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetSlotOverride = async (slot: ResolvedTimeSlot) => {
    if (!slot.override_id) return;
    try {
      await schoolReferenceService.deleteTimeSlotOverride(slot.override_id);
      setTimeSlotOverrides((prev) => prev.filter((o) => o.id !== slot.override_id));
      showToast("Period reverted to inherited time schedule.");
    } catch (err) {
      console.error("Failed to reset time slot override:", err);
      showToast("Failed to reset time range override.", "error");
    }
  };

  const handleClearScopeOverrides = async () => {
    if (bellScope === "BASE") return;
    const scopeText =
      bellScope === "SECTION"
        ? `Grade ${selectedBellSection?.grade_level} - ${selectedBellSection?.section_name}`
        : bellScope;
    if (!window.confirm(`Reset all custom time ranges for ${scopeText} back to inherited defaults?`)) {
      return;
    }
    try {
      await schoolReferenceService.clearTimeSlotOverridesForScope(
        bellScope,
        bellScope === "SECTION" ? selectedBellSectionId : null
      );
      setTimeSlotOverrides((prev) =>
        prev.filter((o) => {
          if (bellScope === "SECTION") {
            return !(o.scope_type === "SECTION" && o.section_id === selectedBellSectionId);
          }
          return !(o.scope_type === bellScope && !o.section_id);
        })
      );
      showToast(`Cleared custom time overrides for ${scopeText}.`);
    } catch (err) {
      console.error("Failed to clear overrides:", err);
      showToast("Failed to reset schedule overrides.", "error");
    }
  };
  const handleSaveTimeSlot = async (slotData: {
    slot_number: number;
    slot_label: string;
    start_time: string;
    end_time: string;
    duration_minutes: number;
    slot_type:"Academic" |"Flag Ceremony" |"Recess" |"Lunch" |"Homeroom";
    sort_order: number;
  }) => {
    setIsSaving(true);
    try {
      if (editingTimeSlot) {
        const updated = await schoolReferenceService.updateTimeSlot(
          editingTimeSlot.id,
          slotData
        );
        setTimeSlots((prev) =>
          prev.map((s) => (s.id === updated.id ? updated : s))
        );
        showToast("Time slot updated.");
      } else {
        const created = await schoolReferenceService.createTimeSlot(slotData);
        setTimeSlots((prev) => [...prev, created]);
        showToast("New time slot added.");
      }
      setIsTimeSlotModalOpen(false);
      setEditingTimeSlot(null);
      loadAllReferenceData();
    } catch (err) {
      console.error("Failed to save time slot:", err);
      showToast("Failed to save time slot.","error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTimeSlot = async (slotId: string) => {
    if (!window.confirm("Delete this time slot?")) return;
    try {
      await schoolReferenceService.deleteTimeSlot(slotId);
      setTimeSlots((prev) => prev.filter((s) => s.id !== slotId));
      showToast("Time slot deleted.");
    } catch (err) {
      console.error("Failed to delete time slot:", err);
      showToast("Cannot delete time slot with active timetable entries.","error");
    }
  };

  // =========================================================================
  // HANDLERS: ROOMS & LABORATORIES
  // =========================================================================
  const handleSaveRoom = async (roomData: {
    room_number: string;
    room_name: string;
    room_type:"Standard Classroom" |"Science Laboratory" |"Computer Laboratory" |"TVL Workshop" |"Covered Court";
    capacity: number;
    is_specialized: boolean;
  }) => {
    setIsSaving(true);
    try {
      if (editingRoom) {
        const updated = await schoolReferenceService.updateRoom(
          editingRoom.id,
          roomData
        );
        setRooms((prev) =>
          prev.map((r) => (r.id === updated.id ? updated : r))
        );
        showToast("Room updated.");
      } else {
        const created = await schoolReferenceService.createRoom(roomData);
        setRooms((prev) => [...prev, created]);
        showToast("New room added to facilities directory.");
      }
      setIsRoomModalOpen(false);
      setEditingRoom(null);
      loadAllReferenceData();
    } catch (err) {
      console.error("Failed to save room:", err);
      showToast("Failed to save room. Room number must be unique.","error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRoom = async (roomId: string) => {
    if (!window.confirm("Delete this room from directory?")) return;
    try {
      await schoolReferenceService.deleteRoom(roomId);
      setRooms((prev) => prev.filter((r) => r.id !== roomId));
      showToast("Room deleted.");
    } catch (err) {
      console.error("Failed to delete room:", err);
      showToast("Cannot delete room currently allocated in timetable.","error");
    }
  };

  // =========================================================================
  // FILTERED DATA
  // =========================================================================
  const termMap = useMemo(() => {
    const map = new Map<string, AcademicTerm>();
    terms.forEach((t) => map.set(t.id, t));
    return map;
  }, [terms]);

  const filteredSections = useMemo(() => {
    return sections.filter((s) => {
      if (selectedTermFilter && selectedTermFilter !=="ALL" && s.term_id !== selectedTermFilter) {
        return false;
      }
      if (selectedGradeFilter !=="ALL" && s.grade_level.toString() !== selectedGradeFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          s.section_name.toLowerCase().includes(q) ||
          s.adviser?.full_name?.toLowerCase().includes(q) ||
          s.room?.room_name?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [sections, selectedTermFilter, selectedGradeFilter, searchQuery]);

  const isViewingMasterSubjectCatalog =
    !selectedSubjectTermId || selectedSubjectTermId === "MASTER" || termSubjectsTableMissing;

  const selectedSubjectTermObj = useMemo(() => {
    if (!selectedSubjectTermId || selectedSubjectTermId === "MASTER") return null;
    return terms.find((t) => t.id === selectedSubjectTermId) || null;
  }, [terms, selectedSubjectTermId]);

  const termActiveSubjects = useMemo(() => {
    if (isViewingMasterSubjectCatalog) {
      return subjects;
    }
    const configById = new Map(
      termSubjectConfigs.map((c) => [c.subject_id, c.minutes_per_week])
    );
    return subjects
      .filter((sub) => configById.has(sub.id))
      .map((sub) => {
        const overrideMins = configById.get(sub.id);
        return {
          ...sub,
          catalog_minutes_per_week: sub.minutes_per_week,
          minutes_per_week:
            overrideMins != null && overrideMins > 0 ? overrideMins : sub.minutes_per_week,
        };
      });
  }, [subjects, isViewingMasterSubjectCatalog, termSubjectConfigs]);

  const subjectLevelCounts = useMemo(() => {
    let jhs = 0;
    let shs = 0;
    for (const sub of termActiveSubjects) {
      if (sub.grade_level <= 10) jhs += 1;
      else shs += 1;
    }
    return { all: termActiveSubjects.length, jhs, shs };
  }, [termActiveSubjects]);

  const availableSubjectSections = useMemo(() => {
    const scopeTermId =
      selectedSubjectTermId && selectedSubjectTermId !== "MASTER"
        ? selectedSubjectTermId
        : activeTerm?.id || terms[0]?.id || "";
    const pool = scopeTermId
      ? allSections.filter((s) => s.term_id === scopeTermId)
      : allSections;

    return pool
      .filter((s) => {
        if (selectedSubjectLevel === "JHS" && s.grade_level > 10) return false;
        if (selectedSubjectLevel === "SHS" && s.grade_level < 11) return false;
        if (selectedGradeFilter !== "ALL" && s.grade_level.toString() !== selectedGradeFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.grade_level !== b.grade_level) return a.grade_level - b.grade_level;
        return a.section_name.localeCompare(b.section_name);
      });
  }, [
    allSections,
    selectedSubjectTermId,
    activeTerm?.id,
    terms,
    selectedSubjectLevel,
    selectedGradeFilter,
  ]);

  const subjectSectionNamesBySubjectId = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!selectedSubjectTermId || selectedSubjectTermId === "MASTER") return map;
    const secById = new Map(allSections.map((s) => [s.id, s]));
    for (const ref of allTermLoadRefs) {
      if (ref.term_id !== selectedSubjectTermId) continue;
      const sec = secById.get(ref.section_id);
      if (!sec) continue;
      const curr = map.get(ref.subject_id) || [];
      if (!curr.includes(sec.section_name)) {
        map.set(ref.subject_id, [...curr, sec.section_name]);
      }
    }
    return map;
  }, [allTermLoadRefs, selectedSubjectTermId, allSections]);

  const filteredSubjects = useMemo(() => {
    const activeSectionObj =
      selectedSubjectSectionId !== "ALL"
        ? availableSubjectSections.find((s) => s.id === selectedSubjectSectionId) || null
        : null;

    return termActiveSubjects.filter((sub) => {
      if (selectedSubjectLevel === "JHS" && sub.grade_level > 10) {
        return false;
      }
      if (selectedSubjectLevel === "SHS" && sub.grade_level < 11) {
        return false;
      }
      if (selectedGradeFilter !=="ALL" && sub.grade_level.toString() !== selectedGradeFilter) {
        return false;
      }
      if (activeSectionObj) {
        if (!isViewingMasterSubjectCatalog && selectedSubjectTermId) {
          const subjectTermLoads = allTermLoadRefs.filter(
            (r) => r.term_id === selectedSubjectTermId && r.subject_id === sub.id
          );
          if (subjectTermLoads.length > 0) {
            if (!subjectTermLoads.some((r) => r.section_id === activeSectionObj.id)) {
              return false;
            }
          } else {
            if (sub.grade_level !== activeSectionObj.grade_level) return false;
            const subCode = sub.subject_code.toUpperCase();
            const subTrack = (sub.track_strand || "").toUpperCase();
            const secName = activeSectionObj.section_name.toUpperCase();
            const secTrack = (activeSectionObj.track_strand || "").toUpperCase();
            if (subCode.includes("ICT") && !secName.includes("ICT")) return false;
            if (subTrack && !["JHS", "SHS"].includes(subTrack)) {
              if (subTrack.includes("HUMSS") && !secName.includes("HUMSS") && subTrack.includes("ICT") && secName !== "ICT") {
                return false;
              }
              if (subTrack.includes("HUMSS") && !subTrack.includes("ICT") && !secName.includes("HUMSS")) {
                return false;
              }
              if (subTrack.includes("TECHPRO") && !secName.includes("TECHPRO")) return false;
              if (
                subTrack.includes("ICT") &&
                !subTrack.includes("TECHPRO") &&
                !subTrack.includes("HUMSS") &&
                secName !== "ICT"
              ) {
                return false;
              }
              if (subTrack.includes("ACADEMIC") && !secTrack.includes("ACADEMIC")) return false;
            }
          }
        } else if (sub.grade_level !== activeSectionObj.grade_level) {
          return false;
        }
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const secNames = (subjectSectionNamesBySubjectId.get(sub.id) || []).join(" ").toLowerCase();
        return (
          sub.subject_code.toLowerCase().includes(q) ||
          sub.subject_name.toLowerCase().includes(q) ||
          (sub.track_strand && sub.track_strand.toLowerCase().includes(q)) ||
          (sub.curriculum_version && sub.curriculum_version.toLowerCase().includes(q)) ||
          secNames.includes(q)
        );
      }
      return true;
    });
  }, [
    termActiveSubjects,
    selectedSubjectLevel,
    selectedGradeFilter,
    selectedSubjectSectionId,
    availableSubjectSections,
    isViewingMasterSubjectCatalog,
    selectedSubjectTermId,
    allTermLoadRefs,
    searchQuery,
    subjectSectionNamesBySubjectId,
  ]);

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-lg border text-xs font-bold flex items-center gap-2.5 transition-all animate-in slide-in-from-bottom-3 ${
            toastMessage.type ==="success"
              ?"bg-emerald-50 border-emerald-300 text-emerald-800"
              :"bg-crimson-50 border-crimson-300 text-crimson-800"
          }`}
        >
          {toastMessage.type ==="success" ? (
            <CheckCircle className="w-4 h-4 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 text-crimson-600" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Secondary Sub-Tabs Navigation (Single Scrollable Pill Bar) */}
      <div className="bg-[#FFFFFF] rounded-xl border border-[#E3DDD1] p-1.5 flex items-center gap-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => {
            setActiveTab("school_info");
            setSearchQuery("");
            setSelectedGradeFilter("ALL");
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
            activeTab ==="school_info"
              ?"bg-[#E6EFEA] text-[#0F3D2E]"
              :"text-[#5C6660] hover:text-[#1C2420]"
          }`}
        >
          <School className="w-3.5 h-3.5" />
          <span>School Info</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("academic_terms");
            setSearchQuery("");
            setSelectedGradeFilter("ALL");
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
            activeTab ==="academic_terms"
              ?"bg-[#E6EFEA] text-[#0F3D2E]"
              :"text-[#5C6660] hover:text-[#1C2420]"
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Terms</span>
          {activeTerm && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-[#0F3D2E] text-[#FFFFFF]">
              T{activeTerm.term_number}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("sections");
            setSearchQuery("");
            setSelectedGradeFilter("ALL");
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
            activeTab ==="sections"
              ?"bg-[#E6EFEA] text-[#0F3D2E]"
              :"text-[#5C6660] hover:text-[#1C2420]"
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Sections ({sections.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("departments");
            setSearchQuery("");
            setSelectedGradeFilter("ALL");
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
            activeTab ==="departments"
              ?"bg-[#E6EFEA] text-[#0F3D2E]"
              :"text-[#5C6660] hover:text-[#1C2420]"
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Departments ({departments.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("subjects");
            setSearchQuery("");
            setSelectedGradeFilter("ALL");
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
            activeTab ==="subjects"
              ?"bg-[#E6EFEA] text-[#0F3D2E]"
              :"text-[#5C6660] hover:text-[#1C2420]"
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Subjects ({termActiveSubjects.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("time_slots");
            setSearchQuery("");
            setSelectedGradeFilter("ALL");
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
            activeTab ==="time_slots"
              ?"bg-[#E6EFEA] text-[#0F3D2E]"
              :"text-[#5C6660] hover:text-[#1C2420]"
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Bell Schedule ({timeSlots.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("rooms");
            setSearchQuery("");
            setSelectedGradeFilter("ALL");
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
            activeTab ==="rooms"
              ?"bg-[#E6EFEA] text-[#0F3D2E]"
              :"text-[#5C6660] hover:text-[#1C2420]"
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Rooms ({rooms.length})</span>
        </button>
      </div>

      {/* Main Content Area Based on Active Sub-Tab */}
      {isLoading ? (
        <div className="p-12 text-center text-xs font-medium text-sand-500 bg-white rounded-2xl border border-sand-200">
          Loading institutional reference configuration...
        </div>
      ) : (
        <>
          {/* =========================================================================
              SUB-TAB 1: SCHOOL INFO & DEPED HEADERS
          ========================================================================== */}
          {activeTab ==="school_info" && (
            <div className="bg-white rounded-2xl border border-sand-200 shadow-xs p-6 space-y-6 transition-colors">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-sand-200 pb-4">
                <div>
                  <h2 className="text-base font-bold text-cyprus-900 font-display">
                    Institutional Profile & DepEd Printable Header Configuration
                  </h2>
                  <p className="text-xs text-sand-600 mt-0.5">
                    Values configured here dynamically populate all official printable DepEd PDF documents (SF7, Class Programs, Form 6 Leave Letters, SF2, and Item Analysis Reports).
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveSchoolInfo} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ref-school-name" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      School Name (Full Institutional Title)
                    </label>
                    <input
                      id="ref-school-name"
                      type="text"
                      value={schoolSettings.school_name}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, school_name: e.target.value })}
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-school-id" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      Official DepEd School ID
                    </label>
                    <input
                      id="ref-school-id"
                      type="text"
                      value={schoolSettings.school_id}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, school_id: e.target.value })}
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-mono font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-region" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      Region
                    </label>
                    <input
                      id="ref-region"
                      type="text"
                      value={schoolSettings.region}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, region: e.target.value })}
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-division" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      Schools Division
                    </label>
                    <input
                      id="ref-division"
                      type="text"
                      value={schoolSettings.division}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, division: e.target.value })}
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-district" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      District
                    </label>
                    <input
                      id="ref-district"
                      type="text"
                      value={schoolSettings.district}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, district: e.target.value })}
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-address" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      School Address / Station Location
                    </label>
                    <input
                      id="ref-address"
                      type="text"
                      value={schoolSettings.address}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, address: e.target.value })}
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-principal-name" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      School Head / Principal Name
                    </label>
                    <input
                      id="ref-principal-name"
                      type="text"
                      value={schoolSettings.principal_name}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, principal_name: e.target.value })}
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-principal-designation" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      Principal Designation / Official Title
                    </label>
                    <input
                      id="ref-principal-designation"
                      type="text"
                      value={schoolSettings.principal_designation}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, principal_designation: e.target.value })}
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-psds-name" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      Public Schools District Supervisor (PSDS) Name
                    </label>
                    <input
                      id="ref-psds-name"
                      type="text"
                      value={schoolSettings.psds_name || ""}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, psds_name: e.target.value })}
                      placeholder="e.g. MA. TERESITA I. ALAMPAYAN, PhD"
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-psds-designation" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      PSDS Official Title
                    </label>
                    <input
                      id="ref-psds-designation"
                      type="text"
                      value={schoolSettings.psds_designation || ""}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, psds_designation: e.target.value })}
                      placeholder="Public Schools District Supervisor"
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-sds-name" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      Schools Division Superintendent (SDS) Name
                    </label>
                    <input
                      id="ref-sds-name"
                      type="text"
                      value={schoolSettings.sds_name || ""}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, sds_name: e.target.value })}
                      placeholder="e.g. FAY C. LUAREZ EdD, PhD TM, CESO V"
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-sds-designation" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      SDS Official Title
                    </label>
                    <input
                      id="ref-sds-designation"
                      type="text"
                      value={schoolSettings.sds_designation || ""}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, sds_designation: e.target.value })}
                      placeholder="Schools Division Superintendent"
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-jhs-coord-name" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      JHS Coordinator Name
                    </label>
                    <input
                      id="ref-jhs-coord-name"
                      type="text"
                      value={schoolSettings.jhs_coordinator_name || ""}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, jhs_coordinator_name: e.target.value })}
                      placeholder="e.g. MAURINE D. CUARIO"
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-jhs-coord-designation" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      JHS Coordinator Designation
                    </label>
                    <input
                      id="ref-jhs-coord-designation"
                      type="text"
                      value={schoolSettings.jhs_coordinator_designation || ""}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, jhs_coordinator_designation: e.target.value })}
                      placeholder="Teacher III / JHS Coordinator"
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-shs-coord-name" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      SHS Coordinator Name
                    </label>
                    <input
                      id="ref-shs-coord-name"
                      type="text"
                      value={schoolSettings.shs_coordinator_name || ""}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, shs_coordinator_name: e.target.value })}
                      placeholder="e.g. DELLIE T. VIGONTE"
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="ref-shs-coord-designation" className="block text-xs font-semibold text-cyprus-900 mb-1">
                      SHS Coordinator Designation
                    </label>
                    <input
                      id="ref-shs-coord-designation"
                      type="text"
                      value={schoolSettings.shs_coordinator_designation || ""}
                      onChange={(e) => setSchoolSettings({ ...schoolSettings, shs_coordinator_designation: e.target.value })}
                      placeholder="Teacher III / SHS Coordinator"
                      className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-sm font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
                      required
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-sand-200 flex justify-end">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F3D2E] hover:bg-[#0A2E22] text-white rounded-lg font-bold text-xs shadow-xs cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isSaving ?"Saving..." :"Save Institutional Profile"}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* =========================================================================
              SUB-TAB 2: SCHOOL YEARS & ACADEMIC TERMS
          ========================================================================== */}
          {activeTab ==="academic_terms" && (
            <div className="bg-white rounded-2xl border border-sand-200 shadow-xs p-6 space-y-6 transition-colors">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-sand-200 pb-4">
                <div>
                  <h2 className="text-base font-bold text-cyprus-900 font-display">
                    School Years & 3-Term Academic Structure
                  </h2>
                  <p className="text-xs text-sand-600 mt-0.5">
                    Define operational school years (e.g. 2024-2025, 2025-2026, 2026-2027) and activate the current Term (Term 1, 2, or 3) across all lesson logs, timetables, and E-Class Records.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingTerm(null);
                    setIsTermModalOpen(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add School Year / Term</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-sand-200 text-[11px] font-bold text-sand-600 uppercase tracking-wider">
                      <th className="py-3 px-4">School Year</th>
                      <th className="py-3 px-4">Term</th>
                      <th className="py-3 px-4">Duration Dates</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-200 text-xs">
                    {terms.map((term) => (
                      <tr key={term.id} className="hover:bg-sand-50/60 transition-colors">
                        <td className="py-3 px-4 font-bold text-cyprus-900 font-mono">
                          SY {term.school_year}
                        </td>
                        <td className="py-3 px-4 font-semibold text-cyprus-800">
                          Term {term.term_number}
                        </td>
                        <td className="py-3 px-4 text-sand-600 font-mono text-[11px]">
                          {term.start_date ||"—"} to {term.end_date ||"—"}
                        </td>
                        <td className="py-3 px-4">
                          {term.is_active ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                              <CheckCircle className="w-3 h-3" />
                              Active Term
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSetActiveTerm(term.id)}
                              className="text-[11px] font-semibold text-sand-600 hover:text-cyprus-800 underline cursor-pointer"
                            >
                              Set as Active
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2"><button
                            type="button"
                            onClick={() => {
                              setEditingTerm(term);
                              setIsTermModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg text-sand-600 hover:text-cyprus-800 hover:bg-sand-100 transition-colors"
                            aria-label={`Edit ${term.school_year} Term ${term.term_number}`}
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          {!term.is_active && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTerm(term.id)}
                              className="p-1.5 rounded-lg text-crimson-600 hover:text-crimson-700 hover:bg-crimson-50 transition-colors"
                              aria-label={`Delete ${term.school_year} Term ${term.term_number}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}</div>
                        </td>
                      </tr>
                    ))}
                    {terms.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-xs text-sand-500">
                          No academic terms configured yet. Click"+ Add School Year / Term" to create one.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =========================================================================
              SUB-TAB 3: GRADES & SECTIONS
          ========================================================================== */}
          {activeTab ==="sections" && (
            <div className="bg-white rounded-2xl border border-sand-200 shadow-xs p-6 space-y-6 transition-colors">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-sand-200 pb-4">
                <div>
                  <h2 className="text-base font-bold text-cyprus-900 font-display">
                    Grade Levels & Class Sections
                  </h2>
                  <p className="text-xs text-sand-600 mt-0.5">
                    Manage classes from Grade 7 to Grade 12 (JHS Matatag & SHS Tracks), assign official Class Advisers and standard home classrooms.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingSection(null);
                    setIsSectionModalOpen(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add New Section</span>
                </button>
              </div>

              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-sand-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search section, adviser, or room..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                  {/* Term Filter */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-sand-600 font-semibold whitespace-nowrap">
                      Term:
                    </span>
                    <select
                      value={selectedTermFilter}
                      onChange={(e) => setSelectedTermFilter(e.target.value)}
                      aria-label="Filter sections by academic term"
                      className="py-1.5 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
                    >
                      <option value="ALL">All Terms</option>
                      {terms.map((t) => (
                        <option key={t.id} value={t.id}>
                          SY {t.school_year} • Term {t.term_number}
                          {t.is_active ?" (Active)" :""}
                        </option>
                      ))}
                    </select>
                  </div>
                  {/* Grade Filter */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-sand-600 font-semibold whitespace-nowrap">
                      Grade Level:
                    </span>
                    <select
                      value={selectedGradeFilter}
                      onChange={(e) => setSelectedGradeFilter(e.target.value)}
                      aria-label="Filter sections by grade level"
                      className="py-1.5 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
                    >
                      <option value="ALL">All Grades (7-12)</option>
                      <option value="7">Grade 7</option>
                      <option value="8">Grade 8</option>
                      <option value="9">Grade 9</option>
                      <option value="10">Grade 10</option>
                      <option value="11">Grade 11 (SHS)</option>
                      <option value="12">Grade 12 (SHS)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-sand-200 text-[11px] font-bold text-sand-600 uppercase tracking-wider">
                      <th className="py-3 px-4">Term</th>
                      <th className="py-3 px-4">Grade</th>
                      <th className="py-3 px-4">Section Name</th>
                      <th className="py-3 px-4">Class Adviser</th>
                      <th className="py-3 px-4">Classroom</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-200 text-xs">
                    {filteredSections.map((sec) => {
                      const termInfo = termMap.get(sec.term_id);
                      return (
                        <tr key={sec.id} className="hover:bg-sand-50/60 transition-colors">
                          <td className="py-3 px-4">
                            {termInfo ? (
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${termInfo.is_active ?"bg-emerald-100 text-emerald-700" :"bg-sand-100 text-sand-600"}`}>
                                T{termInfo.term_number}{termInfo.is_active ?" ●" :""}
                              </span>
                            ) :"—"}
                          </td>
                          <td className="py-3 px-4 font-bold text-cyprus-900">
                            Grade {sec.grade_level}
                          </td>
                          <td className="py-3 px-4 font-bold text-cyprus-800">
                            {sec.section_name}
                          </td>
                          <td className="py-3 px-4 text-sand-700">
                            {sec.adviser ? (
                              <div className="font-medium">{sec.adviser.full_name}</div>
                            ) : (
                              <span className="text-sand-400 italic">No Adviser Assigned</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-sand-600">
                            {sec.room ? `${sec.room.room_number} - ${sec.room.room_name}` :"—"}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-2"><button
                              type="button"
                              onClick={() => {
                                setEditingSection(sec);
                                setIsSectionModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-sand-600 hover:text-cyprus-800 hover:bg-sand-100 transition-colors"
                              aria-label={`Edit ${sec.section_name}`}
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSection(sec.id)}
                              className="p-1.5 rounded-lg text-crimson-600 hover:text-crimson-700 hover:bg-crimson-50 transition-colors"
                              aria-label={`Delete ${sec.section_name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button></div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredSections.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-sand-500">
                          No sections found matching your filter criteria.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =========================================================================
              SUB-TAB 4: DEPARTMENTS & UNITS
          ========================================================================== */}
          {activeTab ==="departments" && (
            <div className="bg-white rounded-2xl border border-sand-200 shadow-xs p-6 space-y-6 transition-colors">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-sand-200 pb-4">
                <div>
                  <h2 className="text-base font-bold text-cyprus-900 font-display">
                    Academic Departments & Institutional Units
                  </h2>
                  <p className="text-xs text-sand-600 mt-0.5">
                    Maintain official DepEd departments (JHS, SHS, Science, Math, English, TVL, Admin, etc.) used for faculty assignment and DLL compliance tracking.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingDept(null);
                    setIsDeptModalOpen(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Department</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-sand-200 text-[11px] font-bold text-sand-600 uppercase tracking-wider">
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Department Name</th>
                      <th className="py-3 px-4">Department Head / Coordinator</th>
                      <th className="py-3 px-4">Description</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-200 text-xs">
                    {departments.map((dept) => (
                      <tr key={dept.id} className="hover:bg-sand-50/60 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-cyprus-900">
                          {dept.dept_code}
                        </td>
                        <td className="py-3 px-4 font-bold text-cyprus-800">
                          {dept.dept_name}
                        </td>
                        <td className="py-3 px-4 text-sand-700">
                          {dept.dept_head ? (
                            <div className="font-medium">{dept.dept_head.full_name}</div>
                          ) : (
                            <span className="text-sand-400 italic">None Designated</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-sand-600 text-[11px] max-w-xs truncate">
                          {dept.description ||"—"}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2"><button
                            type="button"
                            onClick={() => {
                              setEditingDept(dept);
                              setIsDeptModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg text-sand-600 hover:text-cyprus-800 hover:bg-sand-100 transition-colors"
                            aria-label={`Edit ${dept.dept_name}`}
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteDept(dept.id)}
                            className="p-1.5 rounded-lg text-crimson-600 hover:text-crimson-700 hover:bg-crimson-50 transition-colors"
                            aria-label={`Delete ${dept.dept_name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button></div>
                        </td>
                      </tr>
                    ))}
                    {departments.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-xs text-sand-500">
                          No departments found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =========================================================================
              SUB-TAB 5: BY-TERM CURRICULUM SUBJECTS (JHS & SHS)
          ========================================================================== */}
          {activeTab ==="subjects" && (
            <div className="bg-white rounded-2xl border border-sand-200 shadow-xs p-6 space-y-5 transition-colors">
              <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-sand-200 pb-4">
                <div>
                  <h2 className="text-base font-bold text-cyprus-900 font-display">
                    {selectedSubjectTermObj && !termSubjectsTableMissing
                      ? `Term Curriculum Subjects — SY ${selectedSubjectTermObj.school_year} • Term ${selectedSubjectTermObj.term_number}`
                      : "Master Curriculum Subjects Catalog"}
                  </h2>
                  <p className="text-xs text-sand-600 mt-0.5">
                    Select which JHS (Grades 7–10) and SHS (Grades 11–12) subjects are offered per academic term, or populate from another term or the master catalog.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedSubjectTermObj && !termSubjectsTableMissing && (
                    <>
                      <button
                        type="button"
                        onClick={() => setIsPopulateTermSubjectsOpen(true)}
                        className="px-3.5 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#0A2E22] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                      >
                        <Layers className="w-4 h-4" />
                        <span>Populate Term Subjects</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsSelectTermSubjectsOpen(true)}
                        className="px-3.5 py-2 rounded-xl bg-[#E6EFEA] border border-[#0F3D2E]/30 hover:bg-[#0F3D2E] hover:text-white text-[#0F3D2E] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <CheckSquare className="w-4 h-4" />
                        <span>Select Subjects ({termActiveSubjects.length})</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSubject(null);
                      setIsSubjectModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[#9E1B32] hover:bg-[#7F1528] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add New Subject</span>
                  </button>
                </div>
              </div>

              {termSubjectsTableMissing && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-[#FBECEF] border border-[#F3B8C2] text-xs text-[#7F1528] leading-relaxed"
                >
                  <strong className="font-bold">Migration Required for By-Term Subjects:</strong>{" "}
                  Run <span className="font-mono font-semibold">supabase/migrations/032_term_subjects.sql</span> in your Supabase SQL Editor to store per-term JHS &amp; SHS subject selections. Showing the Master Catalog ({subjects.length} subjects) in the meantime.
                </div>
              )}

              {/* JHS & SHS Level Filter Pills + Term & Grade Selectors */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F4F1EA] border border-[#E3DDD1]">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSubjectLevel("ALL");
                        setSelectedGradeFilter("ALL");
                        setSelectedSubjectSectionId("ALL");
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        selectedSubjectLevel === "ALL"
                          ? "bg-[#0F3D2E] text-white"
                          : "text-[#5C6660] hover:text-[#1C2420]"
                      }`}
                    >
                      All JHS &amp; SHS ({subjectLevelCounts.all})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSubjectLevel("JHS");
                        if (selectedGradeFilter !== "ALL" && Number(selectedGradeFilter) > 10) {
                          setSelectedGradeFilter("ALL");
                        }
                        setSelectedSubjectSectionId("ALL");
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        selectedSubjectLevel === "JHS"
                          ? "bg-[#0F3D2E] text-white"
                          : "text-[#5C6660] hover:text-[#1C2420]"
                      }`}
                    >
                      JHS Grades 7–10 ({subjectLevelCounts.jhs})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSubjectLevel("SHS");
                        if (selectedGradeFilter !== "ALL" && Number(selectedGradeFilter) < 11) {
                          setSelectedGradeFilter("ALL");
                        }
                        setSelectedSubjectSectionId("ALL");
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        selectedSubjectLevel === "SHS"
                          ? "bg-[#0F3D2E] text-white"
                          : "text-[#5C6660] hover:text-[#1C2420]"
                      }`}
                    >
                      SHS Grades 11–12 ({subjectLevelCounts.shs})
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-sand-600 font-semibold whitespace-nowrap">
                        Term:
                      </span>
                      <select
                        value={selectedSubjectTermId}
                        onChange={(e) => {
                          setSelectedSubjectTermId(e.target.value);
                          setSelectedSubjectSectionId("ALL");
                        }}
                        aria-label="Filter subjects by academic term"
                        className="py-1.5 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
                      >
                        {terms.map((t) => (
                          <option key={t.id} value={t.id}>
                            SY {t.school_year} • Term {t.term_number}
                            {t.is_active ? " (Active)" : ""}
                          </option>
                        ))}
                        <option value="MASTER">Master Catalog (All {subjects.length})</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs text-sand-600 font-semibold whitespace-nowrap">
                        Grade:
                      </span>
                      <select
                        value={selectedGradeFilter}
                        onChange={(e) => {
                          setSelectedGradeFilter(e.target.value);
                          setSelectedSubjectSectionId("ALL");
                        }}
                        aria-label="Filter subjects by grade level"
                        className="py-1.5 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
                      >
                        <option value="ALL">
                          {selectedSubjectLevel === "JHS"
                            ? "All JHS (7-10)"
                            : selectedSubjectLevel === "SHS"
                              ? "All SHS (11-12)"
                              : "All Grades (7-12)"}
                        </option>
                        {selectedSubjectLevel !== "SHS" && (
                          <>
                            <option value="7">Grade 7</option>
                            <option value="8">Grade 8</option>
                            <option value="9">Grade 9</option>
                            <option value="10">Grade 10</option>
                          </>
                        )}
                        {selectedSubjectLevel !== "JHS" && (
                          <>
                            <option value="11">Grade 11 (SHS)</option>
                            <option value="12">Grade 12 (SHS)</option>
                          </>
                        )}
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs text-sand-600 font-semibold whitespace-nowrap">
                        Section:
                      </span>
                      <select
                        value={selectedSubjectSectionId}
                        onChange={(e) => setSelectedSubjectSectionId(e.target.value)}
                        aria-label="Filter subjects by class section"
                        className="py-1.5 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
                      >
                        <option value="ALL">
                          {selectedGradeFilter !== "ALL"
                            ? `All Grade ${selectedGradeFilter} Sections`
                            : "All Sections"}
                        </option>
                        {availableSubjectSections.map((sec) => (
                          <option key={sec.id} value={sec.id}>
                            Grade {sec.grade_level} - {sec.section_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="relative w-full sm:w-80">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-sand-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search subject code, title, or track..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-sand-200 text-[11px] font-bold text-sand-600 uppercase tracking-wider">
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Subject Title</th>
                      <th className="py-3 px-4">Level &amp; Grade</th>
                      <th className="py-3 px-4">Category / Track</th>
                      <th className="py-3 px-4">Minutes / Wk</th>
                      <th className="py-3 px-4">Lab Required</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-200 text-xs">
                    {filteredSubjects.map((sub) => (
                      <tr key={sub.id} className="hover:bg-sand-50/60 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-cyprus-900">
                          {sub.subject_code}
                        </td>
                        <td className="py-3 px-4 font-bold text-cyprus-800">
                          {sub.subject_name}
                        </td>
                        <td className="py-3 px-4 font-semibold text-cyprus-900 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              sub.grade_level >= 11
                                ? "bg-[#FBECEF] text-[#9E1B32]"
                                : "bg-[#E6EFEA] text-[#0F3D2E]"
                            }`}
                          >
                            {sub.grade_level >= 11 ? "SHS" : "JHS"} • Grade {sub.grade_level}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {sub.curriculum_version && (
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                                  sub.curriculum_version === "SSHS"
                                    ? "bg-teal-50 text-teal-800 border-teal-200"
                                    : sub.curriculum_version === "Old SHS"
                                      ? "bg-amber-50 text-amber-800 border-amber-200"
                                      : "bg-cyprus-50 text-cyprus-800 border-cyprus-200"
                                }`}
                              >
                                {sub.curriculum_version}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sand-100 text-sand-800 border border-sand-200">
                              {sub.category} {sub.track_strand ? `• ${sub.track_strand}` :""}
                            </span>
                            {(subjectSectionNamesBySubjectId.get(sub.id) || []).length > 0 && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#E6EFEA] text-[#0F3D2E] border border-[#B8CEC5]">
                                {(subjectSectionNamesBySubjectId.get(sub.id) || []).join(", ")}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-sand-700 font-mono">
                          <div>{sub.minutes_per_week} mins</div>
                          {sub.catalog_minutes_per_week != null &&
                            sub.catalog_minutes_per_week !== sub.minutes_per_week && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-sans text-[10px] font-semibold">
                                Term time (Default: {sub.catalog_minutes_per_week}m)
                              </span>
                            )}
                        </td>
                        <td className="py-3 px-4">
                          {sub.requires_lab ? (
                            <span className="text-[11px] font-bold text-amber-700">Yes (Lab)</span>
                          ) : (
                            <span className="text-[11px] text-sand-400">No</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSubject(sub);
                                setIsSubjectModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-sand-600 hover:text-cyprus-800 hover:bg-sand-100 transition-colors cursor-pointer"
                              aria-label={`Edit ${sub.subject_name}`}
                              title="Edit subject details"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            {!isViewingMasterSubjectCatalog ? (
                              <button
                                type="button"
                                onClick={() => handleRemoveSubjectFromTerm(sub)}
                                className="p-1.5 rounded-lg text-[#9E1B32] hover:bg-[#FBECEF] transition-colors cursor-pointer"
                                aria-label={`Remove ${sub.subject_name} from term`}
                                title="Remove from this term"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleDeleteSubject(sub.id)}
                                className="p-1.5 rounded-lg text-crimson-600 hover:text-crimson-700 hover:bg-crimson-50 transition-colors cursor-pointer"
                                aria-label={`Delete ${sub.subject_name}`}
                                title="Delete from master catalog"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredSubjects.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-xs text-sand-500">
                          {termActiveSubjects.length === 0 && !isViewingMasterSubjectCatalog ? (
                            <div className="space-y-3">
                              <p className="font-medium text-[#1C2420]">
                                No JHS or SHS subjects selected for{" "}
                                {selectedSubjectTermObj
                                  ? `SY ${selectedSubjectTermObj.school_year} • Term ${selectedSubjectTermObj.term_number}`
                                  : "this term"}{" "}
                                yet.
                              </p>
                              <div className="flex flex-wrap items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setIsPopulateTermSubjectsOpen(true)}
                                  className="px-3.5 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#0A2E22] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Layers className="w-3.5 h-3.5" />
                                  <span>Populate Term Subjects (JHS &amp; SHS)</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setIsSelectTermSubjectsOpen(true)}
                                  className="px-3.5 py-2 rounded-xl bg-[#E6EFEA] border border-[#0F3D2E]/30 text-[#0F3D2E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <CheckSquare className="w-3.5 h-3.5" />
                                  <span>Select Subjects Manually</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            "No subjects found matching your filter criteria."
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =========================================================================
              SUB-TAB 6: BELL SCHEDULE & TIME SLOTS
          ========================================================================== */}
          {activeTab ==="time_slots" && (
            <div className="bg-white rounded-2xl border border-sand-200 shadow-xs p-6 space-y-5 transition-colors">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-sand-200 pb-4">
                <div>
                  <h2 className="text-base font-bold text-cyprus-900 font-display">
                    Bell Schedule & Daily Time Periods
                  </h2>
                  <p className="text-xs text-sand-600 mt-0.5">
                    Define base school periods and customize separate time ranges for JHS, SHS, or specific sections.
                  </p>
                </div>
                {bellScope === "BASE" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTimeSlot(null);
                      setIsTimeSlotModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Time Period</span>
                  </button>
                ) : (
                  ((bellScope === "JHS" && jhsOverrideCount > 0) ||
                    (bellScope === "SHS" && shsOverrideCount > 0) ||
                    (bellScope === "SECTION" && sectionOverrideCount > 0)) && (
                    <button
                      type="button"
                      onClick={handleClearScopeOverrides}
                      className="px-3.5 py-2 rounded-xl border border-crimson-200 bg-crimson-50 hover:bg-crimson-100 text-crimson-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset All {bellScope === "SECTION" ? "Section" : bellScope} Overrides</span>
                    </button>
                  )
                )}
              </div>

              {/* Scope Selector */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-sand-50/80 border border-sand-200 rounded-xl p-3">
                <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Bell schedule scope">
                  {(
                    [
                      { id: "BASE", label: "Base / Shared Default", count: 0 },
                      { id: "JHS", label: "JHS (Grades 7–10)", count: jhsOverrideCount },
                      { id: "SHS", label: "SHS (Grades 11–12)", count: shsOverrideCount },
                      { id: "SECTION", label: "Custom Section", count: sectionOverrideCount },
                    ] as const
                  ).map((item) => {
                    const active = bellScope === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setBellScope(item.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                          active
                            ? "bg-cyprus-900 text-white shadow-xs"
                            : "bg-white text-sand-700 border border-sand-200 hover:bg-sand-100"
                        }`}
                      >
                        <span>{item.label}</span>
                        {item.count > 0 && (
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                              active ? "bg-white/20 text-white" : "bg-cyprus-100 text-cyprus-900"
                            }`}
                          >
                            {item.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {bellScope === "SECTION" && (
                  <div className="flex items-center gap-2">
                    <label htmlFor="bell-section-select" className="text-[11px] font-bold text-sand-600 uppercase">
                      Section:
                    </label>
                    <select
                      id="bell-section-select"
                      value={selectedBellSectionId}
                      onChange={(e) => setSelectedBellSectionId(e.target.value)}
                      className="py-1.5 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900 focus-visible:ring-2 focus-visible:ring-cyprus-700"
                    >
                      {bellSections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          Grade {sec.grade_level} - {sec.section_name} ({sec.grade_level >= 11 ? "SHS" : "JHS"})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {bellScope !== "BASE" && (
                <div className="px-3.5 py-2.5 rounded-xl bg-cyprus-50/60 border border-cyprus-200 text-xs text-cyprus-900 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-cyprus-700 shrink-0" />
                  <span>
                    {bellScope === "JHS" &&
                      "Junior High School (Grades 7–10) inherits Base periods unless customized here. Editing a period sets its JHS time range without altering SHS or other sections."}
                    {bellScope === "SHS" &&
                      "Senior High School (Grades 11–12) inherits Base periods unless customized here. Editing a period sets its SHS time range without altering JHS or other sections."}
                    {bellScope === "SECTION" &&
                      (selectedBellSection
                        ? `Section override for Grade ${selectedBellSection.grade_level} - ${selectedBellSection.section_name}. Uncustomized periods inherit from ${selectedBellSection.grade_level >= 11 ? "SHS" : "JHS"} → Base defaults.`
                        : "Select a section above to customize its period time ranges.")}
                  </span>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-sand-200 text-[11px] font-bold text-sand-600 uppercase tracking-wider">
                      <th className="py-3 px-4">Period #</th>
                      <th className="py-3 px-4">Period Label</th>
                      <th className="py-3 px-4">Time Window</th>
                      <th className="py-3 px-4">Duration</th>
                      <th className="py-3 px-4">Type</th>
                      {bellScope !== "BASE" && <th className="py-3 px-4">Source</th>}
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-200 text-xs">
                    {displayedBellSlots.map((slot) => {
                      const isDirectOverride =
                        bellScope === "BASE"
                          ? false
                          : bellScope === "SECTION"
                          ? slot.override_scope === "SECTION"
                          : slot.override_scope === bellScope;

                      return (
                        <tr key={slot.id} className="hover:bg-sand-50/60 transition-colors">
                          <td className="py-3 px-4 font-mono font-bold text-cyprus-900">
                            {slot.slot_number === 11 ? "Midday" : `P${slot.slot_number}`}
                          </td>
                          <td className="py-3 px-4 font-bold text-cyprus-800">
                            {slot.slot_label}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-sand-700 font-semibold">
                            {slot.start_time.slice(0, 5)} – {slot.end_time.slice(0, 5)}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-sand-600">
                            {slot.duration_minutes} mins
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                slot.slot_type ==="Academic"
                                  ?"bg-sky-100 text-sky-800 border border-sky-300"
                                  : slot.slot_type ==="Recess" || slot.slot_type ==="Lunch"
                                  ?"bg-amber-100 text-amber-800 border border-amber-300"
                                  :"bg-sand-100 text-sand-800 border border-sand-300"
                              }`}
                            >
                              {slot.slot_type}
                            </span>
                          </td>
                          {bellScope !== "BASE" && (
                            <td className="py-3 px-4">
                              {isDirectOverride ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyprus-100 text-cyprus-900 border border-cyprus-300">
                                  Custom ({bellScope === "SECTION" ? "Section" : bellScope})
                                </span>
                              ) : slot.override_scope ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                  Inherited ({slot.override_scope})
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sand-100 text-sand-600 border border-sand-200">
                                  Base Default
                                </span>
                              )}
                            </td>
                          )}
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTimeSlot(slot);
                                  setIsTimeSlotModalOpen(true);
                                }}
                                className="p-1.5 rounded-lg text-sand-600 hover:text-cyprus-800 hover:bg-sand-100 transition-colors cursor-pointer"
                                aria-label={`Edit ${slot.slot_label}`}
                                title={bellScope === "BASE" ? "Edit base period" : "Customize time range"}
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>
                              {bellScope === "BASE" ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTimeSlot(slot.id)}
                                  className="p-1.5 rounded-lg text-crimson-600 hover:text-crimson-700 hover:bg-crimson-50 transition-colors cursor-pointer"
                                  aria-label={`Delete ${slot.slot_label}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                isDirectOverride && (
                                  <button
                                    type="button"
                                    onClick={() => handleResetSlotOverride(slot)}
                                    className="p-1.5 rounded-lg text-crimson-600 hover:text-crimson-700 hover:bg-crimson-50 transition-colors cursor-pointer"
                                    aria-label={`Reset ${slot.slot_label} override`}
                                    title="Reset to inherited time range"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {displayedBellSlots.length === 0 && (
                      <tr>
                        <td colSpan={bellScope === "BASE" ? 6 : 7} className="py-8 text-center text-xs text-sand-500">
                          No time slots found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =========================================================================
              SUB-TAB 7: ROOMS & LABORATORIES
          ========================================================================== */}
          {activeTab ==="rooms" && (
            <div className="bg-white rounded-2xl border border-sand-200 shadow-xs p-6 space-y-6 transition-colors">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-sand-200 pb-4">
                <div>
                  <h2 className="text-base font-bold text-cyprus-900 font-display">
                    Rooms & Specialized Laboratories Directory
                  </h2>
                  <p className="text-xs text-sand-600 mt-0.5">
                    Maintain campus facilities (Standard Classrooms, Science Laboratory, Computer Laboratory, TVL Workshops, Covered Court) used for timetable room allocation.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingRoom(null);
                    setIsRoomModalOpen(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add New Room</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-sand-200 text-[11px] font-bold text-sand-600 uppercase tracking-wider">
                      <th className="py-3 px-4">Room #</th>
                      <th className="py-3 px-4">Facility Name</th>
                      <th className="py-3 px-4">Facility Type</th>
                      <th className="py-3 px-4">Capacity</th>
                      <th className="py-3 px-4">Specialized Lab</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-200 text-xs">
                    {rooms.map((room) => (
                      <tr key={room.id} className="hover:bg-sand-50/60 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-cyprus-900">
                          {room.room_number}
                        </td>
                        <td className="py-3 px-4 font-bold text-cyprus-800">
                          {room.room_name}
                        </td>
                        <td className="py-3 px-4 text-sand-700">
                          {room.room_type}
                        </td>
                        <td className="py-3 px-4 font-mono text-sand-700">
                          {room.capacity} students
                        </td>
                        <td className="py-3 px-4">
                          {room.is_specialized ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                              Specialized Lab
                            </span>
                          ) : (
                            <span className="text-sand-400 text-[11px]">Standard</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2"><button
                            type="button"
                            onClick={() => {
                              setEditingRoom(room);
                              setIsRoomModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg text-sand-600 hover:text-cyprus-800 hover:bg-sand-100 transition-colors"
                            aria-label={`Edit ${room.room_name}`}
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRoom(room.id)}
                            className="p-1.5 rounded-lg text-crimson-600 hover:text-crimson-700 hover:bg-crimson-50 transition-colors"
                            aria-label={`Delete ${room.room_name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button></div>
                        </td>
                      </tr>
                    ))}
                    {rooms.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-sand-500">
                          No rooms found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* =========================================================================
          MODALS FOR CREATING & EDITING REFERENCE ENTITIES
      ========================================================================== */}

      {/* 1. Academic Term Modal */}
      {isTermModalOpen && (
        <AcademicTermFormModal
          isOpen={isTermModalOpen}
          initialData={editingTerm}
          onClose={() => {
            setIsTermModalOpen(false);
            setEditingTerm(null);
          }}
          onSave={handleSaveTerm}
          isSaving={isSaving}
        />
      )}

      {/* 2. Section Modal */}
      {isSectionModalOpen && (
        <SectionFormModal
          isOpen={isSectionModalOpen}
          initialData={editingSection}
          terms={terms}
          facultyList={facultyList}
          rooms={rooms}
          onClose={() => {
            setIsSectionModalOpen(false);
            setEditingSection(null);
          }}
          onSave={handleSaveSection}
          isSaving={isSaving}
        />
      )}

      {/* 3. Department Modal */}
      {isDeptModalOpen && (
        <DepartmentFormModal
          isOpen={isDeptModalOpen}
          initialData={editingDept}
          facultyList={facultyList}
          onClose={() => {
            setIsDeptModalOpen(false);
            setEditingDept(null);
          }}
          onSave={handleSaveDept}
          isSaving={isSaving}
        />
      )}

      {/* 4. Subject Modal */}
      {isSubjectModalOpen && (
        <SubjectFormModal
          isOpen={isSubjectModalOpen}
          initialData={editingSubject}
          schoolYear={
            selectedSubjectTermObj?.school_year || activeTerm?.school_year || "2026-2027"
          }
          terms={!termSubjectsTableMissing ? terms : []}
          allSections={allSections}
          initialTermOfferings={
            editingSubject
              ? allTermSubjectRows
                  .filter((r) => r.subject_id === editingSubject.id)
                  .map((r) => ({
                    term_id: r.term_id,
                    minutes_per_week: r.minutes_per_week,
                  }))
              : selectedSubjectTermId && selectedSubjectTermId !== "MASTER"
                ? [{ term_id: selectedSubjectTermId, minutes_per_week: null }]
                : []
          }
          initialTermLoadRefs={
            editingSubject
              ? allTermLoadRefs.filter((l) => l.subject_id === editingSubject.id)
              : []
          }
          defaultGradeLevel={
            selectedGradeFilter !== "ALL"
              ? Number(selectedGradeFilter)
              : selectedSubjectLevel === "SHS"
                ? 11
                : 7
          }
          onClose={() => {
            setIsSubjectModalOpen(false);
            setEditingSubject(null);
          }}
          onSave={handleSaveSubject}
          isSaving={isSaving}
        />
      )}

      {/* 4B. Select Term Subjects Modal (JHS & SHS) */}
      {isSelectTermSubjectsOpen && selectedSubjectTermObj && (
        <SelectTermSubjectsModal
          isOpen={isSelectTermSubjectsOpen}
          termLabel={`SY ${selectedSubjectTermObj.school_year} • Term ${selectedSubjectTermObj.term_number}`}
          allSubjects={subjects}
          initialSelectedIds={termSubjectIds}
          initialTermConfigs={termSubjectConfigs}
          isSaving={isSaving}
          onClose={() => setIsSelectTermSubjectsOpen(false)}
          onSave={handleSaveTermSubjects}
        />
      )}

      {/* 4C. Populate Term Subjects Modal (JHS & SHS) */}
      {isPopulateTermSubjectsOpen && selectedSubjectTermObj && (
        <PopulateTermSubjectsModal
          isOpen={isPopulateTermSubjectsOpen}
          targetTerm={selectedSubjectTermObj}
          otherTerms={terms.filter((t) => t.id !== selectedSubjectTermObj.id)}
          allSubjects={subjects}
          currentTermCount={termSubjectIds.length}
          isPopulating={isSaving}
          onClose={() => setIsPopulateTermSubjectsOpen(false)}
          onPopulate={handlePopulateTermSubjects}
        />
      )}

      {/* 5. Time Slot Modal */}
      {isTimeSlotModalOpen && (
        <TimeSlotFormModal
          isOpen={isTimeSlotModalOpen}
          initialData={editingTimeSlot}
          isOverrideMode={bellScope !== "BASE"}
          scopeLabel={
            bellScope === "SECTION"
              ? selectedBellSection
                ? `Grade ${selectedBellSection.grade_level} - ${selectedBellSection.section_name}`
                : "Section Override"
              : bellScope !== "BASE"
              ? bellScope
              : undefined
          }
          onClose={() => {
            setIsTimeSlotModalOpen(false);
            setEditingTimeSlot(null);
          }}
          onSave={handleSaveTimeSlotOrOverride}
          isSaving={isSaving}
        />
      )}

      {/* 6. Room Modal */}
      {isRoomModalOpen && (
        <RoomFormModal
          isOpen={isRoomModalOpen}
          initialData={editingRoom}
          onClose={() => {
            setIsRoomModalOpen(false);
            setEditingRoom(null);
          }}
          onSave={handleSaveRoom}
          isSaving={isSaving}
        />
      )}
    </div>
  );
};

// =============================================================================
// SUBCOMPONENT MODALS
// =============================================================================

// 1. Term Modal
interface AcademicTermFormModalProps {
  isOpen: boolean;
  initialData: AcademicTerm | null;
  onClose: () => void;
  onSave: (data: {
    school_year: string;
    term_number: 1 | 2 | 3;
    is_active: boolean;
    start_date: string | null;
    end_date: string | null;
  }) => Promise<void>;
  isSaving: boolean;
}

const AcademicTermFormModal: React.FC<AcademicTermFormModalProps> = ({
  initialData,
  onClose,
  onSave,
  isSaving,
}) => {
  const [schoolYear, setSchoolYear] = useState(initialData?.school_year ||"2026-2027");
  const [termNumber, setTermNumber] = useState<1 | 2 | 3>(initialData?.term_number || 1);
  const [isActive, setIsActive] = useState<boolean>(initialData?.is_active || false);
  const [startDate, setStartDate] = useState(initialData?.start_date ||"");
  const [endDate, setEndDate] = useState(initialData?.end_date ||"");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      school_year: schoolYear,
      term_number: termNumber,
      is_active: isActive,
      start_date: startDate || null,
      end_date: endDate || null,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-cyprus-950/60 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-md bg-white rounded-2xl border border-sand-300 shadow-xl overflow-hidden">
        <div className="p-4 border-b border-sand-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-cyprus-900 font-display">
            {initialData ?"Edit Academic Term" :"Add School Year & Term"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-sand-500 hover:text-sand-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div>
            <label htmlFor="modal-term-sy" className="block text-xs font-semibold text-cyprus-900 mb-1">
              School Year (e.g. 2026-2027)
            </label>
            <input
              id="modal-term-sy"
              type="text"
              value={schoolYear}
              onChange={(e) => setSchoolYear(e.target.value)}
              placeholder="2026-2027"
              pattern="^\d{4}-\d{4}$"
              title="Format must be YYYY-YYYY e.g. 2026-2027"
              className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
              required
            />
          </div>

          <div>
            <label htmlFor="modal-term-num" className="block text-xs font-semibold text-cyprus-900 mb-1">
              Term Number (3-Term School Year)
            </label>
            <select
              id="modal-term-num"
              value={termNumber}
              onChange={(e) => setTermNumber(Number(e.target.value) as 1 | 2 | 3)}
              className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900 focus-visible:ring-2 focus-visible:ring-crimson-600"
            >
              <option value={1}>Term 1 (First Term)</option>
              <option value={2}>Term 2 (Second Term)</option>
              <option value={3}>Term 3 (Third Term)</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="modal-term-start" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Start Date
              </label>
              <input
                id="modal-term-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono text-cyprus-900"
              />
            </div>
            <div>
              <label htmlFor="modal-term-end" className="block text-xs font-semibold text-cyprus-900 mb-1">
                End Date
              </label>
              <input
                id="modal-term-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono text-cyprus-900"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center gap-2">
            <input
              id="modal-term-active"
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 text-crimson-600 rounded-sm focus-visible:ring-crimson-600"
            />
            <label htmlFor="modal-term-active" className="text-xs font-semibold text-cyprus-900 cursor-pointer">
              Set as the currently active academic term
            </label>
          </div>

          <div className="pt-3 border-t border-sand-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-sand-300 text-xs font-semibold text-sand-700 hover:bg-sand-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-1.5 rounded-lg bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
            >
              {isSaving ?"Saving..." :"Save Academic Term"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// 2. Section Modal
interface SectionFormModalProps {
  isOpen: boolean;
  initialData: Section | null;
  terms: AcademicTerm[];
  facultyList: Profile[];
  rooms: Room[];
  onClose: () => void;
  onSave: (data: {
    term_id: string;
    grade_level: number;
    section_name: string;
    track_strand?: string | null;
    adviser_id: string | null;
    room_id: string | null;
  }) => Promise<void>;
  isSaving: boolean;
}

const SectionFormModal: React.FC<SectionFormModalProps> = ({
  initialData,
  terms,
  facultyList,
  rooms,
  onClose,
  onSave,
  isSaving,
}) => {
  const activeTerm = terms.find((t) => t.is_active) || terms[0];
  const [termId, setTermId] = useState(initialData?.term_id || activeTerm?.id ||"");
  const [gradeLevel, setGradeLevel] = useState<number>(initialData?.grade_level || 7);
  const [sectionName, setSectionName] = useState(initialData?.section_name ||"");
  const [trackStrand, setTrackStrand] = useState(initialData?.track_strand || "");
  const [isCustomTrack, setIsCustomTrack] = useState<boolean>(() => {
    const val = initialData?.track_strand?.trim() || "";
    return Boolean(val) && !SSHS_TRACK_OPTIONS.includes(val as (typeof SSHS_TRACK_OPTIONS)[number]);
  });
  const [adviserId, setAdviserId] = useState<string>(initialData?.adviser_id ||"");
  const [roomId, setRoomId] = useState<string>(initialData?.room_id ||"");

  const selectedTerm = terms.find((t) => t.id === termId) || activeTerm;
  const sectionIsSshs = isSshsGrade(gradeLevel, selectedTerm?.school_year);
  const grade12IsOldShs = isOldShsGrade12ForSchoolYear(12, selectedTerm?.school_year);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      term_id: termId,
      grade_level: gradeLevel,
      section_name: sectionName.trim(),
      track_strand: trackStrand.trim() || null,
      adviser_id: adviserId || null,
      room_id: roomId || null,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-cyprus-950/60 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-md bg-white rounded-2xl border border-sand-300 shadow-xl overflow-hidden">
        <div className="p-4 border-b border-sand-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-cyprus-900 font-display">
            {initialData ?"Edit Class Section" :"Add New Class Section"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-sand-500 hover:text-sand-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div>
            <label htmlFor="modal-sec-term" className="block text-xs font-semibold text-cyprus-900 mb-1">
              Academic Term / School Year
            </label>
            <select
              id="modal-sec-term"
              value={termId}
              onChange={(e) => setTermId(e.target.value)}
              className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
              required
            >
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  SY {t.school_year} • Term {t.term_number} {t.is_active ?"(Active)" :""}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="modal-sec-grade" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Grade Level
              </label>
              <select
                id="modal-sec-grade"
                value={gradeLevel}
                onChange={(e) => setGradeLevel(Number(e.target.value))}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
              >
                <option value={7}>Grade 7</option>
                <option value={8}>Grade 8</option>
                <option value={9}>Grade 9</option>
                <option value={10}>Grade 10</option>
                <option value={11}>Grade 11 (SSHS)</option>
                <option value={12}>Grade 12 ({grade12IsOldShs ? "Old SHS" : "SSHS"})</option>
              </select>
            </div>

            <div>
              <label htmlFor="modal-sec-name" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Section Name
              </label>
              <input
                id="modal-sec-name"
                type="text"
                value={sectionName}
                onChange={(e) => setSectionName(e.target.value)}
                placeholder="e.g. Mabini, Newton"
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
                required
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="modal-sec-track" className="block text-xs font-semibold text-cyprus-900">
                Track / Strand {sectionIsSshs ? "(SSHS)" : "(Optional — for SHS & SF9)"}
              </label>
              {sectionIsSshs && (
                <button
                  type="button"
                  onClick={() => setIsCustomTrack((prev) => !prev)}
                  className="text-[11px] font-semibold text-[#0F3D2E] hover:text-[#9E1B32] cursor-pointer"
                >
                  {isCustomTrack ? "Use standard tracks" : "Custom label"}
                </button>
              )}
            </div>
            {sectionIsSshs && !isCustomTrack ? (
              <select
                id="modal-sec-track"
                value={trackStrand}
                onChange={(e) => setTrackStrand(e.target.value)}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
              >
                <option value="">-- Select SSHS Track --</option>
                {SSHS_TRACK_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="modal-sec-track"
                type="text"
                value={trackStrand}
                onChange={(e) => setTrackStrand(e.target.value)}
                placeholder={
                  sectionIsSshs
                    ? "Academic or Technical-Professional (TechPro)"
                    : gradeLevel === 12
                      ? "e.g. Old SHS HUMSS, Old SHS TVL - ICT"
                      : "e.g. JHS MATATAG (Optional)"
                }
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
              />
            )}
          </div>

          <div>
            <label htmlFor="modal-sec-adviser" className="block text-xs font-semibold text-cyprus-900 mb-1">
              Class Adviser
            </label>
            <select
              id="modal-sec-adviser"
              value={adviserId}
              onChange={(e) => setAdviserId(e.target.value)}
              className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
            >
              <option value="">-- No Class Adviser Assigned --</option>
              {facultyList.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.full_name} ({f.role} • {f.department ||"General"})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="modal-sec-room" className="block text-xs font-semibold text-cyprus-900 mb-1">
              Classroom Facility
            </label>
            <select
              id="modal-sec-room"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
            >
              <option value="">-- No Standard Classroom Assigned --</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.room_number} - {r.room_name} ({r.room_type})
                </option>
              ))}
            </select>
          </div>

          <div className="pt-3 border-t border-sand-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-sand-300 text-xs font-semibold text-sand-700 hover:bg-sand-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-1.5 rounded-lg bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
            >
              {isSaving ?"Saving..." :"Save Section"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// 3. Department Modal
interface DepartmentFormModalProps {
  isOpen: boolean;
  initialData: Department | null;
  facultyList: Profile[];
  onClose: () => void;
  onSave: (data: {
    dept_code: string;
    dept_name: string;
    dept_head_id: string | null;
    description: string | null;
    is_active: boolean;
    sort_order: number;
  }) => Promise<void>;
  isSaving: boolean;
}

const DepartmentFormModal: React.FC<DepartmentFormModalProps> = ({
  initialData,
  facultyList,
  onClose,
  onSave,
  isSaving,
}) => {
  const [deptCode, setDeptCode] = useState(initialData?.dept_code ||"");
  const [deptName, setDeptName] = useState(initialData?.dept_name ||"");
  const [deptHeadId, setDeptHeadId] = useState(initialData?.dept_head_id ||"");
  const [description, setDescription] = useState(initialData?.description ||"");
  const [sortOrder, setSortOrder] = useState<number>(initialData?.sort_order || 1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      dept_code: deptCode.trim().toUpperCase(),
      dept_name: deptName.trim(),
      dept_head_id: deptHeadId || null,
      description: description.trim() || null,
      is_active: true,
      sort_order: sortOrder,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-cyprus-950/60 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-md bg-white rounded-2xl border border-sand-300 shadow-xl overflow-hidden">
        <div className="p-4 border-b border-sand-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-cyprus-900 font-display">
            {initialData ?"Edit Department" :"Add Academic Department"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-sand-500 hover:text-sand-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="modal-dept-code" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Dept Code
              </label>
              <input
                id="modal-dept-code"
                type="text"
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value.toUpperCase())}
                placeholder="e.g. SCI"
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono font-bold text-cyprus-900"
                required
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="modal-dept-name" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Department Name
              </label>
              <input
                id="modal-dept-name"
                type="text"
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="Science & Technology"
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="modal-dept-head" className="block text-xs font-semibold text-cyprus-900 mb-1">
              Department Head / Coordinator
            </label>
            <select
              id="modal-dept-head"
              value={deptHeadId}
              onChange={(e) => setDeptHeadId(e.target.value)}
              className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
            >
              <option value="">-- No Department Head Assigned --</option>
              {facultyList.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.full_name} ({f.designation || f.role})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="modal-dept-desc" className="block text-xs font-semibold text-cyprus-900 mb-1">
              Description / Mandate
            </label>
            <textarea
              id="modal-dept-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Scope of subjects, teachers, and curriculum supervision..."
              className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
            />
          </div>

          <div>
            <label htmlFor="modal-dept-order" className="block text-xs font-semibold text-cyprus-900 mb-1">
              Display Sort Order
            </label>
            <input
              id="modal-dept-order"
              type="number"
              min={1}
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value))}
              className="w-24 py-1.5 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono font-medium text-cyprus-900"
            />
          </div>

          <div className="pt-3 border-t border-sand-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-sand-300 text-xs font-semibold text-sand-700 hover:bg-sand-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-1.5 rounded-lg bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
            >
              {isSaving ?"Saving..." :"Save Department"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// 4. Subject Modal
interface SubjectFormModalProps {
  isOpen: boolean;
  initialData: Subject | null;
  schoolYear?: string | null;
  terms?: AcademicTerm[];
  allSections?: Section[];
  initialTermOfferings?: Array<{ term_id: string; minutes_per_week: number | null }>;
  initialTermLoadRefs?: Array<{
    id: string;
    term_id: string;
    subject_id: string;
    section_id: string;
    teacher_id: string | null;
    teaching_minutes_weekly: number | null;
    target_minutes_weekly: number | null;
    is_plotted: boolean;
  }>;
  defaultGradeLevel?: number;
  onClose: () => void;
  onSave: (data: {
    subject_code: string;
    subject_name: string;
    grade_level: number;
    track_strand: string | null;
    category: SubjectCategory;
    curriculum_version: SubjectCurriculumVersion;
    minutes_per_week: number;
    requires_lab: boolean;
    term_offerings?: Array<{
      term_id: string;
      minutes_per_week: number | null;
      section_ids?: string[];
      section_minutes_by_id?: Record<string, number | null>;
    }>;
  }) => Promise<void>;
  isSaving: boolean;
}

const SubjectFormModal: React.FC<SubjectFormModalProps> = ({
  initialData,
  schoolYear = "2026-2027",
  terms = [],
  allSections = [],
  initialTermOfferings = [],
  initialTermLoadRefs = [],
  defaultGradeLevel = 7,
  onClose,
  onSave,
  isSaving,
}) => {
  const startingGrade = initialData?.grade_level || defaultGradeLevel;
  const grade12IsOldShs = isOldShsGrade12ForSchoolYear(12, schoolYear);
  const catalogDefaultMinutes =
    initialData?.catalog_minutes_per_week ?? initialData?.minutes_per_week ?? 240;

  const [subjectCode, setSubjectCode] = useState(initialData?.subject_code ||"");
  const [subjectName, setSubjectName] = useState(initialData?.subject_name ||"");
  const [gradeLevel, setGradeLevel] = useState<number>(startingGrade);
  const [trackStrand, setTrackStrand] = useState(initialData?.track_strand ||"");
  const [category, setCategory] = useState<SubjectCategory>(
    initialData?.category || defaultCategoryForGrade(startingGrade, schoolYear)
  );
  const [curriculumVersion, setCurriculumVersion] = useState<SubjectCurriculumVersion>(
    initialData?.curriculum_version || defaultCurriculumVersionForGrade(startingGrade, schoolYear)
  );
  const [minutesPerWeek, setMinutesPerWeek] = useState<number>(catalogDefaultMinutes);
  const [requiresLab, setRequiresLab] = useState<boolean>(initialData?.requires_lab || false);
  const [checkedTermIds, setCheckedTermIds] = useState<Set<string>>(
    () => new Set(initialTermOfferings.map((o) => o.term_id))
  );
  const [termMinutesInput, setTermMinutesInput] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const o of initialTermOfferings) {
      if (o.minutes_per_week != null && o.minutes_per_week > 0) {
        map[o.term_id] = String(o.minutes_per_week);
      }
    }
    return map;
  });
  const [sectionIdsByTerm, setSectionIdsByTerm] = useState<Record<string, string[]>>(() => {
    const map: Record<string, string[]> = {};
    for (const t of terms) {
      const existingSecs = initialTermLoadRefs
        .filter((l) => l.term_id === t.id)
        .map((l) => l.section_id);
      if (existingSecs.length > 0) {
        map[t.id] = Array.from(new Set(existingSecs));
      } else if (!initialData && initialTermOfferings.some((o) => o.term_id === t.id)) {
        map[t.id] = allSections
          .filter((s) => s.term_id === t.id && s.grade_level === startingGrade)
          .map((s) => s.id);
      }
    }
    return map;
  });
  const [sectionMinutesByTerm, setSectionMinutesByTerm] = useState<
    Record<string, Record<string, string>>
  >(() => {
    const map: Record<string, Record<string, string>> = {};
    for (const ref of initialTermLoadRefs) {
      const mins = ref.target_minutes_weekly ?? ref.teaching_minutes_weekly;
      if (mins != null && mins > 0) {
        if (!map[ref.term_id]) map[ref.term_id] = {};
        const bySec = map[ref.term_id]!;
        if (bySec[ref.section_id] === undefined) {
          bySec[ref.section_id] = String(mins);
        }
      }
    }
    return map;
  });
  const [showOtherGradesByTerm, setShowOtherGradesByTerm] = useState<Record<string, boolean>>({});
  const [isCustomTrack, setIsCustomTrack] = useState<boolean>(() => {
    const val = initialData?.track_strand?.trim() || "";
    return Boolean(val) && !SSHS_TRACK_OPTIONS.includes(val as (typeof SSHS_TRACK_OPTIONS)[number]);
  });

  const isSshsSubject = curriculumVersion === "SSHS" || isSshsGrade(gradeLevel, schoolYear);

  const toggleTermOffering = (termId: string) => {
    const willBeChecked = !checkedTermIds.has(termId);
    setCheckedTermIds((prev) => {
      const next = new Set(prev);
      if (willBeChecked) {
        next.add(termId);
      } else {
        next.delete(termId);
      }
      return next;
    });

    if (willBeChecked && !sectionIdsByTerm[termId]?.length) {
      const matching = allSections
        .filter((s) => s.term_id === termId && s.grade_level === gradeLevel)
        .map((s) => s.id);
      if (matching.length > 0) {
        setSectionIdsByTerm((prev) => ({
          ...prev,
          [termId]: matching,
        }));
      }
    }
  };

  const toggleTermSection = (termId: string, secId: string) => {
    const lockedRef = initialTermLoadRefs.find(
      (l) => l.term_id === termId && l.section_id === secId && (l.teacher_id || l.is_plotted)
    );
    if (lockedRef) return;

    setSectionIdsByTerm((prev) => {
      const current = new Set(prev[termId] || []);
      if (current.has(secId)) {
        current.delete(secId);
      } else {
        current.add(secId);
      }
      return { ...prev, [termId]: Array.from(current) };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const safeDefaultMins = Math.max(1, Math.round(Number(minutesPerWeek) || 240));
    const term_offerings =
      terms.length > 0
        ? Array.from(checkedTermIds).map((termId) => {
            const raw = (termMinutesInput[termId] || "").trim();
            const parsed = raw ? Math.round(Number(raw)) : NaN;
            const override =
              Number.isFinite(parsed) && parsed > 0 && parsed !== safeDefaultMins
                ? parsed
                : null;
            const chosenSecIds = sectionIdsByTerm[termId] || [];
            const secMinsInput = sectionMinutesByTerm[termId] || {};
            const section_minutes_by_id: Record<string, number | null> = {};
            const termEffectiveMins = override ?? safeDefaultMins;
            for (const secId of chosenSecIds) {
              const rawSec = (secMinsInput[secId] || "").trim();
              const parsedSec = rawSec ? Math.round(Number(rawSec)) : NaN;
              section_minutes_by_id[secId] =
                Number.isFinite(parsedSec) && parsedSec > 0 ? parsedSec : termEffectiveMins;
            }
            return {
              term_id: termId,
              minutes_per_week: override,
              section_ids: chosenSecIds,
              section_minutes_by_id,
            };
          })
        : undefined;

    onSave({
      subject_code: subjectCode.trim().toUpperCase(),
      subject_name: subjectName.trim(),
      grade_level: gradeLevel,
      track_strand: trackStrand.trim() || null,
      category,
      curriculum_version: curriculumVersion,
      minutes_per_week: safeDefaultMins,
      requires_lab: requiresLab,
      term_offerings,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-cyprus-950/60 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-lg max-h-[92vh] flex flex-col bg-white rounded-2xl border border-sand-300 shadow-xl overflow-hidden">
        <div className="p-4 border-b border-sand-200 flex items-center justify-between shrink-0">
          <h3 className="text-sm font-bold text-cyprus-900 font-display">
            {initialData ?"Edit Curriculum Subject" :"Add Curriculum Subject"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-sand-500 hover:text-sand-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="modal-sub-code" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Subject Code
              </label>
              <input
                id="modal-sub-code"
                type="text"
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value.toUpperCase())}
                placeholder="MATH-7"
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono font-bold text-cyprus-900"
                required
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="modal-sub-name" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Subject Title
              </label>
              <input
                id="modal-sub-name"
                type="text"
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="Mathematics 7"
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="modal-sub-grade" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Grade Level
              </label>
              <select
                id="modal-sub-grade"
                value={gradeLevel}
                onChange={(e) => {
                  const nextGrade = Number(e.target.value);
                  setGradeLevel(nextGrade);
                  if (!initialData) {
                    setCurriculumVersion(defaultCurriculumVersionForGrade(nextGrade, schoolYear));
                    setCategory(defaultCategoryForGrade(nextGrade, schoolYear));
                  }
                }}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
              >
                <option value={7}>Grade 7</option>
                <option value={8}>Grade 8</option>
                <option value={9}>Grade 9</option>
                <option value={10}>Grade 10</option>
                <option value={11}>Grade 11 (SSHS)</option>
                <option value={12}>Grade 12 ({grade12IsOldShs ? "Old SHS" : "SSHS"})</option>
              </select>
            </div>

            <div>
              <label htmlFor="modal-sub-cat" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Category
              </label>
              <select
                id="modal-sub-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as SubjectCategory)}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
              >
                <option value="Core">Core</option>
                <option value="Elective">Elective</option>
                <option value="Applied">Applied</option>
                <option value="Specialized">Specialized</option>
                <option value="TVL">TVL</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="modal-sub-curriculum-ver" className="block text-xs font-semibold text-cyprus-900 mb-1">
              Curriculum Version
            </label>
            <select
              id="modal-sub-curriculum-ver"
              value={curriculumVersion}
              onChange={(e) => setCurriculumVersion(e.target.value as SubjectCurriculumVersion)}
              className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
            >
              <option value="JHS MATATAG">JHS MATATAG (Grades 7–10)</option>
              <option value="SSHS">
                {grade12IsOldShs
                  ? "Strengthened SHS — Grade 11 (and Grade 12 next SY)"
                  : "Strengthened SHS (SSHS) — Grades 11 & 12"}
              </option>
              <option value="Old SHS">Old K-12 SHS Curriculum — Grade 12 (SY 2026–2027)</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <label htmlFor="modal-sub-track" className="block text-xs font-semibold text-cyprus-900">
                  Track / Strand {isSshsSubject ? "" : "(Optional)"}
                </label>
                {isSshsSubject && (
                  <button
                    type="button"
                    onClick={() => setIsCustomTrack((prev) => !prev)}
                    className="text-[11px] font-semibold text-[#0F3D2E] hover:text-[#9E1B32] cursor-pointer"
                  >
                    {isCustomTrack ? "Standard" : "Custom"}
                  </button>
                )}
              </div>
              {isSshsSubject && !isCustomTrack ? (
                <select
                  id="modal-sub-track"
                  value={trackStrand}
                  onChange={(e) => setTrackStrand(e.target.value)}
                  className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
                >
                  <option value="">-- Select Track --</option>
                  {SSHS_TRACK_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="modal-sub-track"
                  type="text"
                  value={trackStrand}
                  onChange={(e) => setTrackStrand(e.target.value)}
                  placeholder={
                    isSshsSubject
                      ? "Academic or Technical-Professional (TechPro)"
                      : gradeLevel === 12
                        ? "HUMSS, STEM, TVL-ICT"
                        : "Optional (JHS MATATAG)"
                  }
                  className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
                />
              )}
            </div>

            <div>
              <label htmlFor="modal-sub-mins" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Default Minutes / Week
              </label>
              <input
                id="modal-sub-mins"
                type="number"
                step={1}
                min={1}
                value={minutesPerWeek}
                onChange={(e) => setMinutesPerWeek(Number(e.target.value))}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono font-medium text-cyprus-900"
                required
              />
            </div>
          </div>

          {terms.length > 0 && (
            <div className="rounded-xl border border-sand-200 bg-sand-50/70 p-3 space-y-2.5">
              <div>
                <div className="text-xs font-bold text-cyprus-900">
                  Assign to Academic Terms &amp; Sections ({checkedTermIds.size} selected)
                </div>
                <p className="text-[11px] text-sand-600">
                  Check each term and select one or more sections that will take this subject.
                </p>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                {terms.map((t) => {
                  const isChecked = checkedTermIds.has(t.id);
                  const rawOverride = termMinutesInput[t.id];
                  const effectiveMins =
                    rawOverride && Number(rawOverride) > 0
                      ? Number(rawOverride)
                      : minutesPerWeek || 240;
                  const hrs = effectiveMins / 60;
                  const hrsLabel = Number.isInteger(hrs) ? `${hrs}h` : `${hrs.toFixed(1)}h`;
                  const isCustomized =
                    isChecked &&
                    Boolean(rawOverride && Number(rawOverride) > 0) &&
                    Number(rawOverride) !== minutesPerWeek;

                  const termSections = allSections.filter((s) => s.term_id === t.id);
                  const matchingGradeSecs = termSections.filter(
                    (s) => s.grade_level === gradeLevel
                  );
                  const otherGradeSecs = termSections.filter(
                    (s) => s.grade_level !== gradeLevel
                  );
                  const chosenSecSet = new Set(sectionIdsByTerm[t.id] || []);
                  const showOtherGrades = Boolean(showOtherGradesByTerm[t.id]);
                  const visibleSections = showOtherGrades
                    ? [...matchingGradeSecs, ...otherGradeSecs]
                    : matchingGradeSecs.length > 0
                      ? matchingGradeSecs
                      : termSections;

                  return (
                    <div
                      key={t.id}
                      className={`px-2.5 py-2 rounded-lg border transition-colors ${
                        isChecked
                          ? "bg-white border-[#0F3D2E]/40"
                          : "bg-white/60 border-sand-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`sub-term-chk-${t.id}`}
                          className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer text-xs font-semibold text-cyprus-900"
                        >
                          <input
                            id={`sub-term-chk-${t.id}`}
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleTermOffering(t.id)}
                            className="w-4 h-4 rounded accent-[#0F3D2E] cursor-pointer shrink-0"
                          />
                          <span className="truncate">
                            SY {t.school_year} • Term {t.term_number}
                          </span>
                          {t.is_active && (
                            <span className="px-1.5 py-0.5 rounded bg-[#E6EFEA] text-[#0F3D2E] text-[10px] font-bold shrink-0">
                              Active
                            </span>
                          )}
                        </label>

                        {isChecked ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              id={`sub-term-mins-${t.id}`}
                              type="number"
                              min={1}
                              step={1}
                              aria-label={`Weekly minutes for SY ${t.school_year} Term ${t.term_number}`}
                              value={
                                rawOverride !== undefined ? rawOverride : String(minutesPerWeek || 240)
                              }
                              onChange={(e) => {
                                const val = e.target.value;
                                setTermMinutesInput((prev) => ({ ...prev, [t.id]: val }));
                              }}
                              className={`w-16 py-1 px-2 rounded-md border text-right font-mono text-xs font-semibold ${
                                isCustomized
                                  ? "border-amber-400 bg-amber-50 text-amber-900"
                                  : "border-sand-300 bg-sand-50 text-cyprus-900"
                              }`}
                            />
                            <span className="font-mono text-[11px] text-sand-600 whitespace-nowrap">
                              m ({hrsLabel})
                            </span>
                          </div>
                        ) : (
                          <span className="text-[11px] text-sand-400 italic shrink-0">
                            Not in term
                          </span>
                        )}
                      </div>

                      {isChecked && termSections.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-sand-200/80 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-sand-700">
                              Sections ({chosenSecSet.size} selected):
                            </span>
                            <div className="flex items-center gap-2">
                              {matchingGradeSecs.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSectionIdsByTerm((prev) => ({
                                      ...prev,
                                      [t.id]: Array.from(
                                        new Set([
                                          ...(prev[t.id] || []),
                                          ...matchingGradeSecs.map((s) => s.id),
                                        ])
                                      ),
                                    }))
                                  }
                                  className="text-[10px] font-semibold text-[#0F3D2E] hover:underline cursor-pointer"
                                >
                                  All G{gradeLevel}
                                </button>
                              )}
                              {otherGradeSecs.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowOtherGradesByTerm((prev) => ({
                                      ...prev,
                                      [t.id]: !prev[t.id],
                                    }))
                                  }
                                  className="text-[10px] font-semibold text-sand-600 hover:text-cyprus-900 cursor-pointer"
                                >
                                  {showOtherGrades ? "Hide other grades" : "+ Other grades"}
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {visibleSections.map((sec) => {
                              const secChecked = chosenSecSet.has(sec.id);
                              const existingRef = initialTermLoadRefs.find(
                                (l) => l.term_id === t.id && l.section_id === sec.id
                              );
                              const isLocked = Boolean(
                                existingRef?.teacher_id || existingRef?.is_plotted
                              );

                              return (
                                <label
                                  key={sec.id}
                                  htmlFor={`sub-term-${t.id}-sec-${sec.id}`}
                                  title={
                                    isLocked
                                      ? "Already assigned to a teacher or plotted on Schedule Grid"
                                      : `Include Grade ${sec.grade_level} - ${sec.section_name}`
                                  }
                                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                                    isLocked
                                      ? "bg-[#E6EFEA] border-[#B8CEC5] text-[#0F3D2E] cursor-not-allowed"
                                      : secChecked
                                        ? "bg-[#E6EFEA]/70 border-[#0F3D2E]/40 text-[#1C2420] cursor-pointer"
                                        : "bg-sand-50 border-sand-200 text-sand-700 hover:bg-white cursor-pointer"
                                  }`}
                                >
                                  <input
                                    id={`sub-term-${t.id}-sec-${sec.id}`}
                                    type="checkbox"
                                    checked={secChecked}
                                    disabled={isLocked}
                                    onChange={() => toggleTermSection(t.id, sec.id)}
                                    className="w-3.5 h-3.5 rounded accent-[#0F3D2E] shrink-0"
                                  />
                                  <span>
                                    G{sec.grade_level} {sec.section_name}
                                  </span>
                                  {isLocked && (
                                    <span className="text-[9px] font-bold uppercase text-[#0F3D2E]">
                                      • Assigned
                                    </span>
                                  )}
                                </label>
                              );
                            })}
                          </div>

                          {chosenSecSet.size > 1 && (
                            <div className="pt-1.5 border-t border-sand-100 space-y-1.5">
                              <div className="text-[10px] font-semibold text-sand-600">
                                Separate weekly minutes per class ({chosenSecSet.size} sections):
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {termSections
                                  .filter((sec) => chosenSecSet.has(sec.id))
                                  .map((sec) => {
                                    const rawSecVal = sectionMinutesByTerm[t.id]?.[sec.id];
                                    const displaySecVal =
                                      rawSecVal !== undefined ? rawSecVal : String(effectiveMins);
                                    const numSecVal = Number(displaySecVal);
                                    const isSecCustom =
                                      Number.isFinite(numSecVal) &&
                                      numSecVal > 0 &&
                                      numSecVal !== effectiveMins;

                                    return (
                                      <div
                                        key={`sec-mins-${t.id}-${sec.id}`}
                                        className="flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-sand-50 border border-sand-200"
                                      >
                                        <label
                                          htmlFor={`sub-term-${t.id}-sec-mins-${sec.id}`}
                                          className="text-[11px] font-medium text-cyprus-900 truncate"
                                        >
                                          G{sec.grade_level} {sec.section_name}
                                        </label>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <input
                                            id={`sub-term-${t.id}-sec-mins-${sec.id}`}
                                            type="number"
                                            min={1}
                                            step={1}
                                            aria-label={`Weekly minutes for Grade ${sec.grade_level} ${sec.section_name}`}
                                            value={displaySecVal}
                                            onChange={(e) => {
                                              const val = e.target.value;
                                              setSectionMinutesByTerm((prev) => ({
                                                ...prev,
                                                [t.id]: {
                                                  ...(prev[t.id] || {}),
                                                  [sec.id]: val,
                                                },
                                              }));
                                            }}
                                            className={`w-14 py-0.5 px-1.5 rounded border text-right font-mono text-[11px] font-semibold ${
                                              isSecCustom
                                                ? "border-amber-400 bg-amber-50 text-amber-900"
                                                : "border-sand-300 bg-white text-cyprus-900"
                                            }`}
                                          />
                                          <span className="font-mono text-[10px] text-sand-500">m</span>
                                        </div>
                                      </div>
                                    );
                                  })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center gap-2">
            <input
              id="modal-sub-lab"
              type="checkbox"
              checked={requiresLab}
              onChange={(e) => setRequiresLab(e.target.checked)}
              className="w-4 h-4 text-crimson-600 rounded-sm focus-visible:ring-crimson-600"
            />
            <label htmlFor="modal-sub-lab" className="text-xs font-semibold text-cyprus-900 cursor-pointer">
              Requires Specialized Laboratory / TVL Workshop
            </label>
          </div>

          <div className="pt-3 border-t border-sand-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-sand-300 text-xs font-semibold text-sand-700 hover:bg-sand-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-1.5 rounded-lg bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
            >
              {isSaving ?"Saving..." :"Save Subject"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// 5. Time Slot Modal
interface TimeSlotFormModalProps {
  isOpen: boolean;
  initialData: TimeSlot | null;
  isOverrideMode?: boolean;
  scopeLabel?: string;
  onClose: () => void;
  onSave: (data: {
    slot_number: number;
    slot_label: string;
    start_time: string;
    end_time: string;
    duration_minutes: number;
    slot_type:"Academic" |"Flag Ceremony" |"Recess" |"Lunch" |"Homeroom";
    sort_order: number;
  }) => Promise<void>;
  isSaving: boolean;
}

const computeMinutesDiff = (start: string, end: string): number | null => {
  if (!start || !end) return null;
  const [sh, sm] = start.slice(0, 5).split(":").map(Number);
  const [eh, em] = end.slice(0, 5).split(":").map(Number);
  if (sh === undefined || sm === undefined || eh === undefined || em === undefined) return null;
  const diff = eh * 60 + em - (sh * 60 + sm);
  return diff > 0 ? diff : null;
};

const TimeSlotFormModal: React.FC<TimeSlotFormModalProps> = ({
  initialData,
  isOverrideMode = false,
  scopeLabel,
  onClose,
  onSave,
  isSaving,
}) => {
  const [slotNumber, setSlotNumber] = useState<number>(initialData?.slot_number || 1);
  const [slotLabel, setSlotLabel] = useState(initialData?.slot_label ||"");
  const [startTime, setStartTime] = useState(initialData?.start_time.slice(0, 5) ||"07:30");
  const [endTime, setEndTime] = useState(initialData?.end_time.slice(0, 5) ||"08:30");
  const [durationMinutes, setDurationMinutes] = useState<number>(initialData?.duration_minutes || 60);
  const [slotType, setSlotType] = useState<"Academic" |"Flag Ceremony" |"Recess" |"Lunch" |"Homeroom">(
    initialData?.slot_type ||"Academic"
  );
  const [sortOrder, setSortOrder] = useState<number>(initialData?.sort_order || 1);

  const handleTimeChange = (nextStart: string, nextEnd: string) => {
    setStartTime(nextStart);
    setEndTime(nextEnd);
    const diff = computeMinutesDiff(nextStart, nextEnd);
    if (diff !== null) {
      setDurationMinutes(diff);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      slot_number: slotNumber,
      slot_label: slotLabel.trim(),
      start_time: startTime.length === 5 ? `${startTime}:00` : startTime,
      end_time: endTime.length === 5 ? `${endTime}:00` : endTime,
      duration_minutes: durationMinutes,
      slot_type: slotType,
      sort_order: sortOrder,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-cyprus-950/60 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-md bg-white rounded-2xl border border-sand-300 shadow-xl overflow-hidden">
        <div className="p-4 border-b border-sand-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-cyprus-900 font-display">
              {isOverrideMode
                ? `Customize Time Range (${scopeLabel || "Override"})`
                : initialData
                ? "Edit Time Period"
                : "Add Daily Time Period"}
            </h3>
            {isOverrideMode && (
              <p className="text-[11px] text-sand-600 mt-0.5">
                Adjusts start/end time & minutes only for this schedule scope.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-sand-500 hover:text-sand-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="modal-slot-num" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Period #
              </label>
              <input
                id="modal-slot-num"
                type="number"
                min={0}
                value={slotNumber}
                onChange={(e) => setSlotNumber(Number(e.target.value))}
                disabled={isOverrideMode}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono font-medium text-cyprus-900 disabled:bg-sand-100 disabled:text-sand-600"
                required
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="modal-slot-label" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Period Label
              </label>
              <input
                id="modal-slot-label"
                type="text"
                value={slotLabel}
                onChange={(e) => setSlotLabel(e.target.value)}
                placeholder="Period 1, Morning Recess"
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="modal-slot-start" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Start Time
              </label>
              <input
                id="modal-slot-start"
                type="time"
                value={startTime}
                onChange={(e) => handleTimeChange(e.target.value, endTime)}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono text-cyprus-900"
                required
              />
            </div>
            <div>
              <label htmlFor="modal-slot-end" className="block text-xs font-semibold text-cyprus-900 mb-1">
                End Time
              </label>
              <input
                id="modal-slot-end"
                type="time"
                value={endTime}
                onChange={(e) => handleTimeChange(startTime, e.target.value)}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono text-cyprus-900"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="modal-slot-type" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Period Type
              </label>
              <select
                id="modal-slot-type"
                value={slotType}
                onChange={(e) => setSlotType(e.target.value as"Academic" |"Flag Ceremony" |"Recess" |"Lunch" |"Homeroom")}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
              >
                <option value="Academic">Academic Class</option>
                <option value="Recess">Recess</option>
                <option value="Lunch">Lunch Break</option>
                <option value="Flag Ceremony">Flag Ceremony</option>
                <option value="Homeroom">Homeroom / Club Activity</option>
              </select>
            </div>

            <div>
              <label htmlFor="modal-slot-duration" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Duration (Mins)
              </label>
              <input
                id="modal-slot-duration"
                type="number"
                min={1}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono text-cyprus-900"
                required
              />
            </div>
          </div>

          {!isOverrideMode && (
            <div>
              <label htmlFor="modal-slot-sort" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Sequence Order
              </label>
              <input
                id="modal-slot-sort"
                type="number"
                min={1}
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value))}
                className="w-24 py-1.5 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono font-medium text-cyprus-900"
              />
            </div>
          )}

          <div className="pt-3 border-t border-sand-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-sand-300 text-xs font-semibold text-sand-700 hover:bg-sand-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-1.5 rounded-lg bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
            >
              {isSaving ? "Saving..." : isOverrideMode ? "Save Custom Time" : "Save Time Period"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// 6. Room Modal
interface RoomFormModalProps {
  isOpen: boolean;
  initialData: Room | null;
  onClose: () => void;
  onSave: (data: {
    room_number: string;
    room_name: string;
    room_type:"Standard Classroom" |"Science Laboratory" |"Computer Laboratory" |"TVL Workshop" |"Covered Court";
    capacity: number;
    is_specialized: boolean;
  }) => Promise<void>;
  isSaving: boolean;
}

const RoomFormModal: React.FC<RoomFormModalProps> = ({
  initialData,
  onClose,
  onSave,
  isSaving,
}) => {
  const [roomNumber, setRoomNumber] = useState(initialData?.room_number ||"");
  const [roomName, setRoomName] = useState(initialData?.room_name ||"");
  const [roomType, setRoomType] = useState<"Standard Classroom" |"Science Laboratory" |"Computer Laboratory" |"TVL Workshop" |"Covered Court">(
    initialData?.room_type ||"Standard Classroom"
  );
  const [capacity, setCapacity] = useState<number>(initialData?.capacity || 45);
  const [isSpecialized, setIsSpecialized] = useState<boolean>(initialData?.is_specialized || false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      room_number: roomNumber.trim(),
      room_name: roomName.trim(),
      room_type: roomType,
      capacity,
      is_specialized: isSpecialized || roomType !=="Standard Classroom",
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-cyprus-950/60 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-md bg-white rounded-2xl border border-sand-300 shadow-xl overflow-hidden">
        <div className="p-4 border-b border-sand-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-cyprus-900 font-display">
            {initialData ?"Edit Room / Facility" :"Add Room / Facility"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-sand-500 hover:text-sand-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="modal-room-num" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Room #
              </label>
              <input
                id="modal-room-num"
                type="text"
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                placeholder="R-101"
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono font-bold text-cyprus-900"
                required
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="modal-room-name" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Facility Name
              </label>
              <input
                id="modal-room-name"
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Grade 7 Rizal Classroom"
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-medium text-cyprus-900"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="modal-room-type" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Facility Type
              </label>
              <select
                id="modal-room-type"
                value={roomType}
                onChange={(e) => {
                  const val = e.target.value as"Standard Classroom" |"Science Laboratory" |"Computer Laboratory" |"TVL Workshop" |"Covered Court";
                  setRoomType(val);
                  if (val !=="Standard Classroom") setIsSpecialized(true);
                }}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-semibold text-cyprus-900"
              >
                <option value="Standard Classroom">Standard Classroom</option>
                <option value="Science Laboratory">Science Laboratory</option>
                <option value="Computer Laboratory">Computer Laboratory</option>
                <option value="TVL Workshop">TVL Workshop</option>
                <option value="Covered Court">Covered Court</option>
              </select>
            </div>

            <div>
              <label htmlFor="modal-room-cap" className="block text-xs font-semibold text-cyprus-900 mb-1">
                Capacity (Students)
              </label>
              <input
                id="modal-room-cap"
                type="number"
                min={10}
                max={200}
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
                className="w-full py-2 px-3 rounded-lg border border-sand-300 bg-white text-xs font-mono text-cyprus-900"
                required
              />
            </div>
          </div>

          <div className="pt-2 flex items-center gap-2">
            <input
              id="modal-room-special"
              type="checkbox"
              checked={isSpecialized}
              onChange={(e) => setIsSpecialized(e.target.checked)}
              className="w-4 h-4 text-crimson-600 rounded-sm focus-visible:ring-crimson-600"
            />
            <label htmlFor="modal-room-special" className="text-xs font-semibold text-cyprus-900 cursor-pointer">
              Mark as Specialized Facility (Enforces zero double-booking in scheduler)
            </label>
          </div>

          <div className="pt-3 border-t border-sand-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-sand-300 text-xs font-semibold text-sand-700 hover:bg-sand-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-1.5 rounded-lg bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
            >
              {isSaving ?"Saving..." :"Save Room"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

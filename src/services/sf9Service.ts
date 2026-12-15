/**
 * sf9Service.ts
 * Consolidates Class Records across Terms 1, 2, 3 + SF2 Daily Attendance
 * to generate Class Summary sheets and official DepEd SF9 Report Cards
 * for Grades 7-10 (MATATAG JHS), Grade 11 (SSHS Academic & TechPro), and Grade 12 (Old SHS).
 */

import { supabase } from "../lib/supabase";
import { getSF9PerformanceDescriptor } from "./transmutationEngine";
import { isSshsGrade } from "../utils/shsCurriculum";
import type {
  Section,
  Learner,
  SectionSubject,
  ClassRecord,
  StudentGrade,
  SF9AdviserRecord,
  SF9LearnerReport,
  SF9SubjectGradeRow,
  SF9MonthlyAttendanceCell,
  SF9TransfereeSubjectGrades,
  Subject,
} from "../types";

export const SF9_MONTH_KEYS = [
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
] as const;

export const DEFAULT_SF9_CLASS_DAYS: Record<string, number> = {
  Jun: 20,
  Jul: 20,
  Aug: 20,
  Sep: 20,
  Oct: 20,
  Nov: 20,
  Dec: 20,
  Jan: 18,
  Feb: 18,
  Mar: 20,
  Apr: 5,
};

const MONTH_INDEX_TO_KEY: Record<number, string> = {
  5: "Jun",
  6: "Jul",
  7: "Aug",
  8: "Sep",
  9: "Oct",
  10: "Nov",
  11: "Dec",
  0: "Jan",
  1: "Feb",
  2: "Mar",
  3: "Apr",
};

export type SF9TemplateVariant =
  | "JHS_MATATAG"
  | "SSHS_ACADEMIC"
  | "SSHS_TECHPRO"
  | "OLD_SHS";

export interface ConsolidatedSectionData {
  section: Section;
  schoolYear: string;
  variant: SF9TemplateVariant;
  learners: Learner[];
  sectionSubjects: SectionSubject[];
  reports: SF9LearnerReport[];
}

function computeSubjectFinalAndRemarks(
  t1: number | null,
  t2: number | null,
  t3: number | null,
  isOldShs: boolean
): { finalGrade: number | null; remarks: string } {
  if (t1 === null || t2 === null || t3 === null) {
    return { finalGrade: null, remarks: "" };
  }
  const finalGrade = Math.round((t1 + t2 + t3) / 3);
  const { remarks } = getSF9PerformanceDescriptor(finalGrade, isOldShs);
  return { finalGrade, remarks };
}

function computeGeneralAverageAndRemarks(
  rows: SF9SubjectGradeRow[],
  variant: SF9TemplateVariant
): { generalAverage: number | null; generalRemarks: string } {
  const isOldShs = variant === "OLD_SHS";
  const nonSubRows = rows.filter((r) => !r.isSubRow);
  const allComplete = nonSubRows.length > 0 && nonSubRows.every((r) => r.finalGrade !== null);
  if (!allComplete) {
    return { generalAverage: null, generalRemarks: "" };
  }

  let generalAverage: number | null = null;
  if (variant === "SSHS_ACADEMIC" || variant === "SSHS_TECHPRO") {
    const totalW = nonSubRows.reduce((s, r) => s + (r.units || 1), 0);
    const weightedSum = nonSubRows.reduce((s, r) => s + (r.finalGrade || 0) * (r.units || 1), 0);
    generalAverage = totalW > 0 ? Math.round(weightedSum / totalW) : null;
  } else {
    generalAverage = Math.round(
      nonSubRows.reduce((s, r) => s + (r.finalGrade || 0), 0) / nonSubRows.length
    );
  }

  const { remarks: generalRemarks } = getSF9PerformanceDescriptor(generalAverage, isOldShs);
  return { generalAverage, generalRemarks };
}

function normalizeText(value?: string | null): string {
  return (value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function computeAge(birthdate?: string | null): number | null {
  if (!birthdate) return null;
  const dob = new Date(`${birthdate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age >= 0 ? age : null;
}

export function detectSF9TemplateVariant(
  section: Section,
  schoolYear?: string | null
): SF9TemplateVariant {
  if (section.grade_level <= 10) return "JHS_MATATAG";
  if (isSshsGrade(section.grade_level, schoolYear)) {
    const track = `${section.track_strand || ""} ${section.section_name || ""}`.toLowerCase();
    if (/technical-professional|techpro|tvl|ict|afa|awh|ind-tech|auto|maritime|create|artisan|htm/.test(track)) {
      return "SSHS_TECHPRO";
    }
    return "SSHS_ACADEMIC";
  }
  return "OLD_SHS";
}

function isNonGradedGuidanceOrAral(subject: Pick<Subject, "subject_code" | "subject_name">): boolean {
  const code = subject.subject_code.toUpperCase();
  const name = subject.subject_name.toLowerCase();
  return (
    code.startsWith("HGP") ||
    code.startsWith("ARAL") ||
    code.startsWith("CAT") ||
    code.startsWith("REL") ||
    code.startsWith("REM") ||
    /homeroom guidance|religion|remedial/.test(name)
  );
}

function matchGradeForLearner(
  grades: StudentGrade[],
  learner: Learner
): StudentGrade | undefined {
  if (learner.id) {
    const byId = grades.find((g) => g.learner_id === learner.id);
    if (byId) return byId;
  }
  if (learner.lrn) {
    const cleanLrn = learner.lrn.trim();
    const byLrn = grades.find((g) => (g.student_lrn || "").trim() === cleanLrn);
    if (byLrn) return byLrn;
  }
  const normName = normalizeText(learner.full_name);
  return grades.find((g) => normalizeText(g.student_name) === normName);
}

/**
 * Loads all data across Terms 1-3 for the logical class (grade_level + section_name)
 * within the school year and compiles both the Class Summary & SF9 Reports.
 */
export async function fetchConsolidatedSF9ForSection(
  section: Section
): Promise<ConsolidatedSectionData> {
  // 1. Resolve school year & all term sibling section IDs (T1, T2, T3)
  const { data: activeTermRow } = await supabase
    .from("academic_terms")
    .select("school_year")
    .eq("id", section.term_id)
    .single();

  const schoolYear = activeTermRow?.school_year || "2026-2027";
  const { data: syTerms } = await supabase
    .from("academic_terms")
    .select("id, term_number")
    .eq("school_year", schoolYear);

  const termNumberByTermId = new Map<string, 1 | 2 | 3>();
  (syTerms || []).forEach((t: { id: string; term_number: number }) => {
    termNumberByTermId.set(t.id, t.term_number as 1 | 2 | 3);
  });

  const syTermIds = (syTerms || []).map((t: { id: string }) => t.id);
  const { data: siblingSections } = syTermIds.length > 0
    ? await supabase
        .from("sections")
        .select("id, term_id")
        .in("term_id", syTermIds)
        .eq("grade_level", section.grade_level)
        .eq("section_name", section.section_name)
    : { data: [{ id: section.id, term_id: section.term_id }] };

  const siblingIds = (siblingSections && siblingSections.length > 0
    ? siblingSections
    : [{ id: section.id, term_id: section.term_id }]
  ).map((s: { id: string }) => s.id);

  // 2. Fetch learners, section_subjects, class_records (+grades), sf9_adviser_records, attendance, and JHS MAPEH catalog components
  const [learnersRes, secSubRes, recordsRes, adviserRecRes, attendanceRes, jhsMapehCatalogRes] = await Promise.all([
    supabase
      .from("learners")
      .select("*")
      .eq("section_id", section.id)
      .order("gender", { ascending: false })
      .order("full_name", { ascending: true }),
    supabase
      .from("section_subjects")
      .select(`
        *,
        subject:subjects_catalog(*),
        teacher:profiles!section_subjects_teacher_id_fkey(id, full_name, email, department, designation)
      `)
      .in("section_id", siblingIds)
      .order("sort_order", { ascending: true }),
    supabase
      .from("class_records")
      .select(`
        *,
        subject:subjects_catalog(*),
        grades:student_grades(*)
      `)
      .in("section_id", siblingIds),
    supabase
      .from("sf9_adviser_records")
      .select("*, learner:learners(id, lrn, full_name)")
      .in("section_id", siblingIds)
      .order("updated_at", { ascending: false }),
    supabase
      .from("daily_attendance_sessions")
      .select(`
        id,
        attendance_date,
        students:student_daily_attendance(student_name, student_lrn, status)
      `)
      .in("section_id", siblingIds),
    section.grade_level <= 10
      ? supabase
          .from("subjects_catalog")
          .select("*")
          .eq("grade_level", section.grade_level)
          .in("subject_code", [`MA-${section.grade_level}`, `PEH-${section.grade_level}`])
      : Promise.resolve({ data: [] as Subject[] }),
  ]);

  const learners = ((learnersRes.data || []) as Learner[]).filter(
    (l) => l.enrollment_status === "Enrolled" || l.enrollment_status === "Transferred In"
  );

  // Deduplicate connected subjects across terms by subject_id (preserving order)
  const subjectMap = new Map<string, SectionSubject>();
  for (const row of (secSubRes.data || []) as SectionSubject[]) {
    if (!row.subject) continue;
    if (!subjectMap.has(row.subject_id)) {
      subjectMap.set(row.subject_id, row);
    }
  }

  // Also include any subject that already has a class_record even if not explicitly in section_subjects
  const classRecords = (recordsRes.data || []) as Array<
    ClassRecord & { grades?: StudentGrade[]; subject?: Subject }
  >;
  for (const cr of classRecords) {
    if (cr.subject && !subjectMap.has(cr.subject_id)) {
      subjectMap.set(cr.subject_id, {
        id: cr.id,
        term_id: cr.term_id,
        section_id: cr.section_id,
        subject_id: cr.subject_id,
        teacher_id: cr.teacher_id,
        curriculum_type: cr.curriculum_type,
        units: isSshsGrade(section.grade_level, schoolYear) ? 2 : 1,
        sort_order: 99,
        subject: cr.subject,
      });
    }
  }

  const sectionSubjects = Array.from(subjectMap.values()).filter(
    (ss) => ss.subject && !isNonGradedGuidanceOrAral(ss.subject)
  );

  // Index class_records by `${subject_id}_${effectiveTermNumber}`
  const gradesLookup = new Map<string, StudentGrade[]>();
  for (const cr of classRecords) {
    const effectiveTerm = cr.term_number || termNumberByTermId.get(cr.term_id) || 1;
    const key = `${cr.subject_id}_${effectiveTerm}`;
    const prev = gradesLookup.get(key) || [];
    gradesLookup.set(key, [...prev, ...(cr.grades || [])]);
  }

  // Index and merge adviser records across all sibling terms (T1/T2/T3) by learner_id, LRN, or full name
  type AdviserRecordWithLearner = SF9AdviserRecord & {
    learner?: { id: string; lrn: string; full_name: string } | null;
  };
  const allAdviserRecs = (adviserRecRes.data || []) as AdviserRecordWithLearner[];
  const resolveAdviserRecordForLearner = (learner: Learner): SF9AdviserRecord | null => {
    const cleanLrn = (learner.lrn || "").trim();
    const normName = normalizeText(learner.full_name);

    const matches = allAdviserRecs.filter((rec) => {
      if (rec.learner_id === learner.id) return true;
      if (cleanLrn && rec.learner?.lrn && rec.learner.lrn.trim() === cleanLrn) return true;
      if (normName && rec.learner?.full_name && normalizeText(rec.learner.full_name) === normName) {
        return true;
      }
      return false;
    });

    if (matches.length === 0) return null;

    // Prefer current section's record first, then newest updated_at across sibling terms
    const ordered = [...matches].sort((a, b) => {
      const aCurr = a.section_id === section.id ? 1 : 0;
      const bCurr = b.section_id === section.id ? 1 : 0;
      if (bCurr !== aCurr) return bCurr - aCurr;
      return (b.updated_at || "").localeCompare(a.updated_at || "");
    });

    const mergedAttendance: Record<string, SF9MonthlyAttendanceCell> = {};
    const mergedManualGrades: Record<string, SF9TransfereeSubjectGrades> = {};
    for (let i = ordered.length - 1; i >= 0; i--) {
      const r = ordered[i];
      if (!r) continue;
      if (r.manual_attendance) {
        Object.assign(mergedAttendance, r.manual_attendance);
      }
      if (r.manual_grades) {
        for (const [k, v] of Object.entries(r.manual_grades)) {
          mergedManualGrades[k] = { ...(mergedManualGrades[k] || {}), ...v };
        }
      }
    }

    const first = ordered[0]!;
    const pickNonEmpty = (getter: (r: AdviserRecordWithLearner) => string | null | undefined) => {
      for (const r of ordered) {
        const val = getter(r);
        if (val !== undefined && val !== null && val.trim() !== "") return val;
      }
      return null;
    };

    return {
      id: first.id,
      section_id: first.section_id,
      learner_id: first.learner_id,
      term1_remarks: pickNonEmpty((r) => r.term1_remarks),
      term2_remarks: pickNonEmpty((r) => r.term2_remarks),
      term3_remarks: pickNonEmpty((r) => r.term3_remarks),
      admitted_to_grade: pickNonEmpty((r) => r.admitted_to_grade),
      eligible_for_grade: pickNonEmpty((r) => r.eligible_for_grade),
      transfer_school: pickNonEmpty((r) => r.transfer_school),
      transfer_date: pickNonEmpty((r) => r.transfer_date),
      manual_attendance: mergedAttendance,
      manual_grades: mergedManualGrades,
      updated_by: first.updated_by,
      updated_at: first.updated_at,
    };
  };

  // Compute attendance sessions grouped by month key
  const sessions = (attendanceRes.data || []) as Array<{
    id: string;
    attendance_date: string;
    students?: Array<{ student_name: string; student_lrn: string; status: string }>;
  }>;

  const variant = detectSF9TemplateVariant(section, schoolYear);
  const isOldShs = variant === "OLD_SHS";

  // Build SF9 report per learner
  const reports: SF9LearnerReport[] = learners.map((learner) => {
    const adviserRecord = resolveAdviserRecordForLearner(learner);
    const isTransferee = learner.enrollment_status === "Transferred In";
    const manualGrades = isTransferee ? adviserRecord?.manual_grades || {} : {};

    const getSubjectTermGrade = (subjectId: string, termNum: 1 | 2 | 3): number | null => {
      const list = gradesLookup.get(`${subjectId}_${termNum}`) || [];
      const row = matchGradeForLearner(list, learner);
      if (!row || row.transmuted_grade <= 0) return null;
      // For transferees, an all-zero ECR row (default 60) means no scores were recorded in that term yet
      if (
        isTransferee &&
        row.transmuted_grade <= 60 &&
        Number(row.ww_total || 0) === 0 &&
        Number(row.pt_total || 0) === 0 &&
        Number(row.qa_score || 0) === 0
      ) {
        return null;
      }
      return Math.round(row.transmuted_grade);
    };

    const resolveTransfereeGrade = (
      rowKey: string,
      termNum: 1 | 2 | 3,
      ecrGrade: number | null
    ): number | null => {
      if (!isTransferee) return ecrGrade;
      const termKey = termNum === 1 ? "t1" : termNum === 2 ? "t2" : "t3";
      const override = manualGrades[rowKey]?.[termKey];
      if (typeof override === "number" && Number.isFinite(override) && override >= 60 && override <= 100) {
        return Math.round(override);
      }
      return ecrGrade;
    };

    const rows: SF9SubjectGradeRow[] = [];

    if (variant === "SSHS_ACADEMIC" || variant === "SSHS_TECHPRO") {
      // Grade 11 SSHS: Combine Effective Communication + Mabisang Komunikasyon into one Core entry (6 units across 3 terms)
      const effComm = sectionSubjects.find((s) =>
        /effcomm|effective communication/i.test(`${s.subject?.subject_code} ${s.subject?.subject_name}`)
      );
      const mabKom = sectionSubjects.find((s) =>
        /mabisangkom|mabisang komunikasyon/i.test(`${s.subject?.subject_code} ${s.subject?.subject_name}`)
      );

      if (effComm || mabKom) {
        const effEcrT: [number | null, number | null, number | null] = [
          effComm ? getSubjectTermGrade(effComm.subject_id, 1) : null,
          effComm ? getSubjectTermGrade(effComm.subject_id, 2) : null,
          effComm ? getSubjectTermGrade(effComm.subject_id, 3) : null,
        ];
        const mabEcrT: [number | null, number | null, number | null] = [
          mabKom ? getSubjectTermGrade(mabKom.subject_id, 1) : null,
          mabKom ? getSubjectTermGrade(mabKom.subject_id, 2) : null,
          mabKom ? getSubjectTermGrade(mabKom.subject_id, 3) : null,
        ];

        const effT: [number | null, number | null, number | null] = [
          effComm ? resolveTransfereeGrade(`sub-${effComm.subject_id}`, 1, effEcrT[0]) : null,
          effComm ? resolveTransfereeGrade(`sub-${effComm.subject_id}`, 2, effEcrT[1]) : null,
          effComm ? resolveTransfereeGrade(`sub-${effComm.subject_id}`, 3, effEcrT[2]) : null,
        ];
        const mabT: [number | null, number | null, number | null] = [
          mabKom ? resolveTransfereeGrade(`sub-${mabKom.subject_id}`, 1, mabEcrT[0]) : null,
          mabKom ? resolveTransfereeGrade(`sub-${mabKom.subject_id}`, 2, mabEcrT[1]) : null,
          mabKom ? resolveTransfereeGrade(`sub-${mabKom.subject_id}`, 3, mabEcrT[2]) : null,
        ];

        const combEcrT = [0, 1, 2].map((i) => {
          const e = effT[i] ?? null;
          const m = mabT[i] ?? null;
          if (e !== null && m !== null) return Math.round((e + m) / 2);
          return e ?? m ?? null;
        });

        const combT: [number | null, number | null, number | null] = [
          resolveTransfereeGrade("sshs-comm-combined", 1, combEcrT[0] ?? null),
          resolveTransfereeGrade("sshs-comm-combined", 2, combEcrT[1] ?? null),
          resolveTransfereeGrade("sshs-comm-combined", 3, combEcrT[2] ?? null),
        ];

        const { finalGrade: finalComb, remarks } = computeSubjectFinalAndRemarks(
          combT[0] ?? null,
          combT[1] ?? null,
          combT[2] ?? null,
          false
        );

        rows.push({
          key: "sshs-comm-combined",
          subjectCode: "EFFCOMM+MABISANGKOM",
          label: "Effective Communication / Mabisang Komunikasyon",
          group: "Core",
          units: 6,
          t1: combT[0],
          t2: combT[1],
          t3: combT[2],
          ecrT1: combEcrT[0] ?? null,
          ecrT2: combEcrT[1] ?? null,
          ecrT3: combEcrT[2] ?? null,
          finalGrade: finalComb,
          remarks,
        });

        if (effComm) {
          rows.push({
            key: `sub-${effComm.subject_id}`,
            subjectId: effComm.subject_id,
            subjectCode: effComm.subject?.subject_code || "EFFCOMM-11",
            label: "Effective Communication",
            group: "Core",
            isSubRow: true,
            units: 0,
            t1: effT[0],
            t2: effT[1],
            t3: effT[2],
            ecrT1: effEcrT[0],
            ecrT2: effEcrT[1],
            ecrT3: effEcrT[2],
            finalGrade: null,
            remarks: "",
          });
        }
        if (mabKom) {
          rows.push({
            key: `sub-${mabKom.subject_id}`,
            subjectId: mabKom.subject_id,
            subjectCode: mabKom.subject?.subject_code || "MABISANGKOM-11",
            label: "Mabisang Komunikasyon",
            group: "Core",
            isSubRow: true,
            units: 0,
            t1: mabT[0],
            t2: mabT[1],
            t3: mabT[2],
            ecrT1: mabEcrT[0],
            ecrT2: mabEcrT[1],
            ecrT3: mabEcrT[2],
            finalGrade: null,
            remarks: "",
          });
        }
      }

      // Remaining Core + Elective subjects
      for (const ss of sectionSubjects) {
        if (ss === effComm || ss === mabKom || !ss.subject) continue;
        const ecrT1 = getSubjectTermGrade(ss.subject_id, 1);
        const ecrT2 = getSubjectTermGrade(ss.subject_id, 2);
        const ecrT3 = getSubjectTermGrade(ss.subject_id, 3);
        const t1 = resolveTransfereeGrade(ss.subject_id, 1, ecrT1);
        const t2 = resolveTransfereeGrade(ss.subject_id, 2, ecrT2);
        const t3 = resolveTransfereeGrade(ss.subject_id, 3, ecrT3);
        const { finalGrade, remarks } = computeSubjectFinalAndRemarks(t1, t2, t3, false);

        const isCore = ss.subject.category === "Core" || ss.curriculum_type === "SSHS Core";
        // Units in SF9 report show full-year units (e.g. 2/term -> 6; 4/term -> 12; elective -> 3 or 3*terms)
        const perTermUnits = Number(ss.units) || (isCore ? 2 : variant === "SSHS_TECHPRO" ? 4 : 3);
        const displayUnits = isCore ? perTermUnits * 3 : variant === "SSHS_TECHPRO" ? perTermUnits * 3 : perTermUnits;

        rows.push({
          key: ss.subject_id,
          subjectId: ss.subject_id,
          subjectCode: ss.subject.subject_code,
          label: ss.subject.subject_name.replace(/\s+11$/, ""),
          group: isCore ? "Core" : "Elective",
          units: displayUnits,
          t1,
          t2,
          t3,
          ecrT1,
          ecrT2,
          ecrT3,
          finalGrade,
          remarks,
        });
      }
    } else {
      // Grades 7-10 MATATAG JHS OR Grade 12 Old SHS (dynamic based on connected subjects!)
      const getJhsSortRank = (code: string, name: string): number => {
        const text = `${code} ${name}`.toLowerCase();
        if (/\bfil|filipino\b/.test(text)) return 1;
        if (/\beng|english\b/.test(text)) return 2;
        if (/\bmath|mathematics\b/.test(text)) return 3;
        if (/\bsci|science\b/.test(text)) return 4;
        if (/\bap\b|araling panlipunan/.test(text)) return 5;
        if (/\besp\b|gmrc|values/.test(text)) return 6;
        if (/\btle\b|\bepp\b|technology and livelihood/.test(text)) return 7;
        if (/\bmapeh\b/.test(text)) return 8;
        if (/music|arts/.test(text)) return 9;
        if (/physical education|\bpe\b|health/.test(text)) return 10;
        return 20;
      };

      const orderedSubjects = isOldShs
        ? sectionSubjects
        : [...sectionSubjects].sort((a, b) => {
            const rankA = getJhsSortRank(a.subject?.subject_code || "", a.subject?.subject_name || "");
            const rankB = getJhsSortRank(b.subject?.subject_code || "", b.subject?.subject_name || "");
            if (rankA !== rankB) return rankA - rankB;
            return (a.subject?.subject_name || "").localeCompare(b.subject?.subject_name || "");
          });

      const isMapehParentSubject = (code: string, name: string) =>
        /\bmapeh\b/i.test(`${code} ${name}`);
      const isMusicAndArtsSubject = (code: string, name: string) =>
        /^ma-\d+/i.test(code.trim()) || /\bmusic\s*(?:and|&)\s*arts\b/i.test(name);
      const isPeAndHealthSubject = (code: string, name: string) =>
        /^peh-\d+/i.test(code.trim()) ||
        /\bphysical education\s*(?:and|&)\s*health\b/i.test(name);

      const mapehSub = !isOldShs
        ? orderedSubjects.find(
            (ss) =>
              ss.subject &&
              isMapehParentSubject(ss.subject.subject_code, ss.subject.subject_name)
          )
        : undefined;
      const maFromSection = !isOldShs
        ? orderedSubjects.find(
            (ss) =>
              ss.subject &&
              isMusicAndArtsSubject(ss.subject.subject_code, ss.subject.subject_name)
          )?.subject
        : undefined;
      const pehFromSection = !isOldShs
        ? orderedSubjects.find(
            (ss) =>
              ss.subject &&
              isPeAndHealthSubject(ss.subject.subject_code, ss.subject.subject_name)
          )?.subject
        : undefined;
      const maFromRecord = !isOldShs
        ? classRecords.find(
            (cr) =>
              cr.subject &&
              isMusicAndArtsSubject(cr.subject.subject_code, cr.subject.subject_name)
          )?.subject
        : undefined;
      const pehFromRecord = !isOldShs
        ? classRecords.find(
            (cr) =>
              cr.subject &&
              isPeAndHealthSubject(cr.subject.subject_code, cr.subject.subject_name)
          )?.subject
        : undefined;
      const jhsCatalogList = (jhsMapehCatalogRes.data || []) as Subject[];
      const maFromCatalog = !isOldShs
        ? jhsCatalogList.find((s) => isMusicAndArtsSubject(s.subject_code, s.subject_name))
        : undefined;
      const pehFromCatalog = !isOldShs
        ? jhsCatalogList.find((s) => isPeAndHealthSubject(s.subject_code, s.subject_name))
        : undefined;

      const maSubject = maFromSection || maFromRecord || (mapehSub ? maFromCatalog : undefined);
      const pehSubject = pehFromSection || pehFromRecord || (mapehSub ? pehFromCatalog : undefined);
      const hasJhsMapehBreakdown = !isOldShs && Boolean(mapehSub || maSubject || pehSubject);
      let mapehBlockEmitted = false;

      const emitJhsMapehBlock = () => {
        if (mapehBlockEmitted) return;
        mapehBlockEmitted = true;

        const mapehKey = mapehSub?.subject_id || "jhs-mapeh-composite";
        const maEcrT1 = maSubject ? getSubjectTermGrade(maSubject.id, 1) : null;
        const maEcrT2 = maSubject ? getSubjectTermGrade(maSubject.id, 2) : null;
        const maEcrT3 = maSubject ? getSubjectTermGrade(maSubject.id, 3) : null;
        const maT1 = maSubject ? resolveTransfereeGrade(maSubject.id, 1, maEcrT1) : null;
        const maT2 = maSubject ? resolveTransfereeGrade(maSubject.id, 2, maEcrT2) : null;
        const maT3 = maSubject ? resolveTransfereeGrade(maSubject.id, 3, maEcrT3) : null;

        const pehEcrT1 = pehSubject ? getSubjectTermGrade(pehSubject.id, 1) : null;
        const pehEcrT2 = pehSubject ? getSubjectTermGrade(pehSubject.id, 2) : null;
        const pehEcrT3 = pehSubject ? getSubjectTermGrade(pehSubject.id, 3) : null;
        const pehT1 = pehSubject ? resolveTransfereeGrade(pehSubject.id, 1, pehEcrT1) : null;
        const pehT2 = pehSubject ? resolveTransfereeGrade(pehSubject.id, 2, pehEcrT2) : null;
        const pehT3 = pehSubject ? resolveTransfereeGrade(pehSubject.id, 3, pehEcrT3) : null;

        const rawMapehEcrT1 = mapehSub ? getSubjectTermGrade(mapehSub.subject_id, 1) : null;
        const rawMapehEcrT2 = mapehSub ? getSubjectTermGrade(mapehSub.subject_id, 2) : null;
        const rawMapehEcrT3 = mapehSub ? getSubjectTermGrade(mapehSub.subject_id, 3) : null;
        const rawMapehT1 = mapehSub ? resolveTransfereeGrade(mapehSub.subject_id, 1, rawMapehEcrT1) : null;
        const rawMapehT2 = mapehSub ? resolveTransfereeGrade(mapehSub.subject_id, 2, rawMapehEcrT2) : null;
        const rawMapehT3 = mapehSub ? resolveTransfereeGrade(mapehSub.subject_id, 3, rawMapehEcrT3) : null;

        const avgPair = (a: number | null, b: number | null, fallback: number | null) => {
          if (a !== null && b !== null) return Math.round((a + b) / 2);
          return fallback;
        };

        const mapehT1 = avgPair(maT1, pehT1, rawMapehT1);
        const mapehT2 = avgPair(maT2, pehT2, rawMapehT2);
        const mapehT3 = avgPair(maT3, pehT3, rawMapehT3);
        const { finalGrade: mapehFinal, remarks: mapehRemarks } = computeSubjectFinalAndRemarks(
          mapehT1,
          mapehT2,
          mapehT3,
          false
        );

        rows.push({
          key: mapehKey,
          subjectId: mapehSub?.subject_id,
          subjectCode: mapehSub?.subject?.subject_code || `MAPEH-${section.grade_level}`,
          label: "MAPEH",
          group: "JHS",
          units: 1,
          t1: mapehT1,
          t2: mapehT2,
          t3: mapehT3,
          ecrT1: rawMapehEcrT1,
          ecrT2: rawMapehEcrT2,
          ecrT3: rawMapehEcrT3,
          finalGrade: mapehFinal,
          remarks: mapehRemarks,
        });

        if (maSubject) {
          const { finalGrade, remarks } = computeSubjectFinalAndRemarks(maT1, maT2, maT3, false);
          rows.push({
            key: maSubject.id,
            subjectId: maSubject.id,
            subjectCode: maSubject.subject_code,
            label: "Music and Arts",
            group: "JHS",
            isSubRow: true,
            parentKey: mapehKey,
            units: 1,
            t1: maT1,
            t2: maT2,
            t3: maT3,
            ecrT1: maEcrT1,
            ecrT2: maEcrT2,
            ecrT3: maEcrT3,
            finalGrade,
            remarks,
          });
        }

        if (pehSubject) {
          const { finalGrade, remarks } = computeSubjectFinalAndRemarks(pehT1, pehT2, pehT3, false);
          rows.push({
            key: pehSubject.id,
            subjectId: pehSubject.id,
            subjectCode: pehSubject.subject_code,
            label: "Physical Education and Health",
            group: "JHS",
            isSubRow: true,
            parentKey: mapehKey,
            units: 1,
            t1: pehT1,
            t2: pehT2,
            t3: pehT3,
            ecrT1: pehEcrT1,
            ecrT2: pehEcrT2,
            ecrT3: pehEcrT3,
            finalGrade,
            remarks,
          });
        }
      };

      for (const ss of orderedSubjects) {
        if (!ss.subject) continue;
        if (
          hasJhsMapehBreakdown &&
          (isMapehParentSubject(ss.subject.subject_code, ss.subject.subject_name) ||
            isMusicAndArtsSubject(ss.subject.subject_code, ss.subject.subject_name) ||
            isPeAndHealthSubject(ss.subject.subject_code, ss.subject.subject_name))
        ) {
          emitJhsMapehBlock();
          continue;
        }
        const ecrT1 = getSubjectTermGrade(ss.subject_id, 1);
        const ecrT2 = getSubjectTermGrade(ss.subject_id, 2);
        const ecrT3 = getSubjectTermGrade(ss.subject_id, 3);
        const t1 = resolveTransfereeGrade(ss.subject_id, 1, ecrT1);
        const t2 = resolveTransfereeGrade(ss.subject_id, 2, ecrT2);
        const t3 = resolveTransfereeGrade(ss.subject_id, 3, ecrT3);
        const { finalGrade, remarks } = computeSubjectFinalAndRemarks(t1, t2, t3, isOldShs);

        let group: SF9SubjectGradeRow["group"] = "JHS";
        if (isOldShs) {
          if (ss.subject.category === "Core") group = "Core";
          else if (ss.subject.category === "Applied") group = "Applied";
          else group = "Specialized";
        }

        const cleanLabel = !isOldShs
          ? ss.subject.subject_name.replace(/\s*\(MATATAG\)\s*/gi, "").trim()
          : ss.subject.subject_name;

        rows.push({
          key: ss.subject_id,
          subjectId: ss.subject_id,
          subjectCode: ss.subject.subject_code,
          label: cleanLabel,
          group,
          units: Number(ss.units) || 1,
          t1,
          t2,
          t3,
          ecrT1,
          ecrT2,
          ecrT3,
          finalGrade,
          remarks,
        });
      }
    }

    // General Average (only when all included subjects have all 3 terms complete)
    const { generalAverage, generalRemarks } = computeGeneralAverageAndRemarks(rows, variant);

    const totalUnits = rows
      .filter((r) => !r.isSubRow)
      .reduce((sum, r) => sum + (r.units || 0), 0);

    // Attendance summary across months (SF2 sessions + optional adviser manual override)
    const manualAtt = adviserRecord?.manual_attendance || {};
    const attendanceByMonth: Record<string, SF9MonthlyAttendanceCell> = {};

    // Count recorded SF2 days per month
    const sf2MonthTotals = new Map<string, { classDays: number; present: number; absent: number }>();
    for (const sess of sessions) {
      const dt = new Date(`${sess.attendance_date.slice(0, 10)}T00:00:00`);
      const mKey = MONTH_INDEX_TO_KEY[dt.getMonth()];
      if (!mKey) continue;
      const bucket = sf2MonthTotals.get(mKey) || { classDays: 0, present: 0, absent: 0 };
      bucket.classDays += 1;
      const stRec = (sess.students || []).find(
        (st) =>
          st.student_lrn === learner.lrn ||
          normalizeText(st.student_name) === normalizeText(learner.full_name)
      );
      if (stRec) {
        if (stRec.status === "Present" || stRec.status === "Tardy") {
          bucket.present += 1;
        } else if (stRec.status === "Absent") {
          bucket.absent += 1;
        }
      }
      sf2MonthTotals.set(mKey, bucket);
    }

    let totalClassDays = 0;
    let totalPresentSum = 0;
    let totalAbsentSum = 0;
    let hasAnyPresent = false;
    let hasAnyAbsent = false;

    for (const mKey of SF9_MONTH_KEYS) {
      const override = manualAtt[mKey];
      const sf2 = sf2MonthTotals.get(mKey);
      const classDays = override?.classDays ?? (sf2 ? sf2.classDays : DEFAULT_SF9_CLASS_DAYS[mKey] ?? 0);
      const present: number | null =
        override?.present !== undefined && override?.present !== null
          ? override.present
          : sf2
            ? sf2.present
            : null;
      const absent: number | null =
        override?.absent !== undefined && override?.absent !== null
          ? override.absent
          : sf2 && present !== null
            ? Math.max(0, classDays - present)
            : null;
      attendanceByMonth[mKey] = { classDays, present, absent };
      totalClassDays += classDays;
      if (present !== null) {
        totalPresentSum += present;
        hasAnyPresent = true;
      }
      if (absent !== null) {
        totalAbsentSum += absent;
        hasAnyAbsent = true;
      }
    }

    const totalPresent = hasAnyPresent ? totalPresentSum : null;
    const totalAbsent = hasAnyAbsent ? totalAbsentSum : null;

    return {
      learner,
      age: computeAge(learner.birthdate),
      rows,
      generalAverage,
      generalRemarks,
      totalUnits,
      adviserRecord,
      attendanceByMonth,
      totalClassDays,
      totalPresent,
      totalAbsent,
    };
  });

  return {
    section,
    schoolYear,
    variant,
    learners,
    sectionSubjects,
    reports,
  };
}

/**
 * Filters a learner's SF9 report to only the selected subject row keys
 * and recalculates General Average, Total Units, and General Remarks accordingly.
 */
export function filterSF9ReportByIncludedKeys(
  report: SF9LearnerReport,
  variant: SF9TemplateVariant,
  includedRowKeys: Set<string>
): SF9LearnerReport {
  const filteredRows = report.rows.filter((r) =>
    r.isSubRow
      ? includedRowKeys.has(r.parentKey || "sshs-comm-combined") || includedRowKeys.has(r.key)
      : includedRowKeys.has(r.key)
  );

  const { generalAverage, generalRemarks } = computeGeneralAverageAndRemarks(
    filteredRows,
    variant
  );

  const totalUnits = filteredRows
    .filter((r) => !r.isSubRow)
    .reduce((sum, r) => sum + (r.units || 0), 0);

  return {
    ...report,
    rows: filteredRows,
    generalAverage,
    generalRemarks,
    totalUnits,
  };
}

export async function saveSF9AdviserRecord(payload: {
  sectionId: string;
  learnerId: string;
  term1_remarks?: string | null;
  term2_remarks?: string | null;
  term3_remarks?: string | null;
  admitted_to_grade?: string | null;
  eligible_for_grade?: string | null;
  transfer_school?: string | null;
  transfer_date?: string | null;
  manual_attendance?: Record<string, SF9MonthlyAttendanceCell>;
  manual_grades?: Record<string, SF9TransfereeSubjectGrades>;
  updated_by: string;
}): Promise<SF9AdviserRecord> {
  const upsertRow: Record<string, unknown> = {
    section_id: payload.sectionId,
    learner_id: payload.learnerId,
    term1_remarks: payload.term1_remarks ?? null,
    term2_remarks: payload.term2_remarks ?? null,
    term3_remarks: payload.term3_remarks ?? null,
    admitted_to_grade: payload.admitted_to_grade ?? null,
    eligible_for_grade: payload.eligible_for_grade ?? null,
    transfer_school: payload.transfer_school ?? null,
    transfer_date: payload.transfer_date || null,
    updated_by: payload.updated_by,
    updated_at: new Date().toISOString(),
  };

  if (payload.manual_attendance !== undefined) {
    upsertRow.manual_attendance = payload.manual_attendance;
  }
  if (payload.manual_grades !== undefined) {
    upsertRow.manual_grades = payload.manual_grades;
  }

  const { data, error } = await supabase
    .from("sf9_adviser_records")
    .upsert(upsertRow, { onConflict: "section_id,learner_id" })
    .select()
    .single();

  if (error) throw error;
  return data as SF9AdviserRecord;
}

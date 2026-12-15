/**
 * classRecordService.ts
 * Supabase Data Layer for Automated Three-Term E-Class Record
 * School: Fermin Tayabas National High School (School ID: 302851)
 */

import { supabase } from "../lib/supabase";
import type {
  ClassRecord,
  StudentGrade,
  CurriculumType,
} from "../types";
import {
  computeStudentRowGrades,
  getCurriculumAssessmentWeights,
} from "./transmutationEngine";
import { scorePersonNameMatch } from "./sf1ParserService";

export interface CreateClassRecordPayload {
  term_id: string;
  teacher_id: string;
  subject_id: string;
  section_id: string;
  curriculum_type: CurriculumType;
  subject_category?: string;
  term_number: 1 | 2 | 3;
  ww_max_scores?: number[];
  pt_max_scores?: number[];
  ex_max_scores?: number[];
  qa_max_score?: number;
  autoSyncLearners?: boolean;
}

interface LocalExamFallbackState {
  exMaxScores?: number[];
  gradesByKey?: Record<string, number[]>;
}

const LOCAL_EX_STORAGE_PREFIX = "eftnhs_ecr_ex_v1_";
let examBreakdownSchemaSupported: boolean | null = null;

export async function supportsExamBreakdownSchema(): Promise<boolean> {
  if (examBreakdownSchemaSupported !== null) return examBreakdownSchemaSupported;
  try {
    const [r1, r2] = await Promise.all([
      supabase.from("class_records").select("ex_max_scores").limit(1),
      supabase.from("student_grades").select("ex_scores").limit(1),
    ]);
    examBreakdownSchemaSupported = !r1.error && !r2.error;
  } catch {
    examBreakdownSchemaSupported = false;
  }
  return examBreakdownSchemaSupported;
}

export function readLocalExamFallback(recordId: string): LocalExamFallbackState {
  try {
    if (typeof window === "undefined" || !window.localStorage) return {};
    const raw = window.localStorage.getItem(`${LOCAL_EX_STORAGE_PREFIX}${recordId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LocalExamFallbackState;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeLocalExamFallback(
  recordId: string,
  updater: (prev: LocalExamFallbackState) => LocalExamFallbackState
): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const prev = readLocalExamFallback(recordId);
    const next = updater(prev);
    window.localStorage.setItem(`${LOCAL_EX_STORAGE_PREFIX}${recordId}`, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeTriple(arr: number[] | undefined | null): [number, number, number] {
  return [Number(arr?.[0]) || 0, Number(arr?.[1]) || 0, Number(arr?.[2]) || 0];
}

export function hydrateGradesWithExamState(
  recordId: string,
  grades: StudentGrade[]
): StudentGrade[] {
  const local = readLocalExamFallback(recordId);
  const byKey = local.gradesByKey || {};
  return grades
    .map((g) => {
      if (Array.isArray(g.ex_scores) && g.ex_scores.length >= 3) {
        return { ...g, ex_scores: normalizeTriple(g.ex_scores) };
      }
      const localMatch =
        byKey[g.id] ||
        (g.learner_id ? byKey[`learner:${g.learner_id}`] : undefined) ||
        byKey[`name:${g.student_name.trim().toLowerCase()}`];
      return {
        ...g,
        ex_scores: normalizeTriple(localMatch),
      };
    })
    .sort((a, b) =>
      (a.student_name || "")
        .trim()
        .localeCompare((b.student_name || "").trim(), undefined, {
          sensitivity: "base",
        })
    );
}

export function hydrateRecordWithExamState(record: ClassRecord): ClassRecord {
  const local = readLocalExamFallback(record.id);
  const exMax =
    Array.isArray(record.ex_max_scores) && record.ex_max_scores.length >= 3
      ? normalizeTriple(record.ex_max_scores)
      : normalizeTriple(local.exMaxScores);
  return {
    ...record,
    ex_max_scores: exMax,
    grades: record.grades ? hydrateGradesWithExamState(record.id, record.grades) : record.grades,
  };
}

export async function fetchClassRecords(
  termId?: string | string[],
  teacherId?: string
): Promise<ClassRecord[]> {
  try {
    let query = supabase
      .from("class_records")
      .select(`
        *,
        teacher:profiles!class_records_teacher_id_fkey(id, full_name, email, department),
        subject:subjects_catalog!class_records_subject_id_fkey(id, subject_name, subject_code),
        section:sections!class_records_section_id_fkey(id, section_name, grade_level)
      `)
      .order("created_at", { ascending: false });

    if (Array.isArray(termId)) {
      if (termId.length > 0) query = query.in("term_id", termId);
    } else if (termId) {
      query = query.eq("term_id", termId);
    }
    if (teacherId) query = query.eq("teacher_id", teacherId);

    const { data, error } = await query;
    if (error) {
      console.error("fetchClassRecords error:", error);
      return [];
    }

    return (data || []) as ClassRecord[];
  } catch (err) {
    console.error("fetchClassRecords exception:", err);
    return [];
  }
}

export async function fetchClassRecordDetails(recordId: string): Promise<ClassRecord | null> {
  try {
    const { data: record, error: rError } = await supabase
      .from("class_records")
      .select(`
        *,
        teacher:profiles!class_records_teacher_id_fkey(id, full_name, email, department),
        subject:subjects_catalog!class_records_subject_id_fkey(id, subject_name, subject_code),
        section:sections!class_records_section_id_fkey(id, section_name, grade_level)
      `)
      .eq("id", recordId)
      .single();

    if (rError || !record) {
      console.error("fetchClassRecordDetails error:", rError);
      return null;
    }

    const { data: grades, error: gError } = await supabase
      .from("student_grades")
      .select("*")
      .eq("class_record_id", recordId)
      .order("student_name", { ascending: true });

    if (gError) {
      console.error("fetchStudentGrades error:", gError);
    }

    return hydrateRecordWithExamState({
      ...(record as ClassRecord),
      grades: (grades || []) as StudentGrade[],
    });
  } catch (err) {
    console.error("fetchClassRecordDetails exception:", err);
    return null;
  }
}

export async function createClassRecord(
  payload: CreateClassRecordPayload
): Promise<{ success: boolean; data?: ClassRecord; error?: string }> {
  try {
    const {
      term_id,
      teacher_id,
      subject_id,
      section_id,
      curriculum_type,
      subject_category = "Core Academic",
      term_number,
      ww_max_scores = [0, 0, 0, 0, 0],
      pt_max_scores = [0, 0, 0],
      ex_max_scores = [0, 0, 0],
      qa_max_score,
    } = payload;

    const weights = getCurriculumAssessmentWeights(curriculum_type, subject_category);
    const effectiveQaMaxScore =
      qa_max_score !== undefined ? qa_max_score : weights.qaWeight > 0 ? 100 : 0;
    const hasExSchema = await supportsExamBreakdownSchema();

    const insertPayload: Record<string, unknown> = {
      term_id,
      teacher_id,
      subject_id,
      section_id,
      curriculum_type,
      subject_category,
      term_number,
      ww_weight: weights.wwWeight,
      pt_weight: weights.ptWeight,
      qa_weight: weights.qaWeight,
      ww_max_scores,
      pt_max_scores,
      qa_max_score: effectiveQaMaxScore,
      status: "Active",
    };
    if (hasExSchema) {
      insertPayload.ex_max_scores = normalizeTriple(ex_max_scores);
    }

    const { data, error } = await supabase
      .from("class_records")
      .insert(insertPayload)
      .select(`
        *,
        teacher:profiles!class_records_teacher_id_fkey(id, full_name, email),
        subject:subjects_catalog!class_records_subject_id_fkey(id, subject_name, subject_code),
        section:sections!class_records_section_id_fkey(id, section_name, grade_level)
      `)
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || "Failed to create class record." };
    }

    const createdRecord = data as ClassRecord;
    if (!hasExSchema) {
      writeLocalExamFallback(createdRecord.id, (prev) => ({
        ...prev,
        exMaxScores: normalizeTriple(ex_max_scores),
      }));
    }
    if (payload.autoSyncLearners !== false) {
      await syncEnrolledLearnersToClassRecord(hydrateRecordWithExamState(createdRecord));
    }

    const detailed = await fetchClassRecordDetails(createdRecord.id);
    return { success: true, data: detailed || hydrateRecordWithExamState(createdRecord) };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error creating class record.";
    return { success: false, error: msg };
  }
}

export async function updateStudentGradeRecord(
  gradeId: string,
  record: ClassRecord,
  wwScores: number[],
  ptScores: number[],
  qaScore: number,
  exScores?: number[],
  learnerKeyInfo?: { learnerId?: string | null; studentName?: string }
): Promise<boolean> {
  try {
    const normalizedExScores = normalizeTriple(exScores);
    const normalizedExMax = normalizeTriple(record.ex_max_scores);
    const effectiveQaMax = record.qa_weight > 0 ? record.qa_max_score || 100 : 0;

    const calc = computeStudentRowGrades(
      wwScores,
      ptScores,
      qaScore,
      record.ww_max_scores,
      record.pt_max_scores,
      effectiveQaMax,
      record.ww_weight,
      record.pt_weight,
      record.qa_weight,
      exScores ? normalizedExScores : undefined,
      exScores || normalizedExMax.some((m) => m > 0) ? normalizedExMax : undefined
    );

    const hasExSchema = await supportsExamBreakdownSchema();
    const effectiveQaScore =
      calc.examBreakdown && (normalizedExMax.some((m) => m > 0) || normalizedExScores.some((s) => s > 0))
        ? calc.examBreakdown.exPS
        : qaScore;

    const updatePayload: Record<string, unknown> = {
      ww_scores: wwScores,
      pt_scores: ptScores,
      qa_score: effectiveQaScore,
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
      updated_at: new Date().toISOString(),
    };
    if (hasExSchema && exScores) {
      updatePayload.ex_scores = normalizedExScores;
    }

    const { error } = await supabase
      .from("student_grades")
      .update(updatePayload)
      .eq("id", gradeId);

    if (error) {
      console.error("updateStudentGradeRecord error:", error);
      return false;
    }

    if (!hasExSchema && exScores) {
      writeLocalExamFallback(record.id, (prev) => {
        const nextMap = { ...(prev.gradesByKey || {}), [gradeId]: normalizedExScores };
        if (learnerKeyInfo?.learnerId) {
          nextMap[`learner:${learnerKeyInfo.learnerId}`] = normalizedExScores;
        }
        if (learnerKeyInfo?.studentName) {
          nextMap[`name:${learnerKeyInfo.studentName.trim().toLowerCase()}`] = normalizedExScores;
        }
        return { ...prev, gradesByKey: nextMap };
      });
    }
    return true;
  } catch (err) {
    console.error("updateStudentGradeRecord exception:", err);
    return false;
  }
}

export async function updateClassRecordHpsAndRecalculate(
  record: ClassRecord,
  nextWwMaxScores: number[],
  nextPtMaxScores: number[],
  nextExMaxScores: number[],
  currentGrades: StudentGrade[]
): Promise<{ success: boolean; record: ClassRecord; grades: StudentGrade[]; error?: string }> {
  const sanitizedWwMax = nextWwMaxScores.map((n) => Math.max(0, Math.round(Number(n) || 0)));
  const sanitizedPtMax = nextPtMaxScores.map((n) => Math.max(0, Math.round(Number(n) || 0)));
  const sanitizedExMax = normalizeTriple(nextExMaxScores).map((n) => Math.max(0, Math.round(n)));
  const effectiveQaMax = record.qa_weight > 0 ? 100 : 0;

  try {
    const hasExSchema = await supportsExamBreakdownSchema();
    const now = new Date().toISOString();

    const recordUpdatePayload: Record<string, unknown> = {
      ww_max_scores: sanitizedWwMax,
      pt_max_scores: sanitizedPtMax,
      qa_max_score: effectiveQaMax,
      updated_at: now,
    };
    if (hasExSchema) {
      recordUpdatePayload.ex_max_scores = sanitizedExMax;
    }

    const { error: recErr } = await supabase
      .from("class_records")
      .update(recordUpdatePayload)
      .eq("id", record.id);

    if (recErr) {
      return {
        success: false,
        record,
        grades: currentGrades,
        error: recErr.message,
      };
    }

    if (!hasExSchema) {
      writeLocalExamFallback(record.id, (prev) => ({
        ...prev,
        exMaxScores: sanitizedExMax,
      }));
    }

    const nextGrades: StudentGrade[] = [];
    const gradeUpdates: Array<PromiseLike<unknown>> = [];

    for (const g of currentGrades) {
      const paddedWW = sanitizedWwMax.map((_, idx) => Number(g.ww_scores[idx]) || 0);
      const paddedPT = sanitizedPtMax.map((_, idx) => Number(g.pt_scores[idx]) || 0);
      const stExScores = normalizeTriple(g.ex_scores);

      const calc = computeStudentRowGrades(
        paddedWW,
        paddedPT,
        g.qa_score,
        sanitizedWwMax,
        sanitizedPtMax,
        effectiveQaMax,
        record.ww_weight,
        record.pt_weight,
        record.qa_weight,
        stExScores,
        sanitizedExMax
      );

      const effectiveQaScore =
        calc.examBreakdown && (sanitizedExMax.some((m) => m > 0) || stExScores.some((s) => s > 0))
          ? calc.examBreakdown.exPS
          : g.qa_score;

      const updatedGrade: StudentGrade = {
        ...g,
        ww_scores: paddedWW,
        pt_scores: paddedPT,
        ex_scores: stExScores,
        qa_score: effectiveQaScore,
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
        updated_at: now,
      };
      nextGrades.push(updatedGrade);

      const gPayload: Record<string, unknown> = {
        ww_scores: paddedWW,
        pt_scores: paddedPT,
        qa_score: effectiveQaScore,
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
        updated_at: now,
      };
      if (hasExSchema) {
        gPayload.ex_scores = stExScores;
      }

      gradeUpdates.push(supabase.from("student_grades").update(gPayload).eq("id", g.id));
    }

    if (gradeUpdates.length > 0) {
      await Promise.all(gradeUpdates);
    }

    const updatedRecord: ClassRecord = {
      ...record,
      ww_max_scores: sanitizedWwMax,
      pt_max_scores: sanitizedPtMax,
      ex_max_scores: sanitizedExMax,
      qa_max_score: effectiveQaMax,
      updated_at: now,
    };

    return { success: true, record: updatedRecord, grades: nextGrades };
  } catch (err) {
    return {
      success: false,
      record,
      grades: currentGrades,
      error: err instanceof Error ? err.message : "Failed to update Highest Possible Score.",
    };
  }
}

/**
 * Updates a Class Record's lock/submission status ('Active' | 'Locked' | 'Submitted')
 * so announced or SF9-released grades cannot be accidentally edited.
 */
export async function updateClassRecordStatus(
  recordId: string,
  status: "Active" | "Locked" | "Submitted"
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from("class_records")
      .update({
        status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", recordId);

    if (error) {
      console.error("Failed to update class record status:", error);
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err) {
    console.error("updateClassRecordStatus error:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update E-Class Record lock status.",
    };
  }
}

/**
 * Resets an existing Class Record to blank/0 Highest Possible Scores (5 WWs, 3 PTs, ST1/ST2/TE)
 * and deletes/clears all entered learner scores while keeping the canonical enrolled class roster.
 */
export async function initializeClassRecordData(
  record: ClassRecord
): Promise<{ success: boolean; record: ClassRecord; grades: StudentGrade[]; error?: string }> {
  const defaultWwMax = [0, 0, 0, 0, 0];
  const defaultPtMax = [0, 0, 0];
  const defaultExMax: [number, number, number] = [0, 0, 0];
  const effectiveQaMax = record.qa_weight > 0 ? 100 : 0;
  const now = new Date().toISOString();

  try {
    const hasExSchema = await supportsExamBreakdownSchema();
    const recordUpdatePayload: Record<string, unknown> = {
      ww_max_scores: defaultWwMax,
      pt_max_scores: defaultPtMax,
      qa_max_score: effectiveQaMax,
      updated_at: now,
    };
    if (hasExSchema) {
      recordUpdatePayload.ex_max_scores = defaultExMax;
    }

    const { error: recErr } = await supabase
      .from("class_records")
      .update(recordUpdatePayload)
      .eq("id", record.id);

    if (recErr) {
      return {
        success: false,
        record,
        grades: record.grades || [],
        error: recErr.message,
      };
    }

    writeLocalExamFallback(record.id, () => ({
      exMaxScores: defaultExMax,
      gradesByKey: {},
    }));

    const gradeResetPayload: Record<string, unknown> = {
      ww_scores: [0, 0, 0, 0, 0],
      pt_scores: [0, 0, 0],
      qa_score: 0,
      ww_total: 0,
      ww_percentage_score: 0,
      ww_weighted_score: 0,
      pt_total: 0,
      pt_percentage_score: 0,
      pt_weighted_score: 0,
      qa_percentage_score: 0,
      qa_weighted_score: 0,
      initial_grade: 0,
      transmuted_grade: 60,
      remarks: "Did Not Meet Expectations",
      updated_at: now,
    };
    if (hasExSchema) {
      gradeResetPayload.ex_scores = [0, 0, 0];
    }

    const { error: gradeErr } = await supabase
      .from("student_grades")
      .update(gradeResetPayload)
      .eq("class_record_id", record.id);

    if (gradeErr) {
      return {
        success: false,
        record,
        grades: record.grades || [],
        error: gradeErr.message,
      };
    }

    const updatedRecord: ClassRecord = {
      ...record,
      ww_max_scores: defaultWwMax,
      pt_max_scores: defaultPtMax,
      ex_max_scores: defaultExMax,
      qa_max_score: effectiveQaMax,
      updated_at: now,
    };

    const syncRes = await syncEnrolledLearnersToClassRecord(updatedRecord);
    return {
      success: true,
      record: { ...updatedRecord, grades: syncRes.grades },
      grades: syncRes.grades,
    };
  } catch (err) {
    return {
      success: false,
      record,
      grades: record.grades || [],
      error: err instanceof Error ? err.message : "Failed to initialize E-Class Record data.",
    };
  }
}

export async function addStudentToClassRecord(
  classRecordId: string,
  record: ClassRecord,
  studentName: string,
  studentLrn: string,
  gender: "Male" | "Female"
): Promise<{ success: boolean; data?: StudentGrade; error?: string }> {
  try {
    const defaultWW = new Array(record.ww_max_scores.length).fill(0);
    const defaultPT = new Array(record.pt_max_scores.length).fill(0);
    const defaultQA = 0;

    const calc = computeStudentRowGrades(
      defaultWW,
      defaultPT,
      defaultQA,
      record.ww_max_scores,
      record.pt_max_scores,
      record.qa_max_score,
      record.ww_weight,
      record.pt_weight,
      record.qa_weight
    );

    const { data, error } = await supabase
      .from("student_grades")
      .insert({
        class_record_id: classRecordId,
        student_name: studentName.trim(),
        student_lrn: studentLrn.trim() || null,
        gender,
        ww_scores: defaultWW,
        pt_scores: defaultPT,
        qa_score: defaultQA,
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
      })
      .select()
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || "Failed to add student." };
    }

    return { success: true, data: data as StudentGrade };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Error adding student.";
    return { success: false, error: msg };
  }
}

export async function deleteStudentFromClassRecord(gradeId: string): Promise<boolean> {
  try {
    const { error } = await supabase.from("student_grades").delete().eq("id", gradeId);
    if (error) {
      console.error("deleteStudentFromClassRecord error:", error);
      return false;
    }
    return true;
  } catch (err) {
    console.error("deleteStudentFromClassRecord exception:", err);
    return false;
  }
}

/**
 * Syncs all enrolled learners from `public.learners` for the record's section
 * into `student_grades` without overwriting existing student scores.
 */
export async function syncEnrolledLearnersToClassRecord(
  record: ClassRecord
): Promise<{ addedCount: number; grades: StudentGrade[] }> {
  try {
    const [{ data: enrolled }, { data: existingGrades }] = await Promise.all([
      supabase
        .from("learners")
        .select("*")
        .eq("section_id", record.section_id)
        .in("enrollment_status", ["Enrolled", "Transferred In"])
        .order("gender", { ascending: false })
        .order("full_name", { ascending: true }),
      supabase
        .from("student_grades")
        .select("*")
        .eq("class_record_id", record.id)
        .order("student_name", { ascending: true }),
    ]);

    const existingList = (existingGrades || []) as StudentGrade[];
    const enrolledList = (enrolled || []) as Array<{
      id: string;
      lrn: string;
      full_name: string;
      gender: "Male" | "Female";
    }>;

    if (enrolledList.length === 0) {
      return { addedCount: 0, grades: hydrateGradesWithExamState(record.id, existingList) };
    }

    const scoreMagnitude = (g: StudentGrade) =>
      Number(g.ww_total || 0) + Number(g.pt_total || 0) + Number(g.qa_score || 0);

    // Group existing rows by their canonical enrolled learner (reconciling unlinked fuzzy duplicates)
    const groupedByLearnerId = new Map<string, StudentGrade[]>();
    for (const g of existingList) {
      let matched = g.learner_id
        ? enrolledList.find((l) => l.id === g.learner_id)
        : undefined;
      if (!matched) {
        const cleanLrn = (g.student_lrn || "").trim();
        if (cleanLrn) {
          matched = enrolledList.find((l) => l.lrn.trim() === cleanLrn);
        }
      }
      if (!matched) {
        let bestScore = 0;
        for (const l of enrolledList) {
          const score = scorePersonNameMatch(l.full_name, g.student_name);
          if (score > bestScore) {
            bestScore = score;
            matched = l;
          }
        }
        if (bestScore < 0.78) matched = undefined;
      }

      if (matched) {
        const list = groupedByLearnerId.get(matched.id) || [];
        list.push(g);
        groupedByLearnerId.set(matched.id, list);
      }
    }

    const updates: Array<{ id: string; payload: Record<string, unknown> }> = [];
    const duplicateIdsToDelete: string[] = [];
    const now = new Date().toISOString();

    for (const l of enrolledList) {
      const rows = groupedByLearnerId.get(l.id);
      if (!rows || rows.length === 0) continue;

      const sortedByCanonical = [...rows].sort((a, b) => {
        const linkedDiff =
          (b.learner_id === l.id ? 1 : 0) - (a.learner_id === l.id ? 1 : 0);
        if (linkedDiff !== 0) return linkedDiff;
        return scoreMagnitude(b) - scoreMagnitude(a);
      });
      const keep = sortedByCanonical[0];
      const bestScored = [...rows].sort((a, b) => scoreMagnitude(b) - scoreMagnitude(a))[0];
      if (!keep || !bestScored) continue;

      for (let idx = 1; idx < sortedByCanonical.length; idx++) {
        const dupRow = sortedByCanonical[idx];
        if (dupRow) duplicateIdsToDelete.push(dupRow.id);
      }

      const needsScoreCopy =
        bestScored.id !== keep.id && scoreMagnitude(bestScored) > scoreMagnitude(keep);
      const needsIdentityFix =
        keep.learner_id !== l.id ||
        keep.student_name.trim() !== l.full_name.trim() ||
        (keep.student_lrn || "").trim() !== l.lrn.trim() ||
        keep.gender !== l.gender;

      const hasExSchema = await supportsExamBreakdownSchema();
      if (needsScoreCopy || needsIdentityFix) {
        const scoreSource = needsScoreCopy ? bestScored : keep;
        const payloadObj: Record<string, unknown> = {
          learner_id: l.id,
          student_name: l.full_name.trim(),
          student_lrn: l.lrn.trim(),
          gender: l.gender,
          ww_scores: scoreSource.ww_scores,
          pt_scores: scoreSource.pt_scores,
          qa_score: scoreSource.qa_score,
          ww_total: scoreSource.ww_total,
          ww_percentage_score: scoreSource.ww_percentage_score,
          ww_weighted_score: scoreSource.ww_weighted_score,
          pt_total: scoreSource.pt_total,
          pt_percentage_score: scoreSource.pt_percentage_score,
          pt_weighted_score: scoreSource.pt_weighted_score,
          qa_percentage_score: scoreSource.qa_percentage_score,
          qa_weighted_score: scoreSource.qa_weighted_score,
          initial_grade: scoreSource.initial_grade,
          transmuted_grade: scoreSource.transmuted_grade,
          remarks: scoreSource.remarks,
          updated_at: now,
        };
        if (hasExSchema && Array.isArray(scoreSource.ex_scores)) {
          payloadObj.ex_scores = normalizeTriple(scoreSource.ex_scores);
        }
        updates.push({
          id: keep.id,
          payload: payloadObj,
        });
      }
    }

    const missing = enrolledList.filter((l) => !groupedByLearnerId.has(l.id));

    if (duplicateIdsToDelete.length > 0) {
      await supabase.from("student_grades").delete().in("id", duplicateIdsToDelete);
    }

    if (updates.length > 0) {
      await Promise.all(
        updates.map((u) =>
          supabase.from("student_grades").update(u.payload).eq("id", u.id)
        )
      );
    }

    if (missing.length === 0 && updates.length === 0 && duplicateIdsToDelete.length === 0) {
      return { addedCount: 0, grades: hydrateGradesWithExamState(record.id, existingList) };
    }

    let insertedCount = 0;
    if (missing.length > 0) {
      const defaultWW = new Array(record.ww_max_scores.length).fill(0);
      const defaultPT = new Array(record.pt_max_scores.length).fill(0);
      const defaultEX = [0, 0, 0];
      const defaultQA = 0;

      const calc = computeStudentRowGrades(
        defaultWW,
        defaultPT,
        defaultQA,
        record.ww_max_scores,
        record.pt_max_scores,
        record.qa_max_score,
        record.ww_weight,
        record.pt_weight,
        record.qa_weight,
        defaultEX,
        normalizeTriple(record.ex_max_scores)
      );

      const hasExCols = await supportsExamBreakdownSchema();
      const insertRows = missing.map((l) => ({
        class_record_id: record.id,
        learner_id: l.id,
        student_name: l.full_name.trim(),
        student_lrn: l.lrn.trim(),
        gender: l.gender,
        ww_scores: defaultWW,
        pt_scores: defaultPT,
        ...(hasExCols ? { ex_scores: defaultEX } : {}),
        qa_score: defaultQA,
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
      }));

      const { error } = await supabase.from("student_grades").insert(insertRows);
      if (error) {
        console.error("syncEnrolledLearnersToClassRecord insert error:", error);
      } else {
        insertedCount = insertRows.length;
      }
    }

    const { data: refreshed } = await supabase
      .from("student_grades")
      .select("*")
      .eq("class_record_id", record.id)
      .order("student_name", { ascending: true });

    return {
      addedCount: insertedCount,
      grades: hydrateGradesWithExamState(record.id, (refreshed || existingList) as StudentGrade[]),
    };
  } catch (err) {
    console.error("syncEnrolledLearnersToClassRecord exception:", err);
    return { addedCount: 0, grades: [] };
  }
}

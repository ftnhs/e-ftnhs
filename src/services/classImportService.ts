/**
 * classImportService.ts
 * Matches uploaded E-Class Records (ECR) and DepEd School Form 1 (SF1) files
 * against live database sections, subjects, faculty, and learners, and
 * auto-fills Class Management, Subject E-Class Records (Terms 1-3), and SF9.
 */

import { supabase } from "../lib/supabase";
import {
  bulkImportLearnersToSection,
  updateSectionAdviserAndTrack,
  upsertSectionSubject,
} from "./classManagementService";
import {
  hydrateRecordWithExamState,
  supportsExamBreakdownSchema,
  syncEnrolledLearnersToClassRecord,
  writeLocalExamFallback,
} from "./classRecordService";
import type { ECRParseResult, ParsedECRTermSheet } from "./ecrParserService";
import { sanitizeSpreadsheetValue } from "./fileSanitizer";
import {
  scorePersonNameMatch,
  type SF1ParseResult,
} from "./sf1ParserService";
import {
  computeStudentRowGrades,
  getCurriculumAssessmentWeights,
  inferCurriculumAndUnits,
} from "./transmutationEngine";
import type {
  AcademicTerm,
  ClassRecord,
  CurriculumType,
  Learner,
  Profile,
  Section,
  StudentGrade,
  Subject,
} from "../types";
import { isSshsGrade } from "../utils/shsCurriculum";

function normalizeAlphaNum(raw?: string | null): string {
  return (raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractGradeNumber(raw?: string | number | null): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (!raw) return null;
  const m = String(raw).match(/\b(7|8|9|10|11|12)\b/);
  return m?.[1] ? Number(m[1]) : null;
}

export function matchSectionFromMetadata(
  sections: Section[],
  gradeLevel?: string | number | null,
  sectionName?: string | null
): Section | null {
  if (sections.length === 0) return null;
  const targetGrade = extractGradeNumber(gradeLevel);
  const pool = targetGrade ? sections.filter((s) => s.grade_level === targetGrade) : sections;
  const candidates = pool.length > 0 ? pool : sections;

  const targetSec = normalizeAlphaNum(sectionName);
  const targetCompact = targetSec.replace(/\s+/g, "");
  if (!targetSec) return candidates[0] || null;

  let best: Section | null = null;
  let bestScore = 0;

  for (const sec of candidates) {
    const secNorm = normalizeAlphaNum(sec.section_name);
    const secCompact = secNorm.replace(/\s+/g, "");
    const trackNorm = normalizeAlphaNum(sec.track_strand);
    const trackCompact = trackNorm.replace(/\s+/g, "");
    let score = 0;

    if (secNorm === targetSec) {
      score = 1.0;
    } else if (secCompact && secCompact === targetCompact) {
      score = 0.98;
    } else if (secNorm.includes(targetSec) || targetSec.includes(secNorm)) {
      score = 0.9;
    } else if (
      secCompact.length >= 3 &&
      targetCompact.length >= 3 &&
      (secCompact.includes(targetCompact) || targetCompact.includes(secCompact))
    ) {
      score = 0.86;
    } else if (trackNorm && (trackNorm.includes(targetSec) || targetSec.includes(trackNorm))) {
      score = 0.78;
    } else if (
      trackCompact.length >= 3 &&
      targetCompact.length >= 3 &&
      (trackCompact.includes(targetCompact) || targetCompact.includes(trackCompact))
    ) {
      score = 0.75;
    } else {
      const targetTokens = new Set(targetSec.split(" ").filter(Boolean));
      const secTokens = Array.from(
        new Set([...secNorm.split(" "), ...trackNorm.split(" ")].filter(Boolean))
      );
      const overlap = secTokens.filter((t) => targetTokens.has(t)).length;
      if (overlap > 0) {
        score = overlap / Math.max(targetTokens.size, secTokens.length);
      }
    }

    if (targetGrade && sec.grade_level === targetGrade) {
      score += 0.1;
    }

    if (score > bestScore) {
      bestScore = score;
      best = sec;
    }
  }

  return bestScore >= 0.45 ? best : candidates[0] || null;
}

/**
 * AI-assisted section resolver for ECR uploads: combines metadata matching
 * (compact/space-insensitive section & track matching) with live learner roster
 * verification (LRNs + optimal name matching) across candidate sections.
 */
export async function resolveBestSectionForECR(
  sections: Section[],
  ecr: ECRParseResult,
  fallbackSectionId?: string
): Promise<{
  section: Section | null;
  matchedCount: number;
  totalSource: number;
  switchedByRoster: boolean;
}> {
  if (sections.length === 0) {
    return { section: null, matchedCount: 0, totalSource: 0, switchedByRoster: false };
  }

  const metaMatch =
    matchSectionFromMetadata(
      sections,
      ecr.metadata.gradeLevel,
      ecr.metadata.sectionName
    ) ||
    sections.find((s) => s.id === fallbackSectionId) ||
    sections[0] ||
    null;

  const primarySheet =
    ecr.terms.find((t) => t.hasScores && t.students.length > 0) ||
    ecr.terms.find((t) => t.students.length > 0);
  const sourceStudents: Array<{
    fullName: string;
    gender: "Male" | "Female";
    lrn?: string | null;
    isValidOfficialLrn?: boolean;
  }> = primarySheet
    ? primarySheet.students
    : ecr.roster.map((r) => ({
        fullName: r.fullName,
        gender: r.gender,
        lrn: r.lrn,
        isValidOfficialLrn: r.isValidOfficialLrn,
      }));

  if (sourceStudents.length === 0) {
    return { section: metaMatch, matchedCount: 0, totalSource: 0, switchedByRoster: false };
  }

  const targetGrade = extractGradeNumber(ecr.metadata.gradeLevel);
  const gradePool = targetGrade
    ? sections.filter((s) => s.grade_level === targetGrade)
    : sections;
  const candidateSections = gradePool.length > 0 ? gradePool : sections;

  try {
    const { data, error } = await supabase
      .from("learners")
      .select("*")
      .in(
        "section_id",
        candidateSections.map((s) => s.id)
      )
      .in("enrollment_status", ["Enrolled", "Transferred In"]);

    if (error || !data || data.length === 0) {
      return {
        section: metaMatch,
        matchedCount: 0,
        totalSource: sourceStudents.length,
        switchedByRoster: false,
      };
    }

    const bySection = new Map<string, Learner[]>();
    for (const row of data as Learner[]) {
      const list = bySection.get(row.section_id) || [];
      list.push(row);
      bySection.set(row.section_id, list);
    }

    const evalSection = (sec: Section) => {
      const roster = bySection.get(sec.id) || [];
      if (roster.length === 0) {
        return { sec, matchCount: 0, lrnCount: 0, avgScore: 0 };
      }
      const m = assignOptimalECRLearners(sourceStudents, roster);
      let lrnCount = 0;
      let scoreSum = 0;
      for (const info of m.values()) {
        if (info.matchReason === "lrn") lrnCount++;
        scoreSum += info.score;
      }
      return {
        sec,
        matchCount: m.size,
        lrnCount,
        avgScore: m.size > 0 ? scoreSum / m.size : 0,
      };
    };

    const evaluated = candidateSections.map(evalSection);
    evaluated.sort((a, b) => {
      if (b.matchCount !== a.matchCount) return b.matchCount - a.matchCount;
      if (b.lrnCount !== a.lrnCount) return b.lrnCount - a.lrnCount;
      return b.avgScore - a.avgScore;
    });

    const best = evaluated[0];
    const metaEval = metaMatch
      ? evaluated.find((e) => e.sec.id === metaMatch.id) || evalSection(metaMatch)
      : null;

    if (!best || best.matchCount === 0) {
      return {
        section: metaMatch,
        matchedCount: metaEval?.matchCount || 0,
        totalSource: sourceStudents.length,
        switchedByRoster: false,
      };
    }

    const metaCount = metaEval?.matchCount || 0;
    const shouldSwitch =
      !metaMatch ||
      (best.sec.id !== metaMatch.id &&
        (metaCount === 0 ||
          best.matchCount >= metaCount + 2 ||
          (best.matchCount / sourceStudents.length >= 0.5 &&
            metaCount / sourceStudents.length < 0.35)));

    const chosen = shouldSwitch ? best.sec : metaMatch;
    const chosenCount = shouldSwitch ? best.matchCount : metaCount;

    return {
      section: chosen,
      matchedCount: chosenCount,
      totalSource: sourceStudents.length,
      switchedByRoster: Boolean(metaMatch && chosen.id !== metaMatch.id),
    };
  } catch {
    return {
      section: metaMatch,
      matchedCount: 0,
      totalSource: sourceStudents.length,
      switchedByRoster: false,
    };
  }
}

export function matchSubjectFromMetadata(
  subjects: Subject[],
  subjectName?: string | null,
  gradeLevel?: number | null
): Subject | null {
  if (subjects.length === 0 || !subjectName) return null;

  const stripGradeSuffix = (s: string) =>
    normalizeAlphaNum(s)
      .replace(/\b(7|8|9|10|11|12|matatag)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const target = stripGradeSuffix(subjectName);
  if (!target) return null;

  let best: Subject | null = null;
  let bestScore = 0;

  for (const sub of subjects) {
    const subNorm = stripGradeSuffix(sub.subject_name);
    const codeNorm = normalizeAlphaNum(sub.subject_code);
    let score = 0;

    if (subNorm === target || codeNorm === target) {
      score = 1.0;
    } else if (subNorm.includes(target) || target.includes(subNorm)) {
      score = 0.88;
    } else {
      const targetTokens = new Set(target.split(" ").filter((t) => t.length > 1));
      const subTokens = subNorm.split(" ").filter((t) => t.length > 1);
      if (targetTokens.size > 0 && subTokens.length > 0) {
        let overlap = 0;
        for (const t of targetTokens) {
          if (subTokens.includes(t)) overlap++;
        }
        score = (overlap / Math.max(targetTokens.size, subTokens.length)) * 0.85;
      }
    }

    if (gradeLevel && sub.grade_level === gradeLevel) {
      score += 0.15;
    }

    if (score > bestScore) {
      bestScore = score;
      best = sub;
    }
  }

  return bestScore >= 0.5 ? best : null;
}

export function matchTeacherFromMetadata(
  facultyList: Profile[],
  teacherName?: string | null
): Profile | null {
  if (!teacherName || facultyList.length === 0) return null;
  let best: Profile | null = null;
  let bestScore = 0;
  for (const f of facultyList) {
    const score = scorePersonNameMatch(f.full_name, teacherName);
    if (score > bestScore) {
      bestScore = score;
      best = f;
    }
  }
  return bestScore >= 0.72 ? best : null;
}

export function inferCurriculumFromECR(
  ecr: ECRParseResult,
  section?: Section | null,
  subject?: Subject | null,
  schoolYear?: string | null
): CurriculumType {
  const gradeLevel = section?.grade_level || ecr.metadata.gradeLevel || 11;
  const activeTerm = ecr.terms.find((t) => t.hasScores) || ecr.terms[0];
  const ww = activeTerm?.wwWeight ?? 0.2;
  const pt = activeTerm?.ptWeight ?? 0.5;
  const qa = activeTerm?.qaWeight ?? 0.3;
  const catText = `${ecr.metadata.subjectCategory || ""} ${ecr.metadata.cluster || ""} ${subject?.category || ""}`.toLowerCase();

  const approx = (a: number, b: number) => Math.abs(a - b) < 0.02;

  if (gradeLevel <= 10) {
    if (approx(pt, 0.6) && approx(qa, 0.2)) return "MATATAG JHS Skill-Based";
    return "MATATAG JHS";
  }

  if (isSshsGrade(gradeLevel, schoolYear)) {
    if (approx(ww, 0.15) && approx(pt, 0.65) && approx(qa, 0.2)) return "SSHS TechPro Elective";
    if (approx(ww, 0.15) && approx(pt, 0.7) && approx(qa, 0.15)) return "SSHS Field Exposure";
    if (approx(ww, 0.2) && approx(pt, 0.6) && approx(qa, 0.2)) return "SSHS Arts Sports Health";
    if (approx(ww, 0.4) && approx(pt, 0.6) && approx(qa, 0)) return "SSHS Research Design";
    if (approx(ww, 0.2) && approx(pt, 0.8) && approx(qa, 0)) return "SSHS Work Immersion";
    if (approx(ww, 0.2) && approx(pt, 0.5) && approx(qa, 0.3)) {
      return /academic|elective|stem|assh|bus/.test(catText)
        ? "SSHS Academic Elective"
        : "SSHS Core";
    }
  } else {
    if (approx(ww, 0.2) && approx(pt, 0.6) && approx(qa, 0.2)) return "Old SHS TVL";
    if (approx(ww, 0.35) && approx(pt, 0.4) && approx(qa, 0.25)) return "Old SHS Immersion";
    if (approx(ww, 0.25) && approx(pt, 0.5) && approx(qa, 0.25)) return "Old SHS Core";
    if (approx(ww, 0.25) && approx(pt, 0.45) && approx(qa, 0.3)) {
      return /applied/.test(catText) ? "Old SHS Applied" : "Old SHS Specialized";
    }
  }

  if (subject) {
    return inferCurriculumAndUnits(gradeLevel, subject, section, schoolYear).curriculumType;
  }
  return gradeLevel === 11 ? "SSHS Core" : gradeLevel === 12 ? "Old SHS Core" : "MATATAG JHS";
}

function buildTempLrn(section: Section, gender: "Male" | "Female", idx: number): string {
  const secTag = section.section_name.replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase() || "SEC";
  return `ECR-${section.grade_level}-${secTag}-${gender[0]}${String(idx).padStart(2, "0")}`;
}

async function resolveSchoolYearSectionMap(
  baseSection: Section,
  syTerms: AcademicTerm[]
): Promise<Map<1 | 2 | 3, { termId: string; sectionId: string }>> {
  const map = new Map<1 | 2 | 3, { termId: string; sectionId: string }>();
  const termIds = syTerms.map((t) => t.id);

  if (termIds.length > 0) {
    const { data: siblingSections } = await supabase
      .from("sections")
      .select("id, term_id")
      .in("term_id", termIds)
      .eq("grade_level", baseSection.grade_level)
      .eq("section_name", baseSection.section_name);

    const secByTermId = new Map<string, string>();
    (siblingSections || []).forEach((s: { id: string; term_id: string }) => {
      secByTermId.set(s.term_id, s.id);
    });

    for (const term of syTerms) {
      const secId = secByTermId.get(term.id) || baseSection.id;
      map.set(term.term_number, { termId: term.id, sectionId: secId });
    }
  }

  for (const t of [1, 2, 3] as const) {
    if (!map.has(t)) {
      map.set(t, { termId: baseSection.term_id, sectionId: baseSection.id });
    }
  }
  return map;
}

function matchExistingLearner(
  learners: Learner[],
  name: string,
  lrn?: string | null,
  isValidOfficialLrn = false,
  excludedLearnerIds?: Set<string>
): Learner | undefined {
  if (lrn && isValidOfficialLrn) {
    const clean = lrn.trim();
    const byLrn = learners.find(
      (l) => !excludedLearnerIds?.has(l.id) && l.lrn.trim() === clean
    );
    if (byLrn) return byLrn;
  }

  let best: Learner | undefined;
  let bestScore = 0;
  for (const l of learners) {
    if (excludedLearnerIds?.has(l.id)) continue;
    const score = scorePersonNameMatch(l.full_name, name);
    if (score > bestScore) {
      bestScore = score;
      best = l;
    }
  }
  return bestScore >= 0.78 ? best : undefined;
}

export interface ECRLearnerMatchInfo {
  learner: Learner;
  score: number;
  matchReason: "lrn" | "exact" | "ai-fuzzy";
}

/**
 * Performs optimal 1-to-1 AI-assisted bipartite matching between parsed ECR rows
 * and enrolled section learners using official LRNs, structured DepEd name disambiguation,
 * middle-initial compatibility, and gender tie-breaking so no learner steals another's match.
 */
export function assignOptimalECRLearners(
  sourceStudents: Array<{
    fullName: string;
    gender: "Male" | "Female";
    lrn?: string | null;
    isValidOfficialLrn?: boolean;
  }>,
  learners: Learner[]
): Map<number, ECRLearnerMatchInfo> {
  const result = new Map<number, ECRLearnerMatchInfo>();
  if (sourceStudents.length === 0 || learners.length === 0) return result;

  const usedSource = new Set<number>();
  const usedLearners = new Set<string>();

  // Pass 1: Lock exact LRN matches first
  sourceStudents.forEach((st, idx) => {
    const clean = (st.lrn || "").replace(/\D/g, "");
    if (clean.length < 10 || (!st.isValidOfficialLrn && clean.length !== 12)) return;
    const byLrn = learners.find(
      (l) => !usedLearners.has(l.id) && l.lrn.replace(/\D/g, "") === clean
    );
    if (byLrn) {
      usedSource.add(idx);
      usedLearners.add(byLrn.id);
      result.set(idx, { learner: byLrn, score: 1, matchReason: "lrn" });
    }
  });

  // Pass 2: Score every remaining (source, learner) candidate pair and solve globally 1-to-1
  const candidates: Array<{
    srcIdx: number;
    learner: Learner;
    rawScore: number;
    rankedScore: number;
  }> = [];

  for (let srcIdx = 0; srcIdx < sourceStudents.length; srcIdx++) {
    if (usedSource.has(srcIdx)) continue;
    const st = sourceStudents[srcIdx];
    if (!st) continue;

    for (const learner of learners) {
      if (usedLearners.has(learner.id)) continue;
      const rawScore = scorePersonNameMatch(learner.full_name, st.fullName);
      if (rawScore < 0.72) continue;
      const genderBonus = learner.gender === st.gender ? 0.015 : 0;
      candidates.push({
        srcIdx,
        learner,
        rawScore,
        rankedScore: Math.min(1, rawScore + genderBonus),
      });
    }
  }

  candidates.sort((a, b) => {
    if (Math.abs(b.rankedScore - a.rankedScore) > 1e-6) {
      return b.rankedScore - a.rankedScore;
    }
    if (Math.abs(b.rawScore - a.rawScore) > 1e-6) {
      return b.rawScore - a.rawScore;
    }
    return a.learner.full_name.localeCompare(b.learner.full_name, undefined, {
      sensitivity: "base",
    });
  });

  for (const cand of candidates) {
    if (usedSource.has(cand.srcIdx) || usedLearners.has(cand.learner.id)) continue;
    usedSource.add(cand.srcIdx);
    usedLearners.add(cand.learner.id);
    const st = sourceStudents[cand.srcIdx];
    const isExact =
      cand.rawScore >= 0.99 ||
      Boolean(
        st &&
          st.fullName.trim().toLowerCase() === cand.learner.full_name.trim().toLowerCase()
      );
    result.set(cand.srcIdx, {
      learner: cand.learner,
      score: cand.rawScore,
      matchReason: isExact ? "exact" : "ai-fuzzy",
    });
  }

  return result;
}

export interface ImportSF1Options {
  sf1: SF1ParseResult;
  targetSection: Section;
  syTerms: AcademicTerm[];
  currentUser: Profile;
  isPrivileged: boolean;
  matchedAdviserId?: string | null;
  updateAdviserIfPrivileged?: boolean;
  syncToExistingECRs?: boolean;
  targetSubjectForECR?: Subject | null;
  targetTermNumberForECR?: 1 | 2 | 3;
}

export interface ImportSF1Result {
  enrolledCount: number;
  syncedRecordsCount: number;
  adviserUpdated: boolean;
  createdRecord: ClassRecord | null;
}

export async function importSF1ToClass(opts: ImportSF1Options): Promise<ImportSF1Result> {
  const {
    sf1,
    targetSection,
    syTerms,
    currentUser,
    isPrivileged,
    matchedAdviserId,
    updateAdviserIfPrivileged = true,
    syncToExistingECRs = true,
    targetSubjectForECR,
    targetTermNumberForECR = 1,
  } = opts;

  const canManageSection =
    currentUser.role === "Super Admin" ||
    (currentUser.role === "Adviser" && targetSection.adviser_id === currentUser.id);
  let adviserUpdated = false;
  let enrolledCount = 0;
  let syncedRecordsCount = 0;
  let createdRecord: ClassRecord | null = null;

  if (isPrivileged && updateAdviserIfPrivileged && matchedAdviserId) {
    await updateSectionAdviserAndTrack(
      targetSection,
      matchedAdviserId,
      targetSection.track_strand || null,
      true
    );
    adviserUpdated = true;
  }

  const termSectionMap = await resolveSchoolYearSectionMap(targetSection, syTerms);
  const allSectionIds = Array.from(new Set(Array.from(termSectionMap.values()).map((v) => v.sectionId)));

  if (canManageSection && sf1.learners.length > 0) {
    // Upgrade any existing placeholder ECR-/TEMP- learners in this section matching by name
    const { data: existingLearnersData } = await supabase
      .from("learners")
      .select("*")
      .in("section_id", allSectionIds);

    const existingLearners = (existingLearnersData || []) as Learner[];
    const tempLearners = existingLearners.filter((l) => /^(ECR-|TEMP-)/i.test(l.lrn));

    for (const temp of tempLearners) {
      const matched = sf1.learners.find(
        (item) => scorePersonNameMatch(temp.full_name, item.full_name) >= 0.88
      );
      if (matched && matched.lrn && !/^(ECR-|TEMP-)/i.test(matched.lrn)) {
        await supabase
          .from("learners")
          .update({ lrn: matched.lrn.trim(), full_name: matched.full_name })
          .eq("id", temp.id);

        await supabase
          .from("student_grades")
          .update({ student_lrn: matched.lrn.trim(), student_name: matched.full_name })
          .eq("learner_id", temp.id);
      }
    }

    enrolledCount = await bulkImportLearnersToSection(targetSection, sf1.learners, true);

    if (syncToExistingECRs) {
      const { data: existingRecords } = await supabase
        .from("class_records")
        .select("*")
        .in("section_id", allSectionIds);

      for (const cr of (existingRecords || []) as ClassRecord[]) {
        if (!isPrivileged && cr.teacher_id !== currentUser.id) continue;
        await syncEnrolledLearnersToClassRecord(cr);
        syncedRecordsCount++;
      }
    }
  }

  // Optionally populate or initialize a Subject E-Class Record directly with SF1 learners
  if (targetSubjectForECR) {
    const slot = termSectionMap.get(targetTermNumberForECR) || {
      termId: targetSection.term_id,
      sectionId: targetSection.id,
    };

    const inferred = inferCurriculumAndUnits(
      targetSection.grade_level,
      targetSubjectForECR,
      targetSection,
      syTerms[0]?.school_year
    );
    const weights = getCurriculumAssessmentWeights(inferred.curriculumType, targetSubjectForECR.category);

    const { data: existingCR } = await supabase
      .from("class_records")
      .select("*")
      .eq("term_id", slot.termId)
      .eq("teacher_id", currentUser.id)
      .eq("subject_id", targetSubjectForECR.id)
      .eq("section_id", slot.sectionId)
      .eq("term_number", targetTermNumberForECR)
      .maybeSingle();

    let targetCR = existingCR as ClassRecord | null;
    if (!targetCR) {
      const { data: inserted, error: insErr } = await supabase
        .from("class_records")
        .insert({
          term_id: slot.termId,
          teacher_id: currentUser.id,
          subject_id: targetSubjectForECR.id,
          section_id: slot.sectionId,
          curriculum_type: inferred.curriculumType,
          subject_category: targetSubjectForECR.category || "Core Academic",
          term_number: targetTermNumberForECR,
          ww_weight: weights.wwWeight,
          pt_weight: weights.ptWeight,
          qa_weight: weights.qaWeight,
          ww_max_scores: [20, 20, 25, 20, 25],
          pt_max_scores: [50, 50, 50, 50, 50],
          qa_max_score: 50,
          status: "Active",
        })
        .select("*")
        .single();
      if (insErr) throw insErr;
      targetCR = inserted as ClassRecord;
    }

    if (targetCR) {
      const [{ data: existingGrades }, { data: sectionLearners }] = await Promise.all([
        supabase.from("student_grades").select("*").eq("class_record_id", targetCR.id),
        supabase.from("learners").select("*").eq("section_id", slot.sectionId),
      ]);

      const gradesList = (existingGrades || []) as StudentGrade[];
      const learnersList = (sectionLearners || []) as Learner[];

      const defaultWW = new Array(targetCR.ww_max_scores.length).fill(0);
      const defaultPT = new Array(targetCR.pt_max_scores.length).fill(0);
      const calc = computeStudentRowGrades(
        defaultWW,
        defaultPT,
        0,
        targetCR.ww_max_scores,
        targetCR.pt_max_scores,
        targetCR.qa_max_score,
        targetCR.ww_weight,
        targetCR.pt_weight,
        targetCR.qa_weight
      );

      const toInsert: Array<Record<string, unknown>> = [];
      for (const sf1Learner of sf1.learners) {
        if (sf1Learner.enrollment_status === "Transferred Out" || sf1Learner.enrollment_status === "Dropped") {
          continue;
        }
        const already = gradesList.find(
          (g) =>
            (g.student_lrn && g.student_lrn.trim() === sf1Learner.lrn.trim()) ||
            scorePersonNameMatch(g.student_name, sf1Learner.full_name) >= 0.88
        );
        if (already) continue;

        const linked = matchExistingLearner(learnersList, sf1Learner.full_name, sf1Learner.lrn, true);
        toInsert.push({
          class_record_id: targetCR.id,
          learner_id: linked?.id || null,
          student_name: sf1Learner.full_name,
          student_lrn: sf1Learner.lrn,
          gender: sf1Learner.gender,
          ww_scores: defaultWW,
          pt_scores: defaultPT,
          qa_score: 0,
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
        });
      }

      if (toInsert.length > 0) {
        const { error: gErr } = await supabase.from("student_grades").insert(toInsert);
        if (gErr) throw gErr;
      }

      const { data: fullCR } = await supabase
        .from("class_records")
        .select(`
          *,
          teacher:profiles!class_records_teacher_id_fkey(id, full_name, email, department),
          subject:subjects_catalog!class_records_subject_id_fkey(id, subject_name, subject_code),
          section:sections!class_records_section_id_fkey(id, section_name, grade_level),
          grades:student_grades(*)
        `)
        .eq("id", targetCR.id)
        .single();
      createdRecord = (fullCR as ClassRecord) || targetCR;
    }
  }

  return {
    enrolledCount,
    syncedRecordsCount,
    adviserUpdated,
    createdRecord,
  };
}

export interface ImportECROptions {
  ecr: ECRParseResult;
  targetSection: Section;
  targetSubject: Subject;
  targetTeacherId: string;
  curriculumType: CurriculumType;
  unitsPerTerm: number;
  selectedTermNumbers: Array<1 | 2 | 3>;
  preferredTermNumber?: 1 | 2 | 3;
  syTerms: AcademicTerm[];
  currentUser: Profile;
  isPrivileged: boolean;
  syncLearnersToMasterlist?: boolean;
  includeEnrolledSectionLearners?: boolean;
  connectSectionSubject?: boolean;
}

export interface ImportECRResult {
  importedTerms: Array<1 | 2 | 3>;
  studentsProcessed: number;
  learnersAdded: number;
  subjectConnected: boolean;
  primaryRecord: ClassRecord | null;
  skippedUnmatchedNames: string[];
  deduplicatedCount: number;
}

export async function importECRToClass(opts: ImportECROptions): Promise<ImportECRResult> {
  const {
    ecr,
    targetSection,
    targetSubject,
    targetTeacherId,
    curriculumType,
    unitsPerTerm,
    selectedTermNumbers,
    preferredTermNumber,
    syTerms,
    currentUser,
    isPrivileged,
    syncLearnersToMasterlist = false,
    includeEnrolledSectionLearners = true,
    connectSectionSubject = true,
  } = opts;

  const effectiveTeacherId = isPrivileged ? targetTeacherId : currentUser.id;
  const canManageSection =
    currentUser.role === "Super Admin" ||
    (currentUser.role === "Adviser" && targetSection.adviser_id === currentUser.id);
  const termSectionMap = await resolveSchoolYearSectionMap(targetSection, syTerms);

  let learnersAdded = 0;
  let subjectConnected = false;

  // 1. Connect section_subject if user is adviser or privileged
  if (canManageSection && connectSectionSubject) {
    await upsertSectionSubject({
      section: targetSection,
      subject: targetSubject,
      teacherId: effectiveTeacherId,
      curriculumType,
      units: unitsPerTerm || 1,
      syncAcrossSchoolYear: true,
    });
    subjectConnected = true;
  }

  // 2. Load existing learners for section & optionally enroll missing roster learners
  const { data: initialLearnersData } = await supabase
    .from("learners")
    .select("*")
    .eq("section_id", targetSection.id);

  let sectionLearners = (initialLearnersData || []) as Learner[];

  if (canManageSection && syncLearnersToMasterlist && ecr.roster.length > 0) {
    const missingEntries: Array<{
      lrn: string;
      full_name: string;
      gender: "Male" | "Female";
    }> = [];

    for (const item of ecr.roster) {
      const existing = matchExistingLearner(
        sectionLearners,
        item.fullName,
        item.lrn,
        item.isValidOfficialLrn
      );
      if (!existing) {
        missingEntries.push({
          lrn: item.isValidOfficialLrn
            ? item.lrn
            : buildTempLrn(targetSection, item.gender, item.index),
          full_name: sanitizeSpreadsheetValue(item.fullName),
          gender: item.gender,
        });
      }
    }

    if (missingEntries.length > 0) {
      learnersAdded = await bulkImportLearnersToSection(targetSection, missingEntries, true);
      const { data: refreshed } = await supabase
        .from("learners")
        .select("*")
        .eq("section_id", targetSection.id);
      sectionLearners = (refreshed || sectionLearners) as Learner[];
    }
  }

  // Also cache learners per term section_id for accurate learner_id FK
  const learnersBySectionId = new Map<string, Learner[]>();
  const allSectionIds = Array.from(new Set(Array.from(termSectionMap.values()).map((v) => v.sectionId)));
  const { data: allTermLearners } = await supabase
    .from("learners")
    .select("*")
    .in("section_id", allSectionIds);
  for (const l of (allTermLearners || []) as Learner[]) {
    const arr = learnersBySectionId.get(l.section_id) || [];
    arr.push(l);
    learnersBySectionId.set(l.section_id, arr);
  }

  // 3. Upsert Class Records & Student Grades for each selected term
  const importedTerms: Array<1 | 2 | 3> = [];
  let studentsProcessed = 0;
  let primaryRecord: ClassRecord | null = null;
  const skippedUnmatchedSet = new Set<string>();
  let deduplicatedCount = 0;

  for (const termNum of selectedTermNumbers) {
    const termSheet: ParsedECRTermSheet | undefined = ecr.terms.find(
      (t) => t.termNumber === termNum
    );
    const slot = termSectionMap.get(termNum) || {
      termId: targetSection.term_id,
      sectionId: targetSection.id,
    };

    const weights = termSheet
      ? {
          wwWeight: termSheet.wwWeight,
          ptWeight: termSheet.ptWeight,
          qaWeight: termSheet.qaWeight,
        }
      : getCurriculumAssessmentWeights(curriculumType, targetSubject.category);

    const wwMaxScores =
      termSheet && termSheet.wwMaxScores.length > 0
        ? termSheet.wwMaxScores
        : [0, 0, 0, 0, 0];
    const ptMaxScores =
      termSheet && termSheet.ptMaxScores.length > 0
        ? termSheet.ptMaxScores
        : [0, 0, 0];
    const exMaxScores: [number, number, number] = termSheet?.exMaxScores ?? [0, 0, 0];
    const qaMaxScore =
      weights.qaWeight > 0
        ? termSheet && termSheet.qaMaxScore > 0
          ? termSheet.qaMaxScore
          : 100
        : 0;
    const hasExSchema = await supportsExamBreakdownSchema();

    // Check for existing class_record
    const { data: existingCR } = await supabase
      .from("class_records")
      .select("*")
      .eq("term_id", slot.termId)
      .eq("teacher_id", effectiveTeacherId)
      .eq("subject_id", targetSubject.id)
      .eq("section_id", slot.sectionId)
      .eq("term_number", termNum)
      .maybeSingle();

    const existingStatus = (existingCR as ClassRecord | null)?.status;
    if (existingStatus === "Locked") {
      throw new Error(
        `Term ${termNum} E-Class Record for ${targetSubject.subject_name} is currently LOCKED to protect announced/SF9 grades. Unlock it first before importing.`
      );
    }

    let recordId = (existingCR as ClassRecord | null)?.id;
    const baseRecordFields: Record<string, unknown> = {
      curriculum_type: curriculumType,
      subject_category: ecr.metadata.subjectCategory || targetSubject.category || "Core Academic",
      ww_weight: weights.wwWeight,
      pt_weight: weights.ptWeight,
      qa_weight: weights.qaWeight,
      ww_max_scores: wwMaxScores,
      pt_max_scores: ptMaxScores,
      qa_max_score: qaMaxScore,
      ...(hasExSchema ? { ex_max_scores: exMaxScores } : {}),
    };

    if (recordId) {
      const { error: updErr } = await supabase
        .from("class_records")
        .update({
          ...baseRecordFields,
          updated_at: new Date().toISOString(),
        })
        .eq("id", recordId);
      if (updErr) throw updErr;
    } else {
      const { data: insertedCR, error: insErr } = await supabase
        .from("class_records")
        .insert({
          term_id: slot.termId,
          teacher_id: effectiveTeacherId,
          subject_id: targetSubject.id,
          section_id: slot.sectionId,
          term_number: termNum,
          ...baseRecordFields,
          status: "Active",
        })
        .select("*")
        .single();
      if (insErr) throw insErr;
      recordId = (insertedCR as ClassRecord).id;
    }

    if (!recordId) continue;
    const localExamGradesMap: Record<string, number[]> = {};

    // Fetch existing student_grades for this class_record
    const { data: existingGradesData } = await supabase
      .from("student_grades")
      .select("*")
      .eq("class_record_id", recordId);
    const existingGrades = (existingGradesData || []) as StudentGrade[];

    const termLearners = learnersBySectionId.get(slot.sectionId) || sectionLearners;
    const sourceStudents =
      termSheet && termSheet.students.length > 0
        ? termSheet.students
        : ecr.roster.map((r) => ({
            lrn: r.lrn,
            isValidOfficialLrn: r.isValidOfficialLrn,
            fullName: r.fullName,
            gender: r.gender,
            wwScores: new Array(wwMaxScores.length).fill(0),
            ptScores: new Array(ptMaxScores.length).fill(0),
            qaScore: 0,
            exBreakdown: undefined as { st1: number | null; st2: number | null; te: number | null } | undefined,
            hasEnteredScores: false,
          }));

    const activeEnrolled = termLearners.filter(
      (l) =>
        l.enrollment_status === "Enrolled" ||
        l.enrollment_status === "Transferred In"
    );
    const managedRoster = activeEnrolled.length > 0 ? activeEnrolled : termLearners;
    const hasManagedRoster = managedRoster.length > 0;

    // Reconcile existing student_grades rows against managedRoster to prevent/clean duplicate rows
    const canonicalRowByLearnerId = new Map<string, StudentGrade>();
    const duplicateIdsToDelete = new Set<string>();
    const mergedFromDuplicates = new Set<string>();
    const scoreMagnitude = (g: StudentGrade) =>
      Number(g.ww_total || 0) + Number(g.pt_total || 0) + Number(g.qa_score || 0);

    if (hasManagedRoster) {
      const groupedByLearnerId = new Map<string, StudentGrade[]>();
      for (const g of existingGrades) {
        let matched: Learner | undefined;
        if (g.learner_id) {
          matched = managedRoster.find((l) => l.id === g.learner_id);
        }
        if (!matched) {
          matched = matchExistingLearner(
            managedRoster,
            g.student_name,
            g.student_lrn,
            /^\d{12}$/.test((g.student_lrn || "").trim())
          );
        }
        if (matched) {
          const list = groupedByLearnerId.get(matched.id) || [];
          list.push(g);
          groupedByLearnerId.set(matched.id, list);
        }
      }

      for (const [learnerId, rows] of groupedByLearnerId.entries()) {
        const sorted = [...rows].sort((a, b) => {
          const linkedDiff =
            (b.learner_id === learnerId ? 1 : 0) - (a.learner_id === learnerId ? 1 : 0);
          if (linkedDiff !== 0) return linkedDiff;
          return scoreMagnitude(b) - scoreMagnitude(a);
        });
        const firstCanonical = sorted[0];
        if (!firstCanonical) continue;
        const keep: StudentGrade = { ...firstCanonical };
        canonicalRowByLearnerId.set(learnerId, keep);
        for (let idx = 1; idx < sorted.length; idx++) {
          const dupRow = sorted[idx];
          if (dupRow) duplicateIdsToDelete.add(dupRow.id);
        }
        const bestScored = [...rows].sort((a, b) => scoreMagnitude(b) - scoreMagnitude(a))[0];
        if (bestScored && bestScored.id !== keep.id && scoreMagnitude(bestScored) > scoreMagnitude(keep)) {
          mergedFromDuplicates.add(keep.id);
          Object.assign(keep, {
            ww_scores: bestScored.ww_scores,
            pt_scores: bestScored.pt_scores,
            qa_score: bestScored.qa_score,
            ww_total: bestScored.ww_total,
            ww_percentage_score: bestScored.ww_percentage_score,
            ww_weighted_score: bestScored.ww_weighted_score,
            pt_total: bestScored.pt_total,
            pt_percentage_score: bestScored.pt_percentage_score,
            pt_weighted_score: bestScored.pt_weighted_score,
            qa_percentage_score: bestScored.qa_percentage_score,
            qa_weighted_score: bestScored.qa_weighted_score,
            initial_grade: bestScored.initial_grade,
            transmuted_grade: bestScored.transmuted_grade,
            remarks: bestScored.remarks,
          });
        }
      }
    }

    const rowsToInsert: Array<Record<string, unknown>> = [];
    const updates: Array<{ id: string; payload: Record<string, unknown> }> = [];
    const matchedLearnerIds = new Set<string>();
    const optimalMatchMap = hasManagedRoster
      ? assignOptimalECRLearners(sourceStudents, managedRoster)
      : new Map<number, ECRLearnerMatchInfo>();
    const now = new Date().toISOString();
    let matchedSourceCount = 0;

    for (let srcIdx = 0; srcIdx < sourceStudents.length; srcIdx++) {
      const st = sourceStudents[srcIdx];
      if (!st) continue;
      const matchedLearner = hasManagedRoster
        ? optimalMatchMap.get(srcIdx)?.learner
        : undefined;

      // Strictly forbid adding un-enrolled duplicate students when Class Management already holds learners
      if (hasManagedRoster && !matchedLearner) {
        skippedUnmatchedSet.add(st.fullName);
        continue;
      }

      matchedSourceCount += 1;

      const paddedWW = wwMaxScores.map((_, idx) => Number(st.wwScores[idx]) || 0);
      const paddedPT = ptMaxScores.map((_, idx) => Number(st.ptScores[idx]) || 0);
      const exBreakdownArr: [number, number, number] = [
        Number(st.exBreakdown?.st1) || 0,
        Number(st.exBreakdown?.st2) || 0,
        Number(st.exBreakdown?.te) || 0,
      ];
      const useBreakdown =
        termSheet?.exMode === "weighted_st_te" ||
        Boolean(st.exBreakdown) ||
        exMaxScores.some((m) => m > 0);
      const safeQA = Number(st.qaScore) || 0;

      const calc = computeStudentRowGrades(
        paddedWW,
        paddedPT,
        safeQA,
        wwMaxScores,
        ptMaxScores,
        qaMaxScore,
        weights.wwWeight,
        weights.ptWeight,
        weights.qaWeight,
        useBreakdown ? exBreakdownArr : undefined,
        useBreakdown ? exMaxScores : undefined
      );
      const effectiveQaScore =
        calc.examBreakdown && (exMaxScores.some((m) => m > 0) || exBreakdownArr.some((s) => s > 0))
          ? calc.examBreakdown.exPS
          : safeQA;

      const resolvedLrn =
        matchedLearner?.lrn ||
        (st.isValidOfficialLrn ? st.lrn : null);

      const existingRow = matchedLearner
        ? canonicalRowByLearnerId.get(matchedLearner.id)
        : existingGrades.find(
            (g) =>
              !duplicateIdsToDelete.has(g.id) &&
              ((resolvedLrn && (g.student_lrn || "").trim() === resolvedLrn.trim()) ||
                scorePersonNameMatch(g.student_name, st.fullName) >= 0.78)
          );

      const resolvedLearnerId = matchedLearner?.id || existingRow?.learner_id || null;
      if (resolvedLearnerId) {
        matchedLearnerIds.add(resolvedLearnerId);
      }

      const canonicalName = matchedLearner
        ? matchedLearner.full_name.trim()
        : st.fullName;

      if (!hasExSchema) {
        if (resolvedLearnerId) {
          localExamGradesMap[`learner:${resolvedLearnerId}`] = exBreakdownArr;
        }
        localExamGradesMap[`name:${canonicalName.toLowerCase()}`] = exBreakdownArr;
      }

      const gradePayload: Record<string, unknown> = {
        learner_id: resolvedLearnerId,
        student_name: sanitizeSpreadsheetValue(canonicalName),
        student_lrn: resolvedLrn,
        gender: matchedLearner?.gender || st.gender,
        ww_scores: paddedWW,
        pt_scores: paddedPT,
        ...(hasExSchema ? { ex_scores: exBreakdownArr } : {}),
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

      if (existingRow) {
        updates.push({ id: existingRow.id, payload: gradePayload });
      } else {
        rowsToInsert.push({
          class_record_id: recordId,
          ...gradePayload,
        });
      }
    }

    // Also include already-enrolled learners in this class who were not in the uploaded ECR file
    let enrolledExtras = 0;
    if (includeEnrolledSectionLearners) {
      for (const l of activeEnrolled) {
        if (matchedLearnerIds.has(l.id)) continue;
        const canonicalExisting = canonicalRowByLearnerId.get(l.id);
        if (canonicalExisting) {
          if (
            canonicalExisting.learner_id !== l.id ||
            canonicalExisting.student_name.trim() !== l.full_name.trim() ||
            mergedFromDuplicates.has(canonicalExisting.id)
          ) {
            updates.push({
              id: canonicalExisting.id,
              payload: {
                learner_id: l.id,
                student_name: sanitizeSpreadsheetValue(l.full_name.trim()),
                student_lrn: l.lrn || null,
                gender: l.gender,
                ww_scores: canonicalExisting.ww_scores,
                pt_scores: canonicalExisting.pt_scores,
                qa_score: canonicalExisting.qa_score,
                ww_total: canonicalExisting.ww_total,
                ww_percentage_score: canonicalExisting.ww_percentage_score,
                ww_weighted_score: canonicalExisting.ww_weighted_score,
                pt_total: canonicalExisting.pt_total,
                pt_percentage_score: canonicalExisting.pt_percentage_score,
                pt_weighted_score: canonicalExisting.pt_weighted_score,
                qa_percentage_score: canonicalExisting.qa_percentage_score,
                qa_weighted_score: canonicalExisting.qa_weighted_score,
                initial_grade: canonicalExisting.initial_grade,
                transmuted_grade: canonicalExisting.transmuted_grade,
                remarks: canonicalExisting.remarks,
                updated_at: now,
              },
            });
          }
          continue;
        }

        const alreadyInRecord = existingGrades.some(
          (g) =>
            !duplicateIdsToDelete.has(g.id) &&
            (g.learner_id === l.id ||
              (l.lrn && (g.student_lrn || "").trim() === l.lrn.trim()) ||
              scorePersonNameMatch(g.student_name, l.full_name) >= 0.78)
        );
        if (alreadyInRecord) continue;

        rowsToInsert.push({
          class_record_id: recordId,
          learner_id: l.id,
          student_name: sanitizeSpreadsheetValue(l.full_name),
          student_lrn: l.lrn || null,
          gender: l.gender,
          ww_scores: new Array(wwMaxScores.length).fill(0),
          pt_scores: new Array(ptMaxScores.length).fill(0),
          ...(hasExSchema ? { ex_scores: [0, 0, 0] } : {}),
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
          remarks: "Failed",
          updated_at: now,
        });
        enrolledExtras += 1;
      }
    }

    if (duplicateIdsToDelete.size > 0) {
      const dupIds = Array.from(duplicateIdsToDelete);
      const { error: delDupErr } = await supabase
        .from("student_grades")
        .delete()
        .in("id", dupIds);
      if (delDupErr) throw delDupErr;
      deduplicatedCount += dupIds.length;
    }

    if (rowsToInsert.length > 0) {
      const { error: insGErr } = await supabase.from("student_grades").insert(rowsToInsert);
      if (insGErr) throw insGErr;
    }

    if (updates.length > 0) {
      await Promise.all(
        updates.map((u) =>
          supabase.from("student_grades").update(u.payload).eq("id", u.id)
        )
      );
    }

    if (!hasExSchema) {
      writeLocalExamFallback(recordId, (prev) => ({
        exMaxScores,
        gradesByKey: {
          ...(prev.gradesByKey || {}),
          ...localExamGradesMap,
        },
      }));
    }

    studentsProcessed = Math.max(studentsProcessed, matchedSourceCount + enrolledExtras);
    importedTerms.push(termNum);

    const isPreferredTerm = preferredTermNumber
      ? termNum === preferredTermNumber
      : false;
    const shouldRefreshPrimary =
      !primaryRecord ||
      isPreferredTerm ||
      (!preferredTermNumber &&
        Boolean(termSheet?.hasScores) &&
        primaryRecord.term_number === 3);

    if (shouldRefreshPrimary) {
      const { data: fullCR } = await supabase
        .from("class_records")
        .select(`
          *,
          teacher:profiles!class_records_teacher_id_fkey(id, full_name, email, department),
          subject:subjects_catalog!class_records_subject_id_fkey(id, subject_name, subject_code),
          section:sections!class_records_section_id_fkey(id, section_name, grade_level),
          grades:student_grades(*)
        `)
        .eq("id", recordId)
        .single();
      if (fullCR) primaryRecord = hydrateRecordWithExamState(fullCR as ClassRecord);
    }
  }

  return {
    importedTerms,
    studentsProcessed,
    learnersAdded,
    subjectConnected,
    primaryRecord,
    skippedUnmatchedNames: Array.from(skippedUnmatchedSet),
    deduplicatedCount,
  };
}

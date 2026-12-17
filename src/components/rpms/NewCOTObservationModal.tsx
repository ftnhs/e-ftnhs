import React, { useMemo, useState, useEffect } from "react";
import type { Profile, Subject, Section, COTObservation } from "../../types";
import { createCOTObservation } from "../../services/rpmsCotService";
import {
  COT_BRACKETS,
  PMES_BRACKET_ORDER,
  PMES_YEAR_SCHEDULES,
  convertCotMeanToPmesRating,
  getPmesIndicatorsForBracket,
  inferPmesBracketFromDesignation,
  type PMESCotBracketId,
  type PMESSchoolYear,
} from "../../data/ppstPmesData";
import { Award, X, AlertTriangle, Info } from "lucide-react";

interface NewCOTObservationModalProps {
  isOpen: boolean;
  onClose: () => void;
  termId: string;
  observerId: string;
  teachers: Profile[];
  subjects: Subject[];
  sections: Section[];
  defaultSchoolYear?: PMESSchoolYear;
  defaultBracketId?: PMESCotBracketId;
  onObservationCreated: (newObs: COTObservation) => void;
}

export const NewCOTObservationModal: React.FC<NewCOTObservationModalProps> = ({
  isOpen,
  onClose,
  termId,
  observerId,
  teachers,
  subjects,
  sections,
  defaultSchoolYear = "SY 2026-2027",
  defaultBracketId = "teacher_1_3",
  onObservationCreated,
}) => {
  const [teacherId, setTeacherId] = useState<string>(teachers[0]?.id || "");
  const [subjectId, setSubjectId] = useState<string>(subjects[0]?.id || "");
  const [sectionId, setSectionId] = useState<string>(sections[0]?.id || "");
  const [pmesSchoolYear, setPmesSchoolYear] = useState<PMESSchoolYear>(defaultSchoolYear);
  const [bracketId, setBracketId] = useState<PMESCotBracketId>(defaultBracketId);
  const [observationPeriod, setObservationPeriod] = useState<
    "Observation 1" | "Observation 2" | "Observation 3"
  >("Observation 1");
  const [observationDate, setObservationDate] = useState<string>(
    new Date().toISOString().split("T")[0] || ""
  );

  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [postConferenceNotes, setPostConferenceNotes] = useState<string>("");
  const [strengths, setStrengths] = useState<string>("");
  const [areasForImprovement, setAreasForImprovement] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const bracket = COT_BRACKETS[bracketId];

  const activeYearSchedule = useMemo(
    () =>
      PMES_YEAR_SCHEDULES.find((y) => y.schoolYear === pmesSchoolYear) ||
      PMES_YEAR_SCHEDULES[1]!,
    [pmesSchoolYear]
  );

  const activeCois = useMemo(() => {
    return getPmesIndicatorsForBracket(pmesSchoolYear, bracketId)
      .filter((item) => item.type === "COI")
      .map((item) => ({
        code: item.fullCode,
        isCoreRepeating: item.isCoreRepeating,
        isContextSpecific: item.isContextSpecific,
        isDualFunction: item.isDualFunction,
        title: `${item.fullCode}${item.isCoreRepeating ? "*" : ""} — ${item.strandTitle}`,
        desc: item.statement || item.suggestedMovs,
      }));
  }, [pmesSchoolYear, bracketId]);

  const selectedRateeDetection = useMemo(() => {
    const selected = teachers.find((t) => t.id === teacherId);
    return inferPmesBracketFromDesignation(selected?.designation, selected?.role);
  }, [teachers, teacherId]);

  const scaleLevels = useMemo(() => {
    const levels: number[] = [];
    for (let l = bracket.scaleMin; l <= bracket.scaleMax; l++) {
      levels.push(l);
    }
    return levels;
  }, [bracket.scaleMin, bracket.scaleMax]);

  // Reset / align COI rating keys whenever Year or COT Bracket changes
  useEffect(() => {
    const defaultLevel = Math.min(bracket.scaleMax, bracket.scaleMin + 2);
    const nextRatings: Record<string, number> = {};
    for (const ind of activeCois) {
      nextRatings[ind.code] = defaultLevel;
    }
    setRatings(nextRatings);
  }, [activeCois, bracket.scaleMin, bracket.scaleMax]);

  // Smart career-stage auto-detection from ratee's Profile designation
  const handleSelectTeacher = (nextId: string) => {
    setTeacherId(nextId);
    const selected = teachers.find((t) => t.id === nextId);
    const detected = inferPmesBracketFromDesignation(
      selected?.designation,
      selected?.role
    );
    if (detected.bracketId) {
      setBracketId(detected.bracketId);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setPmesSchoolYear(defaultSchoolYear);
      const initialTeacher = teachers.find((t) => t.id === teacherId) || teachers[0];
      if (initialTeacher && !teacherId) {
        setTeacherId(initialTeacher.id);
      }
      const detected = inferPmesBracketFromDesignation(
        initialTeacher?.designation,
        initialTeacher?.role
      );
      setBracketId(detected.bracketId || defaultBracketId);
      if (subjects.length > 0 && subjects[0] && !subjectId) setSubjectId(subjects[0].id);
      if (sections.length > 0 && sections[0] && !sectionId) setSectionId(sections[0].id);
      setErrorMessage(null);
    }
  }, [
    isOpen,
    defaultSchoolYear,
    defaultBracketId,
    teachers,
    subjects,
    sections,
    teacherId,
    subjectId,
    sectionId,
  ]);

  if (!isOpen) return null;

  const handleRatingChange = (code: string, val: number) => {
    setRatings((prev) => ({ ...prev, [code]: val }));
  };

  const ratingValues = Object.values(ratings);
  const calculatedAverage =
    ratingValues.length > 0
      ? Number(
          (
            ratingValues.reduce((sum, r) => sum + r, 0) / ratingValues.length
          ).toFixed(2)
        )
      : 0;

  const pmesConversion = convertCotMeanToPmesRating(
    calculatedAverage,
    bracket.scaleMin,
    bracket.scaleMax
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherId) {
      setErrorMessage("Please select a teacher for this classroom observation.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await createCOTObservation({
        term_id: termId,
        observer_id: observerId,
        teacher_id: teacherId,
        subject_id: subjectId || null,
        section_id: sectionId || null,
        observation_date: observationDate,
        observation_period: observationPeriod,
        indicator_ratings: ratings,
        post_conference_notes: postConferenceNotes.trim() || undefined,
        strengths: strengths.trim() || undefined,
        areas_for_improvement: areasForImprovement.trim() || undefined,
        status: "Completed",
      });

      if (!result.success || !result.data) {
        setErrorMessage(result.error || "Failed to log COT observation.");
        return;
      }

      onObservationCreated(result.data);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error saving observation.";
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cot-modal-title"
    >
      <div className="bg-white border border-sand-200 rounded-3xl w-full max-w-4xl p-6 shadow-2xl space-y-5 my-8 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-sand-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyprus-900 text-white flex items-center justify-center shadow-xs">
              <Award className="w-5 h-5 text-sand-300" />
            </div>
            <div>
              <h2
                id="cot-modal-title"
                className="text-lg font-bold text-cyprus-900 font-display"
              >
                PMES–COT Classroom Observation Rating Sheet
              </h2>
              <p className="text-xs text-sand-700">
                {activeYearSchedule.policyBasis} • {bracket.positionLabel} ({bracket.careerStageLabel} • Levels {bracket.scaleMin}–{bracket.scaleMax})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-2 rounded-xl text-sand-600 hover:text-cyprus-900 hover:bg-sand-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-crimson-50 border border-crimson-200 text-crimson-900 text-xs flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-crimson-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Policy Note Banner */}
        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-950 text-[11px] flex items-start gap-2">
          <Info className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <strong>{activeYearSchedule.label}:</strong> {activeYearSchedule.cotPolicyNote}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* PMES Year & Career Stage Bracket */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cot-pmes-year"
                className="block text-xs font-semibold text-cyprus-900 mb-1"
              >
                PMES Cycle Year (COI Set)
              </label>
              <select
                id="cot-pmes-year"
                value={pmesSchoolYear}
                onChange={(e) => setPmesSchoolYear(e.target.value as PMESSchoolYear)}
                className="w-full px-3 py-2.5 rounded-xl border border-sand-300 bg-white text-cyprus-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-cyprus-700"
              >
                {PMES_YEAR_SCHEDULES.map((y) => (
                  <option key={y.schoolYear} value={y.schoolYear}>
                    {y.label} ({y.indicators.filter((i) => i.type === "COI").length} COIs)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="cot-bracket-select"
                  className="block text-xs font-semibold text-cyprus-900"
                >
                  Career Stage &amp; COT Level Bracket
                </label>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    selectedRateeDetection.isDetectedFromProfile
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {selectedRateeDetection.isDetectedFromProfile
                    ? `From Profile: ${selectedRateeDetection.matchedPositionLabel}`
                    : "Not set in profile — choose stage"}
                </span>
              </div>
              <select
                id="cot-bracket-select"
                value={bracketId}
                onChange={(e) => setBracketId(e.target.value as PMESCotBracketId)}
                className="w-full px-3 py-2.5 rounded-xl border border-sand-300 bg-white text-cyprus-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-cyprus-700"
              >
                {PMES_BRACKET_ORDER.map((id) => {
                  const b = COT_BRACKETS[id];
                  return (
                    <option key={b.id} value={b.id}>
                      {b.careerStageLabel} ({b.positionLabel} • .{b.indicatorSuffix} • Levels{" "}
                      {b.scaleMin}–{b.scaleMax})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Metadata Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="cot-teacher-select"
                className="block text-xs font-semibold text-cyprus-900 mb-1"
              >
                Teacher Observed (Ratee)
              </label>
              <select
                id="cot-teacher-select"
                value={teacherId}
                onChange={(e) => handleSelectTeacher(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-sand-300 bg-white text-cyprus-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-cyprus-700"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name} ({t.designation || t.department || t.role})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="cot-subject-select"
                className="block text-xs font-semibold text-cyprus-900 mb-1"
              >
                Learning Area / Subject
              </label>
              <select
                id="cot-subject-select"
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-sand-300 bg-white text-cyprus-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-cyprus-700"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.subject_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="cot-section-select"
                className="block text-xs font-semibold text-cyprus-900 mb-1"
              >
                Class Section
              </label>
              <select
                id="cot-section-select"
                value={sectionId}
                onChange={(e) => setSectionId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-sand-300 bg-white text-cyprus-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-cyprus-700"
              >
                {sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    Grade {sec.grade_level} - {sec.section_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cot-period-select"
                className="block text-xs font-semibold text-cyprus-900 mb-1"
              >
                Observation Cycle
              </label>
              <select
                id="cot-period-select"
                value={observationPeriod}
                onChange={(e) =>
                  setObservationPeriod(
                    e.target.value as "Observation 1" | "Observation 2" | "Observation 3"
                  )
                }
                className="w-full px-3 py-2.5 rounded-xl border border-sand-300 bg-white text-cyprus-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-cyprus-700"
              >
                <option value="Observation 1">
                  Observation 1 (Evaluative COT • Term 1 / Term 2)
                </option>
                <option value="Observation 2">
                  Observation 2 (Term 2 / Second Cycle)
                </option>
                <option value="Observation 3">
                  Observation 3 (Term 3 / Summative Cycle)
                </option>
              </select>
            </div>

            <div>
              <label
                htmlFor="cot-date-input"
                className="block text-xs font-semibold text-cyprus-900 mb-1"
              >
                Observation Date
              </label>
              <input
                id="cot-date-input"
                type="date"
                value={observationDate}
                onChange={(e) => setObservationDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-sand-300 bg-white text-cyprus-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-cyprus-700"
              />
            </div>
          </div>

          {/* Dynamic PMES COI Rating Matrix */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-cyprus-900">
                {activeCois.length} Classroom Observable Indicators (COIs) • Scale {bracket.scaleMin}–{bracket.scaleMax}
              </h3>
              <div className="flex items-center gap-2 text-xs font-bold">
                <span className="text-cyprus-900">
                  COT Mean: {calculatedAverage.toFixed(2)} / {bracket.scaleMax}.00
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[11px]">
                  PMES: {pmesConversion.pmesScore.toFixed(2)} ({pmesConversion.adjectival})
                </span>
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-sand-200 p-4 bg-sand-50/50">
              {activeCois.map((ind) => (
                <div
                  key={ind.code}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-sand-200/80 text-xs"
                >
                  <div className="max-w-xl">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-cyprus-900">{ind.title}</span>
                      {ind.isCoreRepeating && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-bold uppercase">
                          Repeating Core
                        </span>
                      )}
                      {ind.isContextSpecific && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[9px] font-bold uppercase">
                          Context-Specific
                        </span>
                      )}
                      {ind.isDualFunction && (
                        <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 text-[9px] font-bold uppercase">
                          COT + Mentoring MOV
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-sand-600 leading-tight block mt-0.5">
                      {ind.desc}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                    {scaleLevels.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => handleRatingChange(ind.code, lvl)}
                        className={`w-8 h-8 rounded-lg font-bold text-xs transition-all cursor-pointer ${
                          ratings[ind.code] === lvl
                            ? "bg-cyprus-900 text-white shadow-xs"
                            : "bg-sand-100 text-sand-700 hover:bg-sand-200 border border-sand-200"
                        }`}
                        title={bracket.levelLabels[lvl] || `Level ${lvl}`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Qualitative Feedback Blocks */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cot-strengths-textarea"
                className="block text-xs font-semibold text-cyprus-900 mb-1"
              >
                Commendable Strengths Observed
              </label>
              <textarea
                id="cot-strengths-textarea"
                rows={2}
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                placeholder="Highlight strong pedagogical practices, mastery of competencies, student engagement..."
                className="w-full px-3 py-2 rounded-xl border border-sand-300 bg-white text-cyprus-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-cyprus-700"
              />
            </div>

            <div>
              <label
                htmlFor="cot-improvements-textarea"
                className="block text-xs font-semibold text-cyprus-900 mb-1"
              >
                Areas for Instructional Growth
              </label>
              <textarea
                id="cot-improvements-textarea"
                rows={2}
                value={areasForImprovement}
                onChange={(e) => setAreasForImprovement(e.target.value)}
                placeholder="Suggest targeted mentoring, questioning techniques, or differentiated activities..."
                className="w-full px-3 py-2 rounded-xl border border-sand-300 bg-white text-cyprus-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-cyprus-700"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="cot-notes-textarea"
              className="block text-xs font-semibold text-cyprus-900 mb-1"
            >
              Post-Conference Agreement Notes
            </label>
            <textarea
              id="cot-notes-textarea"
              rows={2}
              value={postConferenceNotes}
              onChange={(e) => setPostConferenceNotes(e.target.value)}
              placeholder="Summary of developmental agreement between observer/rater and teacher..."
              className="w-full px-3 py-2 rounded-xl border border-sand-300 bg-white text-cyprus-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-cyprus-700"
            />
          </div>

          <div className="pt-4 border-t border-sand-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-sand-300 text-sand-800 hover:bg-sand-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-crimson-600 hover:bg-crimson-700 disabled:opacity-50 text-white shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <Award className="w-3.5 h-3.5" />
              <span>{isSubmitting ? "Recording Observation..." : "Submit COT Rating"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

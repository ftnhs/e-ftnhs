import React, { useState, useMemo, useEffect, useLayoutEffect, useRef } from "react";
import type {
  Profile,
  Section,
  TimeSlot,
  TimeSlotOverride,
  ScheduleEntry,
  TeacherSubjectLoad,
  AcademicTerm,
  SchoolSettings,
  TeacherVacantActivity,
} from "../../types";
import {
  resolveTimeSlotForSection,
  resolveScheduleEntryTime,
  getVisibleSlotsForSection,
  computeLoadPlottedStats,
  type CoordinatorshipAssignmentRef,
} from "../../services/timetableService";
import {
  ScheduleSignatories,
  resolveCoordinatorLevelForTeacher,
} from "./ScheduleSignatories";
import {
  DepEdDocumentHeader,
  DepEdDocumentFooter,
  PrintPageSizeStyle,
  PAPER_SIZE_CONFIG,
  formatScheduleTimeRange,
  buildMergedScheduleMatrix,
  type PaperSize,
} from "./DepEdPrintChrome";
import { Printer, Layers } from "lucide-react";

interface DepEdSF7PrintViewProps {
  teachers: Profile[];
  sections?: Section[];
  timeSlots: TimeSlot[];
  timeSlotOverrides?: TimeSlotOverride[];
  scheduleEntries: ScheduleEntry[];
  loads: TeacherSubjectLoad[];
  coordinatorships?: CoordinatorshipAssignmentRef[];
  vacantActivities?: TeacherVacantActivity[];
  activeTerm: AcademicTerm | null;
  schoolSettings: SchoolSettings | null;
  currentUserProfile?: Profile | null;
  canPrintAll?: boolean;
}

const ALL_TEACHERS_VALUE = "__ALL__";
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] as const;

function formatHours(mins: number): string {
  const hrs = mins / 60;
  return Number.isInteger(hrs) ? String(hrs) : hrs.toFixed(1);
}

function formatTeacherNameWithMiddleInitial(
  teacher: Pick<Profile, "first_name" | "middle_name" | "last_name" | "full_name">
): string {
  const first = teacher.first_name?.trim() || "";
  const middle = teacher.middle_name?.trim() || "";
  const last = teacher.last_name?.trim() || "";

  if (first && last) {
    const cleanedMiddle = middle.replace(/\./g, "").trim();
    const mi = cleanedMiddle ? `${cleanedMiddle.charAt(0).toUpperCase()}.` : "";
    return [first, mi, last].filter(Boolean).join(" ");
  }

  return teacher.full_name?.trim() || "—";
}

interface SingleTeacherSF7SheetProps {
  teacher: Profile;
  sections: Section[];
  timeSlots: TimeSlot[];
  timeSlotOverrides: TimeSlotOverride[];
  scheduleEntries: ScheduleEntry[];
  loads: TeacherSubjectLoad[];
  coordinatorships: CoordinatorshipAssignmentRef[];
  vacantActivities: TeacherVacantActivity[];
  activeTerm: AcademicTerm | null;
  schoolSettings: SchoolSettings | null;
  coordinatorOverride: "AUTO" | "JHS" | "SHS";
  paperSize: PaperSize;
  isLast: boolean;
}

const PAPER_HEIGHT_PX: Record<PaperSize, number> = {
  // Matches printable heights in PAPER_SIZE_CONFIG (@page margin: 0.45in 0.5in 0.2in 0.5in)
  folio: Math.round(12.3 * 96),
  a4: Math.round(11.0 * 96),
  letter: Math.round(10.3 * 96),
};

const SingleTeacherSF7Sheet: React.FC<SingleTeacherSF7SheetProps> = ({
  teacher,
  sections,
  timeSlots,
  timeSlotOverrides,
  scheduleEntries,
  loads,
  coordinatorships,
  vacantActivities,
  activeTerm,
  schoolSettings,
  coordinatorOverride,
  paperSize,
  isLast,
}) => {
  const paperConfig = PAPER_SIZE_CONFIG[paperSize];
  const contentRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  // 0 = exact original format (default); only stepped up if this teacher's sheet overflows 1 page
  const [scaleLevel, setScaleLevel] = useState<0 | 1 | 2 | 3>(0);

  const advisorySection = useMemo(
    () => sections.find((s) => s.adviser_id === teacher.id) || null,
    [sections, teacher.id]
  );

  const teacherLoads = useMemo(
    () => loads.filter((l) => l.teacher_id === teacher.id),
    [loads, teacher.id]
  );

  const teacherEntries = useMemo(
    () => scheduleEntries.filter((e) => e.teacher_id === teacher.id),
    [scheduleEntries, teacher.id]
  );

  const totalTeachingMinutes = useMemo(() => {
    return teacherLoads.reduce((sum, l) => {
      const stats = computeLoadPlottedStats(
        l.id,
        scheduleEntries,
        timeSlots,
        timeSlotOverrides,
        sections
      );
      const mins = stats.slotCount > 0 ? stats.plottedMinutes : l.teaching_minutes_weekly || 0;
      return sum + mins;
    }, 0);
  }, [teacherLoads, scheduleEntries, timeSlots, timeSlotOverrides, sections]);

  const teacherCoordinatorships = useMemo(
    () =>
      coordinatorships.filter(
        (c) => c.coordinator_id === teacher.id || c.co_coordinator_id === teacher.id
      ),
    [coordinatorships, teacher.id]
  );

  const teachingRelatedAssignments = useMemo(() => {
    const seen = new Set<string>();
    const items: string[] = [];
    const addUnique = (val?: string | null) => {
      const trimmed = val?.trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      items.push(trimmed);
    };

    // 1. Include all assigned coordinatorships from coordinatorship_units
    for (const coord of teacherCoordinatorships) {
      addUnique(coord.unit_name);
    }

    // 2. Include class advisership if not already noted
    if (advisorySection) {
      const adviserLabel = `Class Adviser ${advisorySection.grade_level}-${advisorySection.section_name}`;
      const alreadyMentioned = items.some((item) => item.toLowerCase().includes("class adviser"));
      const loadHasAdviser = teacherLoads.some((l) =>
        l.ancillary_description?.toLowerCase().includes("class adviser")
      );
      if (!alreadyMentioned && !loadHasAdviser) {
        addUnique(adviserLabel);
      }
    }

    // 3. Include any additional ancillary descriptions saved on teacher loads
    for (const l of teacherLoads) {
      if (l.ancillary_description?.trim()) {
        addUnique(l.ancillary_description.trim());
      }
    }

    return items;
  }, [teacherCoordinatorships, advisorySection, teacherLoads]);

  // Teaching-Related Assignments hours = 30 hours (1,800 mins) minus actual teaching loads
  const effectiveTeachingRelatedMinutes = useMemo(() => {
    if (teachingRelatedAssignments.length === 0) return 0;
    return Math.max(0, 1800 - totalTeachingMinutes);
  }, [teachingRelatedAssignments.length, totalTeachingMinutes]);

  const autoCoordinatorLevel = useMemo(
    () => resolveCoordinatorLevelForTeacher(teacher, teacherLoads, teacherEntries),
    [teacher, teacherLoads, teacherEntries]
  );

  const effectiveCoordinatorLevel =
    coordinatorOverride === "AUTO" ? autoCoordinatorLevel : coordinatorOverride;

  const teacherScopeSection = useMemo(() => {
    const distinctSectionIds = new Set(teacherEntries.map((e) => e.section_id));
    if (distinctSectionIds.size === 1) {
      const onlySectionId = Array.from(distinctSectionIds)[0];
      const matched =
        sections.find((s) => s.id === onlySectionId) ||
        teacherEntries[0]?.section ||
        null;
      if (matched) return matched;
    }
    return effectiveCoordinatorLevel === "SHS"
      ? { id: "__shs__", grade_level: 11 }
      : { id: "__jhs__", grade_level: 7 };
  }, [teacherEntries, sections, effectiveCoordinatorLevel]);

  const resolvedSlots = useMemo(
    () =>
      getVisibleSlotsForSection(
        timeSlots,
        timeSlotOverrides,
        teacherScopeSection,
        teacherEntries
      ),
    [timeSlots, timeSlotOverrides, teacherScopeSection, teacherEntries]
  );

  const mergedMatrix = useMemo(
    () =>
      buildMergedScheduleMatrix(
        resolvedSlots,
        teacherEntries,
        DAYS,
        (e) => `${e.subject_id}__${e.section_id}`
      ),
    [resolvedSlots, teacherEntries]
  );

  // Merge consecutive identical blank-period activities per day on the SF7 sheet
  const vacantActivityMatrix = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const act of vacantActivities) {
      if (act.teacher_id === teacher.id && act.activity_text.trim()) {
        byKey.set(`${act.day_of_week}::${act.time_slot_id}`, act.activity_text.trim());
      }
    }

    const result: Record<string, Record<string, { text: string; rowSpan: number; skip: boolean }>> = {};
    for (const slot of resolvedSlots) {
      result[slot.id] = {};
    }

    for (const day of DAYS) {
      let i = 0;
      while (i < resolvedSlots.length) {
        const slot = resolvedSlots[i]!;
        const teachCell = mergedMatrix[slot.id]?.[day];
        if (slot.slot_type !== "Academic" || !teachCell || teachCell.skip || teachCell.entries.length > 0) {
          i += 1;
          continue;
        }
        const text = byKey.get(`${day}::${slot.id}`);
        if (!text) {
          i += 1;
          continue;
        }
        let span = 1;
        while (i + span < resolvedSlots.length) {
          const nextSlot = resolvedSlots[i + span]!;
          const nextTeachCell = mergedMatrix[nextSlot.id]?.[day];
          if (
            nextSlot.slot_type !== "Academic" ||
            !nextTeachCell ||
            nextTeachCell.skip ||
            nextTeachCell.entries.length > 0
          ) {
            break;
          }
          const nextText = byKey.get(`${day}::${nextSlot.id}`);
          if (nextText !== text) break;
          span += 1;
        }
        result[slot.id]![day] = { text, rowSpan: span, skip: false };
        for (let k = 1; k < span; k += 1) {
          const skipSlot = resolvedSlots[i + k]!;
          result[skipSlot.id]![day] = { text, rowSpan: 1, skip: true };
        }
        i += span;
      }
    }

    return result;
  }, [vacantActivities, teacher.id, resolvedSlots, mergedMatrix]);

  const vacantKey = useMemo(
    () =>
      vacantActivities
        .filter((a) => a.teacher_id === teacher.id && a.activity_text.trim())
        .map((a) => `${a.day_of_week}:${a.time_slot_id}:${a.activity_text}`)
        .join("|"),
    [vacantActivities, teacher.id]
  );

  // Reset to original unadjusted format whenever the sheet's content or paper size changes
  useLayoutEffect(() => {
    setScaleLevel(0);
  }, [teacher.id, paperSize, resolvedSlots.length, teachingRelatedAssignments.length, vacantKey]);

  // Measure actual rendered height and apply the smallest adjustment only if it overflows 1 page
  useLayoutEffect(() => {
    const contentEl = contentRef.current;
    const footerEl = footerRef.current;
    if (!contentEl || !footerEl || scaleLevel >= 3) return;

    const maxPagePx = PAPER_HEIGHT_PX[paperSize];
    // Include small print safety buffer so Chrome print pagination never overlaps the footer
    const neededPx = contentEl.scrollHeight + footerEl.offsetHeight + 28;
    if (neededPx > maxPagePx) {
      setScaleLevel((prev) => (prev < 3 ? ((prev + 1) as 0 | 1 | 2 | 3) : prev));
    }
  }, [scaleLevel, paperSize, teacher.id, resolvedSlots.length, teachingRelatedAssignments.length, vacantKey]);

  // Scale 0 = exact original format; 1-3 = gentle progressive adjustments only if overflowing
  const headerCompact = scaleLevel === 3;
  const sigCompact = scaleLevel === 3;
  const footerCompact = scaleLevel === 3;

  const cellPadY =
    scaleLevel === 0
      ? paperConfig.isCompact
        ? "py-1"
        : "py-1.5"
      : scaleLevel === 1
        ? "py-[5px]"
        : scaleLevel === 2
          ? "py-[3.5px]"
          : "py-[2px]";
  const breakPadY =
    scaleLevel === 0 ? "py-1" : scaleLevel === 1 ? "py-[3.5px]" : scaleLevel === 2 ? "py-[2.5px]" : "py-[1.5px]";
  const cellPadX = scaleLevel <= 2 ? "px-1.5" : "px-1";
  const timeColWidth = scaleLevel <= 1 ? "w-[92px]" : scaleLevel === 2 ? "w-[86px]" : "w-[80px]";
  const gridTextCls =
    scaleLevel === 0
      ? "text-[10px]"
      : scaleLevel === 1
        ? "text-[9.5px]"
        : scaleLevel === 2
          ? "text-[9px]"
          : "text-[8px]";
  const subjTextCls =
    scaleLevel === 0
      ? "font-semibold text-[10px]"
      : scaleLevel === 1
        ? "font-semibold text-[9.5px] leading-tight"
        : scaleLevel === 2
          ? "font-semibold text-[9px] leading-[1.15]"
          : "font-semibold text-[8px] leading-[1.1]";
  const secTextCls =
    scaleLevel === 0
      ? "text-[9.5px] font-medium"
      : scaleLevel === 1
        ? "text-[9px] font-medium leading-tight"
        : scaleLevel === 2
          ? "text-[8.5px] font-medium leading-[1.15]"
          : "text-[7.5px] font-medium leading-[1.1]";
  const customTimeCls =
    scaleLevel === 0
      ? "text-[8.5px] font-medium text-slate-600 tabular-nums"
      : scaleLevel === 1
        ? "text-[8px] font-medium text-slate-600 tabular-nums leading-none"
        : "text-[7px] font-medium text-slate-600 tabular-nums leading-none";
  const vacantTextCls =
    scaleLevel === 0
      ? "text-[8.5px] italic text-slate-800 leading-snug px-0.5"
      : scaleLevel === 1
        ? "text-[8px] italic text-slate-800 leading-tight px-0.5"
        : scaleLevel === 2
          ? "text-[7.5px] italic text-slate-800 leading-[1.12] px-0.5"
          : "text-[6.5px] italic text-slate-800 leading-[1.08] px-0.5";
  const summaryTextCls =
    scaleLevel === 0
      ? "text-[10px]"
      : scaleLevel === 1
        ? "text-[9.5px] leading-tight"
        : scaleLevel === 2
          ? "text-[9px] leading-tight"
          : "text-[8px] leading-tight";
  const summaryPad =
    scaleLevel === 0
      ? "py-1 px-2"
      : scaleLevel === 1
        ? "py-[3.5px] px-2"
        : scaleLevel === 2
          ? "py-[3px] px-1.5"
          : "py-[2px] px-1.5";
  const titleCls =
    scaleLevel <= 1
      ? "text-center text-sm font-bold uppercase tracking-wide mt-2 mb-2.5 text-slate-900"
      : scaleLevel === 2
        ? "text-center text-[13px] font-bold uppercase tracking-wide mt-1.5 mb-2 text-slate-900"
        : "text-center text-xs font-bold uppercase tracking-wide mt-1 mb-1 text-slate-900";
  const infoBlockCls =
    scaleLevel <= 1
      ? "text-[10.5px] leading-tight space-y-0.5 mb-2.5 text-slate-900"
      : scaleLevel === 2
        ? "text-[10px] leading-tight space-y-0.5 mb-2 text-slate-900"
        : "text-[9px] leading-tight space-y-0.5 mb-1.5 text-slate-900";

  return (
    <div
      className={`bg-white text-slate-900 p-6 sm:p-8 rounded-2xl border border-sand-200 shadow-lg mx-auto flex flex-col justify-between mb-8 print:mb-0 ${paperConfig.previewMaxWidth} ${paperConfig.pageHeightClass} print:border-none print:shadow-none print:rounded-none print:p-0 print:w-full print:max-w-none print:break-inside-avoid ${
        !isLast ? "print:break-after-page" : ""
      }`}
    >
      <div ref={contentRef} className="min-h-0">
        <DepEdDocumentHeader
          schoolSettings={schoolSettings}
          activeTerm={activeTerm}
          compact={headerCompact}
        />

        <h1 className={titleCls}>SECONDARY PROGRAM OF TEACHERS</h1>

        <div className={infoBlockCls}>
          <div className="flex gap-2">
            <span className="w-16 font-semibold shrink-0">Teacher:</span>
            <span className="font-bold uppercase">
              {formatTeacherNameWithMiddleInitial(teacher)}
            </span>
          </div>
          <div className="flex gap-2">
            <span className="w-16 font-semibold shrink-0">Degree:</span>
            <span className="uppercase">
              {teacher.degree_course || "BACHELOR OF SECONDARY EDUCATION"}
            </span>
          </div>
          <div className="flex gap-2">
            <span className="w-16 font-semibold shrink-0">Major:</span>
            <span className="uppercase">{teacher.major_specialization || "—"}</span>
          </div>
          {advisorySection && (
            <div className="flex gap-2">
              <span className="w-16 font-semibold shrink-0">Adviser:</span>
              <span className="font-semibold uppercase">
                GRADE {advisorySection.grade_level} - {advisorySection.section_name}
              </span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto print:overflow-visible">
          <table className={`w-full table-fixed border-collapse border border-slate-900 ${gridTextCls} text-slate-900`}>
            <thead>
              <tr className="bg-slate-100 font-bold uppercase text-center">
                <th className={`border border-slate-900 ${breakPadY} ${cellPadX} ${timeColWidth}`}>TIME</th>
                {DAYS.map((day) => (
                  <th key={day} className={`border border-slate-900 ${breakPadY} ${cellPadX}`}>
                    {day.toUpperCase()}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {resolvedSlots.map((slot) => {
                if (slot.slot_type !== "Academic") {
                  const breakLabel =
                    slot.slot_type === "Flag Ceremony"
                      ? "FLAG CEREMONY"
                      : slot.slot_type === "Lunch"
                        ? "LUNCH BREAK"
                        : slot.slot_label.toUpperCase();

                  return (
                    <tr key={slot.id} className="bg-slate-50 font-semibold text-center">
                      <td className={`border border-slate-900 ${breakPadY} ${cellPadX} text-center whitespace-nowrap tabular-nums`}>
                        {formatScheduleTimeRange(slot.start_time, slot.end_time)}
                      </td>
                      <td colSpan={5} className={`border border-slate-900 ${breakPadY} px-2 tracking-wide`}>
                        {breakLabel}
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr key={slot.id}>
                    <td
                      className={`border border-slate-900 ${cellPadY} ${cellPadX} text-center font-medium whitespace-nowrap tabular-nums align-middle`}
                    >
                      {formatScheduleTimeRange(slot.start_time, slot.end_time)}
                    </td>

                    {DAYS.map((day) => {
                      const cell = mergedMatrix[slot.id]?.[day];
                      if (!cell || cell.skip) return null;
                      const vacantCell =
                        cell.entries.length === 0 ? vacantActivityMatrix[slot.id]?.[day] : undefined;
                      if (vacantCell?.skip) return null;

                      return (
                        <td
                          key={day}
                          rowSpan={cell.entries.length > 0 ? cell.rowSpan : vacantCell?.rowSpan || 1}
                          className={`border border-slate-900 ${cellPadY} ${cellPadX} text-center align-middle leading-tight`}
                        >
                          {cell.entries.length > 0 ? (
                            <div className={scaleLevel === 0 ? "space-y-1" : "space-y-0.5"}>
                              {cell.entries.map((entryItem, entryIdx) => {
                                const entrySlot = resolveTimeSlotForSection(
                                  slot,
                                  timeSlotOverrides,
                                  entryItem.section
                                );
                                const entryTime = resolveScheduleEntryTime(
                                  entryItem,
                                  timeSlots,
                                  timeSlotOverrides,
                                  sections
                                );
                                const effectiveStart = entryTime.is_custom_time
                                  ? entryTime.start_time
                                  : entrySlot.start_time;
                                const effectiveEnd = entryTime.is_custom_time
                                  ? entryTime.end_time
                                  : entrySlot.end_time;
                                const entryDiffersFromRow =
                                  cell.entries.length > 1 ||
                                  effectiveStart.slice(0, 5) !== slot.start_time.slice(0, 5) ||
                                  effectiveEnd.slice(0, 5) !== slot.end_time.slice(0, 5);

                                return (
                                  <div
                                    key={entryItem.id}
                                    className={
                                      entryIdx > 0
                                        ? scaleLevel === 0
                                          ? "pt-1 border-t border-slate-300 space-y-0.5"
                                          : "pt-0.5 border-t border-slate-300 space-y-0.5"
                                        : "space-y-0.5"
                                    }
                                  >
                                    <div className={subjTextCls}>
                                      {entryItem.subject?.subject_name}
                                    </div>
                                    <div className={secTextCls}>
                                      {entryItem.section?.grade_level} -{" "}
                                      {entryItem.section?.section_name}
                                    </div>
                                    {entryDiffersFromRow && (
                                      <div className={customTimeCls}>
                                        ({formatScheduleTimeRange(effectiveStart, effectiveEnd)})
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : vacantCell ? (
                            <div className={vacantTextCls}>
                              {vacantCell.text}
                            </div>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <table className={`w-full border-collapse border border-slate-900 border-t-0 ${summaryTextCls} text-slate-900`}>
          <tbody>
            <tr>
              <td className={`border border-slate-900 border-t-0 ${summaryPad} font-semibold w-[28%] align-top`}>
                Teaching-Related Assignments
              </td>
              <td className={`border border-slate-900 border-t-0 ${summaryPad} w-[47%] align-top`}>
                {teachingRelatedAssignments.length > 0 ? (
                  <div className="space-y-0.5">
                    {teachingRelatedAssignments.map((desc, idx) => (
                      <div key={idx}>{desc}</div>
                    ))}
                  </div>
                ) : (
                  <span className="text-slate-500">None</span>
                )}
              </td>
              <td className={`border border-slate-900 border-t-0 ${summaryPad} text-center font-semibold w-[25%] align-middle`}>
                {formatHours(effectiveTeachingRelatedMinutes)} hours per week
              </td>
            </tr>
            <tr>
              <td className={`border border-slate-900 ${summaryPad} font-semibold`}>
                Number of Actual Teaching Loads
              </td>
              <td className={`border border-slate-900 ${summaryPad} text-center`}>
                {formatHours(totalTeachingMinutes / 5)} hours per day x 5
              </td>
              <td className={`border border-slate-900 ${summaryPad} text-center font-semibold`}>
                {formatHours(totalTeachingMinutes)} hours per week
              </td>
            </tr>
            <tr>
              <td colSpan={2} className={`border border-slate-900 ${summaryPad} font-bold`}>
                Total Number of Actual teaching and/or equivalent teaching related activities and
                duties
              </td>
              <td className={`border border-slate-900 ${summaryPad} text-center font-bold`}>
                {formatHours(totalTeachingMinutes + effectiveTeachingRelatedMinutes)} hours per week
              </td>
            </tr>
          </tbody>
        </table>

        <ScheduleSignatories
          schoolSettings={schoolSettings}
          level={effectiveCoordinatorLevel}
          compact={sigCompact}
        />
      </div>

      <div ref={footerRef} className={footerCompact ? "mt-auto pt-1.5 shrink-0" : "mt-auto pt-3 shrink-0"}>
        <DepEdDocumentFooter schoolSettings={schoolSettings} compact={footerCompact} />
      </div>
    </div>
  );
};

export const DepEdSF7PrintView: React.FC<DepEdSF7PrintViewProps> = ({
  teachers,
  sections = [],
  timeSlots,
  timeSlotOverrides = [],
  scheduleEntries,
  loads,
  coordinatorships = [],
  vacantActivities = [],
  activeTerm,
  schoolSettings,
  currentUserProfile,
  canPrintAll = false,
}) => {
  const scopedTeachers = useMemo(() => {
    if (canPrintAll) return teachers;
    if (!currentUserProfile?.id) return [];
    const matched = teachers.filter((t) => t.id === currentUserProfile.id);
    return matched.length > 0 ? matched : [currentUserProfile];
  }, [canPrintAll, teachers, currentUserProfile]);

  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(
    () => scopedTeachers[0]?.id || ""
  );
  const [coordinatorOverride, setCoordinatorOverride] = useState<"AUTO" | "JHS" | "SHS">("AUTO");
  const [paperSize, setPaperSize] = useState<PaperSize>("folio");

  useEffect(() => {
    if (!canPrintAll) {
      const ownId = scopedTeachers[0]?.id || "";
      if (selectedTeacherId !== ownId) {
        setSelectedTeacherId(ownId);
      }
      return;
    }

    if (
      selectedTeacherId !== ALL_TEACHERS_VALUE &&
      !scopedTeachers.some((t) => t.id === selectedTeacherId)
    ) {
      setSelectedTeacherId(scopedTeachers[0]?.id || "");
    }
  }, [canPrintAll, scopedTeachers, selectedTeacherId]);

  const teachersToRender = useMemo(() => {
    if (canPrintAll && selectedTeacherId === ALL_TEACHERS_VALUE) {
      return scopedTeachers;
    }
    const found = scopedTeachers.find((t) => t.id === selectedTeacherId);
    return found ? [found] : scopedTeachers[0] ? [scopedTeachers[0]] : [];
  }, [canPrintAll, scopedTeachers, selectedTeacherId]);

  const singleSelectedTeacher = teachersToRender.length === 1 ? teachersToRender[0] : null;
  const singleAutoCoordinatorLevel = useMemo(() => {
    if (!singleSelectedTeacher) return "JHS";
    const tLoads = loads.filter((l) => l.teacher_id === singleSelectedTeacher.id);
    const tEntries = scheduleEntries.filter((e) => e.teacher_id === singleSelectedTeacher.id);
    return resolveCoordinatorLevelForTeacher(singleSelectedTeacher, tLoads, tEntries);
  }, [singleSelectedTeacher, loads, scheduleEntries]);

  const handlePrint = () => {
    window.print();
  };

  const handleSelectAllAndPrint = () => {
    setSelectedTeacherId(ALL_TEACHERS_VALUE);
    setTimeout(() => {
      window.print();
    }, 80);
  };

  return (
    <div className="space-y-6 print:space-y-0">
      <PrintPageSizeStyle paperSize={paperSize} />

      {/* 1. Selector & Print Action Bar (Hidden in Print) */}
      <div className="print:hidden bg-white p-4 sm:p-5 rounded-2xl border border-sand-200 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 transition-colors">
        <div className="flex flex-wrap items-center gap-3">
          {canPrintAll ? (
            <div className="flex items-center gap-2">
              <label
                htmlFor="sf7-teacher-select"
                className="text-xs font-semibold text-sand-700 shrink-0"
              >
                Select Faculty Member:
              </label>
              <select
                id="sf7-teacher-select"
                value={selectedTeacherId}
                onChange={(e) => {
                  setSelectedTeacherId(e.target.value);
                  setCoordinatorOverride("AUTO");
                }}
                className="py-1.5 px-3 rounded-xl border border-sand-300 bg-sand-50 text-xs font-medium text-cyprus-900 focus-visible:ring-2 focus-visible:ring-[#0F3D2E] cursor-pointer min-w-[200px] max-w-full sm:max-w-[300px]"
              >
                <option value={ALL_TEACHERS_VALUE}>
                  All Faculty Members (Print All • {scopedTeachers.length})
                </option>
                {scopedTeachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#E6EFEA] border border-[#B8CEC5] text-xs font-bold text-[#0F3D2E]">
              <span>My DepEd SF7: {scopedTeachers[0]?.full_name || "Teacher"}</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <label htmlFor="sf7-coord-select" className="text-xs font-semibold text-sand-700 shrink-0">
              Prepared by:
            </label>
            <select
              id="sf7-coord-select"
              value={coordinatorOverride}
              onChange={(e) => setCoordinatorOverride(e.target.value as "AUTO" | "JHS" | "SHS")}
              className="py-1.5 px-2.5 rounded-xl border border-sand-300 bg-sand-50 text-xs font-medium text-cyprus-900 cursor-pointer"
            >
              <option value="AUTO">
                Auto ({selectedTeacherId === ALL_TEACHERS_VALUE ? "Per Teacher" : `${singleAutoCoordinatorLevel} Coordinator`})
              </option>
              <option value="JHS">JHS Coordinator</option>
              <option value="SHS">SHS Coordinator</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="sf7-paper-select" className="text-xs font-semibold text-sand-700 shrink-0">
              Paper Size:
            </label>
            <select
              id="sf7-paper-select"
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as PaperSize)}
              className="py-1.5 px-2.5 rounded-xl border border-sand-300 bg-sand-50 text-xs font-medium text-cyprus-900 cursor-pointer"
            >
              {(
                Object.entries(PAPER_SIZE_CONFIG) as Array<
                  [PaperSize, (typeof PAPER_SIZE_CONFIG)[PaperSize]]
                >
              ).map(
                ([key, cfg]) => (
                  <option key={key} value={key}>
                    {cfg.label}
                  </option>
                )
              )}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {canPrintAll && selectedTeacherId !== ALL_TEACHERS_VALUE && scopedTeachers.length > 1 && (
            <button
              type="button"
              onClick={handleSelectAllAndPrint}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#FAF8F5] border border-[#B8CEC5] text-[#0F3D2E] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span>Print All ({scopedTeachers.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={handlePrint}
            disabled={teachersToRender.length === 0}
            className="px-5 py-2.5 rounded-xl bg-[#0F3D2E] hover:bg-[#0A2E22] disabled:opacity-50 text-white text-xs font-semibold shadow-xs flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>
              {canPrintAll && selectedTeacherId === ALL_TEACHERS_VALUE
                ? `Print All SF7s (${teachersToRender.length})`
                : canPrintAll
                  ? "Print Official DepEd SF7"
                  : "Print My DepEd SF7"}
            </span>
          </button>
        </div>
      </div>

      {/* 2. Official Printable SF7 Document Canvases */}
      {teachersToRender.length === 0 ? (
        <div className="p-10 text-center bg-white rounded-2xl border border-sand-200 text-xs text-sand-600">
          No teaching schedule record found for your profile in this term.
        </div>
      ) : (
        <div>
          {teachersToRender.map((teacher, idx) => (
            <SingleTeacherSF7Sheet
              key={teacher.id}
              teacher={teacher}
              sections={sections}
              timeSlots={timeSlots}
              timeSlotOverrides={timeSlotOverrides}
              scheduleEntries={scheduleEntries}
              loads={loads}
              coordinatorships={coordinatorships}
              vacantActivities={vacantActivities}
              activeTerm={activeTerm}
              schoolSettings={schoolSettings}
              coordinatorOverride={coordinatorOverride}
              paperSize={paperSize}
              isLast={idx === teachersToRender.length - 1}
            />
          ))}
        </div>
      )}
    </div>
  );
};

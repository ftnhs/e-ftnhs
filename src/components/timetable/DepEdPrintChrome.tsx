import React from "react";
import type { AcademicTerm, DayOfWeek, ScheduleEntry, SchoolSettings, TimeSlot } from "../../types";

function to12HourShort(timeStr: string): string {
  const parts = timeStr.split(":");
  const h = parseInt(parts[0] || "0", 10);
  const m = parts[1] || "00";
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${m}`;
}

export function formatScheduleTimeRange(startTime: string, endTime: string): string {
  return `${to12HourShort(startTime)} – ${to12HourShort(endTime)}`;
}

export interface MergedSlotCell {
  entry: ScheduleEntry | undefined;
  entries: ScheduleEntry[];
  rowSpan: number;
  skip: boolean;
}

export type PaperSize = "folio" | "a4" | "letter";

export const PAPER_SIZE_CONFIG: Record<
  PaperSize,
  {
    label: string;
    cssSize: string;
    previewMaxWidth: string;
    pageHeightClass: string;
    isCompact: boolean;
  }
> = {
  folio: {
    label: 'Long / Folio (8.5" × 13")',
    cssSize: "8.5in 13in",
    previewMaxWidth: "max-w-[8.5in]",
    pageHeightClass: "min-h-[12.3in] print:h-[12.3in] print:min-h-[12.3in]",
    isCompact: false,
  },
  a4: {
    label: 'A4 (8.27" × 11.69")',
    cssSize: "8.27in 11.69in",
    previewMaxWidth: "max-w-[8.27in]",
    pageHeightClass: "min-h-[11in] print:h-[11in] print:min-h-[11in]",
    isCompact: true,
  },
  letter: {
    label: 'Short / Letter (8.5" × 11")',
    cssSize: "8.5in 11in",
    previewMaxWidth: "max-w-[8.5in]",
    pageHeightClass: "min-h-[10.3in] print:h-[10.3in] print:min-h-[10.3in]",
    isCompact: true,
  },
};

export const PrintPageSizeStyle: React.FC<{ paperSize: PaperSize }> = ({ paperSize }) => {
  const { cssSize } = PAPER_SIZE_CONFIG[paperSize];
  return (
    <style>{`@media print { @page { size: ${cssSize}; margin: 0.45in 0.5in 0.2in 0.5in; } }`}</style>
  );
};

/**
 * Computes vertical rowSpan merges for consecutive academic slots that share
 * the exact same subject + section + teacher assignment on a given weekday.
 */
export function buildMergedScheduleMatrix(
  timeSlots: TimeSlot[],
  entries: ScheduleEntry[],
  days: readonly DayOfWeek[],
  matchKey: (entry: ScheduleEntry) => string
): Record<string, Record<DayOfWeek, MergedSlotCell>> {
  const matrix: Record<string, Record<DayOfWeek, MergedSlotCell>> = {};

  for (const slot of timeSlots) {
    matrix[slot.id] = {} as Record<DayOfWeek, MergedSlotCell>;
    for (const day of days) {
      const slotEntries =
        slot.slot_type === "Academic"
          ? entries
              .filter((e) => e.time_slot_id === slot.id && e.day_of_week === day)
              .sort((a, b) =>
                (a.custom_start_time || slot.start_time).localeCompare(
                  b.custom_start_time || slot.start_time
                )
              )
          : [];
      matrix[slot.id]![day] = {
        entry: slotEntries[0],
        entries: slotEntries,
        rowSpan: 1,
        skip: false,
      };
    }
  }

  for (const day of days) {
    let i = 0;
    while (i < timeSlots.length) {
      const slot = timeSlots[i]!;
      const cell = matrix[slot.id]![day]!;
      if (
        slot.slot_type !== "Academic" ||
        cell.entries.length !== 1 ||
        !cell.entry ||
        cell.entry.custom_start_time
      ) {
        i += 1;
        continue;
      }

      const key = matchKey(cell.entry);
      let span = 1;
      while (i + span < timeSlots.length) {
        const nextSlot = timeSlots[i + span]!;
        const nextCell = matrix[nextSlot.id]![day]!;
        if (
          nextSlot.slot_type === "Academic" &&
          nextCell.entries.length === 1 &&
          nextCell.entry &&
          !nextCell.entry.custom_start_time &&
          matchKey(nextCell.entry) === key
        ) {
          nextCell.skip = true;
          span += 1;
        } else {
          break;
        }
      }
      cell.rowSpan = span;
      i += span;
    }
  }

  return matrix;
}

interface DepEdPrintChromeProps {
  schoolSettings: SchoolSettings | null;
  activeTerm: AcademicTerm | null;
  compact?: boolean;
}

export const DepEdDocumentHeader: React.FC<DepEdPrintChromeProps> = ({
  schoolSettings,
  activeTerm,
  compact = false,
}) => {
  const sy = activeTerm?.school_year
    ? activeTerm.school_year.replace("-", " - ")
    : "2026 - 2027";

  return (
    <div className={compact ? "space-y-0.5 shrink-0" : "space-y-1 shrink-0"}>
      <div className={compact ? "text-center leading-tight" : "text-center space-y-0.5 leading-tight"}>
        <img
          src="/images/Official%20Logos/Deped_Seal.png"
          alt="Department of Education Official Seal"
          className={
            compact
              ? "w-9 h-9 mx-auto object-contain mb-0.5"
              : "w-11 h-11 mx-auto object-contain mb-0.5"
          }
        />
        <p className={compact ? "text-[9.5px] font-serif tracking-wide text-slate-900" : "text-[11px] font-serif tracking-wide text-slate-900"}>
          Republic of the Philippines
        </p>
        <p className={compact ? "text-[13px] font-serif font-bold text-slate-900" : "text-[15px] font-serif font-bold text-slate-900"}>
          Department of Education
        </p>
        <p className={compact ? "text-[8.5px] font-serif uppercase tracking-wider text-slate-900" : "text-[10px] font-serif uppercase tracking-wider text-slate-900"}>
          {schoolSettings?.region || "Region VII – CENTRAL VISAYAS"}
        </p>
        <p className={compact ? "text-[8.5px] font-bold uppercase tracking-wide text-slate-900" : "text-[10px] font-bold uppercase tracking-wide text-slate-900"}>
          {schoolSettings?.division || "SCHOOLS DIVISION OF BOHOL"}
        </p>
      </div>

      <div className={compact ? "border-t-2 border-slate-900 pt-0.5 text-right" : "border-t-2 border-slate-900 pt-1 text-right"}>
        <span className={compact ? "text-[9.5px] font-serif font-semibold text-slate-900" : "text-[11px] font-serif font-semibold text-slate-900"}>
          School Year: {sy}
        </span>
      </div>
    </div>
  );
};

export const DepEdDocumentFooter: React.FC<{
  schoolSettings: SchoolSettings | null;
  compact?: boolean;
}> = ({ schoolSettings, compact = false }) => {
  return (
    <div
      className={
        compact
          ? "mt-2 pt-1.5 border-t-2 border-slate-900 flex items-center justify-start gap-2 text-left shrink-0"
          : "mt-4 pt-2 border-t-2 border-slate-900 flex items-center justify-start gap-2 text-left shrink-0"
      }
    >
      <img
        src="/images/Official%20Logos/Region7_logo.png"
        alt="DepEd Region VII Central Visayas Logo"
        className={compact ? "w-8 h-8 object-contain shrink-0" : "w-10 h-10 object-contain shrink-0"}
      />
      <img
        src="/images/Official%20Logos/sdoBohol_logo.png"
        alt="Schools Division of Bohol Logo"
        className={compact ? "w-8 h-8 object-contain shrink-0" : "w-10 h-10 object-contain shrink-0"}
      />
      <img
        src="/images/Official%20Logos/Fermin_logo.png"
        alt="Fermin Tayabas National High School Logo"
        className={compact ? "w-8 h-8 object-contain shrink-0" : "w-10 h-10 object-contain shrink-0"}
      />
      <div className={compact ? "text-[8.5px] leading-tight text-slate-900 font-serif pl-1 text-left" : "text-[9.5px] leading-tight text-slate-900 font-serif pl-1 text-left"}>
        <div className="font-bold uppercase tracking-wide">
          {schoolSettings?.school_name || "FERMIN TAYABAS NATIONAL HIGH SCHOOL"}
        </div>
        <div>
          Barangay {schoolSettings?.address || "Cabayugan, Calape, 6328 Bohol"}
        </div>
        <div>Contact No.: 0976-116-2786</div>
      </div>
    </div>
  );
};

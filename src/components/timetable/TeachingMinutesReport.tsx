import React, { useMemo, useState } from "react";
import type { AcademicTerm, SchoolSettings, TeacherLoadingSummary } from "../../types";
import { sanitizeSpreadsheetValue } from "../../services/fileSanitizer";
import { DepEdDocumentFooter, DepEdDocumentHeader } from "./DepEdPrintChrome";
import {
  ArrowDownUp,
  BarChart3,
  Download,
  Printer,
  TrendingDown,
  TrendingUp,
  Scale,
  Users,
} from "lucide-react";

interface TeachingMinutesReportProps {
  summaries: TeacherLoadingSummary[];
  activeTerm: AcademicTerm | null;
  schoolSettings: SchoolSettings | null;
}

type SortMode = "desc" | "asc" | "name";
type ScopeMode = "all" | "active";
type LoadMetricBasis = "combined" | "teaching";

const MAGNA_CARTA_WEEKLY_MAX = 1800;

function formatHrs(mins: number): string {
  const hrs = mins / 60;
  return Number.isInteger(hrs) ? `${hrs} hrs` : `${hrs.toFixed(1)} hrs`;
}

function formatSignedDiff(diffMins: number): string {
  const rounded = Math.round(diffMins);
  if (rounded === 0) return "0 mins (Avg)";
  const sign = rounded > 0 ? "+" : "-";
  const abs = Math.abs(rounded);
  const hrs = abs / 60;
  const hrsStr = Number.isInteger(hrs) ? `${hrs}h` : `${hrs.toFixed(1)}h`;
  return `${sign}${abs.toLocaleString()} mins (${sign}${hrsStr})`;
}

export const TeachingMinutesReport: React.FC<TeachingMinutesReportProps> = ({
  summaries,
  activeTerm,
  schoolSettings,
}) => {
  const [selectedDepartment, setSelectedDepartment] = useState<string>("All");
  const [scopeMode, setScopeMode] = useState<ScopeMode>("all");
  const [sortMode, setSortMode] = useState<SortMode>("desc");
  const [metricBasis, setMetricBasis] = useState<LoadMetricBasis>("combined");

  const getMetricMinutes = (s: TeacherLoadingSummary): number =>
    metricBasis === "combined" ? s.total_combined_minutes : s.total_teaching_minutes;

  const departments = useMemo(() => {
    const set = new Set<string>();
    summaries.forEach((s) => {
      if (s.department) set.add(s.department);
    });
    return ["All", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [summaries]);

  const scopedSummaries = useMemo(() => {
    return summaries.filter((s) => {
      const activeMins =
        metricBasis === "combined" ? s.total_combined_minutes : s.total_teaching_minutes;
      if (selectedDepartment !== "All" && s.department !== selectedDepartment) return false;
      if (scopeMode === "active" && activeMins <= 0 && s.loads.length === 0) {
        return false;
      }
      return true;
    });
  }, [summaries, selectedDepartment, scopeMode, metricBasis]);

  const analytics = useMemo(() => {
    const metricOf = (s: TeacherLoadingSummary) =>
      metricBasis === "combined" ? s.total_combined_minutes : s.total_teaching_minutes;

    const activeTeachers = scopedSummaries.filter((s) => metricOf(s) > 0);
    const totalMins = activeTeachers.reduce((sum, s) => sum + metricOf(s), 0);
    const avgMinutes = activeTeachers.length > 0 ? totalMins / activeTeachers.length : 0;

    const sortedByMins = [...activeTeachers].sort((a, b) => metricOf(b) - metricOf(a));
    const highest = sortedByMins[0] || null;
    const lowestActive = sortedByMins[sortedByMins.length - 1] || null;
    const spreadMinutes =
      highest && lowestActive ? metricOf(highest) - metricOf(lowestActive) : 0;

    const maxBarScale = Math.max(
      MAGNA_CARTA_WEEKLY_MAX,
      highest ? metricOf(highest) : 0
    );

    const overloadCount = scopedSummaries.filter((s) => metricOf(s) > MAGNA_CARTA_WEEKLY_MAX).length;
    const balancedCount = scopedSummaries.filter((s) => {
      const m = metricOf(s);
      return m >= 900 && m <= MAGNA_CARTA_WEEKLY_MAX;
    }).length;
    const lightCount = scopedSummaries.filter((s) => {
      const m = metricOf(s);
      return m > 0 && m < 900;
    }).length;
    const unloadedCount = scopedSummaries.filter((s) => metricOf(s) === 0).length;

    return {
      activeCount: activeTeachers.length,
      avgMinutes,
      highest,
      lowestActive,
      spreadMinutes,
      maxBarScale,
      overloadCount,
      balancedCount,
      lightCount,
      unloadedCount,
    };
  }, [scopedSummaries, metricBasis]);

  const sortedRows = useMemo(() => {
    const metricOf = (s: TeacherLoadingSummary) =>
      metricBasis === "combined" ? s.total_combined_minutes : s.total_teaching_minutes;
    const copy = [...scopedSummaries];
    if (sortMode === "desc") {
      return copy.sort((a, b) => metricOf(b) - metricOf(a) || a.full_name.localeCompare(b.full_name));
    }
    if (sortMode === "asc") {
      return copy.sort((a, b) => metricOf(a) - metricOf(b) || a.full_name.localeCompare(b.full_name));
    }
    return copy.sort((a, b) => a.full_name.localeCompare(b.full_name));
  }, [scopedSummaries, sortMode, metricBasis]);

  const handleExportCsv = () => {
    const headers = [
      "Rank",
      "Faculty Member",
      "Designation",
      "Department",
      "Assigned Classes",
      "Distinct Sections",
      "Basis Used",
      "Active Weekly Minutes",
      "Direct Teaching Minutes",
      "Advisory / Ancillary Minutes",
      "Total Combined Minutes",
      "Weekly Hours",
      "Daily Average Minutes",
      "Difference vs School Avg (Mins)",
      "Advisory / Ancillary Duties",
      "Load Status",
    ];

    const rows = sortedRows.map((s, idx) => {
      const distinctSections = new Set(s.loads.map((l) => l.section_id)).size;
      const metricMins = getMetricMinutes(s);
      const diffAvg = Math.round(metricMins - analytics.avgMinutes);
      const ancillaryDuties = Array.from(
        new Set(
          s.loads
            .map((l) => l.ancillary_description?.trim())
            .filter((v): v is string => Boolean(v))
        )
      ).join("; ");
      const status =
        metricMins === 0
          ? "No Load"
          : s.total_teaching_minutes > MAGNA_CARTA_WEEKLY_MAX
            ? "Overload (>6h/day teaching)"
            : metricBasis === "combined" && metricMins > MAGNA_CARTA_WEEKLY_MAX
              ? "Full Load w/ Advisory (>1,800m combined)"
              : metricMins >= 1500
                ? "Near Limit"
                : metricMins >= 900
                  ? "Balanced"
                  : "Light Load";

      return [
        idx + 1,
        s.full_name,
        s.designation,
        s.department,
        s.loads.length,
        distinctSections,
        metricBasis === "combined" ? "Combined (Teaching + Advisory/Ancillary)" : "Direct Teaching Only",
        metricMins,
        s.total_teaching_minutes,
        s.total_ancillary_minutes,
        s.total_combined_minutes,
        (metricMins / 60).toFixed(2),
        Math.round(metricMins / 5),
        diffAvg,
        ancillaryDuties || "None",
        status,
      ].map((cell) => {
        const clean = sanitizeSpreadsheetValue(cell).replace(/"/g, '""');
        return `"${clean}"`;
      });
    });

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const termTag = activeTerm
      ? `SY${activeTerm.school_year}_Term${activeTerm.term_number}`
      : "CurrentTerm";
    link.href = url;
    link.download = `FTNHS_Teaching_Minutes_Report_${termTag}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const termLabel = activeTerm
    ? `SY ${activeTerm.school_year} • Term ${activeTerm.term_number}`
    : "Current Academic Term";

  const avgMarkerPercent = Math.min(
    100,
    Math.max(0, (analytics.avgMinutes / analytics.maxBarScale) * 100)
  );
  const ceilingMarkerPercent = Math.min(
    100,
    Math.max(0, (MAGNA_CARTA_WEEKLY_MAX / analytics.maxBarScale) * 100)
  );

  return (
    <div className="space-y-5 print:space-y-3">
      {/* Official Print Header (shown only when printing) */}
      <div className="hidden print:block space-y-2 mb-3">
        <DepEdDocumentHeader schoolSettings={schoolSettings} activeTerm={activeTerm} />
        <div className="text-center pt-1">
          <h1 className="text-sm font-bold uppercase tracking-wide text-slate-900">
            FACULTY TEACHING MINUTES COMPARISON REPORT
          </h1>
          <p className="text-[11px] text-slate-700">
            {termLabel} • {selectedDepartment === "All" ? "All Departments" : selectedDepartment} •{" "}
            {metricBasis === "combined"
              ? "Including Advisory & Ancillary Loads"
              : "Direct Teaching Loads Only"}
          </p>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="print:hidden bg-white p-4 sm:p-5 rounded-2xl border border-sand-200 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="report-dept-filter" className="text-xs font-semibold text-sand-700">
              Department:
            </label>
            <select
              id="report-dept-filter"
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
              className="py-2 px-3 rounded-xl border border-sand-300 bg-sand-50 text-xs font-medium text-cyprus-900 cursor-pointer"
            >
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-sand-100 border border-sand-200">
            <button
              type="button"
              onClick={() => setMetricBasis("combined")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                metricBasis === "combined"
                  ? "bg-[#0F3D2E] text-white"
                  : "text-sand-700 hover:text-cyprus-900"
              }`}
            >
              Incl. Advisory / Ancillary
            </button>
            <button
              type="button"
              onClick={() => setMetricBasis("teaching")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                metricBasis === "teaching"
                  ? "bg-[#0F3D2E] text-white"
                  : "text-sand-700 hover:text-cyprus-900"
              }`}
            >
              Direct Teaching Only
            </button>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-sand-100 border border-sand-200">
            <button
              type="button"
              onClick={() => setScopeMode("all")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                scopeMode === "all"
                  ? "bg-[#0F3D2E] text-white"
                  : "text-sand-700 hover:text-cyprus-900"
              }`}
            >
              All Faculty ({summaries.length})
            </button>
            <button
              type="button"
              onClick={() => setScopeMode("active")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                scopeMode === "active"
                  ? "bg-[#0F3D2E] text-white"
                  : "text-sand-700 hover:text-cyprus-900"
              }`}
            >
              With Loads Only
            </button>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="report-sort-select"
              className="text-xs font-semibold text-sand-700 inline-flex items-center gap-1"
            >
              <ArrowDownUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sort:</span>
            </label>
            <select
              id="report-sort-select"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="py-2 px-3 rounded-xl border border-sand-300 bg-sand-50 text-xs font-medium text-cyprus-900 cursor-pointer"
            >
              <option value="desc">Highest to Lowest Minutes</option>
              <option value="asc">Lowest to Highest Minutes</option>
              <option value="name">Alphabetical (A–Z)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 min-h-[38px] rounded-xl border border-[#0F3D2E]/30 bg-[#E6EFEA] hover:bg-[#0F3D2E] text-[#0F3D2E] hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 min-h-[38px] rounded-xl bg-[#9E1B32] hover:bg-[#7F1528] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
          >
            <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Distribution Highlights */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print:grid-cols-4 print:gap-2">
        <div className="bg-white border border-sand-200 rounded-2xl p-4 shadow-xs flex items-start gap-3 print:rounded-lg print:p-2.5">
          <div className="w-10 h-10 rounded-xl bg-crimson-50 border border-crimson-200 text-crimson-700 flex items-center justify-center shrink-0 print:hidden">
            <TrendingUp className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-sand-600 uppercase">
              Highest Load
            </div>
            <div className="text-lg font-extrabold text-cyprus-900 font-display tabular-nums">
              {analytics.highest
                ? `${getMetricMinutes(analytics.highest).toLocaleString()} mins`
                : "—"}
            </div>
            <div className="text-[11px] text-sand-700 font-medium truncate">
              {analytics.highest
                ? `${analytics.highest.full_name} (${formatHrs(getMetricMinutes(analytics.highest))})`
                : "No active loads"}
            </div>
          </div>
        </div>

        <div className="bg-white border border-sand-200 rounded-2xl p-4 shadow-xs flex items-start gap-3 print:rounded-lg print:p-2.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0 print:hidden">
            <TrendingDown className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-sand-600 uppercase">
              Lowest Active Load
            </div>
            <div className="text-lg font-extrabold text-cyprus-900 font-display tabular-nums">
              {analytics.lowestActive
                ? `${getMetricMinutes(analytics.lowestActive).toLocaleString()} mins`
                : "—"}
            </div>
            <div className="text-[11px] text-sand-700 font-medium truncate">
              {analytics.lowestActive
                ? `${analytics.lowestActive.full_name} (${formatHrs(getMetricMinutes(analytics.lowestActive))})`
                : "No active loads"}
            </div>
          </div>
        </div>

        <div className="bg-white border border-sand-200 rounded-2xl p-4 shadow-xs flex items-start gap-3 print:rounded-lg print:p-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#E6EFEA] border border-[#B8CEC5] text-[#0F3D2E] flex items-center justify-center shrink-0 print:hidden">
            <Scale className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-sand-600 uppercase">
              Minutes Gap (Max − Min)
            </div>
            <div className="text-lg font-extrabold text-[#9E1B32] font-display tabular-nums">
              {analytics.spreadMinutes.toLocaleString()} mins
            </div>
            <div className="text-[11px] text-sand-600">
              {formatHrs(analytics.spreadMinutes)} difference ({Math.round(analytics.spreadMinutes / 5)}m/day)
            </div>
          </div>
        </div>

        <div className="bg-white border border-sand-200 rounded-2xl p-4 shadow-xs flex items-start gap-3 print:rounded-lg print:p-2.5">
          <div className="w-10 h-10 rounded-xl bg-cyprus-50 border border-cyprus-200 text-cyprus-800 flex items-center justify-center shrink-0 print:hidden">
            <Users className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-sand-600 uppercase">
              Active Faculty Average
            </div>
            <div className="text-lg font-extrabold text-[#0F3D2E] font-display tabular-nums">
              {Math.round(analytics.avgMinutes).toLocaleString()} mins
            </div>
            <div className="text-[11px] text-sand-600">
              {formatHrs(Math.round(analytics.avgMinutes))} / wk across {analytics.activeCount} teachers
            </div>
          </div>
        </div>
      </div>

      {/* Distribution Legend */}
      <div className="bg-white px-4 py-3 rounded-xl border border-sand-200 flex flex-wrap items-center justify-between gap-3 text-[11px] text-sand-700 print:py-2">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-bold text-cyprus-900 inline-flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-[#0F3D2E]" aria-hidden="true" />
            <span>Load Distribution Legend:</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-crimson-600" />
            <span>&gt;1,800m: <strong>{analytics.overloadCount}</strong></span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
            <span>Balanced / Heavy (900–1,800m): <strong>{analytics.balancedCount}</strong></span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            <span>Light (&lt;900m): <strong>{analytics.lightCount}</strong></span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sand-400" />
            <span>No Load (0m): <strong>{analytics.unloadedCount}</strong></span>
          </span>
          {metricBasis === "combined" && (
            <span className="inline-flex items-center gap-1.5 pl-2 border-l border-sand-200">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-400 border border-amber-600/40" />
              <span>Advisory / Ancillary Bar Segment (+240m/adviser)</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-4 text-[11px] text-sand-600 print:hidden">
          <span className="inline-flex items-center gap-1">
            <span className="w-0.5 h-3.5 bg-[#0F3D2E] inline-block" /> Avg ({Math.round(analytics.avgMinutes)}m)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-0.5 h-3.5 bg-[#9E1B32] inline-block" /> Magna Carta Max (1,800m)
          </span>
        </div>
      </div>

      {/* Main Comparison Report Table */}
      <div className="bg-white rounded-2xl border border-sand-200 shadow-xs overflow-hidden print:rounded-none print:border-slate-400">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-sand-50 border-b border-sand-200 text-sand-600 uppercase text-[10px] font-bold tracking-wider print:bg-slate-100 print:text-slate-900">
                <th className="py-3 px-3 text-center w-10">#</th>
                <th className="py-3 px-3">Faculty Member</th>
                <th className="py-3 px-3 text-center">Classes / Sec</th>
                <th className="py-3 px-3 min-w-[200px]">Weekly Minutes Comparison</th>
                <th className="py-3 px-3 text-right">
                  {metricBasis === "combined" ? "Combined Total" : "Weekly Total"}
                </th>
                <th className="py-3 px-3 text-right">Daily Avg</th>
                <th className="py-3 px-3 text-right">Diff vs School Avg</th>
                <th className="py-3 px-3 text-right">
                  {metricBasis === "combined" ? "Teach + Adv/Anc" : "Ancillary / Combined"}
                </th>
                <th className="py-3 px-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand-100 print:divide-slate-300">
              {sortedRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 px-4 text-center text-xs text-sand-600">
                    No faculty records match the selected department or filter.
                  </td>
                </tr>
              ) : (
                sortedRows.map((s, idx) => {
                  const mins = getMetricMinutes(s);
                  const teachMins = s.total_teaching_minutes;
                  const ancMins = s.total_ancillary_minutes;
                  const diffFromAvg = mins - analytics.avgMinutes;
                  const teachPct = Math.min(100, Math.max(0, (teachMins / analytics.maxBarScale) * 100));
                  const ancPct =
                    metricBasis === "combined"
                      ? Math.min(
                          Math.max(0, 100 - teachPct),
                          Math.max(0, (ancMins / analytics.maxBarScale) * 100)
                        )
                      : 0;
                  const distinctSections = new Set(s.loads.map((l) => l.section_id)).size;
                  const ancillaryLabel = Array.from(
                    new Set(
                      s.loads
                        .map((l) => l.ancillary_description?.trim())
                        .filter((v): v is string => Boolean(v))
                    )
                  ).join(" • ");

                  let barColor = "bg-sand-300";
                  let badgeClass = "bg-sand-100 text-sand-700 border-sand-300";
                  let statusLabel = "No Load";

                  if (teachMins > MAGNA_CARTA_WEEKLY_MAX) {
                    barColor = "bg-crimson-600";
                    badgeClass = "bg-crimson-50 text-crimson-700 border-crimson-200";
                    statusLabel = "Overload";
                  } else if (metricBasis === "combined" && mins > MAGNA_CARTA_WEEKLY_MAX) {
                    barColor = "bg-[#0F3D2E]";
                    badgeClass = "bg-[#E6EFEA] text-[#0F3D2E] border-[#B8CEC5]";
                    statusLabel = "Full w/ Adv";
                  } else if (mins >= 1500) {
                    barColor = "bg-[#0F3D2E]";
                    badgeClass = "bg-[#E6EFEA] text-[#0F3D2E] border-[#B8CEC5]";
                    statusLabel = "Near Limit";
                  } else if (mins >= 900) {
                    barColor = "bg-emerald-600";
                    badgeClass = "bg-emerald-50 text-emerald-700 border-emerald-200";
                    statusLabel = "Balanced";
                  } else if (mins > 0) {
                    barColor = "bg-amber-500";
                    badgeClass = "bg-amber-50 text-amber-800 border-amber-200";
                    statusLabel = "Light Load";
                  }

                  return (
                    <tr
                      key={s.teacher_id}
                      className="hover:bg-sand-50/70 transition-colors print:break-inside-avoid"
                    >
                      <td className="py-3 px-3 text-center font-mono font-bold text-sand-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-cyprus-900">{s.full_name}</div>
                        <div className="text-[11px] text-sand-600">
                          {s.designation} • {s.department}
                        </div>
                        {ancMins > 0 && (
                          <div
                            className="text-[10px] font-semibold text-amber-800 truncate max-w-[220px]"
                            title={ancillaryLabel || "Advisory / Ancillary Load"}
                          >
                            +{ancMins}m {ancillaryLabel ? `• ${ancillaryLabel}` : "Advisory / Ancillary"}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums text-sand-700 font-medium">
                        {s.loads.length} {s.loads.length === 1 ? "subj" : "subjs"} • {distinctSections}{" "}
                        {distinctSections === 1 ? "sec" : "secs"}
                      </td>
                      <td className="py-3 px-3">
                        <div
                          className="relative w-full h-4 bg-sand-100 rounded-md overflow-hidden border border-sand-200/80 flex"
                          role="img"
                          aria-label={`${s.full_name}: ${mins} weekly minutes (${teachMins}m teaching${ancMins > 0 ? ` + ${ancMins}m advisory/ancillary` : ""}), ${formatSignedDiff(diffFromAvg)} vs school average`}
                        >
                          {teachPct > 0 && (
                            <div
                              className={`h-full transition-all ${barColor}`}
                              style={{ width: `${teachPct}%` }}
                              title={`Direct Teaching: ${teachMins.toLocaleString()} mins`}
                            />
                          )}
                          {ancPct > 0 && (
                            <div
                              className="h-full bg-amber-400 border-l border-white/60 transition-all"
                              style={{ width: `${ancPct}%` }}
                              title={`Advisory / Ancillary: +${ancMins.toLocaleString()} mins`}
                            />
                          )}
                          {analytics.avgMinutes > 0 && (
                            <div
                              className="absolute top-0 bottom-0 w-0.5 bg-[#0F3D2E]/80"
                              style={{ left: `${avgMarkerPercent}%` }}
                              title={`School Avg: ${Math.round(analytics.avgMinutes)}m`}
                            />
                          )}
                          <div
                            className="absolute top-0 bottom-0 w-0.5 bg-[#9E1B32]/70"
                            style={{ left: `${ceilingMarkerPercent}%` }}
                            title="Magna Carta Ceiling: 1,800m"
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-sand-500 mt-0.5 tabular-nums">
                          <span>0m</span>
                          <span>
                            {Math.round((mins / MAGNA_CARTA_WEEKLY_MAX) * 100)}% of 1,800m{" "}
                            {metricBasis === "combined" ? "teaching cap" : "max"}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        <div className="font-extrabold text-cyprus-900">
                          {mins.toLocaleString()} mins
                        </div>
                        <div className="text-[11px] text-sand-600">{formatHrs(mins)}</div>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        <div className="font-semibold text-cyprus-900">
                          {Math.round(mins / 5).toLocaleString()} m/d
                        </div>
                        <div className="text-[11px] text-sand-600">{formatHrs(mins / 5)}/d</div>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {mins === 0 ? (
                          <span className="text-sand-400">—</span>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                              diffFromAvg > 120
                                ? "bg-crimson-50 text-crimson-700 border-crimson-200"
                                : diffFromAvg < -120
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : "bg-[#E6EFEA] text-[#0F3D2E] border-[#B8CEC5]"
                            }`}
                          >
                            {formatSignedDiff(diffFromAvg)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {metricBasis === "combined" ? (
                          <>
                            <div className="text-sand-700">
                              {s.total_teaching_minutes.toLocaleString()}m teach
                            </div>
                            <div className="text-[11px] font-semibold text-amber-800">
                              +{s.total_ancillary_minutes.toLocaleString()}m anc
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="text-sand-700">
                              {s.total_ancillary_minutes.toLocaleString()}m anc
                            </div>
                            <div className="text-[11px] font-semibold text-cyprus-900">
                              {s.total_combined_minutes.toLocaleString()}m total
                            </div>
                          </>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Print Footer */}
      <div className="hidden print:block mt-4">
        <DepEdDocumentFooter schoolSettings={schoolSettings} />
      </div>
    </div>
  );
};

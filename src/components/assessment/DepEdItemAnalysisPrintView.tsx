import React, { useMemo, useState } from "react";
import type {
  AcademicTerm,
  Assessment,
  AssessmentItemAnalysis,
  Profile,
  SchoolSettings,
} from "../../types";
import {
  computeFullAssessmentStats,
  formatAssessmentType,
  formatGradingPeriod,
} from "../../services/statsEngine";
import { generateAIItemAnalysisReport } from "../../services/aiItemAnalysisService";
import {
  PAPER_SIZE_CONFIG,
  PrintPageSizeStyle,
  type PaperSize,
} from "../timetable/DepEdPrintChrome";
import { Printer, ArrowLeft, FileText, Sparkles } from "lucide-react";

interface DepEdItemAnalysisPrintViewProps {
  assessment: Assessment;
  items: AssessmentItemAnalysis[];
  principal?: Profile | null;
  schoolSettings?: SchoolSettings | null;
  activeTerm?: AcademicTerm | null;
  onBack: () => void;
}

export const DepEdItemAnalysisPrintView: React.FC<DepEdItemAnalysisPrintViewProps> = ({
  assessment,
  items,
  principal,
  schoolSettings,
  activeTerm,
  onBack,
}) => {
  const [paperSize, setPaperSize] = useState<PaperSize>("a4");
  const [includeItemTable, setIncludeItemTable] = useState<boolean>(true);
  const [includeAiPlan, setIncludeAiPlan] = useState<boolean>(true);

  const handlePrint = () => {
    window.print();
  };

  const stats = useMemo(
    () =>
      computeFullAssessmentStats(
        Array.isArray(assessment.raw_scores) ? assessment.raw_scores : [],
        Number(assessment.total_items || items.length || 0),
        Number(assessment.passing_score || 0)
      ),
    [assessment, items.length]
  );

  const aiReport = useMemo(
    () => generateAIItemAnalysisReport(assessment, items),
    [assessment, items]
  );

  const leastLearned = useMemo(
    () =>
      [...items]
        .filter((i) => i.is_least_learned)
        .sort((a, b) => Number(a.difficulty_index) - Number(b.difficulty_index)),
    [items]
  );

  const paperCfg = PAPER_SIZE_CONFIG[paperSize];
  const schoolName = schoolSettings?.school_name || "FERMIN TAYABAS NATIONAL HIGH SCHOOL";
  const schoolId = schoolSettings?.school_id || "302851";
  const regionLabel = schoolSettings?.region || "Region VII, Central Visayas";
  const divisionLabel = schoolSettings?.division || "Schools Division of Bohol";
  const districtLabel = schoolSettings?.district || "District of Calape";
  const addressLabel = schoolSettings?.address || "Cabayugan, Calape, Bohol";
  const schoolYearLabel = activeTerm?.school_year || "SY 2026–2027";
  const schoolHeadName =
    schoolSettings?.principal_name || principal?.full_name || "PEE JAY BASLAN, EDD";
  const schoolHeadTitle = schoolSettings?.principal_designation || "School Head";

  return (
    <div className="space-y-5 print:space-y-0">
      <PrintPageSizeStyle paperSize={paperSize} />

      {/* 1. Print Toolbar (Hidden in Print) */}
      <div className="print:hidden bg-white p-4 sm:p-5 rounded-2xl border border-[#E3DDD1] shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#E3DDD1] text-[#1C2420] hover:bg-[#FAF8F5] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Assessments</span>
          </button>

          <div className="flex items-center gap-1.5 text-xs">
            <label htmlFor="item-analysis-paper-size" className="font-semibold text-[#5C6660]">
              Paper Size:
            </label>
            <select
              id="item-analysis-paper-size"
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as PaperSize)}
              className="px-2.5 py-1.5 rounded-xl border border-[#E3DDD1] bg-[#FAF8F5] text-xs font-semibold text-[#1C2420]"
            >
              <option value="a4">{PAPER_SIZE_CONFIG.a4.label}</option>
              <option value="letter">{PAPER_SIZE_CONFIG.letter.label}</option>
              <option value="folio">{PAPER_SIZE_CONFIG.folio.label}</option>
            </select>
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C2420] cursor-pointer px-2 py-1 rounded-lg hover:bg-[#FAF8F5]">
            <input
              type="checkbox"
              checked={includeItemTable}
              onChange={(e) => setIncludeItemTable(e.target.checked)}
              className="rounded border-[#B8CEC5] text-[#0F3D2E]"
            />
            <FileText className="w-3.5 h-3.5 text-[#5C6660]" />
            <span>Item Matrix</span>
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C2420] cursor-pointer px-2 py-1 rounded-lg hover:bg-[#FAF8F5]">
            <input
              type="checkbox"
              checked={includeAiPlan}
              onChange={(e) => setIncludeAiPlan(e.target.checked)}
              className="rounded border-[#B8CEC5] text-[#0F3D2E]"
            />
            <Sparkles className="w-3.5 h-3.5 text-[#0F3D2E]" />
            <span>AI Diagnostic &amp; Remediation</span>
          </label>
        </div>

        <button
          type="button"
          onClick={handlePrint}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#9E1B32] hover:bg-[#7F1528] text-white shadow-xs transition-colors cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>Print Item Analysis Report (PDF)</span>
        </button>
      </div>

      {/* 2. Official DepEd Document Container */}
      <div
        className={`bg-white text-black p-6 sm:p-10 rounded-2xl border border-[#E3DDD1] shadow-sm font-sans ${paperCfg.previewMaxWidth} mx-auto print:max-w-none print:w-full print:p-0 print:border-none print:shadow-none print:rounded-none`}
      >
        {/* Official DepEd Dual-Logo Header */}
        <div className="flex items-start justify-between gap-4 border-b-2 border-black pb-3">
          <img
            src="/images/Official Logos/Deped_Seal.png"
            alt="Department of Education Seal"
            className="w-16 h-16 object-contain shrink-0 mt-0.5"
          />

          <div className="flex-1 text-center space-y-0.5 leading-tight">
            <p className="text-[11px] font-serif">Republic of the Philippines</p>
            <p className="text-[13px] font-bold uppercase tracking-wide font-serif">
              Department of Education
            </p>
            <p className="text-[10px] font-serif uppercase">{regionLabel}</p>
            <p className="text-[10px] font-bold font-serif uppercase">{divisionLabel}</p>
            <p className="text-[10px] font-serif">
              {districtLabel} • {addressLabel}
            </p>
            <h1 className="text-sm sm:text-base font-extrabold uppercase tracking-wide text-black pt-0.5 font-serif">
              {schoolName}
            </h1>
            <p className="text-[9.5px] italic">
              School ID: {schoolId} • School Year {schoolYearLabel}
            </p>
          </div>

          <img
            src="/images/Official Logos/Fermin_logo.png"
            alt="Fermin Tayabas National High School Logo"
            className="w-16 h-16 object-contain shrink-0 mt-0.5"
          />
        </div>

        {/* Report Title Banner */}
        <div className="text-center py-2.5 border-b border-black bg-[#F7F7F7]">
          <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-black">
            ASSESSMENT ITEM ANALYSIS &amp; MASTERY REPORT
          </h2>
          <p className="text-[11px] font-semibold text-black mt-0.5">
            {assessment.title}
          </p>
        </div>

        {/* Assessment Details Table */}
        <table className="w-full border-collapse text-[11px] border-x border-b border-black">
          <tbody>
            <tr className="border-b border-black">
              <td className="border-r border-black px-2.5 py-1.5 w-1/2">
                <span className="font-bold">Subject / Learning Area: </span>
                <span>
                  {assessment.subject
                    ? `${assessment.subject.subject_name} (${assessment.subject.subject_code})`
                    : "General"}
                </span>
              </td>
              <td className="px-2.5 py-1.5 w-1/2">
                <span className="font-bold">Grade &amp; Section: </span>
                <span>
                  {assessment.section
                    ? `Grade ${assessment.section.grade_level} - ${assessment.section.section_name}`
                    : "All Sections"}
                </span>
              </td>
            </tr>
            <tr className="border-b border-black">
              <td className="border-r border-black px-2.5 py-1.5">
                <span className="font-bold">Subject Teacher: </span>
                <span>{assessment.teacher?.full_name || "Subject Teacher"}</span>
              </td>
              <td className="px-2.5 py-1.5">
                <span className="font-bold">Assessment Type: </span>
                <span>{formatAssessmentType(assessment.assessment_type)}</span>
              </td>
            </tr>
            <tr>
              <td className="border-r border-black px-2.5 py-1.5">
                <span className="font-bold">Grading Period: </span>
                <span>{formatGradingPeriod(assessment.grading_period)}</span>
                <span className="mx-2 text-gray-500">|</span>
                <span className="font-bold">Test Date: </span>
                <span>{assessment.test_date}</span>
              </td>
              <td className="px-2.5 py-1.5">
                <span className="font-bold">Examinees (N): </span>
                <span>{assessment.examinee_count}</span>
                <span className="mx-2 text-gray-500">|</span>
                <span className="font-bold">Items: </span>
                <span>{assessment.total_items}</span>
                <span className="mx-2 text-gray-500">|</span>
                <span className="font-bold">Passing (75%): </span>
                <span>{assessment.passing_score}</span>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Statistical Summary Box (DepEd Order No. 8 s. 2015) */}
        <div className="my-3.5 border border-black break-inside-avoid">
          <div className="bg-[#F2F2F2] border-b border-black py-1 px-2.5 text-[10.5px] font-bold uppercase tracking-wider text-center">
            Statistical Performance Summary (DepEd Order No. 8, s. 2015)
          </div>
          <div className="grid grid-cols-5 divide-x divide-black text-center text-xs">
            <div className="p-2">
              <div className="text-[9.5px] uppercase font-bold text-gray-700">Mean Score (μ)</div>
              <div className="text-sm font-extrabold mt-0.5 font-mono">
                {Number(assessment.mean_score).toFixed(2)}/{assessment.total_items}
              </div>
            </div>
            <div className="p-2">
              <div className="text-[9.5px] uppercase font-bold text-gray-700">Std. Dev. (SD)</div>
              <div className="text-sm font-extrabold mt-0.5 font-mono">
                {Number(assessment.standard_deviation).toFixed(2)}
              </div>
            </div>
            <div className="p-2">
              <div className="text-[9.5px] uppercase font-bold text-gray-700">MPS (%)</div>
              <div className="text-sm font-extrabold mt-0.5 font-mono">
                {Number(assessment.mean_percentage_score).toFixed(2)}%
              </div>
            </div>
            <div className="p-2">
              <div className="text-[9.5px] uppercase font-bold text-gray-700">Passing Rate</div>
              <div className="text-sm font-extrabold mt-0.5 font-mono">
                {stats.passing_rate.toFixed(1)}%
              </div>
            </div>
            <div className="p-2">
              <div className="text-[9.5px] uppercase font-bold text-gray-700">Mastery Level</div>
              <div className="text-[10.5px] font-bold mt-1 uppercase leading-tight">
                {assessment.mastery_level}
              </div>
            </div>
          </div>
          <div className="border-t border-black px-3 py-1 bg-[#FAFAFA] flex flex-wrap items-center justify-between gap-2 text-[10px]">
            <span>
              <strong>Score Range:</strong> Highest = {stats.highest_score} • Lowest = {stats.lowest_score}
            </span>
            <span>
              <strong>Item Quality Audit:</strong> Retain (0.21–0.80):{" "}
              <strong>{aiReport.testQualityAudit.retainCount}</strong> • Revise (&gt;0.80):{" "}
              <strong>{aiReport.testQualityAudit.reviseCount}</strong> • Reject (&lt;0.20):{" "}
              <strong>{aiReport.testQualityAudit.rejectCount}</strong>
            </span>
          </div>
        </div>

        {/* Item-by-Item Difficulty Index Analysis Table */}
        {includeItemTable && (
          <div className="my-3.5">
            <div className="text-[10.5px] font-bold uppercase tracking-wide mb-1">
              Item-by-Item Difficulty Index (Dj = Rj / N) Analysis
            </div>
            <table className="w-full text-left border-collapse text-[10px] border border-black">
              <thead className="table-header-group">
                <tr className="bg-[#F2F2F2] border-b border-black text-center font-bold">
                  <th className="border border-black p-1 w-11">Item #</th>
                  <th className="border border-black p-1 text-left">
                    Curriculum Learning Competency
                  </th>
                  <th className="border border-black p-1 w-14">Correct (Rj)</th>
                  <th className="border border-black p-1 w-14">Total (N)</th>
                  <th className="border border-black p-1 w-16">Dj Index</th>
                  <th className="border border-black p-1 w-20">Interpretation</th>
                  <th className="border border-black p-1 w-16">Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.item_number} className="border-b border-black break-inside-avoid">
                    <td className="border border-black p-1 text-center font-bold">
                      {item.item_number}
                    </td>
                    <td className="border border-black p-1">
                      <span>{item.learning_competency}</span>
                      {item.is_least_learned && (
                        <span className="ml-1 font-bold italic">[Least Learned]</span>
                      )}
                    </td>
                    <td className="border border-black p-1 text-center">
                      {item.correct_responses_count}
                    </td>
                    <td className="border border-black p-1 text-center">
                      {item.total_examinees || assessment.examinee_count}
                    </td>
                    <td className="border border-black p-1 text-center font-mono font-bold">
                      {Number(item.difficulty_index).toFixed(3)}
                    </td>
                    <td className="border border-black p-1 text-center">
                      {item.difficulty_interpretation}
                    </td>
                    <td className="border border-black p-1 text-center font-bold">
                      {item.action_recommendation}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Least Learned Competencies & AI Instructional Intervention Plan */}
        {includeAiPlan && (
          <div className="my-3.5 border border-black p-3 space-y-2 text-[10.5px] break-inside-avoid">
            <div className="text-[10.5px] font-bold uppercase tracking-wide border-b border-black pb-1">
              Instructional Diagnostic Summary &amp; Least Learned Intervention Plan
            </div>
            <p className="leading-snug">{aiReport.executiveSummary}</p>
            <p className="leading-snug text-gray-800">{aiReport.testQualityAudit.auditNarrative}</p>

            {leastLearned.length > 0 && (
              <div className="pt-1 space-y-1">
                <div className="font-bold uppercase text-[10px]">
                  Priority Least Learned Competencies:
                </div>
                {leastLearned.map((item, idx) => (
                  <div key={item.item_number} className="leading-snug pl-2">
                    <span className="font-bold">
                      {idx + 1}. Item #{item.item_number} (Dj = {Number(item.difficulty_index).toFixed(3)},{" "}
                      {item.correct_responses_count}/{item.total_examinees || assessment.examinee_count}):
                    </span>{" "}
                    <span>{item.learning_competency}</span>
                  </div>
                ))}
              </div>
            )}

            {aiReport.remediationPlan.length > 0 && (
              <div className="pt-1 space-y-0.5">
                <div className="font-bold uppercase text-[10px]">Recommended Action Plan:</div>
                <ol className="list-decimal pl-5 space-y-0.5">
                  {aiReport.remediationPlan.map((step, idx) => (
                    <li key={idx} className="leading-snug">
                      {step}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}

        {/* Official DepEd Signatures */}
        <div className="mt-8 pt-4 grid grid-cols-2 gap-10 text-xs break-inside-avoid">
          <div className="text-center">
            <p className="text-[10.5px] text-gray-700 mb-7 text-left">Prepared by:</p>
            <p className="font-bold uppercase tracking-wide border-b border-black pb-0.5 px-4 inline-block min-w-[220px]">
              {assessment.teacher?.full_name || "Subject Teacher"}
            </p>
            <p className="text-[10.5px] text-gray-700 mt-0.5">Subject Teacher</p>
          </div>

          <div className="text-center">
            <p className="text-[10.5px] text-gray-700 mb-7 text-left">Noted by:</p>
            <p className="font-bold uppercase tracking-wide border-b border-black pb-0.5 px-4 inline-block min-w-[220px]">
              {schoolHeadName}
            </p>
            <p className="text-[10.5px] text-gray-700 mt-0.5">{schoolHeadTitle}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useEffect, useCallback, useMemo } from "react";
import type {
  Section,
  Profile,
  AcademicTerm,
  SchoolSettings,
  SF9LearnerReport,
  SF9SubjectGradeRow,
  SF9TransfereeSubjectGrades,
} from "../../types";
import {
  fetchClassesWithStats,
  fetchTeacherHandledSectionKeys,
  type ClassOverviewItem,
} from "../../services/classManagementService";
import {
  fetchConsolidatedSF9ForSection,
  filterSF9ReportByIncludedKeys,
  saveSF9AdviserRecord,
  SF9_MONTH_KEYS,
  type ConsolidatedSectionData,
} from "../../services/sf9Service";
import { getSF9PerformanceDescriptor } from "../../services/transmutationEngine";
import { schoolReferenceService } from "../../services/schoolReferenceService";
import { sanitizeSpreadsheetValue } from "../../services/fileSanitizer";
import {
  Printer,
  FileSpreadsheet,
  Award,
  RefreshCw,
  Save,
  CheckCircle2,
  AlertTriangle,
  Download,
  Users,
  Lock,
} from "lucide-react";

interface ConsolidatedSF9PanelProps {
  activeTerm: AcademicTerm | null;
  currentUser: Profile;
  isPrivileged: boolean;
}

const SF9_BUILT_IN_COMMENT_GROUPS: Array<{ label: string; comments: string[] }> = [
  {
    label: "Excellent / Model Performance",
    comments: [
      "Easily grasps advanced topics and consistently seeks out extension activities to challenge themselves.",
      "Shows exceptional skill in all tasks and continuously strives to be excellent.",
      "Has learned the lessons excellently and show this in their tasks and tests.",
      "Always active in class and gives meaningful contributions to discussions.",
      "Shows excellent behavior, discipline, and responsibility as a student.",
      "Continuously shows a high level of diligence and dedication to studying.",
      "Excellent in following instructions and completing tasks with quality.",
      "Showed great improvement and excellence in various subjects.",
      "Has excellent ability in understanding and applying fundamental concepts.",
      "Always ready, hardworking, and positive in every school task.",
      "Takes pride in their excellent performance and being a model student.",
      "Shows creativity and excellent skills in completing tasks.",
      "Continuously inspires their classmates through good examples.",
      "Achieves learning goals beyond expectations.",
      "Has high self-confidence and collaborates excellently with others.",
      "Keep up this amazing performance and positive attitude towards studies.",
      "Their performance is excellent and continuously strives to further improve their skills.",
    ],
  },
  {
    label: "Good / Satisfactory Progress",
    comments: [
      "Shows a good attitude and behavior towards tasks.",
      "Attentive and responsible in fulfilling duties as a student.",
      "Active in class and participates in discussions and activities.",
      "Continuously shows good manners and gets along well with classmates.",
      "Achieves the usual expectations in tasks and shows initiative in learning.",
      "Properly shows interest and a positive attitude towards learning.",
      "Has the ability to use what they have learned in various situations.",
      "Continuously strives to further improve their performance.",
      "Listens well and follows the teacher's instructions.",
      "Shows responsibility and diligence in their tasks.",
      "Has good participation in class activities.",
      "Has good academic behavior and attitude.",
      "Continue the effort to achieve even more success.",
      "Shows adequate understanding of the lessons and continues to improve.",
      "Does the tasks but still needs a little guidance to be better.",
      "Participates in class and strives to learn the lessons.",
      "Continuously shows effort in completing tasks.",
      "Has the ability to learn and further develop their skills.",
      "Achieves the main learning goals.",
    ],
  },
  {
    label: "Needs Guidance & Support",
    comments: [
      "Just needs continuous practice to better improve their performance.",
      "Needs more practice to improve their performance in class.",
      "Needs additional guidance in understanding the lessons.",
      "Still needs to improve in following instructions and participating in tasks.",
      "Needs more regular practice to hone their skills.",
      "Has the ability to improve if more effort is dedicated to studying.",
      "Still needs more reliable support at home.",
      "Needs help to better understand some important concepts.",
      "Encourage them to participate more actively in discussions.",
      "Has unique abilities but still needs development.",
      "Needs continuous support from the teacher and parents.",
      "Must improve diligence and neatness in doing tasks.",
      "Continuously guide to build more self-confidence.",
      "Needs greater effort to achieve expected learning.",
      "Needs more guidance and support to develop their learning.",
      "Still needs to focus on fundamental study skills.",
      "Encourage regular practice and doing homework.",
      "Needs additional help to understand the lessons.",
      "Still needs to develop responsibility in school tasks.",
      "Should be given more opportunities to showcase their abilities.",
      "Needs continuous monitoring to develop their skills.",
      "Needs opportunities to build a more positive attitude towards studying.",
      "Encourage having more learning practice.",
      "Needs additional practice in basic skills.",
      "Must be more enthusiastic to achieve learning goals.",
      "Still needs to improve concentration and focus in class.",
      "Will continuously be helped to have progress in academics and behavior.",
    ],
  },
];

const SF9CardSheet: React.FC<{
  data: ConsolidatedSectionData;
  report: SF9LearnerReport;
  schoolSettings: SchoolSettings;
  isBatchLast?: boolean;
}> = ({ data, report, schoolSettings, isBatchLast = false }) => {
  const { section, schoolYear, variant } = data;
  const {
    learner,
    age,
    rows,
    generalAverage,
    generalRemarks,
    totalUnits,
    adviserRecord,
    attendanceByMonth,
    totalClassDays,
    totalPresent,
    totalAbsent,
  } = report;

  const isJHS = variant === "JHS_MATATAG";
  const isSSHS = variant === "SSHS_ACADEMIC" || variant === "SSHS_TECHPRO";
  const isOldShs = variant === "OLD_SHS";
  const showUnitsColumn = !isJHS;

  const trackDisplay = isJHS
    ? ""
    : section.track_strand ||
      (isSSHS
        ? variant === "SSHS_TECHPRO"
          ? "TechPro Track"
          : "Academic Track"
        : section.section_name.includes("ICT")
          ? "TVL - ICT"
          : "Academic - HUMSS");

  const rawDivision = (schoolSettings.division || "SCHOOLS DIVISION OF BOHOL").trim();
  const divisionDisplay = rawDivision.toUpperCase().startsWith("SCHOOLS")
    ? rawDivision
    : `SCHOOLS ${rawDivision}`;

  const coreRows = rows.filter((r) => r.group === "Core");
  const electiveRows = rows.filter((r) => r.group === "Elective");
  const appliedRows = rows.filter((r) => r.group === "Applied");
  const specializedRows = rows.filter((r) => r.group === "Specialized");
  const jhsRows = rows.filter((r) => r.group === "JHS");

  const rowPy = isJHS
    ? "py-[4px] print:py-[2.5px]"
    : rows.length > 10
      ? "py-[2.5px] print:py-[1.5px]"
      : "py-[3px] print:py-[2px]";

  const renderGradeRow = (r: SF9SubjectGradeRow) => (
    <tr key={r.key} className="border-b border-black">
      <td
        className={`${rowPy} px-1.5 border-r border-black leading-tight ${
          r.isSubRow ? "pl-4 italic text-zinc-800" : "font-normal text-black"
        }`}
      >
        {r.label}
      </td>
      <td className={`${rowPy} px-1 text-center border-r border-black tabular-nums`}>
        {r.t1 !== null ? r.t1 : ""}
      </td>
      <td className={`${rowPy} px-1 text-center border-r border-black tabular-nums`}>
        {r.t2 !== null ? r.t2 : ""}
      </td>
      <td className={`${rowPy} px-1 text-center border-r border-black tabular-nums`}>
        {r.t3 !== null ? r.t3 : ""}
      </td>
      {showUnitsColumn && (
        <td className={`${rowPy} px-1 text-center border-r border-black tabular-nums`}>
          {!r.isSubRow && r.units > 0 ? r.units : ""}
        </td>
      )}
      <td className={`${rowPy} px-1 text-center border-r border-black font-bold tabular-nums`}>
        {!r.isSubRow && r.finalGrade !== null ? r.finalGrade : ""}
      </td>
      <td className={`${rowPy} px-1 text-center text-[9px] font-semibold`}>
        {!r.isSubRow ? (r.remarks === "—" ? "" : r.remarks) : ""}
      </td>
    </tr>
  );

  return (
    <div
      style={{ fontFamily: "'Bookman Old Style', Georgia, 'Times New Roman', serif" }}
      className={`sf9-print-page bg-white text-black p-5 border border-zinc-300 rounded-lg shadow-sm min-w-[880px] w-full max-w-[1060px] mx-auto print:min-w-0 print:max-w-none print:w-full print:border-none print:shadow-none print:rounded-none print:p-0 text-[10px] leading-[1.3] ${
        !isBatchLast ? "print:break-after-page" : ""
      }`}
    >
      <div className="grid grid-cols-2 gap-8 print:gap-8 items-stretch print:min-h-[7.22in]">
        {/* ==================== LEFT PANEL (SF9 - GRADE 4-10 / G11 / G12 Left Sheet) ==================== */}
        <div className="flex flex-col justify-between gap-3 print:gap-0">
          {/* Official DepEd Header with Dual Logos (Left: DepEd Seal, Right: School Logo) */}
          <div className="flex items-start justify-between gap-2 pt-0.5 print:pt-0">
            <img
              src="/images/Official Logos/Deped_Seal.png"
              alt="Department of Education Seal"
              className="w-[62px] h-[62px] print:w-[52px] print:h-[52px] object-contain shrink-0 mt-0.5"
            />
            <div className="flex-1 text-center leading-[1.22] print:leading-[1.16]">
              <div className="text-[9.5px]">Republic of the Philippines</div>
              <div className="text-[10.5px] font-bold">Department of Education</div>
              <div className="text-[9px] uppercase">{schoolSettings.region || "REGION VII"}</div>
              <div className="text-[9px] font-semibold uppercase">{divisionDisplay}</div>
              <div className="text-[9px]">{schoolSettings.district || "District of Calape"}</div>
              <div className="text-[9px]">{schoolSettings.address || "Cabayugan, Calape, Bohol"}</div>
              <div className="text-[10.5px] font-bold uppercase tracking-wide pt-1.5 print:pt-1">
                {schoolSettings.school_name}
              </div>
              <div className="text-[11px] font-bold uppercase tracking-wide pt-1 print:pt-0.5">
                LEARNER&apos;S PERFORMANCE REPORT
              </div>
              <div className="text-[9.5px] font-normal">School Year {schoolYear}</div>
            </div>
            <img
              src="/images/Official Logos/Fermin_logo.png"
              alt="Fermin Tayabas National High School Logo"
              className="w-[62px] h-[62px] print:w-[52px] print:h-[52px] object-contain shrink-0 mt-0.5"
            />
          </div>

          {/* Learner Demographics (Exact SF9 rows R17-R19) */}
          <div className="space-y-1 text-[9.5px] pt-1">
            <div className="grid grid-cols-12 gap-1 items-baseline">
              <div className="col-span-7 flex items-baseline gap-1">
                <span className="shrink-0">Name:</span>
                <span className="flex-1 border-b border-black font-bold uppercase px-1 truncate">
                  {learner.full_name}
                </span>
              </div>
              <div className="col-span-2 flex items-baseline gap-1">
                <span className="shrink-0">Age:</span>
                <span className="flex-1 border-b border-black text-center px-0.5">
                  {age ?? "\u00A0"}
                </span>
              </div>
              <div className="col-span-3 flex items-baseline gap-1">
                <span className="shrink-0">Sex:</span>
                <span className="flex-1 border-b border-black text-center px-0.5">
                  {learner.gender}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-1 items-baseline">
              <div className="col-span-5 flex items-baseline gap-1">
                <span className="shrink-0">LRN:</span>
                <span className="flex-1 border-b border-black font-bold px-1">
                  {learner.lrn}
                </span>
              </div>
              <div className="col-span-3 flex items-baseline gap-1">
                <span className="shrink-0">Grade:</span>
                <span className="flex-1 border-b border-black text-center px-0.5 font-semibold">
                  {section.grade_level}
                </span>
              </div>
              <div className="col-span-4 flex items-baseline gap-1">
                <span className="shrink-0">Section:</span>
                <span className="flex-1 border-b border-black text-center px-0.5 font-semibold uppercase">
                  {section.section_name}
                </span>
              </div>
            </div>

            <div className="flex items-baseline gap-1.5">
              <span className="shrink-0">Track (SHS only):</span>
              <span className="flex-1 border-b border-black px-1 font-semibold">
                {trackDisplay || "\u00A0"}
              </span>
            </div>
          </div>

          {/* Dear Parents Letter + School Head / Adviser Signatures (R21-R28) */}
          <div className="pt-1 print:pt-0.5 space-y-1 text-[9.5px] leading-[1.3] print:leading-[1.22]">
            <div>Dear Parents,</div>
            <p className="indent-6 text-justify">
              This Performance Report presents your child&apos;s progress and achievement in the different learning areas.
            </p>
            <p className="indent-6 text-justify">
              The school welcomes you to reach out should you wish to know more about your child&apos;s learning and performance.
            </p>
            <div className="grid grid-cols-2 gap-6 pt-3 print:pt-2 text-center">
              <div>
                <div className="font-bold uppercase border-b border-black pb-0.5 text-[9.5px]">
                  {schoolSettings.principal_name}
                </div>
                <div className="text-[9px] pt-0.5">School Head</div>
              </div>
              <div>
                <div className="font-bold uppercase border-b border-black pb-0.5 text-[9.5px]">
                  {section.adviser?.full_name || "\u00A0"}
                </div>
                <div className="text-[9px] pt-0.5">Adviser</div>
              </div>
            </div>
          </div>

          {/* Learning Progress & Achievement Table (R29-R44) */}
          <div className="pt-1.5 print:pt-0.5">
            <table className="w-full border border-black border-collapse text-[9.5px] print:text-[9px]">
              <thead>
                <tr className="bg-[#F2F2F2] border-b border-black">
                  <th
                    colSpan={showUnitsColumn ? 7 : 6}
                    className="py-1 print:py-[2.5px] px-2 text-center font-bold uppercase text-[10px]"
                  >
                    LEARNING PROGRESS AND ACHIEVEMENT
                  </th>
                </tr>
                <tr className="bg-[#F2F2F2] border-b border-black font-bold text-center">
                  <th rowSpan={2} className="py-1 print:py-[2.5px] px-1.5 text-left border-r border-black">
                    Learning Areas
                  </th>
                  <th colSpan={3} className="py-0.5 print:py-[1.5px] px-1 border-r border-black border-b border-black">
                    TERM
                  </th>
                  {showUnitsColumn && (
                    <th rowSpan={2} className="py-1 print:py-[2.5px] px-1 border-r border-black w-9">
                      Units
                    </th>
                  )}
                  <th rowSpan={2} className="py-1 print:py-[2.5px] px-1 border-r border-black w-12 leading-tight">
                    Final Grade
                  </th>
                  <th rowSpan={2} className="py-1 print:py-[2.5px] px-1 w-14">
                    Remarks
                  </th>
                </tr>
                <tr className="bg-[#F2F2F2] border-b border-black font-bold text-center text-[9px]">
                  <th className="py-0.5 print:py-[1.5px] px-1 border-r border-black w-8">T1</th>
                  <th className="py-0.5 print:py-[1.5px] px-1 border-r border-black w-8">T2</th>
                  <th className="py-0.5 print:py-[1.5px] px-1 border-r border-black w-8">T3</th>
                </tr>
              </thead>
              <tbody>
                {isSSHS && (
                  <>
                    <tr className="bg-zinc-100 border-b border-black font-bold">
                      <td colSpan={7} className="py-[3px] print:py-[1.5px] px-1.5">
                        Core Subjects
                      </td>
                    </tr>
                    {coreRows.map(renderGradeRow)}
                    <tr className="bg-zinc-100 border-b border-black font-bold">
                      <td colSpan={7} className="py-[3px] print:py-[1.5px] px-1.5">
                        Elective Subjects
                      </td>
                    </tr>
                    {electiveRows.length > 0 ? (
                      electiveRows.map(renderGradeRow)
                    ) : (
                      <tr className="border-b border-black">
                        <td colSpan={7} className="py-1 print:py-[2px] px-1.5 italic text-zinc-600">
                          No elective subjects connected yet.
                        </td>
                      </tr>
                    )}
                  </>
                )}

                {isOldShs && (
                  <>
                    {coreRows.length > 0 && (
                      <>
                        <tr className="bg-zinc-100 border-b border-black font-bold">
                          <td colSpan={7} className="py-[3px] print:py-[1.5px] px-1.5">
                            Core Subjects
                          </td>
                        </tr>
                        {coreRows.map(renderGradeRow)}
                      </>
                    )}
                    {appliedRows.length > 0 && (
                      <>
                        <tr className="bg-zinc-100 border-b border-black font-bold">
                          <td colSpan={7} className="py-[3px] print:py-[1.5px] px-1.5">
                            Applied Subjects
                          </td>
                        </tr>
                        {appliedRows.map(renderGradeRow)}
                      </>
                    )}
                    {specializedRows.length > 0 && (
                      <>
                        <tr className="bg-zinc-100 border-b border-black font-bold">
                          <td colSpan={7} className="py-[3px] print:py-[1.5px] px-1.5">
                            Specialized / Elective Subjects
                          </td>
                        </tr>
                        {specializedRows.map(renderGradeRow)}
                      </>
                    )}
                  </>
                )}

                {isJHS && jhsRows.map(renderGradeRow)}

                {/* General Average Row */}
                <tr className="bg-[#F2F2F2] font-bold border-t border-black">
                  <td colSpan={4} className="py-1 print:py-[2.5px] px-1.5 text-center border-r border-black">
                    General Average
                  </td>
                  {showUnitsColumn && (
                    <td className="py-1 print:py-[2.5px] px-1 text-center border-r border-black tabular-nums">
                      {totalUnits}
                    </td>
                  )}
                  <td className="py-1 print:py-[2.5px] px-1 text-center border-r border-black tabular-nums text-[10.5px]">
                    {generalAverage !== null ? generalAverage : ""}
                  </td>
                  <td className="py-1 print:py-[2.5px] px-1 text-center text-[9px]">
                    {generalRemarks === "—" ? "" : generalRemarks}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Performance Descriptors Table (R45-R52, clean borderless SF9 Excel Format) */}
          <div className="pt-1 print:pt-0">
            <div className="text-[9.5px] font-bold uppercase text-left pl-1 mb-1 print:mb-0.5">
              PERFORMANCE DESCRIPTORS
            </div>
            <table className="w-[86%] mx-auto border-collapse text-[8.8px] print:leading-tight text-center">
              <thead>
                <tr className="font-bold">
                  <th className="py-0.5 print:py-[1px] px-2">Grading Scale</th>
                  <th className="py-0.5 print:py-[1px] px-2">Descriptors</th>
                  <th className="py-0.5 print:py-[1px] px-2">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {isOldShs ? (
                  <>
                    <tr>
                      <td className="py-[2px] print:py-[1px] px-2">90–100</td>
                      <td className="py-[2px] print:py-[1px] px-2">Outstanding</td>
                      <td className="py-[2px] print:py-[1px] px-2">Passed</td>
                    </tr>
                    <tr>
                      <td className="py-[2px] print:py-[1px] px-2">85–89</td>
                      <td className="py-[2px] print:py-[1px] px-2">Very Satisfactory</td>
                      <td className="py-[2px] print:py-[1px] px-2">Passed</td>
                    </tr>
                    <tr>
                      <td className="py-[2px] print:py-[1px] px-2">80–84</td>
                      <td className="py-[2px] print:py-[1px] px-2">Satisfactory</td>
                      <td className="py-[2px] print:py-[1px] px-2">Passed</td>
                    </tr>
                    <tr>
                      <td className="py-[2px] print:py-[1px] px-2">75–79</td>
                      <td className="py-[2px] print:py-[1px] px-2">Fairly Satisfactory</td>
                      <td className="py-[2px] print:py-[1px] px-2">Passed</td>
                    </tr>
                    <tr>
                      <td className="py-[2px] print:py-[1px] px-2">Below 75</td>
                      <td className="py-[2px] print:py-[1px] px-2">Did Not Meet Expectations</td>
                      <td className="py-[2px] print:py-[1px] px-2">Failed</td>
                    </tr>
                  </>
                ) : (
                  <>
                    <tr>
                      <td className="py-[2px] print:py-[1px] px-2">90-100</td>
                      <td className="py-[2px] print:py-[1px] px-2">Advancing</td>
                      <td className="py-[2px] print:py-[1px] px-2">Passed</td>
                    </tr>
                    <tr>
                      <td className="py-[2px] print:py-[1px] px-2">80-89</td>
                      <td className="py-[2px] print:py-[1px] px-2">Benchmarking</td>
                      <td className="py-[2px] print:py-[1px] px-2">Passed</td>
                    </tr>
                    <tr>
                      <td className="py-[2px] print:py-[1px] px-2">75-79</td>
                      <td className="py-[2px] print:py-[1px] px-2">Connecting</td>
                      <td className="py-[2px] print:py-[1px] px-2">Passed</td>
                    </tr>
                    <tr>
                      <td className="py-[2px] print:py-[1px] px-2">65-74</td>
                      <td className="py-[2px] print:py-[1px] px-2">Developing</td>
                      <td className="py-[2px] print:py-[1px] px-2">Failed</td>
                    </tr>
                    <tr>
                      <td className="py-[2px] print:py-[1px] px-2">0-64</td>
                      <td className="py-[2px] print:py-[1px] px-2">Emerging</td>
                      <td className="py-[2px] print:py-[1px] px-2">Failed</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ==================== RIGHT PANEL (Attendance, Comments, Parent Signature, Transfer) ==================== */}
        <div className="flex flex-col justify-between gap-3 print:gap-0 pt-0.5 print:pt-0">
          {/* 1. Attendance Record (Top Right, R4-R10) */}
          <table className="w-full border border-black border-collapse text-[8.5px] text-center">
            <thead>
              <tr className="bg-[#F2F2F2] border-b border-black font-bold">
                <th className="py-1 print:py-[2px] px-1 text-left border-r border-black w-[22%]">Month</th>
                {SF9_MONTH_KEYS.map((m) => (
                  <th key={m} className="py-1 print:py-[2px] px-0.5 border-r border-black font-bold">
                    {m}
                  </th>
                ))}
                <th className="py-1 print:py-[2px] px-1">Total</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-black">
                <td className="py-1 print:py-[2px] px-1 text-left font-normal border-r border-black leading-tight">
                  No. of Class Days
                </td>
                {SF9_MONTH_KEYS.map((m) => (
                  <td key={m} className="py-1 print:py-[2px] px-0.5 border-r border-black tabular-nums">
                    {attendanceByMonth[m]?.classDays ?? 0}
                  </td>
                ))}
                <td className="py-1 print:py-[2px] px-1 font-bold tabular-nums">{totalClassDays}</td>
              </tr>
              <tr className="border-b border-black">
                <td className="py-1 print:py-[2px] px-1 text-left font-normal border-r border-black leading-tight">
                  No. of Days Present
                </td>
                {SF9_MONTH_KEYS.map((m) => (
                  <td key={m} className="py-1 print:py-[2px] px-0.5 border-r border-black tabular-nums">
                    {attendanceByMonth[m]?.present ?? ""}
                  </td>
                ))}
                <td className="py-1 print:py-[2px] px-1 font-bold tabular-nums">{totalPresent ?? ""}</td>
              </tr>
              <tr>
                <td className="py-1 print:py-[2px] px-1 text-left font-normal border-r border-black leading-tight">
                  No. of Days Absent
                </td>
                {SF9_MONTH_KEYS.map((m) => (
                  <td key={m} className="py-1 print:py-[2px] px-0.5 border-r border-black tabular-nums">
                    {attendanceByMonth[m]?.absent ?? ""}
                  </td>
                ))}
                <td className="py-1 print:py-[2px] px-1 font-bold tabular-nums">{totalAbsent ?? ""}</td>
              </tr>
            </tbody>
          </table>

          {/* 2. Teacher's Comments / Remarks (R14-R26) */}
          <div className="pt-1 print:pt-0">
            <div className="text-[10px] font-bold uppercase text-center mb-1 print:mb-0.5">
              TEACHER&apos;S COMMENTS / REMARKS
            </div>
            <div className="border border-black divide-y divide-black text-[9.5px] print:leading-snug">
              <div className="p-2.5 min-h-[60px] print:p-2 print:min-h-[54px]">
                <div className="font-semibold">Term 1</div>
                <div className="pl-2 pt-0.5 text-zinc-900">
                  {adviserRecord?.term1_remarks || "\u00A0"}
                </div>
              </div>
              <div className="p-2.5 min-h-[60px] print:p-2 print:min-h-[54px]">
                <div className="font-semibold">Term 2</div>
                <div className="pl-2 pt-0.5 text-zinc-900">
                  {adviserRecord?.term2_remarks || "\u00A0"}
                </div>
              </div>
              <div className="p-2.5 min-h-[60px] print:p-2 print:min-h-[54px]">
                <div className="font-semibold">Term 3</div>
                <div className="pl-2 pt-0.5 text-zinc-900">
                  {adviserRecord?.term3_remarks || "\u00A0"}
                </div>
              </div>
            </div>
          </div>

          {/* 3. Parent/s Guardian's Signature (R28-R31) */}
          <div className="pt-2 print:pt-0.5 space-y-2.5 print:space-y-1.5 text-[9.5px]">
            <div className="text-[10px] font-bold uppercase text-center">
              PARENT/S GUARDIAN&apos;S SIGNATURE
            </div>
            <div className="space-y-3.5 print:space-y-2 px-4">
              <div className="flex items-end gap-2">
                <span className="w-16 shrink-0">Term 1</span>
                <span className="flex-1 border-b border-black">&nbsp;</span>
              </div>
              <div className="flex items-end gap-2">
                <span className="w-16 shrink-0">Term 2</span>
                <span className="flex-1 border-b border-black">&nbsp;</span>
              </div>
              <div className="flex items-end gap-2">
                <span className="w-16 shrink-0">Term 3</span>
                <span className="flex-1 border-b border-black">&nbsp;</span>
              </div>
            </div>
          </div>

          {/* 4. Certificate of Transfer (R33-R43) */}
          <div className="pt-2.5 print:pt-0.5 space-y-2.5 print:space-y-1.5 text-[9.5px]">
            <div className="text-[10px] font-bold uppercase text-center">
              CERTIFICATE OF TRANSFER
            </div>
            <p className="text-[9.5px] leading-snug text-justify">
              This is to certify that the above-named learner has satisfactorily completed the requirements for the grade level indicated.
            </p>
            <div className="space-y-1 print:space-y-0.5 pt-0.5">
              <div className="flex items-baseline gap-2">
                <span className="shrink-0">Admitted to Grade:</span>
                <span className="flex-1 border-b border-black px-2 text-center font-semibold">
                  {adviserRecord?.admitted_to_grade || "\u00A0"}
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="shrink-0">Eligible for Admission to Grade:</span>
                <span className="flex-1 border-b border-black px-2 text-center font-semibold">
                  {adviserRecord?.eligible_for_grade || "\u00A0"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6 pt-5 print:pt-2.5 text-center items-end">
              <div>
                <div className="text-left text-[9px] mb-4 print:mb-2">Approved:</div>
                <div className="font-bold uppercase border-b border-black pb-0.5 text-[9.5px]">
                  {schoolSettings.principal_name}
                </div>
                <div className="text-[9px] pt-0.5">School Head</div>
              </div>
              <div>
                <div className="font-bold uppercase border-b border-black pb-0.5 text-[9.5px]">
                  {section.adviser?.full_name || "\u00A0"}
                </div>
                <div className="text-[9px] pt-0.5">Adviser</div>
              </div>
            </div>
          </div>

          {/* 5. Cancellation of Eligibility to Transfer (R45-R50) */}
          <div className="pt-3 print:pt-0.5 space-y-2.5 print:space-y-1.5 text-[9.5px]">
            <div className="text-[10px] font-bold uppercase text-center">
              CANCELLATION OF ELIGIBILITY TO TRANSFER
            </div>
            <div className="grid grid-cols-12 gap-3 items-baseline">
              <div className="col-span-7 flex items-baseline gap-1">
                <span className="shrink-0">Admitted in:</span>
                <span className="flex-1 border-b border-black px-1">
                  {adviserRecord?.transfer_school || "\u00A0"}
                </span>
              </div>
              <div className="col-span-5 flex items-baseline gap-1">
                <span className="shrink-0">Date:</span>
                <span className="flex-1 border-b border-black px-1">
                  {adviserRecord?.transfer_date || "\u00A0"}
                </span>
              </div>
            </div>
            <div className="w-[52%] text-center pt-4 print:pt-2.5">
              <div className="font-bold uppercase border-b border-black pb-0.5 text-[9.5px]">
                {schoolSettings.principal_name}
              </div>
              <div className="text-[9px] pt-0.5">School Head</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ConsolidatedSF9Panel: React.FC<ConsolidatedSF9PanelProps> = ({
  activeTerm,
  currentUser,
  isPrivileged,
}) => {
  const [classes, setClasses] = useState<ClassOverviewItem[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState<string>("");
  const [consolidated, setConsolidated] = useState<ConsolidatedSectionData | null>(null);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings>({
    id: "default",
    school_name: "FERMIN TAYABAS NATIONAL HIGH SCHOOL",
    school_id: "302851",
    region: "REGION VII",
    division: "DIVISION OF BOHOL",
    district: "DISTRICT OF CALAPE",
    address: "Cabayugan, Calape, Bohol",
    principal_name: "Pee Jay Baslan, EdD",
    principal_designation: "School-in-Charge",
  });

  const [viewMode, setViewMode] = useState<"summary" | "sf9">("sf9");
  const [summaryTerm, setSummaryTerm] = useState<"t1" | "t2" | "t3" | "finalGrade">("finalGrade");
  const [selectedLearnerId, setSelectedLearnerId] = useState<string>("");
  const [includedSubjectKeys, setIncludedSubjectKeys] = useState<Set<string>>(new Set());
  const [isBatchPrinting, setIsBatchPrinting] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Editable SF9 remarks form
  const [t1Remark, setT1Remark] = useState<string>("");
  const [t2Remark, setT2Remark] = useState<string>("");
  const [t3Remark, setT3Remark] = useState<string>("");
  const [admittedTo, setAdmittedTo] = useState<string>("");
  const [eligibleFor, setEligibleFor] = useState<string>("");
  const [isSavingRemarks, setIsSavingRemarks] = useState<boolean>(false);
  const [transfereeDraft, setTransfereeDraft] = useState<
    Record<string, { t1: string; t2: string; t3: string }>
  >({});
  const [isTransfereeEditorOpen, setIsTransfereeEditorOpen] = useState<boolean>(true);
  const [isSavingTransfereeGrades, setIsSavingTransfereeGrades] = useState<boolean>(false);
  const [toast, setToast] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const loadInitial = useCallback(async () => {
    if (!activeTerm?.id) return;
    setIsLoading(true);
    try {
      const [list, settings, handledKeys] = await Promise.all([
        fetchClassesWithStats(activeTerm.id),
        schoolReferenceService.fetchSchoolSettings(),
        isPrivileged
          ? Promise.resolve(new Set<string>())
          : fetchTeacherHandledSectionKeys(currentUser.id, activeTerm.school_year),
      ]);
      const visible = isPrivileged
        ? list
        : list.filter(
            (c) =>
              c.section.adviser_id === currentUser.id ||
              handledKeys.has(
                `${c.section.grade_level}_${c.section.section_name.trim().toLowerCase()}`
              )
          );
      setClasses(visible);
      setSchoolSettings(settings);
      setSelectedSectionId((prev) => {
        if (prev && visible.some((v) => v.section.id === prev)) return prev;
        return visible[0]?.section.id || "";
      });
    } finally {
      setIsLoading(false);
    }
  }, [activeTerm?.id, activeTerm?.school_year, isPrivileged, currentUser.id]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  const selectedSection = useMemo(
    () => classes.find((c) => c.section.id === selectedSectionId)?.section || null,
    [classes, selectedSectionId]
  );

  const isSuperAdmin = currentUser.role === "Super Admin";
  const isSectionAdviser = Boolean(
    selectedSection && selectedSection.adviser_id === currentUser.id
  );
  const canPrintSF9 = Boolean(isSuperAdmin || isSectionAdviser);

  useEffect(() => {
    if (!canPrintSF9 && viewMode === "sf9") {
      setViewMode("summary");
      setIsBatchPrinting(false);
    }
  }, [canPrintSF9, viewMode]);

  const loadConsolidated = useCallback(async (sec: Section) => {
    setIsLoading(true);
    try {
      const data = await fetchConsolidatedSF9ForSection(sec);
      setConsolidated(data);
      setSelectedLearnerId((prev) => {
        if (prev && data.learners.some((l) => l.id === prev)) return prev;
        return data.learners[0]?.id || "";
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSection) {
      loadConsolidated(selectedSection);
    } else {
      setConsolidated(null);
    }
  }, [selectedSection, loadConsolidated]);

  const availableSf9Subjects = useMemo(() => {
    const first = consolidated?.reports[0];
    if (!first) return [];
    return first.rows
      .filter((r) => !r.isSubRow)
      .map((r) => ({
        key: r.key,
        label: r.label,
        group: r.group,
        units: r.units,
      }));
  }, [consolidated]);

  useEffect(() => {
    if (!consolidated || availableSf9Subjects.length === 0) {
      setIncludedSubjectKeys(new Set());
      return;
    }
    const allKeys = availableSf9Subjects.map((s) => s.key);
    try {
      const storageKey = `eftnhs_sf9_subjects_${consolidated.section.id}`;
      const raw = typeof window !== "undefined" ? window.localStorage.getItem(storageKey) : null;
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) {
          const validSaved = parsed.filter((k) => allKeys.includes(k));
          setIncludedSubjectKeys(new Set(validSaved));
          return;
        }
      }
    } catch {
      // Ignore storage read error
    }
    setIncludedSubjectKeys(new Set(allKeys));
  }, [consolidated, availableSf9Subjects]);

  const persistIncludedSubjects = (nextSet: Set<string>) => {
    setIncludedSubjectKeys(nextSet);
    if (!consolidated?.section?.id) return;
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(
          `eftnhs_sf9_subjects_${consolidated.section.id}`,
          JSON.stringify(Array.from(nextSet))
        );
      }
    } catch {
      // Ignore storage quota error
    }
  };

  const toggleSf9SubjectKey = (key: string) => {
    const next = new Set(includedSubjectKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    persistIncludedSubjects(next);
  };

  const filteredSf9Reports = useMemo(() => {
    if (!consolidated) return [];
    return consolidated.reports.map((rep) =>
      filterSF9ReportByIncludedKeys(rep, consolidated.variant, includedSubjectKeys)
    );
  }, [consolidated, includedSubjectKeys]);

  const selectedReport = useMemo(
    () => filteredSf9Reports.find((r) => r.learner.id === selectedLearnerId) || null,
    [filteredSf9Reports, selectedLearnerId]
  );

  useEffect(() => {
    const rec = selectedReport?.adviserRecord;
    setT1Remark(rec?.term1_remarks || "");
    setT2Remark(rec?.term2_remarks || "");
    setT3Remark(rec?.term3_remarks || "");
    setAdmittedTo(rec?.admitted_to_grade || "");
    setEligibleFor(rec?.eligible_for_grade || "");

    const manual = rec?.manual_grades || {};
    const draft: Record<string, { t1: string; t2: string; t3: string }> = {};
    if (selectedReport) {
      for (const row of selectedReport.rows) {
        const saved = manual[row.key];
        draft[row.key] = {
          t1: saved?.t1 !== undefined && saved?.t1 !== null ? String(saved.t1) : "",
          t2: saved?.t2 !== undefined && saved?.t2 !== null ? String(saved.t2) : "",
          t3: saved?.t3 !== undefined && saved?.t3 !== null ? String(saved.t3) : "",
        };
      }
    }
    setTransfereeDraft(draft);
  }, [selectedReport]);

  const summaryColumns = useMemo(() => {
    if (!consolidated || consolidated.reports.length === 0) return [];
    const first = consolidated.reports[0];
    if (!first) return [];
    return first.rows.filter((r) => !r.isSubRow);
  }, [consolidated]);

  const summaryHeaderLayout = useMemo(() => {
    const first = consolidated?.reports[0];
    if (!first || summaryColumns.length === 0) {
      return {
        hasGroupedMapeh: false,
        leafColumns: [] as Array<{ key: string; label: string; csvLabel: string }>,
        mapehGroupCount: 0,
      };
    }

    const mapehCol =
      consolidated?.variant === "JHS_MATATAG"
        ? summaryColumns.find((c) => c.label === "MAPEH")
        : undefined;
    const mapehSubs = mapehCol
      ? first.rows.filter((r) => r.isSubRow && r.parentKey === mapehCol.key)
      : [];

    if (!mapehCol || mapehSubs.length === 0) {
      return {
        hasGroupedMapeh: false,
        leafColumns: summaryColumns.map((c) => ({
          key: c.key,
          label: c.label,
          csvLabel: c.label,
        })),
        mapehGroupCount: 0,
      };
    }

    const leafColumns: Array<{ key: string; label: string; csvLabel: string }> = [];
    for (const col of summaryColumns) {
      if (col.key === mapehCol.key) {
        for (const sub of mapehSubs) {
          const short = /music/i.test(sub.label)
            ? "M A"
            : /physical|pe/i.test(sub.label)
              ? "P E H"
              : sub.label;
          leafColumns.push({
            key: sub.key,
            label: short,
            csvLabel: `MAPEH - ${sub.label}`,
          });
        }
        leafColumns.push({
          key: col.key,
          label: "Term Grade",
          csvLabel: "MAPEH (Term Grade)",
        });
      } else {
        leafColumns.push({
          key: col.key,
          label: col.label,
          csvLabel: col.label,
        });
      }
    }

    return {
      hasGroupedMapeh: true,
      leafColumns,
      mapehGroupCount: mapehSubs.length + 1,
    };
  }, [consolidated, summaryColumns]);

  const summaryRankedReports = useMemo(() => {
    if (!consolidated) return [];
    const scores = consolidated.reports.map((rep) => {
      const vals = summaryColumns
        .map((col) => {
          const row = rep.rows.find((r) => r.key === col.key);
          return row ? row[summaryTerm] : null;
        })
        .filter((v): v is number => v !== null);
      const avg =
        summaryTerm === "finalGrade"
          ? rep.generalAverage
          : vals.length > 0
            ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
            : null;
      return { rep, avg };
    });

    const sortedAvgs = Array.from(
      new Set(scores.map((s) => s.avg).filter((v): v is number => v !== null))
    ).sort((a, b) => b - a);

    return scores.map(({ rep, avg }) => ({
      rep,
      avg,
      rank: avg !== null ? sortedAvgs.indexOf(avg) + 1 : null,
    }));
  }, [consolidated, summaryColumns, summaryTerm]);

  const handleSaveRemarks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSection || !selectedReport) return;
    setIsSavingRemarks(true);
    try {
      await saveSF9AdviserRecord({
        sectionId: selectedSection.id,
        learnerId: selectedReport.learner.id,
        term1_remarks: t1Remark.trim() || null,
        term2_remarks: t2Remark.trim() || null,
        term3_remarks: t3Remark.trim() || null,
        admitted_to_grade: admittedTo.trim() || null,
        eligible_for_grade: eligibleFor.trim() || null,
        manual_attendance: selectedReport.adviserRecord?.manual_attendance,
        manual_grades: selectedReport.adviserRecord?.manual_grades,
        updated_by: currentUser.id,
      });
      setToast({ text: "SF9 adviser comments & transfer info saved.", type: "success" });
      setTimeout(() => setToast(null), 4000);
      await loadConsolidated(selectedSection);
    } catch (err) {
      console.error(err);
      setToast({ text: "Failed to save adviser comments.", type: "error" });
    } finally {
      setIsSavingRemarks(false);
    }
  };

  const handleSaveTransfereeGrades = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSection || !selectedReport || !canPrintSF9) return;
    if (selectedReport.learner.enrollment_status !== "Transferred In") {
      setToast({
        text: "Previous-school SF9 grade entry is only allowed for Transferred In learners.",
        type: "error",
      });
      return;
    }

    const nextManualGrades: Record<string, SF9TransfereeSubjectGrades> = {};
    for (const [rowKey, vals] of Object.entries(transfereeDraft)) {
      const entry: SF9TransfereeSubjectGrades = {};
      for (const termKey of ["t1", "t2", "t3"] as const) {
        const raw = vals[termKey].trim();
        if (!raw) continue;
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 60 || num > 100) {
          setToast({
            text: `Invalid grade "${raw}". DepEd SF9 grades must be between 60 and 100.`,
            type: "error",
          });
          return;
        }
        entry[termKey] = Math.round(num);
      }
      if (entry.t1 !== undefined || entry.t2 !== undefined || entry.t3 !== undefined) {
        nextManualGrades[rowKey] = entry;
      }
    }

    setIsSavingTransfereeGrades(true);
    try {
      const rec = selectedReport.adviserRecord;
      await saveSF9AdviserRecord({
        sectionId: selectedSection.id,
        learnerId: selectedReport.learner.id,
        term1_remarks: rec?.term1_remarks ?? null,
        term2_remarks: rec?.term2_remarks ?? null,
        term3_remarks: rec?.term3_remarks ?? null,
        admitted_to_grade: rec?.admitted_to_grade ?? null,
        eligible_for_grade: rec?.eligible_for_grade ?? null,
        transfer_school: rec?.transfer_school ?? null,
        transfer_date: rec?.transfer_date ?? null,
        manual_attendance: rec?.manual_attendance ?? {},
        manual_grades: nextManualGrades,
        updated_by: currentUser.id,
      });
      setToast({
        text: `Saved previous-school SF9 grades for transferee ${selectedReport.learner.full_name}.`,
        type: "success",
      });
      setTimeout(() => setToast(null), 4000);
      await loadConsolidated(selectedSection);
    } catch (err) {
      console.error(err);
      setToast({ text: "Failed to save transferee SF9 grades.", type: "error" });
    } finally {
      setIsSavingTransfereeGrades(false);
    }
  };

  const handleExportSummaryCSV = () => {
    if (!consolidated) return;
    const headers = [
      "Learner Name",
      "LRN",
      "Sex",
      ...summaryHeaderLayout.leafColumns.map((c) => c.csvLabel),
      "General Average",
      "Rank",
    ];
    const csvRows = [headers.map((h) => `"${sanitizeSpreadsheetValue(h).replace(/"/g, '""')}"`).join(",")];

    summaryRankedReports.forEach(({ rep, avg, rank }) => {
      const cells = [
        rep.learner.full_name,
        rep.learner.lrn,
        rep.learner.gender,
        ...summaryHeaderLayout.leafColumns.map((c) => {
          const row = rep.rows.find((r) => r.key === c.key);
          const v = row ? row[summaryTerm] : null;
          return v !== null ? String(v) : "";
        }),
        avg !== null ? String(avg) : "",
        rank !== null ? String(rank) : "",
      ];
      csvRows.push(
        cells.map((cell) => `"${sanitizeSpreadsheetValue(cell).replace(/"/g, '""')}"`).join(",")
      );
    });

    const blob = new Blob([csvRows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Class_Summary_Gr${consolidated.section.grade_level}_${consolidated.section.section_name}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const triggerPrint = (batchAll: boolean) => {
    setIsBatchPrinting(batchAll);
    setTimeout(() => {
      window.print();
    }, 100);
  };

  if (classes.length === 0 && !isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-sand-200 p-10 text-center space-y-3">
        <Award className="w-10 h-10 mx-auto text-sand-400" />
        <h3 className="text-sm font-bold text-cyprus-900">
          No Advisory or Handled Class Found
        </h3>
        <p className="text-xs text-sand-600 max-w-md mx-auto">
          Consolidated Class Summary is available for sections where you are assigned as Class Adviser or handle a subject. SF9 Report Card printing and adviser functions are available to the Super Admin and assigned Class Advisers.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {toast && (
        <div
          role="status"
          className={`print:hidden p-3 rounded-xl border text-xs flex items-center gap-2 ${
            toast.type === "error"
              ? "bg-crimson-50 border-crimson-200 text-crimson-900"
              : "bg-emerald-50 border-emerald-200 text-emerald-900"
          }`}
        >
          {toast.type === "error" ? (
            <AlertTriangle className="w-4 h-4 shrink-0 text-crimson-600" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Top Controls (Hidden on Print) */}
      <div className="print:hidden bg-white rounded-2xl border border-[#E3DDD1] p-4 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="sf9-section-select" className="block text-[11px] font-semibold text-sand-700 mb-0.5">
              {canPrintSF9 ? "Advisory Class / Section" : "Class / Section (Handled Subjects)"}
            </label>
            <select
              id="sf9-section-select"
              value={selectedSectionId}
              onChange={(e) => setSelectedSectionId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-sand-300 bg-[#FAF8F5] text-cyprus-900 text-xs font-bold"
            >
              {classes.map((c) => {
                const isAdv = c.section.adviser_id === currentUser.id;
                const roleTag = isAdv
                  ? " • Advisory"
                  : isSuperAdmin
                    ? " • Super Admin Access"
                    : isPrivileged
                      ? " • Oversight"
                      : " • Subject Handled";
                return (
                  <option key={c.section.id} value={c.section.id}>
                    Grade {c.section.grade_level} - {c.section.section_name} ({c.learnerCount} learners{roleTag})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex items-center gap-1.5 pt-4 flex-wrap">
            {canPrintSF9 ? (
              <button
                type="button"
                onClick={() => setViewMode("sf9")}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  viewMode === "sf9"
                    ? "bg-cyprus-900 text-white"
                    : "bg-sand-100 text-sand-800 hover:bg-sand-200"
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>SF9 Report Cards</span>
              </button>
            ) : (
              <span
                className="px-3 py-2 rounded-xl text-[11px] font-semibold bg-sand-100 text-sand-700 border border-sand-200 flex items-center gap-1.5"
                title="Only the Super Admin or the assigned Class Adviser for this section can print SF9 Report Cards."
              >
                <Lock className="w-3.5 h-3.5 text-sand-600" />
                <span>SF9 Printing: Assigned Adviser &amp; Super Admin Only</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setViewMode("summary")}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                viewMode === "summary"
                  ? "bg-cyprus-900 text-white"
                  : "bg-sand-100 text-sand-800 hover:bg-sand-200"
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Consolidated Class Summary</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedSection && (
            <button
              type="button"
              onClick={() => loadConsolidated(selectedSection)}
              className="px-3 py-2 rounded-xl border border-sand-300 text-xs font-semibold text-cyprus-900 hover:bg-sand-50 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Recalculate</span>
            </button>
          )}
          {viewMode === "summary" && consolidated && consolidated.learners.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleExportSummaryCSV}
                className="px-3.5 py-2 rounded-xl border border-sand-300 text-xs font-semibold text-cyprus-900 hover:bg-sand-50 flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => triggerPrint(false)}
                className="px-4 py-2 rounded-xl bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Class Summary</span>
              </button>
            </>
          )}
          {viewMode === "sf9" && canPrintSF9 && consolidated && consolidated.learners.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => triggerPrint(false)}
                disabled={!selectedReport}
                className="px-3.5 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#0A2E22] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Learner SF9</span>
              </button>
              <button
                type="button"
                onClick={() => triggerPrint(true)}
                className="px-4 py-2 rounded-xl bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print All SF9 ({consolidated.learners.length})</span>
              </button>
            </>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="py-14 text-center text-xs text-sand-600 space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto text-cyprus-800" />
          <p>Consolidating Term 1, Term 2, Term 3 class records and SF2 attendance...</p>
        </div>
      ) : !consolidated || consolidated.learners.length === 0 ? (
        <div className="bg-white rounded-2xl border border-sand-200 p-10 text-center space-y-2">
          <Users className="w-8 h-8 mx-auto text-sand-400" />
          <p className="text-xs font-semibold text-cyprus-900">
            No learners enrolled in this section yet.
          </p>
          <p className="text-[11px] text-sand-600">
            Open the &ldquo;Class Management&rdquo; tab to enroll learners and connect subjects first.
          </p>
        </div>
      ) : viewMode === "summary" || !canPrintSF9 ? (
        /* CONSOLIDATED CLASS SUMMARY VIEW */
        <div className="bg-white rounded-2xl border border-sand-200 p-5 shadow-xs space-y-4 print:border-none print:shadow-none print:p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sand-200 pb-3">
            <div>
              <h3 className="text-sm font-bold text-cyprus-900 font-display uppercase">
                CLASS SUMMARY — Grade {consolidated.section.grade_level} {consolidated.section.section_name}
              </h3>
              <p className="text-xs text-sand-600">
                SY {consolidated.schoolYear} • Adviser: {consolidated.section.adviser?.full_name || "Unassigned"}
                {consolidated.section.track_strand ? ` • ${consolidated.section.track_strand}` : ""}
              </p>
            </div>
            <div className="print:hidden flex items-center gap-1.5">
              {(
                [
                  { id: "t1", label: "First Term" },
                  { id: "t2", label: "Second Term" },
                  { id: "t3", label: "Third Term" },
                  { id: "finalGrade", label: "Final Rating" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSummaryTerm(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    summaryTerm === t.id
                      ? "bg-cyprus-900 text-white"
                      : "bg-sand-100 text-sand-700 hover:bg-sand-200"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px] border border-sand-300">
              <thead>
                {summaryHeaderLayout.hasGroupedMapeh ? (
                  <>
                    <tr className="bg-sand-100 border-b border-sand-300 font-bold text-cyprus-900">
                      <th rowSpan={2} className="py-2 px-2 border-r border-sand-300 w-8 text-center">#</th>
                      <th rowSpan={2} className="py-2 px-2 border-r border-sand-300 min-w-[170px]">Learner&apos;s Name</th>
                      <th rowSpan={2} className="py-2 px-2 border-r border-sand-300">LRN</th>
                      <th rowSpan={2} className="py-2 px-2 border-r border-sand-300 text-center">Sex</th>
                      {summaryColumns.map((col) =>
                        col.label === "MAPEH" ? (
                          <th
                            key={col.key}
                            colSpan={summaryHeaderLayout.mapehGroupCount}
                            className="py-1.5 px-2 border-r border-sand-300 text-center bg-sand-200/50"
                          >
                            MAPEH
                          </th>
                        ) : (
                          <th
                            key={col.key}
                            rowSpan={2}
                            className="py-2 px-2 border-r border-sand-300 text-center min-w-[72px]"
                          >
                            <div>{col.label}</div>
                          </th>
                        )
                      )}
                      <th rowSpan={2} className="py-2 px-2 border-r border-sand-300 text-center bg-sand-200/70">Average</th>
                      <th rowSpan={2} className="py-2 px-2 text-center bg-sand-200/70">Rank</th>
                    </tr>
                    <tr className="bg-sand-100 border-b border-sand-300 font-bold text-cyprus-900">
                      {summaryHeaderLayout.leafColumns
                        .filter((c) => c.csvLabel.startsWith("MAPEH"))
                        .map((sub) => (
                          <th
                            key={sub.key}
                            className="py-1.5 px-2 border-r border-sand-300 text-center min-w-[64px] text-[10px]"
                          >
                            {sub.label}
                          </th>
                        ))}
                    </tr>
                  </>
                ) : (
                  <tr className="bg-sand-100 border-b border-sand-300 font-bold text-cyprus-900">
                    <th className="py-2 px-2 border-r border-sand-300 w-8 text-center">#</th>
                    <th className="py-2 px-2 border-r border-sand-300 min-w-[170px]">Learner&apos;s Name</th>
                    <th className="py-2 px-2 border-r border-sand-300">LRN</th>
                    <th className="py-2 px-2 border-r border-sand-300 text-center">Sex</th>
                    {summaryColumns.map((col) => (
                      <th key={col.key} className="py-2 px-2 border-r border-sand-300 text-center min-w-[72px]">
                        <div>{col.label}</div>
                        {consolidated.variant !== "JHS_MATATAG" && (
                          <div className="text-[9px] font-normal text-sand-600">{col.units}u</div>
                        )}
                      </th>
                    ))}
                    <th className="py-2 px-2 border-r border-sand-300 text-center bg-sand-200/70">Average</th>
                    <th className="py-2 px-2 text-center bg-sand-200/70">Rank</th>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-sand-200">
                {(["Male", "Female"] as const).map((sex) => {
                  const groupRows = summaryRankedReports.filter((item) => item.rep.learner.gender === sex);
                  return (
                    <React.Fragment key={sex}>
                      <tr className="bg-sand-50 font-bold text-cyprus-900">
                        <td colSpan={summaryHeaderLayout.leafColumns.length + 6} className="py-1.5 px-2">
                          {sex.toUpperCase()} ({groupRows.length})
                        </td>
                      </tr>
                      {groupRows.map(({ rep, avg, rank }, idx) => (
                        <tr key={rep.learner.id} className="hover:bg-sand-50/70">
                          <td className="py-1.5 px-2 border-r border-sand-200 text-center font-mono">{idx + 1}</td>
                          <td className="py-1.5 px-2 border-r border-sand-200 font-semibold text-cyprus-900">
                            {rep.learner.full_name}
                          </td>
                          <td className="py-1.5 px-2 border-r border-sand-200 font-mono text-sand-700">
                            {rep.learner.lrn}
                          </td>
                          <td className="py-1.5 px-2 border-r border-sand-200 text-center">
                            {sex === "Male" ? "M" : "F"}
                          </td>
                          {summaryHeaderLayout.leafColumns.map((col) => {
                            const row = rep.rows.find((r) => r.key === col.key);
                            const v = row ? row[summaryTerm] : null;
                            return (
                              <td
                                key={col.key}
                                className={`py-1.5 px-2 border-r border-sand-200 text-center font-mono ${
                                  v !== null && v < 75 ? "text-crimson-600 font-bold" : "text-cyprus-900"
                                }`}
                              >
                                {v !== null ? v : "—"}
                              </td>
                            );
                          })}
                          <td className="py-1.5 px-2 border-r border-sand-200 text-center font-mono font-extrabold bg-sand-50">
                            {avg !== null ? avg : "—"}
                          </td>
                          <td className="py-1.5 px-2 text-center font-mono font-bold bg-sand-50">
                            {rank !== null ? rank : "—"}
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* SF9 REPORT CARDS VIEW */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 print:block">
          {/* Learner Selector & Subjects Included Sidebar (Hidden on Print) */}
          <div className="print:hidden lg:col-span-3 space-y-4">
            {/* SF9 Subject Filter */}
            {availableSf9Subjects.length > 0 && (
              <div className="bg-white rounded-2xl border border-sand-200 p-3 shadow-xs space-y-2">
                <div className="flex items-center justify-between gap-2 px-1 pb-1.5 border-b border-sand-200">
                  <span className="text-xs font-bold text-cyprus-900">
                    Subjects in SF9 ({includedSubjectKeys.size}/{availableSf9Subjects.length})
                  </span>
                  <div className="flex items-center gap-2 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() =>
                        persistIncludedSubjects(new Set(availableSf9Subjects.map((s) => s.key)))
                      }
                      className="text-emerald-700 hover:underline cursor-pointer"
                    >
                      All
                    </button>
                    <span className="text-sand-300">|</span>
                    <button
                      type="button"
                      onClick={() => persistIncludedSubjects(new Set())}
                      className="text-crimson-700 hover:underline cursor-pointer"
                    >
                      None
                    </button>
                  </div>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                  {availableSf9Subjects.map((subj) => {
                    const checked = includedSubjectKeys.has(subj.key);
                    return (
                      <label
                        key={subj.key}
                        className="flex items-start gap-2 px-2 py-1.5 rounded-lg hover:bg-sand-50 text-xs text-cyprus-900 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSf9SubjectKey(subj.key)}
                          className="mt-0.5 rounded border-sand-300 text-[#0F3D2E] focus:ring-cyprus-700 shrink-0"
                        />
                        <span className="min-w-0 leading-snug">
                          <span className="font-medium block truncate" title={subj.label}>
                            {subj.label}
                          </span>
                          {consolidated.variant !== "JHS_MATATAG" && (
                            <span className="text-[10px] text-sand-600">
                              {subj.group} • {subj.units}u
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="bg-white rounded-2xl border border-sand-200 p-3 shadow-xs space-y-2 max-h-[540px] overflow-y-auto">
              <div className="text-xs font-bold text-cyprus-900 px-2 pb-1 border-b border-sand-200">
                Learners ({filteredSf9Reports.length})
              </div>
              {filteredSf9Reports.map((rep) => {
                const active = rep.learner.id === selectedLearnerId;
                return (
                  <button
                    key={rep.learner.id}
                    type="button"
                    onClick={() => {
                      setIsBatchPrinting(false);
                      setSelectedLearnerId(rep.learner.id);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      active
                        ? "bg-cyprus-900 text-white"
                        : "hover:bg-sand-100 text-cyprus-900"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate flex items-center gap-1.5">
                        <span className="truncate">{rep.learner.full_name}</span>
                        {rep.learner.enrollment_status === "Transferred In" && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                              active
                                ? "bg-amber-300/25 text-amber-200"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            Transferee
                          </span>
                        )}
                      </div>
                      <div className={`text-[10px] font-mono ${active ? "text-sand-300" : "text-sand-600"}`}>
                        {rep.learner.lrn} • {rep.learner.gender === "Male" ? "M" : "F"}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md font-mono font-bold text-[11px] shrink-0 ${
                        active
                          ? "bg-white/15 text-white"
                          : rep.generalAverage !== null && rep.generalAverage >= 75
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-sand-100 text-sand-700"
                      }`}
                    >
                      {rep.generalAverage ?? "—"}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Adviser Comments & Transfer Editor */}
            {selectedReport && (
              <form
                onSubmit={handleSaveRemarks}
                className="bg-white rounded-2xl border border-sand-200 p-4 shadow-xs space-y-3"
              >
                <div className="text-xs font-bold text-cyprus-900 border-b border-sand-200 pb-1.5">
                  Adviser SF9 Comments &amp; Transfer
                </div>
                {(
                  [
                    {
                      id: "sf9-t1-rem",
                      selectId: "sf9-t1-preset",
                      label: "Term 1 Comment",
                      value: t1Remark,
                      setter: setT1Remark,
                    },
                    {
                      id: "sf9-t2-rem",
                      selectId: "sf9-t2-preset",
                      label: "Term 2 Comment",
                      value: t2Remark,
                      setter: setT2Remark,
                    },
                    {
                      id: "sf9-t3-rem",
                      selectId: "sf9-t3-preset",
                      label: "Term 3 Comment",
                      value: t3Remark,
                      setter: setT3Remark,
                    },
                  ] as const
                ).map((termField) => (
                  <div key={termField.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={termField.id}
                        className="block text-[11px] font-semibold text-cyprus-900"
                      >
                        {termField.label}
                      </label>
                      {termField.value.trim() !== "" && (
                        <button
                          type="button"
                          onClick={() => termField.setter("")}
                          className="text-[10px] font-semibold text-crimson-700 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <select
                      id={termField.selectId}
                      aria-label={`Select built-in ${termField.label}`}
                      value={
                        SF9_BUILT_IN_COMMENT_GROUPS.some((g) =>
                          g.comments.includes(termField.value)
                        )
                          ? termField.value
                          : ""
                      }
                      onChange={(e) => {
                        if (e.target.value) {
                          termField.setter(e.target.value);
                        }
                      }}
                      className="w-full px-2 py-1.5 rounded-lg border border-sand-300 bg-[#FAF8F5] text-[11px] text-cyprus-900"
                    >
                      <option value="">-- Select built-in comment --</option>
                      {SF9_BUILT_IN_COMMENT_GROUPS.map((grp) => (
                        <optgroup key={grp.label} label={grp.label}>
                          {grp.comments.map((comment) => (
                            <option key={comment} value={comment}>
                              {comment}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <textarea
                      id={termField.id}
                      rows={2}
                      value={termField.value}
                      onChange={(e) => termField.setter(e.target.value)}
                      placeholder="Select a built-in comment above or type custom remarks..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-sand-300 text-xs resize-y"
                    />
                  </div>
                ))}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="sf9-admitted" className="block text-[11px] font-semibold text-cyprus-900 mb-0.5">
                      Admitted to Grade
                    </label>
                    <input
                      id="sf9-admitted"
                      type="text"
                      value={admittedTo}
                      onChange={(e) => setAdmittedTo(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-sand-300 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="sf9-eligible" className="block text-[11px] font-semibold text-cyprus-900 mb-0.5">
                      Eligible for Grade
                    </label>
                    <input
                      id="sf9-eligible"
                      type="text"
                      value={eligibleFor}
                      onChange={(e) => setEligibleFor(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-sand-300 text-xs"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={isSavingRemarks}
                  className="w-full py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#0A2E22] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingRemarks ? "Saving..." : "Save Comments"}</span>
                </button>
              </form>
            )}
          </div>

          {/* Printable SF9 Card Area */}
          <div className="lg:col-span-9 print:col-span-12 space-y-4 print:space-y-0 overflow-x-auto print:overflow-visible">
            <div className="print:hidden text-[11px] text-sand-700 bg-[#FAF8F5] border border-sand-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
              <span>
                <strong>Print Preview Format:</strong> DepEd SF9 Official Bifold Landscape (
                {consolidated.variant === "JHS_MATATAG"
                  ? "JHS — Grades 7–10"
                  : consolidated.variant === "SSHS_TECHPRO"
                    ? "SHS — TechPro Track"
                    : consolidated.variant === "SSHS_ACADEMIC"
                      ? "SHS — Academic Track"
                      : "SHS — Grade 12"}
                )
              </span>
              <span className="text-[10px] text-sand-600">Matches A4 Landscape print output</span>
            </div>

            {/* Transferee Previous-School Grade Entry (Strictly for Transferred In learners + Adviser/Super Admin) */}
            {!isBatchPrinting &&
              canPrintSF9 &&
              selectedReport &&
              selectedReport.learner.enrollment_status === "Transferred In" && (
                <form
                  onSubmit={handleSaveTransfereeGrades}
                  className="print:hidden bg-white rounded-2xl border border-amber-300 p-4 shadow-xs space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 pb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold uppercase">
                        Transferee Only
                      </span>
                      <h4 className="text-xs font-bold text-cyprus-900">
                        Previous-School SF9 Grades — {selectedReport.learner.full_name}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsTransfereeEditorOpen((prev) => !prev)}
                      className="text-[11px] font-semibold text-cyprus-900 hover:underline cursor-pointer"
                    >
                      {isTransfereeEditorOpen ? "Hide Editor" : "Show Editor"}
                    </button>
                  </div>

                  {isTransfereeEditorOpen && (
                    <>
                      <p className="text-[11px] text-sand-700">
                        Enter grades from the learner&apos;s previous school (60–100) for terms not recorded in FTNHS E-Class Records. Leave blank to use the FTNHS E-Class Record grade.
                      </p>
                      <div className="overflow-x-auto border border-sand-200 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="bg-sand-100 text-cyprus-900 border-b border-sand-200">
                            <tr>
                              <th className="py-2 px-3 font-bold">Learning Area / Subject</th>
                              <th className="py-2 px-2 text-center font-bold w-20">Term 1</th>
                              <th className="py-2 px-2 text-center font-bold w-20">Term 2</th>
                              <th className="py-2 px-2 text-center font-bold w-20">Term 3</th>
                              <th className="py-2 px-2 text-center font-bold w-20">Final</th>
                              <th className="py-2 px-2 text-center font-bold w-24">Remarks</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-sand-200">
                            {selectedReport.rows
                              .filter(
                                (r) =>
                                  !(
                                    (r.key === "sshs-comm-combined" &&
                                      selectedReport.rows.some((x) => x.isSubRow)) ||
                                    selectedReport.rows.some(
                                      (x) => x.isSubRow && x.parentKey === r.key
                                    )
                                  )
                              )
                              .map((row) => {
                                const draft = transfereeDraft[row.key] || {
                                  t1: "",
                                  t2: "",
                                  t3: "",
                                };
                                const resolvePreview = (
                                  raw: string,
                                  ecrVal: number | null | undefined
                                ): number | null => {
                                  const trimmed = raw.trim();
                                  if (trimmed !== "") {
                                    const n = Number(trimmed);
                                    if (Number.isFinite(n) && n >= 60 && n <= 100) {
                                      return Math.round(n);
                                    }
                                  }
                                  return ecrVal ?? null;
                                };
                                const p1 = resolvePreview(draft.t1, row.ecrT1);
                                const p2 = resolvePreview(draft.t2, row.ecrT2);
                                const p3 = resolvePreview(draft.t3, row.ecrT3);
                                const allThreeComplete =
                                  p1 !== null && p2 !== null && p3 !== null;
                                const previewFinal = allThreeComplete
                                  ? Math.round((p1 + p2 + p3) / 3)
                                  : null;
                                const previewRemarks =
                                  previewFinal !== null
                                    ? getSF9PerformanceDescriptor(
                                        previewFinal,
                                        consolidated.variant === "OLD_SHS"
                                      ).remarks
                                    : "";

                                return (
                                  <tr key={row.key} className="hover:bg-sand-50">
                                    <td
                                      className={`py-1.5 px-3 ${
                                        row.isSubRow
                                          ? "pl-6 italic text-sand-700"
                                          : "font-semibold text-cyprus-900"
                                      }`}
                                    >
                                      {row.label}
                                    </td>
                                    {(["t1", "t2", "t3"] as const).map((tk, tIdx) => {
                                      const ecrVal =
                                        tIdx === 0
                                          ? row.ecrT1
                                          : tIdx === 1
                                            ? row.ecrT2
                                            : row.ecrT3;
                                      return (
                                        <td key={tk} className="py-1 px-1.5 text-center">
                                          <input
                                            type="number"
                                            min="60"
                                            max="100"
                                            step="1"
                                            value={draft[tk]}
                                            placeholder={
                                              ecrVal !== null && ecrVal !== undefined
                                                ? String(ecrVal)
                                                : "—"
                                            }
                                            title={
                                              ecrVal !== null && ecrVal !== undefined
                                                ? `FTNHS ECR Grade: ${ecrVal}. Type a grade (60–100) to override from previous school.`
                                                : "Enter previous-school grade (60–100)"
                                            }
                                            onFocus={(e) => e.currentTarget.select()}
                                            onChange={(e) => {
                                              const val = e.target.value;
                                              setTransfereeDraft((prev) => ({
                                                ...prev,
                                                [row.key]: {
                                                  ...(prev[row.key] || {
                                                    t1: "",
                                                    t2: "",
                                                    t3: "",
                                                  }),
                                                  [tk]: val,
                                                },
                                              }));
                                            }}
                                            aria-label={`${row.label} Term ${tIdx + 1} Transferee Grade`}
                                            className={`w-16 px-1.5 py-1 text-center font-mono text-xs rounded border focus:ring-1 focus:ring-cyprus-700 ${
                                              draft[tk].trim() !== ""
                                                ? "border-amber-400 bg-amber-50 font-bold text-cyprus-950"
                                                : "border-sand-300 bg-white text-cyprus-900"
                                            }`}
                                          />
                                        </td>
                                      );
                                    })}
                                    <td className="py-1.5 px-2 text-center font-mono font-bold text-cyprus-950">
                                      {previewFinal ?? "—"}
                                    </td>
                                    <td className="py-1.5 px-2 text-center text-[11px] font-semibold">
                                      <span
                                        className={
                                          previewRemarks === "Passed"
                                            ? "text-emerald-700"
                                            : previewRemarks === "Failed"
                                              ? "text-crimson-700"
                                              : "text-sand-500"
                                        }
                                      >
                                        {previewRemarks}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                          </tbody>
                        </table>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="submit"
                          disabled={isSavingTransfereeGrades}
                          className="px-4 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#0A2E22] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>
                            {isSavingTransfereeGrades
                              ? "Saving Transferee Grades..."
                              : "Save Transferee Grades"}
                          </span>
                        </button>
                      </div>
                    </>
                  )}
                </form>
              )}
            {isBatchPrinting ? (
              filteredSf9Reports.map((rep, idx) => (
                <SF9CardSheet
                  key={rep.learner.id}
                  data={consolidated}
                  report={rep}
                  schoolSettings={schoolSettings}
                  isBatchLast={idx === filteredSf9Reports.length - 1}
                />
              ))
            ) : (
              selectedReport && (
                <SF9CardSheet
                  data={consolidated}
                  report={selectedReport}
                  schoolSettings={schoolSettings}
                  isBatchLast
                />
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * ecrParserService.ts
 * Parses DepEd Electronic Class Record (ECR) Excel workbooks (.xlsx, .xls, .xlsm)
 * including SY 2026-2027 Strengthened SHS (SSHS DO 15 s. 2026) and classic DepEd ECRs,
 * and auto-detects whether an uploaded file is an E-Class Record or a DepEd SF1 Register.
 * Enforces CWE-1236 formula injection neutralization on all string fields.
 */

import * as XLSX from "xlsx";
import { parseCSV, sanitizeSpreadsheetValue } from "./fileSanitizer";
import {
  normalizePersonNameForMatch,
  parseSF1Matrix,
  parseSF1Workbook,
  scorePersonNameMatch,
  type SF1ParseResult,
} from "./sf1ParserService";
import { computeStudentRowGrades } from "./transmutationEngine";

export interface ParsedECRLearnerInput {
  index: number;
  lrn: string;
  isValidOfficialLrn: boolean;
  fullName: string;
  gender: "Male" | "Female";
}

export interface ParsedECRStudentGrade {
  lrn: string;
  isValidOfficialLrn: boolean;
  fullName: string;
  gender: "Male" | "Female";
  wwScores: number[];
  ptScores: number[];
  qaScore: number;
  exBreakdown?: {
    st1: number | null;
    st2: number | null;
    te: number | null;
  };
  sheetInitialGrade: number | null;
  sheetTermGrade: number | null;
  computedInitialGrade: number;
  computedTransmutedGrade: number;
  remarks: "Passed" | "Failed" | "Did Not Meet Expectations";
  hasEnteredScores: boolean;
}

export interface ParsedECRTermSheet {
  sheetName: string;
  termNumber: 1 | 2 | 3;
  wwWeight: number;
  ptWeight: number;
  qaWeight: number;
  wwMaxScores: number[];
  ptMaxScores: number[];
  exMaxScores: [number, number, number];
  qaMaxScore: number;
  exMode: "weighted_st_te" | "single_qa";
  hasScores: boolean;
  students: ParsedECRStudentGrade[];
}

export interface ECRParseResult {
  detectedFormat: "DepEd SSHS E-Class Record (DO 15 s. 2026)" | "DepEd E-Class Record";
  fileName: string;
  metadata: {
    region?: string;
    division?: string;
    schoolId?: string;
    schoolName?: string;
    schoolYear?: string;
    teacherName?: string;
    gradeLevel?: number;
    sectionName?: string;
    subjectCategory?: string;
    cluster?: string;
    subjectName?: string;
    noTermsTaught?: number;
    unitsPerTerm?: number;
    unitsPerYear?: number;
  };
  roster: ParsedECRLearnerInput[];
  terms: ParsedECRTermSheet[];
  warnings: string[];
}

export type UnifiedClassFileParseResult =
  | { kind: "ecr"; fileName: string; ecr: ECRParseResult }
  | { kind: "sf1"; fileName: string; sf1: SF1ParseResult };

function cleanStr(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  return sanitizeSpreadsheetValue(raw).replace(/\s+/g, " ").trim();
}

function cleanName(raw: unknown): string {
  const s = cleanStr(raw).replace(/,+$/, "").trim();
  if (!s) return "";
  return s.replace(/\s*,\s*/g, ", ").replace(/\s+/g, " ").trim();
}

function normalizeLrnValue(raw: unknown): { lrn: string; isValidOfficialLrn: boolean } {
  const s = String(raw ?? "")
    .replace(/\.0+$/, "")
    .trim();
  const safe = sanitizeSpreadsheetValue(s);
  const digitsOnly = safe.replace(/\D/g, "");
  return {
    lrn: safe,
    isValidOfficialLrn: digitsOnly.length >= 10 && digitsOnly.length <= 14,
  };
}

function toNum(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const s = String(raw).replace(/%/g, "").trim();
  if (!s || s === "-" || s === "--" || /^#/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseWeight(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "string" && raw.includes("%")) {
    const n = toNum(raw);
    return n !== null ? Number((n / 100).toFixed(4)) : null;
  }
  const n = toNum(raw);
  if (n === null) return null;
  if (n > 1 && n <= 100) return Number((n / 100).toFixed(4));
  if (n >= 0 && n <= 1) return Number(n.toFixed(4));
  return null;
}

function findNextValueInRow(row: unknown[], startCol: number, maxSpan = 8): string {
  for (let c = startCol + 1; c < Math.min(row.length, startCol + maxSpan); c++) {
    const val = cleanStr(row[c]);
    if (val && val !== ":") return val;
  }
  return "";
}

function parseInputDataSheet(rows: unknown[][]): {
  metadata: ECRParseResult["metadata"];
  roster: ParsedECRLearnerInput[];
} {
  const metadata: ECRParseResult["metadata"] = {};
  const roster: ParsedECRLearnerInput[] = [];

  let maleLrnCol = -1;
  let maleNameCol = -1;
  let femaleLrnCol = -1;
  let femaleNameCol = -1;
  let learnerHeaderRow = -1;

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];

    // Locate learner columns
    if (learnerHeaderRow === -1) {
      for (let c = 0; c < row.length; c++) {
        const txt = String(row[c] ?? "").toUpperCase();
        if (txt.includes("MALE LEARNERS") && !txt.includes("FEMALE")) {
          maleNameCol = c;
          for (let k = c - 1; k >= Math.max(0, c - 3); k--) {
            if (String(row[k] ?? "").toUpperCase().includes("LRN")) {
              maleLrnCol = k;
              break;
            }
          }
        } else if (txt.includes("FEMALE LEARNERS")) {
          femaleNameCol = c;
          for (let k = c - 1; k >= Math.max(0, c - 3); k--) {
            if (String(row[k] ?? "").toUpperCase().includes("LRN")) {
              femaleLrnCol = k;
              break;
            }
          }
        }
      }
      if (maleNameCol >= 0 || femaleNameCol >= 0) {
        learnerHeaderRow = r;
      }
    }

    // Left-hand metadata fields (cols 0..4 labels)
    for (let c = 0; c < Math.min(row.length, 5); c++) {
      const label = String(row[c] ?? "").replace(/\s+/g, " ").trim().toUpperCase();
      if (!label) continue;

      if (label === "REGION") metadata.region = metadata.region || findNextValueInRow(row, c);
      else if (label === "DIVISION") metadata.division = metadata.division || findNextValueInRow(row, c);
      else if (label === "SCHOOL ID") metadata.schoolId = metadata.schoolId || findNextValueInRow(row, c).replace(/\.0+$/, "");
      else if (label === "SCHOOL NAME") metadata.schoolName = metadata.schoolName || findNextValueInRow(row, c);
      else if (label === "SCHOOL YEAR" && !metadata.schoolYear) {
        const parts: string[] = [];
        for (let k = c + 1; k < Math.min(row.length, c + 6); k++) {
          const v = cleanStr(row[k]);
          if (v && v !== ":") parts.push(v);
        }
        if (parts.length > 0) metadata.schoolYear = parts.join(" ").replace(/\s+/g, " ");
      } else if (label === "TEACHER" || label === "SUBJECT TEACHER") metadata.teacherName = metadata.teacherName || findNextValueInRow(row, c);
      else if (label === "GRADE LEVEL") {
        const gl = toNum(findNextValueInRow(row, c));
        if (gl !== null && gl >= 1 && gl <= 12) metadata.gradeLevel = gl;
      } else if (label === "SECTION NAME" || label === "SECTION") {
        metadata.sectionName = metadata.sectionName || findNextValueInRow(row, c);
      } else if (label === "SUBJECT CATEGORY") {
        metadata.subjectCategory = metadata.subjectCategory || findNextValueInRow(row, c);
      } else if (label === "CLUSTER") {
        metadata.cluster = metadata.cluster || findNextValueInRow(row, c);
      } else if (label === "SUBJECT") {
        metadata.subjectName = metadata.subjectName || findNextValueInRow(row, c);
      } else if (label === "OTHER ELECTIVE") {
        const other = findNextValueInRow(row, c);
        if (other && (!metadata.subjectName || /other elective/i.test(metadata.subjectName))) {
          metadata.subjectName = other;
        }
      } else if (label === "NO. TERMS TAUGHT" && metadata.noTermsTaught === undefined) {
        const n = toNum(findNextValueInRow(row, c));
        if (n !== null) metadata.noTermsTaught = n;
      } else if (label === "UNITS PER TERM" && metadata.unitsPerTerm === undefined) {
        const n = toNum(findNextValueInRow(row, c));
        if (n !== null) metadata.unitsPerTerm = n;
      } else if (label === "UNITS PER YEAR" && metadata.unitsPerYear === undefined) {
        const n = toNum(findNextValueInRow(row, c));
        if (n !== null) metadata.unitsPerYear = n;
      }
    }
  }

  // Extract Male & Female learners from INPUT DATA
  if (learnerHeaderRow !== -1) {
    const males: ParsedECRLearnerInput[] = [];
    const females: ParsedECRLearnerInput[] = [];

    for (let r = learnerHeaderRow + 1; r < Math.min(rows.length, learnerHeaderRow + 60); r++) {
      const row = rows[r] || [];
      if (maleNameCol >= 0) {
        const name = cleanName(row[maleNameCol]);
        if (name && !/^\d+$/.test(name)) {
          const lrnInfo = normalizeLrnValue(maleLrnCol >= 0 ? row[maleLrnCol] : "");
          males.push({
            index: males.length + 1,
            lrn: lrnInfo.lrn,
            isValidOfficialLrn: lrnInfo.isValidOfficialLrn,
            fullName: name,
            gender: "Male",
          });
        }
      }
      if (femaleNameCol >= 0) {
        const name = cleanName(row[femaleNameCol]);
        if (name && !/^\d+$/.test(name)) {
          const lrnInfo = normalizeLrnValue(femaleLrnCol >= 0 ? row[femaleLrnCol] : "");
          females.push({
            index: females.length + 1,
            lrn: lrnInfo.lrn,
            isValidOfficialLrn: lrnInfo.isValidOfficialLrn,
            fullName: name,
            gender: "Female",
          });
        }
      }
    }

    roster.push(...males, ...females);
  }

  return { metadata, roster };
}

function safeSheetToMatrix(
  sheet: XLSX.WorkSheet,
  XLSXUtils: XLSX.XLSX$Utils,
  maxRows = 450,
  maxCols = 80
): unknown[][] {
  const ref = sheet["!ref"];
  let range: XLSX.Range | undefined = undefined;
  if (ref) {
    try {
      const decoded = XLSXUtils.decode_range(ref);
      range = {
        s: { r: decoded.s.r, c: decoded.s.c },
        e: {
          r: Math.min(decoded.e.r, decoded.s.r + maxRows - 1),
          c: Math.min(decoded.e.c, decoded.s.c + maxCols - 1),
        },
      };
    } catch {
      range = undefined;
    }
  }
  return XLSXUtils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    raw: true,
    ...(range ? { range } : {}),
  });
}

function inferTermNumberFromSheetName(sheetName: string): 1 | 2 | 3 | null {
  const lower = sheetName.toLowerCase().trim();
  if (/^(term|q|quarter)\s*[-_:]?\s*1\b|^1st\s*(term|quarter|grading)?\b/.test(lower)) return 1;
  if (/^(term|q|quarter)\s*[-_:]?\s*2\b|^2nd\s*(term|quarter|grading)?\b/.test(lower)) return 2;
  if (/^(term|q|quarter)\s*[-_:]?\s*3\b|^3rd\s*(term|quarter|grading)?\b/.test(lower)) return 3;
  return null;
}

function parseTermSheet(
  sheetName: string,
  termNumber: 1 | 2 | 3,
  rows: unknown[][],
  rosterByNormName: Map<string, ParsedECRLearnerInput>,
  fallbackMeta: ECRParseResult["metadata"]
): ParsedECRTermSheet | null {
  // 1. Locate HIGHEST POSSIBLE SCORE row
  let hpsRowIdx = -1;
  for (let r = 0; r < Math.min(rows.length, 30); r++) {
    const row = rows[r] || [];
    const joined = row.slice(0, 5).map((v) => String(v ?? "").toUpperCase()).join(" ");
    if (joined.includes("HIGHEST POSSIBLE SCORE")) {
      hpsRowIdx = r;
      break;
    }
  }
  if (hpsRowIdx === -1) return null;

  // Also grab fallback metadata from top rows of Term sheet if INPUT DATA missed anything
  for (let r = 0; r < hpsRowIdx; r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const label = String(row[c] ?? "").trim().toUpperCase();
      if (label === "GRADE LEVEL" && fallbackMeta.gradeLevel === undefined) {
        const gl = toNum(findNextValueInRow(row, c, 6));
        if (gl !== null) fallbackMeta.gradeLevel = gl;
      } else if (label === "SECTION" && !fallbackMeta.sectionName) {
        fallbackMeta.sectionName = findNextValueInRow(row, c, 6);
      } else if (label === "SUBJECT" && !fallbackMeta.subjectName) {
        fallbackMeta.subjectName = findNextValueInRow(row, c, 6);
      } else if (label === "TEACHER" && !fallbackMeta.teacherName) {
        fallbackMeta.teacherName = findNextValueInRow(row, c, 6);
      }
    }
  }

  const hpsRow = rows[hpsRowIdx] || [];
  const subHeaderRow = rows[hpsRowIdx - 1] || [];
  const weightRow = rows[hpsRowIdx - 2] || [];
  const componentRow = rows[hpsRowIdx - 3] || [];

  // 2. Locate section start columns (WW, PT, EX/QA, Initial Grade, Term Grade)
  let wwStartCol = -1;
  let ptStartCol = -1;
  let exStartCol = -1;
  let igCol = -1;
  let tgCol = -1;

  for (let r = Math.max(0, hpsRowIdx - 4); r < hpsRowIdx; r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const val = String(row[c] ?? "").toUpperCase().replace(/\s+/g, " ").trim();
      if (!val) continue;
      if (wwStartCol === -1 && val.includes("WRITTEN")) wwStartCol = c;
      if (ptStartCol === -1 && (val.includes("PERFORMANCE") || val.includes("PRODUCT"))) ptStartCol = c;
      if (exStartCol === -1 && (val.includes("EXAMINATION") || val.includes("QUARTERLY"))) exStartCol = c;
      if (igCol === -1 && val.includes("INITIAL GRADE")) igCol = c;
      if (tgCol === -1 && (val.includes("TERM GRADE") || val.includes("QUARTERLY GRADE"))) tgCol = c;
    }
  }

  // Fallback standard SSHS column coordinates if headers were formatted unusually
  if (wwStartCol === -1) wwStartCol = 3;
  if (ptStartCol === -1) ptStartCol = 16;
  if (exStartCol === -1) exStartCol = 29;
  if (igCol === -1) igCol = 37;
  if (tgCol === -1) tgCol = 38;

  // Component weights (from weightRow or fallback to hpsRow WS columns)
  let wwWeight = parseWeight(weightRow[wwStartCol]);
  let ptWeight = parseWeight(weightRow[ptStartCol]);
  let qaWeight = parseWeight(weightRow[exStartCol]);

  // Identify WW item columns (numeric labels 1..10 between wwStartCol and ptStartCol)
  const wwCols: number[] = [];
  let wwWsCol = -1;
  for (let c = wwStartCol; c < ptStartCol; c++) {
    const lbl = String(subHeaderRow[c] ?? "").trim().toUpperCase();
    if (/^\d+$/.test(lbl)) wwCols.push(c);
    else if (lbl === "WS") wwWsCol = c;
  }
  if (wwWeight === null && wwWsCol >= 0) wwWeight = parseWeight(hpsRow[wwWsCol]);

  // Identify PT item columns
  const ptCols: number[] = [];
  let ptWsCol = -1;
  for (let c = ptStartCol; c < exStartCol; c++) {
    const lbl = String(subHeaderRow[c] ?? "").trim().toUpperCase();
    if (/^\d+$/.test(lbl)) ptCols.push(c);
    else if (lbl === "WS") ptWsCol = c;
  }
  if (ptWeight === null && ptWsCol >= 0) ptWeight = parseWeight(hpsRow[ptWsCol]);

  // Identify EX / QA columns
  let st1Col = -1;
  let st2Col = -1;
  let teCol = -1;
  let wsSt1Col = -1;
  let wsSt2Col = -1;
  let wsTeCol = -1;
  let exPsCol = -1;
  let exWsCol = -1;

  for (let c = exStartCol; c < igCol; c++) {
    const lbl = String(subHeaderRow[c] ?? "").trim().toUpperCase().replace(/\s+/g, " ");
    if (lbl === "ST 1" || lbl === "ST1") st1Col = c;
    else if (lbl === "ST 2" || lbl === "ST2") st2Col = c;
    else if (lbl === "TE") teCol = c;
    else if (lbl === "WS ST1") wsSt1Col = c;
    else if (lbl === "WS ST2") wsSt2Col = c;
    else if (lbl === "WS TE") wsTeCol = c;
    else if (lbl === "PS") exPsCol = c;
    else if (lbl === "WS") exWsCol = c;
  }
  if (qaWeight === null && exWsCol >= 0) qaWeight = parseWeight(hpsRow[exWsCol]);

  const effectiveWwWeight = wwWeight ?? 0.2;
  const effectivePtWeight = ptWeight ?? 0.6;
  const effectiveQaWeight = qaWeight ?? 0.2;

  const isWeightedStTe = st1Col >= 0 && st2Col >= 0 && teCol >= 0;

  // 3. Extract raw learner rows (MALE & FEMALE)
  let nameCol = 2;
  for (let r = Math.max(0, hpsRowIdx - 1); r <= Math.min(rows.length - 1, hpsRowIdx + 2); r++) {
    const row = rows[r] || [];
    for (let c = 0; c < Math.min(row.length, 5); c++) {
      if (String(row[c] ?? "").toUpperCase().includes("LEARNERS' NAMES")) {
        // In SSHS ECR, LEARNERS' NAMES is merged at B15 (col 1), names actually sit in col 2 (C)
        nameCol = Math.max(c + 1, 2);
      }
    }
  }

  let currentGender: "Male" | "Female" = "Male";
  const rawStudentRows: Array<{ gender: "Male" | "Female"; name: string; row: unknown[] }> = [];

  for (let r = hpsRowIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const marker = String(row[1] ?? row[0] ?? "").trim().toUpperCase();
    const cellName = cleanName(row[nameCol]);

    if (marker === "MALE" || String(row[2] ?? "").trim().toUpperCase() === "MALE") {
      currentGender = "Male";
      continue;
    }
    if (marker === "FEMALE" || String(row[2] ?? "").trim().toUpperCase() === "FEMALE") {
      currentGender = "Female";
      continue;
    }

    if (!cellName || /^\d+$/.test(cellName)) continue;
    // Ignore footer/note strings if any
    if (/^(prepared by|certified|note:|important)/i.test(cellName)) break;

    rawStudentRows.push({ gender: currentGender, name: cellName, row });
  }

  // 4. Determine active WW and PT columns (trim trailing unused columns)
  let lastActiveWwIdx = -1;
  for (let i = 0; i < wwCols.length; i++) {
    const col = wwCols[i]!;
    const hpsVal = toNum(hpsRow[col]);
    const hasStudentScore = rawStudentRows.some((s) => toNum(s.row[col]) !== null);
    if ((hpsVal !== null && hpsVal > 0) || hasStudentScore) {
      lastActiveWwIdx = i;
    }
  }

  let lastActivePtIdx = -1;
  for (let i = 0; i < ptCols.length; i++) {
    const col = ptCols[i]!;
    const hpsVal = toNum(hpsRow[col]);
    const hasStudentScore = rawStudentRows.some((s) => toNum(s.row[col]) !== null);
    if ((hpsVal !== null && hpsVal > 0) || hasStudentScore) {
      lastActivePtIdx = i;
    }
  }

  const activeWwCols =
    lastActiveWwIdx >= 0
      ? wwCols.slice(0, lastActiveWwIdx + 1)
      : wwCols.slice(0, Math.min(wwCols.length, 5));
  const activePtCols =
    lastActivePtIdx >= 0
      ? ptCols.slice(0, lastActivePtIdx + 1)
      : ptCols.slice(0, Math.min(ptCols.length, 3));

  const wwMaxScores =
    activeWwCols.length > 0
      ? activeWwCols.map((c) => Math.max(0, Math.round(toNum(hpsRow[c]) ?? 0)))
      : [0, 0, 0, 0, 0];
  const ptMaxScores =
    activePtCols.length > 0
      ? activePtCols.map((c) => Math.max(0, Math.round(toNum(hpsRow[c]) ?? 0)))
      : [0, 0, 0];

  // Exam HPS
  let qaMaxScore = 0;
  const st1Hps = st1Col >= 0 ? Math.max(0, Math.round(toNum(hpsRow[st1Col]) ?? 0)) : 0;
  const st2Hps = st2Col >= 0 ? Math.max(0, Math.round(toNum(hpsRow[st2Col]) ?? 0)) : 0;
  const teHps = teCol >= 0 ? Math.max(0, Math.round(toNum(hpsRow[teCol]) ?? 0)) : 0;
  const exMaxScores: [number, number, number] = [st1Hps, st2Hps, teHps];
  const wsSt1Max = wsSt1Col >= 0 ? toNum(hpsRow[wsSt1Col]) ?? 30 : 30;
  const wsSt2Max = wsSt2Col >= 0 ? toNum(hpsRow[wsSt2Col]) ?? 30 : 30;
  const wsTeMax = wsTeCol >= 0 ? toNum(hpsRow[wsTeCol]) ?? 40 : 40;
  const singleQaHps = exStartCol >= 0 ? toNum(hpsRow[exStartCol]) ?? 0 : 0;

  let anyExEntered = false;
  if (effectiveQaWeight > 0) {
    if (isWeightedStTe) {
      qaMaxScore = 100;
    } else {
      qaMaxScore = Math.max(0, Math.round(singleQaHps));
    }
  }

  // 5. Build parsed student grades
  const students: ParsedECRStudentGrade[] = rawStudentRows.map((entry) => {
    const wwScores =
      activeWwCols.length > 0
        ? activeWwCols.map((c) => toNum(entry.row[c]) ?? 0)
        : new Array(wwMaxScores.length).fill(0);
    const ptScores =
      activePtCols.length > 0
        ? activePtCols.map((c) => toNum(entry.row[c]) ?? 0)
        : new Array(ptMaxScores.length).fill(0);
    const hasWwOrPt =
      activeWwCols.some((c) => toNum(entry.row[c]) !== null) ||
      activePtCols.some((c) => toNum(entry.row[c]) !== null);

    let qaScore = 0;
    let exBreakdown: ParsedECRStudentGrade["exBreakdown"] = undefined;

    if (effectiveQaWeight > 0) {
      if (isWeightedStTe) {
        const st1 = toNum(entry.row[st1Col]);
        const st2 = toNum(entry.row[st2Col]);
        const te = toNum(entry.row[teCol]);
        if (st1 !== null || st2 !== null || te !== null) {
          anyExEntered = true;
        }
        exBreakdown = { st1, st2, te };

        const psCell = exPsCol >= 0 ? toNum(entry.row[exPsCol]) : null;
        if (psCell !== null) {
          qaScore = Number(psCell.toFixed(2));
        } else {
          const w1 = st1 !== null && st1Hps > 0 ? (st1 / st1Hps) * wsSt1Max : 0;
          const w2 = st2 !== null && st2Hps > 0 ? (st2 / st2Hps) * wsSt2Max : 0;
          const w3 = te !== null && teHps > 0 ? (te / teHps) * wsTeMax : 0;
          const totalWeight = wsSt1Max + wsSt2Max + wsTeMax;
          qaScore = totalWeight > 0 ? Number((((w1 + w2 + w3) / totalWeight) * 100).toFixed(2)) : 0;
        }
      } else {
        const rawQa = toNum(entry.row[exStartCol]);
        if (rawQa !== null) {
          anyExEntered = true;
          qaScore = rawQa;
        }
      }
    }

    const sheetInitialGrade = toNum(entry.row[igCol]);
    const sheetTermGrade = toNum(entry.row[tgCol]);
    const hasEnteredScores = hasWwOrPt || (exBreakdown ? (exBreakdown.st1 !== null || exBreakdown.st2 !== null || exBreakdown.te !== null) : qaScore > 0);

    const calc = computeStudentRowGrades(
      wwScores,
      ptScores,
      qaScore,
      wwMaxScores,
      ptMaxScores,
      qaMaxScore,
      effectiveWwWeight,
      effectivePtWeight,
      effectiveQaWeight,
      isWeightedStTe ? [exBreakdown?.st1 ?? 0, exBreakdown?.st2 ?? 0, exBreakdown?.te ?? 0] : undefined,
      isWeightedStTe ? exMaxScores : undefined
    );

    const norm = normalizePersonNameForMatch(entry.name);
    let matchedRoster = rosterByNormName.get(norm);
    if (!matchedRoster) {
      let bestRosterScore = 0;
      for (const r of rosterByNormName.values()) {
        const s =
          scorePersonNameMatch(r.fullName, entry.name) +
          (r.gender === entry.gender ? 0.02 : 0);
        if (s >= 0.82 && s > bestRosterScore) {
          bestRosterScore = s;
          matchedRoster = r;
        }
      }
    }

    return {
      lrn: matchedRoster?.lrn || "",
      isValidOfficialLrn: matchedRoster?.isValidOfficialLrn || false,
      fullName: entry.name,
      gender: entry.gender,
      wwScores,
      ptScores,
      qaScore,
      exBreakdown,
      sheetInitialGrade: sheetInitialGrade !== null ? Number(sheetInitialGrade.toFixed(2)) : null,
      sheetTermGrade: sheetTermGrade !== null ? Math.round(sheetTermGrade) : null,
      computedInitialGrade: calc.initialGrade,
      computedTransmutedGrade: calc.transmutedGrade,
      remarks: calc.remarks,
      hasEnteredScores,
    };
  });

  // Also check if componentRow mentions ST/TE or classic
  void componentRow;

  const hasScores =
    wwMaxScores.some((m) => m > 0) ||
    ptMaxScores.some((m) => m > 0) ||
    anyExEntered ||
    students.some((s) => s.hasEnteredScores);

  return {
    sheetName,
    termNumber,
    wwWeight: effectiveWwWeight,
    ptWeight: effectivePtWeight,
    qaWeight: effectiveQaWeight,
    wwMaxScores,
    ptMaxScores,
    exMaxScores,
    qaMaxScore,
    exMode: isWeightedStTe ? "weighted_st_te" : "single_qa",
    hasScores,
    students,
  };
}

export function parseECRWorkbook(
  wb: XLSX.WorkBook,
  XLSXUtils: XLSX.XLSX$Utils,
  fileName: string
): ECRParseResult {
  const warnings: string[] = [];
  let metadata: ECRParseResult["metadata"] = {};
  let roster: ParsedECRLearnerInput[] = [];

  const inputSheetName = wb.SheetNames.find((s) => s.trim().toUpperCase() === "INPUT DATA");
  if (inputSheetName && wb.Sheets[inputSheetName]) {
    const inputRows = safeSheetToMatrix(wb.Sheets[inputSheetName]!, XLSXUtils, 160, 40);
    const parsedInput = parseInputDataSheet(inputRows);
    metadata = parsedInput.metadata;
    roster = parsedInput.roster;
  }

  const rosterByNormName = new Map<string, ParsedECRLearnerInput>();
  for (const r of roster) {
    rosterByNormName.set(normalizePersonNameForMatch(r.fullName), r);
  }

  const terms: ParsedECRTermSheet[] = [];
  for (const sheetName of wb.SheetNames) {
    const termNum = inferTermNumberFromSheetName(sheetName);
    if (!termNum || !wb.Sheets[sheetName]) continue;
    const rows = safeSheetToMatrix(wb.Sheets[sheetName]!, XLSXUtils, 250, 65);
    const parsedTerm = parseTermSheet(sheetName, termNum, rows, rosterByNormName, metadata);
    if (parsedTerm) {
      terms.push(parsedTerm);
    }
  }

  // Fallback for custom ECRs where sheet names are not "Term 1..3" (e.g. "Class Record" / subject sheet)
  if (terms.length === 0) {
    for (const sheetName of wb.SheetNames) {
      if (
        /^(instructions|input data|helper|groupings|final grades|summary|home)$/i.test(
          sheetName.trim()
        )
      ) {
        continue;
      }
      const ws = wb.Sheets[sheetName];
      if (!ws) continue;
      const rows = safeSheetToMatrix(ws, XLSXUtils, 250, 65);
      const parsedTerm = parseTermSheet(sheetName, 1, rows, rosterByNormName, metadata);
      if (parsedTerm && parsedTerm.students.length > 0) {
        terms.push(parsedTerm);
        break;
      }
    }
  }

  terms.sort((a, b) => a.termNumber - b.termNumber);

  // If INPUT DATA had no roster, synthesize roster from first term sheet
  if (roster.length === 0 && terms[0]) {
    roster = terms[0].students.map((s, idx) => ({
      index: idx + 1,
      lrn: s.lrn,
      isValidOfficialLrn: s.isValidOfficialLrn,
      fullName: s.fullName,
      gender: s.gender,
    }));
  }

  if (terms.length === 0) {
    warnings.push("No Term 1 / Term 2 / Term 3 grading sheets with a Highest Possible Score row were detected.");
  }

  const isSSHS = Boolean(
    wb.SheetNames.some((s) => s.toUpperCase() === "HELPER") ||
      terms.some((t) => t.exMode === "weighted_st_te")
  );

  return {
    detectedFormat: isSSHS ? "DepEd SSHS E-Class Record (DO 15 s. 2026)" : "DepEd E-Class Record",
    fileName,
    metadata,
    roster,
    terms,
    warnings,
  };
}

const MAX_CLASS_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

/**
 * Auto-detects whether an uploaded file is a DepEd E-Class Record or a DepEd SF1 Register
 * and parses it into a structured result ready for preview & database auto-fill.
 */
export async function detectAndParseClassFile(file: File): Promise<UnifiedClassFileParseResult> {
  if (file.size > MAX_CLASS_FILE_BYTES) {
    throw new Error(`"${file.name}" exceeds the 15 MB upload limit.`);
  }

  const lower = file.name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".tsv")) {
    const text = await file.text();
    const matrix = parseCSV(lower.endsWith(".tsv") ? text.replace(/\t/g, ",") : text);
    return {
      kind: "sf1",
      fileName: file.name,
      sf1: parseSF1Matrix(matrix),
    };
  }

  if (!/\.(xlsx|xls|xlsm)$/i.test(lower)) {
    throw new Error(`Unsupported file format for "${file.name}". Please upload .xlsx, .xls, .xlsm, or .csv.`);
  }

  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, {
    type: "array",
    sheetRows: 450,
    cellFormula: false,
    cellHTML: false,
    cellNF: false,
    cellStyles: false,
    bookVBA: false,
  });

  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    throw new Error(`"${file.name}" contains no readable worksheets.`);
  }

  // Check if SF1 Register
  const hasSf1SheetName = wb.SheetNames.some((s) => /school_form_1|sf1/i.test(s));
  if (hasSf1SheetName) {
    return {
      kind: "sf1",
      fileName: file.name,
      sf1: parseSF1Workbook(wb, XLSX.utils),
    };
  }

  // Check if E-Class Record (has INPUT DATA + Term sheets, or any sheet with HIGHEST POSSIBLE SCORE)
  const ecr = parseECRWorkbook(wb, XLSX.utils, file.name);
  if (ecr.terms.length > 0 || ecr.roster.length > 0) {
    return {
      kind: "ecr",
      fileName: file.name,
      ecr,
    };
  }

  // Inspect first sheet content to decide SF1 vs fallback
  const firstSheet = wb.Sheets[wb.SheetNames[0]!];
  if (firstSheet) {
    const previewRows = safeSheetToMatrix(firstSheet, XLSX.utils, 40, 40);
    const topText = previewRows
      .slice(0, 12)
      .flat()
      .map((c) => String(c ?? "").toUpperCase())
      .join(" ");
    if (topText.includes("SCHOOL FORM 1") || (topText.includes("LRN") && topText.includes("BIRTH DATE"))) {
      return {
        kind: "sf1",
        fileName: file.name,
        sf1: parseSF1Matrix(safeSheetToMatrix(firstSheet, XLSX.utils, 450, 60)),
      };
    }
  }

  // Fallback to SF1 semantic roster parser
  return {
    kind: "sf1",
    fileName: file.name,
    sf1: parseSF1Workbook(wb, XLSX.utils),
  };
}

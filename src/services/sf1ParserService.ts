/**
 * sf1ParserService.ts
 * Intelligent & AI-Assisted DepEd School Form 1 (SF1) School Register Parser
 * Handles official DepEd LIS SF1 Excel (.xlsx/.xls) & CSV exports (including merged cells,
 * multi-row subheaders, mm-dd-yyyy & Excel serial dates, and LIS summary/legend footers),
 * as well as custom roster spreadsheets using semantic header + cell-pattern inference.
 * Enforces CWE-1236 formula injection neutralization on every text field.
 */

import * as XLSX from "xlsx";
import { parseCSV, sanitizeSpreadsheetValue } from "./fileSanitizer";
import type { EnrollmentStatus } from "../types";

export interface ParsedSF1Learner {
  lrn: string;
  full_name: string;
  gender: "Male" | "Female";
  birthdate: string | null;
  age_june: number | null;
  mother_tongue: string | null;
  ip_ethnic_group: string | null;
  religion: string | null;
  address_street: string | null;
  address_barangay: string | null;
  address_municipality: string | null;
  address_province: string | null;
  father_name: string | null;
  mother_maiden_name: string | null;
  guardian_name: string | null;
  guardian_relationship: string | null;
  parent_guardian_contact: string | null;
  learning_modality: string | null;
  sf1_remarks: string | null;
  enrollment_status: EnrollmentStatus;
}

export interface SF1ParseResult {
  detectedFormat: "Official DepEd LIS SF1" | "AI-Assisted Semantic Roster";
  metadata: {
    schoolId?: string;
    schoolName?: string;
    schoolYear?: string;
    gradeLevel?: string;
    sectionName?: string;
    adviserName?: string;
  };
  learners: ParsedSF1Learner[];
  warnings: string[];
}

function cleanText(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const sanitized = sanitizeSpreadsheetValue(raw).replace(/^'/, "").trim();
  if (!sanitized || sanitized === "-" || sanitized === "--") return null;
  return sanitized.replace(/\s+/g, " ");
}

function cleanPersonName(raw: unknown): string | null {
  const txt = cleanText(raw);
  if (!txt) return null;
  // Normalize LIS formatting like "BACSAN,GIAN MARK, TULOY" or "TULOY,MARICEL,JOSOL,"
  const withoutTrailingComma = txt.replace(/,+$/, "").trim();
  const normalizedCommas = withoutTrailingComma
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
  return normalizedCommas || null;
}

function normalizeLrn(raw: unknown): string {
  const txt = String(raw ?? "").trim();
  // Handle Excel scientific/float like "118090180001.0"
  const noDecimal = txt.replace(/\.0+$/, "");
  return sanitizeSpreadsheetValue(noDecimal).replace(/^'/, "").trim();
}

function parseGender(raw: unknown): "Male" | "Female" {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "f" || s.startsWith("fem")) return "Female";
  return "Male";
}

function parseBirthdateToISO(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;

  // Excel serial number (days since 1899-12-30)
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 15000 && raw < 80000) {
    const epoch = new Date(Date.UTC(1899, 11, 30));
    const dt = new Date(epoch.getTime() + Math.round(raw) * 86400000);
    return dt.toISOString().slice(0, 10);
  }

  const s = String(raw).trim();
  if (!s) return null;

  // Numeric string Excel serial
  if (/^\d{5}$/.test(s)) {
    const num = Number(s);
    if (num > 15000 && num < 80000) {
      const epoch = new Date(Date.UTC(1899, 11, 30));
      const dt = new Date(epoch.getTime() + num * 86400000);
      return dt.toISOString().slice(0, 10);
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    if (y && m && d) {
      return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    }
  }

  // DepEd SF1 standard: MM-DD-YYYY or MM/DD/YYYY
  const mdyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (mdyMatch) {
    const [, p1, p2, y] = mdyMatch;
    if (p1 && p2 && y) {
      const n1 = Number(p1);
      const n2 = Number(p2);
      // If first number > 12, it's DD/MM/YYYY; otherwise MM/DD/YYYY
      const month = n1 > 12 ? n2 : n1;
      const day = n1 > 12 ? n1 : n2;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      }
    }
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const d = String(parsed.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  return null;
}

function inferEnrollmentStatusFromRemarks(remarks: string | null): EnrollmentStatus {
  if (!remarks) return "Enrolled";
  const upper = remarks.toUpperCase();
  if (/\bT\/O\b|TRANSFERRED OUT|TRANSFER OUT/.test(upper)) return "Transferred Out";
  if (/\bT\/I\b|TRANSFERRED IN|TRANSFER IN/.test(upper)) return "Transferred In";
  if (/\bDRP\b|DROPPED/.test(upper)) return "Dropped";
  return "Enrolled";
}

function extractSF1Metadata(rows: string[][]): SF1ParseResult["metadata"] {
  const metadata: SF1ParseResult["metadata"] = {};
  const topRows = rows.slice(0, 10);
  for (const row of topRows) {
    for (let c = 0; c < row.length; c++) {
      const cell = (row[c] || "").trim();
      const lower = cell.toLowerCase();
      const nextNonEmpty = () => {
        for (let k = c + 1; k < Math.min(row.length, c + 8); k++) {
          const val = (row[k] || "").trim();
          if (val) return val;
        }
        return "";
      };

      if (lower.startsWith("school id")) {
        metadata.schoolId = nextNonEmpty().replace(/\.0+$/, "");
      } else if (lower.startsWith("school name")) {
        metadata.schoolName = nextNonEmpty();
      } else if (lower.startsWith("school year")) {
        metadata.schoolYear = nextNonEmpty();
      } else if (lower.startsWith("grade level")) {
        metadata.gradeLevel = nextNonEmpty().replace(/[()]/g, "");
      } else if (lower === "section" || lower.startsWith("section")) {
        const sec = nextNonEmpty();
        if (sec && sec.length < 40) metadata.sectionName = sec;
      }
    }
  }

  // Extract Class Adviser name from SF1 footer ("Prepared by;" -> row below, or above "(Signature of Adviser...)")
  for (let r = Math.max(0, rows.length - 25); r < rows.length; r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const cell = (row[c] || "").trim().toLowerCase();
      if (cell.startsWith("prepared by")) {
        for (let offset = 1; offset <= 3; offset++) {
          const below = rows[r + offset];
          if (!below) continue;
          const candidate = cleanPersonName(below[c] || below[c + 1] || "");
          if (candidate && !/signature|bosy|eosy|date/i.test(candidate)) {
            metadata.adviserName = candidate;
            break;
          }
        }
      } else if (cell.includes("signature of adviser")) {
        for (let offset = 1; offset <= 4; offset++) {
          const above = rows[r - offset];
          if (!above) continue;
          const candidate = cleanPersonName(above[c] || above[c + 1] || "");
          if (candidate && !/prepared by|registered|male|female/i.test(candidate)) {
            metadata.adviserName = candidate;
            break;
          }
        }
      }
      if (metadata.adviserName) break;
    }
    if (metadata.adviserName) break;
  }

  return metadata;
}

/**
 * Parses a matrix of cells (from CSV/TSV or SheetJS sheet_to_json({ header: 1 }))
 * into structured SF1 learner profiles.
 */
export function parseSF1Matrix(rawRows: unknown[][]): SF1ParseResult {
  const rows: string[][] = rawRows.map((r) =>
    Array.isArray(r) ? r.map((cell) => (cell === null || cell === undefined ? "" : String(cell).trim())) : []
  );

  const warnings: string[] = [];
  const metadata = extractSF1Metadata(rows);

  // Locate primary header row containing LRN or NAME/SEX
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const row = rows[i] || [];
    const joined = row.map((c) => c.toLowerCase()).join(" | ");
    if (
      (joined.includes("lrn") && (joined.includes("sex") || joined.includes("name"))) ||
      (joined.includes("name") && joined.includes("birth"))
    ) {
      headerIdx = i;
      break;
    }
  }

  // Case A: Official DepEd LIS SF1 Format (with multi-row header & subheader)
  if (headerIdx !== -1) {
    const mainHeader = rows[headerIdx] || [];
    const subHeader = rows[headerIdx + 1] || [];
    const hasSubHeader = subHeader.some((c) =>
      /barangay|municipality|province|father|mother|relationship|purok/i.test(c)
    );

    const colMap: Record<string, number> = {};
    const findCol = (targetRow: string[], pattern: RegExp, fromIdx = 0): number => {
      for (let c = fromIdx; c < targetRow.length; c++) {
        if (pattern.test((targetRow[c] || "").replace(/\s+/g, " ").trim())) return c;
      }
      return -1;
    };

    colMap.lrn = findCol(mainHeader, /^lrn\b|learner reference/i);
    colMap.name = findCol(mainHeader, /^name\b|learner'?s?\s*name|full\s*name/i);
    colMap.sex = findCol(mainHeader, /^sex\b|gender/i);
    colMap.birthdate = findCol(mainHeader, /birth\s*date|date\s*of\s*birth|\bdob\b/i);
    colMap.age = findCol(mainHeader, /^age\b/i);
    colMap.motherTongue = findCol(mainHeader, /mother\s*tongue/i);
    colMap.ip = findCol(mainHeader, /\bip\b|ethnic/i);
    colMap.religion = findCol(mainHeader, /religion/i);
    colMap.contact = findCol(mainHeader, /contact\s*number|mobile|phone/i);
    colMap.modality = findCol(mainHeader, /learning\s*modality|modality/i);
    colMap.remarks = findCol(mainHeader, /^remarks\b/i);

    const addressStart = findCol(mainHeader, /^address\b/i);
    const parentsStart = findCol(mainHeader, /^parents\b/i);
    const guardianStart = findCol(mainHeader, /^guardian\b/i);

    const subSearchRow = hasSubHeader ? subHeader : mainHeader;
    colMap.street = findCol(subSearchRow, /house|street|sitio|purok/i, Math.max(0, addressStart));
    colMap.barangay = findCol(subSearchRow, /barangay/i, Math.max(0, addressStart));
    colMap.municipality = findCol(subSearchRow, /municipality|city/i, Math.max(0, addressStart));
    colMap.province = findCol(subSearchRow, /province/i, Math.max(0, addressStart));

    colMap.father = findCol(subSearchRow, /father/i, Math.max(0, parentsStart));
    colMap.mother = findCol(subSearchRow, /mother'?s?\s*maiden|mother/i, Math.max(0, parentsStart));

    colMap.guardianName = findCol(
      subSearchRow,
      /^name\b|guardian\s*name/i,
      guardianStart >= 0 ? guardianStart : Math.max(0, colMap.mother + 1)
    );
    colMap.guardianRel = findCol(
      subSearchRow,
      /relationship/i,
      guardianStart >= 0 ? guardianStart : Math.max(0, colMap.guardianName)
    );

    const startDataRow = hasSubHeader ? headerIdx + 2 : headerIdx + 1;
    const learners: ParsedSF1Learner[] = [];

    for (let r = startDataRow; r < rows.length; r++) {
      const row = rows[r] || [];
      const rowText = row.join(" ").toUpperCase();

      // Stop when reaching SF1 indicator legend/footer
      if (
        rowText.includes("LIST AND CODE OF INDICATORS") ||
        rowText.includes("GENERATED THRU LIS")
      ) {
        break;
      }

      // Skip summary rows like "9.0 <=== TOTAL MALE", "<=== TOTAL FEMALE", "<=== COMBINED"
      if (rowText.includes("<===") || rowText.includes("TOTAL MALE") || rowText.includes("TOTAL FEMALE") || rowText.includes("COMBINED")) {
        continue;
      }

      const lrnVal = colMap.lrn >= 0 ? normalizeLrn(row[colMap.lrn]) : "";
      const nameVal = colMap.name >= 0 ? cleanPersonName(row[colMap.name]) : null;
      if (!nameVal) continue;
      if (!lrnVal && !/^\d{8,14}$/.test(lrnVal)) {
        // Skip stray non-learner note rows
        continue;
      }

      const getAt = (idx: number): string | undefined => (idx >= 0 ? row[idx] : undefined);

      const rawAge = getAt(colMap.age);
      const parsedAge = rawAge && /^\d+$/.test(rawAge.trim()) ? Number(rawAge.trim()) : null;
      const remarksVal = cleanText(getAt(colMap.remarks));

      learners.push({
        lrn: lrnVal || `TEMP-${r}`,
        full_name: nameVal,
        gender: parseGender(getAt(colMap.sex)),
        birthdate: parseBirthdateToISO(getAt(colMap.birthdate)),
        age_june: parsedAge,
        mother_tongue: cleanText(getAt(colMap.motherTongue)),
        ip_ethnic_group: cleanText(getAt(colMap.ip)),
        religion: cleanText(getAt(colMap.religion)),
        address_street: cleanText(getAt(colMap.street)),
        address_barangay: cleanText(getAt(colMap.barangay)),
        address_municipality: cleanText(getAt(colMap.municipality)),
        address_province: cleanText(getAt(colMap.province)),
        father_name: cleanPersonName(getAt(colMap.father)),
        mother_maiden_name: cleanPersonName(getAt(colMap.mother)),
        guardian_name: cleanPersonName(getAt(colMap.guardianName)),
        guardian_relationship: cleanText(getAt(colMap.guardianRel)),
        parent_guardian_contact: cleanText(getAt(colMap.contact)),
        learning_modality: cleanText(getAt(colMap.modality)) || "Face to Face",
        sf1_remarks: remarksVal,
        enrollment_status: inferEnrollmentStatusFromRemarks(remarksVal),
      });
    }

    const isOfficialSF1 =
      colMap.motherTongue >= 0 || colMap.father >= 0 || colMap.barangay >= 0;

    return {
      detectedFormat: isOfficialSF1 ? "Official DepEd LIS SF1" : "AI-Assisted Semantic Roster",
      metadata,
      learners,
      warnings,
    };
  }

  // Case B: Headerless or non-standard paste ("Name, LRN, Sex, Birthdate")
  const learners: ParsedSF1Learner[] = [];
  for (let r = 0; r < rows.length; r++) {
    const cols = (rows[r] || []).filter((c) => c !== "");
    if (cols.length < 2) continue;

    let lrn = "";
    let fullName = "";
    let gender: "Male" | "Female" = "Male";
    let birthdate: string | null = null;

    for (const c of cols) {
      const cleaned = c.replace(/\.0+$/, "").trim();
      if (!lrn && /^\d{10,14}$/.test(cleaned)) {
        lrn = cleaned;
      } else if (/^(m|f|male|female)$/i.test(cleaned)) {
        gender = parseGender(cleaned);
      } else if (!birthdate && /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$|^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(cleaned)) {
        birthdate = parseBirthdateToISO(cleaned);
      } else if (!fullName && cleaned.length > 2) {
        fullName = cleanPersonName(cleaned) || "";
      }
    }

    if (fullName) {
      learners.push({
        lrn: lrn || `TEMP-${Date.now()}-${r}`,
        full_name: fullName,
        gender,
        birthdate,
        age_june: null,
        mother_tongue: null,
        ip_ethnic_group: null,
        religion: null,
        address_street: null,
        address_barangay: null,
        address_municipality: null,
        address_province: null,
        father_name: null,
        mother_maiden_name: null,
        guardian_name: null,
        guardian_relationship: null,
        parent_guardian_contact: null,
        learning_modality: "Face to Face",
        sf1_remarks: null,
        enrollment_status: "Enrolled",
      });
    }
  }

  if (learners.length === 0) {
    warnings.push("Could not detect learner rows. Ensure the file is a DepEd SF1 export or contains LRN & Learner Name columns.");
  }

  return {
    detectedFormat: "AI-Assisted Semantic Roster",
    metadata,
    learners,
    warnings,
  };
}

export function normalizePersonNameForMatch(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeNameToken(token: string): string {
  return token
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function phoneticNormalize(token: string): string {
  return normalizeNameToken(token)
    .replace(/ph/g, "f")
    .replace(/k/g, "c")
    .replace(/qu/g, "c")
    .replace(/z/g, "s")
    .replace(/y/g, "i")
    .replace(/(.)\1+/g, "$1");
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const up = (prev[j] ?? 0) + 1;
      const left = (curr[j - 1] ?? 0) + 1;
      const diag = (prev[j - 1] ?? 0) + cost;
      curr[j] = Math.min(up, left, diag);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j] ?? 0;
  }
  return prev[b.length] ?? 0;
}

function fuzzyTokenSimilarity(rawA: string, rawB: string): number {
  const a = normalizeNameToken(rawA);
  const b = normalizeNameToken(rawB);
  if (!a || !b) return 0;
  if (a === b) return 1.0;

  // Allow single-letter initial match against full word (e.g. "R" vs "Rollon")
  if (a.length === 1 || b.length === 1) {
    return a[0] === b[0] ? 0.92 : 0;
  }

  const maxLen = Math.max(a.length, b.length);
  const rawSim = Math.max(0, 1 - levenshteinDistance(a, b) / maxLen);

  const pa = phoneticNormalize(a);
  const pb = phoneticNormalize(b);
  if (pa === pb) return Math.max(rawSim, 0.95);
  const pMax = Math.max(pa.length, pb.length);
  const pSim = pMax > 0 ? Math.max(0, 1 - levenshteinDistance(pa, pb) / pMax) * 0.95 : 0;
  return Math.max(rawSim, pSim);
}

const NAME_SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);

interface StructuredNameCandidate {
  surnameJoined: string;
  givenTokens: string[];
  middleToken: string;
  splitMiddlePenalty: number;
}

function buildStructuredNameCandidates(raw: string): StructuredNameCandidate[] {
  const cleaned = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  let parts: string[] = [];
  if (cleaned.includes(",")) {
    parts = cleaned
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
  } else {
    // Handle common Excel typo where "." was typed instead of "," after surname (e.g. "NARISMA. FRANZ R.")
    const periodSurnameMatch = cleaned.match(/^([a-z0-9'-]+)\.\s+(.+)$/i);
    if (periodSurnameMatch && periodSurnameMatch[1] && periodSurnameMatch[2]) {
      parts = [periodSurnameMatch[1].trim(), periodSurnameMatch[2].trim()];
    }
  }

  if (parts.length < 2) return [];

  const surnameJoined = normalizeNameToken(parts[0] ?? "");
  const afterSurnameWords = (parts[1] ?? "")
    .replace(/\./g, " ")
    .split(/\s+/)
    .map(normalizeNameToken)
    .filter((w) => w && !NAME_SUFFIXES.has(w));

  if (!surnameJoined || afterSurnameWords.length === 0) return [];

  if (parts.length >= 3) {
    const midWords = parts
      .slice(2)
      .join(" ")
      .replace(/\./g, " ")
      .split(/\s+/)
      .map(normalizeNameToken)
      .filter((w) => w && !NAME_SUFFIXES.has(w));
    return [
      {
        surnameJoined,
        givenTokens: afterSurnameWords,
        middleToken: midWords.join(""),
        splitMiddlePenalty: 0,
      },
    ];
  }

  const candidates: StructuredNameCandidate[] = [];
  const lastWord = afterSurnameWords[afterSurnameWords.length - 1] ?? "";

  if (afterSurnameWords.length >= 2 && lastWord.length === 1) {
    // Trailing single-letter middle initial (e.g. "ASNA, KENT JAY R.")
    candidates.push({
      surnameJoined,
      givenTokens: afterSurnameWords.slice(0, -1),
      middleToken: lastWord,
      splitMiddlePenalty: 0,
    });
  } else {
    candidates.push({
      surnameJoined,
      givenTokens: afterSurnameWords,
      middleToken: "",
      splitMiddlePenalty: 0,
    });
    // Also support 1-comma "SURNAME, FIRSTNAME MIDDLENAME" (e.g. "ASNA, KENT JAY REMPERAS")
    if (afterSurnameWords.length >= 2) {
      candidates.push({
        surnameJoined,
        givenTokens: afterSurnameWords.slice(0, -1),
        middleToken: lastWord,
        splitMiddlePenalty: 0.015,
      });
    }
  }

  return candidates;
}

function scoreStructuredPair(a: StructuredNameCandidate, b: StructuredNameCandidate): number {
  const surnameSim = fuzzyTokenSimilarity(a.surnameJoined, b.surnameJoined);
  const { maxScore: rawGivenSim, minScore: givenMinSim } = scoreTokenLists(
    a.givenTokens,
    b.givenTokens
  );
  const givenSim =
    surnameSim >= 0.85 && givenMinSim >= 0.85 && rawGivenSim < 0.78
      ? 0.6 * rawGivenSim + 0.4 * givenMinSim
      : rawGivenSim;

  // Prevent sibling false positives when surnames match but given names clearly differ
  if (surnameSim < 0.68 || givenSim < 0.72) {
    return Math.min(0.58, (surnameSim + givenSim) / 2);
  }

  let base: number;
  if (a.middleToken && b.middleToken) {
    const midSim = fuzzyTokenSimilarity(a.middleToken, b.middleToken);
    base = 0.44 * surnameSim + 0.46 * givenSim + 0.1 * midSim;
    if (midSim === 0) base = Math.max(0, base - 0.08);
  } else {
    base = 0.47 * surnameSim + 0.51 * givenSim;
  }

  return Math.max(0, base - a.splitMiddlePenalty - b.splitMiddlePenalty);
}

function scoreTokenLists(listA: string[], listB: string[]): { totalSim: number; maxScore: number; minScore: number } {
  if (listA.length === 0 || listB.length === 0) return { totalSim: 0, maxScore: 0, minScore: 0 };
  const usedB = new Set<number>();
  let totalSim = 0;

  for (const tokA of listA) {
    let bestIdx = -1;
    let bestSim = 0;
    for (let j = 0; j < listB.length; j++) {
      if (usedB.has(j)) continue;
      const candB = listB[j];
      if (!candB) continue;
      const sim = fuzzyTokenSimilarity(tokA, candB);
      if (sim > bestSim) {
        bestSim = sim;
        bestIdx = j;
      }
    }
    if (bestIdx !== -1 && bestSim >= 0.65) {
      usedB.add(bestIdx);
      totalSim += bestSim;
    }
  }

  return {
    totalSim,
    maxScore: totalSim / Math.max(listA.length, listB.length),
    minScore: totalSim / Math.min(listA.length, listB.length),
  };
}

/**
 * Compares two person names across formats such as:
 * - "LAST, FIRST, MIDDLE" (DepEd LIS SF1)
 * - "LAST, FIRST M." (DepEd ECR)
 * - "First M. Last" (Profile / Footer)
 * Handles minor spelling/hyphen differences and middle initials vs full middle names.
 * Returns a match score from 0 to 1 (>= 0.78 is a strong match).
 */
export function scorePersonNameMatch(nameA?: string | null, nameB?: string | null): number {
  if (!nameA || !nameB) return 0;
  const normA = normalizePersonNameForMatch(nameA);
  const normB = normalizePersonNameForMatch(nameB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1.0;

  const candsA = buildStructuredNameCandidates(nameA);
  const candsB = buildStructuredNameCandidates(nameB);
  if (candsA.length > 0 && candsB.length > 0) {
    let bestScore = 0;
    for (const ca of candsA) {
      for (const cb of candsB) {
        const s = scoreStructuredPair(ca, cb);
        if (s > bestScore) bestScore = s;
      }
    }
    return bestScore;
  }

  // Fallback for unstructured ("First M. Last") vs comma-separated names
  const tokensA = normA
    .split(" ")
    .map(normalizeNameToken)
    .filter((t) => t.length > 1 && !NAME_SUFFIXES.has(t));
  const tokensB = normB
    .split(" ")
    .map(normalizeNameToken)
    .filter((t) => t.length > 1 && !NAME_SUFFIXES.has(t));
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const { maxScore, minScore } = scoreTokenLists(tokensA, tokensB);
  if (Math.min(tokensA.length, tokensB.length) >= 2) {
    return 0.7 * minScore + 0.3 * maxScore;
  }
  return maxScore;
}

export function parseSF1Workbook(wb: XLSX.WorkBook, XLSXUtils: XLSX.XLSX$Utils): SF1ParseResult {
  const preferredSheet =
    wb.SheetNames.find((s) => /school_form_1|sf1|register|learners/i.test(s)) ||
    wb.SheetNames[0];
  if (!preferredSheet || !wb.Sheets[preferredSheet]) {
    throw new Error("The uploaded workbook has no readable sheets.");
  }
  const ws = wb.Sheets[preferredSheet]!;
  let range: XLSX.Range | undefined = undefined;
  if (ws["!ref"]) {
    try {
      const decoded = XLSXUtils.decode_range(ws["!ref"]);
      range = {
        s: { r: decoded.s.r, c: decoded.s.c },
        e: {
          r: Math.min(decoded.e.r, decoded.s.r + 449),
          c: Math.min(decoded.e.c, decoded.s.c + 79),
        },
      };
    } catch {
      range = undefined;
    }
  }
  const matrix = XLSXUtils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: "",
    raw: true,
    ...(range ? { range } : {}),
  });
  return parseSF1Matrix(matrix);
}

export async function parseSF1File(file: File): Promise<SF1ParseResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".tsv")) {
    const text = await file.text();
    const matrix = parseCSV(lower.endsWith(".tsv") ? text.replace(/\t/g, ",") : text);
    return parseSF1Matrix(matrix);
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
  return parseSF1Workbook(wb, XLSX.utils);
}

export function parseSF1Text(rawText: string): SF1ParseResult {
  const normalized = rawText.includes("\t") && !rawText.includes(",")
    ? rawText.replace(/\t/g, ",")
    : rawText;
  const matrix = parseCSV(normalized);
  return parseSF1Matrix(matrix);
}

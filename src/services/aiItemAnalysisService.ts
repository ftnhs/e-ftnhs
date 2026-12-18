import type {
  Assessment,
  AssessmentItemAnalysis,
  AssessmentType,
  GradingPeriod,
  Section,
  Subject,
} from "../types";
import { parseFlexibleDateToIso, type ParsedAssessmentOutput } from "./fileSanitizer";
import { formatAssessmentType } from "./statsEngine";

export interface AIDetectedField<T> {
  value: T;
  detected: boolean;
  reason?: string;
}

export interface AIDetectedAssessmentMetadata {
  title: AIDetectedField<string>;
  subjectId: AIDetectedField<string>;
  sectionId: AIDetectedField<string>;
  assessmentType: AIDetectedField<AssessmentType>;
  gradingPeriod: AIDetectedField<GradingPeriod>;
  testDate: AIDetectedField<string>;
  totalItems: AIDetectedField<number>;
  detectedCount: number;
  summaryNote: string;
}

const SUBJECT_TOPIC_HINTS: Array<{ keywords: RegExp; subjectRegex: RegExp; label: string }> = [
  {
    keywords: /\b(java|python|thread|runnable|loop|array|html|css|sql|algorithm|variable|compiler|function|class\s+\w+|public\s+static|database|programming)\b/i,
    subjectRegex: /programming|computer|ict|empowerment|techpro|tech\s*voc/i,
    label: "ICT / Programming terminology",
  },
  {
    keywords: /\b(polynomial|quadratic|trigonometr|logarithm|derivative|integral|probability|variance|standard deviation|hypotenuse|equation|algebra|geometry|fraction)\b/i,
    subjectRegex: /math|mathematics|statistics|calculus|general\s*math/i,
    label: "Mathematics terminology",
  },
  {
    keywords: /\b(photosynthesis|mitosis|atom|molecule|newton|velocity|acceleration|ecosystem|plate tectonics|element|periodic table|organism|gravity|chemical)\b/i,
    subjectRegex: /science|biology|chemistry|physics|earth/i,
    label: "Science terminology",
  },
  {
    keywords: /\b(araling|kasaysayan|ekonomiks|demand|supply|inflation|constitution|barangay|kolonyalismo|kabihasnan|pilipinas|heograpiya|asean)\b/i,
    subjectRegex: /araling\s*panlipunan|\bap\b|understanding\s*culture|politics|economics|social/i,
    label: "Araling Panlipunan / Social Science terminology",
  },
  {
    keywords: /\b(wika|panitikan|pangungusap|pandiwa|pangngalan|sanaysay|talumpati|florante|noli|ibong adarna|komunikasyon|pagbasa)\b/i,
    subjectRegex: /filipino|komunikasyon|pagbasa|panitikan/i,
    label: "Filipino terminology",
  },
  {
    keywords: /\b(grammar|thesis statement|essay|comprehension|literature|metaphor|simile|communication model|paragraph|citing sources|research paper|citation)\b/i,
    subjectRegex: /english|oral\s*comm|reading\s*and\s*writing|eapp|21st\s*century|research/i,
    label: "English / Communication terminology",
  },
  {
    keywords: /\b(music|arts|rhythmic|tempo|painting|sculpture|physical\s*education|fitness|exercise|first\s*aid|nutrition|wellness|sports)\b/i,
    subjectRegex: /mapeh|music|arts|physical\s*education|health|\bpe\b|\bpeh\b/i,
    label: "MAPEH / PEH terminology",
  },
  {
    keywords: /\b(pagpapakatao|values|moral|virtue|ethics|dignity|conscience|pakikipagkapwa|gmrc)\b/i,
    subjectRegex: /pagpapakatao|values|gmrc|\besp\b/i,
    label: "GMRC / Values Education terminology",
  },
  {
    keywords: /\b(cookery|carpentry|welding|agriculture|handicraft|sewing|baking|electronics|tle|epp|entrepreneurship|dressmaking|housekeeping)\b/i,
    subjectRegex: /\btle\b|\bepp\b|technical|livelihood|entrepreneurship/i,
    label: "TLE / EPP / TVL terminology",
  },
];

const SUBJECT_ALIAS_PAIRS: Array<[RegExp, RegExp]> = [
  [/\bmath(?:ematics)?\b/i, /math/i],
  [/\bgen\.?\s*math\b/i, /general\s*math/i],
  [/\bstats?\b/i, /statistics/i],
  [/\beng(?:lish)?\b/i, /english/i],
  [/\bfil(?:ipino)?\b/i, /filipino/i],
  [/\bsci(?:ence)?\b/i, /science/i],
  [/\bap\b|araling\s*pan/i, /araling\s*panlipunan|\bap\b/i],
  [/\besp\b|\bgmrc\b|\bve\b|values/i, /pagpapakatao|values|gmrc/i],
  [/\btle\b|\bepp\b/i, /\btle\b|\bepp\b/i],
  [/\bmapeh\b/i, /mapeh/i],
  [/\bmusic\s*(?:&|and)?\s*arts\b|\bm\.?a\.?\b/i, /music.*arts|mapeh/i],
  [/\b(?:pe|peh|physical\s*ed(?:ucation)?)\b/i, /physical\s*education|mapeh/i],
  [/\beapp\b/i, /english\s*for\s*academic/i],
  [/\boral\s*comm/i, /oral\s*communication/i],
  [/\bper(?:sonal)?\s*dev/i, /personal\s*development/i],
  [/\bels\b|earth\s*(?:&|and)?\s*life/i, /earth\s*(?:and|&)\s*life/i],
  [/\bucsp\b/i, /understanding\s*culture/i],
  [/\bkompan\b|komunikasyon/i, /komunikasyon/i],
  [/\bpagbasa\b/i, /pagbasa/i],
  [/\bmil\b|media\s*(?:&|and)?\s*info/i, /media\s*and\s*information/i],
  [/\bemp(?:owerment)?\s*tech/i, /empowerment/i],
  [/\bcomp(?:uter)?\s*prog/i, /programming|computer/i],
];

function normalizeAlphaNum(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanTitleFromFilename(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^/.]+$/, "");
  const stripped = withoutExt
    .replace(/\(\s*(?:responses?|results?|answers?|export|final|copy|\d+)\s*\)/gi, "")
    .replace(/\[\s*\d+\s*\]/g, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+-\s+(?:responses?|results?)$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!stripped || /^(?:responses?|export|sheet\d*|book\d*|untitled|test|data|quiz|exam)$/i.test(stripped)) {
    return "";
  }
  return stripped;
}

/**
 * AI-Assisted Assessment Metadata Detector:
 * Analyzes uploaded spreadsheet filenames, sheet names, banner/preamble rows, table metadata columns,
 * respondent timestamps, item count, and question prompts to auto-populate all 7 import fields.
 */
export function detectAssessmentMetadataFromUpload(
  parsed: ParsedAssessmentOutput,
  fileName: string,
  subjects: Subject[],
  sections: Section[],
  defaultPeriod: GradingPeriod,
  defaultDateIso: string
): AIDetectedAssessmentMetadata {
  const meta = parsed.extractedMetadata;
  const promptSample = (parsed.questionPrompts || []).slice(0, 30).join(" ");
  const cleanName = cleanTitleFromFilename(fileName);
  const fullContext = [
    cleanName,
    ...(meta?.sheetNames || []),
    ...(meta?.preambleLines || []),
    ...(meta?.detectedTitleHints || []),
    ...(meta?.detectedSubjectHints || []),
    ...(meta?.detectedSectionHints || []),
    ...(meta?.detectedGradeHints || []),
  ]
    .filter(Boolean)
    .join(" | ");

  // 1. Detect Grade & Section
  let bestSection: Section | null = null;
  let bestSectionScore = 0;
  let sectionReason = "";

  const sectionHints = [
    ...(meta?.detectedSectionHints || []),
    ...((meta?.detectedGradeHints || []).length > 0 && (meta?.detectedSectionHints || []).length === 0
      ? meta?.detectedGradeHints || []
      : []),
    fullContext,
  ];
  const explicitGradeNumbers = Array.from(
    new Set(
      [...(meta?.detectedGradeHints || []), fullContext]
        .join(" ")
        .match(/\b(?:grade|gr\.?|g)?\s*(7|8|9|10|11|12)\b/gi) || []
    )
  )
    .map((m) => Number(m.replace(/[^\d]/g, "")))
    .filter((n) => n >= 7 && n <= 12);

  for (const sec of sections) {
    const secNorm = normalizeAlphaNum(sec.section_name);
    const secCompact = secNorm.replace(/\s+/g, "");
    const gradeStr = String(sec.grade_level);
    let score = 0;
    let reason = "";

    for (let hIdx = 0; hIdx < sectionHints.length; hIdx++) {
      const hint = sectionHints[hIdx] || "";
      const hintNorm = normalizeAlphaNum(hint);
      const hintCompact = hintNorm.replace(/\s+/g, "");
      if (!hintNorm) continue;

      const isColumnHint = hIdx < (meta?.detectedSectionHints.length || 0);
      if (isColumnHint && secNorm && hintNorm === secNorm) {
        score = Math.max(score, 1.0);
        reason = `Matched section column "${hint}"`;
      } else if (
        secNorm.length >= 3 &&
        (new RegExp(`\\b${secNorm.replace(/\s+/g, "\\s+")}\\b`, "i").test(hintNorm) ||
          (secCompact.length >= 4 && hintCompact.includes(secCompact)))
      ) {
        const candidate = isColumnHint ? 0.95 : 0.78;
        if (candidate > score) {
          score = candidate;
          reason = isColumnHint
            ? `Matched section column "${hint}"`
            : `Detected "${sec.section_name}" in file metadata`;
        }
      }

      if (
        explicitGradeNumbers.includes(sec.grade_level) &&
        score > 0
      ) {
        score += 0.15;
        reason = `Matched Grade ${gradeStr} - ${sec.section_name}`;
      }
    }

    if (score > bestSectionScore) {
      bestSectionScore = score;
      bestSection = sec;
      sectionReason = reason;
    }
  }

  const sectionDetected = Boolean(bestSection && bestSectionScore >= 0.75);

  // 2. Detect Subject
  let bestSubject: Subject | null = null;
  let bestSubjectScore = 0;
  let subjectReason = "";

  const subjectHintStrings = [
    ...(meta?.detectedSubjectHints || []),
    cleanName,
    ...(meta?.preambleLines || []),
  ];

  for (const subj of subjects) {
    const nameNorm = normalizeAlphaNum(subj.subject_name);
    const codeNorm = normalizeAlphaNum(subj.subject_code);
    let score = 0;
    let reason = "";

    for (let hIdx = 0; hIdx < subjectHintStrings.length; hIdx++) {
      const hint = subjectHintStrings[hIdx] || "";
      const hintNorm = normalizeAlphaNum(hint);
      if (!hintNorm) continue;
      const isExplicitSubjCol = hIdx < (meta?.detectedSubjectHints.length || 0);

      if (codeNorm && codeNorm.length >= 2 && new RegExp(`\\b${codeNorm}\\b`, "i").test(hintNorm)) {
        const s = isExplicitSubjCol ? 1.0 : 0.85;
        if (s > score) {
          score = s;
          reason = `Matched subject code "${subj.subject_code}"`;
        }
      }

      if (nameNorm && nameNorm.length >= 3 && hintNorm.includes(nameNorm)) {
        const s = isExplicitSubjCol ? 1.0 : 0.9;
        if (s > score) {
          score = s;
          reason = `Matched "${subj.subject_name}"`;
        }
      }

      // Check DepEd shorthand aliases
      for (const [aliasRegex, targetSubjRegex] of SUBJECT_ALIAS_PAIRS) {
        if (aliasRegex.test(hint) && targetSubjRegex.test(subj.subject_name)) {
          const s = isExplicitSubjCol ? 0.92 : 0.76;
          if (s > score) {
            score = s;
            reason = `Recognized "${subj.subject_name}" from metadata/filename`;
          }
        }
      }
    }

    // Curriculum vocabulary AI classification from question prompts
    if (promptSample.length >= 25) {
      for (const rule of SUBJECT_TOPIC_HINTS) {
        if (rule.keywords.test(promptSample) && rule.subjectRegex.test(`${subj.subject_name} ${subj.subject_code}`)) {
          const s = 0.72;
          if (s > score) {
            score = s;
            reason = `AI curriculum inference (${rule.label})`;
          }
        }
      }
    }

    // Boost subject whose grade_level aligns with detected section grade
    if (score > 0 && sectionDetected && bestSection && subj.grade_level === bestSection.grade_level) {
      score += 0.12;
    }

    if (score > bestSubjectScore) {
      bestSubjectScore = score;
      bestSubject = subj;
      subjectReason = reason;
    }
  }

  const subjectDetected = Boolean(bestSubject && bestSubjectScore >= 0.7);

  // 3. Detect Assessment Type
  let detectedType: AssessmentType = "Summative";
  let typeDetected = false;
  let typeReason = "Not explicitly specified — select Assessment Type manually";

  if (/\b(?:term\s*exam|term\s*[123]\s*exam|quarterly\s*exam|periodical\s*(?:test|exam)|periodic\s*(?:test|exam)|midterm|final\s*exam|exam(?:ination)?)\b/i.test(fullContext)) {
    detectedType = "Term Exam";
    typeDetected = true;
    typeReason = "Detected Term / Periodic Examination keywords";
  } else if (/\b(?:diagnostic|pre[-\s]*test|baseline)\b/i.test(fullContext)) {
    detectedType = "Diagnostic";
    typeDetected = true;
    typeReason = "Detected Diagnostic / Pre-test keywords";
  } else if (/\b(?:formative|quiz|seatwork|exit\s*ticket|drill|activity)\b/i.test(fullContext)) {
    detectedType = "Formative";
    typeDetected = true;
    typeReason = "Detected Formative / Quiz keywords";
  } else if (/\b(?:summative|long\s*test|unit\s*test|chapter\s*test|post[-\s]*test)\b/i.test(fullContext)) {
    detectedType = "Summative";
    typeDetected = true;
    typeReason = "Detected Summative Test keywords";
  } else if (parsed.extractedMetadata?.hasExplicitTotalItemsSignal) {
    if (parsed.totalItems === 50 || parsed.totalItems === 60) {
      detectedType = "Term Exam";
      typeDetected = true;
      typeReason = `Matched DepEd ${parsed.totalItems}-item Term Exam standard`;
    } else if (parsed.totalItems === 25 || parsed.totalItems === 30) {
      detectedType = "Summative";
      typeDetected = true;
      typeReason = `Matched DepEd ${parsed.totalItems}-item Summative Test standard`;
    }
  }

  // 4. Detect Test Date
  let detectedDate = defaultDateIso;
  let dateDetected = false;
  let dateReason = "Not found in file — confirm or pick Test Date manually";

  if (meta?.detectedDateIso) {
    detectedDate = meta.detectedDateIso;
    dateDetected = true;
    dateReason = "Extracted from file Timestamp / Date column";
  } else {
    const fnDateMatch = fullContext.match(/\b(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})\b/);
    if (fnDateMatch && fnDateMatch[1]) {
      const iso = parseFlexibleDateToIso(fnDateMatch[1]);
      if (iso) {
        detectedDate = iso;
        dateDetected = true;
        dateReason = "Extracted date from filename / header";
      }
    }
  }

  // 5. Detect Grading Period (T1 | T2 | T3)
  let detectedPeriod: GradingPeriod = defaultPeriod;
  let periodDetected = false;
  let periodReason = "Not specified in file — using active term (editable)";

  if (/\b(?:term\s*1|1st\s*term|first\s*term|t1|q1|1st\s*quarter|first\s*quarter)\b/i.test(fullContext)) {
    detectedPeriod = "T1";
    periodDetected = true;
    periodReason = "Detected Term 1 indicator in file";
  } else if (/\b(?:term\s*2|2nd\s*term|second\s*term|t2|q2|2nd\s*quarter|second\s*quarter)\b/i.test(fullContext)) {
    detectedPeriod = "T2";
    periodDetected = true;
    periodReason = "Detected Term 2 indicator in file";
  } else if (/\b(?:term\s*3|3rd\s*term|third\s*term|t3|q3|q4|3rd\s*quarter|4th\s*quarter|third\s*quarter|fourth\s*quarter)\b/i.test(fullContext)) {
    detectedPeriod = "T3";
    periodDetected = true;
    periodReason = "Detected Term 3 indicator in file";
  } else if (dateDetected && detectedDate) {
    const month = Number(detectedDate.split("-")[1] || 0);
    if (month >= 6 && month <= 9) {
      detectedPeriod = "T1";
      periodDetected = true;
      periodReason = "Inferred Term 1 from detected test date";
    } else if (month >= 10 && month <= 12) {
      detectedPeriod = "T2";
      periodDetected = true;
      periodReason = "Inferred Term 2 from detected test date";
    } else if (month >= 1 && month <= 4) {
      detectedPeriod = "T3";
      periodDetected = true;
      periodReason = "Inferred Term 3 from detected test date";
    }
  }

  // 6. Detect Assessment Title
  const explicitTitle = meta?.detectedTitleHints.find((t) => t.trim().length >= 4)?.trim();
  let finalTitle = "";
  let titleDetected = false;
  let titleReason = "Could not infer title — please type Assessment Title";

  if (explicitTitle) {
    finalTitle = explicitTitle;
    titleDetected = true;
    titleReason = "Extracted from spreadsheet header";
  } else if (cleanName) {
    finalTitle = cleanName;
    titleDetected = true;
    titleReason = "Derived from uploaded filename";
  } else if (subjectDetected && bestSubject) {
    finalTitle = `${detectedPeriod === "T1" ? "Term 1" : detectedPeriod === "T2" ? "Term 2" : "Term 3"} ${formatAssessmentType(detectedType)} in ${bestSubject.subject_name}`;
    titleDetected = true;
    titleReason = "Synthesized from AI-detected subject & term";
  }

  // 7. Total Test Items
  const itemsDetected = Boolean(meta?.hasExplicitTotalItemsSignal && parsed.totalItems > 0);
  const totalItemsReason = itemsDetected
    ? parsed.detectedFormat === "Google Forms / Item Matrix"
      ? `Counted ${parsed.totalItems} question column(s) in response matrix`
      : `Extracted explicit ${parsed.totalItems}-item total from score sheet`
    : "No explicit max-items column found — verify or edit manually";

  const detectedCount = [
    titleDetected,
    subjectDetected,
    sectionDetected,
    typeDetected,
    periodDetected,
    dateDetected,
    itemsDetected,
  ].filter(Boolean).length;

  return {
    title: { value: finalTitle, detected: titleDetected, reason: titleReason },
    subjectId: {
      value: subjectDetected && bestSubject ? bestSubject.id : "",
      detected: subjectDetected,
      reason: subjectDetected ? subjectReason : "Not detected in file — select Subject manually",
    },
    sectionId: {
      value: sectionDetected && bestSection ? bestSection.id : "",
      detected: sectionDetected,
      reason: sectionDetected ? sectionReason : "Not detected in file — select Grade & Section manually",
    },
    assessmentType: { value: detectedType, detected: typeDetected, reason: typeReason },
    gradingPeriod: { value: detectedPeriod, detected: periodDetected, reason: periodReason },
    testDate: { value: detectedDate, detected: dateDetected, reason: dateReason },
    totalItems: { value: parsed.totalItems || 20, detected: itemsDetected, reason: totalItemsReason },
    detectedCount,
    summaryNote: `AI analyzed file metadata and prompts: auto-filled ${detectedCount}/7 assessment fields.`,
  };
}

export interface LeastLearnedIntervention {
  itemNumber: number;
  competency: string;
  difficultyIndex: number;
  correctCount: number;
  totalExaminees: number;
  action: AssessmentItemAnalysis["action_recommendation"];
  diagnosticNote: string;
  remediationStrategy: string;
}

export interface AIItemAnalysisReport {
  modelLabel: string;
  generatedAt: string;
  executiveSummary: string;
  distributionInsight: string;
  testQualityAudit: {
    retainCount: number;
    reviseCount: number;
    rejectCount: number;
    auditNarrative: string;
  };
  keyStrengths: string[];
  leastLearnedInterventions: LeastLearnedIntervention[];
  remediationPlan: string[];
}

const QUESTION_TAIL_PATTERNS: RegExp[] = [
  /\bwhich (?:of the following |utility |statement |option |code |approach |method |evaluation |conclusion |answer )?.*?\??$/i,
  /\bwhat (?:is the most |would |will |happens |does |output |value |best ).*?\??$/i,
  /\bwhy (?:is |does |did |are |should ).*?\??$/i,
  /\bhow (?:does |do |can |would |many |should ).*?\??$/i,
  /\bselect the best.*$/i,
  /\bchoose the correct.*$/i,
];

const BLOOMS_VERBS: Array<{ pattern: RegExp; verb: string }> = [
  { pattern: /\bevaluat|most accurate|best justification|valid|assess|critique\b/i, verb: "Evaluate" },
  { pattern: /\bcompar|differ|contrast|distinguish|identical|vs\.?\b/i, verb: "Differentiate" },
  { pattern: /\banalyz|output|trace|debug|predict|behavior|why does\b/i, verb: "Analyze" },
  { pattern: /\bimplement|write|code|use|apply|solve|compute|calculate|convert\b/i, verb: "Apply" },
  { pattern: /\bdesign|construct|create|formulate|verify\b/i, verb: "Formulate" },
  { pattern: /\bexplain|describe|interpret|summariz\b/i, verb: "Explain" },
];

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for", "of",
  "with", "by", "from", "as", "is", "are", "was", "were", "be", "been", "this",
  "that", "these", "those", "it", "its", "they", "their", "them", "we", "you",
  "must", "can", "could", "should", "would", "will", "what", "which", "who",
  "when", "where", "why", "how", "following", "statement", "statements",
  "accurate", "most", "best", "correct", "appropriate", "option", "question",
  "student", "students", "programmer", "writes", "claims", "given", "below",
  "code", "evaluation", "scenario", "situation", "because", "both",
]);

const TECHNICAL_EXCLUDE = new Set([
  "which", "what", "why", "how", "when", "where", "while", "whose",
  "this", "that", "these", "those", "there", "their", "they",
  "true", "false", "both", "each", "only", "none", "some", "many",
  "most", "best", "first", "second", "third", "final", "following",
  "programmer", "student", "students", "teacher", "system", "school",
  "class", "method", "code", "example", "item", "test", "mythread",
  "incorrect", "correct", "accurate", "appropriate", "evaluation",
]);

/**
 * Extracts a concise DepEd-style learning competency statement directly from a raw
 * Google Forms / quiz question prompt, stripping multi-line code blocks and question boilerplate.
 */
export function extractCompetencyFromQuestion(
  questionPrompt: string,
  itemNumber: number,
  subjectHint?: string
): string {
  const normalized = (questionPrompt || "").replace(/\r\n/g, "\n").trim();
  if (!normalized || /^item\s*\d+$/i.test(normalized) || /^q\d+$/i.test(normalized)) {
    return subjectHint
      ? `Demonstrate mastery of ${subjectHint} competency (Item ${itemNumber})`
      : `Learning Competency for Item ${itemNumber}`;
  }

  // Detect Bloom's action verb from full prompt before stripping stems
  let verb = "Identify";
  for (const rule of BLOOMS_VERBS) {
    if (rule.pattern.test(normalized)) {
      verb = rule.verb;
      break;
    }
  }

  // Collapse code snippets inside the prompt while preserving recognizable API/class tokens
  const lines = normalized
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  // Extract technical/domain identifiers (CamelCase, PascalCase, snake_case, dotted calls like t.run())
  const technicalTokens = Array.from(
    new Set(
      (
        normalized.match(
          /\b(?:[A-Z][a-z0-9]+[A-Z][a-zA-Z0-9]*|[a-z]+\.[a-zA-Z0-9_]+\(\)|[a-z]+_[a-z0-9_]+)\b/g
        ) || []
      ).filter((tok) => {
        const lower = tok.toLowerCase();
        return tok.length >= 3 && !TECHNICAL_EXCLUDE.has(lower);
      })
    )
  ).slice(0, 3);

  // Use prose lines (avoid raw brace-only or assignment-only code lines) to build topic phrase
  const proseLines = lines.filter(
    (line) => !/^[{};()[\]]+$/.test(line) && !/^[A-Za-z0-9_<>[\]]+\s+[a-zA-Z0-9_]+\s*=\s*new\b/.test(line)
  );
  const baseText = (proseLines.join(" ") || lines.join(" "))
    .replace(/\s+/g, " ")
    .trim();

  let cleaned = baseText
    .replace(/^(?:a|an|the)\s+(?:programmer|student|teacher|developer|user|grading\s+system)\s+(?:writes|claims|observes|wants\s+to|needs\s+to|displays)\s*:?\s*(?:that\s+)?/i, "")
    .replace(/^(?:given|consider|suppose|assuming)\s+(?:that\s+)?/i, "")
    .trim();

  for (const tailRegex of QUESTION_TAIL_PATTERNS) {
    const stripped = cleaned.replace(tailRegex, "").trim();
    if (stripped.length >= 8) {
      cleaned = stripped;
    }
  }

  cleaned = cleaned
    .replace(/^is\s+the\s+most\s+accurate\s+evaluation.*$/i, "")
    .replace(/[:;,.?!]+$/, "")
    .trim();

  // If stripped prose is very short (e.g., pure code snippet question like "t.run();"), lean on extracted tokens
  if (cleaned.length < 14 && technicalTokens.length > 0) {
    cleaned = `behavior and usage of ${technicalTokens.join(", ")}`;
  }

  // If stripped prose is still too long, distill salient terms while keeping meaning
  if (cleaned.length > 88) {
    const words = cleaned
      .split(/\s+/)
      .filter((w) => {
        const cleanWord = w.toLowerCase().replace(/[^a-z0-9_-]/g, "");
        return cleanWord.length > 2 && !STOP_WORDS.has(cleanWord);
      });
    const condensed = words.slice(0, 10).join(" ");
    cleaned = condensed.length >= 12 ? condensed : cleaned.slice(0, 85).trim();
  }

  if (technicalTokens.length > 0) {
    const missingTokens = technicalTokens.filter(
      (tok) => !cleaned.toLowerCase().includes(tok.toLowerCase())
    );
    if (missingTokens.length > 0 && cleaned.length < 75) {
      cleaned = `${cleaned} (${missingTokens.slice(0, 2).join(", ")})`;
    }
  }

  if (!cleaned) {
    return `Demonstrate concept mastery for Item ${itemNumber}`;
  }

  const preserveLeadingCase = /^[A-Z][a-z0-9]+[A-Z]/.test(cleaned) || /^[A-Z]{2,}/.test(cleaned);
  const formattedBody = preserveLeadingCase
    ? cleaned
    : cleaned.charAt(0).toLowerCase() + cleaned.slice(1);
  const full = `${verb} ${formattedBody}`;
  return full.length > 110 ? `${full.slice(0, 107).trim()}...` : full;
}

/**
 * Generates an automated DepEd-compliant Item Analysis & Intervention Report
 * grounded in exact statistics (Mean, SD, MPS, Dj, and DO 8 s. 2015 mastery bands).
 */
export function generateAIItemAnalysisReport(
  assessment: Assessment,
  items: AssessmentItemAnalysis[]
): AIItemAnalysisReport {
  const totalItems = Number(assessment.total_items || items.length || 0);
  const rawRecords = Array.isArray(assessment.raw_scores) ? assessment.raw_scores : [];
  const examinees = Number(assessment.examinee_count || rawRecords.length || 0);
  const mean = Number(assessment.mean_score || 0);
  const sd = Number(assessment.standard_deviation || 0);
  const mps = Number(assessment.mean_percentage_score || 0);
  const passingCount = rawRecords.filter(
    (r) => Number(r.raw_score) >= Number(assessment.passing_score || 0)
  ).length;
  const passingRate = examinees > 0 ? (passingCount / examinees) * 100 : 0;

  const retainItems = items.filter((item) => item.action_recommendation === "Retain");
  const reviseItems = items.filter((item) => item.action_recommendation === "Revise");
  const rejectItems = items.filter((item) => item.action_recommendation === "Reject");

  const masteryVerdict =
    mps >= 96
      ? "Mastered"
      : mps >= 86
      ? "Closely Approximating Mastery"
      : mps >= 66
      ? "Moving Towards Mastery"
      : mps >= 35
      ? "Average Mastery"
      : "Low / Unmastered Competency Zone";

  const executiveSummary = [
    `Across N = ${examinees} examinees on this ${totalItems}-item ${formatAssessmentType(assessment.assessment_type)}, the class recorded a Mean Score of ${mean.toFixed(2)}/${totalItems} (SD = ${sd.toFixed(2)}) and a Mean Percentage Score (MPS) of ${mps.toFixed(2)}%, classifying overall performance under "${masteryVerdict}" (DepEd Order No. 8 s. 2015).`,
    mps >= 75
      ? `${passingRate.toFixed(1)}% of learners met or exceeded the ${assessment.passing_score}-point (75%) DepEd passing threshold, surpassing the 75% institutional MPS benchmark.`
      : `${passingRate.toFixed(1)}% of learners reached the ${assessment.passing_score}-point (75%) passing score, trailing the 75.00% DepEd MPS target by ${(75 - mps).toFixed(2)} percentage points and requiring targeted reteaching.`,
  ].join(" ");

  const relativeSpread = totalItems > 0 ? (sd / totalItems) * 100 : 0;
  let distributionInsight: string;
  if (examinees === 0) {
    distributionInsight = "No examinee scores are recorded for distribution modeling.";
  } else if (sd === 0 && mean > 0) {
    distributionInsight = "All examinees achieved identical scores (SD = 0.00), showing zero variance across the cohort.";
  } else if (relativeSpread < 12 && mps >= 75) {
    distributionInsight = `Tight score clustering (SD = ${sd.toFixed(2)}, ${relativeSpread.toFixed(1)}% of scale) indicates consistent mastery across most learners with minimal learning gaps.`;
  } else if (relativeSpread >= 18) {
    distributionInsight = `Wide score dispersion (SD = ${sd.toFixed(2)}, ${relativeSpread.toFixed(1)}% of scale) reveals heterogeneous mastery—high-performing learners mastered the material while a lower-scoring subgroup needs small-group scaffolding.`;
  } else {
    distributionInsight = `Moderate dispersion (SD = ${sd.toFixed(2)}) reflects healthy item discrimination between upper and lower proficiency groups.`;
  }

  let auditNarrative: string;
  if (reviseItems.length > retainItems.length && mps >= 85) {
    auditNarrative = `${reviseItems.length} of ${items.length} items scored Dj > 0.80 (Easy / Ceiling Effect), confirming strong content acquisition while signaling that harder higher-order thinking (HOTS) distractors are needed if future versions aim for finer discrimination.`;
  } else if (rejectItems.length > 0) {
    auditNarrative = `${rejectItems.length} item(s) fell below Dj < 0.20 (Reject) and should be inspected for ambiguous phrasing, misaligned answer keys, or untaught competencies before future reuse.`;
  } else {
    auditNarrative = `${retainItems.length} item(s) sit within the optimal discrimination band (Dj 0.21–0.80) and are ready to be banked in the school assessment repository.`;
  }

  const keyStrengths = items
    .filter((i) => Number(i.difficulty_index) >= 0.8)
    .sort((a, b) => Number(b.difficulty_index) - Number(a.difficulty_index))
    .slice(0, 4)
    .map(
      (i) =>
        `Item #${i.item_number} (Dj = ${Number(i.difficulty_index).toFixed(2)}, ${i.correct_responses_count}/${i.total_examinees} correct): ${i.learning_competency}`
    );

  if (keyStrengths.length === 0 && items.length > 0) {
    const topRetained = [...items]
      .sort((a, b) => Number(b.difficulty_index) - Number(a.difficulty_index))
      .slice(0, 3);
    topRetained.forEach((i) => {
      keyStrengths.push(
        `Item #${i.item_number} (Dj = ${Number(i.difficulty_index).toFixed(2)}): ${i.learning_competency}`
      );
    });
  }

  const sortedLowest = [...items].sort(
    (a, b) => Number(a.difficulty_index) - Number(b.difficulty_index)
  );
  const targetInterventions = sortedLowest
    .filter((item, idx) => Number(item.difficulty_index) < 0.85 || idx < 3)
    .slice(0, 5);

  const leastLearnedInterventions: LeastLearnedIntervention[] = targetInterventions.map((item) => {
    const dj = Number(item.difficulty_index);
    const missCount = Math.max(0, item.total_examinees - item.correct_responses_count);
    let diagnosticNote: string;
    let remediationStrategy: string;

    if (dj < 0.2) {
      diagnosticNote = `${missCount} of ${item.total_examinees} students missed this item (Dj = ${dj.toFixed(2)}). High probability of conceptual misconception or overly complex stem/distractor wording.`;
      remediationStrategy = `Conduct direct whole-class reteaching with worked examples, unpack why popular distractors fail, and rewrite the test stem before re-administering.`;
    } else if (dj < 0.55) {
      diagnosticNote = `Only ${(dj * 100).toFixed(0)}% mastery (${item.correct_responses_count}/${item.total_examinees} correct). Learners show partial procedural recall but struggle with application.`;
      remediationStrategy = `Run guided peer-coaching drills and step-by-step trace exercises targeting "${item.learning_competency}" during intervention time.`;
    } else if (dj <= 0.8) {
      diagnosticNote = `Healthy discrimination (Dj = ${dj.toFixed(2)}); ${missCount} student(s) still require reinforcement to close remaining gaps.`;
      remediationStrategy = `Provide targeted formative practice cards or error-analysis reflection for the ${missCount} learner(s) who missed this item.`;
    } else {
      diagnosticNote = `High mastery (Dj = ${dj.toFixed(2)}), though ${missCount} learner(s) missed it—representing the lowest relative score in a high-performing cohort.`;
      remediationStrategy = `Retain concept mastery via enrichment HOTS scenarios and check-in individually with the ${missCount} learner(s) needing clarification.`;
    }

    return {
      itemNumber: item.item_number,
      competency: item.learning_competency,
      difficultyIndex: dj,
      correctCount: item.correct_responses_count,
      totalExaminees: item.total_examinees,
      action: item.action_recommendation,
      diagnosticNote,
      remediationStrategy,
    };
  });

  const remediationPlan: string[] = [];
  if (leastLearnedInterventions[0]) {
    remediationPlan.push(
      `Priority Reteach (Lowest Dj): Begin next session with a 15-minute diagnostic recap on Item #${leastLearnedInterventions[0].itemNumber} ("${leastLearnedInterventions[0].competency}", Dj = ${leastLearnedInterventions[0].difficultyIndex.toFixed(2)}).`
    );
  }
  if (rejectItems.length > 0 || reviseItems.length > 0) {
    remediationPlan.push(
      `Test Bank Curation: Archive ${retainItems.length} optimal item(s); revise ${reviseItems.length} high-Dj item(s) with deeper application prompts${rejectItems.length > 0 ? ` and replace ${rejectItems.length} rejected item(s) (< 0.20)` : ""}.`
    );
  }
  remediationPlan.push(
    passingRate < 100
      ? `Targeted Learner Support: Pair the bottom-scoring learners (${Math.max(1, examinees - Math.round((passingRate / 100) * examinees))} below 75% threshold) with mastery stations or peer mentors before the next summative check.`
      : `Enrichment Extension: With 100% of examinees passing the 75% threshold, transition into synthesis/performance-task challenges aligned with the next curriculum competency.`
  );

  return {
    modelLabel: "e-FTNHS Automated Item Intelligence Engine (DepEd DO 8 s. 2015)",
    generatedAt: new Date().toISOString(),
    executiveSummary,
    distributionInsight,
    testQualityAudit: {
      retainCount: retainItems.length,
      reviseCount: reviseItems.length,
      rejectCount: rejectItems.length,
      auditNarrative,
    },
    keyStrengths,
    leastLearnedInterventions,
    remediationPlan,
  };
}

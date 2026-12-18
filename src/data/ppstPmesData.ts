/**
 * ppstPmesData.ts
 * Official DepEd Reference Catalog:
 * 1. Philippine Professional Standards for Teachers (PPST) — DepEd Order No. 42, s. 2017
 *    (7 Domains • 37 Strands • 4 Career Stages)
 * 2. Multi-Year Performance Management and Evaluation System (PMES) for Teachers
 *    — DepEd Memorandum No. 089, s. 2025 (SY 2025-2026 to SY 2027-2028)
 *    — DM-OSEC-OUHRODI-2026-0003 (SY 2026-2027 One-Observation Policy)
 */

export const PMES_REFERENCE_DRIVE = {
  title: "Multi-Year PMES for Teachers from SY 25-26 to SY 27-28",
  url: "https://drive.google.com/drive/u/0/folders/113uiyO9Bte9m2Eablrb4vZJQOtZp9Hzg",
} as const;

export type PPSTCareerStage =
  | "beginning"
  | "proficient"
  | "highly_proficient"
  | "distinguished";

export type PMESCotBracketId =
  | "teacher_1_3"
  | "teacher_4_7"
  | "master_1_2"
  | "master_3_5";

export type PMESSchoolYear = "SY 2025-2026" | "SY 2026-2027" | "SY 2027-2028";

export type PMESIndicatorType = "COI" | "NCOI";

export interface PPSTDomainInfo {
  domainNumber: number;
  title: string;
  shortTitle: string;
  description: string;
}

export interface PPSTStrandSpec {
  strandCode: string; // e.g. "1.1"
  domainNumber: number;
  domainTitle: string;
  strandTitle: string;
  stages: {
    beginning: string;         // .1
    proficient: string;        // .2
    highly_proficient: string; // .3
    distinguished: string;     // .4
  };
}

export interface PMESYearIndicatorEntry {
  strandCode: string;
  type: PMESIndicatorType;
  isCoreRepeating?: boolean; // Marked * in DM 089 s. 2025 (e.g., 1.1.2*, 1.4.2*, 1.5.2*)
  isContextSpecific?: boolean; // Strand 3.2 / 3.5 IP context rule in SY 2026-2027
  dualFunctionBrackets?: PMESCotBracketId[]; // DM 089 Table 11: Master Teacher COT + Mentoring evidence
  suggestedMovs: string;
  movOptions?: string[];
  stageMovOverrides?: Partial<Record<PMESCotBracketId, string>>;
  stageMovOptions?: Partial<Record<PMESCotBracketId, string[]>>;
}

export interface PMESYearSchedule {
  yearNumber: 1 | 2 | 3;
  schoolYear: PMESSchoolYear;
  label: string;
  policyBasis: string;
  cotPolicyNote: string;
  suspendedNote?: string;
  indicators: PMESYearIndicatorEntry[];
}

export interface COTBracketConfig {
  id: PMESCotBracketId;
  positionLabel: string;
  careerStageLabel: string;
  careerStageKey: PPSTCareerStage;
  ppstStageBadge: string;
  indicatorSuffix: "1" | "2" | "3" | "4";
  scaleMin: number;
  scaleMax: number;
  weightSummary: string;
  levelLabels: Record<number, string>;
}

export const COT_BRACKETS: Record<PMESCotBracketId, COTBracketConfig> = {
  teacher_1_3: {
    id: "teacher_1_3",
    positionLabel: "Teacher I – III",
    careerStageLabel: "Beginning towards Proficient",
    careerStageKey: "proficient",
    ppstStageBadge: "Transition Stage • COT Levels 2–6 • PPST .2 Indicators",
    indicatorSuffix: "2",
    scaleMin: 2,
    scaleMax: 6,
    weightSummary: "95% PPST Indicators + 5% Core Competencies",
    levelLabels: {
      2: "Level 2 (Poor / Beginning)",
      3: "Level 3 (Organizing)",
      4: "Level 4 (Developing)",
      5: "Level 5 (Applying)",
      6: "Level 6 (Consolidating / Outstanding)",
    },
  },
  teacher_4_7: {
    id: "teacher_4_7",
    positionLabel: "Teacher IV – VII",
    careerStageLabel: "Proficient",
    careerStageKey: "proficient",
    ppstStageBadge: "Career Stage 2 • COT Levels 3–7 • PPST .2 Indicators",
    indicatorSuffix: "2",
    scaleMin: 3,
    scaleMax: 7,
    weightSummary: "95% PPST Indicators + 5% Core Competencies",
    levelLabels: {
      3: "Level 3 (Organizing / Poor)",
      4: "Level 4 (Developing)",
      5: "Level 5 (Applying)",
      6: "Level 6 (Consolidating)",
      7: "Level 7 (Integrating / Outstanding)",
    },
  },
  master_1_2: {
    id: "master_1_2",
    positionLabel: "Master Teacher I – II",
    careerStageLabel: "Highly Proficient",
    careerStageKey: "highly_proficient",
    ppstStageBadge: "Career Stage 3 • COT Levels 4–8 • PPST .3 Indicators",
    indicatorSuffix: "3",
    scaleMin: 4,
    scaleMax: 8,
    weightSummary: "95% PPST Indicators + 2.5% Core + 2.5% Leadership",
    levelLabels: {
      4: "Level 4 (Developing / Poor)",
      5: "Level 5 (Applying)",
      6: "Level 6 (Consolidating)",
      7: "Level 7 (Integrating)",
      8: "Level 8 (Discriminating / Outstanding)",
    },
  },
  master_3_5: {
    id: "master_3_5",
    positionLabel: "Master Teacher III – V",
    careerStageLabel: "Distinguished",
    careerStageKey: "distinguished",
    ppstStageBadge: "Career Stage 4 • COT Levels 5–9 • PPST .4 Indicators",
    indicatorSuffix: "4",
    scaleMin: 5,
    scaleMax: 9,
    weightSummary: "95% PPST Indicators + 2.5% Core + 2.5% Leadership",
    levelLabels: {
      5: "Level 5 (Applying / Poor)",
      6: "Level 6 (Consolidating)",
      7: "Level 7 (Integrating)",
      8: "Level 8 (Discriminating)",
      9: "Level 9 (Synthesizing / Outstanding)",
    },
  },
};

export const PMES_BRACKET_ORDER: PMESCotBracketId[] = [
  "teacher_1_3",
  "teacher_4_7",
  "master_1_2",
  "master_3_5",
];

export const PPST_CAREER_STAGES: Array<{
  key: PPSTCareerStage;
  stageNumber: 1 | 2 | 3 | 4;
  suffix: "1" | "2" | "3" | "4";
  title: string;
  plantillaHint: string;
  pmesNote: string;
  summary: string;
}> = [
  {
    key: "beginning",
    stageNumber: 1,
    suffix: "1",
    title: "Career Stage 1: Beginning Teachers",
    plantillaHint: "Pre-Service / Entry Baseline",
    pmesNote:
      "PPST Stage 1 (.1) defines foundational induction expectations; in PMES (DM 089 s. 2025), Teacher I–III are rated as 'Beginning towards Proficient' using .2 indicators at COT Levels 2–6.",
    summary:
      "Possess the requisite qualifications and foundational knowledge of content, pedagogy, and learner-centered teaching.",
  },
  {
    key: "proficient",
    stageNumber: 2,
    suffix: "2",
    title: "Career Stage 2: Proficient Teachers",
    plantillaHint: "Teacher I–III (COT 2–6) & Teacher IV–VII (COT 3–7)",
    pmesNote:
      "Covers both 'Beginning towards Proficient' (Teacher I–III, COT Levels 2–6) and 'Proficient' (Teacher IV–VII, COT Levels 3–7) under PMES Annexes C-1 & C-2.",
    summary:
      "Professionally independent in applying skills vital to teaching-learning, assessment, and collaborative school engagement.",
  },
  {
    key: "highly_proficient",
    stageNumber: 3,
    suffix: "3",
    title: "Career Stage 3: Highly Proficient Teachers",
    plantillaHint: "Master Teacher I – II (COT 4–8)",
    pmesNote:
      "Rated on .3 indicators at COT Levels 4–8 under PMES Annex C-3, including colleague attendance at COT and dual Classroom + Mentoring MOVs.",
    summary:
      "Consistently display high performance, work collaboratively with colleagues, and mentor proficient teachers.",
  },
  {
    key: "distinguished",
    stageNumber: 4,
    suffix: "4",
    title: "Career Stage 4: Distinguished Teachers",
    plantillaHint: "Master Teacher III – V (COT 5–9)",
    pmesNote:
      "Rated on .4 indicators at COT Levels 5–9 under PMES Annex C-4, including colleague attendance at COT and dual Classroom + Mentoring MOVs.",
    summary:
      "Embody the highest standard for teaching grounded in global best practices and lead school/community-wide educational innovations.",
  },
];

export const PPST_DOMAINS: PPSTDomainInfo[] = [
  {
    domainNumber: 1,
    title: "Domain 1: Content Knowledge and Pedagogy",
    shortTitle: "Content Knowledge & Pedagogy",
    description:
      "Mastery of content knowledge within/across curriculum areas, research-based pedagogy, ICT, literacy/numeracy, HOTS, and classroom communication.",
  },
  {
    domainNumber: 2,
    title: "Domain 2: Learning Environment",
    shortTitle: "Learning Environment",
    description:
      "Safe, secure, fair, and supportive learning spaces with effective classroom structure, learner participation, purposive learning, and positive discipline.",
  },
  {
    domainNumber: 3,
    title: "Domain 3: Diversity of Learners",
    shortTitle: "Diversity of Learners",
    description:
      "Differentiated, culturally responsive, and inclusive instruction addressing learner gender, backgrounds, disabilities/talents, difficult circumstances, and IP groups.",
  },
  {
    domainNumber: 4,
    title: "Domain 4: Curriculum and Planning",
    shortTitle: "Curriculum & Planning",
    description:
      "Developmentally sequenced teaching-learning plans, competency-aligned outcomes, responsive learning programs, collegial feedback, and ICT/teaching resources.",
  },
  {
    domainNumber: 5,
    title: "Domain 5: Assessment and Reporting",
    shortTitle: "Assessment & Reporting",
    description:
      "Diagnostic, formative, and summative assessment design, learner attainment monitoring, timely feedback, stakeholder reporting, and data-informed instruction.",
  },
  {
    domainNumber: 6,
    title: "Domain 6: Community Linkages and Professional Engagement",
    shortTitle: "Community Linkages",
    description:
      "Contextualized community-responsive learning, parent/stakeholder partnerships, adherence to professional ethics, and school policies/procedures.",
  },
  {
    domainNumber: 7,
    title: "Domain 7: Personal Growth and Professional Development",
    shortTitle: "Personal Growth & PD",
    description:
      "Learner-centered teaching philosophy, upholding the dignity of teaching, professional networks, reflective improvement, and PPST-based PD goals.",
  },
];

/**
 * Complete 37 PPST Strands & Career Stage Indicators (DepEd Order No. 42, s. 2017)
 */
export const PPST_STRANDS: PPSTStrandSpec[] = [
  // ==================== DOMAIN 1 ====================
  {
    strandCode: "1.1",
    domainNumber: 1,
    domainTitle: "Content Knowledge and Pedagogy",
    strandTitle: "Content knowledge and its application within and across curriculum areas",
    stages: {
      beginning: "Demonstrate content knowledge and its application within and/or across curriculum teaching areas.",
      proficient: "Apply knowledge of content within and across curriculum teaching areas.",
      highly_proficient: "Model effective applications of content knowledge within and across curriculum teaching areas.",
      distinguished: "Model exemplary practice to improve the applications of content knowledge within and across curriculum teaching areas.",
    },
  },
  {
    strandCode: "1.2",
    domainNumber: 1,
    domainTitle: "Content Knowledge and Pedagogy",
    strandTitle: "Research-based knowledge and principles of teaching and learning",
    stages: {
      beginning: "Demonstrate an understanding of research-based knowledge and principles of teaching and learning.",
      proficient: "Use research-based knowledge and principles of teaching and learning to enhance professional practice.",
      highly_proficient: "Collaborate with colleagues in the conduct and application of research to enrich knowledge of content and pedagogy.",
      distinguished: "Lead colleagues in the advancement of the art and science of teaching based on their comprehensive knowledge of research and pedagogy.",
    },
  },
  {
    strandCode: "1.3",
    domainNumber: 1,
    domainTitle: "Content Knowledge and Pedagogy",
    strandTitle: "Positive use of ICT",
    stages: {
      beginning: "Show skills in the positive use of ICT to facilitate the teaching and learning process.",
      proficient: "Ensure the positive use of ICT to facilitate the teaching and learning process.",
      highly_proficient: "Promote effective strategies in the positive use of ICT to facilitate the teaching and learning process.",
      distinguished: "Mentor colleagues in the implementation of policies to ensure the positive use of ICT within or beyond the school.",
    },
  },
  {
    strandCode: "1.4",
    domainNumber: 1,
    domainTitle: "Content Knowledge and Pedagogy",
    strandTitle: "Strategies for promoting literacy and numeracy",
    stages: {
      beginning: "Demonstrate knowledge of teaching strategies that promote literacy and numeracy skills.",
      proficient: "Use a range of teaching strategies that enhance learner achievement in literacy and numeracy skills.",
      highly_proficient: "Evaluate with colleagues the effectiveness of teaching strategies that promote learner achievement in literacy and numeracy.",
      distinguished: "Model a comprehensive selection of effective teaching strategies that promote learner achievement in literacy and numeracy.",
    },
  },
  {
    strandCode: "1.5",
    domainNumber: 1,
    domainTitle: "Content Knowledge and Pedagogy",
    strandTitle: "Strategies for developing critical and creative thinking, as well as other higher-order thinking skills",
    stages: {
      beginning: "Apply teaching strategies that develop critical and creative thinking, and/or other higher-order thinking skills.",
      proficient: "Apply a range of teaching strategies to develop critical and creative thinking, as well as other higher-order thinking skills.",
      highly_proficient: "Develop and apply effective teaching strategies to promote critical and creative thinking, as well as other higher-order thinking skills.",
      distinguished: "Lead colleagues in reviewing, modifying and expanding their range of teaching strategies that promote critical and creative thinking, as well as other higher-order thinking skills.",
    },
  },
  {
    strandCode: "1.6",
    domainNumber: 1,
    domainTitle: "Content Knowledge and Pedagogy",
    strandTitle: "Mother Tongue, Filipino and English in teaching and learning",
    stages: {
      beginning: "Use Mother Tongue, Filipino and English to facilitate teaching and learning.",
      proficient: "Display proficient use of Mother Tongue, Filipino and English to facilitate teaching and learning.",
      highly_proficient: "Model and support colleagues in the proficient use of Mother Tongue, Filipino and English to improve teaching and learning, as well as to develop learners' pride of their language, heritage and culture.",
      distinguished: "Show exemplary skills in and advocate the use of Mother Tongue, Filipino and English in teaching and learning to facilitate the learners' language, cognitive and academic development and to foster pride of their language, heritage and culture.",
    },
  },
  {
    strandCode: "1.7",
    domainNumber: 1,
    domainTitle: "Content Knowledge and Pedagogy",
    strandTitle: "Classroom communication strategies",
    stages: {
      beginning: "Demonstrate an understanding of the range of verbal and non-verbal classroom communication strategies that support learner understanding, participation, engagement and achievement.",
      proficient: "Use effective verbal and non-verbal classroom communication strategies to support learner understanding, participation, engagement and achievement.",
      highly_proficient: "Display a wide range of effective verbal and non-verbal classroom communication strategies to support learner understanding, participation, engagement and achievement.",
      distinguished: "Exhibit exemplary practice in the use of effective verbal and non-verbal classroom communication strategies to support learner understanding, participation, engagement and achievement in different learning contexts.",
    },
  },

  // ==================== DOMAIN 2 ====================
  {
    strandCode: "2.1",
    domainNumber: 2,
    domainTitle: "Learning Environment",
    strandTitle: "Learner safety and security",
    stages: {
      beginning: "Demonstrate knowledge of policies, guidelines and procedures that provide safe and secure learning environments.",
      proficient: "Establish safe and secure learning environments to enhance learning through the consistent implementation of policies, guidelines and procedures.",
      highly_proficient: "Exhibit effective strategies that ensure safe and secure learning environments to enhance learning through the consistent implementation of policies, guidelines and procedures.",
      distinguished: "Apply comprehensive knowledge of and act as a resource person for policies, guidelines and procedures that relate to the implementation of safe and secure learning environments for learners.",
    },
  },
  {
    strandCode: "2.2",
    domainNumber: 2,
    domainTitle: "Learning Environment",
    strandTitle: "Fair learning environment",
    stages: {
      beginning: "Demonstrate understanding of learning environments that promote fairness, respect and care to encourage learning.",
      proficient: "Maintain learning environments that promote fairness, respect and care to encourage learning.",
      highly_proficient: "Exhibit effective practices to foster learning environments that promote fairness, respect and care to encourage learning.",
      distinguished: "Advocate and facilitate the use of effective practices to foster learning environments that promote fairness, respect and care to encourage learning.",
    },
  },
  {
    strandCode: "2.3",
    domainNumber: 2,
    domainTitle: "Learning Environment",
    strandTitle: "Management of classroom structure and activities",
    stages: {
      beginning: "Demonstrate knowledge of managing classroom structure that engages learners, individually or in groups, in meaningful exploration, discovery and hands-on activities within the available physical learning environments.",
      proficient: "Manage classroom structure to engage learners, individually or in groups, in meaningful exploration, discovery and hands-on activities within a range of physical learning environments.",
      highly_proficient: "Work with colleagues to model and share effective techniques in the management of classroom structure to engage learners, individually or in groups, in meaningful exploration, discovery and hands-on activities within a range of physical learning environments.",
      distinguished: "Model exemplary practices in the management of classroom structure and activities, and lead colleagues at the whole-school level to review and evaluate their practices.",
    },
  },
  {
    strandCode: "2.4",
    domainNumber: 2,
    domainTitle: "Learning Environment",
    strandTitle: "Support for learner participation",
    stages: {
      beginning: "Demonstrate understanding of supportive learning environments that nurture and inspire learner participation.",
      proficient: "Maintain supportive learning environments that nurture and inspire learners to participate, cooperate and collaborate in continued learning.",
      highly_proficient: "Work with colleagues to share successful strategies that sustain supportive learning environments that nurture and inspire learners to participate, cooperate and collaborate in continued learning.",
      distinguished: "Facilitate processes to review the effectiveness of the school's learning environment to nurture and inspire learner participation.",
    },
  },
  {
    strandCode: "2.5",
    domainNumber: 2,
    domainTitle: "Learning Environment",
    strandTitle: "Promotion of purposive learning",
    stages: {
      beginning: "Demonstrate knowledge of learning environments that motivate learners to work productively by assuming responsibility for their own learning.",
      proficient: "Apply a range of successful strategies that maintain learning environments that motivate learners to work productively by assuming responsibility for their own learning.",
      highly_proficient: "Model successful strategies and support colleagues in promoting learning environments that effectively motivate learners to work productively by assuming responsibility for their own learning.",
      distinguished: "Lead and empower colleagues in promoting learning environments that effectively motivate learners to achieve quality outcomes by assuming responsibility for their own learning.",
    },
  },
  {
    strandCode: "2.6",
    domainNumber: 2,
    domainTitle: "Learning Environment",
    strandTitle: "Management of learner behavior",
    stages: {
      beginning: "Demonstrate knowledge of positive and non-violent discipline in the management of learner behavior.",
      proficient: "Manage learner behavior constructively by applying positive and non-violent discipline to ensure learning-focused environments.",
      highly_proficient: "Exhibit effective and constructive behavior management skills by applying positive and non-violent discipline to ensure learning-focused environments.",
      distinguished: "Provide leadership in applying a wide range of strategies in the implementation of positive and non-violent discipline policies/procedures to ensure learning-focused environments.",
    },
  },

  // ==================== DOMAIN 3 ====================
  {
    strandCode: "3.1",
    domainNumber: 3,
    domainTitle: "Diversity of Learners",
    strandTitle: "Learners' gender, needs, strengths, interests and experiences",
    stages: {
      beginning: "Demonstrate knowledge and understanding of differentiated teaching to suit the learners' gender, needs, strengths, interests and experiences.",
      proficient: "Use differentiated, developmentally appropriate learning experiences to address learners' gender, needs, strengths, interests and experiences.",
      highly_proficient: "Work with colleagues to share differentiated, developmentally appropriate opportunities to address learners' differences in gender, needs, strengths, interests and experiences.",
      distinguished: "Lead colleagues to evaluate differentiated strategies to enrich teaching practices that address learners' differences in gender, needs, strengths, interests and experiences.",
    },
  },
  {
    strandCode: "3.2",
    domainNumber: 3,
    domainTitle: "Diversity of Learners",
    strandTitle: "Learners' linguistic, cultural, socio-economic and religious backgrounds",
    stages: {
      beginning: "Implement teaching strategies that are responsive to the learners' linguistic, cultural, socio-economic and religious backgrounds.",
      proficient: "Establish a learner-centered culture by using teaching strategies that respond to their linguistic, cultural, socio-economic and religious backgrounds.",
      highly_proficient: "Exhibit a learner-centered culture that promotes success by using effective teaching strategies that respond to their linguistic, cultural, socio-economic and religious backgrounds.",
      distinguished: "Model exemplary teaching practices that recognize and affirm diverse linguistic, cultural, socio-economic and religious backgrounds to promote learner success.",
    },
  },
  {
    strandCode: "3.3",
    domainNumber: 3,
    domainTitle: "Diversity of Learners",
    strandTitle: "Learners with disabilities, giftedness and talents",
    stages: {
      beginning: "Use strategies responsive to learners with disabilities, giftedness and talents.",
      proficient: "Design, adapt and implement teaching strategies that are responsive to learners with disabilities, giftedness and talents.",
      highly_proficient: "Assist colleagues to design, adapt and implement teaching strategies that are responsive to learners with disabilities, giftedness and talents.",
      distinguished: "Lead colleagues in designing, adapting and implementing teaching strategies that are responsive to learners with disabilities, giftedness and talents.",
    },
  },
  {
    strandCode: "3.4",
    domainNumber: 3,
    domainTitle: "Diversity of Learners",
    strandTitle: "Learners in difficult circumstances",
    stages: {
      beginning: "Demonstrate understanding of the special educational needs of learners in difficult circumstances, including: geographic isolation; chronic illness; displacement due to armed conflict, urban resettlement or disasters; child abuse and child labor practices.",
      proficient: "Plan and deliver teaching strategies that are responsive to the special educational needs of learners in difficult circumstances, including: geographic isolation; chronic illness; displacement due to armed conflict, urban resettlement or disasters; child abuse and child labor practices.",
      highly_proficient: "Evaluate with colleagues teaching strategies that are responsive to the special educational needs of learners in difficult circumstances.",
      distinguished: "Model a range of high level skills responsive to the special educational needs of learners in difficult circumstances.",
    },
  },
  {
    strandCode: "3.5",
    domainNumber: 3,
    domainTitle: "Diversity of Learners",
    strandTitle: "Learners from indigenous groups",
    stages: {
      beginning: "Demonstrate knowledge of teaching strategies that are inclusive of learners from indigenous groups.",
      proficient: "Adapt and use culturally appropriate teaching strategies to address the needs of learners from indigenous groups.",
      highly_proficient: "Develop and apply teaching strategies to address effectively the needs of learners from indigenous groups.",
      distinguished: "Show comprehensive skills in delivering culturally appropriate teaching strategies to address effectively the needs of learners from indigenous groups.",
    },
  },

  // ==================== DOMAIN 4 ====================
  {
    strandCode: "4.1",
    domainNumber: 4,
    domainTitle: "Curriculum and Planning",
    strandTitle: "Planning and management of teaching and learning process",
    stages: {
      beginning: "Prepare developmentally sequenced teaching and learning process to meet curriculum requirements.",
      proficient: "Plan, manage and implement developmentally sequenced teaching and learning process to meet curriculum requirements and varied teaching contexts.",
      highly_proficient: "Develop and apply effective strategies in the planning and management of developmentally sequenced teaching and learning process to meet curriculum requirements and varied teaching contexts.",
      distinguished: "Model exemplary practice and lead colleagues in enhancing current practices in the planning and management of developmentally sequenced teaching and learning process.",
    },
  },
  {
    strandCode: "4.2",
    domainNumber: 4,
    domainTitle: "Curriculum and Planning",
    strandTitle: "Learning outcomes aligned with learning competencies",
    stages: {
      beginning: "Identify learning outcomes that are aligned with learning competencies.",
      proficient: "Set achievable and appropriate learning outcomes that are aligned with learning competencies.",
      highly_proficient: "Model to colleagues the setting of achievable and challenging learning outcomes that are aligned with learning competencies to cultivate a culture of excellence for all learners.",
      distinguished: "Exhibit high-level skills and lead in setting achievable and challenging learning outcomes that are aligned with learning competencies towards the cultivation of a culture of excellence for all.",
    },
  },
  {
    strandCode: "4.3",
    domainNumber: 4,
    domainTitle: "Curriculum and Planning",
    strandTitle: "Relevance and responsiveness of learning programs",
    stages: {
      beginning: "Demonstrate knowledge in the implementation of relevant and responsive learning programs.",
      proficient: "Adapt and implement learning programs that ensure relevance and responsiveness to the needs of all learners.",
      highly_proficient: "Work collaboratively with colleagues to evaluate the design of learning programs that develop the knowledge and skills of learners at different ability levels.",
      distinguished: "Provide advice in the design and implementation of relevant and responsive learning programs that develop the knowledge and skills of learners at different ability levels.",
    },
  },
  {
    strandCode: "4.4",
    domainNumber: 4,
    domainTitle: "Curriculum and Planning",
    strandTitle: "Professional collaboration to enrich teaching practice",
    stages: {
      beginning: "Seek advice concerning strategies that can enrich teaching practice.",
      proficient: "Participate in collegial discussions that use teacher and learner feedback to enrich teaching practice.",
      highly_proficient: "Review with colleagues, teacher and learner feedback to plan, facilitate, and enrich teaching practice.",
      distinguished: "Lead colleagues in professional discussions to plan and implement strategies that enrich teaching practice.",
    },
  },
  {
    strandCode: "4.5",
    domainNumber: 4,
    domainTitle: "Curriculum and Planning",
    strandTitle: "Teaching and learning resources including ICT",
    stages: {
      beginning: "Show skills in the selection, development and use of a variety of teaching and learning resources, including ICT, to address learning goals.",
      proficient: "Select, develop, organize and use appropriate teaching and learning resources, including ICT, to address learning goals.",
      highly_proficient: "Advise and guide colleagues in the selection, organization, development and use of appropriate teaching and learning resources, including ICT, to address specific learning goals.",
      distinguished: "Model exemplary skills and lead colleagues in the development and evaluation of teaching and learning resources, including ICT, for use within and beyond the school.",
    },
  },

  // ==================== DOMAIN 5 ====================
  {
    strandCode: "5.1",
    domainNumber: 5,
    domainTitle: "Assessment and Reporting",
    strandTitle: "Design, selection, organization and utilization of assessment strategies",
    stages: {
      beginning: "Demonstrate knowledge of the design, selection, organization and use of diagnostic, formative and summative assessment strategies consistent with curriculum requirements.",
      proficient: "Design, select, organize and use diagnostic, formative and summative assessment strategies consistent with curriculum requirements.",
      highly_proficient: "Work collaboratively with colleagues to review the design, selection, organization and use of a range of effective diagnostic, formative and summative assessment strategies consistent with curriculum requirements.",
      distinguished: "Lead initiatives in the evaluation of assessment policies and guidelines that relate to the design, selection, organization and use of effective diagnostic, formative and summative assessment strategies consistent with curriculum requirements.",
    },
  },
  {
    strandCode: "5.2",
    domainNumber: 5,
    domainTitle: "Assessment and Reporting",
    strandTitle: "Monitoring and evaluation of learner progress and achievement",
    stages: {
      beginning: "Demonstrate knowledge of monitoring and evaluation of learner progress and achievement using learner attainment data.",
      proficient: "Monitor and evaluate learner progress and achievement using learner attainment data.",
      highly_proficient: "Interpret collaboratively monitoring and evaluation strategies of attainment data to support learner progress and achievement.",
      distinguished: "Provide advice on, and mentor colleagues in the effective analysis and use of learner attainment data.",
    },
  },
  {
    strandCode: "5.3",
    domainNumber: 5,
    domainTitle: "Assessment and Reporting",
    strandTitle: "Feedback to improve learning",
    stages: {
      beginning: "Demonstrate knowledge of providing timely, accurate and constructive feedback to improve learner performance.",
      proficient: "Use strategies for providing timely, accurate and constructive feedback to improve learner performance.",
      highly_proficient: "Use effective strategies for providing timely, accurate and constructive feedback to encourage learners to reflect on and improve their own learning.",
      distinguished: "Exhibit exemplary skills and lead initiatives to support colleagues in applying strategies that effectively provide timely, accurate and constructive feedback to learners to improve learning achievement.",
    },
  },
  {
    strandCode: "5.4",
    domainNumber: 5,
    domainTitle: "Assessment and Reporting",
    strandTitle: "Communication of learner needs, progress and achievement to key stakeholders",
    stages: {
      beginning: "Demonstrate familiarity with a range of strategies for communicating learner needs, progress and achievement.",
      proficient: "Communicate promptly and clearly the learners' needs, progress and achievement to key stakeholders, including parents/guardians.",
      highly_proficient: "Apply skills in the effective communication of learner needs, progress and achievement to key stakeholders, including parents/guardians.",
      distinguished: "Share with colleagues a wide range of strategies that ensure effective communication of learner needs, progress and achievement to key stakeholders, including parents/guardians.",
    },
  },
  {
    strandCode: "5.5",
    domainNumber: 5,
    domainTitle: "Assessment and Reporting",
    strandTitle: "Use of assessment data to enhance teaching and learning practices and programs",
    stages: {
      beginning: "Demonstrate an understanding of the role of assessment data as feedback in teaching and learning practices and programs.",
      proficient: "Utilize assessment data to inform the modification of teaching and learning practices and programs.",
      highly_proficient: "Work collaboratively with colleagues to analyze and utilize assessment data to modify practices and programs to further support learner progress and achievement.",
      distinguished: "Lead colleagues to explore, design and implement effective practices and programs using information derived from assessment data.",
    },
  },

  // ==================== DOMAIN 6 ====================
  {
    strandCode: "6.1",
    domainNumber: 6,
    domainTitle: "Community Linkages and Professional Engagement",
    strandTitle: "Establishment of learning environments that are responsive to community contexts",
    stages: {
      beginning: "Demonstrate an understanding of knowledge of learning environments that are responsive to community contexts.",
      proficient: "Maintain learning environments that are responsive to community contexts.",
      highly_proficient: "Reflect on and evaluate learning environments that are responsive to community contexts.",
      distinguished: "Model exemplary practice and empower colleagues to establish and maintain effective learning environments that are responsive to community contexts.",
    },
  },
  {
    strandCode: "6.2",
    domainNumber: 6,
    domainTitle: "Community Linkages and Professional Engagement",
    strandTitle: "Engagement of parents and the wider school community in the educative process",
    stages: {
      beginning: "Seek advice concerning strategies that build relationships with parents/guardians and the wider community.",
      proficient: "Build relationships with parents/guardians and the wider school community to facilitate involvement in the educative process.",
      highly_proficient: "Guide colleagues to strengthen relationships with parents/guardians and the wider school community to maximize their involvement in the educative process.",
      distinguished: "Lead in consolidating networks that strengthen relationships with parents/guardians and the wider school community to maximize their involvement in the educative process.",
    },
  },
  {
    strandCode: "6.3",
    domainNumber: 6,
    domainTitle: "Community Linkages and Professional Engagement",
    strandTitle: "Professional ethics",
    stages: {
      beginning: "Demonstrate awareness of existing laws and regulations that apply to the teaching profession, and become familiar with the responsibilities specified in the Code of Ethics for Professional Teachers.",
      proficient: "Review regularly personal teaching practice using existing laws and regulations that apply to the teaching profession and the responsibilities specified in the Code of Ethics for Professional Teachers.",
      highly_proficient: "Discuss with colleagues teaching and learning practices that apply existing codes, laws and regulations that apply to the teaching profession, and the responsibilities specified in the Code of Ethics for Professional Teachers.",
      distinguished: "Lead colleagues in the regular review of existing codes, laws and regulations that apply to the teaching profession, and the responsibilities as specified in the Code of Ethics for Professional Teachers.",
    },
  },
  {
    strandCode: "6.4",
    domainNumber: 6,
    domainTitle: "Community Linkages and Professional Engagement",
    strandTitle: "School policies and procedures",
    stages: {
      beginning: "Demonstrate knowledge and understanding of school policies and procedures to foster harmonious relationship with the wider school community.",
      proficient: "Comply with and implement school policies and procedures consistently to foster harmonious relationships with learners, parents, and other stakeholders.",
      highly_proficient: "Exhibit commitment to and support teachers in the implementation of school policies and procedures to foster harmonious relationships with learners, parents and other stakeholders.",
      distinguished: "Evaluate existing school policies and procedures to make them more responsive to the needs of the learners, parents and other stakeholders.",
    },
  },

  // ==================== DOMAIN 7 ====================
  {
    strandCode: "7.1",
    domainNumber: 7,
    domainTitle: "Personal Growth and Professional Development",
    strandTitle: "Philosophy of teaching",
    stages: {
      beginning: "Articulate a personal philosophy of teaching that is learner-centered.",
      proficient: "Apply a personal philosophy of teaching that is learner-centered.",
      highly_proficient: "Manifest a learner-centered teaching philosophy in various aspects of practice and support colleagues in enhancing their own learner-centered teaching philosophy.",
      distinguished: "Model a learner-centered teaching philosophy through teaching practices that stimulate colleagues to engage in further professional learning.",
    },
  },
  {
    strandCode: "7.2",
    domainNumber: 7,
    domainTitle: "Personal Growth and Professional Development",
    strandTitle: "Dignity of teaching as a profession",
    stages: {
      beginning: "Demonstrate behaviors that uphold the dignity of teaching as a profession by exhibiting qualities such as caring attitude, respect and integrity.",
      proficient: "Adopt practices that uphold the dignity of teaching as a profession by exhibiting qualities such as caring attitude, respect and integrity.",
      highly_proficient: "Identify and utilize personal professional strengths to uphold the dignity of teaching as a profession to help build a positive teaching and learning culture within the school.",
      distinguished: "Act as a role model and advocate for upholding the dignity of teaching as a profession to build a positive teaching and learning culture within and beyond the school.",
    },
  },
  {
    strandCode: "7.3",
    domainNumber: 7,
    domainTitle: "Personal Growth and Professional Development",
    strandTitle: "Professional links with colleagues",
    stages: {
      beginning: "Seek opportunities to establish professional links with colleagues.",
      proficient: "Participate in professional networks to share knowledge and to enhance practice.",
      highly_proficient: "Contribute actively to professional networks within and between schools to improve knowledge and to enhance practice.",
      distinguished: "Take a leadership role in supporting colleagues' engagement with professional networks within and across schools to advance knowledge and practice in identified areas of need.",
    },
  },
  {
    strandCode: "7.4",
    domainNumber: 7,
    domainTitle: "Personal Growth and Professional Development",
    strandTitle: "Professional reflection and learning to improve practice",
    stages: {
      beginning: "Demonstrate an understanding of how professional reflection and learning can be used to improve practice.",
      proficient: "Develop a personal professional improvement plan based on reflection of one's practice and ongoing professional learning.",
      highly_proficient: "Initiate professional reflections and promote learning opportunities with colleagues to improve practice.",
      distinguished: "Demonstrate leadership within and across school contexts in critically evaluating practice and setting clearly defined targets for professional development.",
    },
  },
  {
    strandCode: "7.5",
    domainNumber: 7,
    domainTitle: "Personal Growth and Professional Development",
    strandTitle: "Professional development goals",
    stages: {
      beginning: "Demonstrate motivation to realize professional development goals based on the Philippine Professional Standards for Teachers.",
      proficient: "Set professional development goals based on the Philippine Professional Standards for Teachers.",
      highly_proficient: "Reflect on the Philippine Professional Standards for Teachers to plan personal professional development goals and assist colleagues in planning and achieving their own goals.",
      distinguished: "Lead reforms in enhancing professional development programs based on an in-depth knowledge and understanding of the Philippine Professional Standards for Teachers.",
    },
  },
];

/**
 * Exact Multi-Year PMES Cycle Schedule
 * Verified against:
 * - DepEd Memorandum No. 089, s. 2025 (Tables 3, 4, 5 & Table 11)
 * - Memorandum DM-OSEC-OUHRODI-2026-0001 (SY 2025–2026 Transition Guidance)
 * - Memorandum DM-OSEC-OUHRODI-2026-0003 (SY 2026–2027 Table 1: 12 Indicators) & Dec 1, 2026 Supplemental Guidance
 */
export const PMES_YEAR_SCHEDULES: PMESYearSchedule[] = [
  {
    yearNumber: 1,
    schoolYear: "SY 2025-2026",
    label: "Year 1 • SY 2025–2026",
    policyBasis: "DM No. 089, s. 2025 (Tables 3–5) & Official Annexes C-1 to C-4",
    cotPolicyNote:
      "14 PPST indicators (9 COIs + 5 NCOIs). Core COIs (1.1*, 1.4*, 1.5*) repeat in the cycle. MOVs strictly follow Annexes C-1 to C-4 per career stage.",
    indicators: [
      {
        strandCode: "1.1",
        type: "COI",
        isCoreRepeating: true,
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheets and proof of attendance of colleague/s",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "1.4",
        type: "COI",
        isCoreRepeating: true,
        dualFunctionBrackets: ["master_1_2"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "Performance Monitoring and Coaching Form (PMCF)",
            "Minutes of the discussion highlighting qualitative feedback based on classroom observations and quantitative feedback based on Literacy and Numeracy Assessment Results",
            "Minutes of the discussion highlighting recommendations for refinement of strategies based on the results of evaluation",
            "Approved Action Plan highlighting the utilization/adoption of refined/enhanced strategies",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "1.5",
        type: "COI",
        isCoreRepeating: true,
        dualFunctionBrackets: ["master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheets and proof of attendance of colleague/s",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "Minutes of the discussion in relation to the teaching strategies and attendance sheet",
            "Inventory of modified and expanded teaching strategies validated by the SH",
            "School/Division-Approved Innovation Paper highlighting the mechanism, established",
            "Monitoring and Evaluation report on the sustained knowledge sharing mechanism and collaborative culture among colleagues to continuously review, modify, and expand teaching strategies",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "2.3",
        type: "COI",
        dualFunctionBrackets: ["master_1_2", "master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "LAC Plan and Accomplishment Report",
            "Minutes of meeting/FGD/mentoring and coaching sessions",
            "Performance Monitoring and Coaching Form (PMCF)",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) rating sheet",
            "Accomplishment Report of LAC sessions with Proof/s of attendance that highlights the objective",
            "Activity/Project Proposal detailing the whole-school level review and evaluation mechanism for teachers",
            "Monitoring and Evaluation Report on sustaining the mechanism of a whole-school review and evaluation for teachers",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "2.6",
        type: "COI",
        dualFunctionBrackets: ["master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "LAC Plan/INSET Proposal",
            "LAC/INSET Accomplishment Report",
            "Performance Monitoring and Coaching Form (PMCF)",
            "M&E Report",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "3.1",
        type: "COI",
        dualFunctionBrackets: ["master_1_2", "master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "Approved LAC Plan/Action Plan outlining scheduled collegial discussions to share differentiated, developmentally appropriate strategies",
            "Minutes or documented notes highlighting the sharing of differentiated, developmentally appropriate strategies",
            "Minutes of LAC sessions and other collegial discussions highlighting synthesized insights and best practices shared",
            "Performance Monitoring and Coaching Form (PMCF) with annotations showing how the teacher guided colleague",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "Approved LAC Plan/Activity Proposal/Action Plan detailing the planned evaluation of differentiated teaching strategies to enhance practices that address diverse learner needs",
            "Accomplishment Report of LAC/Activity Proposal/Action Plan documenting how colleagues were led in evaluating differentiated strategies—guided by classroom observation data, lesson plans, and daily lesson logs—to enrich practices that effectively address diverse learner needs",
            "Minutes of meetings, LAC sessions, or other collaborative activities highlighting how findings from the evaluation of differentiated strategies were synthesized with colleagues to inform and enhance teaching practices that effectively address diverse learner needs",
            "Performance Monitoring and Coaching Form (PMCF) with annotations highlighting how colleagues were guided in utilizing evaluation findings of differentiated strategies to enhance teaching practices that address diverse learner needs",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "4.1",
        type: "COI",
        dualFunctionBrackets: ["master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) rating sheet and proof of attendance of colleague/s",
            "Approved LAC Plan or Instructional Supervisory Plan and Accomplishment report/minutes of LAC, FGD session or other collegial discussions, highlighting exemplary practices in planning and managing developmentally sequenced teaching and learning processes",
            "Accomplished PMCF, highlighting the feedback/recommendation given to colleague/s in relation to planning and managing developmentally sequenced teaching and learning processes",
            "Lesson plan of colleagues as outputs in LAC sessions or other collegial discussions with attached PMCF, highlighting feedback and recommendations on the effective application of the relevant exemplary practice",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "4.4",
        type: "NCOI",
        movOptions: [
          "Proof/s of attendance in LAC sessions/ meetings/other collegial discussions related to the indicator",
          "Learning journal showing the teacher's reflection on enriching his/her teaching practice based on the LAC sessions/ meetings/ other collegial discussions on teacher and learner feedback, with proof/s of attendance",
          "Accomplishment report/minutes of LAC sessions or other collegial discussions, highlighting the teacher's contribution in the professional collaboration",
        ],
        stageMovOptions: {
          teacher_4_7: [
            "Proof/s of attendance in LAC sessions/meetings/other collegial discussions related to the indicator",
            "Learning journal showing the teacher's reflection on enriching the teaching practice based on the teacher and learner feedback obtained from the LAC sessions/meetings/other collegial discussions attended",
            "Accomplishment report/minutes of LAC session or other collegial discussions, highlighting the teacher's contribution in the professional collaboration",
            "Action plan for enriching the teaching practice based on the teacher and learner feedback obtained from the LAC sessions/meetings/other collegial discussions",
          ],
          master_1_2: [
            "Consolidated teacher and learner feedback obtained through observations, interviews or other data gathering mechanisms, signed by the school head",
            "Approved LAC Plan or Instructional Supervisory Plan and accomplishment report/minutes of LAC session or other collegial discussions, highlighting teacher and learner feedback used to enrich the teaching practice",
            "Summary of agreements and recommendations from the conducted LAC sessions or other collegial discussions signed by the school head",
            "Accomplished Performance Monitoring and Coaching Forms, highlighting the use of teacher and learner feedback in enriching the teaching practice",
          ],
          master_3_5: [
            "Approved LAC Plan or Instructional Supervisory Plan and Accomplishment report/minutes of LAC session or other collegial discussions highlighting strategies that enrich the teaching practice",
            "Accomplished PMCF, highlighting feedback/recommendation given to colleague/s in relation to planning and implementing strategies that enrich the teaching practice",
            "Approved proposal for the collaborative implementation of an innovative teaching strategy/intervention to enrich the teaching practice",
            "Accomplishment Report for the collaborative implementation of an innovative teaching strategy/intervention to enrich the teaching practice, signed by the school head/head of office",
          ],
        },
        suggestedMovs:
          "Proof/s of attendance in LAC sessions/meetings/other collegial discussions • Learning journal with proof/s of attendance • Accomplishment report/minutes of LAC sessions or other collegial discussions",
      },
      {
        strandCode: "4.5",
        type: "COI",
        dualFunctionBrackets: ["master_1_2", "master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) rating sheet and proof of attendance of colleague/s",
            "Approved LAC Plan or Instructional Supervisory Plan and accomplishment report/minutes of LAC session or other collegial discussions, highlighting practices in the selection, organization, development and use of appropriate teaching and learning resources, including ICT, to address specific learning goals",
            "Lesson plan or other teaching and learning resources of colleagues with attached PMCF, highlighting feedback and recommendations on the application of a professional practice related to the indicator",
            "Accomplished PMCF, highlighting the colleagues' progress in the application of a professional practice related to the indicator",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) rating sheet and proof of attendance of colleague/s",
            "Validated teaching and learning resources, including ICT, collaboratively developed by the Distinguished Teacher and his/her colleagues",
            "Certificate of utilization of the teaching and learning resource within the school signed by the school head",
            "Certificate of adoption of the teaching and learning resource by another school signed by its head of office",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "5.1",
        type: "COI",
        dualFunctionBrackets: ["master_1_2", "master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) rating sheet and proof of attendance of colleague/s",
            "Approved LAC Plan or Instructional Supervisory Plan",
            "Accomplishment report/minutes of LAC, FGD session or other collegial discussions",
            "Summary of agreements and recommendations from the conducted LAC/ FGD sessions or other collegial discussions signed by the school head",
            "Accomplished Performance Monitoring and Coaching Forms, highlighting the design, selection, organization, and use of a range of effective diagnostic, formative, and summative assessment strategies",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "Minutes of LAC/ Coaching and Mentoring session, or other meetings, with proof of attendance",
            "Accomplishment Report on the conducted evaluation of policy with result of collaborative review of policy and/or guidelines on design, selection, organization and utilization of assessment strategies",
            "Approved proposal on the assessment policy and/or guidelines",
            "Certificate of Adoption on the implemented assessment policy and/or guidelines",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "5.2",
        type: "NCOI",
        movOptions: [
          "Class Record",
          "Test Result and Analysis",
          "Remedial and Intervention Program Plan",
          "Report on Remedial and Intervention Program",
        ],
        stageMovOptions: {
          master_1_2: [
            "Approved Instructional Supervisory (IS) Plan/ LAC Plan",
            "Minutes of LAC/ Coaching and Mentoring session, or other meetings, with proof of attendance",
            "Performance Monitoring and Coaching Form (PMCF)",
          ],
          master_3_5: [
            "Approved LAC/ Coaching and Mentoring Plan",
            "LAC Accomplishment Report reflecting the introduced approach in the effective analysis and use of learner attainment of data",
            "Program/ Work Action Plan / Workplace Application Plan",
            "Accomplishment Report of the program",
          ],
        },
        suggestedMovs:
          "Class Record • Test Result and Analysis • Remedial and Intervention Program Plan • Report on Remedial and Intervention Program",
      },
      {
        strandCode: "5.4",
        type: "NCOI",
        movOptions: [
          "Sample of corrected test paper of a learner in a learning area with the parent's or guardian's signature, date of receipt, and feedback",
          "Narrative documentation/minutes of meetings with key stakeholders (e.g., PTA, SGC, SPT, CPC, etc.)",
          "Report card with parent's or guardian's signature and feedback in all quarters supported by minutes of meeting",
          "Communication log with key stakeholders (e.g., parents/guardians, co-teachers, LGU, etc.) using various modalities",
          "Others (please specify and provide annotations)",
        ],
        stageMovOptions: {
          master_1_2: [
            "Sample of learners' test results signed by parents and corresponding evidence of improvement",
            "Attendance sheet/record of dialogue/minutes of parent-teacher conference",
            "Individualized Learning Plan signed by learner, parents and corresponding evidence of improvement",
            "Signed report cards of students at risk with corresponding evidence of improvement",
            "Modified communication tools/ forms/ templates",
            "Others (Please specify)",
          ],
          master_3_5: [
            "Accomplished PMCF, highlighting feedback/recommendation given to colleague/s",
            "Narrative Report, Documentation and Accomplishment Report of capacity-building (i.e., LAC, INSET, etc.) with colleague",
            "Approved Action Plan with proof of FGD plan for continuity of mentoring and coaching",
            "Accomplishment Report/ Annual Report",
          ],
        },
        suggestedMovs:
          "Sample of corrected test paper with parent's/guardian's signature, date of receipt & feedback • Narrative documentation/minutes of stakeholder meetings • Report card with parent's/guardian's signature & feedback in all quarters • Communication log with key stakeholders • Others (please specify and provide annotations)",
      },
      {
        strandCode: "7.1",
        type: "NCOI",
        movOptions: [
          "Lesson Plan (with annotation describing the application of a personal philosophy of teaching that is learner-centered)",
          "Activity Sheet (with annotation describing the application of a personal philosophy of teaching that is learner-centered)",
          "Visual aids/Instructional materials (with annotation describing the application of a personal philosophy of teaching that is learner-centered)",
          "Assessment materials (with annotation describing the application of a personal philosophy of teaching that is learner-centered)",
          "Others (specify) (with annotation describing the application of a personal philosophy of teaching that is learner-centered)",
        ],
        stageMovOptions: {
          master_1_2: [
            "Lesson Plan or any instructional material used by the Highly Proficient Teacher in actual teaching",
            "Lesson Plan used by the Proficient Teacher with comments from the Highly Proficient Teacher",
            "Performance Monitoring and Coaching Form",
            "Approved LAC plan, FGD session/s or other collegial discussions",
            "Minutes of LAC/FGD session/s or other collegial discussions about enhancing teachers' learner-centered teaching philosophy through lesson planning",
            "Enhanced instructional material with annotations related to a learner-centered teaching philosophy crafted by the Proficient teachers, resulting from the coaching and mentoring, and/or minutes of LAC session/s",
          ],
          master_3_5: [
            "Demonstration teaching by the Distinguished Teacher",
            "Performance Coaching and Monitoring Form",
            "Approved LAC plan or other collegial discussions",
            "Feedback, reflections, reports, or narratives showing how the teacher's practices inspired peer learning resulted from LAC session/s (e.g., testimonies, self-reflection, peer feedback)",
            "Resource packages or instructional videos created by the Distinguished Teacher (used to model learner-centered approaches for other teachers)",
          ],
        },
        suggestedMovs:
          "Lesson Plan, Activity Sheet, Visual aids/Instructional materials, Assessment materials, or Others (specify) — with annotation describing the application of a personal philosophy of teaching that is learner-centered",
      },
      {
        strandCode: "7.5",
        type: "NCOI",
        movOptions: [
          "Certification from the ICT Coordinator / School Head / Focal Person in charge of e-SAT",
          "IPCRF-DP",
          "Mid-year Review Form (MRF)",
          "Updated IPCRF-DP from Phase II",
        ],
        stageMovOptions: {
          master_1_2: [
            "Certification from the ICT Coordinator / School Head / Focal Person in charge of e-SAT",
            "IPCRF-DP",
            "Performance Monitoring and Coaching Form (PMCF)",
            "Mid-year Review Form (MRF)",
            "Updated IPCRF-DP from Phase II",
          ],
          master_3_5: [
            "Certificate of participation from PPST-related professional development session/s",
            "Synthesized IPCRF-DP of Proficient teachers",
            "PPST-aligned session plans, slide decks, or learning guides developed and facilitated by the Distinguished Teacher",
            "Evidence of collaboration with school heads or LAC coordinators in evaluating program effectiveness",
            "Evidence of mentoring or training other teacher-leaders on PPST-based PD reforms",
            "Signed resolutions, memos, or policy documents showing PD integration into SIPs or school-wide policies with minutes of meetings showing the Distinguish Teacher's lead role in policy development or reform",
          ],
        },
        suggestedMovs:
          "Certification from ICT Coordinator / School Head / Focal Person in charge of e-SAT • IPCRF-DP • Mid-year Review Form (MRF) • Updated IPCRF-DP from Phase II",
      },
    ],
  },
  {
    yearNumber: 2,
    schoolYear: "SY 2026-2027",
    label: "Year 2 • SY 2026–2027 (Active SY)",
    policyBasis:
      "DM-OSEC-OUHRODI-2026-0003 (Table 1) & Official Annex C PMES Tools (SY 2026–2027)",
    cotPolicyNote:
      "12 active PPST indicators (7 COIs incl. context-specific 3.5 + 5 NCOIs). MOVs strictly match the official Annex C SY 2026–2027 PMES Tools per career stage.",
    suspendedNote:
      "DM 089 strands 1.4 (Literacy/Numeracy) and 1.5 (HOTS) are NOT rated in SY 2026–2027 per Item 14 of DM-OSEC-OUHRODI-2026-0003 (1.4 returns in SY 2027–2028).",
    indicators: [
      {
        strandCode: "1.1",
        type: "COI",
        isCoreRepeating: true,
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "1.6",
        type: "COI",
        dualFunctionBrackets: ["master_1_2", "master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "Performance Monitoring and Coaching Form (PMCF)",
            "LAC discussion records and outputs",
            "Lesson plans, instructional materials, or teaching resources shared or developed with colleagues",
            "Existing records or revised outputs demonstrating colleagues' application or refinement of language-use strategies",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "Performance Monitoring and Coaching Form (PMCF)",
            "LAC, mentoring, coaching, or other professional learning records and outputs demonstrating advocacy of effective language-use practices",
            "Lesson plans, instructional materials, or other outputs demonstrating colleagues' application or refinement of language-use practices",
            "Records or summaries of colleagues' language-use practices, including feedback and recommendations",
            "Documentation or accomplishment reports of activities or initiatives promoting effective language use in teaching and learning",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "2.1",
        type: "COI",
        dualFunctionBrackets: ["master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "Performance Monitoring and Coaching Form (PMCF)",
            "LAC, INSET, mentoring, or other professional development records and outputs demonstrating service as a resource person",
            "Records of technical assistance, policy clarification, or guidance provided to colleagues",
            "Existing feedback, monitoring records, or review outputs on colleagues' implementation of relevant policies and procedures",
            "Documentation of improvements in colleagues' implementation of policies and procedures for safe and secure learning environments",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "2.2",
        type: "COI",
        dualFunctionBrackets: ["master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "Performance Monitoring and Coaching Form (PMCF)",
            "LAC, mentoring, coaching, or other professional learning records and outputs",
            "Collaborative Workplace Application Plans (WAPs) or other instructional improvement plans and related implementation records",
            "Lesson plans, instructional materials, or other outputs demonstrating colleagues' application or refinement of effective practices",
            "Existing feedback, review records, or accomplishment reports documenting advocacy, facilitation, and improvements in colleagues' practices",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "3.2",
        type: "COI",
        isContextSpecific: true,
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "3.5",
        type: "COI",
        isContextSpecific: true,
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
          "Annotated lesson plan from any class period/sessions highlighting possible teaching strategies for learners from indigenous groups",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "Annotated lesson plan from any class period/sessions highlighting possible teaching strategies for learners from indigenous groups",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "Annotated lesson plan from any class period/sessions highlighting possible teaching strategies for learners from indigenous groups",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form OR Annotated lesson plan from any class period/sessions highlighting possible teaching strategies for learners from indigenous groups",
      },
      {
        strandCode: "4.2",
        type: "NCOI",
        movOptions: [
          "At least one (1) lesson plan used in actual instruction, in any format, showing learning outcomes aligned with the intended learning competencies",
        ],
        stageMovOptions: {
          master_1_2: [
            "Lesson plans, learning outcomes, or instructional materials used in modeling",
            "LAC discussion records and outputs",
            "PMCF",
            "Coaching records or professional discussion notes",
            "Revised learning outcomes or planning outputs developed through collaboration with colleagues",
          ],
          master_3_5: [
            "Performance Monitoring and Coaching Form (PMCF)",
            "LAC discussion records and outputs",
            "Lesson plans or learning outcomes developed or refined with colleagues",
            "Existing feedback, review records, or revised instructional planning outputs",
          ],
        },
        suggestedMovs:
          "At least one (1) lesson plan used in actual instruction, in any format, showing learning outcomes aligned with the intended learning competencies",
      },
      {
        strandCode: "5.3",
        type: "COI",
        dualFunctionBrackets: ["master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        stageMovOptions: {
          master_1_2: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
          ],
          master_3_5: [
            "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s",
            "Performance Monitoring and Coaching Form (PMCF)",
            "Minutes of discussions, LAC, mentoring, or coaching records and outputs concerning learner feedback strategies",
            "Lesson plans, assessment materials, learner feedback samples, or other outputs demonstrating colleagues' application or refinement of feedback strategies",
            "Records of collaborative review, modification, or improvement of feedback strategies",
            "Existing implementation, monitoring, or accomplishment records of initiatives supporting colleagues' feedback practices",
          ],
        },
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "5.5",
        type: "NCOI",
        movOptions: [
          "Assessment results and analysis",
          "Annotated or modified lesson plan",
          "Reflection notes on assessment-informed instructional modifications",
          "Learning intervention or program records showing the use of assessment data",
        ],
        stageMovOptions: {
          master_1_2: [
            "Assessment analysis records or collaborative planning outputs",
            "LAC discussion records",
            "PMCF",
            "Lesson plans, intervention plans, or instructional materials developed or modified collaboratively",
            "Learner progress records, subsequent assessment results, or existing reflection notes",
          ],
          master_3_5: [
            "Performance Monitoring and Coaching Form (PMCF)",
            "LAC, mentoring, or collaborative assessment analysis records and outputs",
            "Lesson plans, intervention plans, or other instructional outputs developed and implemented with colleagues",
            "Assessment results, learner progress records, and existing review or evaluation outputs",
          ],
        },
        suggestedMovs:
          "Assessment results and analysis • Annotated or modified lesson plan • Reflection notes on assessment-informed instructional modifications • Learning intervention or program records showing the use of assessment data",
      },
      {
        strandCode: "6.2",
        type: "NCOI",
        movOptions: [
          "Parent/guardian communication or conference records",
          "Home visitation records",
          "Stakeholder engagement or participation records",
          "Records of collaborative activities or follow-up actions",
        ],
        stageMovOptions: {
          master_1_2: [
            "LAC discussion records and outputs",
            "PMCF",
            "Stakeholder engagement plans, communication materials, or related outputs developed with colleagues",
            "Records of colleagues' stakeholder engagement activities or practices informed by the guidance",
            "Existing reflection notes, feedback, or revised engagement strategies",
          ],
          master_3_5: [
            "Stakeholder engagement, coordination, or partnership plans (e.g., IS Plan, LAC Plan, FGD Plan)",
            "Minutes of meetings, activity documentation, narrative reports, or accomplishment reports demonstrating stakeholder coordination and involvement",
            "Stakeholder directory, network map, MOA/MOU, or other existing partnership records",
            "Records or outputs of collaborative initiatives with parents/guardians and the wider school community",
            "Existing stakeholder feedback, monitoring and evaluation results, or documentation of improvements in stakeholder collaboration",
          ],
        },
        suggestedMovs:
          "Parent/guardian communication or conference records • Home visitation records • Stakeholder engagement or participation records • Records of collaborative activities or follow-up actions",
      },
      {
        strandCode: "7.3",
        type: "NCOI",
        movOptions: [
          "LAC or professional network records and outputs",
          "Meeting notes or collaborative learning outputs showing knowledge sharing or contributions",
          "Instructional resources or teaching practices shared with colleagues",
          "Existing lesson plans, instructional outputs, or reflection notes demonstrating application of learning from professional exchanges",
        ],
        stageMovOptions: {
          master_1_2: [
            "LAC discussion records and outputs",
            "PMCF",
            "Shared instructional resources, presentations, or professional discussion outputs",
            "Records of collaborative problem-solving or professional exchanges",
            "Lesson plans, instructional materials, reflection notes, or other existing outputs demonstrating application of learning from professional networks",
          ],
          master_3_5: [
            "Instructional Supervisory Plan (ISP) and related accomplishment or implementation records",
            "Performance Monitoring and Coaching Form (PMCF)",
            "Workplace Application Plan/Project (WAP) and related implementation or review outputs",
            "Research, innovation, or professional learning outputs developed or applied through professional networks",
            "Records of professional network engagement, collaborative activities, knowledge sharing, or application of learning",
          ],
        },
        suggestedMovs:
          "LAC or professional network records and outputs • Meeting notes or collaborative learning outputs • Instructional resources or teaching practices shared with colleagues • Existing lesson plans, instructional outputs, or reflection notes",
      },
      {
        strandCode: "7.4",
        type: "NCOI",
        movOptions: [
          "Updated Individual Development Plan (IDP)",
          "Existing reflection notes showing the basis for identified development needs",
          "Professional learning records",
          "Self-assessment results",
        ],
        stageMovOptions: {
          master_1_2: [
            "LAC discussion records and outputs",
            "PMCF",
            "Professional learning plans or activities informed by identified learning needs",
            "Existing reflection notes, professional discussion summaries, or feedback records",
            "Revised lesson plans, instructional materials, or other outputs demonstrating application of insights from professional reflection and learning",
          ],
          master_3_5: [
            "Plans and accomplishment reports of collaborative evaluation or professional development activities",
            "Summaries of evaluation findings, identified professional development needs, and recommendations",
            "Professional development plans, target-setting outputs, or related implementation records",
            "Performance Monitoring and Coaching Form (PMCF)",
            "LAC, mentoring, coaching, or other collaborative professional learning records and outputs",
          ],
        },
        suggestedMovs:
          "Updated Individual Development Plan (IDP), supported, as applicable, by existing reflection notes, professional learning records, self-assessment results, or other documents showing the basis for identified development needs",
      },
    ],
  },
  {
    yearNumber: 3,
    schoolYear: "SY 2027-2028",
    label: "Year 3 • SY 2027–2028",
    policyBasis: "DM No. 089, s. 2025 (Tables 3–5 & Table 11) • Pending SY 2027–2028 Online PMES Guidelines",
    cotPolicyNote:
      "14 PPST indicators (8 COIs + 6 NCOIs), completing the 3-year cycle coverage of all 37 PPST indicators (Note: DM-OSEC-OUHRODI-2026-0003 Item 23 states separate guidelines will cover transition to the online PMES system).",
    indicators: [
      {
        strandCode: "1.1",
        type: "COI",
        isCoreRepeating: true,
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        suggestedMovs: "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form",
      },
      {
        strandCode: "1.2",
        type: "NCOI",
        movOptions: [
          "Annotated Lesson Plan (DLL/DLP/WHLP/Lesson Exemplar) showing research-based pedagogy",
          "Annotated Activity Sheet showing research-based principles",
          "Annotated Assessment Materials showing research-based pedagogy",
          "Action Research / Research-Based Practice Reflection Brief",
        ],
        stageMovOptions: {
          master_1_2: [
            "Action research / collaborative research application report with colleagues",
            "LAC discussion minutes & outputs on research-based pedagogy",
            "Performance Monitoring and Coaching Form (PMCF)",
          ],
          master_3_5: [
            "School/Division-approved Research Paper or Innovation Output led with colleagues",
            "LAC / Research Colloquium facilitation records and attendance",
            "M&E Report on advancement of research-based teaching practices",
          ],
        },
        suggestedMovs:
          "Annotated Lesson Plan / Activity Sheet / Assessment Materials showing Research-Based Pedagogy • Action Research Brief",
      },
      {
        strandCode: "1.3",
        type: "COI",
        dualFunctionBrackets: ["master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form (Positive Use of ICT)",
      },
      {
        strandCode: "1.4",
        type: "COI",
        isCoreRepeating: true,
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form (Literacy & Numeracy Strategies)",
      },
      {
        strandCode: "1.7",
        type: "COI",
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form (Classroom Communication Strategies)",
      },
      {
        strandCode: "2.4",
        type: "COI",
        dualFunctionBrackets: ["master_1_2", "master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form (Support for Learner Participation)",
      },
      {
        strandCode: "2.5",
        type: "COI",
        dualFunctionBrackets: ["master_1_2", "master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form (Promotion of Purposive Learning)",
      },
      {
        strandCode: "3.3",
        type: "COI",
        dualFunctionBrackets: ["master_1_2", "master_3_5"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form (Learners with Disabilities, Giftedness & Talents)",
      },
      {
        strandCode: "3.4",
        type: "COI",
        dualFunctionBrackets: ["master_1_2"],
        movOptions: [
          "Classroom Observation Tool (COT) Rating Sheet",
          "Inter-Observer Agreement Form",
        ],
        suggestedMovs:
          "Classroom Observation Tool (COT) Rating Sheet or Inter-Observer Agreement Form (Learners in Difficult Circumstances)",
      },
      {
        strandCode: "4.3",
        type: "NCOI",
        movOptions: [
          "Proof of implementation of learning programs (progress / accomplishment report)",
          "Proof of contextualization, localization, and indigenization of learning programs",
          "Proof of adaptation of learning programs (progress / accomplishment report)",
          "Action plan / activity proposal / activity matrix for adapted learning programs",
        ],
        suggestedMovs:
          "Proof of Implementation / Contextualization / Adaptation of Learning Programs (Progress or Accomplishment Report) • Action Plan / Activity Matrix",
      },
      {
        strandCode: "6.1",
        type: "NCOI",
        movOptions: [
          "Communication letter on a program/project/activity responsive to community contexts",
          "Minutes of consultative / community stakeholders' meeting",
          "Program/project/activity plan responsive to community contexts",
          "Accomplishment report of community-responsive program/project/activity",
        ],
        suggestedMovs:
          "Communication Letter • Consultative/Stakeholders' Meeting Minutes • Program/Project Plan • Accomplishment Report on Community-Responsive Learning",
      },
      {
        strandCode: "6.3",
        type: "NCOI",
        movOptions: [
          "Annotated evidence of practice aligned with Code of Ethics & teaching laws/regulations",
          "LAC session minutes or certificate on Code of Ethics / professional laws",
          "Self-reflection notes / IDP entries grounded in professional ethics and laws",
        ],
        suggestedMovs:
          "Annotated Evidence Aligned with Code of Ethics • LAC Minutes / Ethics Training Record • Ethics Self-Reflection Notes",
      },
      {
        strandCode: "6.4",
        type: "NCOI",
        movOptions: [
          "Proof of participation in school-community partnership implementing school policy/procedure",
          "Minutes of parent-teacher conference / stakeholders' meeting on school policy with attendance",
          "Accomplishment report detailing implementation of school policies and procedures",
        ],
        suggestedMovs:
          "Proof of Participation in Policy Partnership • Stakeholder/PTC Meeting Minutes with Attendance • School Policy Implementation Accomplishment Report",
      },
      {
        strandCode: "7.2",
        type: "NCOI",
        movOptions: [
          "Reflection / journal entry highlighting practices upholding dignity of teaching",
          "Performance Monitoring and Coaching Form (PMCF) / Annotated evidence of practice",
          "Documented feedback, commendation, or testimonial from superiors, colleagues, learners, or parents",
        ],
        suggestedMovs:
          "Dignity of Teaching Reflection Journal • PMCF / Annotated Evidence • Documented Feedback / Commendations from Stakeholders",
      },
    ],
  },
];

const STRAND_BY_CODE = new Map<string, PPSTStrandSpec>(
  PPST_STRANDS.map((s) => [s.strandCode, s])
);

export function getStrandSpec(strandCode: string): PPSTStrandSpec | undefined {
  return STRAND_BY_CODE.get(strandCode);
}

const STRAND_TYPE_BY_CODE = new Map<string, PMESIndicatorType>();
for (const yr of PMES_YEAR_SCHEDULES) {
  for (const ind of yr.indicators) {
    if (!STRAND_TYPE_BY_CODE.has(ind.strandCode)) {
      STRAND_TYPE_BY_CODE.set(ind.strandCode, ind.type);
    }
  }
}

/**
 * Across all 37 PPST strands, 21 are Classroom Observable Indicators (COIs)
 * and 16 are Non-Classroom Observable Indicators (NCOIs).
 */
export function getPpstStrandType(strandCode: string): PMESIndicatorType {
  return STRAND_TYPE_BY_CODE.get(strandCode) || "NCOI";
}

/**
 * Resolves full PPST indicator code (e.g. "1.1.2" or "1.1.3") from a strand ("1.1") and suffix ("2" or "3").
 */
export function formatIndicatorCode(
  strandCode: string,
  suffix: "1" | "2" | "3" | "4"
): string {
  return `${strandCode}.${suffix}`;
}

/**
 * Resolves any stored COT indicator key (either modern "1.1.2" / "1.6.3" or legacy "1".."9")
 * into readable metadata for display in the COT Observation viewer.
 */
export function resolveCotIndicatorMeta(rawKey: string): {
  code: string;
  strandTitle: string;
  description: string;
} {
  const clean = rawKey.trim();
  const match = clean.match(/^(\d+\.\d+)\.(\d)$/);
  if (match && match[1] && match[2]) {
    const spec = STRAND_BY_CODE.get(match[1]);
    if (spec) {
      const stageMap: Record<string, keyof PPSTStrandSpec["stages"]> = {
        "1": "beginning",
        "2": "proficient",
        "3": "highly_proficient",
        "4": "distinguished",
      };
      const stageKey = stageMap[match[2]] || "proficient";
      return {
        code: clean,
        strandTitle: spec.strandTitle,
        description: spec.stages[stageKey],
      };
    }
  }

  // Legacy 1..9 indicator keys compatibility
  const legacyMap: Record<string, string> = {
    "1": "1.1",
    "2": "1.4",
    "3": "1.5",
    "4": "1.6",
    "5": "2.1",
    "6": "2.2",
    "7": "3.2",
    "8": "3.5",
    "9": "5.3",
  };
  const legacyStrand = legacyMap[clean];
  if (legacyStrand) {
    const spec = STRAND_BY_CODE.get(legacyStrand);
    if (spec) {
      return {
        code: `${legacyStrand}.2 (Legacy #${clean})`,
        strandTitle: spec.strandTitle,
        description: spec.stages.proficient,
      };
    }
  }

  return {
    code: `Indicator ${clean}`,
    strandTitle: "PPST Classroom Observable Indicator",
    description: "",
  };
}

/**
 * Infers the COT rubric scale range (min..max) from stored indicator ratings.
 */
export function inferCotScaleFromRatings(
  ratings: Record<string, number> | undefined | null
): { min: number; max: number; bracketLabel: string } {
  const vals = Object.values(ratings || {}).map(Number).filter(Number.isFinite);
  if (vals.length === 0) {
    return { min: 3, max: 7, bracketLabel: "Levels 3–7 (Proficient)" };
  }
  const maxVal = Math.max(...vals);
  const minVal = Math.min(...vals);
  const keys = Object.keys(ratings || {});
  const hasSuffix3 = keys.some((k) => k.endsWith(".3"));
  const hasSuffix4 = keys.some((k) => k.endsWith(".4"));

  if (maxVal >= 9 || (hasSuffix4 && maxVal >= 5)) {
    return { min: 5, max: 9, bracketLabel: "Levels 5–9 (Distinguished)" };
  }
  if (maxVal === 8 || (hasSuffix3 && maxVal >= 4)) {
    return { min: 4, max: 8, bracketLabel: "Levels 4–8 (Highly Proficient)" };
  }
  if (minVal <= 2 && maxVal <= 6) {
    return { min: 2, max: 6, bracketLabel: "Levels 2–6 (Teacher I–III)" };
  }
  return { min: 3, max: 7, bracketLabel: "Levels 3–7 (Teacher IV–VII)" };
}

/**
 * Maps a COT Mean Rating inside any 5-level bracket (2-6, 3-7, 4-8, or 5-9)
 * into DepEd's official 5-point PMES numerical & adjectival rating.
 */
export function convertCotMeanToPmesRating(
  meanRating: number,
  scaleMin: number,
  scaleMax: number
): { pmesScore: number; adjectival: string } {
  const span = Math.max(1, scaleMax - scaleMin);
  // Shift bracket so scaleMin -> 1 and scaleMax -> 5
  const shifted = Math.min(5, Math.max(1, 1 + ((meanRating - scaleMin) / span) * 4));
  const pmesScore = Number(shifted.toFixed(2));

  let adjectival = "Poor";
  if (pmesScore >= 4.5) adjectival = "Outstanding";
  else if (pmesScore >= 3.5) adjectival = "Very Satisfactory";
  else if (pmesScore >= 2.5) adjectival = "Satisfactory";
  else if (pmesScore >= 1.5) adjectival = "Unsatisfactory";

  return { pmesScore, adjectival };
}

export function getDefaultPmesSchoolYear(termSchoolYear?: string | null): PMESSchoolYear {
  const raw = (termSchoolYear || "").trim();
  if (raw.includes("2025")) return "SY 2025-2026";
  if (raw.includes("2027-2028") || raw.includes("2028")) return "SY 2027-2028";
  return "SY 2026-2027";
}

export interface ProfileCareerDetection {
  bracketId: PMESCotBracketId | null;
  isDetectedFromProfile: boolean;
  matchedPositionLabel: string | null;
  rawDesignation: string;
}

/**
 * Automatically determines the DepEd PMES Career Stage & COT level bracket from
 * a user's `profile.designation` (e.g. "Teacher I / ICT Coordinator",
 * "Special Science Teacher I / ...", "Teacher IV", "Master Teacher II").
 * Returns `bracketId: null` when position is unset or non-plantilla teacher
 * (e.g. School Head / Staff / un-tagged) so the UI prompts manual selection.
 */
export function inferPmesBracketFromDesignation(
  designation?: string | null,
  role?: string | null
): ProfileCareerDetection {
  const rawDesignation = (designation || "").trim();
  const normalized = `${rawDesignation} ${(role || "").trim()}`.replace(/\s+/g, " ");

  // 1. Master Teacher III–V (Distinguished, Levels 5–9)
  const mtHigh = normalized.match(/\bmaster\s+teacher\s*(v|iv|iii|5|4|3)\b/i);
  if (mtHigh) {
    return {
      bracketId: "master_3_5",
      isDetectedFromProfile: true,
      matchedPositionLabel: `Master Teacher ${(mtHigh[1] || "III").toUpperCase()}`,
      rawDesignation,
    };
  }

  // 2. Master Teacher I–II (Highly Proficient, Levels 4–8)
  const mtLow = normalized.match(/\bmaster\s+teacher(?:\s*(ii|i|2|1))?\b/i);
  if (mtLow) {
    return {
      bracketId: "master_1_2",
      isDetectedFromProfile: true,
      matchedPositionLabel: mtLow[1]
        ? `Master Teacher ${mtLow[1].toUpperCase()}`
        : "Master Teacher",
      rawDesignation,
    };
  }

  // 3. Teacher IV–VII (Proficient, Levels 3–7)
  const tHigh = normalized.match(
    /\b(?:special\s+science\s+)?teacher\s*(vii|vi|iv|v|7|6|5|4)\b/i
  );
  if (tHigh) {
    return {
      bracketId: "teacher_4_7",
      isDetectedFromProfile: true,
      matchedPositionLabel: `Teacher ${(tHigh[1] || "IV").toUpperCase()}`,
      rawDesignation,
    };
  }

  // 4. Special Science Teacher I–III or Teacher I–III (Beginning towards Proficient, Levels 2–6)
  const tSst = normalized.match(
    /\b(?:special\s+science\s+teacher|sst|teacher)\s*(iii|ii|i|3|2|1)\b/i
  );
  if (tSst) {
    const isSst = /\b(?:special\s+science\s+teacher|sst)\b/i.test(tSst[0]);
    const rank = (tSst[1] || "I").toUpperCase();
    return {
      bracketId: "teacher_1_3",
      isDetectedFromProfile: true,
      matchedPositionLabel: `${isSst ? "Special Science Teacher" : "Teacher"} ${rank}`,
      rawDesignation,
    };
  }

  // Shorthand T-I / T-II / T-III / T-IV..VII / MT-I..V
  const shortMt = normalized.match(/\bmt[-\s]*(v|iv|iii|ii|i|5|4|3|2|1)\b/i);
  if (shortMt?.[1]) {
    const r = shortMt[1].toUpperCase();
    const isDist = ["III", "IV", "V", "3", "4", "5"].includes(r);
    return {
      bracketId: isDist ? "master_3_5" : "master_1_2",
      isDetectedFromProfile: true,
      matchedPositionLabel: `Master Teacher ${r}`,
      rawDesignation,
    };
  }

  const shortT = normalized.match(/\bt[-\s]*(vii|vi|iv|v|iii|ii|i|7|6|5|4|3|2|1)\b/i);
  if (shortT?.[1]) {
    const r = shortT[1].toUpperCase();
    const isProf = ["IV", "V", "VI", "VII", "4", "5", "6", "7"].includes(r);
    return {
      bracketId: isProf ? "teacher_4_7" : "teacher_1_3",
      isDetectedFromProfile: true,
      matchedPositionLabel: `Teacher ${r}`,
      rawDesignation,
    };
  }

  return {
    bracketId: null,
    isDetectedFromProfile: false,
    matchedPositionLabel: null,
    rawDesignation,
  };
}

export interface ResolvedPMESIndicator {
  strandCode: string;
  orderIndex: number;
  fullCode: string;
  type: PMESIndicatorType;
  isCoreRepeating: boolean;
  isContextSpecific: boolean;
  isDualFunction: boolean;
  domainNumber: number;
  domainTitle: string;
  strandTitle: string;
  statement: string;
  suggestedMovs: string;
  movOptions: string[];
  cotLevelsLabel: string;
}

/**
 * Returns the exact PMES indicators, codes (.2/.3/.4), Career Stage statements,
 * Dual-Function Master Teacher flags, and tailored MOV guidance for any School Year + Career Stage.
 */
export function getPmesIndicatorsForBracket(
  schoolYear: PMESSchoolYear,
  bracketId: PMESCotBracketId
): ResolvedPMESIndicator[] {
  const schedule =
    PMES_YEAR_SCHEDULES.find((y) => y.schoolYear === schoolYear) ||
    PMES_YEAR_SCHEDULES[1]!;
  const bracket = COT_BRACKETS[bracketId];
  const isMasterTeacher = bracketId === "master_1_2" || bracketId === "master_3_5";

  return schedule.indicators.map((entry, idx) => {
    const spec = STRAND_BY_CODE.get(entry.strandCode);
    const fullCode = formatIndicatorCode(entry.strandCode, bracket.indicatorSuffix);
    const isDualFunction = Boolean(entry.dualFunctionBrackets?.includes(bracketId));

    const stageSpecificOpts = entry.stageMovOptions?.[bracketId];
    let baseOptions = stageSpecificOpts
      ? [...stageSpecificOpts]
      : entry.movOptions
        ? [...entry.movOptions]
        : [entry.stageMovOverrides?.[bracketId] || entry.suggestedMovs];

    let movText = entry.stageMovOverrides?.[bracketId] || entry.suggestedMovs;
    if (stageSpecificOpts && !entry.stageMovOverrides?.[bracketId]) {
      movText = stageSpecificOpts.join(" • ");
    } else if (
      entry.type === "COI" &&
      isMasterTeacher &&
      !entry.stageMovOverrides?.[bracketId] &&
      !stageSpecificOpts
    ) {
      baseOptions = baseOptions.map((opt) =>
        /^(Classroom Observation Tool \(COT\) Rating Sheet|Inter-Observer Agreement Form)$/i.test(
          opt.trim()
        )
          ? `${opt} and proof of attendance of colleague/s`
          : opt
      );
      if (!baseOptions.some((o) => o.toLowerCase().includes("colleague"))) {
        baseOptions.unshift(
          "Classroom Observation Tool (COT) Rating Sheet and proof of attendance of colleague/s"
        );
      }
      if (isDualFunction && !baseOptions.some((o) => o.toLowerCase().includes("pmcf"))) {
        baseOptions.push("Performance Monitoring and Coaching Form (PMCF) / LAC Mentoring Records");
      }
      movText = baseOptions.join(" • ");
    }

    return {
      strandCode: entry.strandCode,
      orderIndex: idx + 1,
      fullCode,
      type: entry.type,
      isCoreRepeating: Boolean(entry.isCoreRepeating),
      isContextSpecific: Boolean(entry.isContextSpecific),
      isDualFunction,
      domainNumber: spec?.domainNumber || Number(entry.strandCode.split(".")[0]) || 1,
      domainTitle: spec?.domainTitle || "",
      strandTitle: spec?.strandTitle || "",
      statement: spec ? spec.stages[bracket.careerStageKey] : "",
      suggestedMovs: movText,
      movOptions: baseOptions,
      cotLevelsLabel:
        entry.type === "COI"
          ? `COT Levels ${bracket.scaleMin}–${bracket.scaleMax}`
          : "Evidence-Based (5-pt PMES Scale)",
    };
  });
}

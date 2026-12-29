export type JudgementLevel = 'Beginner' | 'Intermediate' | 'Professional';

export type DurationOption = 1 | 3 | 5 | 10 | 15;

export type AppStage =
  | 'home'
  | 'setup'
  | 'countdown'
  | 'presenting'
  | 'analyzing'
  | 'report'
  | 'live-setup'
  | 'live-call'
  | 'live-analyzing'
  | 'live-report'
  | 'interview-setup'
  | 'interview-room'
  | 'interview-analyzing'
  | 'interview-report';

export type MistakeCategory = 'Grammar' | 'Vocabulary' | 'Fluency' | 'Pronunciation';

export type AudioTrackId =
  | 'feedback'
  | 'raw'
  | 'polished'
  | 'refined'
  | 'improved-call'
  | `chat:${string}`;

export interface SessionConfig {
  topic: string;
  durationMinutes: DurationOption;
  level: JudgementLevel;
}

export interface LiveCallConfig {
  topic: string;
  level: JudgementLevel;
}

export interface CallTurn {
  id: string;
  speaker: 'User' | 'IQRA';
  text: string;
  timestampSeconds: number;
}

export interface ImprovedCallTurn {
  speaker: 'User' | 'IQRA';
  originalText: string;
  improvedText: string;
  note?: string;
}

export interface VocabularySuggestion {
  wordOrPhrase: string;
  insteadOf: string;
  example: string;
  type: 'Vocabulary' | 'Expression' | 'Quote';
}

export interface LiveCallReport {
  id: string;
  createdAt: string;
  topic: string;
  level: JudgementLevel;
  durationSeconds: number;
  userTurnCount: number;
  userWordCount: number;
  scores: EvaluationScores;
  scoreRationales: ScoreRationales;
  overallSummary: string;
  strengths: string[];
  weaknesses: string[];
  mistakes: MistakeItem[];
  vocabularySuggestions: VocabularySuggestion[];
  suggestions: string[];
  rawConversation: CallTurn[];
  improvedConversation: ImprovedCallTurn[];
  spokenFeedbackScript: string;
}

export interface EvaluationScores {
  grammar: number;
  fluency: number;
  vocabulary: number;
  confidence: number;
  overall: number;
}

export interface ScoreRationales {
  grammar: string;
  fluency: string;
  vocabulary: string;
  confidence: string;
}

export interface MistakeItem {
  category: MistakeCategory;
  ruleTag: string;
  original: string;
  corrected: string;
  explanation: string;
}

export interface BetterExpression {
  original: string;
  improved: string;
  reason: string;
}

export interface EvaluationReport {
  id: string;
  createdAt: string;
  topic: string;
  level: JudgementLevel;
  targetDurationMinutes: number;
  actualDurationSeconds: number;
  overtimeSeconds: number;
  wordCount: number;
  wordsPerMinute: number | null;
  audioAnalyzed: boolean;
  scores: EvaluationScores;
  scoreRationales: ScoreRationales;
  overallSummary: string;
  pacingNote: string;
  strengths: string[];
  mistakes: MistakeItem[];
  betterExpressions: BetterExpression[];
  suggestions: string[];
  rawTranscript: string;
  polishedTranscript: string;
  refinedPresentation?: string;
  spokenFeedbackScript: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'mentor';
  text: string;
  createdAt: string;
}

export const DURATION_OPTIONS: DurationOption[] = [1, 3, 5, 10, 15];

export const LEVEL_META: Record<
  JudgementLevel,
  { label: string; shortLabel: string; summary: string; focus: string }
> = {
  Beginner: {
    label: 'Beginner',
    shortLabel: 'Beginner',
    summary: 'Warm, encouraging feedback centered on core clarity, basic tenses, and speaking confidence.',
    focus: 'Prioritizes understandable ideas, foundational grammar habits, and reducing hesitation without harsh critique.',
  },
  Intermediate: {
    label: 'Intermediate',
    shortLabel: 'Intermediate',
    summary: 'Balanced IELTS-style assessment of fluency, sentence variety, word choice, and vocal poise.',
    focus: 'Targets smooth transitions, accurate tense control, natural idioms, and removing repetitive fillers.',
  },
  Professional: {
    label: 'Professional (Pro)',
    shortLabel: 'Pro',
    summary: 'Executive-grade evaluation of precision, rhetorical nuance, pacing authority, and polish.',
    focus: 'Applies rigorous standards for persuasive structure, elevated vocabulary, subtle grammar, and presence.',
  },
};

export type AvatarVariant = 'home' | 'presentation' | 'call' | 'interview';

export const AVATAR_MEDIA = {
  video: '/assets/sunomitra_host_hd.mp4?v=3',
  gif: '/assets/sunomitra_host_hd.gif?v=3',
  poster: '/assets/sunomitra_host_poster.jpg?v=3',
} as const;

export const AVATAR_MEDIA_BY_VARIANT: Record<
  AvatarVariant,
  { video: string; gif: string; poster: string; alt: string }
> = {
  home: {
    ...AVATAR_MEDIA,
    alt: 'IQRA, animated AI English mentor',
  },
  presentation: {
    video: '/assets/iqra_presentation_hd.mp4?v=1',
    gif: '/assets/iqra_presentation_hd.gif?v=1',
    poster: '/assets/iqra_presentation_poster.jpg?v=1',
    alt: 'IQRA, AI presentation mentor',
  },
  call: {
    video: '/assets/iqra_call_hd.mp4?v=1',
    gif: '/assets/iqra_call_hd.gif?v=1',
    poster: '/assets/iqra_call_poster.jpg?v=1',
    alt: 'IQRA, AI live call mentor',
  },
  interview: {
    video: '',
    gif: '/assets/aistudio/CLIP_3_SunoMitra_Office_Avatar_Animation_088bb03f.gif',
    poster: '/assets/aistudio/CLIP_3_SunoMitra_Office_Avatar_Animation_088bb03f.gif',
    alt: 'IQRA, professional AI interviewer at her office desk',
  },
};

export const AVATAR_URL = AVATAR_MEDIA.poster;

// ---------- Feature 3: AI Interview Room ----------

export const INTERVIEW_ROLES = [
  'Software Developer',
  'Business Analyst',
  'Marketing Executive',
  'Sales Executive',
  'Human Resources',
  'Finance',
  'Customer Support',
  'Data Analyst',
  'Management Trainee',
  'Other',
] as const;

export type InterviewRoleOption = (typeof INTERVIEW_ROLES)[number];

export const EXPERIENCE_LEVELS = [
  'Fresher',
  '1–2 Years',
  '3–5 Years',
  '5+ Years',
] as const;

export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

export const INTERVIEW_TYPES = [
  'HR Interview',
  'Technical Interview',
  'Behavioural Interview',
  'Mixed Interview',
] as const;

export type InterviewType = (typeof INTERVIEW_TYPES)[number];

export const INTERVIEW_LANGUAGES = [
  'English',
  'English with Hindi clarification support',
] as const;

export type InterviewLanguage = (typeof INTERVIEW_LANGUAGES)[number];

export interface ResumeSummary {
  fileName: string;
  candidateName?: string;
  headline?: string;
  education: string[];
  skills: string[];
  projects: string[];
  experience: string[];
  achievements: string[];
  keyHighlights: string;
}

export interface InterviewConfig {
  role: InterviewRoleOption;
  customRole: string;
  experienceLevel: ExperienceLevel;
  interviewType: InterviewType;
  difficulty: JudgementLevel;
  language: InterviewLanguage;
  resumeSummary: ResumeSummary | null;
}

export interface InterviewTurn {
  id: string;
  speaker: 'Candidate' | 'IQRA';
  text: string;
  timestampSeconds: number;
}

export interface InterviewScores {
  englishGrammar: number;
  fluency: number;
  vocabulary: number;
  confidence: number;
  answerQuality: number;
  jobRoleKnowledge: number;
  logicalThinking: number;
  communicationSkills: number;
  problemSolving: number;
  professionalism: number;
  overall: number;
}

export interface InterviewScoreRationales {
  englishGrammar: string;
  fluency: string;
  vocabulary: string;
  confidence: string;
  answerQuality: string;
  jobRoleKnowledge: string;
  logicalThinking: string;
  communicationSkills: string;
  problemSolving: string;
  professionalism: string;
}

export interface InterviewQuestionFeedback {
  questionNumber: number;
  question: string;
  originalAnswer: string;
  score: number;
  whatWasGood: string;
  whatWasMissing: string;
  howToImprove: string;
  improvedAnswer: string;
}

export interface InterviewReport {
  id: string;
  createdAt: string;
  candidateName: string;
  jobRole: string;
  experienceLevel: ExperienceLevel;
  interviewType: InterviewType;
  difficulty: JudgementLevel;
  language: InterviewLanguage;
  durationSeconds: number;
  usedResume: boolean;
  resumeFileName?: string;
  questionCount: number;
  candidateWordCount: number;
  readinessStatus: 'Interview Ready' | 'Nearly Ready' | 'Needs More Practice';
  readinessRationale: string;
  scores: InterviewScores;
  scoreRationales: InterviewScoreRationales;
  overallSummary: string;
  strongestResponse: {
    question: string;
    reason: string;
  };
  weakestResponse: {
    question: string;
    reason: string;
  };
  questionFeedback: InterviewQuestionFeedback[];
  mistakes: MistakeItem[];
  recommendations: string[];
  transcript: InterviewTurn[];
  spokenFeedbackScript: string;
}

export const INTERVIEW_SCORE_META: Array<{
  key: keyof Omit<InterviewScores, 'overall'>;
  label: string;
  shortLabel: string;
}> = [
  { key: 'englishGrammar', label: 'English Grammar', shortLabel: 'Grammar' },
  { key: 'fluency', label: 'Fluency', shortLabel: 'Fluency' },
  { key: 'vocabulary', label: 'Vocabulary', shortLabel: 'Vocabulary' },
  { key: 'confidence', label: 'Confidence', shortLabel: 'Confidence' },
  { key: 'answerQuality', label: 'Answer Quality', shortLabel: 'Answer Quality' },
  { key: 'jobRoleKnowledge', label: 'Job-Role Knowledge', shortLabel: 'Role Knowledge' },
  { key: 'logicalThinking', label: 'Logical Thinking', shortLabel: 'Logical Thinking' },
  { key: 'communicationSkills', label: 'Communication Skills', shortLabel: 'Communication' },
  { key: 'problemSolving', label: 'Problem-Solving Ability', shortLabel: 'Problem-Solving' },
  { key: 'professionalism', label: 'Professionalism', shortLabel: 'Professionalism' },
];

export function getEffectiveJobRole(config: Pick<InterviewConfig, 'role' | 'customRole'>): string {
  if (config.role === 'Other') {
    const trimmed = config.customRole.trim();
    return trimmed || 'General Corporate Role';
  }
  return config.role;
}

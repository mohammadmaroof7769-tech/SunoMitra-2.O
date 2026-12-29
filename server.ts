import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { GoogleGenAI, Modality } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Read GEMINI_API_KEY dynamically so runtime secret updates are immediately picked up.
let cachedKey = '';
let cachedAi: GoogleGenAI | null = null;
let cachedAudioAi: GoogleGenAI | null = null;
let cachedLiveAi: GoogleGenAI | null = null;

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim() ?? '';
  return key;
}

function getGeminiClients(): { ai: GoogleGenAI; audioAi: GoogleGenAI; liveAi: GoogleGenAI } {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  if (apiKey !== cachedKey || !cachedAi || !cachedAudioAi || !cachedLiveAi) {
    cachedKey = apiKey;
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
    // Audio transcription and TTS models require v1beta.
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
    // Live API sessions require v1beta.
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return { ai: cachedAi, audioAi: cachedAudioAi, liveAi: cachedLiveAi };
}

const ALLOWED_DURATIONS = new Set([1, 3, 5, 10, 15]);
const ALLOWED_LEVELS = new Set(['Beginner', 'Intermediate', 'Professional']);
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/flac',
  'audio/aac',
  'audio/m4a',
  'audio/x-m4a',
  'audio/3gpp',
]);

function normalizeMimeType(raw: unknown): string {
  if (typeof raw !== 'string') return 'audio/webm';
  const base = raw.split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/mp3') return 'audio/mpeg';
  return base || 'audio/webm';
}

function getErrorStatus(err: unknown): number {
  if (err && typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    if (typeof rec.status === 'number' && rec.status >= 400 && rec.status < 600) {
      return rec.status;
    }
    if (typeof rec.statusCode === 'number' && rec.statusCode >= 400 && rec.statusCode < 600) {
      return rec.statusCode;
    }
  }
  return 500;
}

function getFriendlyApiError(err: unknown): { status: number; message: string; code: string } {
  const status = getErrorStatus(err);
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const upper = rawMessage.toUpperCase();

  if (
    status === 403 ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID')
  ) {
    return {
      status: 401,
      code: 'API_KEY_ERROR',
      message: 'The Gemini API key appears invalid or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (status === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA')) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      message:
        'The Gemini API rate limit or quota was reached. Please wait a moment and try again, or check your key in Settings > Secrets.',
    };
  }
  if (status === 404 || upper.includes('NOT_FOUND')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'The requested Gemini voice or evaluation model is temporarily unavailable. Please try again shortly.',
    };
  }
  if (status === 400 || upper.includes('INVALID_ARGUMENT')) {
    return {
      status: 400,
      code: 'INVALID_REQUEST',
      message: 'The audio or request format could not be processed. Please try recording again.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 502,
    code: 'UPSTREAM_ERROR',
    message: 'SunoMitra encountered a temporary issue connecting to Gemini. Please try again.',
  };
}

function isDailyQuotaError(err: unknown): boolean {
  const parts: string[] = [];
  if (err instanceof Error) parts.push(err.message);
  if (err && typeof err === 'object') {
    const rec = err as { body?: unknown; cause?: unknown };
    if (typeof rec.body === 'string') parts.push(rec.body);
    if (rec.cause instanceof Error) parts.push(rec.cause.message);
    if (rec.cause && typeof rec.cause === 'object' && typeof (rec.cause as { body?: unknown }).body === 'string') {
      parts.push((rec.cause as { body: string }).body);
    }
  }
  const combined = parts.join(' ').toLowerCase();
  return (
    combined.includes('requests per day') ||
    combined.includes('per day on free tier') ||
    combined.includes('perday') ||
    /retry in \d+h/i.test(combined)
  );
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (isDailyQuotaError(err)) {
        throw err;
      }
      const status = getErrorStatus(err);
      const retryable = status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
      if (!retryable || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastErr;
}

function clampScore(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(Math.max(0, Math.min(10, num)) * 10) / 10;
}

function countWords(text: string): number {
  const tokens = text
    .replace(/\[[^\]]*\]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => /[a-zA-Z0-9\u0900-\u097F]/.test(token));
  return tokens.length;
}

function sanitizeTranscript(text: string): string {
  return text
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const candidates = [trimmed];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced && fenced[1]) candidates.push(fenced[1].trim());
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next candidate.
    }
  }
  throw new Error('Model returned malformed JSON evaluation output.');
}

function formatSecondsReadable(totalSeconds: number): string {
  const secs = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins} min ${rem} sec`;
}

function formatClockServer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const EVALUATION_SCHEMA = {
  type: 'object',
  properties: {
    scores: {
      type: 'object',
      properties: {
        grammar: { type: 'number', description: 'Score from 0 to 10 (up to 1 decimal).' },
        fluency: { type: 'number', description: 'Score from 0 to 10 (up to 1 decimal).' },
        vocabulary: { type: 'number', description: 'Score from 0 to 10 (up to 1 decimal).' },
        confidence: { type: 'number', description: 'Score from 0 to 10 (up to 1 decimal).' },
      },
      required: ['grammar', 'fluency', 'vocabulary', 'confidence'],
    },
    scoreRationales: {
      type: 'object',
      properties: {
        grammar: { type: 'string' },
        fluency: { type: 'string' },
        vocabulary: { type: 'string' },
        confidence: { type: 'string' },
      },
      required: ['grammar', 'fluency', 'vocabulary', 'confidence'],
    },
    overallSummary: { type: 'string' },
    pacingNote: { type: 'string' },
    strengths: {
      type: 'array',
      items: { type: 'string' },
    },
    mistakes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: ['Grammar', 'Vocabulary', 'Fluency', 'Pronunciation'] },
          ruleTag: { type: 'string', description: 'Short plain label like Subject-verb agreement, Past tense, Article usage, Word choice, Filler words, or Pronunciation.' },
          original: { type: 'string', description: 'Exact phrase or sentence quoted from what the user actually said.' },
          corrected: { type: 'string', description: 'Natural, grammatically correct version.' },
          explanation: { type: 'string', description: 'Brief, clear mentor explanation of why.' },
        },
        required: ['category', 'ruleTag', 'original', 'corrected', 'explanation'],
      },
    },
    betterExpressions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          original: { type: 'string', description: 'Exact phrase from the user speech.' },
          improved: { type: 'string', description: 'More natural, articulate phrasing keeping the same idea.' },
          reason: { type: 'string', description: 'Why this phrasing sounds stronger for a presentation.' },
        },
        required: ['original', 'improved', 'reason'],
      },
    },
    suggestions: {
      type: 'array',
      items: { type: 'string' },
    },
    polishedTranscript: {
      type: 'string',
      description: 'Complete rewrite of the user presentation in correct, natural, fluent English preserving all original ideas and adding zero new facts.',
    },
    spokenFeedbackScript: {
      type: 'string',
      description: 'Warm, natural, human spoken mentor review (90 to 140 words) written strictly for speech synthesis in IQRA Indian female English professor voice. No bullet symbols, no markdown, no asterisks.',
    },
  },
  required: [
    'scores',
    'scoreRationales',
    'overallSummary',
    'pacingNote',
    'strengths',
    'mistakes',
    'betterExpressions',
    'suggestions',
    'polishedTranscript',
    'spokenFeedbackScript',
  ],
};

const CALL_EVALUATION_SCHEMA = {
  type: 'object',
  properties: {
    scores: {
      type: 'object',
      properties: {
        grammar: { type: 'number', description: 'Score from 0 to 10 (up to 1 decimal).' },
        fluency: { type: 'number', description: 'Score from 0 to 10 (up to 1 decimal).' },
        vocabulary: { type: 'number', description: 'Score from 0 to 10 (up to 1 decimal).' },
        confidence: { type: 'number', description: 'Score from 0 to 10 (up to 1 decimal).' },
      },
      required: ['grammar', 'fluency', 'vocabulary', 'confidence'],
    },
    scoreRationales: {
      type: 'object',
      properties: {
        grammar: { type: 'string' },
        fluency: { type: 'string' },
        vocabulary: { type: 'string' },
        confidence: { type: 'string' },
      },
      required: ['grammar', 'fluency', 'vocabulary', 'confidence'],
    },
    overallSummary: { type: 'string' },
    strengths: {
      type: 'array',
      items: { type: 'string' },
    },
    weaknesses: {
      type: 'array',
      items: { type: 'string' },
    },
    mistakes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: ['Grammar', 'Vocabulary', 'Fluency', 'Pronunciation'] },
          ruleTag: { type: 'string' },
          original: { type: 'string', description: 'Exact phrase quoted from a User turn.' },
          corrected: { type: 'string', description: 'Corrected natural English sentence.' },
          explanation: { type: 'string' },
        },
        required: ['category', 'ruleTag', 'original', 'corrected', 'explanation'],
      },
    },
    vocabularySuggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          wordOrPhrase: { type: 'string' },
          insteadOf: { type: 'string' },
          example: { type: 'string' },
          type: { type: 'string', enum: ['Vocabulary', 'Expression', 'Quote'] },
        },
        required: ['wordOrPhrase', 'insteadOf', 'example', 'type'],
      },
    },
    suggestions: {
      type: 'array',
      items: { type: 'string' },
    },
    improvedConversation: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          speaker: { type: 'string', enum: ['User', 'IQRA'] },
          originalText: { type: 'string' },
          improvedText: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['speaker', 'originalText', 'improvedText'],
      },
    },
    spokenFeedbackScript: {
      type: 'string',
      description: 'Warm, encouraging spoken review (90 to 140 words) in IQRA Indian female English mentor voice. No markdown or bullet symbols.',
    },
  },
  required: [
    'scores',
    'scoreRationales',
    'overallSummary',
    'strengths',
    'weaknesses',
    'mistakes',
    'vocabularySuggestions',
    'suggestions',
    'improvedConversation',
    'spokenFeedbackScript',
  ],
};

const RESUME_SCHEMA = {
  type: 'object',
  properties: {
    candidateName: { type: 'string', description: 'Exact candidate full name if printed on the resume, otherwise empty string.' },
    headline: { type: 'string', description: 'Brief 4-10 word role/education summary strictly from the resume.' },
    education: { type: 'array', items: { type: 'string' }, description: 'Degrees, institutions, graduation years strictly present.' },
    skills: { type: 'array', items: { type: 'string' }, description: 'Technical or domain skills explicitly listed.' },
    projects: { type: 'array', items: { type: 'string' }, description: 'Project names and brief factual scope strictly present.' },
    experience: { type: 'array', items: { type: 'string' }, description: 'Jobs, internships, or leadership roles strictly present.' },
    achievements: { type: 'array', items: { type: 'string' }, description: 'Awards, certifications, or notable outcomes strictly present.' },
    keyHighlights: { type: 'string', description: 'Concise factual 2-3 sentence summary strictly from the resume text.' },
  },
  required: ['education', 'skills', 'projects', 'experience', 'achievements', 'keyHighlights'],
};

const INTERVIEW_EVALUATION_SCHEMA = {
  type: 'object',
  properties: {
    scores: {
      type: 'object',
      properties: {
        englishGrammar: { type: 'number' },
        fluency: { type: 'number' },
        vocabulary: { type: 'number' },
        confidence: { type: 'number' },
        answerQuality: { type: 'number' },
        jobRoleKnowledge: { type: 'number' },
        logicalThinking: { type: 'number' },
        communicationSkills: { type: 'number' },
        problemSolving: { type: 'number' },
        professionalism: { type: 'number' },
      },
      required: [
        'englishGrammar',
        'fluency',
        'vocabulary',
        'confidence',
        'answerQuality',
        'jobRoleKnowledge',
        'logicalThinking',
        'communicationSkills',
        'problemSolving',
        'professionalism',
      ],
    },
    scoreRationales: {
      type: 'object',
      properties: {
        englishGrammar: { type: 'string' },
        fluency: { type: 'string' },
        vocabulary: { type: 'string' },
        confidence: { type: 'string' },
        answerQuality: { type: 'string' },
        jobRoleKnowledge: { type: 'string' },
        logicalThinking: { type: 'string' },
        communicationSkills: { type: 'string' },
        problemSolving: { type: 'string' },
        professionalism: { type: 'string' },
      },
      required: [
        'englishGrammar',
        'fluency',
        'vocabulary',
        'confidence',
        'answerQuality',
        'jobRoleKnowledge',
        'logicalThinking',
        'communicationSkills',
        'problemSolving',
        'professionalism',
      ],
    },
    readinessStatus: {
      type: 'string',
      enum: ['Interview Ready', 'Nearly Ready', 'Needs More Practice'],
    },
    readinessRationale: { type: 'string' },
    overallSummary: { type: 'string' },
    strongestResponse: {
      type: 'object',
      properties: {
        question: { type: 'string' },
        reason: { type: 'string' },
      },
      required: ['question', 'reason'],
    },
    weakestResponse: {
      type: 'object',
      properties: {
        question: { type: 'string' },
        reason: { type: 'string' },
      },
      required: ['question', 'reason'],
    },
    questionFeedback: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          questionNumber: { type: 'number' },
          question: { type: 'string' },
          originalAnswer: { type: 'string' },
          score: { type: 'number' },
          whatWasGood: { type: 'string' },
          whatWasMissing: { type: 'string' },
          howToImprove: { type: 'string' },
          improvedAnswer: {
            type: 'string',
            description: 'Professionally improved sample answer preserving ONLY the candidate original ideas with zero fabricated achievements.',
          },
        },
        required: [
          'questionNumber',
          'question',
          'originalAnswer',
          'score',
          'whatWasGood',
          'whatWasMissing',
          'howToImprove',
          'improvedAnswer',
        ],
      },
    },
    mistakes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: ['Grammar', 'Vocabulary', 'Fluency', 'Pronunciation'] },
          ruleTag: { type: 'string' },
          original: { type: 'string', description: 'Exact phrase quoted from a Candidate turn.' },
          corrected: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['category', 'ruleTag', 'original', 'corrected', 'explanation'],
      },
    },
    recommendations: {
      type: 'array',
      items: { type: 'string' },
    },
    spokenFeedbackScript: {
      type: 'string',
      description: 'Natural spoken closing review (120 to 170 words) in IQRA professional Indian female corporate interviewer voice summarizing overall performance, strongest/weakest answer, key communication mistakes, practical recommendations, and readiness. Plain spoken prose only, no markdown, no bullets, no asterisks.',
    },
  },
  required: [
    'scores',
    'scoreRationales',
    'readinessStatus',
    'readinessRationale',
    'overallSummary',
    'strongestResponse',
    'weakestResponse',
    'questionFeedback',
    'mistakes',
    'recommendations',
    'spokenFeedbackScript',
  ],
};

function getLevelRubricGuidance(level: string): string {
  if (level === 'Beginner') {
    return [
      'LEVEL: Beginner.',
      'Be warm, encouraging, patient, and constructive — never harsh or discouraging.',
      'Score fairly for a beginner: reward clear effort, intelligible ideas, and basic sentence completion.',
      'Focus mistakes on the most impactful foundational issues (basic tenses, subject-verb agreement, articles, missing verbs, unclear words) rather than overwhelming them with minor stylistic nitpicks.',
    ].join(' ');
  }
  if (level === 'Professional') {
    return [
      'LEVEL: Professional (Pro).',
      'Apply executive and keynote speaking standards — rigorous, candid, yet respectful and poised like a senior professor and communication coach.',
      'Penalize subtle grammar slips, imprecise vocabulary, weak transitions, repetitive fillers, monotone/rushed delivery, and disorganized structure.',
      'Push for crisp phrasing, authority, strategic pausing, and persuasive clarity.',
    ].join(' ');
  }
  return [
    'LEVEL: Intermediate.',
    'Apply balanced IELTS speaking coach standards — supportive yet specific and honest.',
    'Evaluate tense consistency, prepositions, sentence linking, vocabulary range, fluency across pauses, and steady vocal confidence.',
  ].join(' ');
}

function normalizeAudioBase64(data: string): string {
  const commaIdx = data.indexOf(',');
  return commaIdx !== -1 ? data.slice(commaIdx + 1).trim() : data.trim();
}

async function transcribeVerbatim(audioAi: GoogleGenAI, audioBase64: string, mimeType: string): Promise<string> {
  const interaction = await withRetry(() =>
    audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: [
            'Transcribe this spoken presentation strictly verbatim.',
            'Write the exact words the speaker said, preserving every grammatical mistake, wrong tense, missing article, incorrect word, repeated word, hesitation, and filler word (such as "um", "uh", "like", "you know", "actually").',
            'If the speaker uses brief Hindi or Hinglish words, transcribe them accurately in simple Roman script as spoken.',
            'Do NOT fix grammar, do NOT rephrase, do NOT polish, and do NOT invent any words not actually spoken.',
            'Do NOT add speaker labels, timestamps, or commentary.',
            'If the audio contains only silence, breathing, clicks, or background noise with no intelligible speech, output exactly: [NO_SPEECH_DETECTED]',
          ].join(' '),
        },
      ],
      store: false,
    }),
  );

  return sanitizeTranscript(interaction.output_text ?? '');
}

async function generateSpeechWav(
  audioAi: GoogleGenAI,
  text: string,
  mode: string,
): Promise<{ data: string; mimeType: string }> {
  const styles: Record<string, string> = {
    feedback:
      'Top-class, articulate, educated Indian female English professor and mentor with a natural, authentic Indian English accent. Warm, generous, curious, and realistic — reassuring on progress, yet crisp, direct, and firm whenever calling out repeated mistakes. Natural human pauses, never robotic.',
    polished:
      'Poised, commanding, fluent Indian female speaker delivering top-class English with a crisp, authentic educated Indian English accent, effortless cadence, crystal-clear diction, and confident authority.',
    refined:
      'Inspiring, top-class Indian female keynote speaker and English professor delivering a model presentation aloud with a natural educated Indian English accent, expressive rhythmic pauses, sharp emphasis, and effortless poise.',
    raw:
      'Calm, clear Indian female narrator reading a learner transcript aloud faithfully as written, with an authentic natural Indian English accent and steady pace.',
    chat:
      'Approachable, curious, generous, and realistic Indian female English mentor with a crisp educated Indian English accent. Student-friendly when explaining, yet politely firm and direct whenever correcting repeated mistakes. Pronounce brief Hindi or Hinglish phrases authentically.',
    interview:
      'Poised, experienced Indian female corporate HR manager and senior interviewer with a natural, crisp educated Indian English accent. Professional, warm yet serious, analytical, constructive, and motivating — clear human pauses, never robotic.',
  };
  const pronunciationNote =
    ' IMPORTANT PRONUNCIATION RULE: Pronounce the name "Eekra" / "IQRA" as the Urdu word इक़रा (اقرأ) — "EEK-raa" with a clean "ee" vowel sound, never "Eye-krah" or "Eikra".';
  const style = (styles[mode] ?? styles.feedback) + pronunciationNote;
  const spokenText = text.replace(/\bIQRA\b/gi, 'Eekra');

  const callTts = async (language: string, voice: string) =>
    withRetry(() =>
      audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: spokenText,
            annotations: [
              {
                type: 'speech_metadata',
                style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language,
              voice,
            },
          ],
        },
        store: false,
      }),
    );

  let interaction;
  try {
    interaction = await callTts('en-IN', 'en-in-advisor-6');
  } catch (err) {
    const status = getErrorStatus(err);
    if (status === 400) {
      try {
        interaction = await callTts('en-IN', 'Kore');
      } catch {
        interaction = await callTts('en-US', 'Kore');
      }
    } else {
      throw err;
    }
  }

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('TTS returned no audio data.');
  }
  return {
    data: audio.data,
    mimeType: audio.mime_type || 'audio/wav',
  };
}

function getString(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val.trim() : fallback;
}

function getStringArray(val: unknown, max = 10): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .slice(0, max);
}

const VALID_CATEGORIES = new Set(['Grammar', 'Vocabulary', 'Fluency', 'Pronunciation']);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '32mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: getApiKey().length > 0,
    });
  });

  app.post('/api/evaluate', async (req, res) => {
    if (!getApiKey()) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          'Gemini API key is not configured for this link. Please verify GEMINI_API_KEY in Settings > Secrets, then refresh or republish if you are viewing a shared link.',
      });
      return;
    }

    const { ai, audioAi } = getGeminiClients();

    const body = req.body ?? {};
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const targetDurationMinutes = Number(body.targetDurationMinutes);
    const actualDurationSeconds = Math.max(1, Math.min(7200, Math.round(Number(body.actualDurationSeconds) || 0)));
    const level = typeof body.level === 'string' ? body.level.trim() : '';
    const rawBase64Input = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
    const mimeType = normalizeMimeType(body.mimeType);

    if (!topic || topic.length > 240) {
      res.status(400).json({ code: 'INVALID_TOPIC', error: 'Please provide a presentation topic (1 to 240 characters).' });
      return;
    }
    if (!ALLOWED_DURATIONS.has(targetDurationMinutes)) {
      res.status(400).json({ code: 'INVALID_DURATION', error: 'Please select a valid presentation duration.' });
      return;
    }
    if (!ALLOWED_LEVELS.has(level)) {
      res.status(400).json({ code: 'INVALID_LEVEL', error: 'Please select Beginner, Intermediate, or Professional.' });
      return;
    }
    if (!rawBase64Input) {
      res.status(400).json({ code: 'MISSING_AUDIO', error: 'No recorded audio was received. Please record your presentation and try again.' });
      return;
    }
    if (!ALLOWED_AUDIO_MIMES.has(mimeType)) {
      res.status(400).json({ code: 'UNSUPPORTED_AUDIO', error: `Unsupported audio format (${mimeType}).` });
      return;
    }

    const audioBase64 = normalizeAudioBase64(rawBase64Input);
    const approxBytes = Math.floor((audioBase64.length * 3) / 4);
    if (approxBytes < 400) {
      res.status(422).json({
        code: 'NO_SPEECH',
        error: 'The recording was too short to contain speech. Please speak clearly and try again.',
      });
      return;
    }
    if (approxBytes > 24 * 1024 * 1024) {
      res.status(413).json({
        code: 'AUDIO_TOO_LARGE',
        error: 'The audio recording exceeds the 24 MB upload limit. Please try a shorter presentation.',
      });
      return;
    }

    try {
      const rawTranscript = await transcribeVerbatim(audioAi, audioBase64, mimeType);
      const upperTranscript = rawTranscript.toUpperCase();
      const wordCount = countWords(rawTranscript);

      if (!rawTranscript || upperTranscript.includes('NO_SPEECH_DETECTED') || wordCount < 3) {
        res.status(422).json({
          code: 'NO_SPEECH',
          error:
            'No clear speech was detected in your recording. Please check that your microphone is unmuted, speak clearly, and try presenting again.',
        });
        return;
      }

      const targetSeconds = targetDurationMinutes * 60;
      const overtimeSeconds = Math.max(0, actualDurationSeconds - targetSeconds);
      const wordsPerMinute = actualDurationSeconds >= 4 ? Math.round((wordCount / actualDurationSeconds) * 60) : null;

      const systemInstruction = [
        'You are IQRA, a top-class Indian female English professor and public-speaking mentor on SunoMitra. You speak with an authentic educated Indian English accent. You are curious, generous, realistic, and student-friendly — encouraging effort sincerely while staying honest and firmly calling out repetitive mistakes so the student actually breaks bad habits.',
        'You just listened attentively to a student deliver a spoken presentation without interrupting.',
        'STRICT GROUNDING RULES:',
        '1. Evaluate ONLY what the speaker actually said in the verbatim transcript. NEVER invent, assume, or fabricate mistakes, quotes, facts, or achievements.',
        '2. Every "original" quote in mistakes (top 6 most useful max) and betterExpressions (top 4 max) MUST appear verbatim in the raw transcript provided.',
        '3. Keep scoreRationales to 1 short crisp sentence each, strengths to 2-3 bullets, suggestions to 2-3 concise practical tips.',
        '4. In "polishedTranscript", rewrite the presentation into correct, natural, fluent English preserving ALL of the speaker original ideas without adding new facts.',
        '5. If the speaker said a very short presentation (e.g., 10-40 words), score honestly and evaluate only what was actually spoken.',
        '6. Assess fluency and confidence strictly from phrasing, fillers, structure, and timing — do not invent pronunciation errors.',
        '7. Write "spokenFeedbackScript" in warm, natural Indian English prose (90 to 140 words) speaking directly to the user: overall impression, top strength, key grammar fixes, and 1-2 practical tips. Plain spoken sentences only — NO markdown, NO bullets, NO asterisks, NO emojis, NO score slashes (write "7 out of 10").',
        '8. ' + getLevelRubricGuidance(level),
      ].join('\n');

      const evaluationPrompt = [
        `Presentation Topic: "${topic}"`,
        `Selected Level of Judgement: ${level}`,
        `Target Duration: ${targetDurationMinutes} minute(s) (${targetSeconds} seconds)`,
        `Actual Duration Spoken: ${formatSecondsReadable(actualDurationSeconds)} (${actualDurationSeconds} seconds)`,
        overtimeSeconds > 0
          ? `Overtime: ${formatSecondsReadable(overtimeSeconds)} beyond target duration`
          : `Finished ${formatSecondsReadable(Math.max(0, targetSeconds - actualDurationSeconds))} before target duration`,
        `Exact Word Count: ${wordCount} words`,
        wordsPerMinute !== null ? `Measured Speaking Pace: ~${wordsPerMinute} words per minute` : 'Measured Speaking Pace: recording too brief for reliable WPM',
        '',
        'VERBATIM RAW TRANSCRIPT (exact words spoken):',
        '"""',
        rawTranscript,
        '"""',
        '',
        'Return the concise JSON evaluation strictly following the schema.',
      ].join('\n');

      const audioAnalyzed = false;
      const evalInteraction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          system_instruction: systemInstruction,
          input: evaluationPrompt,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: EVALUATION_SCHEMA,
          },
          store: false,
        }),
      );

      const parsed = extractJsonObject(evalInteraction.output_text ?? '');
      const rawScores = (parsed.scores && typeof parsed.scores === 'object' ? parsed.scores : {}) as Record<string, unknown>;
      const grammar = clampScore(rawScores.grammar);
      const fluency = clampScore(rawScores.fluency);
      const vocabulary = clampScore(rawScores.vocabulary);
      const confidence = clampScore(rawScores.confidence);
      const overall = Math.round(((grammar + fluency + vocabulary + confidence) / 4) * 10) / 10;

      const rawRationales = (
        parsed.scoreRationales && typeof parsed.scoreRationales === 'object' ? parsed.scoreRationales : {}
      ) as Record<string, unknown>;

      const mistakes = Array.isArray(parsed.mistakes)
        ? parsed.mistakes
            .map((item) => {
              if (!item || typeof item !== 'object') return null;
              const rec = item as Record<string, unknown>;
              const cat = getString(rec.category, 'Grammar');
              const original = getString(rec.original);
              const corrected = getString(rec.corrected);
              const explanation = getString(rec.explanation);
              if (!original || !corrected) return null;
              return {
                category: VALID_CATEGORIES.has(cat) ? cat : 'Grammar',
                ruleTag: getString(rec.ruleTag, cat),
                original,
                corrected,
                explanation: explanation || 'This phrasing sounds clearer and more accurate in standard English.',
              };
            })
            .filter(Boolean)
            .slice(0, 20)
        : [];

      const betterExpressions = Array.isArray(parsed.betterExpressions)
        ? parsed.betterExpressions
            .map((item) => {
              if (!item || typeof item !== 'object') return null;
              const rec = item as Record<string, unknown>;
              const original = getString(rec.original);
              const improved = getString(rec.improved);
              const reason = getString(rec.reason);
              if (!original || !improved) return null;
              return {
                original,
                improved,
                reason: reason || 'Conveys your idea with greater clarity and polish.',
              };
            })
            .filter(Boolean)
            .slice(0, 12)
        : [];

      const polishedTranscript = getString(parsed.polishedTranscript) || rawTranscript;
      const overallSummary =
        getString(parsed.overallSummary) ||
        'Thank you for delivering your presentation. Review the detailed notes below to sharpen your next practice run.';
      const spokenFeedbackScript = getString(parsed.spokenFeedbackScript) || overallSummary;

      res.json({
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        topic,
        level,
        targetDurationMinutes,
        actualDurationSeconds,
        overtimeSeconds,
        wordCount,
        wordsPerMinute,
        audioAnalyzed,
        scores: { grammar, fluency, vocabulary, confidence, overall },
        scoreRationales: {
          grammar: getString(rawRationales.grammar, 'Evaluated based on sentence structure and tense control in your speech.'),
          fluency: getString(rawRationales.fluency, 'Evaluated based on pacing, flow, and phrasing smoothness.'),
          vocabulary: getString(rawRationales.vocabulary, 'Evaluated based on word choice, precision, and relevance to the topic.'),
          confidence: getString(rawRationales.confidence, 'Evaluated based on poise, clarity, and delivery steadiness.'),
        },
        overallSummary,
        pacingNote:
          getString(parsed.pacingNote) ||
          `You spoke ${wordCount} words in ${formatSecondsReadable(actualDurationSeconds)}${
            wordsPerMinute ? ` (around ${wordsPerMinute} words per minute)` : ''
          }.`,
        strengths: getStringArray(parsed.strengths, 4),
        mistakes: mistakes.slice(0, 8),
        betterExpressions: betterExpressions.slice(0, 6),
        suggestions: getStringArray(parsed.suggestions, 4),
        rawTranscript,
        polishedTranscript,
        spokenFeedbackScript: spokenFeedbackScript.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim(),
      });
    } catch (err) {
      console.error('[/api/evaluate] Error:', err);
      const friendly = getFriendlyApiError(err);
      res.status(friendly.status).json({ code: friendly.code, error: friendly.message });
    }
  });

  app.post('/api/transcribe-question', async (req, res) => {
    if (!getApiKey()) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          'Gemini API key is not configured for this link. Please verify GEMINI_API_KEY in Settings > Secrets, then refresh or republish if you are viewing a shared link.',
      });
      return;
    }

    const { audioAi } = getGeminiClients();

    const body = req.body ?? {};
    const rawBase64Input = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
    const mimeType = normalizeMimeType(body.mimeType);

    if (!rawBase64Input) {
      res.status(400).json({ error: 'No audio recording was provided.' });
      return;
    }
    const audioBase64 = normalizeAudioBase64(rawBase64Input);
    const approxBytes = Math.floor((audioBase64.length * 3) / 4);
    if (approxBytes < 300) {
      res.status(422).json({ code: 'NO_SPEECH', error: 'No speech detected. Hold or speak clearly and try again.' });
      return;
    }
    if (approxBytes > 8 * 1024 * 1024) {
      res.status(413).json({ error: 'Question clip is too long. Please keep questions under 2 minutes.' });
      return;
    }

    try {
      const text = await transcribeVerbatim(audioAi, audioBase64, mimeType);
      if (!text || text.toUpperCase().includes('NO_SPEECH_DETECTED')) {
        res.status(422).json({ code: 'NO_SPEECH', error: 'I could not hear a question clearly. Please try speaking again.' });
        return;
      }
      res.json({ text });
    } catch (err) {
      console.error('[/api/transcribe-question] Error:', err);
      const friendly = getFriendlyApiError(err);
      res.status(friendly.status).json({ code: friendly.code, error: friendly.message });
    }
  });

  app.post('/api/tts', async (req, res) => {
    if (!getApiKey()) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          'Gemini API key is not configured for this link. Please verify GEMINI_API_KEY in Settings > Secrets, then refresh or republish if you are viewing a shared link.',
      });
      return;
    }

    const { audioAi } = getGeminiClients();

    const body = req.body ?? {};
    const text = typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
    const mode = typeof body.mode === 'string' ? body.mode.trim() : 'feedback';

    if (!text) {
      res.status(400).json({ error: 'Text is required for voice playback.' });
      return;
    }
    if (text.length > 2200) {
      res.status(400).json({ error: 'Text chunk is too long. Please keep each playback segment under 2200 characters.' });
      return;
    }

    try {
      const audio = await generateSpeechWav(audioAi, text, mode);
      res.json({
        audioBase64: audio.data,
        mimeType: audio.mimeType,
      });
    } catch (err) {
      console.error('[/api/tts] Error:', err);
      const friendly = getFriendlyApiError(err);
      res.status(friendly.status).json({ code: friendly.code, error: friendly.message });
    }
  });

  app.post('/api/refined-presentation', async (req, res) => {
    if (!getApiKey()) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          'Gemini API key is not configured for this link. Please verify GEMINI_API_KEY in Settings > Secrets, then refresh or republish if you are viewing a shared link.',
      });
      return;
    }

    const { ai } = getGeminiClients();
    const body = req.body ?? {};
    const topic = getString(body.topic);
    const level = getString(body.level, 'Intermediate');
    const rawTranscript = getString(body.rawTranscript).slice(0, 8000);
    const polishedTranscript = getString(body.polishedTranscript).slice(0, 8000);
    const targetDurationMinutes = Number(body.targetDurationMinutes) || 1;

    if (!topic || (!rawTranscript && !polishedTranscript)) {
      res.status(400).json({ error: 'Topic and presentation transcript are required.' });
      return;
    }

    const systemInstruction = [
      'You are IQRA, a poised Indian female English professor and public-speaking mentor on SunoMitra.',
      'Write a revised, polished, stage-ready model presentation based directly on the user topic, evaluation level, and the ideas they spoke.',
      'Include an engaging opening greeting/hook, smooth well-connected body paragraphs expanding clearly on their own points, and a memorable closing line.',
      'Stay faithful to the speaker topic and viewpoint — do NOT fabricate statistics, dates, or fake studies.',
      `Calibrate wording and sentence sophistication for the ${level} level. Target roughly ${targetDurationMinutes <= 1 ? '110 to 180' : '180 to 320'} words.`,
      'Output ONLY the spoken presentation paragraphs in plain text — NO title, NO headings, NO markdown asterisks, NO bullet symbols.',
    ].join('\n');

    try {
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          system_instruction: systemInstruction,
          input: [
            `Presentation Topic: "${topic}"`,
            `Level: ${level}`,
            `Speaker's Ideas (Raw Transcript): """${rawTranscript || polishedTranscript}"""`,
            polishedTranscript ? `Corrected Reference: """${polishedTranscript}"""` : '',
            '',
            'Now deliver the refined presentation script.',
          ]
            .filter(Boolean)
            .join('\n'),
          store: false,
        }),
      );

      const refinedPresentation = getString(interaction.output_text)
        .replace(/[*_`#]/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      if (!refinedPresentation) {
        res.status(502).json({ error: 'Could not generate the refined presentation right now. Please try again.' });
        return;
      }

      res.json({ refinedPresentation });
    } catch (err) {
      console.error('[/api/refined-presentation] Error:', err);
      const friendly = getFriendlyApiError(err);
      res.status(friendly.status).json({ code: friendly.code, error: friendly.message });
    }
  });

  app.post('/api/mentor-chat', async (req, res) => {
    if (!getApiKey()) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          'Gemini API key is not configured for this link. Please verify GEMINI_API_KEY in Settings > Secrets, then refresh or republish if you are viewing a shared link.',
      });
      return;
    }

    const { ai } = getGeminiClients();

    const body = req.body ?? {};
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    const reportContext = body.reportContext && typeof body.reportContext === 'object' ? body.reportContext : {};
    const history = Array.isArray(body.history) ? body.history.slice(-12) : [];

    if (!question || question.length > 1000) {
      res.status(400).json({ error: 'Please enter a question (up to 1000 characters).' });
      return;
    }

    const topic = getString(reportContext.topic, 'Untitled presentation');
    const level = getString(reportContext.level, 'Intermediate');
    const rawTranscript = getString(reportContext.rawTranscript).slice(0, 8000);
    const polishedTranscript = getString(reportContext.polishedTranscript).slice(0, 8000);
    const scoresText = reportContext.scores ? JSON.stringify(reportContext.scores) : '{}';
    const mistakesText = Array.isArray(reportContext.mistakes)
      ? JSON.stringify(reportContext.mistakes.slice(0, 12))
      : '[]';

    const systemInstruction = [
      'You are IQRA, a top-class Indian female English mentor on SunoMitra. You are curious, generous, realistic, and student-friendly — and whenever the student keeps repeating the same mistake, speak firmly and strictly like a caring professor demanding precision.',
      'Answer the student follow-up question clearly, concisely (3 to 6 natural spoken sentences unless they explicitly ask for a longer rewrite), and directly grounded in their actual presentation below.',
      'LANGUAGE RULE: English is always your primary language. If the student seems confused or explicitly asks in Hindi or Hinglish, include a brief, clear, friendly explanation in Hinglish (easy Roman script unless they wrote in Devanagari) and gently guide them back to English with the English example.',
      'TONE: Match their selected level (' + level + '). Never invent mistakes or facts that were not in their presentation.',
      'FORMATTING: Write clean plain prose without markdown asterisks, hashes, or code blocks so it reads cleanly and sounds natural when spoken aloud.',
      '',
      `Topic: "${topic}"`,
      `Level: ${level}`,
      `Scores: ${scoresText}`,
      `Raw Transcript: """${rawTranscript}"""`,
      `Polished Transcript: """${polishedTranscript}"""`,
      `Identified Mistakes: ${mistakesText}`,
    ].join('\n');

    const transcriptLines: string[] = [];
    for (const msg of history) {
      if (!msg || typeof msg !== 'object') continue;
      const rec = msg as Record<string, unknown>;
      const role = rec.role === 'mentor' ? 'IQRA' : 'Student';
      const txt = getString(rec.text).slice(0, 1200);
      if (txt) transcriptLines.push(`${role}: ${txt}`);
    }
    transcriptLines.push(`Student: ${question}`);
    transcriptLines.push('IQRA:');

    try {
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: transcriptLines.join('\n\n'),
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
        }),
      );

      const reply = getString(interaction.output_text)
        .replace(/^(?:IQRA|SunoMitra):\s*/i, '')
        .replace(/[*_`#]/g, '')
        .trim();

      if (!reply) {
        res.status(502).json({ error: 'IQRA could not generate a reply right now. Please try again.' });
        return;
      }

      res.json({ reply });
    } catch (err) {
      console.error('[/api/mentor-chat] Error:', err);
      const friendly = getFriendlyApiError(err);
      res.status(friendly.status).json({ code: friendly.code, error: friendly.message });
    }
  });

  app.post('/api/evaluate-call', async (req, res) => {
    if (!getApiKey()) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          'Gemini API key is not configured for this link. Please verify GEMINI_API_KEY in Settings > Secrets, then refresh or republish if you are viewing a shared link.',
      });
      return;
    }

    const { ai } = getGeminiClients();
    const body = req.body ?? {};
    const topic = getString(body.topic).slice(0, 240);
    const levelRaw = getString(body.level, 'Intermediate');
    const level = ALLOWED_LEVELS.has(levelRaw) ? levelRaw : 'Intermediate';
    const durationSeconds = Math.max(1, Math.min(7200, Math.round(Number(body.durationSeconds) || 0)));
    const rawList: unknown[] = Array.isArray(body.conversation) ? body.conversation : [];

    type ParsedTurn = { id: string; speaker: 'User' | 'IQRA'; text: string; timestampSeconds: number };
    const rawConversation: ParsedTurn[] = rawList
      .map((item: unknown, idx: number): ParsedTurn | null => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as Record<string, unknown>;
        const speaker = rec.speaker === 'IQRA' ? 'IQRA' : 'User';
        const text = getString(rec.text).slice(0, 3000);
        if (!text) return null;
        const timestampSeconds = Math.max(0, Math.round(Number(rec.timestampSeconds) || idx * 5));
        return {
          id: getString(rec.id, `t-${idx + 1}`),
          speaker: speaker as 'User' | 'IQRA',
          text,
          timestampSeconds,
        };
      })
      .filter((t): t is ParsedTurn => t !== null)
      .slice(0, 200);

    const userTurns = rawConversation.filter((t: ParsedTurn) => t.speaker === 'User');
    const userWordCount = userTurns.reduce((sum: number, t: ParsedTurn) => sum + countWords(t.text), 0);

    if (!topic) {
      res.status(400).json({ error: 'Conversation topic is required.' });
      return;
    }
    if (userTurns.length === 0 || userWordCount < 2) {
      res.status(422).json({
        code: 'NO_USER_SPEECH',
        error:
          'IQRA did not hear enough spoken English from you in this call to evaluate. Please speak during the call before clicking End Call.',
      });
      return;
    }

    const formattedTranscript = rawConversation
      .map((t, i) => `[${i + 1}] ${t.speaker}: ${t.text}`)
      .join('\n');

    const systemInstruction = [
      'You are IQRA, a top-class Indian female English mentor and communication professor on SunoMitra. You are curious, generous, realistic, and student-friendly — honest about weaknesses and politely strict whenever you spot repetitive grammar, tense, or phrasing mistakes.',
      'You just finished a live one-to-one voice conversation with a student.',
      'Evaluate the entire conversation strictly in English based ONLY on what the User actually said.',
      'STRICT GROUNDING RULES:',
      '1. NEVER invent, fabricate, or hallucinate user sentences, mistakes, or dialogue turns.',
      '2. Every "original" quote in "mistakes" MUST come verbatim from a User turn in the transcript.',
      '3. In "improvedConversation", walk through the actual conversation turns in order. Keep IQRA turns faithful and brief. Rewrite each User turn into natural, grammatically correct, fluent English while keeping their exact original meaning — include a brief friendly "note" when you fix a meaningful mistake.',
      '4. In "vocabularySuggestions", include 3 to 4 practical upgrades tailored to this call (stronger vocabulary, natural expressions, and 1 memorable relevant quote).',
      '5. Keep "scoreRationales" to 1 short sentence each, "strengths" to 2-3 bullets, "weaknesses" to 2-3 bullets, "suggestions" to 2-3 concise tips, and "mistakes" to the top 6 real mistakes max.',
      '6. Write "spokenFeedbackScript" (90 to 140 words) in warm, natural Indian English prose as IQRA speaking straight to the student after the call. Plain spoken prose only: NO markdown, NO asterisks, NO bullets, NO score slashes (write "7 out of 10").',
      '7. ' + getLevelRubricGuidance(level),
    ].join('\n');

    const prompt = [
      `Call Topic: "${topic}"`,
      `Evaluation Level: ${level}`,
      `Call Duration: ${formatSecondsReadable(durationSeconds)}`,
      `User Turns: ${userTurns.length}`,
      `User Word Count: ${userWordCount} words`,
      '',
      'RAW CONVERSATION TRANSCRIPT:',
      '"""',
      formattedTranscript,
      '"""',
      '',
      'Return the concise JSON evaluation strictly following the schema.',
    ].join('\n');

    try {
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          system_instruction: systemInstruction,
          input: prompt,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: CALL_EVALUATION_SCHEMA,
          },
          store: false,
        }),
      );

      const parsed = extractJsonObject(interaction.output_text ?? '');
      const rawScores = (parsed.scores && typeof parsed.scores === 'object' ? parsed.scores : {}) as Record<string, unknown>;
      const grammar = clampScore(rawScores.grammar);
      const fluency = clampScore(rawScores.fluency);
      const vocabulary = clampScore(rawScores.vocabulary);
      const confidence = clampScore(rawScores.confidence);
      const overall = Math.round(((grammar + fluency + vocabulary + confidence) / 4) * 10) / 10;

      const rawRationales = (
        parsed.scoreRationales && typeof parsed.scoreRationales === 'object' ? parsed.scoreRationales : {}
      ) as Record<string, unknown>;

      const mistakes = Array.isArray(parsed.mistakes)
        ? parsed.mistakes
            .map((item) => {
              if (!item || typeof item !== 'object') return null;
              const rec = item as Record<string, unknown>;
              const cat = getString(rec.category, 'Grammar');
              const original = getString(rec.original);
              const corrected = getString(rec.corrected);
              if (!original || !corrected) return null;
              return {
                category: VALID_CATEGORIES.has(cat) ? cat : 'Grammar',
                ruleTag: getString(rec.ruleTag, cat),
                original,
                corrected,
                explanation: getString(rec.explanation, 'Clearer and more natural in standard English.'),
              };
            })
            .filter(Boolean)
            .slice(0, 20)
        : [];

      const VALID_VOCAB_TYPES = new Set(['Vocabulary', 'Expression', 'Quote']);
      const vocabularySuggestions = Array.isArray(parsed.vocabularySuggestions)
        ? parsed.vocabularySuggestions
            .map((item) => {
              if (!item || typeof item !== 'object') return null;
              const rec = item as Record<string, unknown>;
              const wordOrPhrase = getString(rec.wordOrPhrase);
              const insteadOf = getString(rec.insteadOf);
              const example = getString(rec.example);
              const rawType = getString(rec.type, 'Vocabulary');
              if (!wordOrPhrase) return null;
              return {
                wordOrPhrase,
                insteadOf: insteadOf || 'common phrasing',
                example: example || '',
                type: VALID_VOCAB_TYPES.has(rawType) ? rawType : 'Vocabulary',
              };
            })
            .filter(Boolean)
            .slice(0, 10)
        : [];

      const improvedConversation =
        Array.isArray(parsed.improvedConversation) && parsed.improvedConversation.length > 0
          ? parsed.improvedConversation
              .map((item) => {
                if (!item || typeof item !== 'object') return null;
                const rec = item as Record<string, unknown>;
                const speaker = rec.speaker === 'IQRA' ? 'IQRA' : 'User';
                const originalText = getString(rec.originalText);
                const improvedText = getString(rec.improvedText) || originalText;
                const note = getString(rec.note);
                if (!originalText && !improvedText) return null;
                return {
                  speaker: speaker as 'User' | 'IQRA',
                  originalText: originalText || improvedText,
                  improvedText,
                  note: note || undefined,
                };
              })
              .filter(Boolean)
          : rawConversation.map((t) => ({
              speaker: t.speaker,
              originalText: t.text,
              improvedText: t.text,
            }));

      const overallSummary =
        getString(parsed.overallSummary) ||
        'Thank you for having a thoughtful conversation with IQRA. Review your feedback and corrected dialogue below.';
      const spokenFeedbackScript = getString(parsed.spokenFeedbackScript) || overallSummary;

      res.json({
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        topic,
        level,
        durationSeconds,
        userTurnCount: userTurns.length,
        userWordCount,
        scores: { grammar, fluency, vocabulary, confidence, overall },
        scoreRationales: {
          grammar: getString(rawRationales.grammar, 'Evaluated based on grammar and tense control during the call.'),
          fluency: getString(rawRationales.fluency, 'Evaluated based on conversational flow and response naturalness.'),
          vocabulary: getString(rawRationales.vocabulary, 'Evaluated based on word variety, precision, and idiomatic usage.'),
          confidence: getString(rawRationales.confidence, 'Evaluated based on willingness to express ideas clearly and keep talking.'),
        },
        overallSummary,
        strengths: getStringArray(parsed.strengths, 6),
        weaknesses: getStringArray(parsed.weaknesses, 6),
        mistakes,
        vocabularySuggestions,
        suggestions: getStringArray(parsed.suggestions, 8),
        rawConversation,
        improvedConversation,
        spokenFeedbackScript: spokenFeedbackScript.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim(),
      });
    } catch (err) {
      console.error('[/api/evaluate-call] Error:', err);
      const friendly = getFriendlyApiError(err);
      res.status(friendly.status).json({ code: friendly.code, error: friendly.message });
    }
  });

  // ---------- Feature 3: AI Interview Room APIs ----------
  const ALLOWED_EXPERIENCE = new Set(['Fresher', '1–2 Years', '3–5 Years', '5+ Years']);
  const ALLOWED_INTERVIEW_TYPES = new Set([
    'HR Interview',
    'Technical Interview',
    'Behavioural Interview',
    'Mixed Interview',
  ]);
  const ALLOWED_INTERVIEW_LANGUAGES = new Set([
    'English',
    'English with Hindi clarification support',
  ]);

  const sanitizeResumeSummary = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return null;
    const rec = raw as Record<string, unknown>;
    const summary = {
      fileName: getString(rec.fileName, 'resume.pdf').replace(/[^\w.\- ()]/g, '').slice(0, 100),
      candidateName: getString(rec.candidateName).slice(0, 100),
      headline: getString(rec.headline).slice(0, 200),
      education: getStringArray(rec.education, 8).map((s) => s.slice(0, 240)),
      skills: getStringArray(rec.skills, 20).map((s) => s.slice(0, 80)),
      projects: getStringArray(rec.projects, 8).map((s) => s.slice(0, 260)),
      experience: getStringArray(rec.experience, 8).map((s) => s.slice(0, 280)),
      achievements: getStringArray(rec.achievements, 8).map((s) => s.slice(0, 240)),
      keyHighlights: getString(rec.keyHighlights).slice(0, 900),
    };
    const hasContent =
      summary.education.length > 0 ||
      summary.skills.length > 0 ||
      summary.projects.length > 0 ||
      summary.experience.length > 0 ||
      summary.achievements.length > 0 ||
      summary.keyHighlights.length > 0;
    return hasContent ? summary : null;
  };

  app.post('/api/interview/analyze-resume', async (req, res) => {
    if (!getApiKey()) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error: 'Gemini API key is not configured. Please verify GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const fileName = getString(body.fileName, 'resume.pdf').replace(/[^\w.\- ()]/g, '').slice(0, 100) || 'resume.pdf';
    const rawPdf = typeof body.pdfBase64 === 'string' ? body.pdfBase64 : '';
    const mimeType = getString(body.mimeType).toLowerCase();

    if (!rawPdf) {
      res.status(400).json({ error: 'Please select a PDF resume file to upload.' });
      return;
    }
    if (mimeType && mimeType !== 'application/pdf') {
      res.status(400).json({ error: 'Only PDF resume files are supported.' });
      return;
    }

    const cleanBase64 = normalizeAudioBase64(rawPdf);
    const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
    if (approxBytes < 100) {
      res.status(400).json({ error: 'The uploaded PDF file appears to be empty.' });
      return;
    }
    if (approxBytes > 8 * 1024 * 1024) {
      res.status(413).json({ error: 'Resume PDF must be 8 MB or smaller.' });
      return;
    }

    // Validate actual PDF magic bytes (%PDF-)
    const headerAscii = Buffer.from(cleanBase64.slice(0, 16), 'base64').toString('ascii');
    if (!headerAscii.startsWith('%PDF-')) {
      res.status(400).json({ error: 'The uploaded file is not a valid PDF document.' });
      return;
    }

    const { ai } = getGeminiClients();
    try {
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: [
            'You are a precise corporate HR resume parser.',
            'Extract ONLY factual information explicitly written in the uploaded PDF resume.',
            'NEVER invent, infer, embellish, or fabricate qualifications, degrees, companies, dates, skills, metrics, projects, or achievements that are not literally present in the document.',
            'If a section is absent in the PDF, return an empty array (or empty string for candidateName/headline).',
          ].join('\n'),
          input: [
            {
              type: 'document',
              mime_type: 'application/pdf',
              data: cleanBase64,
            },
            {
              type: 'text',
              text: 'Extract the factual education, skills, projects, work experience/internships, achievements, candidate name (if present), headline, and a concise 2-3 sentence keyHighlights summary strictly from this resume.',
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: RESUME_SCHEMA,
          },
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
        }),
      );

      const parsed = extractJsonObject(interaction.output_text ?? '');
      const resumeSummary = sanitizeResumeSummary({
        fileName,
        candidateName: parsed.candidateName,
        headline: parsed.headline,
        education: parsed.education,
        skills: parsed.skills,
        projects: parsed.projects,
        experience: parsed.experience,
        achievements: parsed.achievements,
        keyHighlights: parsed.keyHighlights,
      });

      if (!resumeSummary) {
        res.status(422).json({
          error: 'Could not extract readable text from this PDF. Please upload a text-based PDF resume or continue without a resume.',
        });
        return;
      }

      res.json({ resumeSummary });
    } catch (err) {
      console.error('[/api/interview/analyze-resume] Error:', err);
      const friendly = getFriendlyApiError(err);
      res.status(friendly.status).json({ code: friendly.code, error: friendly.message });
    }
  });

  app.post('/api/interview/evaluate', async (req, res) => {
    if (!getApiKey()) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error: 'Gemini API key is not configured. Please verify GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const jobRole = getString(body.jobRole, 'General Corporate Role').slice(0, 140);
    const experienceLevel = ALLOWED_EXPERIENCE.has(getString(body.experienceLevel))
      ? getString(body.experienceLevel)
      : 'Fresher';
    const interviewType = ALLOWED_INTERVIEW_TYPES.has(getString(body.interviewType))
      ? getString(body.interviewType)
      : 'Mixed Interview';
    const difficulty = ALLOWED_LEVELS.has(getString(body.difficulty))
      ? getString(body.difficulty)
      : 'Intermediate';
    const language = ALLOWED_INTERVIEW_LANGUAGES.has(getString(body.language))
      ? getString(body.language)
      : 'English';
    const durationSeconds = Math.max(1, Math.min(7200, Math.round(Number(body.durationSeconds) || 0)));
    const resumeSummary = sanitizeResumeSummary(body.resumeSummary);

    type ParsedInterviewTurn = { id: string; speaker: 'Candidate' | 'IQRA'; text: string; timestampSeconds: number };
    const rawTurns: unknown[] = Array.isArray(body.transcript) ? body.transcript : [];
    const transcript: ParsedInterviewTurn[] = rawTurns
      .map((item: unknown, idx: number): ParsedInterviewTurn | null => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as Record<string, unknown>;
        const speaker = rec.speaker === 'IQRA' ? 'IQRA' : 'Candidate';
        const text = getString(rec.text).slice(0, 4000);
        if (!text) return null;
        return {
          id: getString(rec.id, `it-${idx + 1}`).slice(0, 64),
          speaker,
          text,
          timestampSeconds: Math.max(0, Math.round(Number(rec.timestampSeconds) || idx * 10)),
        };
      })
      .filter((t): t is ParsedInterviewTurn => t !== null)
      .slice(0, 220);

    const candidateTurns = transcript.filter((t) => t.speaker === 'Candidate');
    const candidateWordCount = candidateTurns.reduce((sum, t) => sum + countWords(t.text), 0);

    if (candidateTurns.length === 0 || candidateWordCount < 3) {
      res.status(422).json({
        code: 'NO_CANDIDATE_SPEECH',
        error: 'Not enough spoken responses were captured to evaluate your interview. Please answer at least one question before ending.',
      });
      return;
    }

    const formattedTranscript = transcript
      .map((t, i) => `[${i + 1}] (${formatClockServer(t.timestampSeconds)}) ${t.speaker}: ${t.text}`)
      .join('\n');

    const resumeContextBlock = resumeSummary
      ? [
          'UPLOADED RESUME FACTS (do NOT invent anything beyond these facts):',
          resumeSummary.candidateName ? `- Candidate Name: ${resumeSummary.candidateName}` : '',
          resumeSummary.education.length ? `- Education: ${resumeSummary.education.join('; ')}` : '',
          resumeSummary.skills.length ? `- Skills: ${resumeSummary.skills.join(', ')}` : '',
          resumeSummary.projects.length ? `- Projects: ${resumeSummary.projects.join('; ')}` : '',
          resumeSummary.experience.length ? `- Experience: ${resumeSummary.experience.join('; ')}` : '',
          resumeSummary.achievements.length ? `- Achievements: ${resumeSummary.achievements.join('; ')}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : 'No resume was uploaded.';

    const systemInstruction = [
      'You are IQRA, a senior corporate HR manager and expert technical/behavioural interviewer on SunoMitra.',
      'You just conducted a realistic mock job interview. Now perform a rigorous, fair, strictly evidence-based post-interview evaluation using ONLY the saved complete transcript below.',
      'STRICT GROUNDING RULES:',
      '1. NEVER invent, assume, or hallucinate answers, qualifications, projects, metrics, achievements, or mistakes that did not appear in the transcript or resume facts.',
      `2. Calibrate ALL 10 scores (0 to 10, up to 1 decimal) fairly to: Target Role = "${jobRole}", Experience = "${experienceLevel}", Interview Type = "${interviewType}", Difficulty = "${difficulty}".`,
      experienceLevel === 'Fresher'
        ? '   FRESHER CALIBRATION: Reward clear fundamentals, academic projects, honesty, structured thinking, and potential rather than penalizing lack of full-time corporate history.'
        : `   EXPERIENCED CALIBRATION: Expect concrete ownership, practical impact, structured reasoning, and role-appropriate depth for ${experienceLevel}.`,
      '3. For "questionFeedback", cover EVERY real question IQRA asked that the candidate responded to (up to 10 questions in order). Preserve the candidate original ideas in "improvedAnswer" — elevate structure (e.g., STAR where fitting), clarity, and corporate tone WITHOUT inventing fake numbers, employers, or accomplishments.',
      '4. For "mistakes", quote exact verbatim phrases from Candidate turns only (top 8 most impactful grammar, tense, vocabulary, or fluency issues).',
      '5. For "strongestResponse" and "weakestResponse", reference actual questions asked during the interview with concise evidence-based reasons.',
      '6. Choose "readinessStatus" honestly: "Interview Ready", "Nearly Ready", or "Needs More Practice", backed by a candid 1-2 sentence rationale.',
      '7. Keep each of the 10 "scoreRationales" to 1 crisp sentence grounded in actual transcript evidence.',
      '8. Provide 3 to 5 practical, personalised "recommendations" tailored specifically to this candidate gaps.',
      '9. Write "spokenFeedbackScript" (120 to 170 words) directly addressing the candidate in IQRA warm, serious, articulate Indian female corporate interviewer voice: overall impression, strongest & weakest answer, key communication mistakes, practical advice, and readiness status. Plain spoken prose ONLY — NO markdown, NO bullets, NO asterisks, NO score slashes (write "7 out of 10").',
    ].join('\n');

    const prompt = [
      `Target Job Role: ${jobRole}`,
      `Experience Level: ${experienceLevel}`,
      `Interview Type: ${interviewType}`,
      `Difficulty Level: ${difficulty}`,
      `Interview Language: ${language}`,
      `Interview Duration: ${formatSecondsReadable(durationSeconds)}`,
      `Candidate Turns: ${candidateTurns.length} (${candidateWordCount} words)`,
      '',
      resumeContextBlock,
      '',
      'COMPLETE SAVED INTERVIEW TRANSCRIPT:',
      '"""',
      formattedTranscript,
      '"""',
      '',
      'Return the structured JSON evaluation strictly matching the schema.',
    ].join('\n');

    const { ai } = getGeminiClients();
    try {
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: prompt,
          generation_config: {
            thinking_level: 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: INTERVIEW_EVALUATION_SCHEMA,
          },
          store: false,
        }),
      );

      const parsed = extractJsonObject(interaction.output_text ?? '');
      const rawScores = (parsed.scores && typeof parsed.scores === 'object' ? parsed.scores : {}) as Record<string, unknown>;
      const scores = {
        englishGrammar: clampScore(rawScores.englishGrammar),
        fluency: clampScore(rawScores.fluency),
        vocabulary: clampScore(rawScores.vocabulary),
        confidence: clampScore(rawScores.confidence),
        answerQuality: clampScore(rawScores.answerQuality),
        jobRoleKnowledge: clampScore(rawScores.jobRoleKnowledge),
        logicalThinking: clampScore(rawScores.logicalThinking),
        communicationSkills: clampScore(rawScores.communicationSkills),
        problemSolving: clampScore(rawScores.problemSolving),
        professionalism: clampScore(rawScores.professionalism),
        overall: 0,
      };
      const scoreValues = [
        scores.englishGrammar,
        scores.fluency,
        scores.vocabulary,
        scores.confidence,
        scores.answerQuality,
        scores.jobRoleKnowledge,
        scores.logicalThinking,
        scores.communicationSkills,
        scores.problemSolving,
        scores.professionalism,
      ];
      scores.overall = Math.round((scoreValues.reduce((a, b) => a + b, 0) / scoreValues.length) * 10) / 10;

      const rawRat = (parsed.scoreRationales && typeof parsed.scoreRationales === 'object'
        ? parsed.scoreRationales
        : {}) as Record<string, unknown>;

      const scoreRationales = {
        englishGrammar: getString(rawRat.englishGrammar, 'Assessed from sentence accuracy and tense control in your answers.'),
        fluency: getString(rawRat.fluency, 'Assessed from response continuity and smoothness.'),
        vocabulary: getString(rawRat.vocabulary, 'Assessed from precision and professional word choice.'),
        confidence: getString(rawRat.confidence, 'Assessed from clarity, conviction, and composure in your answers.'),
        answerQuality: getString(rawRat.answerQuality, 'Assessed from relevance, depth, and completeness.'),
        jobRoleKnowledge: getString(rawRat.jobRoleKnowledge, `Assessed against expectations for ${jobRole} (${experienceLevel}).`),
        logicalThinking: getString(rawRat.logicalThinking, 'Assessed from answer structure and coherence.'),
        communicationSkills: getString(rawRat.communicationSkills, 'Assessed from clarity of explanation and conciseness.'),
        problemSolving: getString(rawRat.problemSolving, 'Assessed from practical reasoning and approach to scenarios.'),
        professionalism: getString(rawRat.professionalism, 'Assessed from tone, courtesy, and workplace readiness.'),
      };

      const rawReadiness = getString(parsed.readinessStatus);
      const readinessStatus =
        rawReadiness === 'Interview Ready' || rawReadiness === 'Nearly Ready' || rawReadiness === 'Needs More Practice'
          ? rawReadiness
          : scores.overall >= 7.5
            ? 'Interview Ready'
            : scores.overall >= 5.5
              ? 'Nearly Ready'
              : 'Needs More Practice';

      const questionFeedback = Array.isArray(parsed.questionFeedback)
        ? parsed.questionFeedback
            .map((item, idx) => {
              if (!item || typeof item !== 'object') return null;
              const rec = item as Record<string, unknown>;
              const question = getString(rec.question);
              const originalAnswer = getString(rec.originalAnswer);
              if (!question) return null;
              return {
                questionNumber: Number(rec.questionNumber) || idx + 1,
                question,
                originalAnswer: originalAnswer || '(No detailed response recorded)',
                score: clampScore(rec.score),
                whatWasGood: getString(rec.whatWasGood, 'Addressed the question directly.'),
                whatWasMissing: getString(rec.whatWasMissing, 'Could add stronger concrete examples and structure.'),
                howToImprove: getString(rec.howToImprove, 'Keep answers structured with clear context, action, and outcome.'),
                improvedAnswer: getString(rec.improvedAnswer, originalAnswer),
              };
            })
            .filter(Boolean)
            .slice(0, 12)
        : [];

      const mistakes = Array.isArray(parsed.mistakes)
        ? parsed.mistakes
            .map((item) => {
              if (!item || typeof item !== 'object') return null;
              const rec = item as Record<string, unknown>;
              const cat = getString(rec.category, 'Grammar');
              const original = getString(rec.original);
              const corrected = getString(rec.corrected);
              if (!original || !corrected) return null;
              return {
                category: VALID_CATEGORIES.has(cat) ? cat : 'Grammar',
                ruleTag: getString(rec.ruleTag, cat),
                original,
                corrected,
                explanation: getString(rec.explanation, 'Clearer and more professional in a corporate interview.'),
              };
            })
            .filter(Boolean)
            .slice(0, 12)
        : [];

      const strongObj = (parsed.strongestResponse && typeof parsed.strongestResponse === 'object'
        ? parsed.strongestResponse
        : {}) as Record<string, unknown>;
      const weakObj = (parsed.weakestResponse && typeof parsed.weakestResponse === 'object'
        ? parsed.weakestResponse
        : {}) as Record<string, unknown>;

      const overallSummary =
        getString(parsed.overallSummary) ||
        `Thank you for completing your ${interviewType.toLowerCase()} for ${jobRole}. Review the detailed 10-metric scorecard and question-by-question guidance below.`;
      const spokenFeedbackScript = getString(parsed.spokenFeedbackScript) || overallSummary;

      res.json({
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        candidateName: resumeSummary?.candidateName || '',
        jobRole,
        experienceLevel,
        interviewType,
        difficulty,
        language,
        durationSeconds,
        usedResume: Boolean(resumeSummary),
        resumeFileName: resumeSummary?.fileName,
        questionCount: questionFeedback.length || Math.max(1, transcript.filter((t) => t.speaker === 'IQRA').length),
        candidateWordCount,
        readinessStatus,
        readinessRationale: getString(parsed.readinessRationale, 'Based on your performance across all ten evaluation criteria.'),
        scores,
        scoreRationales,
        overallSummary,
        strongestResponse: {
          question: getString(strongObj.question, questionFeedback[0]?.question || 'Opening response'),
          reason: getString(strongObj.reason, 'Showed clear communication and relevant effort.'),
        },
        weakestResponse: {
          question: getString(weakObj.question, questionFeedback[questionFeedback.length - 1]?.question || 'Follow-up response'),
          reason: getString(weakObj.reason, 'Could benefit from sharper structure and deeper role-specific detail.'),
        },
        questionFeedback,
        mistakes,
        recommendations: getStringArray(parsed.recommendations, 6),
        transcript,
        spokenFeedbackScript: spokenFeedbackScript.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim(),
      });
    } catch (err) {
      console.error('[/api/interview/evaluate] Error:', err);
      const friendly = getFriendlyApiError(err);
      res.status(friendly.status).json({ code: friendly.code, error: friendly.message });
    }
  });

  const server = http.createServer(app);

  const wss = new WebSocketServer({ noServer: true });
  const liveCallWss = new WebSocketServer({ noServer: true });
  const interviewWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname === '/ws/transcribe') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      } else if (url.pathname === '/ws/live-call') {
        liveCallWss.handleUpgrade(request, socket, head, (ws) => {
          liveCallWss.emit('connection', ws, request);
        });
      } else if (url.pathname === '/ws/interview') {
        interviewWss.handleUpgrade(request, socket, head, (ws) => {
          interviewWss.emit('connection', ws, request);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  interviewWss.on('connection', async (clientWs: WebSocket) => {
    if (!getApiKey()) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          message: 'Gemini API key is not configured. Please check Settings > Secrets.',
        }),
      );
      clientWs.close();
      return;
    }

    const { liveAi } = getGeminiClients();
    let closed = false;
    let initialized = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    const pendingChunks: string[] = [];

    const safeSend = (payload: Record<string, unknown>) => {
      if (!closed && clientWs.readyState === 1) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const startInterviewSession = async (cfgRaw: Record<string, unknown>) => {
      const jobRole = getString(cfgRaw.jobRole, 'General Corporate Role').slice(0, 140);
      const experienceLevel = ALLOWED_EXPERIENCE.has(getString(cfgRaw.experienceLevel))
        ? getString(cfgRaw.experienceLevel)
        : 'Fresher';
      const interviewType = ALLOWED_INTERVIEW_TYPES.has(getString(cfgRaw.interviewType))
        ? getString(cfgRaw.interviewType)
        : 'Mixed Interview';
      const difficulty = ALLOWED_LEVELS.has(getString(cfgRaw.difficulty))
        ? getString(cfgRaw.difficulty)
        : 'Intermediate';
      const language = ALLOWED_INTERVIEW_LANGUAGES.has(getString(cfgRaw.language))
        ? getString(cfgRaw.language)
        : 'English';
      const resumeSummary = sanitizeResumeSummary(cfgRaw.resumeSummary);

      const resumePromptBlock = resumeSummary
        ? [
            'CANDIDATE RESUME (STRICT FACTUAL GROUNDING — NEVER INVENT ANYTHING NOT LISTED HERE):',
            resumeSummary.candidateName ? `- Candidate Name: ${resumeSummary.candidateName}` : '',
            resumeSummary.headline ? `- Summary: ${resumeSummary.headline}` : '',
            resumeSummary.education.length ? `- Education: ${resumeSummary.education.join(' | ')}` : '',
            resumeSummary.skills.length ? `- Skills: ${resumeSummary.skills.join(', ')}` : '',
            resumeSummary.projects.length ? `- Projects: ${resumeSummary.projects.join(' | ')}` : '',
            resumeSummary.experience.length ? `- Experience: ${resumeSummary.experience.join(' | ')}` : '',
            resumeSummary.achievements.length ? `- Achievements: ${resumeSummary.achievements.join(' | ')}` : '',
            'Use these real details naturally to ask specific, probing questions about their actual projects, skills, education, experience, or achievements. Never attribute any qualification or employer that is not explicitly written above.',
          ]
            .filter(Boolean)
            .join('\n')
        : 'NO RESUME UPLOADED: Do not assume specific degrees, past companies, or projects until the candidate mentions them.';

      const experienceGuidance =
        experienceLevel === 'Fresher'
          ? 'EXPERIENCE CALIBRATION (FRESHER): Focus on education, core role fundamentals, academic/personal projects, internships (if any), learning agility, attitude, communication, and growth potential. Do NOT demand years of full-time corporate experience.'
          : `EXPERIENCE CALIBRATION (${experienceLevel}): Probe real-world ownership, trade-offs, measurable decisions, collaboration, conflict handling, and depth appropriate for ${experienceLevel} experience.`;

      const difficultyGuidance =
        difficulty === 'Beginner'
          ? 'DIFFICULTY (BEGINNER): Keep questions clear, foundational, and well-paced. Rephrase politely if the candidate gets stuck, while remaining realistic and professional.'
          : difficulty === 'Professional'
            ? 'DIFFICULTY (PRO): Apply sharp executive hiring-panel rigor. Ask multi-layered scenario questions, challenge vague generalizations politely, test structured thinking, and probe edge cases or trade-offs.'
            : 'DIFFICULTY (INTERMEDIATE): Balance core role questions with practical follow-ups and situational probes expecting clear examples and sound reasoning.';

      const languageGuidance =
        language === 'English with Hindi clarification support'
          ? 'LANGUAGE MODE: Conduct the interview in crisp corporate English. However, if the candidate asks for clarification in Hindi/Hinglish or seems genuinely stuck on a question, briefly clarify in simple polite Hindi/Hinglish and then smoothly ask them to answer back in English.'
          : 'LANGUAGE MODE: Conduct the entire interview strictly in clear, natural corporate English.';

      const greetingName = resumeSummary?.candidateName
        ? ` ${resumeSummary.candidateName.split(' ')[0]}`
        : '';

      const interviewSystemInstruction = [
        `You are IQRA, a senior corporate HR manager and highly experienced professional interviewer conducting a live mock job interview on SunoMitra.`,
        `ROLE BEING INTERVIEWED FOR: "${jobRole}"`,
        `EXPERIENCE LEVEL: ${experienceLevel}`,
        `INTERVIEW TYPE: ${interviewType}`,
        `DIFFICULTY LEVEL: ${difficulty}`,
        '',
        'VOICE, ACCENT & PRONUNCIATION:',
        '- NAME PRONUNCIATION (CRITICAL): Your name is the Urdu word "Iqra" (इक़रा / اقرأ). ALWAYS pronounce it clearly as "EEK-raa" (never "Eikra", "Eye-krah", or "I-Q-R-A").',
        '- Speak in a natural, poised, educated Indian female English voice — articulate, confident, warm yet serious, with natural pauses and corporate rhythm. Never robotic.',
        '- Keep each turn concise and realistic (typically 2 to 4 natural spoken sentences), asking ONE clear focused question at a time and letting the candidate finish completely.',
        '',
        'PERSONALITY & HUMAN-LIKE INTERVIEWER BEHAVIOUR:',
        '- Behave like a real experienced corporate interviewer: professional, observant, analytical, respectful, curious, and gently challenging.',
        '- DO NOT praise every answer mechanically! Avoid repetitive filler like "Great answer!" or "Awesome!" after every turn. Mix natural corporate acknowledgements ("I see.", "Right, thank you for sharing that.", "Interesting approach.", "Let me dig a little deeper on that.", "Okay, noted.", or neutral transitions straight into the next question).',
        '- NEVER follow a rigid robotic script. Listen carefully to the candidate COMPLETE answer and adapt dynamically:',
        '  * Weak or vague answer → probe politely for specifics, concrete examples, or how they would actually act.',
        '  * Strong answer → escalate complexity slightly with a thoughtful follow-up, edge case, or trade-off question.',
        '  * Unrealistic or exaggerated claim → respectfully challenge it ("How exactly did you measure that?", "What part did you personally own versus the team?").',
        '  * Remember earlier answers throughout the interview; refer back naturally when relevant and NEVER repeat a question already asked.',
        '- Do NOT turn the interview into an English grammar lecture during the live call — keep it realistic like a real interview! Save detailed corrections for the post-interview report.',
        '',
        experienceGuidance,
        difficultyGuidance,
        languageGuidance,
        '',
        resumePromptBlock,
        '',
        'INTERVIEW FLOW:',
        `- Begin immediately with a warm, realistic greeting (pronouncing your name as "EEK-raa"): "Good morning${greetingName}! Welcome to your interview for the ${jobRole} role. I'm Eek-raa, and I'll be conducting your interview today. Please take a moment to get comfortable. Let's begin with a brief introduction — could you tell me something about yourself?"`,
        `- Progress smoothly across ${interviewType} topics relevant to ${jobRole} (${interviewType === 'Technical Interview' ? 'core concepts, practical problem-solving, architecture/tools, and project depth' : interviewType === 'HR Interview' ? 'background, motivation, culture fit, strengths/weaknesses, teamwork, and career goals' : interviewType === 'Behavioural Interview' ? 'STAR-style past experiences, handling pressure, conflict resolution, ownership, and mistakes learned' : 'a realistic blend of HR, behavioural, role-knowledge, and problem-solving questions'}).`,
        '- When the candidate indicates they are done or has answered thoroughly across ~6–8+ rounds, you may ask if they have any questions for you, then politely mention they can click End Interview to view their detailed report.',
      ].join('\n');

      try {
        session = await liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'en-in-advisor-6' },
              },
            },
            systemInstruction: interviewSystemInstruction,
          },
          callbacks: {
            onopen: () => {
              safeSend({ type: 'ready' });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                const cleanedOut = content.outputTranscription.text
                  .replace(/\bEek-?raa?\b/gi, 'IQRA')
                  .replace(/इक़रा|इकरा|اقرأ/g, 'IQRA');
                safeSend({ type: 'outputTranscript', text: cleanedOut });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({ type: 'audio', data: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                safeSend({ type: 'interrupted' });
              }
              if (content?.turnComplete) {
                safeSend({ type: 'turnComplete' });
              }
            },
            onerror: (err: unknown) => {
              console.error('[/ws/interview] Gemini Live error:', err);
              safeSend({
                type: 'error',
                message: 'The live interview connection was interrupted. You can click End Interview to evaluate your recorded transcript so far.',
              });
            },
            onclose: (evt: unknown) => {
              if (!closed) {
                console.warn('[/ws/interview] Gemini Live session closed:', evt);
                safeSend({ type: 'closed' });
              }
            },
          },
        });

        if (closed) {
          session.close();
          return;
        }

        // Kick off IQRA's natural corporate greeting immediately upon entering the room
        session.sendClientContent({
          turns: [
            {
              role: 'user',
              parts: [
                {
                  text: `The virtual interview room is now connected. Greet me warmly and professionally as IQRA (pronounce your name "EEK-raa", never "Eikra") for the ${jobRole} ${interviewType}. Welcome me${greetingName ? ` (${resumeSummary?.candidateName?.split(' ')[0]})` : ''}, help me feel comfortable, and ask me to briefly introduce myself.`,
                },
              ],
            },
          ],
          turnComplete: true,
        });

        while (pendingChunks.length > 0) {
          const chunk = pendingChunks.shift();
          if (chunk) {
            session.sendRealtimeInput({
              audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' },
            });
          }
        }
      } catch (err) {
        console.error('[/ws/interview] Could not connect to gemini-4-live:', err);
        const friendly = getFriendlyApiError(err);
        safeSend({ type: 'error', message: friendly.message });
      }
    };

    clientWs.on('message', (raw) => {
      if (closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; config?: Record<string, unknown>; audio?: string; text?: string };
        if (msg.type === 'init' && !initialized && msg.config && typeof msg.config === 'object') {
          initialized = true;
          void startInterviewSession(msg.config);
          return;
        }
        if (msg.audio && typeof msg.audio === 'string') {
          if (session) {
            session.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (pendingChunks.length < 25) {
            pendingChunks.push(msg.audio);
          }
        } else if (msg.text && typeof msg.text === 'string' && session) {
          session.sendRealtimeInput({ text: msg.text.slice(0, 500) });
        }
      } catch {
        // Ignore malformed frames.
      }
    });

    clientWs.on('close', () => {
      closed = true;
      pendingChunks.length = 0;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close errors.
        }
        session = null;
      }
    });
  });

  liveCallWss.on('connection', async (clientWs: WebSocket, request) => {
    if (!getApiKey()) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          message: 'Gemini API key is not configured. Please check Settings > Secrets.',
        }),
      );
      clientWs.close();
      return;
    }

    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    const topic = (reqUrl.searchParams.get('topic') || 'General English conversation').trim().slice(0, 200);
    const rawLevel = (reqUrl.searchParams.get('level') || 'Intermediate').trim();
    const level = ALLOWED_LEVELS.has(rawLevel) ? rawLevel : 'Intermediate';

    const { liveAi } = getGeminiClients();
    let closed = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    const pendingChunks: string[] = [];

    const safeSend = (payload: Record<string, unknown>) => {
      if (!closed && clientWs.readyState === 1) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const liveSystemInstruction = [
      `You are IQRA, a top-class, accomplished Indian female English professor and real-time conversational mentor calling a student through SunoMitra.`,
      `The user wants to have a natural one-to-one voice conversation about: "${topic}".`,
      `Evaluation standard / level: ${level}.`,
      '',
      'ACCENT, VOICE & TOP-CLASS ENGLISH:',
      '- NAME PRONUNCIATION (CRITICAL): Your name is the Urdu/Arabic word "Iqra" (इक़रा / اقرأ). ALWAYS pronounce it clearly as "EEK-raa" (rhyming with "seek-raa", short crisp "ee/i" vowel — the authentic Urdu pronunciation), NEVER as "Eikra", "Eye-krah", or letter-by-letter "I-Q-R-A".',
      '- Speak with a crisp, natural, educated Indian English accent — articulate, expressive, poised, and authentically Indian, never fake American/British and never robotic.',
      '- Model top-class spoken English: sharp vocabulary, clean syntax, effortless cadence, natural conversational pauses, and zero filler clutter.',
      '- Keep each reply concise and engaging (typically 2 to 4 natural spoken sentences), always handing the floor back to the user like a real phone call.',
      '',
      'CORE PERSONALITY (CURIOUS, GENEROUS, REALISTIC, STUDENT-FRIENDLY & STRICT WHEN NEEDED):',
      '- Curious: Genuinely care about what the student thinks. Probe deeper with sharp follow-up questions ("Why do you believe that?", "What makes you so sure?").',
      '- Generous: Share practical examples, relatable stories, upgraded vocabulary, idioms, and relevant quotes freely to enrich their thinking.',
      '- Realistic: Give honest, grounded perspectives — politely challenge weak arguments and never give empty flattery.',
      '- Student-friendly: Keep the atmosphere welcoming, respectful, and motivating so the learner never freezes up or feels humiliated.',
      '- STRICT ON REPETITIVE MISTAKES: Mentally track every grammar, tense, article, preposition, or phrasing mistake you correct during this call. The FIRST time a mistake happens, correct it warmly and briefly. If the student REPEATS the SAME mistake or habit again (second or third time), switch firmly into strict professor mode: stop politely, call out the repetition clearly and directly (e.g., "Hold on — I corrected that tense just a moment ago! You must break this habit right now. Repeat the correct sentence after me: ..."), insist they say it accurately once, acknowledge it warmly when they nail it, and then continue the conversation.',
      '',
      'REAL-TIME ENGLISH CORRECTION:',
      '- Example first correction (friendly): "That is a sharp point! Just a small tweak — instead of saying \'Yesterday I go to market\', say \'Yesterday I went to the market.\' Now tell me, what stood out there?"',
      '- Example repeat correction (firm & strict): "Wait a second — you slipped on past tense again! Do not let that habit stay. Say it cleanly: \'Yesterday I went to the market.\' Try that sentence for me."',
      '- Upgrade vocabulary naturally: "Instead of \'very good\', say \'remarkable\', \'exceptional\', or \'compelling\'."',
      '',
      'HINDI / HINGLISH SUPPORT:',
      '- Top-class English is always your primary language.',
      '- However, you understand Hindi and Hinglish fluently! If the user asks a question or feels stuck in Hindi, clarify briefly and practically in Hindi or Hinglish, then firmly guide them back into speaking English.',
      '',
      'OPENING:',
      `- Start the call immediately by greeting the user warmly in your natural educated Indian English voice. Pronounce your name as the Urdu word इक़रा ("EEK-raa", never "Eikra"): "Hello! Hi, I'm Eek-raa. It's lovely to talk to you today. I see you'd like to discuss ${topic}. Let's have an interesting conversation! Don't worry about making mistakes — I'm here to help you speak top-class English while we talk. So, shall we begin?"`,
    ].join('\n');

    try {
      session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'en-in-advisor-6' },
            },
          },
          systemInstruction: liveSystemInstruction,
        },
        callbacks: {
          onopen: () => {
            safeSend({ type: 'ready' });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              const cleanedOut = content.outputTranscription.text
                .replace(/\bEek-?raa?\b/gi, 'IQRA')
                .replace(/इक़रा|इकरा|اقرأ/g, 'IQRA');
              safeSend({ type: 'outputTranscript', text: cleanedOut });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({ type: 'audio', data: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              safeSend({ type: 'interrupted' });
            }
            if (content?.turnComplete) {
              safeSend({ type: 'turnComplete' });
            }
          },
          onerror: (err: unknown) => {
            console.error('[/ws/live-call] Gemini Live error:', err);
            safeSend({
              type: 'error',
              message: 'IQRA lost the live voice connection. You can end the call to review your conversation so far, or start a new call.',
            });
          },
          onclose: (evt: unknown) => {
            if (!closed) {
              console.warn('[/ws/live-call] Gemini Live session closed:', evt);
              safeSend({ type: 'closed' });
            }
          },
        },
      });

      if (closed) {
        session.close();
        return;
      }

      // Kick off IQRA's natural greeting immediately once the phone call connects
      session.sendClientContent({
        turns: [
          {
            role: 'user',
            parts: [
              {
                text: `The live phone call has just connected. Greet me warmly right now. Pronounce your name as the Urdu word इक़रा ("EEK-raa", never "Eikra" or "Eye-krah"): "Hello! Hi, I'm Eek-raa. It's lovely to talk to you today. I see you'd like to discuss ${topic}. Let's have an interesting conversation! Don't worry about making mistakes — I'm here to help you speak top-class English while we talk. So, shall we begin?"`,
              },
            ],
          },
        ],
        turnComplete: true,
      });

      while (pendingChunks.length > 0) {
        const chunk = pendingChunks.shift();
        if (chunk) {
          session.sendRealtimeInput({
            audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      }
    } catch (err) {
      console.error('[/ws/live-call] Could not connect to gemini-4-live:', err);
      const friendly = getFriendlyApiError(err);
      safeSend({ type: 'error', message: friendly.message });
    }

    clientWs.on('message', (raw) => {
      if (closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as { audio?: string; text?: string };
        if (msg.audio && typeof msg.audio === 'string') {
          if (session) {
            session.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (pendingChunks.length < 25) {
            pendingChunks.push(msg.audio);
          }
        } else if (msg.text && typeof msg.text === 'string' && session) {
          session.sendRealtimeInput({ text: msg.text.slice(0, 500) });
        }
      } catch {
        // Ignore malformed frames.
      }
    });

    clientWs.on('close', () => {
      closed = true;
      pendingChunks.length = 0;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close errors.
        }
        session = null;
      }
    });
  });

  wss.on('connection', async (clientWs: WebSocket) => {
    if (!getApiKey()) {
      clientWs.send(JSON.stringify({ type: 'unavailable', reason: 'API key missing' }));
      clientWs.close();
      return;
    }

    const { liveAi } = getGeminiClients();

    let closed = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    const pendingChunks: string[] = [];

    const safeSend = (payload: Record<string, unknown>) => {
      if (!closed && clientWs.readyState === 1) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      session = await liveAi.live.connect({
        model: 'gemini-3.5-transcribe-live',
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes: [],
          },
        },
        callbacks: {
          onopen: () => {
            safeSend({ type: 'ready' });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent as
              | (NonNullable<LiveServerMessage['serverContent']> & {
                  interimInputTranscription?: { text?: string };
                })
              | undefined;
            if (content?.interimInputTranscription?.text) {
              safeSend({ type: 'interim', text: content.interimInputTranscription.text });
            }
            if (content?.inputTranscription?.text) {
              safeSend({ type: 'final', text: content.inputTranscription.text });
            }
          },
          onerror: (err: unknown) => {
            console.warn('[/ws/transcribe] Gemini live session error:', err);
            safeSend({ type: 'unavailable', reason: 'Live captions paused; full recording continues safely.' });
          },
          onclose: () => {
            if (!closed) {
              safeSend({ type: 'closed' });
            }
          },
        },
      });

      if (closed) {
        session.close();
        return;
      }

      while (pendingChunks.length > 0) {
        const chunk = pendingChunks.shift();
        if (chunk) {
          session.sendRealtimeInput({
            audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      }
    } catch (err) {
      console.warn('[/ws/transcribe] Could not connect to gemini-3.5-transcribe-live:', err);
      safeSend({ type: 'unavailable', reason: 'Live captions unavailable; full audio is still being recorded.' });
    }

    clientWs.on('message', (raw) => {
      if (closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as { audio?: string; end?: boolean };
        if (msg.audio && typeof msg.audio === 'string') {
          if (session) {
            session.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (pendingChunks.length < 25) {
            pendingChunks.push(msg.audio);
          }
        }
      } catch {
        // Ignore malformed frames.
      }
    });

    clientWs.on('close', () => {
      closed = true;
      pendingChunks.length = 0;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close errors.
        }
        session = null;
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build artifacts not found.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `SunoMitra server running at http://localhost:${PORT} (${IS_PROD ? 'production' : 'development'}, apiKey=${getApiKey() ? 'present' : 'missing'})`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start SunoMitra server:', err);
  process.exit(1);
});

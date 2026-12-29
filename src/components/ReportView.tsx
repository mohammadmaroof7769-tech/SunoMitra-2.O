import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  AudioTrackId,
  ChatMessage,
  EvaluationReport,
  MistakeCategory,
} from '../types';
import { LEVEL_META } from '../types';
import type { TtsMode, VoicePlayerState } from '../hooks/useVoicePlayer';
import {
  blobToBase64,
  formatClock,
  formatDurationWords,
  formatFileSize,
  formatScore,
  formatSessionDate,
  pickSupportedMimeType,
} from '../utils/audio';
import type { GeneratedPdfAsset } from '../utils/pdfReport';
import { PDF_FILENAME } from '../utils/pdfReport';
import { GradientProgressBar } from './GradientProgressBar';
import { MentorAvatar } from './MentorAvatar';

interface ReportViewProps {
  report: EvaluationReport;
  pdfAsset: GeneratedPdfAsset | null;
  voiceState: VoicePlayerState;
  getOutputLevel: () => number;
  onToggleTrack: (trackId: AudioTrackId, text: string, mode: TtsMode) => void;
  onPlayTrack: (trackId: AudioTrackId, text: string, mode: TtsMode, forceRestart?: boolean) => void;
  onPauseVoice: () => void;
  onSetPlaybackRate: (rate: number) => void;
  onNewSession: () => void;
  onPracticeSameTopic: () => void;
  onRefinedGenerated: (reportId: string, refinedPresentation: string) => void;
}

const SPEED_OPTIONS = [0.85, 1, 1.15];

const MISTAKE_FILTERS: Array<'All' | MistakeCategory> = [
  'All',
  'Grammar',
  'Vocabulary',
  'Fluency',
  'Pronunciation',
];

const QUICK_QUESTIONS = [
  'Explain my biggest grammar mistake in Hinglish',
  'Which words should I pronounce more carefully?',
  'How can I make my opening sentence stronger?',
  'What is one habit to focus on before my next talk?',
];

export function ReportView({
  report,
  pdfAsset,
  voiceState,
  getOutputLevel,
  onToggleTrack,
  onPlayTrack,
  onPauseVoice,
  onSetPlaybackRate,
  onNewSession,
  onPracticeSameTopic,
  onRefinedGenerated,
}: ReportViewProps) {
  const [mistakeFilter, setMistakeFilter] = useState<'All' | MistakeCategory>('All');
  const [transcriptLayout, setTranscriptLayout] = useState<'split' | 'raw' | 'polished'>('split');
  const [showScript, setShowScript] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'raw' | 'polished' | 'refined' | null>(null);
  const [isGeneratingRefined, setIsGeneratingRefined] = useState(false);
  const [refinedError, setRefinedError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [questionInput, setQuestionInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isRecordingQuestion, setIsRecordingQuestion] = useState(false);
  const [isTranscribingQuestion, setIsTranscribingQuestion] = useState(false);

  const qRecorderRef = useRef<MediaRecorder | null>(null);
  const qStreamRef = useRef<MediaStream | null>(null);
  const qChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    setMessages([]);
    setQuestionInput('');
    setChatError(null);
    setRefinedError(null);
    setMistakeFilter('All');
  }, [report.id]);

  useEffect(() => {
    return () => {
      if (qRecorderRef.current && qRecorderRef.current.state !== 'inactive') {
        try {
          qRecorderRef.current.stop();
        } catch {
          // Ignore cleanup errors.
        }
      }
      if (qStreamRef.current) {
        qStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const isSpeaking = voiceState.status === 'playing';
  const isFeedbackActive = voiceState.activeTrack === 'feedback';
  const isRawActive = voiceState.activeTrack === 'raw';
  const isPolishedActive = voiceState.activeTrack === 'polished';
  const isRefinedActive = voiceState.activeTrack === 'refined';

  const avatarMood =
    voiceState.status === 'playing'
      ? 'speaking'
      : voiceState.status === 'loading' || chatLoading || isTranscribingQuestion || isGeneratingRefined
        ? 'analyzing'
        : isRecordingQuestion
          ? 'listening'
          : 'idle';

  const scoreCards = [
    { key: 'grammar', label: 'Grammar', score: report.scores.grammar, note: report.scoreRationales.grammar },
    { key: 'fluency', label: 'Fluency', score: report.scores.fluency, note: report.scoreRationales.fluency },
    { key: 'vocabulary', label: 'Vocabulary', score: report.scores.vocabulary, note: report.scoreRationales.vocabulary },
    { key: 'confidence', label: 'Confidence', score: report.scores.confidence, note: report.scoreRationales.confidence },
  ];

  const categoryCounts = new Map<string, number>();
  for (const m of report.mistakes) {
    categoryCounts.set(m.category, (categoryCounts.get(m.category) ?? 0) + 1);
  }
  const filteredMistakes =
    mistakeFilter === 'All'
      ? report.mistakes
      : report.mistakes.filter((m) => m.category === mistakeFilter);

  const handleCopy = async (key: 'raw' | 'polished' | 'refined', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2000);
    } catch {
      // Clipboard may be restricted.
    }
  };

  const handleOpenAndSpeakRefined = async (autoPlay = true) => {
    setRefinedError(null);
    const section = document.getElementById('report-refined');
    if (section) {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    if (report.refinedPresentation && report.refinedPresentation.trim().length > 0) {
      if (autoPlay) {
        onToggleTrack('refined', report.refinedPresentation, 'refined');
      }
      return;
    }

    if (isGeneratingRefined) return;
    setIsGeneratingRefined(true);
    try {
      const response = await fetch('/api/refined-presentation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: report.topic,
          level: report.level,
          targetDurationMinutes: report.targetDurationMinutes,
          rawTranscript: report.rawTranscript,
          polishedTranscript: report.polishedTranscript,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        refinedPresentation?: string;
        error?: string;
      };
      if (!response.ok || !data.refinedPresentation) {
        throw new Error(data.error || 'Could not generate the refined presentation.');
      }
      onRefinedGenerated(report.id, data.refinedPresentation);
      if (autoPlay) {
        onPlayTrack('refined', data.refinedPresentation, 'refined', true);
      }
    } catch (err) {
      setRefinedError(err instanceof Error ? err.message : 'Unable to generate refined presentation.');
    } finally {
      setIsGeneratingRefined(false);
    }
  };

  const sendQuestion = async (rawQuestion: string, autoSpeakReply: boolean) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || chatLoading) return;

    setChatError(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setQuestionInput('');
    setChatLoading(true);

    try {
      const response = await fetch('/api/mentor-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
          reportContext: {
            topic: report.topic,
            level: report.level,
            scores: report.scores,
            rawTranscript: report.rawTranscript,
            polishedTranscript: report.polishedTranscript,
            mistakes: report.mistakes,
          },
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!response.ok || !data.reply) {
        throw new Error(data.error || 'IQRA could not respond right now.');
      }
      const mentorMsg: ChatMessage = {
        id: `m-${Date.now()}`,
        role: 'mentor',
        text: data.reply,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, mentorMsg]);
      if (autoSpeakReply) {
        onPlayTrack(`chat:${mentorMsg.id}`, mentorMsg.text, 'chat', true);
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to send your question.');
    } finally {
      setChatLoading(false);
    }
  };

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(questionInput, false);
  };

  const stopQuestionRecording = () => {
    if (qRecorderRef.current && qRecorderRef.current.state !== 'inactive') {
      qRecorderRef.current.stop();
    }
    setIsRecordingQuestion(false);
  };

  const toggleVoiceQuestion = async () => {
    if (isRecordingQuestion) {
      stopQuestionRecording();
      return;
    }
    if (isTranscribingQuestion || chatLoading) return;

    setChatError(null);
    onPauseVoice();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setChatError('Voice input is not supported in this browser. You can type your question instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      qStreamRef.current = stream;
      qChunksRef.current = [];
      const preferred = pickSupportedMimeType();
      const recorder = preferred ? new MediaRecorder(stream, { mimeType: preferred }) : new MediaRecorder(stream);
      qRecorderRef.current = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          qChunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        qStreamRef.current = null;
        const mimeType = recorder.mimeType || preferred || 'audio/webm';
        const blob = new Blob(qChunksRef.current, { type: mimeType });
        qChunksRef.current = [];

        if (blob.size < 400) {
          setChatError('No speech was captured. Press the microphone and speak your question clearly.');
          return;
        }

        setIsTranscribingQuestion(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const response = await fetch('/api/transcribe-question', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType }),
          });
          const data = (await response.json().catch(() => ({}))) as { text?: string; error?: string };
          if (!response.ok || !data.text) {
            throw new Error(data.error || 'Could not understand your voice question.');
          }
          await sendQuestion(data.text, true);
        } catch (err) {
          setChatError(err instanceof Error ? err.message : 'Could not transcribe your question.');
        } finally {
          setIsTranscribingQuestion(false);
        }
      };

      recorder.start();
      setIsRecordingQuestion(true);
    } catch {
      setChatError('Microphone access was denied. Allow microphone access or type your question below.');
    }
  };

  const levelLabel = LEVEL_META[report.level]?.label ?? report.level;

  return (
    <div className="pb-20">
      <section
        id="report-overview"
        className="border-b border-cyan-400/15 py-10 sm:py-14"
      >
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="sm-panel grid grid-cols-1 items-center gap-10 rounded-2xl p-6 sm:p-10 lg:grid-cols-12">
            <div className="flex flex-col items-center text-center lg:col-span-4">
              <MentorAvatar mood={avatarMood} size="lg" variant="presentation" getLevel={getOutputLevel} />
              <p className="mt-3 text-sm font-semibold text-white">IQRA</p>
              <p className="text-xs text-cyan-200/80">
                {isSpeaking && isFeedbackActive
                  ? 'Speaking your review now'
                  : isSpeaking && isRefinedActive
                    ? 'Presenting refined version aloud'
                    : isSpeaking && isPolishedActive
                      ? 'Reading polished transcript'
                      : isSpeaking && isRawActive
                        ? 'Reading raw transcript'
                        : voiceState.status === 'loading' || isGeneratingRefined
                          ? 'Preparing Indian English voice...'
                          : 'Live voice feedback ready'}
              </p>
            </div>

            <div className="lg:col-span-8">
              <p className="text-xs text-slate-400">
                {formatSessionDate(report.createdAt)} <span aria-hidden="true">·</span> {levelLabel}{' '}
                <span aria-hidden="true">·</span> {formatDurationWords(report.actualDurationSeconds)}{' '}
                spoken (target {report.targetDurationMinutes} min)
                {report.overtimeSeconds > 0 && (
                  <>
                    {' '}
                    <span aria-hidden="true">·</span>{' '}
                    <span className="text-amber-300">
                      +{formatClock(report.overtimeSeconds)} overtime
                    </span>
                  </>
                )}{' '}
                <span aria-hidden="true">·</span> {report.wordCount} words
                {report.wordsPerMinute !== null && (
                  <>
                    {' '}
                    <span aria-hidden="true">·</span> ~{report.wordsPerMinute} wpm
                  </>
                )}
              </p>

              <div className="mt-3 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                <h1 className="max-w-2xl font-display text-balance text-2xl font-bold tracking-tight text-white sm:text-4xl">
                  {report.topic}
                </h1>
                <div className="flex items-baseline gap-1.5 shrink-0 sm:flex-col sm:items-end sm:gap-0">
                  <span className="font-mono text-4xl font-semibold sm-gradient-text tabular-nums sm:text-5xl">
                    {formatScore(report.scores.overall)}
                  </span>
                  <span className="text-xs text-slate-400">Overall out of 10</span>
                </div>
              </div>

              <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-300">
                {report.overallSummary}
              </p>

              <div className="mt-7 rounded-2xl border border-cyan-400/20 bg-[#050919]/75 p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() =>
                        onToggleTrack('feedback', report.spokenFeedbackScript, 'feedback')
                      }
                      aria-label={
                        isFeedbackActive && voiceState.status === 'playing'
                          ? 'Pause mentor voice feedback'
                          : 'Play mentor voice feedback'
                      }
                      className="sm-gradient-bg sm-call-shadow flex h-13 w-13 shrink-0 items-center justify-center rounded-full text-white transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 cursor-pointer"
                    >
                      {isFeedbackActive && voiceState.status === 'loading' ? (
                        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                      ) : isFeedbackActive && voiceState.status === 'playing' ? (
                        <Pause className="h-5 w-5 fill-current" aria-hidden="true" />
                      ) : (
                        <Play className="h-5 w-5 translate-x-0.5 fill-current" aria-hidden="true" />
                      )}
                    </button>

                    <div className="min-w-0">
                      <p className="font-display text-sm font-semibold text-white">
                        Live Mentor Voice Feedback
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {isFeedbackActive && voiceState.autoplayBlocked
                          ? 'Your browser paused autoplay — press play to hear IQRA.'
                          : isFeedbackActive && voiceState.status === 'loading'
                            ? 'Synthesizing natural Indian English voice...'
                            : isFeedbackActive && voiceState.status === 'playing'
                              ? 'Playing spoken review'
                              : isFeedbackActive && voiceState.status === 'paused'
                                ? 'Paused'
                                : 'Natural Indian female English mentor review'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div
                      role="group"
                      aria-label="Playback speed"
                      className="inline-flex rounded-lg border border-cyan-400/15 bg-slate-900/80 p-0.5"
                    >
                      {SPEED_OPTIONS.map((rate) => {
                        const active = voiceState.playbackRate === rate;
                        return (
                          <button
                            key={rate}
                            type="button"
                            onClick={() => onSetPlaybackRate(rate)}
                            className={`min-h-[34px] rounded-md px-2.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                              active
                                ? 'bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-300/45'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {rate}x
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onPlayTrack('feedback', report.spokenFeedbackScript, 'feedback', true)
                      }
                      aria-label="Replay mentor feedback"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-400/20 bg-slate-900/70 text-slate-300 transition-colors hover:border-cyan-300/50 hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="mt-4">
                  <GradientProgressBar
                    value={isFeedbackActive ? voiceState.progress * 100 : 0}
                    heightClass="h-1.5"
                    label="Voice feedback playback progress"
                  />
                </div>

                {voiceState.status === 'error' && voiceState.errorMessage && (
                  <p role="alert" className="mt-3 flex items-center gap-2 text-xs text-rose-300">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {voiceState.errorMessage}
                  </p>
                )}

                <div className="mt-3.5 flex items-center justify-between gap-4 border-t border-cyan-400/12 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowScript((prev) => !prev)}
                    aria-expanded={showScript}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 transition-colors hover:text-cyan-200 cursor-pointer"
                  >
                    {showScript ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        Hide spoken feedback text
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        Read spoken feedback text
                      </>
                    )}
                  </button>
                  <span className="text-xs text-slate-400">
                    {report.audioAnalyzed
                      ? 'Audio & transcript evaluated'
                      : 'Verbatim transcript evaluated'}
                  </span>
                </div>

                {showScript && (
                  <p className="mt-3 text-sm leading-relaxed text-slate-200">
                    {report.spokenFeedbackScript}
                  </p>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleOpenAndSpeakRefined(true)}
                  disabled={isGeneratingRefined}
                  className="sm-gradient-bg inline-flex min-h-[44px] items-center gap-2 rounded-lg px-5 py-2.5 text-left text-sm font-semibold text-white shadow-[0_0_24px_-6px_rgba(34,211,238,0.55)] transition-all hover:brightness-110 disabled:opacity-70 whitespace-normal sm:whitespace-nowrap cursor-pointer"
                >
                  {isGeneratingRefined || (isRefinedActive && voiceState.status === 'loading') ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : isRefinedActive && voiceState.status === 'playing' ? (
                    <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  Refined Presentation based on user input
                </button>

                {pdfAsset && (
                  <a
                    href={pdfAsset.url}
                    download={PDF_FILENAME}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-cyan-400/30 bg-slate-900/75 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:border-cyan-300/65 hover:text-cyan-200 whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download PDF Report
                    <span className="text-slate-400 font-normal">
                      ({formatFileSize(pdfAsset.sizeBytes)})
                    </span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={onPracticeSameTopic}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-700/90 bg-slate-900/60 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-white whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Retry This Topic
                </button>

                <button
                  type="button"
                  onClick={onNewSession}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-700/90 bg-slate-900/60 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-white whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New Topic
                </button>
              </div>
              {pdfAsset && (
                <p className="mt-2.5 flex items-center gap-1.5 text-xs text-slate-400">
                  <FileText className="h-3.5 w-3.5 text-cyan-400/80" aria-hidden="true" />
                  Ready to save as <span className="font-medium text-slate-200">{PDF_FILENAME}</span>{' '}
                  (4 concise sections: scores, mistakes, raw &amp; polished transcripts)
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h2 className="font-display text-2xl font-bold tracking-tight text-white">
            01. Performance Report
          </h2>
          <p className="text-sm text-cyan-200/75">
            Scored against {levelLabel} standards
          </p>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {scoreCards.map((card) => (
            <div
              key={card.key}
              className="sm-panel flex flex-col rounded-xl p-6"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-white">
                  {card.label}
                </h3>
                <p className="font-mono text-2xl font-semibold text-cyan-200 tabular-nums">
                  {formatScore(card.score)}
                  <span className="text-sm font-normal text-slate-400"> / 10</span>
                </p>
              </div>
              <GradientProgressBar
                value={card.score}
                max={10}
                heightClass="h-2"
                label={`${card.label} score ${formatScore(card.score)} out of 10`}
                className="mt-4"
              />
              <p className="mt-4 text-sm leading-relaxed text-slate-300">{card.note}</p>
            </div>
          ))}
        </div>

        {report.pacingNote && (
          <p className="mt-5 text-sm text-slate-300">
            <span className="font-semibold text-white">Pacing &amp; timing: </span>
            {report.pacingNote}
          </p>
        )}

        <div className="mt-10 grid grid-cols-1 gap-8 border-t border-cyan-400/15 pt-10 lg:grid-cols-2">
          <div className="sm-panel-soft rounded-xl p-6">
            <h3 className="font-display text-lg font-semibold text-white">
              What you did well
            </h3>
            {report.strengths.length > 0 ? (
              <ul className="mt-4 space-y-3">
                {report.strengths.map((item, idx) => (
                  <li key={`${idx}-${item.slice(0, 20)}`} className="flex items-start gap-3 text-sm leading-relaxed text-slate-200">
                    <span className="mt-1 font-mono text-xs text-emerald-300 tabular-nums">+</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-slate-400">
                Record a slightly longer presentation next time so IQRA can highlight more speaking strengths.
              </p>
            )}
          </div>

          <div className="sm-panel-soft rounded-xl p-6">
            <h3 className="font-display text-lg font-semibold text-white">
              Practical suggestions to improve
            </h3>
            {report.suggestions.length > 0 ? (
              <ol className="mt-4 space-y-3">
                {report.suggestions.map((tip, idx) => (
                  <li key={`${idx}-${tip.slice(0, 20)}`} className="flex items-start gap-3 text-sm leading-relaxed text-slate-200">
                    <span className="mt-0.5 font-mono text-xs font-medium text-cyan-300 tabular-nums">
                      {idx + 1}.
                    </span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-3 text-sm text-slate-400">
                Keep practicing aloud to build steady fluency and range.
              </p>
            )}
          </div>
        </div>
      </section>

      <section
        id="report-mistakes"
        className="border-t border-cyan-400/15 bg-[#040714]/55 py-14 backdrop-blur-[2px]"
      >
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                02. Mistakes &amp; Corrections
              </h2>
              <p className="mt-1.5 text-sm text-slate-300">
                Specific phrases from your presentation with exact corrections and clear reasons.
              </p>
            </div>

            {report.mistakes.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-cyan-400/15 bg-[#050919]/80 p-1">
                {MISTAKE_FILTERS.map((cat) => {
                  const count = cat === 'All' ? report.mistakes.length : (categoryCounts.get(cat) ?? 0);
                  if (cat !== 'All' && count === 0) return null;
                  const active = mistakeFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setMistakeFilter(cat)}
                      className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium tabular-nums transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-300/45'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {cat} ({count})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {report.mistakes.length === 0 ? (
            <div className="sm-panel mt-8 rounded-xl px-6 py-8">
              <p className="text-sm font-medium text-white">
                No notable mistakes flagged in this recording.
              </p>
              <p className="mt-1 text-sm text-slate-400">
                Your phrasing was accurate for what you spoke. Check the expression upgrades below or step up to the next judgement level.
              </p>
            </div>
          ) : (
            <div className="sm-panel mt-8 divide-y divide-cyan-400/12 rounded-xl">
              {filteredMistakes.map((item, idx) => (
                <article key={`${idx}-${item.original.slice(0, 24)}`} className="p-5 sm:p-6">
                  <p className="text-xs text-slate-400">
                    <span className="font-semibold text-violet-300">{item.category}</span>{' '}
                    <span aria-hidden="true">·</span> {item.ruleTag}
                  </p>

                  <div className="mt-3 grid grid-cols-1 items-start gap-3 md:grid-cols-11 md:gap-4">
                    <div className="md:col-span-5">
                      <p className="text-xs font-medium text-slate-400">What you said</p>
                      <p className="mt-1 text-sm leading-relaxed text-rose-300 line-through decoration-rose-400/60">
                        &ldquo;{item.original}&rdquo;
                      </p>
                    </div>
                    <div className="hidden items-center justify-center pt-5 text-cyan-400/60 md:col-span-1 md:flex">
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="md:col-span-5">
                      <p className="text-xs font-medium text-slate-400">Better correction</p>
                      <p className="mt-1 text-sm font-medium leading-relaxed text-emerald-300">
                        &ldquo;{item.corrected}&rdquo;
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-slate-300">{item.explanation}</p>
                </article>
              ))}
            </div>
          )}

          {report.betterExpressions.length > 0 && (
            <div className="mt-12">
              <h3 className="font-display text-lg font-semibold text-white">
                Words and sentences you could express better
              </h3>
              <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
                {report.betterExpressions.map((expr, idx) => (
                  <div
                    key={`${idx}-${expr.original.slice(0, 20)}`}
                    className="sm-panel rounded-xl p-5"
                  >
                    <p className="text-xs text-slate-400">Original phrasing</p>
                    <p className="mt-1 text-sm text-slate-300">&ldquo;{expr.original}&rdquo;</p>
                    <p className="mt-3 text-xs font-medium text-cyan-300">Stronger alternative</p>
                    <p className="mt-1 text-sm font-semibold text-white">
                      &ldquo;{expr.improved}&rdquo;
                    </p>
                    <p className="mt-2.5 text-xs leading-relaxed text-slate-400">{expr.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <section
        id="report-transcripts"
        className="border-t border-cyan-400/15 py-14"
      >
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                03. Transcripts &amp; Pronunciation Playback
              </h2>
              <p className="mt-1.5 text-sm text-slate-300">
                Listen to both versions in clear, natural Indian English to compare wording, flow, and pronunciation.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-cyan-400/15 bg-[#050919]/80 p-1 self-start sm:self-auto">
              {(
                [
                  { id: 'split', label: 'Side by Side' },
                  { id: 'raw', label: 'Raw Only' },
                  { id: 'polished', label: 'Polished Only' },
                ] as const
              ).map((tab) => {
                const active = transcriptLayout === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTranscriptLayout(tab.id)}
                    className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-300/45'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className={`mt-8 grid grid-cols-1 gap-6 ${
              transcriptLayout === 'split' ? 'lg:grid-cols-2' : ''
            }`}
          >
            {(transcriptLayout === 'split' || transcriptLayout === 'raw') && (
              <div className="sm-panel flex flex-col rounded-xl p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-white">
                      A. Raw Transcript
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Exactly what you said, preserving original grammar and wording.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy('raw', report.rawTranscript)}
                    aria-label="Copy raw transcript"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-cyan-400/20 bg-slate-900/70 text-slate-300 transition-colors hover:border-cyan-300/50 hover:text-white cursor-pointer"
                  >
                    {copiedKey === 'raw' ? (
                      <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <div className="mt-5 flex items-center gap-3 border-y border-cyan-400/12 py-3.5">
                  <button
                    type="button"
                    onClick={() => onToggleTrack('raw', report.rawTranscript, 'raw')}
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-cyan-400/25 bg-slate-900/75 px-3.5 py-1.5 text-xs font-semibold text-slate-100 transition-colors hover:border-cyan-300/60 hover:text-cyan-200 whitespace-nowrap cursor-pointer"
                  >
                    {isRawActive && voiceState.status === 'loading' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : isRawActive && voiceState.status === 'playing' ? (
                      <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {isRawActive && voiceState.status === 'loading'
                      ? 'Loading voice...'
                      : isRawActive && voiceState.status === 'playing'
                        ? 'Pause Raw'
                        : 'Listen to Raw'}
                  </button>
                  <GradientProgressBar
                    value={isRawActive ? voiceState.progress * 100 : 0}
                    tone="muted"
                    heightClass="h-1.5"
                    label="Raw transcript playback progress"
                  />
                  {isRawActive && voiceState.totalChunks > 1 && (
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                      {voiceState.chunkIndex + 1}/{voiceState.totalChunks}
                    </span>
                  )}
                </div>

                <div className="mt-5 space-y-3 text-[15px] leading-7 text-slate-300 whitespace-pre-wrap">
                  {report.rawTranscript}
                </div>
              </div>
            )}

            {(transcriptLayout === 'split' || transcriptLayout === 'polished') && (
              <div className="sm-panel flex flex-col rounded-xl p-6 ring-1 ring-cyan-400/15">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-white">
                      B. Polished Transcript
                    </h3>
                    <p className="mt-1 text-xs text-cyan-200/75">
                      Natural, fluent English preserving your exact ideas with no added facts.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy('polished', report.polishedTranscript)}
                    aria-label="Copy polished transcript"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-cyan-400/20 bg-slate-900/70 text-slate-300 transition-colors hover:border-cyan-300/50 hover:text-white cursor-pointer"
                  >
                    {copiedKey === 'polished' ? (
                      <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <div className="mt-5 flex items-center gap-3 border-y border-cyan-400/12 py-3.5">
                  <button
                    type="button"
                    onClick={() => onToggleTrack('polished', report.polishedTranscript, 'polished')}
                    className="sm-gradient-bg inline-flex min-h-[38px] items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition-all hover:brightness-110 whitespace-nowrap cursor-pointer"
                  >
                    {isPolishedActive && voiceState.status === 'loading' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : isPolishedActive && voiceState.status === 'playing' ? (
                      <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {isPolishedActive && voiceState.status === 'loading'
                      ? 'Loading voice...'
                      : isPolishedActive && voiceState.status === 'playing'
                        ? 'Pause Polished'
                        : 'Listen to Polished'}
                  </button>
                  <GradientProgressBar
                    value={isPolishedActive ? voiceState.progress * 100 : 0}
                    heightClass="h-1.5"
                    label="Polished transcript playback progress"
                  />
                  {isPolishedActive && voiceState.totalChunks > 1 && (
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                      {voiceState.chunkIndex + 1}/{voiceState.totalChunks}
                    </span>
                  )}
                </div>

                <div className="mt-5 space-y-3 text-[15px] leading-7 text-slate-100 whitespace-pre-wrap">
                  {report.polishedTranscript}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <section
        id="report-refined"
        className="border-t border-cyan-400/15 py-14"
      >
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="sm-panel rounded-2xl bg-gradient-to-br from-violet-950/55 via-[#091128]/85 to-cyan-950/45 p-6 ring-1 ring-cyan-400/25 sm:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="max-w-2xl">
                <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                  04. Refined Presentation based on user input
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                  A revised, stage-ready presentation written by IQRA from your topic, level, and ideas — also included in your downloadable PDF as{' '}
                  <span className="font-medium text-cyan-200">Refined Presentation by AI</span>.
                </p>
              </div>

              {report.refinedPresentation && (
                <button
                  type="button"
                  onClick={() => void handleCopy('refined', report.refinedPresentation!)}
                  aria-label="Copy refined presentation"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-cyan-400/25 bg-slate-900/75 text-slate-300 transition-colors hover:border-cyan-300/55 hover:text-white cursor-pointer"
                >
                  {copiedKey === 'refined' ? (
                    <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>

            {report.refinedPresentation ? (
              <>
                <div className="mt-6 flex flex-wrap items-center gap-4 border-y border-cyan-400/18 py-4">
                  <button
                    type="button"
                    onClick={() => onToggleTrack('refined', report.refinedPresentation!, 'refined')}
                    className="sm-gradient-bg inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-[0_0_24px_-6px_rgba(34,211,238,0.5)] transition-all hover:brightness-110 whitespace-nowrap cursor-pointer"
                  >
                    {isRefinedActive && voiceState.status === 'loading' ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : isRefinedActive && voiceState.status === 'playing' ? (
                      <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                    )}
                    {isRefinedActive && voiceState.status === 'loading'
                      ? 'Preparing voice...'
                      : isRefinedActive && voiceState.status === 'playing'
                        ? 'Pause Refined Presentation'
                        : 'Read Aloud'}
                  </button>

                  <div className="min-w-[160px] flex-1">
                    <GradientProgressBar
                      value={isRefinedActive ? voiceState.progress * 100 : 0}
                      heightClass="h-1.5"
                      label="Refined presentation playback progress"
                    />
                  </div>

                  {isRefinedActive && voiceState.totalChunks > 1 && (
                    <span className="font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                      {voiceState.chunkIndex + 1}/{voiceState.totalChunks}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => onPlayTrack('refined', report.refinedPresentation!, 'refined', true)}
                    aria-label="Replay refined presentation"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-400/20 bg-slate-900/75 text-slate-300 transition-colors hover:border-cyan-300/55 hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="mt-6 max-w-3xl space-y-4 text-[15.5px] leading-8 text-slate-100 whitespace-pre-wrap">
                  {report.refinedPresentation}
                </div>
              </>
            ) : (
              <div className="mt-6 flex flex-col items-start gap-3 border-t border-cyan-400/18 pt-6">
                <p className="text-sm text-slate-300">
                  Generate a revised, stage-ready presentation now to hear IQRA deliver it aloud and include it in your PDF.
                </p>
                <button
                  type="button"
                  onClick={() => void handleOpenAndSpeakRefined(true)}
                  disabled={isGeneratingRefined}
                  className="sm-gradient-bg inline-flex min-h-[42px] items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:opacity-70 whitespace-nowrap cursor-pointer"
                >
                  {isGeneratingRefined ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  {isGeneratingRefined ? 'Generating refined presentation...' : 'Generate & Read Aloud'}
                </button>
              </div>
            )}

            {refinedError && (
              <p role="alert" className="mt-4 flex items-center gap-2 text-xs text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {refinedError}
              </p>
            )}
          </div>
        </div>
      </section>

      <section
        id="report-mentor"
        className="border-t border-cyan-400/15 bg-[#040714]/55 py-14 backdrop-blur-[2px]"
      >
        <div className="mx-auto max-w-[900px] px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-2xl font-bold tracking-tight text-white">
            05. Ask IQRA
          </h2>
          <p className="mt-1.5 text-sm text-slate-300">
            Have a doubt about a correction or pronunciation? Ask by voice or text in English — or request a brief explanation in Hindi or Hinglish if anything feels confusing.
          </p>

          <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-xs">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={chatLoading || isRecordingQuestion || isTranscribingQuestion}
                onClick={() => void sendQuestion(q, false)}
                className="text-left text-cyan-300 underline decoration-cyan-400/35 underline-offset-4 transition-colors hover:text-cyan-200 hover:decoration-cyan-300 disabled:opacity-50 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          {messages.length > 0 && (
            <div className="mt-6 space-y-4">
              {messages.map((msg) => {
                const trackId: AudioTrackId = `chat:${msg.id}`;
                const active = voiceState.activeTrack === trackId;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl border p-5 backdrop-blur-md ${
                      msg.role === 'user'
                        ? 'ml-auto max-w-[85%] border-slate-700/80 bg-slate-900/75'
                        : 'mr-auto max-w-[92%] border-cyan-400/30 bg-[#0b1533]/85'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-cyan-200/80">
                        {msg.role === 'user' ? 'You' : 'IQRA'}
                      </span>
                      {msg.role === 'mentor' && (
                        <button
                          type="button"
                          onClick={() => onToggleTrack(trackId, msg.text, 'chat')}
                          className="inline-flex min-h-[30px] items-center gap-1.5 text-xs font-medium text-cyan-300 transition-colors hover:text-cyan-200 cursor-pointer"
                        >
                          {active && voiceState.status === 'loading' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : active && voiceState.status === 'playing' ? (
                            <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          ) : (
                            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {active && voiceState.status === 'playing' ? 'Pause' : 'Listen'}
                        </button>
                      )}
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-slate-100 whitespace-pre-wrap">
                      {msg.text}
                    </p>
                  </div>
                );
              })}

              {chatLoading && (
                <div className="flex items-center gap-2 text-sm text-cyan-200/85">
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-400" aria-hidden="true" />
                  IQRA is thinking...
                </div>
              )}
            </div>
          )}

          {chatError && (
            <p role="alert" className="mt-4 flex items-center gap-2 text-xs text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {chatError}
            </p>
          )}

          <form onSubmit={handleChatSubmit} className="mt-6 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void toggleVoiceQuestion()}
              disabled={chatLoading || isTranscribingQuestion}
              aria-label={isRecordingQuestion ? 'Stop recording question' : 'Ask question with microphone'}
              className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 disabled:opacity-50 cursor-pointer ${
                isRecordingQuestion
                  ? 'bg-rose-600 text-white shadow-[0_0_20px_-4px_rgba(244,63,94,0.6)] hover:bg-rose-500'
                  : 'border border-cyan-400/25 bg-[#050919]/85 text-cyan-200 hover:border-cyan-300/60 hover:text-white'
              }`}
            >
              {isTranscribingQuestion ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : isRecordingQuestion ? (
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
              ) : (
                <Mic className="h-5 w-5" aria-hidden="true" />
              )}
            </button>

            <input
              type="text"
              value={questionInput}
              onChange={(e) => setQuestionInput(e.target.value)}
              disabled={isRecordingQuestion || isTranscribingQuestion}
              placeholder={
                isRecordingQuestion
                  ? 'Listening... press stop to send your voice question'
                  : isTranscribingQuestion
                    ? 'Transcribing your question...'
                    : 'Ask a follow-up question in English or Hinglish...'
              }
              maxLength={1000}
              className="h-12 flex-1 rounded-xl border border-cyan-400/20 bg-[#050919]/85 px-4 text-sm text-white placeholder:text-slate-500 focus:border-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-400/25 disabled:opacity-60"
            />

            <button
              type="submit"
              disabled={!questionInput.trim() || chatLoading || isRecordingQuestion || isTranscribingQuestion}
              aria-label="Send question"
              className="sm-gradient-bg inline-flex h-12 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Ask</span>
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}

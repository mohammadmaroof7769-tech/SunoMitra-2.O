import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Home,
  Loader2,
  Pause,
  PhoneCall,
  Play,
  Quote,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { AudioTrackId, LiveCallReport, MistakeCategory } from '../types';
import { LEVEL_META } from '../types';
import type { TtsMode, VoicePlayerState } from '../hooks/useVoicePlayer';
import {
  formatClock,
  formatDurationWords,
  formatFileSize,
  formatScore,
  formatSessionDate,
} from '../utils/audio';
import type { GeneratedPdfAsset } from '../utils/pdfReport';
import { LIVE_CALL_PDF_FILENAME } from '../utils/pdfReport';
import { GradientProgressBar } from './GradientProgressBar';
import { MentorAvatar } from './MentorAvatar';

interface LiveCallReportViewProps {
  report: LiveCallReport;
  pdfAsset: GeneratedPdfAsset | null;
  voiceState: VoicePlayerState;
  getOutputLevel: () => number;
  onToggleTrack: (trackId: AudioTrackId, text: string, mode: TtsMode) => void;
  onCallAgain: () => void;
  onGoHome: () => void;
}

const MISTAKE_FILTERS: Array<'All' | MistakeCategory> = [
  'All',
  'Grammar',
  'Vocabulary',
  'Fluency',
  'Pronunciation',
];

export function LiveCallReportView({
  report,
  pdfAsset,
  voiceState,
  getOutputLevel,
  onToggleTrack,
  onCallAgain,
  onGoHome,
}: LiveCallReportViewProps) {
  const [mistakeFilter, setMistakeFilter] = useState<'All' | MistakeCategory>('All');
  const [transcriptView, setTranscriptView] = useState<'split' | 'raw' | 'improved'>('split');
  const [copied, setCopied] = useState<'raw' | 'improved' | null>(null);

  const improvedNarration = useMemo(
    () =>
      report.improvedConversation
        .map((t) => `${t.speaker === 'IQRA' ? 'IQRA says' : 'You say'}: ${t.improvedText}`)
        .join(' '),
    [report.improvedConversation],
  );

  const rawText = useMemo(
    () => report.rawConversation.map((t) => `${t.speaker}: ${t.text}`).join('\n'),
    [report.rawConversation],
  );

  const improvedText = useMemo(
    () =>
      report.improvedConversation
        .map((t) => `${t.speaker === 'IQRA' ? 'IQRA' : 'You (Improved)'}: ${t.improvedText}`)
        .join('\n'),
    [report.improvedConversation],
  );

  const filteredMistakes =
    mistakeFilter === 'All'
      ? report.mistakes
      : report.mistakes.filter((m) => m.category === mistakeFilter);

  const isFeedbackActive = voiceState.activeTrack === 'feedback';
  const isImprovedActive = voiceState.activeTrack === 'improved-call';
  const isSpeaking = voiceState.status === 'playing';
  const avatarMood =
    voiceState.status === 'playing'
      ? 'speaking'
      : voiceState.status === 'loading'
        ? 'analyzing'
        : 'idle';

  const scoreCards = [
    { key: 'grammar', label: 'Grammar', score: report.scores.grammar, note: report.scoreRationales.grammar },
    { key: 'fluency', label: 'Fluency', score: report.scores.fluency, note: report.scoreRationales.fluency },
    { key: 'vocabulary', label: 'Vocabulary', score: report.scores.vocabulary, note: report.scoreRationales.vocabulary },
    { key: 'confidence', label: 'Confidence', score: report.scores.confidence, note: report.scoreRationales.confidence },
  ];

  const handleCopy = async (kind: 'raw' | 'improved', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied((curr) => (curr === kind ? null : curr)), 2000);
    } catch {
      // Clipboard may be restricted.
    }
  };

  return (
    <div className="mx-auto max-w-[1160px] space-y-8 px-4 pt-8 pb-20 sm:px-6 lg:px-8">
      {/* Top Overview */}
      <section id="call-overview" className="sm-panel animate-sm-fade-up rounded-2xl p-6 sm:p-9">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="flex flex-col items-center text-center lg:col-span-4">
            <MentorAvatar mood={avatarMood} size="lg" variant="call" getLevel={getOutputLevel} />
            <button
              type="button"
              onClick={() => onToggleTrack('feedback', report.spokenFeedbackScript, 'feedback')}
              className="sm-gradient-bg mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_24px_-6px_rgba(34,211,238,0.55)] transition-all hover:brightness-110 cursor-pointer"
            >
              {isFeedbackActive && voiceState.status === 'loading' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : isFeedbackActive && isSpeaking ? (
                <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              )}
              <span>
                {isFeedbackActive && isSpeaking ? 'Pause IQRA Review' : 'Play IQRA Review'}
              </span>
            </button>
          </div>

          <div className="lg:col-span-8">
            <p className="font-mono text-xs font-medium text-emerald-300">
              Live Call Report <span aria-hidden="true">·</span> {formatSessionDate(report.createdAt)}
            </p>
            <h1 className="mt-2 font-display text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {report.topic}
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              {LEVEL_META[report.level]?.label ?? report.level} <span aria-hidden="true">·</span>{' '}
              {formatDurationWords(report.durationSeconds)} call <span aria-hidden="true">·</span>{' '}
              {report.userTurnCount} speaking turns ({report.userWordCount} words)
            </p>

            <div className="mt-6 flex flex-wrap items-baseline gap-4 border-y border-cyan-400/15 py-5">
              <span className="font-mono text-5xl font-bold text-emerald-300 tabular-nums">
                {formatScore(report.scores.overall)}
              </span>
              <div>
                <p className="font-display text-sm font-semibold text-white">Overall Score / 10</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Evaluated strictly from your live call with IQRA
                </p>
              </div>
            </div>

            <p className="mt-5 text-sm leading-relaxed text-slate-200 sm:text-[15px]">
              {report.overallSummary}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              {pdfAsset && (
                <a
                  href={pdfAsset.url}
                  download={LIVE_CALL_PDF_FILENAME}
                  className="sm-green-call-bg inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_24px_-6px_rgba(34,197,94,0.55)] transition-all hover:brightness-110"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download PDF Report ({formatFileSize(pdfAsset.sizeBytes)})</span>
                </a>
              )}
              <button
                type="button"
                onClick={onCallAgain}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-2.5 text-sm font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20 cursor-pointer"
              >
                <PhoneCall className="h-4 w-4" aria-hidden="true" />
                Call IQRA Again
              </button>
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/60 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-white cursor-pointer"
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                Home
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Four Scores */}
      <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {scoreCards.map((card) => (
          <div key={card.key} className="sm-panel rounded-2xl p-6">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-white">{card.label}</h2>
              <span className="font-mono text-2xl font-bold text-cyan-200 tabular-nums">
                {formatScore(card.score)}
                <span className="text-sm font-normal text-slate-400"> / 10</span>
              </span>
            </div>
            <div className="mt-3">
              <GradientProgressBar
                value={card.score * 10}
                heightClass="h-2"
                label={`${card.label} score`}
              />
            </div>
            <p className="mt-3.5 text-xs leading-relaxed text-slate-300">{card.note}</p>
          </div>
        ))}
      </section>

      {/* Strengths, Weaknesses, Tips */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="sm-panel-soft rounded-2xl p-6">
          <h2 className="font-display text-base font-semibold text-emerald-300">What you did well</h2>
          <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-200">
            {report.strengths.map((s) => (
              <li key={s} className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="sm-panel-soft rounded-2xl p-6">
          <h2 className="font-display text-base font-semibold text-amber-300">Areas to improve</h2>
          <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-200">
            {report.weaknesses.map((w) => (
              <li key={w} className="flex items-start gap-2.5">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="sm-panel-soft rounded-2xl p-6">
          <h2 className="font-display text-base font-semibold text-cyan-300">Next call tips</h2>
          <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-200">
            {report.suggestions.map((tip, i) => (
              <li key={tip} className="flex items-start gap-2.5">
                <span className="font-mono text-xs font-semibold text-cyan-300 tabular-nums mt-0.5">
                  {i + 1}.
                </span>
                <span>{tip}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Mistakes & Corrections */}
      <section id="call-mistakes" className="sm-panel rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              Grammar, Tense &amp; Expression Corrections
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {report.mistakes.length} real moment{report.mistakes.length === 1 ? '' : 's'} flagged from your call
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MISTAKE_FILTERS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setMistakeFilter(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  mistakeFilter === cat
                    ? 'bg-cyan-400/22 text-cyan-100 ring-1 ring-cyan-300/45'
                    : 'bg-slate-900/60 text-slate-400 hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {filteredMistakes.length === 0 ? (
          <p className="mt-6 text-sm text-slate-400">
            No mistakes in this category. Great job staying natural and clear!
          </p>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredMistakes.map((item, idx) => (
              <div
                key={`${item.original}-${idx}`}
                className="rounded-xl border border-cyan-400/18 bg-[#050919]/75 p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-violet-300">
                    {item.category} · {item.ruleTag}
                  </span>
                </div>
                <p className="mt-3 text-sm text-rose-300">
                  <span className="font-medium text-rose-400">You said: </span>&ldquo;{item.original}&rdquo;
                </p>
                <p className="mt-1.5 text-sm font-medium text-emerald-300">
                  <span className="text-emerald-400">Say: </span>&ldquo;{item.corrected}&rdquo;
                </p>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-300">{item.explanation}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Vocabulary, Expressions & Quotes */}
      {report.vocabularySuggestions.length > 0 && (
        <section id="call-vocab" className="sm-panel rounded-2xl p-6 sm:p-8">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-violet-300" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold text-white">
              Better Vocabulary, Expressions &amp; Quotes
            </h2>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {report.vocabularySuggestions.map((item, idx) => (
              <div
                key={`${item.wordOrPhrase}-${idx}`}
                className="rounded-xl border border-violet-400/22 bg-[#06091c]/80 p-5"
              >
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wide text-violet-300">
                  {item.type === 'Quote' && <Quote className="h-3.5 w-3.5" aria-hidden="true" />}
                  {item.type.toUpperCase()}
                </span>
                <p className="mt-2 font-display text-base font-semibold text-white">
                  {item.wordOrPhrase}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Instead of: <span className="text-slate-300">{item.insteadOf}</span>
                </p>
                {item.example && (
                  <p className="mt-3 text-xs leading-relaxed text-cyan-100/90 italic">
                    &ldquo;{item.example}&rdquo;
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Transcripts */}
      <section id="call-transcripts" className="sm-panel rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              Conversation Transcripts
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Compare your original dialogue side-by-side with the corrected, natural English version.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['split', 'raw', 'improved'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTranscriptView(mode)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                  transcriptView === mode
                    ? 'bg-emerald-500/22 text-emerald-100 ring-1 ring-emerald-300/45'
                    : 'bg-slate-900/60 text-slate-400 hover:text-white'
                }`}
              >
                {mode === 'split' ? 'Side by side' : mode}
              </button>
            ))}
          </div>
        </div>

        <div
          className={`mt-6 grid grid-cols-1 gap-6 ${
            transcriptView === 'split' ? 'lg:grid-cols-2' : ''
          }`}
        >
          {(transcriptView === 'split' || transcriptView === 'raw') && (
            <div className="rounded-xl border border-slate-700/80 bg-[#050919]/80 p-5">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <h3 className="font-display text-sm font-semibold text-white">
                  A. Raw Conversation
                </h3>
                <button
                  type="button"
                  onClick={() => void handleCopy('raw', rawText)}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-cyan-300 cursor-pointer"
                >
                  {copied === 'raw' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied === 'raw' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="mt-4 max-h-[420px] space-y-3.5 overflow-y-auto pr-1 text-sm leading-relaxed">
                {report.rawConversation.map((turn) => (
                  <div key={turn.id}>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        turn.speaker === 'IQRA' ? 'text-cyan-300' : 'text-emerald-300'
                      }`}
                    >
                      {turn.speaker} · {formatClock(turn.timestampSeconds)}
                    </span>
                    <p className="mt-0.5 text-slate-200">{turn.text}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(transcriptView === 'split' || transcriptView === 'improved') && (
            <div className="rounded-xl border border-emerald-400/25 bg-[#050919]/80 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-400/15 pb-3">
                <h3 className="font-display text-sm font-semibold text-emerald-200">
                  B. Improved Conversation
                </h3>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleTrack('improved-call', improvedNarration, 'polished')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 cursor-pointer"
                  >
                    {isImprovedActive && voiceState.status === 'loading' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : isImprovedActive && isSpeaking ? (
                      <Pause className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                    {isImprovedActive && isSpeaking ? 'Pause Audio' : 'Listen'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy('improved', improvedText)}
                    className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-emerald-300 cursor-pointer"
                  >
                    {copied === 'improved' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied === 'improved' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <div className="mt-4 max-h-[420px] space-y-3.5 overflow-y-auto pr-1 text-sm leading-relaxed">
                {report.improvedConversation.map((turn, idx) => (
                  <div key={`${turn.speaker}-${idx}`}>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        turn.speaker === 'IQRA' ? 'text-cyan-300' : 'text-emerald-300'
                      }`}
                    >
                      {turn.speaker === 'IQRA' ? 'IQRA' : 'You (Improved)'}
                    </span>
                    <p className="mt-0.5 text-white">{turn.improvedText}</p>
                    {turn.note && (
                      <p className="mt-1 text-xs text-violet-300 italic">{turn.note}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

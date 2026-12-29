import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Briefcase,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Home,
  Loader2,
  Pause,
  Play,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { AudioTrackId, InterviewReport, MistakeCategory } from '../types';
import { INTERVIEW_SCORE_META, LEVEL_META } from '../types';
import type { TtsMode, VoicePlayerState } from '../hooks/useVoicePlayer';
import {
  formatClock,
  formatDurationWords,
  formatFileSize,
  formatScore,
  formatSessionDate,
} from '../utils/audio';
import type { GeneratedPdfAsset } from '../utils/pdfReport';
import { INTERVIEW_PDF_FILENAME } from '../utils/pdfReport';
import { GradientProgressBar } from './GradientProgressBar';
import { MentorAvatar } from './MentorAvatar';

interface InterviewReportViewProps {
  report: InterviewReport;
  pdfAsset: GeneratedPdfAsset | null;
  voiceState: VoicePlayerState;
  getOutputLevel: () => number;
  onToggleTrack: (trackId: AudioTrackId, text: string, mode: TtsMode) => void;
  onNewInterview: () => void;
  onGoHome: () => void;
}

const MISTAKE_FILTERS: Array<'All' | MistakeCategory> = [
  'All',
  'Grammar',
  'Vocabulary',
  'Fluency',
  'Pronunciation',
];

export function InterviewReportView({
  report,
  pdfAsset,
  voiceState,
  getOutputLevel,
  onToggleTrack,
  onNewInterview,
  onGoHome,
}: InterviewReportViewProps) {
  const [mistakeFilter, setMistakeFilter] = useState<'All' | MistakeCategory>('All');
  const [expandedQuestions, setExpandedQuestions] = useState<Set<number>>(
    () => new Set([0, 1]),
  );
  const [copiedTranscript, setCopiedTranscript] = useState(false);

  const toggleQuestion = (idx: number) => {
    setExpandedQuestions((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  const expandAllQuestions = () => {
    if (expandedQuestions.size === report.questionFeedback.length) {
      setExpandedQuestions(new Set());
    } else {
      setExpandedQuestions(new Set(report.questionFeedback.map((_, i) => i)));
    }
  };

  const candidateLabel = report.candidateName || 'Candidate';

  const fullTranscriptText = useMemo(
    () =>
      report.transcript
        .map((t) => `${t.speaker === 'IQRA' ? 'IQRA' : candidateLabel} [${formatClock(t.timestampSeconds)}]: ${t.text}`)
        .join('\n\n'),
    [report.transcript, candidateLabel],
  );

  const filteredMistakes =
    mistakeFilter === 'All'
      ? report.mistakes
      : report.mistakes.filter((m) => m.category === mistakeFilter);

  const isFeedbackActive = voiceState.activeTrack === 'feedback';
  const isSpeaking = voiceState.status === 'playing';
  const avatarMood =
    voiceState.status === 'playing'
      ? 'speaking'
      : voiceState.status === 'loading'
        ? 'analyzing'
        : 'idle';

  const readinessStyles =
    report.readinessStatus === 'Interview Ready'
      ? 'border-emerald-400/45 bg-emerald-500/18 text-emerald-200'
      : report.readinessStatus === 'Nearly Ready'
        ? 'border-cyan-400/45 bg-cyan-500/18 text-cyan-200'
        : 'border-amber-400/45 bg-amber-500/18 text-amber-200';

  const handleCopyTranscript = async () => {
    try {
      await navigator.clipboard.writeText(fullTranscriptText);
      setCopiedTranscript(true);
      window.setTimeout(() => setCopiedTranscript(false), 2000);
    } catch {
      // Clipboard may be restricted.
    }
  };

  return (
    <div className="mx-auto max-w-[1180px] space-y-8 px-4 pt-8 pb-20 sm:px-6 lg:px-8">
      {/* Overview & Verbal Feedback */}
      <section id="interview-overview" className="sm-panel animate-sm-fade-up rounded-2xl border-violet-400/25 p-6 sm:p-9">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="flex flex-col items-center text-center lg:col-span-4">
            <MentorAvatar mood={avatarMood} size="lg" variant="interview" getLevel={getOutputLevel} />
            <button
              type="button"
              onClick={() => onToggleTrack('feedback', report.spokenFeedbackScript, 'interview')}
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
                {isFeedbackActive && isSpeaking
                  ? 'Pause Verbal Feedback'
                  : 'Play IQRA Verbal Feedback'}
              </span>
            </button>
            <p className="mt-2 text-xs text-slate-400">
              Spoken closing review from your interviewer
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-xs font-medium text-violet-300">
                AI Interview Report <span aria-hidden="true">·</span> {formatSessionDate(report.createdAt)}
              </p>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${readinessStyles}`}>
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                {report.readinessStatus}
              </span>
            </div>

            <h1 className="mt-2 font-display text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {report.jobRole}
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              {report.candidateName && (
                <>
                  <span className="font-medium text-white">{report.candidateName}</span>{' '}
                  <span aria-hidden="true">·</span>{' '}
                </>
              )}
              {report.experienceLevel} <span aria-hidden="true">·</span> {report.interviewType}{' '}
              <span aria-hidden="true">·</span> {LEVEL_META[report.difficulty]?.label ?? report.difficulty}{' '}
              <span aria-hidden="true">·</span> {formatDurationWords(report.durationSeconds)}
              {report.usedResume && report.resumeFileName && (
                <>
                  {' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    {report.resumeFileName}
                  </span>
                </>
              )}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-5 border-y border-cyan-400/15 py-5">
              <span className="font-mono text-5xl font-bold text-cyan-300 tabular-nums">
                {formatScore(report.scores.overall)}
              </span>
              <div className="max-w-lg">
                <p className="font-display text-sm font-semibold text-white">
                  Overall Interview Score / 10
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
                  {report.readinessRationale}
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
                  download={INTERVIEW_PDF_FILENAME}
                  className="sm-gradient-bg inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_24px_-6px_rgba(34,211,238,0.55)] transition-all hover:brightness-110"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download {INTERVIEW_PDF_FILENAME} ({formatFileSize(pdfAsset.sizeBytes)})</span>
                </a>
              )}
              <button
                type="button"
                onClick={onNewInterview}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-violet-400/40 bg-violet-500/15 px-4 py-2.5 text-sm font-semibold text-violet-100 transition-colors hover:bg-violet-500/25 cursor-pointer"
              >
                <Briefcase className="h-4 w-4" aria-hidden="true" />
                New Interview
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

        {/* Spoken Feedback Text Card */}
        {report.spokenFeedbackScript && (
          <div className="mt-7 rounded-xl border border-cyan-400/18 bg-[#050919]/75 p-5">
            <p className="font-mono text-xs font-semibold text-cyan-300">
              IQRA&rsquo;s Closing Verdict
            </p>
            <p className="mt-2 text-sm leading-relaxed text-slate-200">
              {report.spokenFeedbackScript}
            </p>
          </div>
        )}
      </section>

      {/* 10-Metric Scorecard */}
      <section id="interview-scores" className="space-y-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">
            10-Metric Interview Scorecard
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Calibrated for {report.jobRole} ({report.experienceLevel} · {LEVEL_META[report.difficulty]?.shortLabel ?? report.difficulty}) from your saved transcript
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {INTERVIEW_SCORE_META.map((metric) => {
            const score = report.scores[metric.key];
            const rationale = report.scoreRationales[metric.key];
            return (
              <div key={metric.key} className="sm-panel rounded-2xl p-5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-white">
                    {metric.label}
                  </h3>
                  <span className="font-mono text-lg font-bold text-cyan-200 tabular-nums shrink-0">
                    {formatScore(score)}
                    <span className="text-[11px] font-normal text-slate-400">/10</span>
                  </span>
                </div>
                <div className="mt-2.5">
                  <GradientProgressBar
                    value={score * 10}
                    heightClass="h-1.5"
                    label={`${metric.label} score`}
                  />
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-300">
                  {rationale}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Strongest & Weakest Responses */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="sm-panel rounded-2xl border-emerald-400/28 p-6">
          <div className="flex items-center gap-2 text-emerald-300">
            <TrendingUp className="h-5 w-5" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold">Strongest Answer</h2>
          </div>
          <p className="mt-3 text-sm font-semibold text-white">
            &ldquo;{report.strongestResponse.question}&rdquo;
          </p>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            {report.strongestResponse.reason}
          </p>
        </div>

        <div className="sm-panel rounded-2xl border-amber-400/28 p-6">
          <div className="flex items-center gap-2 text-amber-300">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold">Answer Needing Most Attention</h2>
          </div>
          <p className="mt-3 text-sm font-semibold text-white">
            &ldquo;{report.weakestResponse.question}&rdquo;
          </p>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            {report.weakestResponse.reason}
          </p>
        </div>
      </section>

      {/* Question-by-Question Evaluation */}
      {report.questionFeedback.length > 0 && (
        <section id="interview-questions" className="sm-panel rounded-2xl p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
                Question-by-Question Feedback
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Original answers alongside professionally elevated sample responses preserving your own ideas.
              </p>
            </div>
            <button
              type="button"
              onClick={expandAllQuestions}
              className="rounded-lg border border-cyan-400/30 bg-slate-900/60 px-3.5 py-2 text-xs font-medium text-cyan-200 transition-colors hover:border-cyan-300/60 cursor-pointer"
            >
              {expandedQuestions.size === report.questionFeedback.length
                ? 'Collapse all'
                : 'Expand all'}
            </button>
          </div>

          <div className="mt-6 space-y-4">
            {report.questionFeedback.map((qf, idx) => {
              const isOpen = expandedQuestions.has(idx);
              return (
                <div
                  key={`${qf.questionNumber}-${idx}`}
                  className="overflow-hidden rounded-xl border border-cyan-400/18 bg-[#050919]/75"
                >
                  <button
                    type="button"
                    onClick={() => toggleQuestion(idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-900/50 cursor-pointer"
                  >
                    <div className="flex items-start gap-3.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-500/20 font-mono text-xs font-bold text-violet-200 tabular-nums">
                        Q{qf.questionNumber || idx + 1}
                      </span>
                      <span className="font-display text-sm font-semibold text-white sm:text-[15px]">
                        {qf.question}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="rounded-md bg-cyan-500/15 px-2.5 py-1 font-mono text-xs font-bold text-cyan-200 tabular-nums">
                        {formatScore(qf.score)}/10
                      </span>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="space-y-4 border-t border-slate-800/80 px-5 py-5 text-sm">
                      <div>
                        <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Your Original Answer
                        </p>
                        <p className="mt-1.5 leading-relaxed text-slate-200">
                          {qf.originalAnswer}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <div className="rounded-lg border border-emerald-400/20 bg-emerald-950/20 p-3.5">
                          <p className="text-xs font-semibold text-emerald-300">What was good</p>
                          <p className="mt-1 text-xs leading-relaxed text-slate-200">
                            {qf.whatWasGood}
                          </p>
                        </div>
                        <div className="rounded-lg border border-amber-400/20 bg-amber-950/20 p-3.5">
                          <p className="text-xs font-semibold text-amber-300">What was missing</p>
                          <p className="mt-1 text-xs leading-relaxed text-slate-200">
                            {qf.whatWasMissing}
                          </p>
                        </div>
                        <div className="rounded-lg border border-cyan-400/20 bg-cyan-950/20 p-3.5">
                          <p className="text-xs font-semibold text-cyan-300">How to improve</p>
                          <p className="mt-1 text-xs leading-relaxed text-slate-200">
                            {qf.howToImprove}
                          </p>
                        </div>
                      </div>

                      <div className="rounded-lg border border-violet-400/30 bg-violet-950/25 p-4">
                        <p className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-violet-300">
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          Professionally Improved Sample Answer
                        </p>
                        <p className="mt-2 leading-relaxed text-white">
                          {qf.improvedAnswer}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Grammar & Vocabulary Corrections */}
      <section id="interview-mistakes" className="sm-panel rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              Grammar &amp; Vocabulary Corrections
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {report.mistakes.length} exact moment{report.mistakes.length === 1 ? '' : 's'} flagged from your responses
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
            No mistakes flagged in this category.
          </p>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredMistakes.map((item, idx) => (
              <div
                key={`${item.original}-${idx}`}
                className="rounded-xl border border-cyan-400/18 bg-[#050919]/75 p-5"
              >
                <span className="font-mono text-xs font-semibold text-violet-300">
                  {item.category} · {item.ruleTag}
                </span>
                <p className="mt-2.5 text-sm text-rose-300">
                  <span className="font-medium text-rose-400">You said: </span>&ldquo;{item.original}&rdquo;
                </p>
                <p className="mt-1.5 text-sm font-medium text-emerald-300">
                  <span className="text-emerald-400">Better: </span>&ldquo;{item.corrected}&rdquo;
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">{item.explanation}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Personalised Recommendations */}
      {report.recommendations.length > 0 && (
        <section className="sm-panel-soft rounded-2xl p-6 sm:p-8">
          <h2 className="font-display text-xl font-bold text-white">
            Personalised Recommendations
          </h2>
          <ol className="mt-4 space-y-3 text-sm leading-relaxed text-slate-200">
            {report.recommendations.map((rec, i) => (
              <li key={`${rec}-${i}`} className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-cyan-500/18 font-mono text-xs font-bold text-cyan-300 tabular-nums">
                  {i + 1}
                </span>
                <span>{rec}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Complete Interview Transcript */}
      <section id="interview-transcript" className="sm-panel rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-cyan-400/15 pb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              Complete Interview Transcript
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {report.transcript.length} recorded turns · {report.candidateWordCount} words spoken by you
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyTranscript()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/60 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-cyan-200 cursor-pointer"
          >
            {copiedTranscript ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedTranscript ? 'Copied' : 'Copy Transcript'}
          </button>
        </div>

        <div className="mt-5 max-h-[480px] space-y-4 overflow-y-auto pr-2 text-sm leading-relaxed">
          {report.transcript.map((turn) => {
            const isIqra = turn.speaker === 'IQRA';
            return (
              <div
                key={turn.id}
                className={`rounded-xl border px-4 py-3 ${
                  isIqra
                    ? 'border-violet-400/20 bg-violet-950/18'
                    : 'border-cyan-400/18 bg-[#050919]/80'
                }`}
              >
                <span
                  className={`font-mono text-xs font-semibold ${
                    isIqra ? 'text-violet-300' : 'text-cyan-300'
                  }`}
                >
                  {isIqra ? 'IQRA' : candidateLabel} · {formatClock(turn.timestampSeconds)}
                </span>
                <p className="mt-1 text-slate-200">{turn.text}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

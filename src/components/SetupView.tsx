import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, ArrowLeft, Loader2, PhoneCall, X } from 'lucide-react';
import type { DurationOption, JudgementLevel, SessionConfig } from '../types';
import { DURATION_OPTIONS, LEVEL_META } from '../types';
import { MentorAvatar } from './MentorAvatar';

interface SetupViewProps {
  config: SessionConfig;
  onChangeConfig: (next: SessionConfig) => void;
  onSubmitStart: (config: SessionConfig) => void;
  onBack: () => void;
  isRequestingMic: boolean;
  bannerError: string | null;
  onDismissError: () => void;
  topicInputRef: React.RefObject<HTMLInputElement | null>;
}

const SAMPLE_TOPICS = [
  'Why public transport shapes modern cities',
  'The role of daily reading in clear thinking',
  'How remote work changed team collaboration',
  'Renewable energy and sustainable growth',
];

const PROCESS_STEPS = [
  {
    num: '01',
    title: 'Set your brief',
    body: 'Enter what you will speak about, pick a timer from 1 to 15 minutes, and choose your evaluation standard.',
  },
  {
    num: '02',
    title: 'Speak uninterrupted',
    body: 'After a calm 10-second countdown, IQRA listens quietly without cutting you off — even if you run into overtime.',
  },
  {
    num: '03',
    title: 'Hear your mentor',
    body: 'Receive honest scores out of 10 and spoken feedback delivered in a warm, natural Indian female English voice.',
  },
  {
    num: '04',
    title: 'Compare and save',
    body: 'Play back both your exact raw transcript and polished rewrite, ask follow-up questions, and download the PDF report.',
  },
];

const RUBRIC_CRITERIA: Array<{
  name: string;
  Beginner: string;
  Intermediate: string;
  Professional: string;
}> = [
  {
    name: 'Grammar',
    Beginner: 'Basic sentence structure, core present/past tenses, and subject-verb agreement so ideas stay clear.',
    Intermediate: 'Consistent tense control, accurate prepositions and articles, and reliable complex sentences.',
    Professional: 'Near-error-free syntax, subtle modifiers, conditional precision, and tight parallel phrasing.',
  },
  {
    name: 'Fluency',
    Beginner: 'Steady willingness to keep speaking without freezing on small mistakes or brief pauses.',
    Intermediate: 'Smooth transitions between ideas, natural pace, and restrained use of fillers like "um" or "actually".',
    Professional: 'Commanding cadence, purposeful pauses for emphasis, and seamless pacing within target time.',
  },
  {
    name: 'Vocabulary',
    Beginner: 'Everyday, accurate words suited to the topic with clear meaning even when simple.',
    Intermediate: 'Varied phrasing, fewer repeated words, and natural collocations fitting a spoken talk.',
    Professional: 'Exact, economical diction, persuasive framing, and domain-appropriate expression without jargon.',
  },
  {
    name: 'Confidence',
    Beginner: 'Audible voice, composed openings and endings, and willingness to finish each thought.',
    Intermediate: 'Assured tone, clear articulation, steady vocal energy, and poised recovery after hesitation.',
    Professional: 'Executive presence, vocal authority, clear conviction, and engaging audience-ready delivery.',
  },
];

export function SetupView({
  config,
  onChangeConfig,
  onSubmitStart,
  onBack,
  isRequestingMic,
  bannerError,
  onDismissError,
  topicInputRef,
}: SetupViewProps) {
  const [topicError, setTopicError] = useState<string | null>(null);
  const [rubricLevel, setRubricLevel] = useState<JudgementLevel>(config.level);
  const localFormRef = useRef<HTMLFormElement | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = config.topic.trim();
    if (!trimmed) {
      setTopicError('Please enter your presentation topic before calling IQRA.');
      topicInputRef.current?.focus();
      return;
    }
    setTopicError(null);
    onSubmitStart({ ...config, topic: trimmed });
  };

  const handlePickLevel = (level: JudgementLevel) => {
    onChangeConfig({ ...config, level });
    setRubricLevel(level);
  };

  const handlePickDuration = (durationMinutes: DurationOption) => {
    onChangeConfig({ ...config, durationMinutes });
  };

  const activeLevelMeta = LEVEL_META[config.level];

  return (
    <div>
      <section
        id="studio"
        className="mx-auto max-w-[1200px] px-4 pt-8 pb-16 sm:px-6 sm:pt-12 sm:pb-24 lg:px-8"
      >
        <button
          type="button"
          onClick={onBack}
          className="mb-6 inline-flex min-h-[38px] items-center gap-2 text-sm font-medium text-slate-300 transition-colors hover:text-cyan-300 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to options
        </button>

        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col items-center justify-center px-2 py-6 text-center lg:col-span-5 lg:py-8">
            <MentorAvatar mood={isRequestingMic ? 'analyzing' : 'idle'} size="xl" variant="presentation" />
            <div className="mt-6 space-y-1.5">
              <p className="font-display text-xl font-bold text-white">IQRA</p>
              <p className="text-sm text-cyan-200/80">
                English Presentation Mentor <span aria-hidden="true">·</span> Indian English
              </p>
            </div>
            <p className="mt-5 max-w-xs text-xs leading-relaxed text-slate-300">
              Ready for a {config.durationMinutes}-minute {activeLevelMeta.label} session. Listens silently until you finish.
            </p>
          </div>

          <div className="sm-panel flex flex-col justify-center rounded-2xl p-6 sm:p-8 lg:col-span-7 lg:p-10">
            <h1 className="font-display max-w-xl text-balance text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-[3.1rem] lg:leading-[1.08]">
              Present with clarity.{' '}
              <span className="sm-gradient-text">Hear how a professor listens.</span>
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300">
              Set your topic, timer, and evaluation level. IQRA listens without interrupting, scores four core skills, and speaks personalized feedback in natural Indian English.
            </p>

            {bannerError && (
              <div
                role="alert"
                className="mt-6 flex items-start justify-between gap-3 rounded-xl border border-rose-400/35 bg-rose-950/55 px-4 py-3.5 text-sm text-rose-100"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
                  <p className="leading-relaxed">{bannerError}</p>
                </div>
                <button
                  type="button"
                  onClick={onDismissError}
                  aria-label="Dismiss error"
                  className="rounded-md p-1 text-rose-200 transition-colors hover:bg-rose-900/60 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            <form
              ref={localFormRef}
              onSubmit={handleSubmit}
              noValidate
              className="mt-8 space-y-6 border-t border-cyan-400/15 pt-7"
            >
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <label
                    htmlFor="presentation-topic"
                    className="block text-sm font-semibold text-white"
                  >
                    1. Presentation topic
                  </label>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {config.topic.length}/200
                  </span>
                </div>
                <input
                  ref={topicInputRef}
                  id="presentation-topic"
                  type="text"
                  maxLength={200}
                  value={config.topic}
                  onChange={(e) => {
                    onChangeConfig({ ...config, topic: e.target.value });
                    if (topicError) setTopicError(null);
                  }}
                  placeholder="What will you speak about?"
                  aria-invalid={Boolean(topicError)}
                  aria-describedby={topicError ? 'topic-error' : 'topic-hint'}
                  className={`mt-2 block w-full rounded-xl border bg-[#050919]/85 px-4 py-3 text-base text-white placeholder:text-slate-500 transition-colors focus:outline-none focus:ring-2 focus:ring-cyan-400/30 ${
                    topicError
                      ? 'border-rose-400 focus:border-rose-400'
                      : 'border-cyan-400/20 hover:border-cyan-400/40 focus:border-cyan-300'
                  }`}
                />
                {topicError ? (
                  <p id="topic-error" role="alert" className="mt-2 text-xs font-medium text-rose-300">
                    {topicError}
                  </p>
                ) : (
                  <div id="topic-hint" className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    <span>Ideas:</span>
                    {SAMPLE_TOPICS.map((sample, idx) => (
                      <span key={sample} className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            onChangeConfig({ ...config, topic: sample });
                            setTopicError(null);
                          }}
                          className="text-left text-slate-300 underline decoration-cyan-400/30 underline-offset-4 transition-colors hover:text-cyan-300 hover:decoration-cyan-300 cursor-pointer"
                        >
                          {sample}
                        </button>
                        {idx < SAMPLE_TOPICS.length - 1 && (
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <span className="block text-sm font-semibold text-white">
                  2. Presentation timer
                </span>
                <div
                  role="radiogroup"
                  aria-label="Presentation duration"
                  className="mt-2 grid grid-cols-5 gap-1.5 rounded-xl border border-cyan-400/15 bg-[#050919]/80 p-1"
                >
                  {DURATION_OPTIONS.map((mins) => {
                    const selected = config.durationMinutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => handlePickDuration(mins)}
                        className={`min-h-[42px] rounded-lg px-2 py-2 text-sm font-medium tabular-nums transition-all whitespace-nowrap cursor-pointer ${
                          selected
                            ? 'bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-300/50 shadow-[0_0_16px_-4px_rgba(34,211,238,0.45)]'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {mins} min
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-slate-400">
                  If you are still speaking when the timer finishes, recording continues into overtime without interrupting you.
                </p>
              </div>

              <div>
                <span className="block text-sm font-semibold text-white">
                  3. Level of judgement
                </span>
                <div
                  role="radiogroup"
                  aria-label="Level of judgement"
                  className="mt-2 grid grid-cols-1 gap-1.5 rounded-xl border border-cyan-400/15 bg-[#050919]/80 p-1 sm:grid-cols-3"
                >
                  {(['Beginner', 'Intermediate', 'Professional'] as JudgementLevel[]).map((lvl) => {
                    const selected = config.level === lvl;
                    const meta = LEVEL_META[lvl];
                    return (
                      <button
                        key={lvl}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => handlePickLevel(lvl)}
                        className={`min-h-[42px] rounded-lg px-3 py-2 text-sm font-medium transition-all whitespace-nowrap cursor-pointer ${
                          selected
                            ? 'bg-violet-500/25 text-white ring-1 ring-violet-300/50 shadow-[0_0_16px_-4px_rgba(139,92,246,0.5)]'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-slate-400">{activeLevelMeta.summary}</p>
              </div>

              <div className="flex flex-wrap items-center gap-5 border-t border-cyan-400/15 pt-7">
                <button
                  type="submit"
                  disabled={isRequestingMic}
                  className="group inline-flex items-center gap-5 rounded-full py-1 pr-6 pl-1 text-left transition-transform duration-200 hover:scale-[1.01] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-400 disabled:cursor-wait disabled:opacity-75 cursor-pointer"
                >
                  <span className="relative flex h-20 w-20 shrink-0 items-center justify-center sm:h-[88px] sm:w-[88px]">
                    {!isRequestingMic && (
                      <span
                        aria-hidden="true"
                        className="sm-gradient-bg animate-sm-pulse-ring absolute inset-0 rounded-full opacity-55"
                      />
                    )}
                    <span className="sm-gradient-bg sm-call-shadow relative flex h-full w-full items-center justify-center rounded-full text-white transition-all duration-200 group-hover:scale-105 group-hover:brightness-110 group-active:scale-95">
                      {isRequestingMic ? (
                        <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
                      ) : (
                        <PhoneCall className="h-8 w-8" aria-hidden="true" />
                      )}
                    </span>
                  </span>

                  <span className="flex flex-col">
                    <span className="font-display text-lg font-bold tracking-tight text-white sm:text-xl whitespace-nowrap">
                      {isRequestingMic ? 'Connecting microphone...' : 'Start Presentation'}
                    </span>
                    <span className="mt-0.5 text-sm text-cyan-200/75">
                      {isRequestingMic
                        ? 'Please allow microphone access when prompted'
                        : 'Call IQRA · 10-second countdown begins'}
                    </span>
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      <section id="process" className="border-t border-cyan-400/15 bg-[#040714]/55 py-16 backdrop-blur-[2px] sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              How every session works
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300 sm:text-base">
              Designed to mirror a real one-on-one session with an English speaking coach — quiet while you present, thorough once you finish.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {PROCESS_STEPS.map((step) => (
              <div key={step.num} className="sm-panel-soft rounded-xl p-6">
                <p className="font-mono text-xs font-medium text-cyan-300 tabular-nums">
                  {step.num}.
                </p>
                <h3 className="mt-2 font-display text-base font-semibold text-white">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="rubric" className="border-t border-cyan-400/15 py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-xl">
              <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Four-dimension rubric
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-300 sm:text-base">
                Every score out of 10 reflects strictly what you actually say, calibrated to your selected standard.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-cyan-400/15 bg-[#050919]/80 p-1 self-start sm:self-auto">
              {(['Beginner', 'Intermediate', 'Professional'] as JudgementLevel[]).map((lvl) => {
                const active = rubricLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setRubricLevel(lvl)}
                    className={`min-h-[38px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-300/45'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {LEVEL_META[lvl].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {RUBRIC_CRITERIA.map((criterion) => (
              <div
                key={criterion.name}
                className="sm-panel flex flex-col justify-between rounded-xl p-6"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-white">
                      {criterion.name}
                    </h3>
                    <span className="font-mono text-xs text-cyan-300/80 tabular-nums">/ 10</span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-slate-300">
                    {criterion[rubricLevel]}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-5 text-xs text-slate-400">
            English stays the primary language throughout. If anything in your report feels unclear, ask IQRA for a brief explanation in Hindi or Hinglish.
          </p>
        </div>
      </section>

      <footer className="border-t border-cyan-400/15 bg-[#050816]/85 py-8 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-2 px-4 text-xs text-slate-400 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p className="text-slate-300">SunoMitra · Mentored by IQRA (AI English Mentor)</p>
          <p>Only your recorded speech is evaluated. Audio is never stored permanently on the server.</p>
        </div>
      </footer>
    </div>
  );
}

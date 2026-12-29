import { useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, ArrowLeft, Loader2, PhoneCall, X } from 'lucide-react';
import type { JudgementLevel, LiveCallConfig } from '../types';
import { LEVEL_META } from '../types';
import { MentorAvatar } from './MentorAvatar';

interface LiveCallSetupProps {
  config: LiveCallConfig;
  onChangeConfig: (next: LiveCallConfig) => void;
  onStartCall: (config: LiveCallConfig) => void;
  onBack: () => void;
  isConnecting: boolean;
  bannerError: string | null;
  onDismissError: () => void;
  topicInputRef: React.RefObject<HTMLInputElement | null>;
}

const CALL_TOPICS = [
  'Artificial Intelligence',
  'Business and Entrepreneurship',
  'Coronavirus',
  'Technology',
  'Personal Development',
  'Daily Life',
  'Current Affairs',
];

export function LiveCallSetup({
  config,
  onChangeConfig,
  onStartCall,
  onBack,
  isConnecting,
  bannerError,
  onDismissError,
  topicInputRef,
}: LiveCallSetupProps) {
  const [topicError, setTopicError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = config.topic.trim();
    if (!trimmed) {
      setTopicError('Please enter a topic you would like to discuss with IQRA.');
      topicInputRef.current?.focus();
      return;
    }
    setTopicError(null);
    onStartCall({ ...config, topic: trimmed });
  };

  return (
    <section className="mx-auto max-w-[1140px] px-4 pt-8 pb-20 sm:px-6 sm:pt-12 lg:px-8">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex min-h-[38px] items-center gap-2 text-sm font-medium text-slate-300 transition-colors hover:text-cyan-300 cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to options
      </button>

      <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="flex flex-col items-center justify-center px-2 py-4 text-center lg:col-span-5">
          <MentorAvatar mood={isConnecting ? 'analyzing' : 'ready'} size="xl" variant="call" />
          <div className="mt-6 space-y-1.5">
            <p className="font-display text-xl font-bold text-white">IQRA</p>
            <p className="text-sm text-emerald-300/90">
              Live English Mentor <span aria-hidden="true">·</span> Indian English
            </p>
          </div>
          <p className="mt-4 max-w-xs text-xs leading-relaxed text-slate-300">
            No timer. Speak freely, ask questions even in Hindi, and get gentle real-time corrections as you talk.
          </p>
        </div>

        <div className="sm-panel flex flex-col justify-center rounded-2xl border-emerald-400/25 p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <h1 className="font-display text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl">
            What would you like to <span className="text-emerald-300">talk about today?</span>
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Enter any topic and tap the green Call button. Your phone will ring briefly, then IQRA will greet you for a natural one-to-one English conversation.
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

          <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-6 border-t border-emerald-400/15 pt-7">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <label htmlFor="live-call-topic" className="block text-sm font-semibold text-white">
                  Conversation topic
                </label>
                <span className="text-xs text-slate-400 tabular-nums">
                  {config.topic.length}/200
                </span>
              </div>
              <input
                ref={topicInputRef}
                id="live-call-topic"
                type="text"
                maxLength={200}
                value={config.topic}
                onChange={(e) => {
                  onChangeConfig({ ...config, topic: e.target.value });
                  if (topicError) setTopicError(null);
                }}
                placeholder="e.g., Artificial Intelligence, Business, Daily Life..."
                aria-invalid={Boolean(topicError)}
                aria-describedby={topicError ? 'call-topic-error' : 'call-topic-hint'}
                className={`mt-2 block w-full rounded-xl border bg-[#050919]/85 px-4 py-3.5 text-base text-white placeholder:text-slate-500 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-400/30 ${
                  topicError
                    ? 'border-rose-400 focus:border-rose-400'
                    : 'border-emerald-400/25 hover:border-emerald-400/45 focus:border-emerald-300'
                }`}
              />
              {topicError ? (
                <p id="call-topic-error" role="alert" className="mt-2 text-xs font-medium text-rose-300">
                  {topicError}
                </p>
              ) : (
                <div id="call-topic-hint" className="mt-3 flex flex-wrap items-center gap-2">
                  {CALL_TOPICS.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        onChangeConfig({ ...config, topic: sample });
                        setTopicError(null);
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                        config.topic === sample
                          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                          : 'border-slate-700/80 bg-slate-900/50 text-slate-300 hover:border-emerald-400/40 hover:text-emerald-200'
                      }`}
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <span className="block text-sm font-semibold text-white">
                Evaluation standard for post-call report
              </span>
              <div
                role="radiogroup"
                aria-label="Evaluation standard"
                className="mt-2 grid grid-cols-1 gap-1.5 rounded-xl border border-cyan-400/15 bg-[#050919]/80 p-1 sm:grid-cols-3"
              >
                {(['Beginner', 'Intermediate', 'Professional'] as JudgementLevel[]).map((lvl) => {
                  const selected = config.level === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onChangeConfig({ ...config, level: lvl })}
                      className={`min-h-[42px] rounded-lg px-3 py-2 text-sm font-medium transition-all whitespace-nowrap cursor-pointer ${
                        selected
                          ? 'bg-emerald-500/22 text-emerald-100 ring-1 ring-emerald-300/50 shadow-[0_0_16px_-4px_rgba(34,197,94,0.4)]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {LEVEL_META[lvl].label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-slate-400">{LEVEL_META[config.level].summary}</p>
            </div>

            <div className="flex flex-wrap items-center gap-5 border-t border-emerald-400/15 pt-7">
              <button
                type="submit"
                disabled={isConnecting}
                className="group inline-flex items-center gap-5 rounded-full py-1 pr-6 pl-1 text-left transition-transform duration-200 hover:scale-[1.01] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400 disabled:cursor-wait disabled:opacity-80 cursor-pointer"
              >
                <span className="relative flex h-24 w-24 shrink-0 items-center justify-center">
                  {!isConnecting && (
                    <span
                      aria-hidden="true"
                      className="sm-green-call-bg animate-sm-pulse-ring absolute inset-0 rounded-full opacity-55"
                    />
                  )}
                  <span className="sm-green-call-bg sm-green-call-shadow relative flex h-full w-full items-center justify-center rounded-full text-white transition-all duration-200 group-hover:scale-105 group-hover:brightness-110 group-active:scale-95">
                    {isConnecting ? (
                      <Loader2 className="h-9 w-9 animate-spin" aria-hidden="true" />
                    ) : (
                      <PhoneCall className="h-9 w-9" aria-hidden="true" />
                    )}
                  </span>
                </span>

                <span className="flex flex-col">
                  <span className="font-display text-xl font-bold tracking-tight text-white">
                    {isConnecting ? 'Preparing microphone...' : 'CALL IQRA'}
                  </span>
                  <span className="mt-0.5 text-sm text-emerald-200/80">
                    {isConnecting
                      ? 'Please allow microphone access when prompted'
                      : 'No timer · Talk freely until you tap End Call'}
                  </span>
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}

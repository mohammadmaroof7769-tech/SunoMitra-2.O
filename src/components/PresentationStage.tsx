import { useState } from 'react';
import { Captions, Clock, Mic, Square } from 'lucide-react';
import type { SessionConfig } from '../types';
import { LEVEL_META } from '../types';
import { formatClock } from '../utils/audio';
import { GradientProgressBar } from './GradientProgressBar';
import { LiveWaveform } from './LiveWaveform';
import { MentorAvatar } from './MentorAvatar';

interface PresentationStageProps {
  config: SessionConfig;
  elapsedSeconds: number;
  analyser: AnalyserNode | null;
  getMicLevel: () => number;
  hasSpoken: boolean;
  silentSeconds: number;
  liveFinalTranscript: string;
  liveInterimTranscript: string;
  liveCaptionNote: string | null;
  onStop: () => void;
  onCancel: () => void;
}

export function PresentationStage({
  config,
  elapsedSeconds,
  analyser,
  getMicLevel,
  hasSpoken,
  silentSeconds,
  liveFinalTranscript,
  liveInterimTranscript,
  liveCaptionNote,
  onStop,
  onCancel,
}: PresentationStageProps) {
  const [showCaptions, setShowCaptions] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const targetSeconds = config.durationMinutes * 60;
  const isOvertime = elapsedSeconds >= targetSeconds;
  const remainingSeconds = Math.max(0, targetSeconds - elapsedSeconds);
  const overtimeSeconds = Math.max(0, elapsedSeconds - targetSeconds);
  const progressPct = Math.min(100, (elapsedSeconds / targetSeconds) * 100);
  const showOvertimePauseHint = isOvertime && hasSpoken && silentSeconds >= 8;

  const captionText = `${liveFinalTranscript} ${liveInterimTranscript}`.trim();

  return (
    <section className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-[820px] flex-col items-center justify-center px-4 py-10 text-center sm:px-6 sm:py-14">
      <div className="sm-panel animate-sm-fade-up w-full rounded-2xl px-6 py-10 sm:px-10 sm:py-12">
        <p className="text-xs font-medium text-cyan-300/85">
          {LEVEL_META[config.level].label} <span aria-hidden="true">·</span> Target{' '}
          {formatClock(targetSeconds)}
        </p>
        <h1 className="mx-auto mt-2 max-w-2xl font-display text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {config.topic}
        </h1>

        <div className="mt-7 flex justify-center">
          <MentorAvatar mood="listening" size="lg" variant="presentation" getLevel={getMicLevel} />
        </div>

        <div className="mt-3 flex items-center justify-center gap-2 text-sm font-medium">
          {isOvertime ? (
            <>
              <Clock className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span className="text-amber-300">
                Target time reached · Overtime (still listening)
              </span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4 text-rose-400" aria-hidden="true" />
              <span className="text-slate-200">
                Recording · Listening without interruption
              </span>
            </>
          )}
        </div>

        <div className="mt-6">
          <p
            aria-live="off"
            className={`font-mono text-6xl font-semibold tracking-tight tabular-nums sm:text-7xl ${
              isOvertime
                ? 'text-amber-300 drop-shadow-[0_0_24px_rgba(251,191,36,0.35)]'
                : 'text-white drop-shadow-[0_0_24px_rgba(34,211,238,0.28)]'
            }`}
          >
            {isOvertime ? `+${formatClock(overtimeSeconds)}` : formatClock(remainingSeconds)}
          </p>
          <div className="mx-auto mt-4 max-w-md">
            <GradientProgressBar
              value={progressPct}
              tone={isOvertime ? 'overtime' : 'brand'}
              heightClass="h-1.5"
              label="Presentation time progress"
            />
            <div className="mt-2 flex items-center justify-between text-xs text-slate-400 tabular-nums">
              <span>Elapsed {formatClock(elapsedSeconds)}</span>
              <span>{isOvertime ? 'Finish at your pace' : `${formatClock(targetSeconds)} target`}</span>
            </div>
          </div>
        </div>

        <div className="mx-auto mt-8 max-w-xl">
          <LiveWaveform analyser={analyser} active overtime={isOvertime} />
        </div>

        {showOvertimePauseHint && (
          <p className="mx-auto mt-3 max-w-md text-sm text-amber-200">
            It sounds like you have paused. Whenever you are ready, press Stop to hear IQRA&apos;s feedback.
          </p>
        )}

        <div className="mt-9 flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={onStop}
            className="group inline-flex items-center gap-4 rounded-full border border-rose-400/35 bg-rose-500/12 py-2 pr-6 pl-2 transition-colors hover:border-rose-400/60 hover:bg-rose-500/20 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rose-400 cursor-pointer"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-600 text-white shadow-[0_0_28px_-4px_rgba(244,63,94,0.65)] transition-transform duration-150 group-hover:scale-105 group-active:scale-95">
              <Square className="h-5 w-5 fill-current" aria-hidden="true" />
            </span>
            <span className="text-left">
              <span className="block font-display text-base font-bold text-white whitespace-nowrap">
                Stop &amp; Evaluate
              </span>
              <span className="block text-xs text-rose-100/80 whitespace-nowrap">
                Finish and receive voice feedback
              </span>
            </span>
          </button>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-5 text-xs text-slate-400">
            <button
              type="button"
              onClick={() => setShowCaptions((prev) => !prev)}
              aria-expanded={showCaptions}
              className="inline-flex min-h-[36px] items-center gap-1.5 font-medium text-slate-300 transition-colors hover:text-cyan-300 cursor-pointer"
            >
              <Captions className="h-4 w-4" aria-hidden="true" />
              {showCaptions ? 'Hide live captions' : 'Show live captions'}
            </button>

            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>

            {!confirmCancel ? (
              <button
                type="button"
                onClick={() => setConfirmCancel(true)}
                className="min-h-[36px] font-medium text-slate-400 transition-colors hover:text-rose-400 cursor-pointer"
              >
                Discard session
              </button>
            ) : (
              <span className="inline-flex items-center gap-2">
                <span className="text-rose-300 font-medium">Discard recording?</span>
                <button
                  type="button"
                  onClick={onCancel}
                  className="font-semibold text-rose-300 underline underline-offset-4 hover:text-rose-200 cursor-pointer"
                >
                  Yes, discard
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCancel(false)}
                  className="font-medium text-slate-300 hover:text-white cursor-pointer"
                >
                  Keep going
                </button>
              </span>
            )}
          </div>
        </div>

        {showCaptions && (
          <div className="mx-auto mt-6 max-w-xl rounded-xl border border-cyan-400/20 bg-slate-950/70 px-5 py-4 text-left">
            <p className="text-xs font-medium text-cyan-300/80">
              Live captions preview (exact verbatim transcription runs when you press Stop)
            </p>
            {captionText ? (
              <p className="mt-2 max-h-28 overflow-y-auto text-sm leading-relaxed text-slate-100">
                <span>{liveFinalTranscript}</span>
                {liveInterimTranscript && (
                  <span className="text-slate-400 italic">
                    {liveFinalTranscript ? ' ' : ''}
                    {liveInterimTranscript}
                  </span>
                )}
              </p>
            ) : (
              <p className="mt-2 text-sm text-slate-400">
                {liveCaptionNote || 'Listening for your opening words...'}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

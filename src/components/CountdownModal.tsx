import { useEffect, useId, useRef, useState } from 'react';
import { Mic, Play, X } from 'lucide-react';
import type { SessionConfig } from '../types';
import { LEVEL_META } from '../types';
import { GradientProgressBar } from './GradientProgressBar';
import { MentorAvatar } from './MentorAvatar';

interface CountdownModalProps {
  config: SessionConfig;
  getMicLevel: () => number;
  onComplete: () => void;
  onCancel: () => void;
  secondsTotal?: number;
}

const RADIUS = 68;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function CountdownModal({
  config,
  getMicLevel,
  onComplete,
  onCancel,
  secondsTotal = 10,
}: CountdownModalProps) {
  const gradId = useId();
  const [remainingMs, setRemainingMs] = useState(secondsTotal * 1000);
  const [micLevelPct, setMicLevelPct] = useState(0);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  const getMicLevelRef = useRef(getMicLevel);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    getMicLevelRef.current = getMicLevel;
  }, [getMicLevel]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  useEffect(() => {
    const startTime = performance.now();
    const totalMs = secondsTotal * 1000;
    let rafId = 0;
    let lastLevelTick = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const left = Math.max(0, totalMs - elapsed);
      setRemainingMs(left);

      if (now - lastLevelTick > 60) {
        lastLevelTick = now;
        const level = Math.max(0, Math.min(1, getMicLevelRef.current()));
        setMicLevelPct(Math.round(level * 100));
      }

      if (left <= 0) {
        if (!completedRef.current) {
          completedRef.current = true;
          onCompleteRef.current();
        }
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [secondsTotal]);

  const handleSkip = () => {
    if (!completedRef.current) {
      completedRef.current = true;
      onComplete();
    }
  };

  const displaySeconds = Math.max(1, Math.ceil(remainingMs / 1000));
  const fractionLeft = remainingMs / (secondsTotal * 1000);
  const strokeDashoffset = CIRCUMFERENCE * (1 - fractionLeft);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="countdown-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#02040c]/75 px-4 py-6 backdrop-blur-md"
    >
      <div className="sm-panel animate-sm-fade-up relative w-full max-w-md rounded-2xl p-7 text-center sm:p-9">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel countdown"
          className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-800/80 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="flex justify-center">
          <MentorAvatar mood="ready" size="sm" variant="presentation" />
        </div>

        <h2
          id="countdown-heading"
          className="mt-4 font-display text-2xl font-bold tracking-tight text-white"
        >
          ARE YOU READY?
        </h2>
        <p className="mt-1.5 text-sm text-slate-300">
          Take a steady breath. Recording starts automatically at zero.
        </p>

        <div className="relative mx-auto my-7 flex h-44 w-44 items-center justify-center">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 160 160" aria-hidden="true">
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#a78bfa" />
                <stop offset="55%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#22d3ee" />
              </linearGradient>
            </defs>
            <circle cx="80" cy="80" r={RADIUS} fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="7" />
            <circle
              cx="80"
              cy="80"
              r={RADIUS}
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={strokeDashoffset}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              key={displaySeconds}
              className="animate-sm-count-pop font-mono text-6xl font-semibold text-white tabular-nums"
              aria-live="polite"
            >
              {displaySeconds}
            </span>
            <span className="mt-0.5 text-xs text-cyan-300/80">seconds</span>
          </div>
        </div>

        <div className="border-t border-cyan-400/15 pt-4 text-left">
          <p className="truncate font-display text-sm font-semibold text-white text-center">
            {config.topic}
          </p>
          <p className="mt-1 text-center text-xs text-slate-400">
            {config.durationMinutes} min <span aria-hidden="true">·</span>{' '}
            {LEVEL_META[config.level].label} <span aria-hidden="true">·</span> Uninterrupted listening
          </p>

          <div className="mt-4 flex items-center gap-3">
            <Mic className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
            <GradientProgressBar
              value={Math.max(6, micLevelPct)}
              heightClass="h-1.5"
              label="Microphone input level"
            />
            <span className="text-xs text-slate-300 whitespace-nowrap">Mic ready</span>
          </div>
        </div>

        <div className="mt-7 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900/60 px-5 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSkip}
            className="sm-gradient-bg inline-flex min-h-[42px] items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold text-white shadow-[0_0_24px_-6px_rgba(34,211,238,0.6)] transition-all hover:brightness-110 whitespace-nowrap cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            Start Now
          </button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { formatClock, formatDurationWords } from '../utils/audio';
import { MentorAvatar } from './MentorAvatar';

interface AnalyzingViewProps {
  topic: string;
  levelLabel: string;
  recordedSeconds: number;
  mode?: 'presentation' | 'call' | 'interview';
}

const PRESENTATION_STAGES = [
  { label: 'Transcribing your exact spoken words verbatim', afterSec: 0 },
  { label: 'Evaluating grammar, fluency, vocabulary, and confidence', afterSec: 4 },
  { label: 'Preparing your polished transcript and spoken review', afterSec: 9 },
  { label: 'Compiling your downloadable PDF report', afterSec: 15 },
];

const CALL_STAGES = [
  { label: 'Reviewing your complete conversation with IQRA', afterSec: 0 },
  { label: 'Scoring grammar, fluency, vocabulary, and confidence', afterSec: 3 },
  { label: 'Building your corrected dialogue and vocabulary upgrades', afterSec: 7 },
  { label: 'Preparing IQRA_Live_Call_Report.pdf for download', afterSec: 12 },
];

const INTERVIEW_STAGES = [
  { label: 'Reading your complete saved interview transcript', afterSec: 0 },
  { label: 'Scoring all 10 communication and role-readiness metrics', afterSec: 4 },
  { label: 'Crafting question-by-question feedback and sample answers', afterSec: 9 },
  { label: 'Preparing IQRA_Interview_Report.pdf and spoken review', afterSec: 14 },
];

export function AnalyzingView({
  topic,
  levelLabel,
  recordedSeconds,
  mode = 'presentation',
}: AnalyzingViewProps) {
  const [waitSeconds, setWaitSeconds] = useState(0);
  const STAGES =
    mode === 'interview'
      ? INTERVIEW_STAGES
      : mode === 'call'
        ? CALL_STAGES
        : PRESENTATION_STAGES;

  useEffect(() => {
    const start = Date.now();
    const id = window.setInterval(() => {
      setWaitSeconds(Math.floor((Date.now() - start) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, []);

  let activeIndex = 0;
  for (let i = 0; i < STAGES.length; i++) {
    if (waitSeconds >= STAGES[i].afterSec) activeIndex = i;
  }

  return (
    <section className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-lg flex-col items-center justify-center px-4 py-14 text-center sm:px-6">
      <div className="sm-panel animate-sm-fade-up w-full rounded-2xl px-6 py-10 sm:px-9">
        <div className="flex justify-center">
          <MentorAvatar
            mood="analyzing"
            size="lg"
            variant={mode === 'interview' ? 'interview' : mode === 'call' ? 'call' : 'presentation'}
          />
        </div>

        <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {mode === 'interview'
            ? 'Evaluating your interview'
            : mode === 'call'
              ? 'Reviewing your live call'
              : 'Reviewing your presentation'}
        </h1>
        <p className="mt-2 text-sm text-slate-300">
          {topic} <span aria-hidden="true">·</span> {formatDurationWords(recordedSeconds)}{' '}
          <span aria-hidden="true">·</span> {levelLabel}
        </p>

        <ol className="mx-auto mt-8 max-w-md space-y-3.5 border-y border-cyan-400/18 py-6 text-left">
          {STAGES.map((stage, idx) => {
            const done = idx < activeIndex;
            const active = idx === activeIndex;
            return (
              <li key={stage.label} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                  {done ? (
                    <Check className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                  ) : active ? (
                    <Loader2 className="h-4 w-4 animate-spin text-violet-300" aria-hidden="true" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-slate-600" aria-hidden="true" />
                  )}
                </span>
                <span
                  className={`text-sm leading-snug ${
                    done
                      ? 'text-slate-400'
                      : active
                        ? 'font-medium text-white'
                        : 'text-slate-500'
                  }`}
                >
                  {stage.label}
                </span>
              </li>
            );
          })}
        </ol>

        <p className="mt-5 text-xs text-slate-400 tabular-nums">
          Elapsed {formatClock(waitSeconds)} <span aria-hidden="true">·</span> Evaluating strictly what you spoke
        </p>
      </div>
    </section>
  );
}

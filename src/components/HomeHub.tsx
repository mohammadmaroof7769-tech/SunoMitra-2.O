import { ArrowRight, Briefcase, Mic, PhoneCall } from 'lucide-react';
import { MentorAvatar } from './MentorAvatar';

interface HomeHubProps {
  onSelectPresentation: () => void;
  onSelectLiveCall: () => void;
  onSelectInterview: () => void;
}

export function HomeHub({
  onSelectPresentation,
  onSelectLiveCall,
  onSelectInterview,
}: HomeHubProps) {
  return (
    <div>
      <section className="mx-auto max-w-[1240px] px-4 pt-12 pb-16 sm:px-6 sm:pt-16 sm:pb-24 lg:px-8 lg:pt-20">
        <div className="flex flex-col items-center text-center">
          <MentorAvatar mood="idle" size="xl" />

          <h1 className="mt-7 max-w-3xl font-display text-balance text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-[3.4rem] lg:leading-[1.08]">
            Meet <span className="sm-gradient-text">IQRA</span>, your AI English Mentor
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
            Choose how you want to practice today — deliver a timed presentation, join a free-flowing voice call, or step into a realistic AI job interview to get placement-ready.
          </p>
        </div>

        <div className="mx-auto mt-12 grid max-w-6xl grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 lg:gap-7">
          {/* Option 1: Verbal Presentation with AI */}
          <button
            type="button"
            onClick={onSelectPresentation}
            className="sm-panel group flex flex-col justify-between rounded-2xl p-7 text-left transition-all duration-200 hover:-translate-y-1 hover:border-cyan-300/50 hover:shadow-[0_24px_60px_-20px_rgba(34,211,238,0.28)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-400 sm:p-8 cursor-pointer"
          >
            <div>
              <div className="flex items-center justify-between gap-4">
                <span className="sm-gradient-bg flex h-13 w-13 items-center justify-center rounded-2xl text-white shadow-[0_0_28px_-6px_rgba(34,211,238,0.55)]">
                  <Mic className="h-6 w-6" aria-hidden="true" />
                </span>
                <span className="font-mono text-xs font-medium text-cyan-300/80">
                  Option 01
                </span>
              </div>

              <h2 className="mt-6 font-display text-xl font-bold tracking-tight text-white sm:text-[1.35rem]">
                Verbal Presentation with AI
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                Set your topic, timer, and evaluation level. Speak uninterrupted while IQRA listens silently, then receive scores out of 10, corrections, transcripts, and a PDF report.
              </p>

              <ul className="mt-5 space-y-2 text-sm text-slate-300">
                <li className="flex items-center gap-2.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" aria-hidden="true" />
                  1 to 15 minute timer with overtime tracking
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" aria-hidden="true" />
                  Beginner, Intermediate &amp; Pro rubric
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" aria-hidden="true" />
                  Raw, polished &amp; refined voice playback + PDF
                </li>
              </ul>
            </div>

            <div className="mt-7 flex items-center gap-2 border-t border-cyan-400/15 pt-5 font-display text-sm font-semibold text-cyan-300 transition-colors group-hover:text-cyan-200">
              <span>Start Presentation</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
            </div>
          </button>

          {/* Option 2: Live Call with AI */}
          <button
            type="button"
            onClick={onSelectLiveCall}
            className="sm-panel group relative flex flex-col justify-between overflow-hidden rounded-2xl border-emerald-400/35 p-7 text-left transition-all duration-200 hover:-translate-y-1 hover:border-emerald-300/65 hover:shadow-[0_24px_60px_-20px_rgba(34,197,94,0.32)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400 sm:p-8 cursor-pointer"
          >
            <div>
              <div className="flex items-center justify-between gap-4">
                <span className="sm-green-call-bg flex h-13 w-13 items-center justify-center rounded-2xl text-white shadow-[0_0_28px_-6px_rgba(34,197,94,0.6)]">
                  <PhoneCall className="h-6 w-6" aria-hidden="true" />
                </span>
                <span className="font-mono text-xs font-medium text-emerald-300/85">
                  Option 02
                </span>
              </div>

              <h2 className="mt-6 font-display text-xl font-bold tracking-tight text-white sm:text-[1.35rem]">
                Live Call with IQRA
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                Have a natural, free-flowing voice conversation with IQRA on any topic. No timer — she listens, asks follow-ups, corrects mistakes in real time, and upgrades your vocabulary.
              </p>

              <ul className="mt-5 space-y-2 text-sm text-slate-300">
                <li className="flex items-center gap-2.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
                  Two-way voice call with ringing — no timer
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" aria-hidden="true" />
                  Real-time tips &amp; Hindi / Hinglish support
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" aria-hidden="true" />
                  Conversation report, scores &amp; PDF export
                </li>
              </ul>
            </div>

            <div className="mt-7 flex items-center gap-2 border-t border-emerald-400/18 pt-5 font-display text-sm font-semibold text-emerald-300 transition-colors group-hover:text-emerald-200">
              <span>Call IQRA Now</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
            </div>
          </button>

          {/* Option 3: AI Interview Room (NEW) */}
          <button
            type="button"
            onClick={onSelectInterview}
            className="sm-panel group relative flex flex-col justify-between overflow-hidden rounded-2xl border-violet-400/40 p-7 text-left transition-all duration-200 hover:-translate-y-1 hover:border-blue-300/70 hover:shadow-[0_24px_60px_-20px_rgba(99,102,241,0.38)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-400 sm:p-8 md:col-span-2 lg:col-span-1 cursor-pointer"
          >
            <div>
              <div className="flex items-center justify-between gap-4">
                <span className="flex h-13 w-13 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-600 to-cyan-500 text-white shadow-[0_0_28px_-6px_rgba(129,140,248,0.65)]">
                  <Briefcase className="h-6 w-6" aria-hidden="true" />
                </span>
                <span className="rounded-md bg-violet-500/20 px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wider text-violet-200 ring-1 ring-violet-400/40">
                  NEW
                </span>
              </div>

              <h2 className="mt-6 font-display text-xl font-bold tracking-tight text-white sm:text-[1.35rem]">
                AI Interview Room
              </h2>
              <p className="mt-1.5 text-xs font-semibold tracking-wide text-cyan-300">
                Practise Interviews. Build Confidence. Get Hired.
              </p>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                Experience realistic job interviews with IQRA, improve your answers and become placement-ready.
              </p>

              <ul className="mt-5 space-y-2 text-sm text-slate-300">
                <li className="flex items-center gap-2.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" aria-hidden="true" />
                  10+ job roles, HR, Technical &amp; Behavioural
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" aria-hidden="true" />
                  Optional PDF resume analysis &amp; follow-ups
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" aria-hidden="true" />
                  10-metric scorecard, sample answers &amp; PDF
                </li>
              </ul>
            </div>

            <div className="mt-7 flex items-center gap-2 border-t border-violet-400/20 pt-5 font-display text-sm font-semibold text-violet-200 transition-colors group-hover:text-cyan-200">
              <span>Enter Interview Room</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
            </div>
          </button>
        </div>
      </section>

      <footer className="border-t border-cyan-400/15 bg-[#050816]/85 py-8 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1240px] flex-col items-start justify-between gap-2 px-4 text-xs font-bold text-slate-400 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p className="text-slate-300">
            SunoMitra · Your AI English Mentor · <span className="text-white">DEVELOPED WITH LOVE by MAROOF ❤</span>
          </p>
          <p>Your conversations and resumes stay private and are never stored permanently on the server.</p>
        </div>
      </footer>
    </div>
  );
}

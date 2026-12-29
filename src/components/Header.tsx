import { Download, Home, Plus, Square } from 'lucide-react';
import type { AppStage } from '../types';
import {
  INTERVIEW_PDF_FILENAME,
  LIVE_CALL_PDF_FILENAME,
  PDF_FILENAME,
} from '../utils/pdfReport';

interface HeaderProps {
  stage: AppStage;
  onGoHome: () => void;
  onSelectPresentation: () => void;
  onSelectLiveCall: () => void;
  onSelectInterview: () => void;
  onStopPresentation: () => void;
  onNewSession: () => void;
  pdfUrl: string | null;
}

export function Header({
  stage,
  onGoHome,
  onSelectPresentation,
  onSelectLiveCall,
  onSelectInterview,
  onStopPresentation,
  onNewSession,
  pdfUrl,
}: HeaderProps) {
  const isHome = stage === 'home';
  const isSetup = stage === 'setup';
  const isLiveSetup = stage === 'live-setup';
  const isLiveCall = stage === 'live-call';
  const isInterviewSetup = stage === 'interview-setup';
  const isInterviewRoom = stage === 'interview-room';
  const isReport = stage === 'report';
  const isLiveReport = stage === 'live-report';
  const isInterviewReport = stage === 'interview-report';
  const isPresenting = stage === 'presenting';
  const isBusy =
    stage === 'analyzing' ||
    stage === 'countdown' ||
    stage === 'live-analyzing' ||
    stage === 'interview-analyzing';
  const downloadFilename = isInterviewReport
    ? INTERVIEW_PDF_FILENAME
    : isLiveReport
      ? LIVE_CALL_PDF_FILENAME
      : PDF_FILENAME;

  return (
    <header className="sticky top-0 z-30 border-b border-cyan-400/18 bg-[#050816]/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onGoHome}
          disabled={isBusy || isLiveCall || isPresenting || isInterviewRoom}
          className="font-display text-xl font-bold tracking-tight text-white transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-400 disabled:cursor-default disabled:opacity-75 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Suno<span className="sm-gradient-text">Mitra</span>
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
        >
          {isHome && (
            <>
              <button
                type="button"
                onClick={onSelectPresentation}
                className="py-1 transition-colors hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Verbal Presentation
              </button>
              <button
                type="button"
                onClick={onSelectLiveCall}
                className="py-1 transition-colors hover:text-emerald-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Live Call with IQRA
              </button>
              <button
                type="button"
                onClick={onSelectInterview}
                className="py-1 transition-colors hover:text-violet-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                AI Interview Room
              </button>
            </>
          )}

          {isSetup && (
            <>
              <button
                type="button"
                onClick={onGoHome}
                className="py-1 transition-colors hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Home
              </button>
              <a
                href="#studio"
                className="py-1 transition-colors hover:text-cyan-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Studio
              </a>
              <a
                href="#process"
                className="py-1 transition-colors hover:text-cyan-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Process
              </a>
              <a
                href="#rubric"
                className="py-1 transition-colors hover:text-cyan-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Rubric
              </a>
            </>
          )}

          {(isLiveSetup || isInterviewSetup) && (
            <>
              <button
                type="button"
                onClick={onGoHome}
                className="py-1 transition-colors hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Home
              </button>
              <button
                type="button"
                onClick={onSelectPresentation}
                className="py-1 transition-colors hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Verbal Presentation
              </button>
              {isInterviewSetup ? (
                <button
                  type="button"
                  onClick={onSelectLiveCall}
                  className="py-1 transition-colors hover:text-emerald-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Live Call with IQRA
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSelectInterview}
                  className="py-1 transition-colors hover:text-violet-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  AI Interview Room
                </button>
              )}
            </>
          )}

          {isReport && (
            <>
              <a
                href="#report-overview"
                className="py-1 transition-colors hover:text-cyan-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Overview
              </a>
              <a
                href="#report-mistakes"
                className="py-1 transition-colors hover:text-cyan-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Corrections
              </a>
              <a
                href="#report-transcripts"
                className="py-1 transition-colors hover:text-cyan-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Transcripts
              </a>
              <a
                href="#report-refined"
                className="py-1 transition-colors hover:text-cyan-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Refined
              </a>
              <a
                href="#report-mentor"
                className="py-1 transition-colors hover:text-cyan-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Ask IQRA
              </a>
            </>
          )}

          {isLiveReport && (
            <>
              <a
                href="#call-overview"
                className="py-1 transition-colors hover:text-emerald-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Overview
              </a>
              <a
                href="#call-mistakes"
                className="py-1 transition-colors hover:text-emerald-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Corrections
              </a>
              <a
                href="#call-vocab"
                className="py-1 transition-colors hover:text-emerald-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Vocabulary
              </a>
              <a
                href="#call-transcripts"
                className="py-1 transition-colors hover:text-emerald-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Transcripts
              </a>
            </>
          )}

          {isInterviewReport && (
            <>
              <a
                href="#interview-overview"
                className="py-1 transition-colors hover:text-violet-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Overview
              </a>
              <a
                href="#interview-scores"
                className="py-1 transition-colors hover:text-violet-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Scores
              </a>
              <a
                href="#interview-questions"
                className="py-1 transition-colors hover:text-violet-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Q&amp;A Review
              </a>
              <a
                href="#interview-mistakes"
                className="py-1 transition-colors hover:text-violet-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Corrections
              </a>
              <a
                href="#interview-transcript"
                className="py-1 transition-colors hover:text-violet-300 hover:underline hover:underline-offset-8 whitespace-nowrap shrink-0"
              >
                Transcript
              </a>
            </>
          )}

          {isPresenting && (
            <span className="text-sm text-cyan-200/85 whitespace-nowrap shrink-0">
              Presentation in progress
            </span>
          )}

          {isLiveCall && (
            <span className="text-sm text-emerald-300 whitespace-nowrap shrink-0">
              Live call with IQRA
            </span>
          )}

          {isInterviewRoom && (
            <span className="text-sm text-violet-200 whitespace-nowrap shrink-0">
              AI Interview in progress
            </span>
          )}

          {isBusy && (
            <span className="text-sm text-cyan-200/85 whitespace-nowrap shrink-0">
              {stage === 'countdown' ? 'Preparing session' : 'IQRA is evaluating'}
            </span>
          )}
        </nav>

        {!isHome && !isSetup && (
          <div className="flex items-center shrink-0">
            {(isLiveSetup || isInterviewSetup) && (
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-cyan-400/25 bg-slate-900/60 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                All Options
              </button>
            )}

            {isPresenting && (
              <button
                type="button"
                onClick={onStopPresentation}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-[0_0_22px_-4px_rgba(244,63,94,0.65)] transition-colors hover:bg-rose-500 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                Stop Session
              </button>
            )}

            {(isReport || isLiveReport || isInterviewReport) && pdfUrl && (
              <a
                href={pdfUrl}
                download={downloadFilename}
                className="sm-gradient-bg inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-[0_0_24px_-6px_rgba(34,211,238,0.5)] transition-all hover:brightness-110 whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download PDF
              </a>
            )}

            {(isReport || isLiveReport || isInterviewReport) && !pdfUrl && (
              <button
                type="button"
                onClick={onNewSession}
                className="sm-gradient-bg inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-all hover:brightness-110 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Session
              </button>
            )}

            {isBusy && (
              <button
                type="button"
                onClick={onNewSession}
                disabled={
                  stage === 'analyzing' ||
                  stage === 'live-analyzing' ||
                  stage === 'interview-analyzing'
                }
                className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-cyan-400/25 bg-slate-900/60 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {stage === 'countdown' ? 'Cancel' : 'Evaluating'}
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

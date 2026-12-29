import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  FileText,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ExperienceLevel,
  InterviewConfig,
  InterviewLanguage,
  InterviewRoleOption,
  InterviewType,
  JudgementLevel,
  ResumeSummary,
} from '../types';
import {
  EXPERIENCE_LEVELS,
  INTERVIEW_LANGUAGES,
  INTERVIEW_ROLES,
  INTERVIEW_TYPES,
  LEVEL_META,
  getEffectiveJobRole,
} from '../types';
import { blobToBase64, formatFileSize } from '../utils/audio';
import { MentorAvatar } from './MentorAvatar';

interface InterviewSetupProps {
  config: InterviewConfig;
  onChangeConfig: (next: InterviewConfig) => void;
  onStartInterview: (config: InterviewConfig) => void;
  onBack: () => void;
  isStarting: boolean;
  bannerError: string | null;
  onDismissError: () => void;
}

const MAX_RESUME_BYTES = 8 * 1024 * 1024;

export function InterviewSetup({
  config,
  onChangeConfig,
  onStartInterview,
  onBack,
  isStarting,
  bannerError,
  onDismissError,
}: InterviewSetupProps) {
  const [roleError, setRoleError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsingResume, setIsParsingResume] = useState(false);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const customRoleInputRef = useRef<HTMLInputElement | null>(null);

  const processResumeFile = async (file: File) => {
    setResumeError(null);
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setResumeError('Please upload a PDF file (.pdf). Other formats are not supported.');
      return;
    }
    if (file.size === 0) {
      setResumeError('The selected PDF file appears to be empty.');
      return;
    }
    if (file.size > MAX_RESUME_BYTES) {
      setResumeError(
        `Resume file is ${formatFileSize(file.size)}. Please upload a PDF under 8 MB.`,
      );
      return;
    }

    setIsParsingResume(true);
    try {
      const pdfBase64 = await blobToBase64(file);
      const response = await fetch('/api/interview/analyze-resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: 'application/pdf',
          pdfBase64,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        resumeSummary?: ResumeSummary;
        error?: string;
      };
      if (!response.ok || !data.resumeSummary) {
        throw new Error(data.error || 'Could not analyse this PDF resume. Please try another file.');
      }
      onChangeConfig({ ...config, resumeSummary: data.resumeSummary });
    } catch (err) {
      setResumeError(
        err instanceof Error ? err.message : 'Could not analyse your resume right now.',
      );
    } finally {
      setIsParsingResume(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processResumeFile(file);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processResumeFile(file);
    }
  };

  const handleRemoveResume = () => {
    setResumeError(null);
    onChangeConfig({ ...config, resumeSummary: null });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (config.role === 'Other' && !config.customRole.trim()) {
      setRoleError('Please enter your target job role.');
      customRoleInputRef.current?.focus();
      return;
    }
    if (isParsingResume) return;
    setRoleError(null);
    onStartInterview(config);
  };

  const effectiveRole = getEffectiveJobRole(config);
  const resume = config.resumeSummary;

  return (
    <section className="mx-auto max-w-[1180px] px-4 pt-8 pb-20 sm:px-6 sm:pt-12 lg:px-8">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex min-h-[38px] items-center gap-2 text-sm font-medium text-slate-300 transition-colors hover:text-cyan-300 cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to options
      </button>

      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Left Interviewer Card */}
        <div className="flex flex-col items-center text-center lg:sticky lg:top-24 lg:col-span-4">
          <MentorAvatar
            mood={isStarting || isParsingResume ? 'analyzing' : 'ready'}
            size="xl"
            variant="interview"
          />
          <div className="mt-6 space-y-1">
            <p className="font-display text-xl font-bold text-white">IQRA</p>
            <p className="text-sm font-medium text-violet-300">
              Senior HR Manager <span aria-hidden="true">·</span> Interviewer
            </p>
          </div>
          <p className="mt-3 max-w-xs text-xs leading-relaxed text-slate-300">
            Practise Interviews. Build Confidence. Get Hired. Dynamic follow-up questions calibrated to your role, experience, and resume.
          </p>

          <div className="sm-panel-soft mt-6 w-full max-w-xs rounded-xl p-4 text-left text-xs">
            <p className="font-mono font-semibold text-cyan-300">Session Preview</p>
            <dl className="mt-3 space-y-2 text-slate-300">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">Role</dt>
                <dd className="text-right font-medium text-white">{effectiveRole}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">Experience</dt>
                <dd className="text-right font-medium text-white">{config.experienceLevel}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">Type</dt>
                <dd className="text-right font-medium text-white">{config.interviewType}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">Difficulty</dt>
                <dd className="text-right font-medium text-white">
                  {LEVEL_META[config.difficulty].shortLabel}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">Resume</dt>
                <dd className={`text-right font-medium ${resume ? 'text-emerald-300' : 'text-slate-400'}`}>
                  {resume ? 'Attached' : 'Optional'}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Right Setup Form */}
        <div className="sm-panel rounded-2xl border-violet-400/28 p-6 sm:p-8 lg:col-span-8 lg:p-10">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-600 to-cyan-500 text-white shadow-[0_0_22px_-6px_rgba(129,140,248,0.65)]">
              <Briefcase className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-display text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl">
                AI Interview <span className="sm-gradient-text">Room</span>
              </h1>
              <p className="mt-1 text-sm text-slate-300">
                Configure your target role and interview style. IQRA will tailor every question and evaluate all 10 communication and role-readiness metrics.
              </p>
            </div>
          </div>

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

          <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-7 border-t border-cyan-400/15 pt-7">
            {/* A. Job Role */}
            <div>
              <label className="block text-sm font-semibold text-white">
                A. Job Role
              </label>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {INTERVIEW_ROLES.map((role: InterviewRoleOption) => {
                  const selected = config.role === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => {
                        onChangeConfig({ ...config, role });
                        if (roleError) setRoleError(null);
                      }}
                      className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-all sm:text-sm cursor-pointer ${
                        selected
                          ? 'border-violet-400/75 bg-violet-500/25 text-white shadow-[0_0_16px_-4px_rgba(139,92,246,0.5)]'
                          : 'border-slate-700/80 bg-[#050919]/75 text-slate-300 hover:border-cyan-400/45 hover:text-white'
                      }`}
                    >
                      {role}
                    </button>
                  );
                })}
              </div>

              {config.role === 'Other' && (
                <div className="mt-3">
                  <input
                    ref={customRoleInputRef}
                    type="text"
                    maxLength={120}
                    value={config.customRole}
                    onChange={(e) => {
                      onChangeConfig({ ...config, customRole: e.target.value });
                      if (roleError) setRoleError(null);
                    }}
                    placeholder="Enter your target job role (e.g., Product Manager, UI/UX Designer)"
                    aria-invalid={Boolean(roleError)}
                    className={`block w-full rounded-xl border bg-[#050919]/85 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-400/35 ${
                      roleError ? 'border-rose-400' : 'border-violet-400/35 focus:border-violet-300'
                    }`}
                  />
                  {roleError && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-rose-300">
                      {roleError}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* B. Experience Level & C. Interview Type */}
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div>
                <span className="block text-sm font-semibold text-white">
                  B. Experience Level
                </span>
                <div
                  role="radiogroup"
                  aria-label="Experience Level"
                  className="mt-2.5 grid grid-cols-2 gap-2"
                >
                  {EXPERIENCE_LEVELS.map((exp: ExperienceLevel) => {
                    const selected = config.experienceLevel === exp;
                    return (
                      <button
                        key={exp}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onChangeConfig({ ...config, experienceLevel: exp })}
                        className={`min-h-[42px] rounded-lg border px-3 py-2 text-xs font-medium transition-all sm:text-sm cursor-pointer ${
                          selected
                            ? 'border-cyan-300/70 bg-cyan-500/20 text-cyan-100'
                            : 'border-slate-700/80 bg-[#050919]/75 text-slate-300 hover:border-cyan-400/40 hover:text-white'
                        }`}
                      >
                        {exp}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-sm font-semibold text-white">
                  C. Interview Type
                </span>
                <div
                  role="radiogroup"
                  aria-label="Interview Type"
                  className="mt-2.5 grid grid-cols-2 gap-2"
                >
                  {INTERVIEW_TYPES.map((type: InterviewType) => {
                    const selected = config.interviewType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onChangeConfig({ ...config, interviewType: type })}
                        className={`min-h-[42px] rounded-lg border px-3 py-2 text-xs font-medium transition-all sm:text-sm cursor-pointer ${
                          selected
                            ? 'border-cyan-300/70 bg-cyan-500/20 text-cyan-100'
                            : 'border-slate-700/80 bg-[#050919]/75 text-slate-300 hover:border-cyan-400/40 hover:text-white'
                        }`}
                      >
                        {type.replace(' Interview', '')}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* D. Difficulty Level */}
            <div>
              <span className="block text-sm font-semibold text-white">
                D. Difficulty Level
              </span>
              <div
                role="radiogroup"
                aria-label="Difficulty Level"
                className="mt-2.5 grid grid-cols-1 gap-1.5 rounded-xl border border-cyan-400/15 bg-[#050919]/80 p-1 sm:grid-cols-3"
              >
                {(['Beginner', 'Intermediate', 'Professional'] as JudgementLevel[]).map((lvl) => {
                  const selected = config.difficulty === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onChangeConfig({ ...config, difficulty: lvl })}
                      className={`min-h-[42px] rounded-lg px-3 py-2 text-sm font-medium transition-all whitespace-nowrap cursor-pointer ${
                        selected
                          ? 'bg-violet-500/25 text-white ring-1 ring-violet-300/55 shadow-[0_0_16px_-4px_rgba(139,92,246,0.45)]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {LEVEL_META[lvl].label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* E. Interview Language */}
            <div>
              <span className="block text-sm font-semibold text-white">
                E. Interview Language
              </span>
              <div
                role="radiogroup"
                aria-label="Interview Language"
                className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {INTERVIEW_LANGUAGES.map((lang: InterviewLanguage) => {
                  const selected = config.language === lang;
                  return (
                    <button
                      key={lang}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onChangeConfig({ ...config, language: lang })}
                      className={`min-h-[44px] rounded-xl border px-4 py-2.5 text-left text-xs font-medium transition-all sm:text-sm cursor-pointer ${
                        selected
                          ? 'border-cyan-300/65 bg-cyan-500/18 text-white'
                          : 'border-slate-700/80 bg-[#050919]/75 text-slate-300 hover:border-cyan-400/40 hover:text-white'
                      }`}
                    >
                      {lang}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* F. Optional Resume Upload (PDF) */}
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="block text-sm font-semibold text-white">
                  F. Optional Resume Upload (PDF)
                </span>
                <span className="text-xs text-slate-400">Max 8 MB · Never stored</span>
              </div>

              {!resume ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`mt-2.5 flex flex-col items-center justify-center rounded-xl border border-dashed px-5 py-7 text-center transition-colors ${
                    isDragging
                      ? 'border-cyan-300 bg-cyan-500/12'
                      : 'border-slate-600/80 bg-[#050919]/65 hover:border-violet-400/60'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    id="resume-pdf-input"
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={handleFileChange}
                    className="sr-only"
                    disabled={isParsingResume}
                  />
                  {isParsingResume ? (
                    <div className="flex flex-col items-center gap-2.5">
                      <Loader2 className="h-7 w-7 animate-spin text-cyan-300" aria-hidden="true" />
                      <p className="text-sm font-medium text-white">
                        Analysing your resume with IQRA...
                      </p>
                      <p className="text-xs text-slate-400">
                        Extracting education, skills, projects, and experience strictly from your PDF.
                      </p>
                    </div>
                  ) : (
                    <>
                      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-cyan-400/30 bg-cyan-500/10 text-cyan-300">
                        <Upload className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <p className="mt-3 text-sm font-medium text-slate-100">
                        Drop your PDF resume here, or{' '}
                        <label
                          htmlFor="resume-pdf-input"
                          className="cursor-pointer font-semibold text-cyan-300 underline decoration-cyan-400/50 underline-offset-4 hover:text-cyan-200"
                        >
                          browse file
                        </label>
                      </p>
                      <p className="mt-1 max-w-md text-xs text-slate-400">
                        IQRA will ask targeted questions strictly based on what is written in your resume — never inventing qualifications or experience.
                      </p>
                    </>
                  )}
                </div>
              ) : (
                <div className="mt-2.5 rounded-xl border border-emerald-400/35 bg-emerald-950/20 p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
                      <div>
                        <p className="flex items-center gap-2 text-sm font-semibold text-white">
                          <FileText className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                          <span>{resume.fileName}</span>
                        </p>
                        {resume.candidateName && (
                          <p className="mt-0.5 text-xs font-medium text-emerald-200">
                            {resume.candidateName}
                            {resume.headline ? ` · ${resume.headline}` : ''}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveResume}
                      aria-label="Remove uploaded resume"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/70 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-400/50 hover:text-rose-200 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  </div>

                  {resume.keyHighlights && (
                    <p className="mt-3 text-xs leading-relaxed text-slate-300">
                      {resume.keyHighlights}
                    </p>
                  )}

                  <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-slate-300 sm:grid-cols-4">
                    <div className="rounded-lg bg-[#050919]/70 px-2.5 py-1.5">
                      <span className="text-slate-400">Education: </span>
                      <span className="font-mono font-semibold text-white tabular-nums">
                        {resume.education.length}
                      </span>
                    </div>
                    <div className="rounded-lg bg-[#050919]/70 px-2.5 py-1.5">
                      <span className="text-slate-400">Skills: </span>
                      <span className="font-mono font-semibold text-white tabular-nums">
                        {resume.skills.length}
                      </span>
                    </div>
                    <div className="rounded-lg bg-[#050919]/70 px-2.5 py-1.5">
                      <span className="text-slate-400">Projects: </span>
                      <span className="font-mono font-semibold text-white tabular-nums">
                        {resume.projects.length}
                      </span>
                    </div>
                    <div className="rounded-lg bg-[#050919]/70 px-2.5 py-1.5">
                      <span className="text-slate-400">Experience: </span>
                      <span className="font-mono font-semibold text-white tabular-nums">
                        {resume.experience.length}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {resumeError && (
                <p role="alert" className="mt-2 flex items-start gap-1.5 text-xs font-medium text-rose-300">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{resumeError}</span>
                </p>
              )}
            </div>

            {/* Submit CTA */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-cyan-400/15 pt-7">
              <p className="max-w-sm text-xs leading-relaxed text-slate-400">
                No forced countdown timer. Take your time, speak naturally, and click End Interview whenever you are ready for your full 10-metric report.
              </p>

              <button
                type="submit"
                disabled={isStarting || isParsingResume}
                className="sm-gradient-bg inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-xl px-8 py-3 font-display text-base font-bold tracking-wide text-white shadow-[0_0_32px_-6px_rgba(34,211,238,0.6)] transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-wait disabled:opacity-70 whitespace-nowrap cursor-pointer"
              >
                {isStarting ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    Preparing Room...
                  </>
                ) : (
                  <>
                    <Briefcase className="h-5 w-5" aria-hidden="true" />
                    START INTERVIEW
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}

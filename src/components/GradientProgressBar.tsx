import { useId } from 'react';

interface GradientProgressBarProps {
  value: number;
  max?: number;
  tone?: 'brand' | 'overtime' | 'muted';
  heightClass?: string;
  label?: string;
  className?: string;
}

export function GradientProgressBar({
  value,
  max = 100,
  tone = 'brand',
  heightClass = 'h-2',
  label,
  className = '',
}: GradientProgressBarProps) {
  const gradId = useId();
  const safeMax = max > 0 ? max : 100;
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));

  return (
    <div
      role={label ? 'progressbar' : undefined}
      aria-label={label}
      aria-valuenow={label ? Math.round(pct) : undefined}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      className={`w-full overflow-hidden rounded-full bg-slate-800/80 ring-1 ring-white/5 ${heightClass} ${className}`}
    >
      <svg
        className="block h-full w-full"
        viewBox="0 0 100 10"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            {tone === 'overtime' ? (
              <>
                <stop offset="0%" stopColor="#a78bfa" />
                <stop offset="55%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#fb7185" />
              </>
            ) : tone === 'muted' ? (
              <>
                <stop offset="0%" stopColor="#64748b" />
                <stop offset="100%" stopColor="#cbd5e1" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#a78bfa" />
                <stop offset="52%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#22d3ee" />
              </>
            )}
          </linearGradient>
        </defs>
        {pct > 0 && <rect x="0" y="0" width={pct} height="10" rx="5" fill={`url(#${gradId})`} />}
      </svg>
    </div>
  );
}

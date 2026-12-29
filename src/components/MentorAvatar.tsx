import { useEffect, useRef, useState } from 'react';
import { AVATAR_MEDIA_BY_VARIANT, type AvatarVariant } from '../types';

export type AvatarMood = 'idle' | 'ready' | 'listening' | 'analyzing' | 'speaking';

interface MentorAvatarProps {
  mood?: AvatarMood;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: AvatarVariant;
  getLevel?: () => number;
  className?: string;
}

// Preserves the square 1:1 crop of the enhanced, logo-free SunoMitra host animation inside a round border
const SIZE_MAP: Record<
  NonNullable<MentorAvatarProps['size']>,
  { outer: string; frame: string; ringPad: string }
> = {
  sm: {
    outer: 'w-[136px] h-[136px]',
    frame: 'w-[120px] h-[120px]',
    ringPad: 'p-[2.5px]',
  },
  md: {
    outer: 'w-[200px] h-[200px]',
    frame: 'w-[176px] h-[176px]',
    ringPad: 'p-[3px]',
  },
  lg: {
    outer: 'w-[244px] h-[244px] sm:w-[272px] sm:h-[272px]',
    frame: 'w-[216px] h-[216px] sm:w-[240px] sm:h-[240px]',
    ringPad: 'p-[3px]',
  },
  xl: {
    outer: 'w-[268px] h-[268px] sm:w-[316px] sm:h-[316px]',
    frame: 'w-[238px] h-[238px] sm:w-[280px] sm:h-[280px]',
    ringPad: 'p-[3.5px]',
  },
};

const INTERVIEW_SIZE_MAP: Record<NonNullable<MentorAvatarProps['size']>, string> = {
  sm: 'w-full max-w-[200px]',
  md: 'w-full max-w-[280px]',
  lg: 'w-full max-w-[330px] sm:max-w-[360px]',
  xl: 'w-full max-w-[440px] sm:max-w-[520px]',
};

export function MentorAvatar({
  mood = 'idle',
  size = 'lg',
  variant = 'home',
  getLevel,
  className = '',
}: MentorAvatarProps) {
  const media = AVATAR_MEDIA_BY_VARIANT[variant];
  const [videoFailed, setVideoFailed] = useState(false);
  const [gifFailed, setGifFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const isInterview = variant === 'interview';

  useEffect(() => {
    setVideoFailed(false);
    setGifFailed(false);
  }, [variant]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameWrapRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const moodRef = useRef(mood);
  const getLevelRef = useRef(getLevel);

  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  useEffect(() => {
    getLevelRef.current = getLevel;
  }, [getLevel]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Ensure smooth muted looping autoplay across mobile/desktop browsers
  useEffect(() => {
    const video = videoRef.current;
    if (!video || reducedMotion || videoFailed || !media.video) return;
    video.muted = true;
    const p = video.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // Autoplay might wait briefly on low-power devices; poster remains crisp.
      });
    }
  }, [reducedMotion, videoFailed, variant, media.video]);

  const dims = SIZE_MAP[size];

  // Voice-reactive motion for circular variants; steady grounded glow for corporate interview desk camera
  useEffect(() => {
    if (isInterview) {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      let rafId = 0;
      let smoothLevel = 0;

      const updateInterviewGlow = () => {
        const activeMood = moodRef.current;
        const isReactive = activeMood === 'listening' || activeMood === 'speaking';
        const targetLevel = isReactive
          ? Math.max(0, Math.min(1, getLevelRef.current?.() ?? 0))
          : 0;
        smoothLevel += (targetLevel - smoothLevel) * 0.2;

        const wrap = frameWrapRef.current;
        if (wrap) {
          if (isReactive && smoothLevel > 0.03) {
            const boost = activeMood === 'speaking' ? 1 : 0.72;
            const e = smoothLevel * boost;
            wrap.style.boxShadow = `0 24px 64px -16px rgba(2, 6, 23, 0.94), 0 0 ${Math.round(
              24 + e * 38,
            )}px -2px rgba(34, 211, 238, ${(0.42 + e * 0.45).toFixed(3)}), 0 0 ${Math.round(
              22 + e * 34,
            )}px -2px rgba(139, 92, 246, ${(0.38 + e * 0.44).toFixed(3)})`;
          } else if (activeMood === 'analyzing') {
            wrap.style.boxShadow =
              '0 24px 64px -16px rgba(2, 6, 23, 0.94), 0 0 34px -4px rgba(56, 189, 248, 0.5), 0 0 34px -4px rgba(139, 92, 246, 0.48)';
          } else {
            wrap.style.boxShadow = '';
          }
        }

        if (!mq.matches) {
          rafId = window.requestAnimationFrame(updateInterviewGlow);
        }
      };

      rafId = window.requestAnimationFrame(updateInterviewGlow);
      return () => {
        if (rafId) window.cancelAnimationFrame(rafId);
      };
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rafId = 0;
    let smoothLevel = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(120, Math.floor(rect.width));
      const h = Math.max(80, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      return { w, h };
    };

    const drawSideBars = (
      w: number,
      h: number,
      t: number,
      level: number,
      isActive: boolean,
    ) => {
      const barCount = 5;
      const maxBarH = h * (isActive ? 0.62 : 0.34);
      const barW = Math.max(2.2, w * 0.0085);
      const gap = barW * 1.45;
      const midY = h / 2;

      for (const side of [-1, 1] as const) {
        for (let i = 0; i < barCount; i++) {
          const offsetFromEdge = 2 + i * (barW + gap);
          const x = side === -1 ? Math.max(2, offsetFromEdge) : w - offsetFromEdge - barW;
          const wave =
            0.5 +
            0.5 *
              Math.sin(
                t * (isActive ? 9.5 : 3.2) +
                  i * 0.9 +
                  (side === 1 ? 1.4 : 0),
              );
          const amp = isActive ? Math.max(0.16, Math.min(1, wave * (0.28 + level * 1.25))) : 0.14 + wave * 0.14;
          const bh = Math.max(6, maxBarH * (1 - i * 0.12) * amp);

          const grad = ctx.createLinearGradient(0, midY - bh / 2, 0, midY + bh / 2);
          grad.addColorStop(0, isActive ? 'rgba(34, 211, 238, 0.95)' : 'rgba(56, 189, 248, 0.35)');
          grad.addColorStop(0.5, isActive ? 'rgba(96, 165, 250, 0.95)' : 'rgba(139, 92, 246, 0.3)');
          grad.addColorStop(1, isActive ? 'rgba(167, 139, 250, 0.95)' : 'rgba(56, 189, 248, 0.35)');

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x, midY - bh / 2, barW, bh, barW / 2);
          ctx.fill();
        }
      }
    };

    const render = (now: number) => {
      const { w, h } = resize();
      const activeMood = moodRef.current;
      const isReactive = activeMood === 'listening' || activeMood === 'speaking';
      const targetLevel = isReactive
        ? Math.max(0, Math.min(1, getLevelRef.current?.() ?? 0))
        : 0;
      smoothLevel += (targetLevel - smoothLevel) * 0.22;

      const t = now * 0.001;

      const wrap = frameWrapRef.current;
      if (wrap && !mq.matches) {
        const waveFreq = activeMood === 'speaking' ? 5.2 : 4.2;
        const energy = isReactive ? smoothLevel : 0;

        const idleBob = Math.sin(t * 1.5) * 1.8;
        const idleTilt = Math.sin(t * 0.9) * 0.45;
        const voiceBob = Math.sin(t * waveFreq * 1.3) * energy * 5.2 - energy * 3;
        const voiceTilt = Math.sin(t * waveFreq) * energy * 2.1;
        const voiceScale =
          (activeMood === 'analyzing' ? 1.015 : 1) +
          energy * (activeMood === 'speaking' ? 0.045 : 0.055);

        wrap.style.transform = `translate3d(0, ${(idleBob + voiceBob).toFixed(2)}px, 0) rotate(${(idleTilt + voiceTilt).toFixed(2)}deg) scale(${voiceScale.toFixed(4)})`;

        if (isReactive && energy > 0.04) {
          wrap.style.boxShadow = `0 0 ${Math.round(22 + energy * 38)}px -2px rgba(34, 211, 238, ${(0.38 + energy * 0.45).toFixed(3)}), 0 0 ${Math.round(16 + energy * 30)}px -2px rgba(139, 92, 246, ${(0.3 + energy * 0.42).toFixed(3)})`;
        } else if (activeMood === 'analyzing') {
          wrap.style.boxShadow =
            '0 0 28px -2px rgba(56, 189, 248, 0.5), 0 0 22px -2px rgba(167, 139, 250, 0.45)';
        } else {
          wrap.style.boxShadow = '';
        }
      }

      ctx.clearRect(0, 0, w, h);
      if (isReactive) {
        drawSideBars(w, h, t, smoothLevel, true);
      } else if (activeMood === 'analyzing') {
        drawSideBars(w, h, t, 0.48, true);
      }

      if (!mq.matches) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isInterview]);

  const handleRestartLoop = () => {
    const video = videoRef.current;
    if (video && !reducedMotion && !videoFailed && media.video) {
      video.currentTime = 0;
      void video.play().catch(() => {});
    }
  };

  if (isInterview) {
    return (
      <div
        className={`relative mx-auto select-none sm-interview-border-glow ${INTERVIEW_SIZE_MAP[size]} ${className}`}
      >
        <div
          ref={frameWrapRef}
          className="relative z-10 sm-interview-frame rounded-none"
        >
          <div className="relative aspect-[438/390] w-full overflow-hidden rounded-none bg-[#050816]">
            {!gifFailed ? (
              <img
                src={media.gif}
                alt={media.alt}
                referrerPolicy="no-referrer"
                onError={() => setGifFailed(true)}
                className="block h-full w-full object-contain object-center"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center text-slate-200">
                <span className="font-display text-3xl font-bold sm-gradient-text">IQ</span>
                <span className="mt-1 text-xs text-slate-400">IQRA · Interviewer</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative flex max-w-full items-center justify-center select-none ${dims.outer} ${className}`}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-5 -inset-y-2 h-[calc(100%+16px)] w-[calc(100%+40px)]"
      />

      <div
        ref={frameWrapRef}
        onClick={handleRestartLoop}
        className={`relative flex shrink-0 items-center justify-center rounded-full sm-gradient-ring sm-avatar-shadow will-change-transform ${dims.frame} ${dims.ringPad}`}
      >
        <div className="relative h-full w-full overflow-hidden rounded-full bg-[#050816]">
          {reducedMotion ? (
            <img
              src={media.poster}
              alt={media.alt}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-center"
            />
          ) : !videoFailed && media.video ? (
            <video
              key={media.video}
              ref={videoRef}
              src={media.video}
              poster={media.poster}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              onError={() => setVideoFailed(true)}
              aria-label={media.alt}
              className="h-full w-full object-cover object-center"
            />
          ) : !gifFailed ? (
            <img
              src={media.gif}
              alt={media.alt}
              referrerPolicy="no-referrer"
              onError={() => setGifFailed(true)}
              className="h-full w-full object-cover object-center"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center text-slate-200">
              <span className="font-display text-2xl font-bold sm-gradient-text">IQ</span>
              <span className="mt-1 text-xs text-slate-400">IQRA</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

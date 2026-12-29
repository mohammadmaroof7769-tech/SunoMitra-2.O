import { useEffect, useRef } from 'react';

interface LiveWaveformProps {
  analyser: AnalyserNode | null;
  active: boolean;
  overtime?: boolean;
  className?: string;
}

export function LiveWaveform({ analyser, active, overtime = false, className = '' }: LiveWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const analyserRef = useRef(analyser);
  const activeRef = useRef(active);
  const overtimeRef = useRef(overtime);

  useEffect(() => {
    analyserRef.current = analyser;
  }, [analyser]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    overtimeRef.current = overtime;
  }, [overtime]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const barCount = 48;
    const smoothed = new Float32Array(barCount);
    const freqData = new Uint8Array(128);
    let rafId = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(200, Math.floor(rect.width));
      const h = Math.max(48, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      return { w, h };
    };

    const draw = () => {
      const { w, h } = resize();
      ctx.clearRect(0, 0, w, h);

      const node = analyserRef.current;
      const isLive = activeRef.current && Boolean(node);
      if (isLive && node) {
        node.getByteFrequencyData(freqData);
      }

      const grad = ctx.createLinearGradient(0, 0, w, 0);
      if (overtimeRef.current) {
        grad.addColorStop(0, '#c084fc');
        grad.addColorStop(0.5, '#fbbf24');
        grad.addColorStop(1, '#38bdf8');
      } else {
        grad.addColorStop(0, '#a78bfa');
        grad.addColorStop(0.5, '#38bdf8');
        grad.addColorStop(1, '#22d3ee');
      }
      ctx.fillStyle = grad;

      const midY = h / 2;
      const half = barCount / 2;
      const totalGap = w * 0.42;
      const gap = totalGap / Math.max(1, barCount - 1);
      const barW = Math.max(2.5, (w - totalGap) / barCount);

      for (let i = 0; i < barCount; i++) {
        const distFromCenter = Math.abs(i - (half - 0.5)) / half;
        const bin = Math.min(freqData.length - 1, Math.floor(2 + distFromCenter * 42));
        const rawVal = isLive ? freqData[bin] / 255 : 0;
        const envelope = 1 - distFromCenter * 0.55;
        const target = Math.max(0.06, Math.min(1, rawVal * envelope * 1.35));
        smoothed[i] += (target - smoothed[i]) * (target > smoothed[i] ? 0.32 : 0.14);

        const barH = Math.max(4, smoothed[i] * (h - 8));
        const x = i * (barW + gap);
        const y = midY - barH / 2;
        const radius = Math.min(barW / 2, barH / 2);

        ctx.globalAlpha = 0.32 + smoothed[i] * 0.68;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, radius);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Live microphone waveform"
      role="img"
      className={`block h-16 w-full ${className}`}
    />
  );
}

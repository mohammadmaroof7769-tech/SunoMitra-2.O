import { useEffect, useRef, useState } from 'react';

const BACKDROP_URL = '/src/assets/images/electronic_bg_texture_1798373923832.jpg';

interface SignalPulse {
  points: Array<{ x: number; y: number }>;
  progress: number;
  speed: number;
  color: string;
  length: number;
  delay: number;
}

function buildCircuitRoutes(w: number, h: number): SignalPulse[] {
  const palette = [
    '34, 211, 238', // electric cyan
    '96, 165, 250', // plasma blue
    '167, 139, 250', // luminous violet
  ];

  const routes: Array<Array<{ x: number; y: number }>> = [
    // Left perimeter angled PCB trace
    [
      { x: 0, y: h * 0.16 },
      { x: w * 0.11, y: h * 0.16 },
      { x: w * 0.16, y: h * 0.25 },
      { x: w * 0.16, y: h * 0.56 },
      { x: w * 0.08, y: h * 0.72 },
      { x: 0, y: h * 0.72 },
    ],
    // Right top-to-mid trace
    [
      { x: w, y: h * 0.14 },
      { x: w * 0.87, y: h * 0.14 },
      { x: w * 0.81, y: h * 0.26 },
      { x: w * 0.81, y: h * 0.48 },
      { x: w * 0.91, y: h * 0.61 },
      { x: w, y: h * 0.61 },
    ],
    // Bottom-left upward bus
    [
      { x: w * 0.04, y: h },
      { x: w * 0.04, y: h * 0.82 },
      { x: w * 0.12, y: h * 0.68 },
      { x: w * 0.22, y: h * 0.68 },
      { x: w * 0.28, y: h * 0.82 },
      { x: w * 0.42, y: h * 0.82 },
    ],
    // Bottom-right upward bus
    [
      { x: w * 0.96, y: h },
      { x: w * 0.96, y: h * 0.79 },
      { x: w * 0.86, y: h * 0.69 },
      { x: w * 0.76, y: h * 0.69 },
      { x: w * 0.69, y: h * 0.84 },
      { x: w * 0.58, y: h * 0.84 },
    ],
    // Top subtle horizontal link
    [
      { x: w * 0.18, y: 0 },
      { x: w * 0.24, y: h * 0.09 },
      { x: w * 0.46, y: h * 0.09 },
      { x: w * 0.53, y: h * 0.04 },
      { x: w * 0.72, y: h * 0.04 },
      { x: w * 0.78, y: 0 },
    ],
  ];

  return routes.map((points, i) => ({
    points,
    progress: (i * 0.23) % 1,
    speed: 0.14 + (i % 3) * 0.045,
    color: palette[i % palette.length],
    length: 0.22,
    delay: 0,
  }));
}

function samplePolyline(
  points: Array<{ x: number; y: number }>,
  t: number,
): { x: number; y: number } {
  if (points.length === 0) return { x: 0, y: 0 };
  if (t <= 0) return points[0];
  if (t >= 1) return points[points.length - 1];

  const lengths: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    const seg = Math.hypot(dx, dy);
    lengths.push(seg);
    total += seg;
  }

  let dist = t * total;
  for (let i = 0; i < lengths.length; i++) {
    if (dist <= lengths[i] || i === lengths.length - 1) {
      const local = lengths[i] > 0 ? dist / lengths[i] : 0;
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * local,
        y: points[i].y + (points[i + 1].y - points[i].y) * local,
      };
    }
    dist -= lengths[i];
  }
  return points[points.length - 1];
}

export function ElectronicBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0.5,
    y: 0.3,
    active: false,
  });
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let pulses = buildCircuitRoutes(width, height);
    let rafId = 0;
    let lastTime = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      pulses = buildCircuitRoutes(width, height);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (width <= 0 || height <= 0) return;
      pointerRef.current.x = e.clientX / width;
      pointerRef.current.y = e.clientY / height;
      pointerRef.current.active = true;
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const drawStatic = () => {
      ctx.clearRect(0, 0, width, height);
      for (const pulse of pulses) {
        if (pulse.points.length < 2) continue;
        ctx.beginPath();
        ctx.moveTo(pulse.points[0].x, pulse.points[0].y);
        for (let i = 1; i < pulse.points.length; i++) {
          ctx.lineTo(pulse.points[i].x, pulse.points[i].y);
        }
        ctx.strokeStyle = `rgba(${pulse.color}, 0.12)`;
        ctx.lineWidth = 1.25;
        ctx.stroke();

        for (const pt of pulse.points) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${pulse.color}, 0.28)`;
          ctx.fill();
        }
      }
    };

    if (reducedMotion) {
      drawStatic();
      return () => {
        window.removeEventListener('resize', resize);
        window.removeEventListener('pointermove', handlePointerMove);
      };
    }

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      // Subtle interactive energy field following pointer
      if (pointerRef.current.active) {
        const px = pointerRef.current.x * width;
        const py = pointerRef.current.y * height;
        const rad = Math.max(width, height) * 0.28;
        const glow = ctx.createRadialGradient(px, py, 0, px, py, rad);
        glow.addColorStop(0, 'rgba(34, 211, 238, 0.11)');
        glow.addColorStop(0.45, 'rgba(109, 40, 217, 0.06)');
        glow.addColorStop(1, 'rgba(5, 8, 22, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, width, height);
      }

      // Draw crisp PCB trace lines & animated traveling signal packets
      for (const pulse of pulses) {
        pulse.progress = (pulse.progress + dt * pulse.speed) % 1.28;

        ctx.beginPath();
        ctx.moveTo(pulse.points[0].x, pulse.points[0].y);
        for (let i = 1; i < pulse.points.length; i++) {
          ctx.lineTo(pulse.points[i].x, pulse.points[i].y);
        }
        ctx.strokeStyle = `rgba(${pulse.color}, 0.13)`;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Joint nodes
        for (let i = 1; i < pulse.points.length - 1; i++) {
          const pt = pulse.points[i];
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.3, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${pulse.color}, 0.36)`;
          ctx.fill();
        }

        // Traveling signal head + tail
        const headT = Math.min(1, pulse.progress);
        const tailT = Math.max(0, pulse.progress - pulse.length);
        if (tailT < 1 && headT > 0) {
          const steps = 18;
          for (let s = 0; s < steps; s++) {
            const t0 = tailT + ((headT - tailT) * s) / steps;
            const t1 = tailT + ((headT - tailT) * (s + 1)) / steps;
            const p0 = samplePolyline(pulse.points, t0);
            const p1 = samplePolyline(pulse.points, t1);
            const ratio = (s + 1) / steps;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.strokeStyle = `rgba(${pulse.color}, ${(ratio * 0.85).toFixed(3)})`;
            ctx.lineWidth = 1.6 + ratio * 1.4;
            ctx.lineCap = 'round';
            ctx.stroke();
          }

          if (pulse.progress <= 1.02) {
            const tip = samplePolyline(pulse.points, headT);
            const spark = ctx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, 12);
            spark.addColorStop(0, `rgba(255, 255, 255, 0.92)`);
            spark.addColorStop(0.35, `rgba(${pulse.color}, 0.72)`);
            spark.addColorStop(1, `rgba(${pulse.color}, 0)`);
            ctx.fillStyle = spark;
            ctx.beginPath();
            ctx.arc(tip.x, tip.y, 12, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#050816]"
    >
      {/* Photorealistic robotic motherboard macro backdrop */}
      {!imgFailed && (
        <img
          src={BACKDROP_URL}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover object-center opacity-55 mix-blend-screen select-none"
        />
      )}

      {/* Subtle atmospheric electric color washes */}
      <div className="sm-energy-orb-a absolute -top-32 -left-24 h-[520px] w-[520px] rounded-full" />
      <div className="sm-energy-orb-b absolute top-[28%] -right-32 h-[560px] w-[560px] rounded-full" />
      <div className="sm-energy-orb-c absolute -bottom-36 left-[28%] h-[460px] w-[460px] rounded-full" />

      {/* Precision electronic micro-grid overlay */}
      <div className="sm-circuit-grid absolute inset-0" />

      {/* Soft center contrast scrim so text & controls remain razor legible */}
      <div className="sm-center-scrim absolute inset-0" />

      {/* Live canvas signal pulses traveling along circuit routes */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* Subtle animated horizontal energy scan line */}
      <div className="sm-scanline absolute inset-x-0 top-0 h-px" />
    </div>
  );
}

// ARIA's orb: a sphere of light points drawn on a 2D canvas.
// Five looks, eased into each other so a change never snaps:
//   idle      slow breathing, silver mist
//   listening ripples outward with the user's voice, ice-blue rim
//   thinking  points stream into latitude bands and swirl faster, soft violet core
//   speaking  the surface waves with ARIA's own voice level, bright core
//   executing three gyroscope rings orbit with travelling sparks
import { useEffect, useRef } from 'react';

export type AriaOrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'executing';

type Params = {
  spin: number; breathe: number; ripple: number; band: number; wave: number;
  rings: number; core: number; bright: number; hue: number; sat: number;
};

const LOOKS: Record<AriaOrbState, Params> = {
  idle:      { spin: 0.12, breathe: 1, ripple: 0, band: 0, wave: 0, rings: 0, core: 0.55, bright: 1, hue: 218, sat: 45 },
  listening: { spin: 0.18, breathe: 0.4, ripple: 1, band: 0, wave: 0, rings: 0, core: 0.55, bright: 1, hue: 212, sat: 85 },
  thinking:  { spin: 0.55, breathe: 0.3, ripple: 0, band: 1, wave: 0, rings: 0, core: 0.75, bright: 0.95, hue: 248, sat: 70 },
  speaking:  { spin: 0.22, breathe: 0.2, ripple: 0, band: 0, wave: 1, rings: 0, core: 0.9, bright: 1.1, hue: 214, sat: 75 },
  executing: { spin: 0.4, breathe: 0.2, ripple: 0, band: 0.35, wave: 0, rings: 1, core: 0.7, bright: 1, hue: 196, sat: 70 },
};

const KEYS = Object.keys(LOOKS.idle) as (keyof Params)[];
const N = 1100;

function fibonacciSphere(n: number) {
  const pts = new Float32Array(n * 3);
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const t = g * i;
    pts[i * 3] = Math.cos(t) * r;
    pts[i * 3 + 1] = y;
    pts[i * 3 + 2] = Math.sin(t) * r;
  }
  return pts;
}

export function AriaOrb({
  state,
  size = 320,
  level,
  className,
}: {
  state: AriaOrbState;
  size?: number;
  /** 0..1 live audio level: the mic when listening, ARIA's voice when speaking. */
  level?: () => number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(state);
  const levelRef = useRef(level);
  stateRef.current = state;
  levelRef.current = level;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const pts = fibonacciSphere(N);
    const seeds = Float32Array.from({ length: N }, () => Math.random());
    const live: Params = { ...LOOKS[stateRef.current] };
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let rot = 0;
    let lvl = 0;
    let last = performance.now();
    let raf = 0;
    const c = size / 2;
    const R = size * 0.33;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const target = LOOKS[stateRef.current];
      const k = 1 - Math.exp(-dt / 0.35);
      for (const key of KEYS) live[key] += (target[key] - live[key]) * k;
      const rawLevel = levelRef.current?.() ?? 0;
      lvl += (rawLevel - lvl) * (rawLevel > lvl ? 0.5 : 0.12);

      rot += dt * (reduced ? 0.03 : live.spin);
      ctx.clearRect(0, 0, size, size);

      const breath = 1 + 0.025 * live.breathe * Math.sin(t * 1.2);
      const hue = live.hue;

      // Halo
      const halo = ctx.createRadialGradient(c, c, R * 0.2, c, c, R * 1.75);
      halo.addColorStop(0, `hsla(${hue}, ${live.sat}%, 70%, ${0.16 * live.bright + lvl * 0.12})`);
      halo.addColorStop(0.55, `hsla(${hue}, ${live.sat}%, 55%, ${0.06 * live.bright})`);
      halo.addColorStop(1, 'hsla(220, 60%, 40%, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, size, size);

      // Core
      const coreR = R * (0.55 + 0.12 * live.core + 0.25 * lvl * (live.wave + live.ripple * 0.5));
      const core = ctx.createRadialGradient(c, c, 0, c, c, coreR);
      core.addColorStop(0, `hsla(${hue + 10}, 90%, 92%, ${0.55 * live.core})`);
      core.addColorStop(0.4, `hsla(${hue}, ${live.sat}%, 70%, ${0.22 * live.core})`);
      core.addColorStop(1, `hsla(${hue}, ${live.sat}%, 50%, 0)`);
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(c, c, coreR, 0, Math.PI * 2);
      ctx.fill();

      // Points
      const cosR = Math.cos(rot), sinR = Math.sin(rot);
      const tilt = 0.38, cosT = Math.cos(tilt), sinT = Math.sin(tilt);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < N; i++) {
        let x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
        const s = seeds[i];
        // thinking: pull toward latitude bands
        if (live.band > 0.001) {
          const bandY = Math.round(y * 4) / 4;
          y += (bandY - y) * live.band * 0.85;
          const r = Math.sqrt(Math.max(0, 1 - y * y));
          const ang = Math.atan2(z, x) + live.band * t * (0.6 + bandY * 0.9);
          x = Math.cos(ang) * r;
          z = Math.sin(ang) * r;
        }
        let rad = breath;
        // listening: rings travelling outward from the front
        if (live.ripple > 0.001) {
          const d = Math.acos(Math.max(-1, Math.min(1, z)));
          rad += live.ripple * (0.03 + 0.14 * lvl) * Math.sin(d * 6 - t * 6);
        }
        // speaking: surface waves with the voice
        if (live.wave > 0.001) {
          rad += live.wave * (0.02 + 0.22 * lvl) * Math.sin(y * 7 + t * 5 + s * 2) * Math.cos(x * 5 - t * 3);
        }
        rad += 0.012 * Math.sin(t * 2 + s * 40);
        x *= rad; y *= rad; z *= rad;
        // rotate around Y, then tilt around X
        const x1 = x * cosR + z * sinR;
        const z1 = -x * sinR + z * cosR;
        const y2 = y * cosT - z1 * sinT;
        const z2 = y * sinT + z1 * cosT;
        const persp = 1 / (1.9 - z2 * 0.55);
        const px = c + x1 * R * persp * 1.6;
        const py = c + y2 * R * persp * 1.6;
        const depth = (z2 + 1) / 2;
        const a = (0.18 + 0.82 * depth * depth) * live.bright;
        const light = 72 + 22 * depth;
        ctx.fillStyle = `hsla(${hue + (s - 0.5) * 24}, ${live.sat * 0.8}%, ${light}%, ${Math.min(1, a)})`;
        const ps = Math.max(0.9, (0.7 + depth * 1.4) * (size / 320));
        ctx.fillRect(px - ps / 2, py - ps / 2, ps, ps);
      }

      // executing: gyroscope rings with travelling sparks
      if (live.rings > 0.01) {
        for (let r = 0; r < 3; r++) {
          const ang = t * (0.5 + r * 0.22) + r * 2.1;
          const rx = R * (1.12 + r * 0.07);
          const ry = rx * (0.22 + 0.16 * Math.abs(Math.sin(t * 0.4 + r)));
          ctx.save();
          ctx.translate(c, c);
          ctx.rotate(r * (Math.PI / 3) + t * 0.15);
          ctx.strokeStyle = `hsla(${hue - 10}, 70%, 78%, ${0.28 * live.rings})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();
          for (let sp = 0; sp < 3; sp++) {
            const a = ang * 2 + (sp * Math.PI * 2) / 3;
            const sx = Math.cos(a) * rx, sy = Math.sin(a) * ry;
            const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 7);
            g.addColorStop(0, `hsla(${hue - 10}, 90%, 92%, ${0.95 * live.rings})`);
            g.addColorStop(1, 'hsla(200, 90%, 70%, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(sx, sy, 7, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // Rim light
      ctx.strokeStyle = `hsla(${hue}, ${live.sat}%, 80%, ${0.08 + 0.1 * live.ripple + 0.15 * lvl * live.ripple})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(c, c, R * 1.02 * breath, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={`ARIA is ${state}`}
      className={className}
      style={{ width: size, height: size, display: 'block' }}
    />
  );
}

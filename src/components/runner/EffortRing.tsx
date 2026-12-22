import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { createRing, RING, ringEffort, STEP, type Band } from '../../lib/effortRing';

const HALF = RING.reach + 4;
const TAU = Math.PI * 2;

/** At rest the dots of a band are wide and faint and merge into one tone; the harder the day, the smaller and darker they get. */
const LOOK: Record<Band, { rest: [radius: number, alpha: number]; hard: [radius: number, alpha: number] }> = {
  0: { rest: [0.65, 1], hard: [1, 0.95] },
  1: { rest: [2.75, 0.136], hard: [1.2, 0.6] },
  2: { rest: [2.75, 0.063], hard: [1.2, 0.36] },
};

/** The ring behind today's workout, made of particles that collide more the longer the run is. */
export function EffortRing({ distanceM, className }: { distanceM: number | null; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const target = useRef(0);
  const still = useReducedMotion();

  useEffect(() => { target.current = ringEffort(distanceM); }, [distanceM]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.height = HALF * 2 * ratio;
    ctx.fillStyle = getComputedStyle(canvas).color;
    const ring = createRing();
    let effort = 0;

    const draw = () => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, HALF * 2, HALF * 2);
      ctx.translate(HALF, HALF);
      const mix = Math.min(1, effort * 1.6);
      for (const band of [2, 1, 0] as const) {
        const { rest, hard } = LOOK[band];
        const radius = rest[0] + (hard[0] - rest[0]) * mix;
        ctx.globalAlpha = rest[1] + (hard[1] - rest[1]) * mix;
        // One path per band: where dots overlap the tone stays even.
        ctx.beginPath();
        for (const p of ring.particles)
          if (p.band === band) {
            ctx.moveTo(p.x + radius, p.y);
            ctx.arc(p.x, p.y, radius, 0, TAU);
          }
        ctx.fill();
      }
    };

    draw();
    if (still) return;

    let frame = 0;
    let last: number | undefined;
    let owed = 0;
    const tick = (now: number) => {
      // After a slow frame or a hidden tab it carries on from where it was instead of catching up.
      owed += last === undefined ? 0 : Math.min((now - last) / 1000, STEP * 2);
      last = now;
      if (owed >= STEP) {
        for (; owed >= STEP; owed -= STEP) {
          effort += (target.current - effort) * STEP * 1.5;
          ring.step(effort);
        }
        draw();
      }
      frame = requestAnimationFrame(tick);
    };
    // No work while the card is scrolled out of view.
    const seen = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      last = undefined;
      if (entry.isIntersecting) frame = requestAnimationFrame(tick);
    });
    seen.observe(canvas);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [still]);

  return <canvas ref={ref} aria-hidden="true" className={className} style={{ width: HALF * 2, height: HALF * 2 }} />;
}

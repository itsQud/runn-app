import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

// The app's loading spinner: a sphere of particles with the "runn." wordmark floating inside.
// A highlight runs around its edge, so it reads as a spinner even when nobody touches it.
// Pointing at it pushes particles away, pressing squeezes it and dragging throws it into a spin.

type Shell = { x: number; y: number; z: number; r: number; seed: number; push: number };
type Dot = { x: number; y: number; z: number; accent: boolean };

/** Below this size there is no room for the wordmark or for a pointer: only the spinning particles show. */
const INTERACTIVE_FROM = 64;
const SPIN = 0.9;
const TILT = 0.35;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Where the last spinner on screen was. One that takes over from it carries on instead of fading in again. */
let previous = { at: -Infinity, time: 0, spin: 0 };

/** Points spread evenly over a sphere; every eighth one floats a little outside as dust. */
function makeShell(count: number, dust: boolean): Shell[] {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count;
    const ring = Math.sqrt(1 - y * y);
    const angle = i * GOLDEN_ANGLE;
    const seed = Math.random();
    return { x: Math.cos(angle) * ring, y, z: Math.sin(angle) * ring, r: dust && i % 8 === 0 ? 1.04 + seed * 0.24 : 1, seed, push: 0 };
  });
}

/** Turns the wordmark into points: x runs from -0.5 to 0.5 across its width. */
function makeWordmark(count: number, font: string): Dot[] {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 140;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.font = font;
  ctx.letterSpacing = '-1px';
  ctx.textBaseline = 'middle';
  const word = ctx.measureText('runn').width;
  const total = ctx.measureText('runn.').width;
  const left = (canvas.width - total) / 2;
  ctx.fillText('runn.', left, canvas.height / 2);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const inked: [number, number][] = [];
  let top = canvas.height;
  let bottom = 0;
  for (let y = 0; y < canvas.height; y++)
    for (let x = 0; x < canvas.width; x++)
      if (data[(y * canvas.width + x) * 4 + 3] > 128) {
        inked.push([x, y]);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
  if (!inked.length) return [];
  const step = inked.length / count;
  return Array.from({ length: count }, (_, i) => {
    const [x, y] = inked[Math.min(inked.length - 1, Math.floor((i + Math.random()) * step))];
    return {
      x: (x - canvas.width / 2) / total,
      y: (y - (top + bottom) / 2) / total,
      z: (Math.random() - 0.5) * 0.08,
      accent: x > left + word,
    };
  });
}

export function ParticleOrb({ size = 112, className = '' }: { size?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const interactive = size >= INTERACTIVE_FROM;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * ratio);
    canvas.height = Math.round(size * ratio);

    const css = getComputedStyle(canvas);
    const accent = css.getPropertyValue('--color-primary').trim();
    const ink = interactive ? css.getPropertyValue('--color-on-surface').trim() : css.color;
    const radius = size * (interactive ? 0.36 : 0.44);
    const dot = interactive ? Math.max(0.8, size / 130) : Math.max(1.1, size / 13);
    const shell = makeShell(interactive ? Math.round(Math.min(1500, size * 7)) : 44, interactive);
    const font = `italic 800 96px ${css.getPropertyValue('--font-headline').trim() || 'system-ui'}`;
    const wordmarkDots = Math.round(size * 5);
    let wordmark = interactive ? makeWordmark(wordmarkDots, font) : [];

    const takesOver = performance.now() - previous.at < 250;
    let time = takesOver ? previous.time : 0;
    let spin = takesOver ? previous.spin : 0;
    let spinSpeed = SPIN;
    let tilt = TILT;
    let tiltSpeed = 0;
    let turn = 0; // how far a throw has turned the wordmark; it springs back to face the viewer
    let turnSpeed = 0;
    let scale = 1;
    let scaleSpeed = 0;
    let pressed = false;
    let pointer: { x: number; y: number } | null = null;

    const draw = (reveal: number) => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const middle = size / 2;
      const gather = 1 - reveal;
      const sinSpin = Math.sin(spin), cosSpin = Math.cos(spin);
      const sinTilt = Math.sin(tilt), cosTilt = Math.cos(tilt);
      const lightX = Math.cos(time * 3.2), lightY = Math.sin(time * 3.2);

      ctx.fillStyle = interactive ? accent : ink;
      for (const p of shell) {
        const x = p.x * cosSpin + p.z * sinSpin;
        const depth = p.z * cosSpin - p.x * sinSpin;
        const y = p.y * cosTilt - depth * sinTilt;
        const z = p.y * sinTilt + depth * cosTilt;
        const reach = radius * scale * (p.r + p.push + gather * p.seed * 0.5);
        const edge = 1 - Math.abs(z);
        const light = Math.max(0, x * lightX + y * lightY);
        const alpha = interactive
          ? 0.1 + edge * edge * (0.22 + light * light * 0.9) + p.push * 0.8
          : 0.12 + light * light * (0.6 + z * 0.3);
        const side = dot * (interactive ? 0.85 + z * 0.25 : 1);
        ctx.globalAlpha = Math.min(1, alpha) * reveal;
        ctx.fillRect(middle + x * reach - side / 2, middle + y * reach - side / 2, side, side);
      }

      const facing = turn + Math.sin(time * 1.1) * 0.45;
      const sinTurn = Math.sin(facing), cosTurn = Math.cos(facing);
      const width = radius * 1.35 * scale;
      for (const p of wordmark) {
        const x = p.x * cosTurn + p.z * sinTurn;
        const z = p.z * cosTurn - p.x * sinTurn;
        const near = 1 + z * 0.35;
        const spread = 1 + gather * 0.8;
        ctx.fillStyle = p.accent ? accent : ink;
        ctx.globalAlpha = Math.min(1, 0.8 + z * 0.5) * reveal;
        ctx.fillRect(middle + x * near * width * spread - dot / 2, middle + p.y * near * width * spread - dot / 2, dot, dot);
      }
    };

    // The wordmark is drawn from the app's own font, which can arrive after the spinner does.
    let gone = false;
    if (interactive)
      void document.fonts.load(font, 'runn.').then(() => {
        if (gone) return;
        wordmark = makeWordmark(wordmarkDots, font);
        if (still) draw(1);
      }).catch(() => undefined);

    if (still) {
      time = -0.7;
      draw(1);
      return () => { gone = true; };
    }

    let frame = 0;
    let last: number | undefined;
    const tick = (now: number) => {
      // A slow frame or a tab left in the background must not make the springs jump.
      const dt = last === undefined ? 0 : Math.min((now - last) / 1000, 1 / 30);
      last = now;
      time += dt;
      if (!pressed) {
        spinSpeed += (SPIN - spinSpeed) * (1 - Math.exp(-dt * 1.4));
        tiltSpeed += ((TILT - tilt) * 14 - tiltSpeed * 5) * dt;
        turnSpeed += (-turn * 22 - turnSpeed * 3.2) * dt;
        spin += spinSpeed * dt;
        tilt += tiltSpeed * dt;
        turn += turnSpeed * dt;
      }
      scaleSpeed += (((pressed ? 0.74 : pointer ? 1.05 : 1) - scale) * 190 - scaleSpeed * 13) * dt;
      scale += scaleSpeed * dt;

      if (interactive) {
        const sinSpin = Math.sin(spin), cosSpin = Math.cos(spin);
        const sinTilt = Math.sin(tilt), cosTilt = Math.cos(tilt);
        const ease = 1 - Math.exp(-dt * 9);
        for (const p of shell) {
          let target = pressed ? p.seed * 0.12 : 0;
          if (pointer) {
            const x = p.x * cosSpin + p.z * sinSpin;
            const y = p.y * cosTilt - (p.z * cosSpin - p.x * sinSpin) * sinTilt;
            const near = 1 - Math.hypot(x - pointer.x, y - pointer.y) / 0.55;
            if (near > 0) target += near * (0.12 + p.seed * 0.28);
          }
          p.push += (target - p.push) * ease;
        }
      }
      draw(1 - Math.pow(1 - Math.min(1, time / 0.7), 3));
      if (interactive) previous = { at: now, time, spin };
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    const stop = new AbortController();
    if (interactive) {
      const on = { signal: stop.signal };
      let moved = 0;
      const place = (e: PointerEvent) => {
        const box = canvas.getBoundingClientRect();
        return { x: (e.clientX - box.left - box.width / 2) / radius, y: (e.clientY - box.top - box.height / 2) / radius };
      };
      const release = (e: PointerEvent) => {
        // Holding still before letting go is not a throw.
        if (pressed && e.timeStamp - moved > 80) spinSpeed = turnSpeed = tiltSpeed = 0;
        pressed = false;
        if (e.pointerType !== 'mouse') pointer = null;
      };
      canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        canvas.setPointerCapture(e.pointerId);
        pressed = true;
        pointer = place(e);
        moved = e.timeStamp;
        spinSpeed = turnSpeed = tiltSpeed = 0;
      }, on);
      canvas.addEventListener('pointermove', (e) => {
        const at = place(e);
        if (pressed && pointer) {
          const dx = at.x - pointer.x;
          const dy = at.y - pointer.y;
          const seconds = Math.max((e.timeStamp - moved) / 1000, 1 / 120);
          spin += dx;
          turn += dx;
          tilt -= dy;
          const limit = (v: number) => Math.max(-14, Math.min(14, v));
          spinSpeed = limit(dx / seconds);
          turnSpeed = spinSpeed;
          tiltSpeed = limit(-dy / seconds);
          moved = e.timeStamp;
        }
        pointer = at;
      }, on);
      canvas.addEventListener('pointerup', release, on);
      canvas.addEventListener('pointercancel', release, on);
      canvas.addEventListener('pointerleave', () => { if (!pressed) pointer = null; }, on);
    }

    return () => {
      gone = true;
      stop.abort();
      cancelAnimationFrame(frame);
    };
  }, [size, still]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={`shrink-0 ${size >= INTERACTIVE_FROM ? 'cursor-grab touch-pan-y select-none active:cursor-grabbing' : 'pointer-events-none'} ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

// The particles behind today's workout: a thin line with two soft bands around it.
// Every particle is tied to its place in the ring by a spring. The longer the day's run, the looser the
// springs and the more often particles are knocked out of place, so they bump into each other.

export const RING = { line: 140, inner: 164, outer: 188, reach: 236 };

/** Band 0 is the line, 1 the darker band next to it, 2 the lighter outer band. */
export type Band = 0 | 1 | 2;
type Particle = { band: Band; angle: number; orbit: number; seed: number; size: number; x: number; y: number; vx: number; vy: number };

const ROW = 4.8;
const CELL = 3;
const COLUMNS = Math.ceil((RING.reach * 2) / CELL) + 2;
const TURN = Math.PI * 2;
export const STEP = 1 / 60;

/** 0 on a rest day, then rising with distance: about 0.2 for 5 km, 0.4 for 10 km, 0.9 for a marathon. */
export function ringEffort(distanceM: number | null | undefined): number {
  return distanceM && distanceM > 0 ? 1 - Math.exp(-distanceM / 20_000) : 0;
}

export function createRing(random: () => number = Math.random) {
  const particles: Particle[] = [];
  const addRow = (band: Band, orbit: number, spacing: number, size: number, shift: number) => {
    const count = Math.round((TURN * orbit) / spacing);
    for (let i = 0; i < count; i++) {
      const angle = ((i + shift) / count) * TURN;
      particles.push({ band, angle, orbit, seed: random() * TURN, size, x: Math.cos(angle) * orbit, y: Math.sin(angle) * orbit, vx: 0, vy: 0 });
    }
  };
  addRow(0, RING.line - 0.5, 1.4, 0.65, 0);
  for (const [band, from] of [[1, RING.line], [2, RING.inner]] as const)
    for (let row = 0; row < 5; row++) addRow(band, from + ROW * (row + 0.5), ROW, 1.2, (row % 2) / 2);

  const heads = new Int32Array(COLUMNS * COLUMNS);
  const next = new Int32Array(particles.length);
  // The line turns one way and the bands the other ways, so on a running day they rub against each other.
  const turned = [0, 0, 0];
  let time = 0;

  const cellOf = (v: number) => Math.max(1, Math.min(COLUMNS - 2, Math.floor((v + RING.reach) / CELL)));

  /** Bounces two touching particles off each other. Returns whether they were moving into one another. */
  const bounce = (a: Particle, b: Particle) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const reach = a.size + b.size;
    const apart = dx * dx + dy * dy;
    if (apart >= reach * reach || apart === 0) return false;
    const distance = Math.sqrt(apart);
    const nx = dx / distance, ny = dy / distance;
    const overlap = (reach - distance) / 2;
    a.x -= nx * overlap; a.y -= ny * overlap;
    b.x += nx * overlap; b.y += ny * overlap;
    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (closing <= 0) return false;
    a.vx -= closing * nx; a.vy -= closing * ny;
    b.vx += closing * nx; b.vy += closing * ny;
    return true;
  };

  /** Moves everything by one STEP and returns how many collisions there were. */
  const step = (effort: number) => {
    time += STEP;
    const speed = 0.006 + effort * 0.12;
    turned[0] += speed * STEP;
    turned[1] -= speed * STEP;
    turned[2] += speed * 0.7 * STEP;
    const spring = 45 - 10 * effort;
    const drag = Math.exp(-(6 - 4.4 * effort) * STEP);
    const knock = effort * 2.6 * STEP;
    const breath = 0.35;

    heads.fill(-1);
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const angle = p.angle + turned[p.band];
      const orbit = p.orbit + (p.band ? Math.sin(time * 0.8 + p.seed) * breath : 0);
      p.vx = (p.vx + (Math.cos(angle) * orbit - p.x) * spring * STEP) * drag;
      p.vy = (p.vy + (Math.sin(angle) * orbit - p.y) * spring * STEP) * drag;
      if (effort > 0 && random() < knock) {
        const way = random() * TURN;
        const push = (50 + 110 * effort) * (0.4 + random() * 0.6);
        p.vx += Math.cos(way) * push;
        p.vy += Math.sin(way) * push;
      }
      p.x += p.vx * STEP;
      p.y += p.vy * STEP;
      const cell = cellOf(p.y) * COLUMNS + cellOf(p.x);
      next[i] = heads[cell];
      heads[cell] = i;
    }

    let collisions = 0;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const column = cellOf(p.x), row = cellOf(p.y);
      for (let y = row - 1; y <= row + 1; y++)
        for (let x = column - 1; x <= column + 1; x++)
          for (let j = heads[y * COLUMNS + x]; j !== -1; j = next[j]) if (j > i && bounce(p, particles[j])) collisions++;
    }
    return collisions;
  };

  return { particles, step };
}

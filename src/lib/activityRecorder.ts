export type Sport = 'run' | 'walk';

/** Epoch milliseconds, WGS84 coordinates and device-reported horizontal accuracy in metres. */
export type GpsPoint = {
  lat: number;
  lon: number;
  t: number;
  accuracy: number;
  altitude?: number;
  breakBefore?: boolean;
};

export type TrackSplit = {
  distanceM: number;
  seconds: number;
  paceSecondsPerKm: number;
};

export type TrackSummary = {
  distanceM: number;
  seconds: number;
  paceSecondsPerKm: number | null;
  splits: TrackSplit[];
};

const EARTH_RADIUS_M = 6_371_008.8;
const RAD = Math.PI / 180;
const MAX_ACCURACY_M = 30;
const GAP_MS = 30_000;
const MIN_SPLIT_DISTANCE_M = 50;
const SEGMENT_SPEED_CEILING = {run: 12, walk: 5} satisfies Record<Sport, number>;

export function isGpsPoint(value: unknown): value is GpsPoint {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Partial<GpsPoint>;
  return typeof p.lat === 'number' && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90
    && typeof p.lon === 'number' && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180
    && typeof p.t === 'number' && Number.isFinite(p.t) && p.t >= 0
    && typeof p.accuracy === 'number' && Number.isFinite(p.accuracy) && p.accuracy >= 0
    && (p.altitude === undefined || typeof p.altitude === 'number' && Number.isFinite(p.altitude))
    && (p.breakBefore === undefined || typeof p.breakBefore === 'boolean');
}

/** Great-circle distance. Sine uses the shorter arc even across the antimeridian. */
export function distanceBetween(a: GpsPoint, b: GpsPoint): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}

/**
 * Conservative product heuristics, not hardware enhancement or proof of GPS accuracy.
 * The caller rejects cached fixes against its own current clock and requests high accuracy.
 * Mark the first fix after a manual pause as breakBefore; the flag must survive rejected fixes.
 */
export function acceptPosition(points: readonly GpsPoint[], candidate: GpsPoint, sport: Sport): GpsPoint | null {
  if (!isGpsPoint(candidate) || candidate.accuracy > MAX_ACCURACY_M) return null;
  const last = points.at(-1);
  if (!last) return {...candidate, breakBefore: true};
  const elapsedMs = candidate.t - last.t;
  if (elapsedMs <= 0) return null;
  if (candidate.breakBefore || elapsedMs >= GAP_MS) return {...candidate, breakBefore: true};
  const m = distanceBetween(last, candidate);
  // A fixed minimum avoids accumulating tiny stationary drift. The precision-dependent
  // floor is capped so a slow walk can still accumulate movement over several fixes.
  const jitter = Math.min(10, Math.max(3, (last.accuracy + candidate.accuracy) * .35));
  if (m < jitter || m * 1_000 / elapsedMs > SEGMENT_SPEED_CEILING[sport]) return null;
  return {...candidate};
}

/**
 * Unobserved sections are not joined or imputed. The timer supplies active elapsed
 * time; split durations are interpolated only within contiguous recorded movement.
 * An observed partial split (>=50 m) remains recognisable by its actual distance.
 */
export function summarizeTrack(points: readonly GpsPoint[], activeMs: number): TrackSummary {
  let total = 0;
  let legDistance = 0;
  let legSeconds = 0;
  let previous: GpsPoint | undefined;
  const splits: TrackSplit[] = [];
  function finishSplit() {
    if (legDistance >= MIN_SPLIT_DISTANCE_M && legSeconds > 0) {
      splits.push({distanceM: legDistance, seconds: legSeconds, paceSecondsPerKm: 1_000 * legSeconds / legDistance});
    }
    legDistance = 0;
    legSeconds = 0;
  }
  for (const point of points) {
    if (!isGpsPoint(point) || point.accuracy > MAX_ACCURACY_M) {
      finishSplit();
      previous = undefined;
      continue;
    }
    const before = previous;
    previous = point;
    const elapsedMs = before ? point.t - before.t : 0;
    if (!before || elapsedMs <= 0 || elapsedMs >= GAP_MS || point.breakBefore) {
      finishSplit();
      continue;
    }
    const m = distanceBetween(before, point);
    if (m === 0) continue;
    total += m;
    let left = m;
    while (left > 0) {
      const advance = Math.min(left, 1_000 - legDistance);
      legDistance += advance;
      legSeconds += elapsedMs / 1_000 * advance / m;
      left -= advance;
      if (legDistance >= 1_000 - 1e-8) finishSplit();
    }
  }
  finishSplit();
  const seconds = Number.isFinite(activeMs) ? Math.max(0, activeMs / 1_000) : 0;
  return {
    distanceM: total,
    seconds,
    paceSecondsPerKm: total >= MIN_SPLIT_DISTANCE_M && seconds > 0 ? 1_000 * seconds / total : null,
    splits,
  };
}

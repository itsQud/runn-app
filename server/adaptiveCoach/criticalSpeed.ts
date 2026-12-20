/** Offline-only field candidate. No provider access, persistence, plan or forecast integration.
 *
 * Fits distance = CS * elapsed time + D′. Multiple plausible maximal efforts
 * motivate the fit (Smyth & Muniz-Pumares, 2020, PMID 32472926). That study does
 * not validate these implementation gates, this sample protocol, or using the
 * estimate as training pace. Thresholds are deliberately restrictive pilot heuristics.
 */
export const CRITICAL_SPEED_VERSION = 'critical-speed-candidate-0.1.0';

export type OwnerCriticalSpeedEffort = Readonly<{
  id: string;
  source: 'owner-attested';
  ownerAttested: true;
  continuous: true;
  maximal: true;
  /** Completed instant and when the exact immutable observation became known to RUNN. */
  endedAt: string;
  knownAt: string;
  elapsedS: number;
  distanceM: number;
  measurement: 'marked-track' | 'measured-course' | 'calibrated-treadmill';
  /** Explicit comparable protocol/course/conditions attestation, not just device or sport name. */
  conditionsKey: string;
}>;

type FitDiagnostics = Readonly<{
  shortestS: number;
  longestS: number;
  rSquared: number;
  maxRelativeResidual: number;
  leaveOneOutMaxRelativePredictionError: number;
  leaveOneOutCsRangeMps: readonly [number, number];
  leaveOneOutDPrimeRangeM: readonly [number, number];
}>;

type Abstention = 'invalid-cutoff' | 'too-few-eligible-efforts' | 'conflicting-duplicate' |
  'incomparable-conditions' | 'efforts-too-close' | 'insufficient-duration-spread' |
  'implausible-fit' | 'poor-fit' | 'unstable-fit';

type BaseResult = { version: typeof CRITICAL_SPEED_VERSION; sampleCount: number };
export type CriticalSpeedResult =
  | (BaseResult & { status: 'insufficient-evidence'; reason: Abstention; criticalSpeedMps: null; dPrimeM: null; diagnostics: null; usedEffortIds: readonly [] })
  | (BaseResult & { status: 'experimental-estimate'; reason: null; criticalSpeedMps: number; dPrimeM: number; diagnostics: FitDiagnostics; usedEffortIds: readonly string[] });

const DAY = 86_400_000;
const MIN_TRIALS = 4;
const MAX_AGE_DAYS = 42;
const measurementTypes: readonly string[] = ['marked-track', 'measured-course', 'calibrated-treadmill'];
const parseInstant = (s: string) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(s) ||
    Number(s.slice(11, 13)) >= 24) return NaN;
  const ms = Date.parse(s);
  // Date.parse may normalize an impossible civil day rather than reject it.
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s.slice(0, 10) ? ms : NaN;
};
const validKey = (s: string) => typeof s === 'string' && s.length > 0 && s.length <= 120 && s.trim() === s;
type Eligible = OwnerCriticalSpeedEffort & { endedMs: number; knownMs: number };
type Fit = { cs: number; dPrime: number; r2: number; residual: number };
const predicted = (fit: Fit, time: number) => fit.cs * time + fit.dPrime;
const relativeError = (fit: Fit, row: Eligible) => Math.abs(predicted(fit, row.elapsedS) - row.distanceM) / row.distanceM;

function leastSquares(rows: readonly Eligible[]): Fit | null {
  const x = rows.reduce((a, e) => a + e.elapsedS, 0) / rows.length;
  const y = rows.reduce((a, e) => a + e.distanceM, 0) / rows.length;
  const xVar = rows.reduce((a, e) => a + (e.elapsedS - x) ** 2, 0);
  const yVar = rows.reduce((a, e) => a + (e.distanceM - y) ** 2, 0);
  if (!(xVar > 0 && yVar > 0)) return null;
  const cs = rows.reduce((a, e) => a + (e.elapsedS - x) * (e.distanceM - y), 0) / xVar;
  const dPrime = y - cs * x;
  const fit = { cs, dPrime, r2: 0, residual: 0 };
  const error = rows.reduce((a, e) => a + (e.distanceM - predicted(fit, e.elapsedS)) ** 2, 0);
  return {...fit, r2: 1 - error / yVar, residual: Math.max(...rows.map(e => relativeError(fit, e)))};
}

const plausible = (fit: Fit | null): fit is Fit =>
  fit != null && fit.cs >= 1.5 && fit.cs <= 7.5 && fit.dPrime >= 10 && fit.dPrime <= 800;
const rounded = (x: number, precision: number) => Number(x.toFixed(precision));
const reject = (reason: Abstention, sampleCount = 0): CriticalSpeedResult =>
  ({ version: CRITICAL_SPEED_VERSION, status: 'insufficient-evidence', reason, sampleCount, criticalSpeedMps: null, dPrimeM: null, diagnostics: null, usedEffortIds: [] });

export function estimateCriticalSpeed(input: Readonly<{ asOf: string; efforts: readonly OwnerCriticalSpeedEffort[] }>): CriticalSpeedResult {
  const cutoff = parseInstant(input.asOf);
  if (!Number.isFinite(cutoff)) return reject('invalid-cutoff');
  const byId = new Map<string, Eligible>();
  for (const e of input.efforts) {
    if (!e || e.source !== 'owner-attested' || e.ownerAttested !== true || e.continuous !== true || e.maximal !== true ||
      !validKey(e.id) || !validKey(e.conditionsKey) || !measurementTypes.includes(e.measurement) ||
      !Number.isFinite(e.elapsedS) || e.elapsedS < 120 || e.elapsedS > 900 ||
      !Number.isFinite(e.distanceM) || e.distanceM / e.elapsedS < 1.5 || e.distanceM / e.elapsedS > 10) continue;
    const endedMs = parseInstant(e.endedAt), knownMs = parseInstant(e.knownAt);
    if (!Number.isFinite(endedMs) || !Number.isFinite(knownMs) || endedMs > knownMs ||
      knownMs > cutoff || endedMs < cutoff - MAX_AGE_DAYS * DAY) continue;
    const duplicate = byId.get(e.id);
    if (duplicate) {
      // Exact replay is idempotent. Do not silently select one of two versions.
      if (duplicate.endedMs !== endedMs || duplicate.knownMs !== knownMs ||
        duplicate.elapsedS !== e.elapsedS || duplicate.distanceM !== e.distanceM ||
        duplicate.measurement !== e.measurement || duplicate.conditionsKey !== e.conditionsKey)
        return reject('conflicting-duplicate', byId.size);
      continue;
    }
    byId.set(e.id, {...e, endedMs, knownMs});
  }
  const rows = [...byId.values()].sort((a, b) => a.endedMs - b.endedMs);
  const n = rows.length;
  if (n < MIN_TRIALS) return reject('too-few-eligible-efforts', n);
  if (rows.some(e => e.conditionsKey !== rows[0].conditionsKey || e.measurement !== rows[0].measurement))
    return reject('incomparable-conditions', n);
  // A repeated label or effort with a different ID is not independent evidence.
  if (rows.some((e, i) => i > 0 && e.endedMs - rows[i - 1].endedMs < DAY * 1.5))
    return reject('efforts-too-close', n);
  const times = [...new Set(rows.map(e => e.elapsedS))].sort((a, b) => a - b);
  const shortestS = times[0], longestS = times.at(-1)!;
  // Ensure actual information from short, medium and long continuous trials.
  if (times.length < MIN_TRIALS || shortestS > 270 || longestS < 600 || longestS / shortestS < 2.5 ||
    times.some((t, i) => i > 0 && t - times[i - 1] < 30))
    return reject('insufficient-duration-spread', n);
  const fit = leastSquares(rows);
  if (!plausible(fit) || rows.some(e => fit.cs >= e.distanceM / e.elapsedS)) return reject('implausible-fit', n);
  if (fit.r2 < 0.985 || fit.residual > 0.03) return reject('poor-fit', n);

  const cs: number[] = [], dPrime: number[] = [];
  let looError = 0;
  for (let i = 0; i < n; i++) {
    const alternative = leastSquares(rows.filter((_e, index) => index !== i));
    if (!plausible(alternative) ||
      Math.abs(alternative.cs - fit.cs) / fit.cs > 0.06 ||
      Math.abs(alternative.dPrime - fit.dPrime) > Math.max(35, fit.dPrime * 0.35))
      return reject('unstable-fit', n);
    looError = Math.max(looError, relativeError(alternative, rows[i]));
    if (looError > 0.06) return reject('unstable-fit', n);
    cs.push(alternative.cs);
    dPrime.push(alternative.dPrime);
  }
  return {
    version: CRITICAL_SPEED_VERSION, status: 'experimental-estimate', reason: null, sampleCount: n,
    usedEffortIds: rows.map(e => e.id),
    criticalSpeedMps: rounded(fit.cs, 2), dPrimeM: rounded(fit.dPrime, 0),
    diagnostics: {
      shortestS, longestS, rSquared: rounded(fit.r2, 4), maxRelativeResidual: rounded(fit.residual, 4),
      leaveOneOutMaxRelativePredictionError: rounded(looError, 4),
      leaveOneOutCsRangeMps: [rounded(Math.min(...cs), 2), rounded(Math.max(...cs), 2)],
      leaveOneOutDPrimeRangeM: [rounded(Math.min(...dPrime), 0), rounded(Math.max(...dPrime), 0)],
    },
  };
}

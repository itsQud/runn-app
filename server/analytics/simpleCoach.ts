// Simple Runn program: a free, built-in coach. No API, no network: it turns the
// runner's recent performance into the next weeks of training with plain rules.
//
//  - Start volume = what the runner actually ran (6-week average, weighted toward
//    the last two weeks). After a break it eases back in.
//  - Growth depends on plan adherence: struggling runners hold steady.
//  - Every 4th week is lighter. Goal races get a taper and the race itself.
//  - Paces come from current fitness (VDOT), never from the goal.
//  - "Can't train" days stay free (a long run moves to a free day nearby);
//    "low" days become short recovery runs.
//  - Bad recovery this morning (short sleep, high resting HR, low HRV): the first
//    day of the plan is easy instead of hard.

import type { Availability, Workout } from './compliance.ts';
import { addDays, daysBetween, startOfWeek } from './dates.ts';
import { paceAtFraction, timeForVdot } from './fitness.ts';
import { dayLabel, num, t } from '../i18n.ts';

export type Quality = 'mixed' | 'intervals' | 'sprints' | 'hills' | 'tempo';

export interface CoachPlan {
  assessment: string;
  message: string;
  weeks: { weekStart: string; focus: string; targetKm: number }[];
  workouts: Omit<Workout, 'id'>[];
  adjustments: string[];
}

export interface SimpleCoachInput {
  from: string;
  to: string;
  daysPerWeek: number;
  longRunDay: number | null; // 0 = Monday … 6 = Sunday
  quality: Quality;
  vdot: number | null;
  vdotMonthAgo: number | null;
  avgWeeklyKm6w: number;
  last14Km: number;
  longestRunKm: number;
  adherence: number | null; // 0–1 over the last 6 weeks
  goal?: { raceName: string; raceDate: string; distanceM: number; targetTimeS: number; outlook?: string };
  availability: Availability[];
  /** This morning's recovery from the watch (sleep, resting HR, HRV, Body Battery). */
  recovery?: { level: 'good' | 'fair' | 'poor'; reasons: string[] } | null;
}

type Role = 'long' | 'q1' | 'q2' | 'easy' | 'recovery';

// Training days relative to the long run (days before it) for each count.
const TEMPLATES: Record<number, [number, Role][]> = {
  2: [[0, 'long'], [3, 'q1']],
  3: [[0, 'long'], [5, 'q1'], [3, 'easy']],
  4: [[0, 'long'], [5, 'q1'], [4, 'easy'], [2, 'easy']],
  5: [[0, 'long'], [6, 'easy'], [5, 'q1'], [3, 'q2'], [2, 'easy']],
  6: [[0, 'long'], [6, 'easy'], [5, 'q1'], [4, 'easy'], [3, 'q2'], [1, 'recovery']],
  7: [[0, 'long'], [6, 'easy'], [5, 'q1'], [4, 'easy'], [3, 'q2'], [2, 'easy'], [1, 'recovery']],
};

const QUALITY_LABEL: Record<Quality, () => string> = {
  mixed: () => t('tempo and intervals'),
  intervals: () => t('intervals'),
  sprints: () => t('sprints'),
  hills: () => t('hill repeats'),
  tempo: () => t('tempo runs'),
};

const r05 = (x: number) => Math.round(x * 2) / 2;
const r1 = (x: number) => Math.round(x * 10) / 10;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const fmtPace = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return sec === 60 ? `${m + 1}:00` : `${m}:${String(sec).padStart(2, '0')}`;
};
const fmtTime = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h}:${String(m).padStart(2, '0')}` : `${m} min`;
};
const dayName = dayLabel;

function raceProfile(distanceM: number) {
  if (distanceM >= 30000) return { capKm: 85, longCapKm: 32, taper: [0.8, 0.65, 0.45] };
  if (distanceM >= 15000) return { capKm: 60, longCapKm: 21, taper: [0.75, 0.5] };
  if (distanceM >= 8000) return { capKm: 50, longCapKm: 16, taper: [0.6] };
  return { capKm: 45, longCapKm: 12, taper: [0.6] };
}

export function simplePlan(input: SimpleCoachInput): CoachPlan {
  const daysPerWeek = clamp(Math.round(input.daysPerWeek), 2, 7);
  const L = input.longRunDay ?? 6;
  const goal = input.goal && input.goal.raceDate >= input.from && input.goal.raceDate <= input.to ? input.goal : undefined;
  const profile = input.goal ? raceProfile(input.goal.distanceM) : undefined;
  const avail = new Map(input.availability.map((a) => [a.date, a]));
  const adjustments: string[] = [];

  // ---- Where the runner is now ----
  const avg6 = input.avgWeeklyKm6w;
  const recent = input.last14Km / 2;
  const returning = avg6 >= 8 && recent < avg6 * 0.4;
  const newRunner = avg6 < 5 && recent < 5;
  let base = newRunner ? daysPerWeek * 3.5 : returning ? Math.max(recent, avg6 * 0.6) : avg6 * 0.6 + recent * 0.4;
  if (input.adherence != null && input.adherence < 0.6) base *= 0.9;
  base = Math.max(base, daysPerWeek * 3);
  const growth = returning ? 0.1 : input.adherence == null ? 0.06 : input.adherence < 0.6 ? 0 : input.adherence < 0.8 ? 0.05 : 0.08;
  const volCap = returning ? Math.max(avg6, base) : profile ? Math.max(profile.capKm, base) : Math.max(base * 1.3, base + 8);

  const pace = input.vdot
    ? {
        recovery: paceAtFraction(input.vdot, 0.62),
        easy: paceAtFraction(input.vdot, 0.68),
        long: paceAtFraction(input.vdot, 0.72),
        marathon: timeForVdot(42195, input.vdot) / 42.195,
        tempo: paceAtFraction(input.vdot, 0.88),
        interval: paceAtFraction(input.vdot, 0.975),
      }
    : null;
  const goalPace = input.goal ? input.goal.targetTimeS / (input.goal.distanceM / 1000) : null;
  const at = (p: number | undefined, effort: string) => (p ? `${fmtPace(p)}/km` : effort);

  // ---- Weekly volumes and long runs ----
  const weekStarts: string[] = [];
  for (let w = startOfWeek(input.from); w <= input.to; w = addDays(w, 7)) weekStarts.push(w);
  const raceWeekIdx = goal ? weekStarts.indexOf(startOfWeek(goal.raceDate)) : -1;
  const taper = goal && profile ? profile.taper : [];
  const longStart = clamp(Math.min(input.longestRunKm || base * 0.3, base * 0.45), Math.min(4, base * 0.4), 40);
  const longCap = profile ? profile.longCapKm : clamp(Math.max(input.longestRunKm * 1.25, longStart + 3), 5, 25);

  interface WeekPlan { start: string; vol: number; long: number; phase: 'build' | 'recovery' | 'taper' | 'race'; q2: boolean; buildIdx: number }
  const weeks: WeekPlan[] = [];
  let lastBuildVol = base;
  let lastBuildLong = longStart;
  let buildIdx = 0;
  // A partial first week (the block starts mid-week) is a lead-in: it doesn't advance the build.
  const leadIn = weekStarts[0] < input.from ? 1 : 0;
  weekStarts.forEach((start, i) => {
    const n = i - leadIn; // index among full weeks
    const toRace = raceWeekIdx >= 0 ? raceWeekIdx - i : Infinity;
    if (toRace >= 0 && toRace < taper.length) {
      const f = taper[taper.length - 1 - toRace];
      weeks.push({ start, vol: lastBuildVol * f, long: lastBuildLong * Math.max(0.5, f), phase: toRace === 0 ? 'race' : 'taper', q2: false, buildIdx });
      return;
    }
    if (n > 0 && (n + 1) % 4 === 0) {
      weeks.push({ start, vol: lastBuildVol * 0.75, long: lastBuildLong * 0.75, phase: 'recovery', q2: false, buildIdx });
      return;
    }
    const vol = n <= 0 ? base : Math.min(volCap, lastBuildVol * (1 + growth));
    const long = n <= 0 ? longStart : Math.min(longCap, lastBuildLong + 1.5);
    lastBuildVol = vol;
    lastBuildLong = long;
    weeks.push({ start, vol, long, phase: 'build', q2: daysPerWeek >= 5 && (input.adherence ?? 0.75) >= 0.7, buildIdx: n <= 0 ? 0 : buildIdx++ });
    if (n === 0) buildIdx = 1;
  });

  // ---- Sessions ----
  const workouts: Omit<Workout, 'id'>[] = [];
  const planned = new Set<string>();

  const qualitySession = (k: number, km: number): Omit<Workout, 'id' | 'date'> => {
    const kind = input.quality === 'mixed' ? (k % 2 === 0 ? 'tempo' : 'intervals') : input.quality;
    const s = Math.min(k, 3);
    switch (kind) {
      case 'tempo': {
        const min = 15 + 5 * s;
        return { kind: 'tempo', title: t('{min} min tempo', { min }), distanceM: km * 1000, paceSPerKm: pace?.tempo, notes: t('15 min easy, then {min} min at {at}, 10 min easy cool-down.', { min, at: at(pace?.tempo, t('comfortably hard effort (you could say a few words)')) }) };
      }
      case 'intervals': {
        const reps = 5 + s;
        return { kind: 'intervals', title: `${reps} × 800 m`, distanceM: km * 1000, paceSPerKm: pace?.interval, notes: t('15 min easy warm-up, {reps} × 800 m at {at} with 400 m easy jog between, 10 min cool-down.', { reps, at: at(pace?.interval, t('hard but controlled effort')) }) };
      }
      case 'sprints': {
        const reps = 8 + 2 * s;
        return { kind: 'intervals', title: t('{reps} × 30 s sprints', { reps }), distanceM: km * 1000, paceSPerKm: pace?.easy, notes: t('20 min easy, then {reps} × 30 s fast and relaxed (about 90% effort, not all-out) with 90 s walk or jog between. Easy cool-down. The pace shown is for the easy parts.', { reps }) };
      }
      case 'hills': {
        const reps = 6 + 2 * s;
        return { kind: 'intervals', title: t('{reps} × 60 s hills', { reps }), distanceM: km * 1000, paceSPerKm: pace?.easy, notes: t('15 min easy to a steady hill, {reps} × 60 s uphill at hard effort, jog back down to recover. Easy cool-down. The pace shown is for the easy parts.', { reps }) };
      }
    }
    throw new Error('unknown quality');
  };

  const easyRun = (km: number, strides = false): Omit<Workout, 'id' | 'date'> => ({
    kind: 'easy',
    title: strides ? t('Easy run + strides') : t('Easy run'),
    distanceM: km * 1000,
    paceSPerKm: pace?.easy,
    notes: strides
      ? t('Easy at {at}, then 6 × 20 s relaxed strides with full recovery.', { at: at(pace?.easy, t('conversational effort')) })
      : t('Conversational, {at}.', { at: at(pace?.easy, t('you should be able to chat')) }),
  });

  weeks.forEach((wk, wi) => {
    const template = TEMPLATES[daysPerWeek];
    const slots = template
      .map(([offset, role]) => ({ date: addDays(wk.start, (L - offset + 7) % 7), role: role === 'q2' && !wk.q2 ? ('easy' as Role) : role }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const qCount = slots.filter((s) => s.role === 'q1' || s.role === 'q2').length;
    const qKm = clamp(wk.vol * 0.18, 5, 14);
    const longKm = clamp(wk.long, 3, wk.vol * (daysPerWeek <= 3 ? 0.5 : 0.4));
    const fillers = slots.filter((s) => s.role === 'easy' || s.role === 'recovery');
    const weight = fillers.reduce((sum, s) => sum + (s.role === 'recovery' ? 0.7 : 1), 0);
    const left = Math.max(0, wk.vol - longKm - qKm * qCount);
    const fillKm = (role: Role) => clamp(weight ? (left / weight) * (role === 'recovery' ? 0.7 : 1) : 4, 3, 16);

    for (const slot of slots) {
      let { date } = slot;
      if (date < input.from || date > input.to) continue;
      if (goal) {
        const toRace = daysBetween(date, goal.raceDate);
        if (toRace <= 1) continue; // race day added separately; rest the day before and after
      }
      let session: Omit<Workout, 'id' | 'date'>;
      if (slot.role === 'long') {
        if (wk.phase === 'race') session = easyRun(r05(Math.min(8, longKm)), true);
        else {
          const lateBuild = wk.phase === 'build' && wk.buildIdx >= 2 && goalPace && input.goal!.distanceM >= 15000 && input.goal!.outlook !== 'at_risk';
          const gpKm = input.goal && input.goal.distanceM >= 30000 ? 5 : 3;
          // Fuel advice only when this run will actually take more than 75 minutes
          // (planned distance × long-run pace; about 6:30/km when there is no pace yet).
          const minutes = (r05(longKm) * (pace?.long ?? 390)) / 60;
          const fuel = minutes > 75 ? ` ${t('This run takes over 75 minutes: take water and a gel.')}` : '';
          session = {
            kind: 'long',
            title: lateBuild ? t('Long run with {km} km at goal pace', { km: gpKm }) : t('Long run'),
            distanceM: r05(longKm) * 1000,
            paceSPerKm: pace?.long,
            notes: lateBuild
              ? t('Easy at {at}, then the last {km} km at goal pace {gp}/km.', { at: at(pace?.long, t('steady effort')), km: gpKm, gp: fmtPace(goalPace!) }) + fuel
              : t('Steady and relaxed, {at}.', { at: at(pace?.long, t('easy enough to talk')) }) + fuel,
          };
        }
      } else if (slot.role === 'q1' || slot.role === 'q2') {
        if (wk.phase === 'recovery') session = easyRun(r05(fillKm('easy')), true);
        else if (wk.phase === 'taper' || wk.phase === 'race') {
          session = goalPace
            ? { kind: 'tempo', title: t('3 × 1 km at goal pace'), distanceM: r05(Math.min(qKm, 8)) * 1000, paceSPerKm: goalPace, notes: t("15 min easy, 3 × 1 km at goal pace {gp}/km with 2 min jog, easy cool-down. Stay sharp, don't push.", { gp: fmtPace(goalPace) }) }
            : easyRun(r05(Math.min(qKm, 7)), true);
        } else if (slot.role === 'q2') {
          session = { kind: 'tempo', title: t('Progression run'), distanceM: r05(qKm) * 1000, paceSPerKm: pace?.marathon, notes: t('Start easy and get gradually faster; run the last 15 min around {at}.', { at: at(pace?.marathon, t('a strong but steady effort')) }) };
        } else session = qualitySession(wk.buildIdx, r05(qKm));
      } else if (slot.role === 'recovery') {
        session = { kind: 'recovery', title: t('Recovery run'), distanceM: r05(fillKm('recovery')) * 1000, paceSPerKm: pace?.recovery, notes: t('Very easy. Shorten it if your legs feel heavy.') };
      } else session = easyRun(r05(fillKm('easy')), wk.phase === 'build' && daysPerWeek <= 3);

      // Availability
      const flag = avail.get(date);
      if (flag?.status === 'unavailable') {
        if (slot.role === 'long' || slot.role === 'q1') {
          const alt = [-1, 1, -2, 2]
            .map((o) => addDays(date, o))
            .find((d) => d >= input.from && d <= input.to && !planned.has(d) && !slots.some((s) => s.date === d) && !avail.get(d) && (!goal || daysBetween(d, goal.raceDate) > 1));
          if (alt) {
            adjustments.push(t("Moved “{title}” from {from} to {to}: you can't train on {from}.", { title: session.title, from: dayName(date), to: dayName(alt) }));
            date = alt;
          } else {
            adjustments.push(t("No “{title}” on {day}: you marked it as can't train.", { title: session.title, day: dayName(date) }));
            continue;
          }
        } else {
          adjustments.push(t("{day} left free: you marked it as can't train.", { day: dayName(date) }));
          continue;
        }
      } else if (flag?.status === 'low' && session.kind !== 'easy' && session.kind !== 'recovery') {
        adjustments.push(t('{day} is a short recovery run: you asked for low intensity.', { day: dayName(date) }));
        session = { kind: 'recovery', title: t('Recovery run'), distanceM: Math.min(session.distanceM ?? 5000, 5000), paceSPerKm: pace?.recovery, notes: t('Keep it very easy and short, or skip it if you still feel off.') };
      } else if (flag?.status === 'low') {
        session = { ...session, distanceM: Math.min(session.distanceM ?? 5000, 5000), title: session.kind === 'easy' ? t('Short easy run') : session.title };
      }
      // Recovery from the watch: no hard session on the first day after a bad night.
      const rec = input.recovery;
      if (rec && rec.level !== 'good' && date === input.from && !flag && session.kind !== 'easy' && session.kind !== 'recovery' && session.kind !== 'race') {
        adjustments.push(t('{day}: easy instead of “{title}”, because your watch shows you are not recovered.', { day: dayName(date), title: session.title }));
        session =
          rec.level === 'poor'
            ? { kind: 'recovery', title: t('Recovery run'), distanceM: Math.min(session.distanceM ?? 5000, 5000), paceSPerKm: pace?.recovery, notes: t('Very easy and short. Sleep and recovery come first today.') }
            : easyRun(r05(Math.min((session.distanceM ?? 8000) / 1000, fillKm('easy'))), false);
      }
      planned.add(date);
      workouts.push({ date, ...session });
    }

    if (goal && wi === raceWeekIdx) {
      workouts.push({ date: goal.raceDate, kind: 'race', title: goal.raceName, distanceM: goal.distanceM, paceSPerKm: goalPace ?? undefined, notes: t('Goal pace {gp}/km ({time}). Start a little slower than goal pace for the first km or two.', { gp: fmtPace(goalPace!), time: fmtTime(goal.targetTimeS) }) });
    }
  });
  workouts.sort((a, b) => a.date.localeCompare(b.date));

  // ---- Words ----
  const weekTotals = weeks.map((wk) => workouts.filter((w) => startOfWeek(w.date) === wk.start && w.kind !== 'race').reduce((s, w) => s + (w.distanceM ?? 0), 0) / 1000);
  const longest = Math.max(0, ...workouts.filter((w) => w.kind === 'long').map((w) => (w.distanceM ?? 0) / 1000));
  const maxLongIdx = weeks.findIndex((wk) => workouts.some((w) => w.kind === 'long' && startOfWeek(w.date) === wk.start && (w.distanceM ?? 0) / 1000 === longest));

  const parts: string[] = [];
  if (newRunner) parts.push(t('There are hardly any runs in the last six weeks, so this starts gently.'));
  else {
    parts.push(
      returning
        ? t('You averaged {avg} km a week over the last six weeks, but only {last} km in the last two.', { avg: num(avg6), last: num(input.last14Km) })
        : t('You averaged {avg} km a week over the last six weeks and {recent} km a week over the last two.', { avg: num(avg6), recent: num(recent) }),
    );
  }
  if (input.recovery && input.recovery.level !== 'good') parts.push(`${t('Your watch shows you are not fully recovered today:')} ${input.recovery.reasons.join(' ')}`);
  parts.push(input.adherence != null ? t('You completed {pct}% of your planned sessions.', { pct: Math.round(input.adherence * 100) }) : t('There was no plan to compare against yet.'));
  if (input.vdot && pace) {
    const moved = input.vdotMonthAgo != null && Math.abs(input.vdot - input.vdotMonthAgo) >= 0.5;
    const vars = { vdot: num(input.vdot), before: input.vdotMonthAgo != null ? num(input.vdotMonthAgo) : '', easy: fmtPace(pace.easy) };
    parts.push(
      !moved
        ? t('Your fitness score is about {vdot}, which puts your easy pace around {easy}/km.', vars)
        : input.vdot > input.vdotMonthAgo!
          ? t('Your fitness score is about {vdot}, up from {before} a month ago, which puts your easy pace around {easy}/km.', vars)
          : t('Your fitness score is about {vdot}, down from {before} a month ago, which puts your easy pace around {easy}/km.', vars),
    );
  } else parts.push(t('Runs with heart rate or steady paces will let the program set exact paces; until then, go by feel.'));

  const vars = {
    start: Math.round(weekTotals[leadIn] ?? weekTotals[0] ?? base),
    peak: Math.round(Math.max(...weekTotals)),
    style: QUALITY_LABEL[input.quality](),
    long: num(r05(longest)),
  };
  const two = weeks.some((w) => w.q2);
  const msg: string[] = [];
  msg.push(
    weekTotals.length > 1
      ? two
        ? t('This block starts around {start} km a week and peaks near {peak} km, with one or two speed sessions a week ({style}) and a long run up to {long} km.', vars)
        : t('This block starts around {start} km a week and peaks near {peak} km, with one speed session a week ({style}) and a long run up to {long} km.', vars)
      : two
        ? t('This block is about {start} km a week, with one or two speed sessions a week ({style}) and a long run up to {long} km.', vars)
        : t('This block is about {start} km a week, with one speed session a week ({style}) and a long run up to {long} km.', vars),
  );
  if (returning) msg.push(t('You had a quieter couple of weeks, so it eases you back in before building.'));
  else if (input.adherence != null && input.adherence < 0.6) msg.push(t('The last plan was hard to fit in, so this one is a little lighter. Hitting most sessions beats a few big ones.'));
  if (weeks.some((w) => w.phase === 'recovery')) msg.push(t('Every fourth week is lighter so the work can sink in.'));
  if (input.goal) {
    const g = { time: fmtTime(input.goal.targetTimeS), race: input.goal.raceName };
    if (goal) msg.push(t('It tapers into race day so you arrive fresh for {time} at {race}.', g));
    else if (input.goal.outlook === 'on_track') msg.push(t("You're on track for {time} at {race}; consistency will keep you there.", g));
    else if (input.goal.outlook === 'within_reach') msg.push(t('{time} at {race} is within reach; steady weeks and the long runs matter most.', g));
    else if (input.goal.outlook === 'at_risk') msg.push(t('{time} at {race} looks ambitious from your current fitness, so this block builds safely rather than chasing the target pace.', g));
  }

  return {
    assessment: parts.join(' '),
    message: msg.join(' '),
    weeks: weeks.map((wk, i) => ({
      weekStart: wk.start,
      focus:
        wk.phase === 'race'
          ? t('Race week')
          : wk.phase === 'taper'
            ? t('Taper: less volume, stay sharp')
            : wk.phase === 'recovery'
              ? t('Lighter week to absorb')
              : i === leadIn
                ? returning || newRunner
                  ? t('Ease back in')
                  : t('Settle into the routine')
                : i < leadIn
                  ? t('Warm-up days')
                  : i === maxLongIdx
                    ? t('Longest run of the block')
                    : t('Build'),
      targetKm: r1(weekTotals[i] ?? 0),
    })),
    workouts,
    adjustments,
  };
}


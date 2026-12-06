// Reads the structure of a quality session from its notes, so it reaches the Garmin watch as steps
// (warm-up, N × interval + recovery, cool-down) instead of one long run. Every step becomes its own
// lap on the watch, so each interval and each recovery is recorded separately.
//
// Understands the way plans are written in Runn, in English and Lithuanian, e.g.
//   "Warm up 2 km · 5 × 1 km at 4:12/km with 2 min jog · cool down."
//   "Apšilimas 2 km · 4 × 1 km 4:12/km tempu su 2 min. lėtu bėgimu · atvėsimas."
//   "Warm up 2 km · 4 km at 4:34/km · cool down."            (tempo: one block)
//   "6 x 400 m @ 3:50/km, 90 s recovery"                      (trainer's own wording)
// When the notes don't describe a structure, the workout stays a single step.

import type { Workout } from '../analytics/compliance.ts';

export interface Step {
  type: 'warmup' | 'interval' | 'recovery' | 'cooldown';
  distanceM?: number;
  durationS?: number;
  paceSPerKm?: number;
}
export type Block = Step | { repeat: number; steps: Step[] };

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const UNIT = String.raw`(km|m|min|s|sek|sec)\b\.?`;
const num = (s: string) => Number(s.replace(',', '.'));

/** "2 km" → { distanceM: 2000 }, "90 s" → { durationS: 90 } */
function amount(value: string, unit: string): Pick<Step, 'distanceM' | 'durationS'> {
  const v = num(value);
  switch (unit.toLowerCase()) {
    case 'km':
      return { distanceM: Math.round(v * 1000) };
    case 'm':
      return { distanceM: Math.round(v) };
    case 'min':
      return { durationS: Math.round(v * 60) };
    default:
      return { durationS: Math.round(v) };
  }
}

const paceIn = (text: string) => {
  const m = /(\d{1,2}):(\d{2})\s*(?:min\s*)?\/\s*km/i.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
};

/** Length of a block in metres, guessing recoveries at an easy jog (6:30/km) when given in time. */
const metres = (s: Step) => s.distanceM ?? (s.durationS ? (s.durationS / 390) * 1000 : 0);

export function parseStructure(w: Pick<Workout, 'kind' | 'notes' | 'distanceM' | 'paceSPerKm'>): Block[] | null {
  if (w.kind !== 'intervals' && w.kind !== 'tempo') return null;
  const text = (w.notes ?? '').replace(/\s+/g, ' ');
  if (!text) return null;

  const blocks: Block[] = [];
  const warm = new RegExp(String.raw`(?:warm[\s-]?up|apšilimas|apšilimui)\s*:?\s*${NUM}\s*${UNIT}`, 'i').exec(text);
  if (warm) blocks.push({ type: 'warmup', ...amount(warm[1], warm[2]) });

  const reps = new RegExp(String.raw`(\d{1,2})\s*[×xX*]\s*${NUM}\s*${UNIT}`, 'i').exec(text);
  let main: Step[] = [];
  if (reps) {
    const after = text.slice(reps.index + reps[0].length);
    const pace = paceIn(after.slice(0, 40)) ?? w.paceSPerKm ?? undefined;
    const interval: Step = { type: 'interval', ...amount(reps[2], reps[3]), ...(pace ? { paceSPerKm: pace } : {}) };
    // Recovery: "with 2 min jog", "su 2 min. lėtu bėgimu", "90 s recovery", "/ 400 m jog"
    const rec =
      new RegExp(String.raw`(?:with|su|,|/|ir)\s*${NUM}\s*${UNIT}`, 'i').exec(after.slice(0, 80)) ??
      new RegExp(String.raw`${NUM}\s*${UNIT}\s*(?:recovery|jog|rest|poilsio|poilsis|lėto|lėtu|ramiai)`, 'i').exec(after.slice(0, 80));
    const recovery: Step = rec ? { type: 'recovery', ...amount(rec[1], rec[2]) } : { type: 'recovery', durationS: 90 };
    const n = Math.min(30, Math.max(1, Number(reps[1])));
    blocks.push({ repeat: n, steps: [interval, recovery] });
    main = Array.from({ length: n }, () => [interval, recovery]).flat();
  } else {
    // Tempo: one continuous block "4 km at 4:34/km" / "4 km 4:34/km tempu"
    const tempo = new RegExp(String.raw`${NUM}\s*(km|min)\b\.?\s*(?:at|@|po)?\s*(\d{1,2}:\d{2})\s*(?:min\s*)?\/\s*km`, 'i').exec(text);
    if (!tempo) return null;
    const step: Step = { type: 'interval', ...amount(tempo[1], tempo[2]), paceSPerKm: paceIn(tempo[0]) };
    blocks.push(step);
    main = [step];
  }

  if (/(cool[\s-]?down|atvėsimas|atvėsimui|atsipalaidavimas)/i.test(text)) {
    const cd = new RegExp(String.raw`(?:cool[\s-]?down|atvėsimas|atvėsimui)\s*:?\s*${NUM}\s*${UNIT}`, 'i').exec(text);
    if (cd) blocks.push({ type: 'cooldown', ...amount(cd[1], cd[2]) });
    else {
      // The rest of the planned distance, if it adds up; otherwise the runner ends it with the lap button.
      const used = (warm ? metres(blocks[0] as Step) : 0) + main.reduce((s, x) => s + metres(x), 0);
      const left = w.distanceM ? Math.round((w.distanceM - used) / 100) * 100 : 0;
      blocks.push(left >= 500 ? { type: 'cooldown', distanceM: left } : { type: 'cooldown' });
    }
  }
  return blocks;
}

// ---------- Garmin JSON ----------

const STEP_TYPE = { warmup: [1, 'warmup'], cooldown: [2, 'cooldown'], interval: [3, 'interval'], recovery: [4, 'recovery'] } as const;

function endOf(s: Step) {
  if (s.distanceM) return { endCondition: { conditionTypeId: 3, conditionTypeKey: 'distance' }, endConditionValue: s.distanceM };
  if (s.durationS) return { endCondition: { conditionTypeId: 2, conditionTypeKey: 'time' }, endConditionValue: s.durationS };
  return { endCondition: { conditionTypeId: 1, conditionTypeKey: 'lap.button' } };
}

/** Pace target ±10 s/km in metres per second (slower value first), as Garmin expects. */
export function paceTarget(paceSPerKm?: number | null) {
  return paceSPerKm
    ? {
        targetType: { workoutTargetTypeId: 6, workoutTargetTypeKey: 'pace.zone' },
        targetValueOne: +(1000 / (paceSPerKm + 10)).toFixed(3),
        targetValueTwo: +(1000 / Math.max(120, paceSPerKm - 10)).toFixed(3),
      }
    : { targetType: { workoutTargetTypeId: 1, workoutTargetTypeKey: 'no.target' } };
}

/** Garmin workoutSteps for the blocks; stepOrder runs through nested steps too. */
export function garminSteps(blocks: Block[]) {
  let order = 0;
  let group = 0;
  const exec = (s: Step) => ({
    type: 'ExecutableStepDTO',
    stepOrder: ++order,
    stepType: { stepTypeId: STEP_TYPE[s.type][0], stepTypeKey: STEP_TYPE[s.type][1] },
    ...endOf(s),
    ...paceTarget(s.type === 'interval' ? s.paceSPerKm : undefined),
  });
  return blocks.map((b) => {
    if (!('repeat' in b)) return exec(b);
    const stepOrder = ++order;
    const childStepId = ++group;
    return {
      type: 'RepeatGroupDTO',
      stepOrder,
      stepType: { stepTypeId: 6, stepTypeKey: 'repeat' },
      childStepId,
      numberOfIterations: b.repeat,
      smartRepeat: false,
      skipLastRestStep: true,
      endCondition: { conditionTypeId: 7, conditionTypeKey: 'iterations' },
      endConditionValue: b.repeat,
      workoutSteps: b.steps.map((s) => ({ ...exec(s), childStepId })),
    };
  });
}

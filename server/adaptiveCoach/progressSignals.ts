import type { CheckIn } from './engine.ts';
import type { observedLoadBaseline } from './loadBaseline.ts';

export type ProgressSignals = ReturnType<typeof progressSignals>;

type Input = {
  checkIn?: CheckIn;
  load: ReturnType<typeof observedLoadBaseline>;
  recentRecoveryDeviations: number;
  recoveryMeasuresAvailable: number;
  unresolvedPainWarning: boolean;
};

export function progressSignals({checkIn,load,recentRecoveryDeviations,recoveryMeasuresAvailable,unresolvedPainWarning}:Input) {
  const hasPain=unresolvedPainWarning||(checkIn!=null&&checkIn.pain!=='none');
  const fatigued=checkIn!=null&&checkIn.fatigue>=4;
  const recoveryConcerns=recentRecoveryDeviations>=2;
  const readiness=hasPain?'pain-reported':fatigued||recoveryConcerns?'review':
    checkIn?.fatigue!=null&&checkIn.fatigue<=2?'usual-reported':'insufficient';

  const current=load.trend[0]?.minutes??null;
  const reference=load.reference.minutes;
  // Descriptive screen, not an injury threshold. Require both a meaningful
  // difference from the comparable baseline and a value outside its usual spread.
  const unusuallyHigh=current!=null&&reference!=null&&reference.typical>0&&
    current>=reference.typical*1.25&&current-reference.typical>=15&&current>reference.betweenQuartiles[1];
  const overload=unusuallyHigh&&(fatigued||recoveryConcerns)?'multiple-signals':
    unusuallyHigh?'load-signal':reference&&current!=null&&(checkIn!=null||recoveryConcerns)?'no-combined-signal':'insufficient';

  return {
    readiness:{status:readiness,fatigue:checkIn?.fatigue??null},
    balance:{currentMinutes:current,typicalMinutes:reference?.typical??null,referenceWeeks:reference?.weeks??0,
      fatigue:checkIn?.fatigue??null,recoveryDeviations:recoveryMeasuresAvailable>0?recentRecoveryDeviations:null},
    overload:{status:overload,unusuallyHigh,recoveryConcerns,fatigued},
  } as const;
}

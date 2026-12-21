/** A profile setting is never inferred from an activity peak. */
export const maxHrSources = ['test','measurement','device_estimate','unknown'] as const;
export type MaxHrSource = typeof maxHrSources[number];
export const validProfileMaxHr = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 240;
export type MaxHrSettings = {maxHr?: number|null; maxHrSource?: MaxHrSource};
export const maxHrConfidence = (settings: MaxHrSettings) =>
  !validProfileMaxHr(settings.maxHr) ? 'unavailable' as const
    : settings.maxHrSource==='test'||settings.maxHrSource==='measurement' ? 'measured' as const
    : 'unverified' as const;
export function easyZoneFromMeasuredMax(settings: MaxHrSettings): [number,number]|undefined {
  if(maxHrConfidence(settings)!=='measured'||!validProfileMaxHr(settings.maxHr))return;
  // RUNN's existing 60–80% max-HR bands span easy/aerobic work. Guidance,
  // not a threshold measurement; prescribed RPE and explicit personal bands remain primary.
  return [Math.round(settings.maxHr*.6), Math.round(settings.maxHr*.8)];
}
export function activityPeakExceedsProfile(settings: MaxHrSettings, activityMaxHr?:number) {
  return validProfileMaxHr(settings.maxHr)&&activityMaxHr!=null&&Number.isFinite(activityMaxHr)&&
    activityMaxHr>=40&&activityMaxHr<=240&&activityMaxHr>settings.maxHr;
}

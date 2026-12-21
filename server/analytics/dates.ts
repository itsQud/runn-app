// Calendar dates as "YYYY-MM-DD" strings, computed in UTC so there are no
// daylight-saving surprises. "Today" uses the server's local clock, which for
// now is the same machine the runner uses.

export function todayLocal(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Only a valid IANA zone from the runner's device can override the existing local default. */
export function validTimeZone(zone:unknown):zone is string {
  if(typeof zone!=='string'||zone.length>100||!/^[A-Za-z0-9_+/-]+$/.test(zone))return false;
  try {new Intl.DateTimeFormat('en',{timeZone:zone});return true;} catch {return false;}
}
export function activityLocalDay(now:Date, zone?:string):string {
  if(!validTimeZone(zone))return todayLocal(now);
  const values=Object.fromEntries(new Intl.DateTimeFormat('en',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
  return [values.year,values.month,values.day].join('-');
}

const toUtc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (date: string, days: number) => fromUtc(toUtc(date) + days * 86400_000);
export const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / 86400_000);
/** 0 = Monday … 6 = Sunday */
export const weekdayMon0 = (date: string) => (new Date(toUtc(date)).getUTCDay() + 6) % 7;
export const startOfWeek = (date: string) => addDays(date, -weekdayMon0(date));

export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toUtc(s));

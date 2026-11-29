// Private calendar feed (iCalendar / .ics) of a runner's plan, for Google Calendar, Apple Calendar and
// Outlook. The calendar app subscribes to a secret URL and refreshes it on its own schedule
// (Google: every few hours), so plan changes show up there without any extra step.

import type { Workout } from './analytics/compliance.ts';
import { addDays, todayLocal } from './analytics/dates.ts';
import { num, t } from './i18n.ts';

const PAST_DAYS = 28; // keep the last four weeks visible in the calendar too

/** Escapes text for iCalendar (RFC 5545 §3.3.11). */
export function icsText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Folds a content line to 75 octets (RFC 5545 §3.1), never splitting a UTF-8 character. */
export function foldLine(line: string): string {
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    if (bytes + size > (out.length ? 74 : 75)) {
      out.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join('\r\n ');
}

const ymd = (date: string) => date.replace(/-/g, '');
const fmtPace = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export function feedWindow(today = todayLocal()) {
  return { from: addDays(today, -PAST_DAYS), to: '9999-12-31' };
}

export function buildIcs(o: { calendarName: string; workouts: Workout[]; appUrl: string; now?: Date }): string {
  const stamp = (o.now ?? new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Runn//Training plan//LT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(o.calendarName)}`,
    'X-WR-TIMEZONE:Europe/Vilnius',
    'REFRESH-INTERVAL;VALUE=DURATION:PT2H',
    'X-PUBLISHED-TTL:PT2H',
  ];
  for (const w of o.workouts) {
    if (w.kind === 'rest') continue;
    const facts = [
      w.distanceM ? `${num(w.distanceM / 1000)} km` : null,
      w.durationS ? `${Math.round(w.durationS / 60)} min` : null,
      w.paceSPerKm ? t('at {pace}/km', { pace: fmtPace(w.paceSPerKm) }) : null,
    ].filter(Boolean);
    const description = [facts.join(' · '), w.notes ?? '', `${t('Open in Runn')}: ${o.appUrl}`].filter(Boolean).join('\n\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${w.id}@runn`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(w.date)}`,
      `DTEND;VALUE=DATE:${ymd(addDays(w.date, 1))}`,
      `SUMMARY:${icsText(`🏃 ${w.title}${w.distanceM ? ` · ${num(w.distanceM / 1000)} km` : ''}`)}`,
      `DESCRIPTION:${icsText(description)}`,
      'TRANSP:TRANSPARENT', // all-day training doesn't block the day as busy
      `CATEGORIES:${icsText(t('Training'))}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

import { addDays as dfAddDays, differenceInCalendarDays, format as dfFormat, startOfWeek } from 'date-fns';
import type { ISODate } from '@/api/types';

/** Parse `YYYY-MM-DD` as a *local* date (no TZ shift). */
export function fromISO(s: ISODate): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function toISO(d: Date): ISODate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const todayISO = (): ISODate => toISO(new Date());

export function addDaysISO(s: ISODate, n: number): ISODate {
  return toISO(dfAddDays(fromISO(s), n));
}

export function diffDaysISO(a: ISODate, b: ISODate): number {
  return differenceInCalendarDays(fromISO(a), fromISO(b));
}

/** Monday of the week containing `s` (week_start in the API is always a Monday). */
export function mondayOf(s: ISODate | Date): ISODate {
  const d = typeof s === 'string' ? fromISO(s) : s;
  return toISO(startOfWeek(d, { weekStartsOn: 1 }));
}

/** Weekday index with Monday = 0 … Sunday = 6 (matches CalendarGroup.weekly_off). */
export function weekdayMon0(s: ISODate | Date): number {
  const d = typeof s === 'string' ? fromISO(s) : s;
  return (d.getDay() + 6) % 7;
}

export function eachDayISO(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  let cur = fromISO(from);
  const end = fromISO(to);
  while (cur <= end) {
    out.push(toISO(cur));
    cur = dfAddDays(cur, 1);
  }
  return out;
}

export const isWeekendISO = (s: ISODate, weeklyOff: number[] = [5, 6]) => weeklyOff.includes(weekdayMon0(s));

/** Count working days in [from, to] given weekly-off days and a holiday set. */
export function workingDaysBetween(from: ISODate, to: ISODate, weeklyOff: number[] = [5, 6], holidays: Set<string> = new Set()): number {
  if (to < from) return 0;
  return eachDayISO(from, to).filter((d) => !isWeekendISO(d, weeklyOff) && !holidays.has(d)).length;
}

let currentDateFormat = 'd MMM yyyy';
export const setDateFormat = (f: string) => { currentDateFormat = f; };
export const getDateFormat = () => currentDateFormat;

/** Format an ISO date with the user's chosen format (Settings → date format). */
export function formatDate(s: ISODate | null | undefined, fmt = currentDateFormat): string {
  if (!s) return '—';
  try {
    return dfFormat(fromISO(s), fmt);
  } catch {
    return s;
  }
}

export const formatShort = (s: ISODate | null | undefined) => (s ? dfFormat(fromISO(s), 'd MMM') : '—');

export function formatRange(a: ISODate | null | undefined, b: ISODate | null | undefined): string {
  if (!a && !b) return '—';
  // Drop the year from the first date only for the 'd MMM yyyy' style, so numeric formats stay consistent.
  if (a && b && a.slice(0, 4) === b.slice(0, 4) && currentDateFormat === 'd MMM yyyy') return `${formatShort(a)} – ${formatDate(b)}`;
  return `${formatDate(a)} – ${formatDate(b)}`;
}

/** "in 3 days", "2 days ago", "today". */
export function relativeDays(s: ISODate | null | undefined, from: ISODate = todayISO()): string {
  if (!s) return '—';
  const n = diffDaysISO(s, from);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

let currentWeekStart: 0 | 1 = 1;
/** UI week start (Settings → week start). 1 = Monday, 0 = Sunday. */
export const setWeekStart = (w: 0 | 1) => { currentWeekStart = w; };
export const getWeekStart = () => currentWeekStart;

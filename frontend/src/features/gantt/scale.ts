import { addDays, addMonths, format, startOfMonth, startOfQuarter, startOfYear, addQuarters, addYears } from 'date-fns';
import type { ISODate } from '@/api/types';
import { addDaysISO, diffDaysISO, fromISO, mondayOf, toISO } from '@/lib/dates';

export type Zoom = 'day' | 'week' | 'month' | 'quarter';

export const ZOOMS: { value: Zoom; label: string; pxPerDay: number }[] = [
  { value: 'day', label: 'Day', pxPerDay: 34 },
  { value: 'week', label: 'Week', pxPerDay: 15 },
  { value: 'month', label: 'Month', pxPerDay: 4.6 },
  { value: 'quarter', label: 'Quarter', pxPerDay: 1.7 },
];

export const pxPerDayOf = (z: Zoom) => ZOOMS.find((x) => x.value === z)!.pxPerDay;

export interface Scale {
  start: ISODate;
  end: ISODate;
  days: number;
  px: number;
  width: number;
  /** x of the left edge of a day */
  x: (d: ISODate) => number;
  /** date under an x coordinate */
  dateAt: (x: number) => ISODate;
}

export function makeScale(start: ISODate, end: ISODate, zoom: Zoom): Scale {
  const px = pxPerDayOf(zoom);
  const days = diffDaysISO(end, start) + 1;
  return {
    start, end, days, px, width: Math.ceil(days * px),
    x: (d) => diffDaysISO(d, start) * px,
    dateAt: (x) => addDaysISO(start, Math.floor(x / px)),
  };
}

/** Pad the data range so bars aren't glued to the edges, snapping to sensible boundaries. */
export function paddedRange(start: ISODate, end: ISODate, zoom: Zoom): { start: ISODate; end: ISODate } {
  const s = fromISO(start);
  const e = fromISO(end);
  switch (zoom) {
    case 'day': return { start: mondayOf(addDaysISO(start, -3)), end: toISO(addDays(e, 14)) };
    case 'week': return { start: mondayOf(addDaysISO(start, -7)), end: toISO(addDays(e, 35)) };
    case 'month': return { start: toISO(startOfMonth(addMonths(s, -1))), end: toISO(addDays(startOfMonth(addMonths(e, 3)), -1)) };
    case 'quarter': return { start: toISO(startOfQuarter(addQuarters(s, -1))), end: toISO(addDays(startOfQuarter(addQuarters(e, 3)), -1)) };
  }
}

export interface Tick { x: number; w: number; label: string; key: string; date: ISODate }

function ticksBy(scale: Scale, first: Date, next: (d: Date) => Date, label: (d: Date) => string): Tick[] {
  const out: Tick[] = [];
  const end = fromISO(scale.end);
  let cur = first;
  while (cur <= end) {
    const nxt = next(cur);
    const a = toISO(cur);
    const x0 = Math.max(0, scale.x(a));
    const x1 = Math.min(scale.width, scale.x(toISO(nxt)));
    if (x1 > x0) out.push({ x: x0, w: x1 - x0, label: label(cur), key: a, date: a });
    cur = nxt;
  }
  return out;
}

/** Two header tiers per zoom level. */
export function headerTicks(scale: Scale, zoom: Zoom): { top: Tick[]; bottom: Tick[] } {
  const s = fromISO(scale.start);
  switch (zoom) {
    case 'day':
      return {
        top: ticksBy(scale, startOfMonth(s), (d) => addMonths(d, 1), (d) => format(d, 'MMMM yyyy')),
        bottom: ticksBy(scale, s, (d) => addDays(d, 1), (d) => format(d, 'd')),
      };
    case 'week':
      return {
        top: ticksBy(scale, startOfMonth(s), (d) => addMonths(d, 1), (d) => format(d, 'MMM yyyy')),
        bottom: ticksBy(scale, fromISO(mondayOf(scale.start)), (d) => addDays(d, 7), (d) => format(d, 'd MMM')),
      };
    case 'month':
      return {
        top: ticksBy(scale, startOfYear(s), (d) => addYears(d, 1), (d) => format(d, 'yyyy')),
        bottom: ticksBy(scale, startOfMonth(s), (d) => addMonths(d, 1), (d) => format(d, 'MMM')),
      };
    case 'quarter':
      return {
        top: ticksBy(scale, startOfYear(s), (d) => addYears(d, 1), (d) => format(d, 'yyyy')),
        bottom: ticksBy(scale, startOfQuarter(s), (d) => addQuarters(d, 1), (d) => `Q${Math.floor(d.getMonth() / 3) + 1}`),
      };
  }
}

/**
 * SVG path for a dependency arrow. FS: from predecessor's end to successor's start.
 * SS: from predecessor's start to successor's start. Curves gracefully, and loops
 * around when the successor starts before the anchor point.
 */
export function arrowPath(x1: number, y1: number, x2: number, y2: number, type: 'FS' | 'SS', rowH: number): string {
  const out = type === 'FS' ? 1 : -1; // direction we leave the predecessor
  const gap = 10;
  if (type === 'FS' && x2 - x1 >= gap * 2) {
    const dx = Math.max(gap, (x2 - x1) / 2);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2 - 2} ${y2}`;
  }
  if (type === 'SS') {
    const lx = Math.min(x1, x2) - gap * 1.6;
    return `M ${x1} ${y1} C ${lx} ${y1}, ${lx} ${y2}, ${x2 - 2} ${y2}`;
  }
  // FS with successor starting before/near predecessor end: loop down between rows
  const midY = y1 + (y2 > y1 ? rowH / 2 : -rowH / 2);
  const ax = x1 + gap * out;
  const bx = x2 - gap;
  const r = 6;
  const down = y2 > y1 ? 1 : -1;
  return [
    `M ${x1} ${y1}`,
    `L ${ax - r} ${y1}`,
    `Q ${ax} ${y1} ${ax} ${y1 + r * down}`,
    `L ${ax} ${midY - r * down}`,
    `Q ${ax} ${midY} ${ax - r} ${midY}`,
    `L ${bx + r} ${midY}`,
    `Q ${bx} ${midY} ${bx} ${midY + r * down}`,
    `L ${bx} ${y2 - r * down}`,
    `Q ${bx} ${y2} ${bx + r} ${y2}`,
    `L ${x2 - 2} ${y2}`,
  ].join(' ');
}

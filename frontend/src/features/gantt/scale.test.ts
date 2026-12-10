import { describe, expect, it } from 'vitest';
import { previewPatch, type GanttRow } from './Gantt';
import { headerTicks, makeScale, paddedRange } from './scale';

describe('gantt scale', () => {
  it('maps dates to x and back', () => {
    const s = makeScale('2026-12-07', '2026-12-20', 'day');
    expect(s.days).toBe(14);
    expect(s.x('2026-12-07')).toBe(0);
    expect(s.x('2026-12-08')).toBe(s.px);
    expect(s.dateAt(s.px * 3 + 1)).toBe('2026-12-10');
  });
  it('pads ranges to week / month boundaries', () => {
    expect(paddedRange('2026-12-10', '2026-12-20', 'week').start).toBe('2026-11-30');
    expect(paddedRange('2026-12-10', '2027-01-20', 'month')).toEqual({ start: '2026-11-01', end: '2027-03-31' });
  });
  it('builds header ticks that cover the width', () => {
    const s = makeScale('2026-11-01', '2027-04-30', 'month');
    const t = headerTicks(s, 'month');
    expect(t.bottom.map((x) => x.label)).toEqual(['Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr']);
    expect(t.top.map((x) => x.label)).toEqual(['2026', '2027']);
    const total = t.bottom.reduce((a, b) => a + b.w, 0);
    expect(Math.abs(total - s.width)).toBeLessThan(1);
  });
});

describe('drag → pinned dates', () => {
  const row = { id: 1, start: '2026-12-07', end: '2026-12-11', isMilestone: false, pinnedStart: null, pinnedEnd: null } as unknown as GanttRow;
  it('move pins the start only (effort keeps the end)', () => {
    expect(previewPatch(row, 'move', 2)).toEqual({ pinned_start: '2026-12-09' });
  });
  it('move shifts an existing pinned end too', () => {
    expect(previewPatch({ ...row, pinnedEnd: '2026-12-11' }, 'move', -1)).toEqual({ pinned_start: '2026-12-06', pinned_end: '2026-12-10' });
  });
  it('resizing pins both ends', () => {
    expect(previewPatch(row, 'end', 3)).toEqual({ pinned_start: '2026-12-07', pinned_end: '2026-12-14' });
    expect(previewPatch(row, 'start', 10)).toEqual({ pinned_start: '2026-12-11', pinned_end: '2026-12-11' });
  });
});

import { describe, expect, it } from 'vitest';
import { addDaysISO, eachDayISO, mondayOf, weekdayMon0, workingDaysBetween } from './dates';
import { healthFromVariance, initials } from './format';

describe('dates', () => {
  it('computes monday of week', () => {
    expect(mondayOf('2026-12-10')).toBe('2026-12-07');
    expect(mondayOf('2026-12-13')).toBe('2026-12-07');
    expect(mondayOf('2026-12-14')).toBe('2026-12-14');
  });
  it('weekday Mon=0', () => {
    expect(weekdayMon0('2026-12-07')).toBe(0);
    expect(weekdayMon0('2026-12-13')).toBe(6);
  });
  it('adds days across months', () => {
    expect(addDaysISO('2026-12-30', 3)).toBe('2027-01-02');
  });
  it('counts working days excluding weekends and holidays', () => {
    expect(eachDayISO('2026-12-07', '2026-12-13')).toHaveLength(7);
    expect(workingDaysBetween('2026-12-07', '2026-12-13')).toBe(5);
    expect(workingDaysBetween('2026-12-07', '2026-12-13', [5, 6], new Set(['2026-12-08']))).toBe(4);
    expect(workingDaysBetween('2026-12-07', '2026-12-13', [4, 5, 6])).toBe(4);
  });
});

describe('format', () => {
  it('derives initials', () => {
    expect(initials('Ada Lovelace')).toBe('AL');
    expect(initials('Plato')).toBe('PL');
    expect(initials('Mary Ann Evans')).toBe('ME');
  });
  it('health thresholds', () => {
    expect(healthFromVariance(-2, false, 40)).toBe('on_track');
    expect(healthFromVariance(-10, false, 40)).toBe('at_risk');
    expect(healthFromVariance(-20, false, 40)).toBe('late');
    expect(healthFromVariance(0, true, 90)).toBe('late');
  });
});

import type { Health, Priority, ProjectStatus, TaskStatus } from '@/api/types';

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function pct(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return `${n.toFixed(digits)}%`;
}

export function signedPts(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined) return '—';
  const s = n.toFixed(digits);
  return `${n > 0 ? '+' : ''}${s} pts`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const plural = (n: number, word: string, pluralWord = `${word}s`) => `${n} ${n === 1 ? word : pluralWord}`;

export const days = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${+n.toFixed(1)}d`);

export const HEALTH_LABEL: Record<Health, string> = { on_track: 'On track', at_risk: 'At risk', late: 'Late' };
export const HEALTH_TONE: Record<Health, 'success' | 'warning' | 'danger'> = { on_track: 'success', at_risk: 'warning', late: 'danger' };

export const STATUS_LABEL: Record<TaskStatus, string> = {
  not_started: 'Not started', in_progress: 'In progress', blocked: 'Blocked', done: 'Done',
};
export const STATUS_TONE: Record<TaskStatus, 'neutral' | 'info' | 'danger' | 'success'> = {
  not_started: 'neutral', in_progress: 'info', blocked: 'danger', done: 'success',
};

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  planning: 'Planning', active: 'Active', on_hold: 'On hold', done: 'Done', archived: 'Archived',
};
export const PROJECT_STATUS_TONE: Record<ProjectStatus, 'neutral' | 'info' | 'warning' | 'success' | 'accent'> = {
  planning: 'neutral', active: 'accent', on_hold: 'warning', done: 'success', archived: 'neutral',
};

export const PRIORITY_LABEL: Record<Priority, string> = { low: 'Low', med: 'Medium', high: 'High', critical: 'Critical' };
export const PRIORITY_TONE: Record<Priority, 'neutral' | 'info' | 'warning' | 'danger'> = {
  low: 'neutral', med: 'info', high: 'warning', critical: 'danger',
};

/** Health per SPEC §4 from variance (actual − planned) and lateness. */
export function healthFromVariance(variance: number, pastEnd: boolean, percent: number): Health {
  if (variance < -15 || (pastEnd && percent < 100)) return 'late';
  if (variance < -5) return 'at_risk';
  return 'on_track';
}

export const WEEKDAYS_MON0 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

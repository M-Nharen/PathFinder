import { describe, expect, it } from 'vitest';
import { normalizePortfolio, normalizeProjectReport, normalizeWorkload } from './data';

describe('reports normalisers', () => {
  it('reads the real backend project report (flat shape)', () => {
    const r = normalizeProjectReport({
      project_id: 1, name: 'Atlas', code: 'ATL', color: '#2DD4BF', status: 'active', start: '2026-10-12', end: '2027-01-19',
      target_end_date: '2027-03-05', days_to_target: 85, percent: 67, planned_percent: 71, variance: -4, health: 'on_track',
      burnup: [{ week: '2026-10-12', actual: 0, planned: 6 }],
      per_person: [{ person_id: 2, name: 'Ben', task_count: 5, done_count: 5, weight: 21, done_days: 21, percent: 100 }],
      loan_impact: [{ loan_id: 1, person_id: 3, name: 'Chen', start: '2026-11-30', end: '2026-12-18', allocation_pct: 50, destination_project_id: null, destination_label: 'Orion', days: 7 }],
      leave_impact: [{ leave_id: 1, person_id: 1, name: 'Ana', leave_type: 'Annual', start: '2026-11-16', end: '2026-11-20', days: 5 }],
    });
    expect(r.project_id).toBe(1);
    expect(r.per_person[0].weight).toBe(21);
    expect(r.loan_impact[0].destination).toBe('Orion');
    expect(r.loan_days).toBe(7);
    expect(r.leave_days).toBe(5);
  });

  it('reads the mock project report (nested project)', () => {
    const r = normalizeProjectReport({
      project: { id: 2, name: 'Beacon', code: 'BCN', color: '#FB7185', status: 'active', start_date: '2026-11-09', computed_end: '2026-12-23', target_end_date: null },
      percent: 40, planned_percent: 60, variance: -20, health: 'late', days_to_target: null, burnup: [], phases: [],
      late_tasks: [{ task_id: 5, name: 'X', assignee_id: null, end: '2026-12-01', percent: 10, planned_percent: 50, variance: -40 }],
      at_risk: [], per_person: [{ person_id: 1, name: 'A', tasks: 2, effort_days: 10, percent: 50 }],
      milestones: [{ task_id: 9, name: 'M', date: '2026-12-20', done: false, is_critical: true }], leave_days: 3, loan_days: 1.5,
    });
    expect(r.name).toBe('Beacon');
    expect(r.end).toBe('2026-12-23');
    expect(r.per_person[0]).toMatchObject({ task_count: 2, weight: 10, done_days: 5 });
    expect(r.late_tasks[0].path).toEqual([]);
    expect(r.leave_days).toBe(3);
  });

  it('reads both portfolio shapes', () => {
    const real = normalizePortfolio({
      as_of: '2026-12-10',
      kpis: { project_count: 2, active_projects: 2, avg_percent: 66, avg_planned_percent: 79, on_track: 1, at_risk: 0, late: 1, late_tasks: 8, overloaded_people: 1, people_on_leave_this_week: 1 },
      projects: [{ project_id: 1, name: 'A', code: 'A', color: '#000', status: 'active', percent: 50, planned_percent: 60, variance: -10, health: 'at_risk' }],
      overloaded_people: [{ person_id: 4, name: 'Dana', days: 8, first_day: '2026-12-10' }],
    });
    expect(real.kpis.late_tasks).toBe(8);
    expect(real.projects[0].health).toBe('at_risk');
    const mock = normalizePortfolio({
      projects: [{ project: { id: 1, name: 'A', code: 'A', color: '#000', status: 'active' }, percent: 50, planned_percent: 80, variance: -30, health: 'late', computed_end: null }],
      totals: { projects: 1, active: 1, on_track: 0, at_risk: 0, late: 1, tasks: 3, overdue_tasks: 2, people: 4, overloaded_people: 0 },
    });
    expect(mock.projects[0].project_id).toBe(1);
    expect(mock.kpis).toMatchObject({ project_count: 1, late: 1, late_tasks: 2, avg_percent: 50 });
  });

  it('reads workload days as a date map (real) or an array (mock)', () => {
    const dates = ['2026-12-07', '2026-12-08'];
    const real = normalizeWorkload({ start: dates[0], end: dates[1], dates, people: [{ person_id: 1, name: 'A', days: { '2026-12-07': { capacity: 1, load: 1.5 }, '2026-12-08': { capacity: 0.5, load: 0 } } }] });
    const mock = normalizeWorkload({ from: dates[0], to: dates[1], dates, people: [{ person_id: 1, name: 'A', days: [{ capacity: 1, load: 1.5 }, { capacity: 0.5, load: 0 }] }] });
    expect(real).toEqual(mock);
    expect(real.from).toBe('2026-12-07');
  });
});

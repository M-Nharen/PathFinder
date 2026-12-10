/**
 * The backend (A) and the mock/types.ts (B) disagree on a few response shapes used
 * by the dashboard. Read both until integration (F) reconciles them.
 */
import type { ID, ISODate, WeekProgressResponse, WorkloadCell, WorkloadResponse } from '@/api/types';

export interface WorkloadPerson { personId: ID; name: string; cells: { date: ISODate; capacity: number; load: number }[] }

export function normalizeWorkload(w: WorkloadResponse | undefined): WorkloadPerson[] {
  if (!w) return [];
  const dates = w.dates ?? [];
  return (w.people ?? []).map((p) => {
    const raw = p.days as unknown;
    const cells = Array.isArray(raw)
      ? (raw as WorkloadCell[]).map((c, i) => ({ date: dates[i], capacity: c.capacity, load: c.load }))
      : dates.map((d) => {
          const c = (raw as Record<string, WorkloadCell>)[d] ?? { capacity: 0, load: 0 };
          return { date: d, capacity: c.capacity, load: c.load };
        });
    return { personId: p.person_id, name: p.name, cells };
  });
}

export interface WeekTask {
  taskId: ID; projectId: ID; projectName: string; name: string; path: string[];
  assigneeId: ID | null; start: ISODate | null; end: ISODate | null; percent: number; planned: number; status: string;
}

export function normalizeWeek(r: WeekProgressResponse | undefined): WeekTask[] {
  if (!r) return [];
  type Loose = Record<string, unknown>;
  const raw = ((r as unknown as Loose).rows ?? (r as unknown as Loose).tasks ?? []) as Loose[];
  return raw.map((t) => ({
    taskId: t.task_id as ID,
    projectId: t.project_id as ID,
    projectName: (t.project_name as string) ?? '',
    name: t.name as string,
    path: (t.path as string[]) ?? [],
    assigneeId: ((t.assignee_id ?? t.effective_assignee_id) as ID | null) ?? null,
    start: ((t.start ?? t.computed_start) as ISODate | null) ?? null,
    end: ((t.end ?? t.computed_end) as ISODate | null) ?? null,
    percent: Number(t.current_percent ?? t.percent ?? 0),
    planned: Number(t.planned_percent ?? 0),
    status: (t.status as string) ?? 'not_started',
  }));
}

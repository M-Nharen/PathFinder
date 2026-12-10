import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { peopleApi, qk, type ID } from '@/api';
import { Badge, Button, Card, EmptyState, IconButton, Segmented, Skeleton, Tooltip } from '@/components/ui';
import { cn } from '@/lib/cn';
import { addDaysISO, diffDaysISO, fromISO, mondayOf, todayISO } from '@/lib/dates';
import { STATUS_LABEL, STATUS_TONE } from '@/lib/format';
import { useLookups } from '@/lib/useSettings';
import { scheduleDays } from '../shared/normalize';

type Span = '6w' | '12w' | '26w';
const WEEKS: Record<Span, number> = { '6w': 6, '12w': 12, '26w': 26 };

interface Bar { task_id: ID; project_id: ID; name: string; start: string; end: string; alloc: number; percent?: number; status?: keyof typeof STATUS_LABEL }

/** Personal cross-project timeline built from the person's daily schedule + summary. */
export function TimelineTab({ personId }: { personId: ID }) {
  const [span, setSpan] = useState<Span>('12w');
  const [anchor, setAnchor] = useState(() => addDaysISO(mondayOf(todayISO()), -14));
  const weeks = WEEKS[span];
  const from = anchor;
  const to = addDaysISO(anchor, weeks * 7 - 1);
  const { projectById } = useLookups();
  const navigate = useNavigate();
  const sched = useQuery({ queryKey: qk.personSchedule(personId, from, to), queryFn: () => peopleApi.schedule(personId, from, to), placeholderData: (p) => p });
  const summary = useQuery({ queryKey: qk.personSummary(personId), queryFn: () => peopleApi.summary(personId) });
  const days = useMemo(() => scheduleDays(sched.data), [sched.data]);

  const bars = useMemo(() => {
    const info = new Map<number, { percent: number; status: Bar['status'] }>();
    for (const t of [...(summary.data?.active_tasks ?? []), ...(summary.data?.upcoming ?? []), ...(summary.data?.overdue ?? [])]) info.set(t.task_id, { percent: t.percent, status: t.status });
    const m = new Map<number, Bar>();
    for (const d of days) for (const t of d.tasks) {
      const b = m.get(t.task_id);
      if (!b) m.set(t.task_id, { task_id: t.task_id, project_id: t.project_id, name: t.name, start: d.date, end: d.date, alloc: t.allocation, ...info.get(t.task_id) });
      else { b.end = d.date; b.alloc = Math.max(b.alloc, t.allocation); }
    }
    return [...m.values()].sort((a, b) => a.project_id - b.project_id || a.start.localeCompare(b.start));
  }, [days, summary.data]);

  const groups = useMemo(() => {
    const g = new Map<number, Bar[]>();
    for (const b of bars) g.set(b.project_id, [...(g.get(b.project_id) ?? []), b]);
    return [...g.entries()];
  }, [bars]);

  const total = weeks * 7;
  const pos = (d: string) => (diffDaysISO(d, from) / total) * 100;
  const today = todayISO();
  const todayIn = today >= from && today <= to;
  const months = useMemo(() => {
    const out: { label: string; left: number }[] = [];
    for (let i = 0; i < total; i++) {
      const d = addDaysISO(from, i);
      if (i === 0 || d.endsWith('-01')) out.push({ label: format(fromISO(d), i === 0 || d.slice(5, 7) === '01' ? 'MMM yyyy' : 'MMM'), left: (i / total) * 100 });
    }
    return out;
  }, [from, total]);

  return (
    <Card padded={false} className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3">
        <div className="flex items-center gap-1">
          <IconButton label="Earlier" variant="secondary" size="sm" onClick={() => setAnchor(addDaysISO(anchor, -7 * Math.ceil(weeks / 3)))}><ChevronLeft className="h-4 w-4" /></IconButton>
          <IconButton label="Later" variant="secondary" size="sm" onClick={() => setAnchor(addDaysISO(anchor, 7 * Math.ceil(weeks / 3)))}><ChevronRight className="h-4 w-4" /></IconButton>
          <Button size="sm" variant="ghost" onClick={() => setAnchor(addDaysISO(mondayOf(todayISO()), -14))}>Today</Button>
          <span className="ml-2 text-sm text-muted">{format(fromISO(from), 'd MMM yyyy')} – {format(fromISO(to), 'd MMM yyyy')}</span>
        </div>
        <Segmented size="sm" value={span} onChange={setSpan} items={[{ value: '6w', label: '6 weeks' }, { value: '12w', label: '12 weeks' }, { value: '26w', label: '6 months' }]} />
      </div>
      {sched.isLoading ? <div className="p-5"><Skeleton className="h-64 w-full" /></div> : bars.length === 0 ? (
        <EmptyState illustration="route" title="No scheduled work in this range" description="Move the window or assign tasks to this person." />
      ) : (
        <div className="relative">
          {/* axis */}
          <div className="grid border-b border-border/60" style={{ gridTemplateColumns: '15rem 1fr' }}>
            <div className="px-4 py-2 pf-label">Project · task</div>
            <div className="relative h-9">
              {months.map((m) => <span key={m.left} className="absolute top-2 border-l border-border/70 pl-1.5 text-[0.7rem] font-semibold text-muted" style={{ left: `${m.left}%` }}>{m.label}</span>)}
            </div>
          </div>
          <div className="relative">
            {/* background: weekends + today */}
            <div className="pointer-events-none absolute inset-y-0 right-0" style={{ left: '15rem' }}>
              {days.map((d, i) => (d.weekly_off || d.holiday) && (
                <div key={d.date} className={cn('absolute inset-y-0', d.holiday ? 'bg-holiday/10' : 'bg-weekend/30')} style={{ left: `${(i / total) * 100}%`, width: `${100 / total}%` }} />
              ))}
              {days.map((d, i) => d.leave && (
                <div key={`l${d.date}`} className="absolute inset-y-0 bg-warning/10" style={{ left: `${(i / total) * 100}%`, width: `${(d.leave.half_day === 'none' ? 1 : 0.5) * 100 / total}%` }} />
              ))}
              {todayIn && <div className="absolute inset-y-0 w-px bg-accent" style={{ left: `${pos(today) + 50 / total}%` }}><span className="absolute -top-0 left-1 text-[0.6rem] font-semibold uppercase text-accent">Today</span></div>}
            </div>
            {groups.map(([pid, list]) => {
              const proj = projectById.get(pid);
              return (
                <div key={pid}>
                  <div className="grid border-b border-border/40 bg-surface-2/40" style={{ gridTemplateColumns: '15rem 1fr' }}>
                    <div className="flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-text">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: proj?.color }} />{proj?.name ?? `Project ${pid}`}
                    </div>
                    <div />
                  </div>
                  {list.map((b) => {
                    const left = Math.max(0, pos(b.start));
                    const right = Math.min(100, pos(b.end) + 100 / total);
                    const color = proj?.color ?? '#2DD4BF';
                    return (
                      <div key={b.task_id} className="grid border-b border-border/30" style={{ gridTemplateColumns: '15rem 1fr' }}>
                        <button type="button" onClick={() => navigate(`/projects/${pid}?task=${b.task_id}`)} className="flex min-w-0 items-center gap-2 px-4 py-2 text-left text-sm hover:text-accent">
                          <span className="truncate">{b.name}</span>
                          {b.status && b.status !== 'not_started' && <Badge size="sm" tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</Badge>}
                        </button>
                        <div className="relative h-10">
                          <Tooltip content={<div className="space-y-0.5"><div className="font-medium">{b.name}</div><div>{format(fromISO(b.start), 'd MMM')} – {format(fromISO(b.end), 'd MMM')} · {Math.round(b.alloc * 100)}% allocation</div>{b.percent != null && <div>{Math.round(b.percent)}% complete</div>}</div>}>
                            <div
                              className="absolute top-2 h-6 overflow-hidden rounded-md border text-[0.7rem] font-medium leading-6 text-text shadow-sm"
                              style={{ left: `${left}%`, width: `max(${right - left}%, 6px)`, backgroundColor: `${color}26`, borderColor: `${color}80` }}
                            >
                              <div className="absolute inset-y-0 left-0" style={{ width: `${b.percent ?? 0}%`, backgroundColor: `${color}66` }} />
                              <span className="relative truncate px-2">{right - left > 8 ? `${Math.round(b.alloc * 100)}%${b.percent != null ? ` · ${Math.round(b.percent)}% done` : ''}` : ''}</span>
                            </div>
                          </Tooltip>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}

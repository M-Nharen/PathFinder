import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { AlertTriangle, Handshake, Palmtree, PartyPopper } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { peopleApi, qk, type ID } from '@/api';
import { Card, EmptyState, Skeleton, Tooltip } from '@/components/ui';
import { cn } from '@/lib/cn';
import { addDaysISO, fromISO, mondayOf, todayISO } from '@/lib/dates';
import { useLookups } from '@/lib/useSettings';
import { isOverloaded, scheduleDays, type DayN } from '../shared/normalize';
import { WeekNav } from '../shared/WeekNav';

const HALF_LABEL = { first: 'AM', second: 'PM', none: '' } as const;

export function WeekTab({ personId }: { personId: ID }) {
  const [week, setWeek] = useState(() => mondayOf(todayISO()));
  const to = addDaysISO(week, 6);
  const { projectById, leaveTypeById } = useLookups();
  const q = useQuery({ queryKey: qk.personSchedule(personId, week, to), queryFn: () => peopleApi.schedule(personId, week, to), placeholderData: (prev) => prev });
  const days = useMemo(() => scheduleDays(q.data), [q.data]);
  const today = todayISO();

  /** unique tasks across the week, in first-appearance order */
  const tasks = useMemo(() => {
    const m = new Map<number, { task_id: ID; project_id: ID; name: string }>();
    for (const d of days) for (const t of d.tasks) if (!m.has(t.task_id)) m.set(t.task_id, t);
    return [...m.values()].sort((a, b) => a.project_id - b.project_id);
  }, [days]);

  const hasLoans = days.some((d) => d.loans.length);
  const totalCap = days.reduce((s, d) => s + d.capacity, 0);
  const totalLoad = days.reduce((s, d) => s + (d.capacity > 0 ? d.load : 0), 0);
  const overDays = days.filter(isOverloaded).length;

  const shade = (d: DayN) => cn(
    d.holiday ? 'bg-holiday/10' : d.leave && d.leave.half_day === 'none' ? 'bg-warning/[0.07]' : d.weekly_off ? 'bg-weekend' : '',
    d.date === today && 'ring-1 ring-inset ring-accent/40',
  );

  return (
    <Card padded={false} className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3">
        <WeekNav week={week} onChange={setWeek} />
        <div className="flex items-center gap-4 text-xs text-muted">
          <span><b className="tabular-nums text-text">{totalLoad.toFixed(1)}</b> / {totalCap.toFixed(1)} days booked</span>
          {overDays > 0 && <span className="inline-flex items-center gap-1 text-danger"><AlertTriangle className="h-3.5 w-3.5" />Overloaded {overDays} day{overDays > 1 ? 's' : ''}</span>}
          <Legend />
        </div>
      </div>
      {q.isLoading ? <div className="p-5"><Skeleton className="h-56 w-full" /></div> : (
        <div className="overflow-x-auto">
          <div className="grid min-w-[760px]" style={{ gridTemplateColumns: '14rem repeat(7, minmax(5.5rem, 1fr))' }}>
            {/* header */}
            <div className="border-b border-border/60 px-4 py-2.5 pf-label">Task</div>
            {days.map((d) => (
              <div key={d.date} className={cn('border-b border-l border-border/60 px-2 py-2 text-center', shade(d))}>
                <div className={cn('text-[0.7rem] font-semibold uppercase tracking-wider', d.date === today ? 'text-accent' : 'text-muted')}>{format(fromISO(d.date), 'EEE')}</div>
                <div className={cn('text-sm font-semibold tabular-nums', d.date === today ? 'text-accent' : 'text-text')}>{format(fromISO(d.date), 'd MMM')}</div>
                <div className="mt-1 flex min-h-[1.25rem] flex-wrap justify-center gap-1">
                  {d.holiday && <Tooltip content={d.holiday}><span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-holiday/20 px-1.5 text-[0.65rem] font-medium text-text"><PartyPopper className="h-3 w-3 shrink-0" /><span className="truncate">{d.holiday}</span></span></Tooltip>}
                  {d.leave && (
                    <span className="inline-flex items-center gap-1 rounded px-1.5 text-[0.65rem] font-medium text-text" style={{ backgroundColor: `${leaveTypeById.get(d.leave.leave_type_id)?.color ?? '#F59E0B'}33` }}>
                      <Palmtree className="h-3 w-3" />{leaveTypeById.get(d.leave.leave_type_id)?.name?.split(' ')[0] ?? 'Leave'} {HALF_LABEL[d.leave.half_day]}
                    </span>
                  )}
                  {!d.holiday && !d.leave && d.weekly_off && <span className="text-[0.65rem] text-muted">Off</span>}
                </div>
              </div>
            ))}

            {/* task rows */}
            {tasks.length === 0 && (
              <div className="col-span-8 border-b border-border/40">
                <EmptyState compact illustration="calendar" title="Nothing scheduled this week" description="Tasks assigned to this person (directly or inherited) appear here." />
              </div>
            )}
            {tasks.map((t) => {
              const proj = projectById.get(t.project_id);
              return (
                <Row key={t.task_id}>
                  <div className="flex min-w-0 items-center gap-2 border-b border-border/40 px-4 py-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: proj?.color ?? 'rgb(var(--accent))' }} />
                    <div className="min-w-0">
                      <Link to={`/projects/${t.project_id}?task=${t.task_id}`} className="block truncate text-sm font-medium text-text hover:text-accent">{t.name}</Link>
                      <div className="truncate text-[0.7rem] text-muted">{proj?.code ?? proj?.name ?? `Project ${t.project_id}`}</div>
                    </div>
                  </div>
                  {days.map((d) => {
                    const cell = d.tasks.find((x) => x.task_id === t.task_id);
                    return (
                      <div key={d.date} className={cn('flex items-center justify-center border-b border-l border-border/40 p-1.5', shade(d))}>
                        {cell && (
                          <Tooltip content={`${t.name} · ${Math.round(cell.allocation * 100)}% of the day`}>
                            <span
                              className="inline-flex h-7 w-full items-center justify-center rounded-md text-xs font-semibold tabular-nums text-text"
                              style={{ backgroundColor: `${proj?.color ?? '#2DD4BF'}${cell.allocation >= 1 ? '55' : '30'}`, boxShadow: `inset 3px 0 0 ${proj?.color ?? '#2DD4BF'}` }}
                            >
                              {Math.round(cell.allocation * 100)}%
                            </span>
                          </Tooltip>
                        )}
                      </div>
                    );
                  })}
                </Row>
              );
            })}

            {hasLoans && (
              <Row>
                <div className="flex items-center gap-2 border-b border-border/40 px-4 py-2 text-sm text-muted"><Handshake className="h-4 w-4" />Lent out</div>
                {days.map((d) => (
                  <div key={d.date} className={cn('flex flex-col items-center justify-center gap-0.5 border-b border-l border-border/40 p-1.5', shade(d))}>
                    {!d.weekly_off && !d.holiday && d.loans.map((l, i) => (
                      <Tooltip key={i} content={`Lent to ${l.destination}`}>
                        <span className="w-full truncate rounded-md bg-info/15 px-1.5 py-1 text-center text-[0.7rem] font-medium text-info">{Math.round(l.allocation_pct)}% · {l.destination}</span>
                      </Tooltip>
                    ))}
                  </div>
                ))}
              </Row>
            )}

            {/* capacity footer */}
            <div className="px-4 py-3">
              <div className="pf-label">Capacity</div>
              <div className="text-[0.7rem] text-muted">booked / available</div>
            </div>
            {days.map((d) => <CapacityCell key={d.date} day={d} className={shade(d)} />)}
          </div>
        </div>
      )}
    </Card>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function CapacityCell({ day, className }: { day: DayN; className?: string }) {
  const over = isOverloaded(day);
  const max = Math.max(1, day.load, day.capacity);
  return (
    <Tooltip content={day.capacity <= 0 ? (day.load > 0 ? `Not available but ${Math.round(day.load * 100)}% booked` : 'Not a working day') : `${Math.round(day.load * 100)}% booked of ${Math.round(day.capacity * 100)}% available`}>
      <div className={cn('flex flex-col justify-end gap-1 border-l border-border/40 px-2 py-3', className)}>
        <div className="relative h-10 w-full overflow-hidden rounded-md bg-surface-2">
          <div className="absolute inset-x-0 bottom-0 border-t border-dashed border-muted/60" style={{ height: `${(day.capacity / max) * 100}%` }} />
          <div className={cn('absolute inset-x-1 bottom-0 rounded-t transition-all', over ? 'bg-danger/70' : day.load >= day.capacity - 0.01 && day.load > 0 ? 'bg-warning/70' : 'bg-accent/70')} style={{ height: `${(Math.min(day.load, max) / max) * 100}%` }} />
        </div>
        <div className={cn('text-center text-[0.7rem] font-semibold tabular-nums', over ? 'text-danger' : 'text-muted')}>
          {Math.round(day.load * 100)}/{Math.round(day.capacity * 100)}%
        </div>
      </div>
    </Tooltip>
  );
}

function Legend() {
  return (
    <span className="hidden items-center gap-3 lg:inline-flex">
      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-weekend" />Off</span>
      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-holiday/40" />Holiday</span>
      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-warning/30" />Leave</span>
    </span>
  );
}

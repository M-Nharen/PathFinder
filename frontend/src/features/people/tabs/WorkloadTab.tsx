import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { useMemo, useState } from 'react';
import { peopleApi, qk, type ID } from '@/api';
import { Card, CardHeader, Segmented, Skeleton, StatCard, Tooltip } from '@/components/ui';
import { cn } from '@/lib/cn';
import { addDaysISO, fromISO, mondayOf, todayISO } from '@/lib/dates';
import { WEEKDAYS_MON0 } from '@/lib/format';
import { isOverloaded, loadTone, scheduleDays, type DayN } from '../shared/normalize';

type Range = 'next' | 'around' | 'past';

const TONE_CLASS: Record<ReturnType<typeof loadTone>, string> = {
  off: 'bg-weekend/50',
  empty: 'bg-surface-2',
  light: 'bg-accent/25',
  ok: 'bg-accent/55',
  full: 'bg-accent/90',
  over: 'bg-danger/80',
};

/** GitHub-style heatmap: columns = weeks, rows = weekdays. */
export function WorkloadTab({ personId }: { personId: ID }) {
  const [range, setRange] = useState<Range>('around');
  const monday = mondayOf(todayISO());
  const from = range === 'next' ? monday : range === 'past' ? addDaysISO(monday, -7 * 25) : addDaysISO(monday, -7 * 8);
  const to = addDaysISO(from, 26 * 7 - 1);
  const q = useQuery({ queryKey: qk.personSchedule(personId, from, to), queryFn: () => peopleApi.schedule(personId, from, to), placeholderData: (p) => p });
  const days = useMemo(() => scheduleDays(q.data), [q.data]);
  const today = todayISO();

  const weeks = useMemo(() => {
    const out: DayN[][] = [];
    for (let i = 0; i < days.length; i += 7) out.push(days.slice(i, i + 7));
    return out;
  }, [days]);

  const stats = useMemo(() => {
    const working = days.filter((d) => d.capacity > 0);
    const cap = working.reduce((s, d) => s + d.capacity, 0);
    const load = working.reduce((s, d) => s + d.load, 0);
    const over = days.filter(isOverloaded).length;
    const free = working.filter((d) => d.load === 0).length;
    const leave = days.filter((d) => d.leave).length;
    return { util: cap ? (load / cap) * 100 : 0, over, free, leave };
  }, [days]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Utilisation" value={`${Math.round(stats.util)}%`} hint="booked ÷ available" tone="accent" />
        <StatCard label="Overloaded days" value={stats.over} tone={stats.over ? 'danger' : 'success'} hint="load above capacity" />
        <StatCard label="Free working days" value={stats.free} tone="info" hint="nothing booked" />
        <StatCard label="Leave days" value={stats.leave} tone="warning" hint="in this period" />
      </div>
      <Card>
        <CardHeader
          title="Workload heatmap"
          subtitle={`${format(fromISO(from), 'd MMM yyyy')} – ${format(fromISO(to), 'd MMM yyyy')} · each square is a day`}
          actions={<Segmented size="sm" value={range} onChange={setRange} items={[{ value: 'past', label: 'Past 6 mo' }, { value: 'around', label: 'Around now' }, { value: 'next', label: 'Next 6 mo' }]} />}
        />
        {q.isLoading ? <Skeleton className="h-40 w-full" /> : (
          <div className="overflow-x-auto pb-1">
            <div className="inline-flex gap-1">
              <div className="mr-1 flex flex-col gap-1 pt-5">
                {WEEKDAYS_MON0.map((w) => <div key={w} className="flex h-4 items-center text-[0.65rem] text-muted">{w}</div>)}
              </div>
              {weeks.map((wk) => (
                <div key={wk[0].date} className="flex flex-col gap-1">
                  <div className="h-4 text-[0.65rem] text-muted">{wk[0].date.slice(8) <= '07' ? format(fromISO(wk[0].date), 'MMM') : ''}</div>
                  {wk.map((d) => {
                    const tone = loadTone(d.load, d.capacity);
                    return (
                      <Tooltip key={d.date} content={
                        <div className="space-y-0.5">
                          <div className="font-medium">{format(fromISO(d.date), 'EEE d MMM yyyy')}</div>
                          {d.holiday && <div>🎉 {d.holiday}</div>}
                          {d.leave && <div>On leave{d.leave.half_day !== 'none' ? ` (${d.leave.half_day === 'first' ? 'morning' : 'afternoon'})` : ''}</div>}
                          {d.loans.map((l, i) => <div key={i}>Lent {Math.round(l.allocation_pct)}% → {l.destination}</div>)}
                          <div>{Math.round(d.load * 100)}% booked · {Math.round(d.capacity * 100)}% available</div>
                          {d.tasks.map((t) => <div key={t.task_id} className="text-muted">• {t.name} ({Math.round(t.allocation * 100)}%)</div>)}
                        </div>
                      }>
                        <div className={cn('relative h-4 w-4 rounded-[4px]', TONE_CLASS[tone], d.date === today && 'ring-2 ring-text/70 ring-offset-1 ring-offset-surface')}>
                          {(d.leave || d.holiday) && <span className={cn('absolute inset-[5px] rounded-full', d.holiday ? 'bg-holiday' : 'bg-warning')} />}
                        </div>
                      </Tooltip>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted">
          {(['off', 'empty', 'light', 'ok', 'full', 'over'] as const).map((t) => (
            <span key={t} className="inline-flex items-center gap-1.5"><span className={cn('h-3 w-3 rounded-[3px]', TONE_CLASS[t])} />{{ off: 'Not working', empty: 'Free', light: '< 50%', ok: '50–95%', full: 'Full', over: 'Overloaded' }[t]}</span>
          ))}
          <span className="inline-flex items-center gap-1.5"><span className="relative h-3 w-3 rounded-[3px] bg-surface-2"><span className="absolute inset-[4px] rounded-full bg-warning" /></span>Leave</span>
          <span className="inline-flex items-center gap-1.5"><span className="relative h-3 w-3 rounded-[3px] bg-surface-2"><span className="absolute inset-[4px] rounded-full bg-holiday" /></span>Holiday</span>
        </div>
      </Card>
    </div>
  );
}

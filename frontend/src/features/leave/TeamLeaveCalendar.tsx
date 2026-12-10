import { format, getDaysInMonth } from 'date-fns';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { CalendarGroup, Holiday, Leave, LeaveType, Person } from '@/api';
import { Avatar, Tooltip } from '@/components/ui';
import { cn } from '@/lib/cn';
import { fromISO, todayISO, weekdayMon0 } from '@/lib/dates';

const pad = (n: number) => String(n).padStart(2, '0');

/** people × days-of-month grid with leave chips, weekly-off + holiday shading. */
export function TeamLeaveCalendar({ year, month, people, groups, holidays, leaves, leaveTypes, onCell, onLeave }: {
  year: number; month: number; // month 0-11
  people: Person[]; groups: CalendarGroup[]; holidays: Holiday[]; leaves: Leave[]; leaveTypes: Map<number, LeaveType>;
  onCell?: (personId: number, date: string) => void;
  onLeave?: (leave: Leave) => void;
}) {
  const n = getDaysInMonth(new Date(year, month, 1));
  const dates = useMemo(() => Array.from({ length: n }, (_, i) => `${year}-${pad(month + 1)}-${pad(i + 1)}`), [year, month, n]);
  const today = todayISO();
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const holByGroup = useMemo(() => {
    const m = new Map<number, Map<string, string>>();
    for (const h of holidays) { if (!m.has(h.group_id)) m.set(h.group_id, new Map()); m.get(h.group_id)!.set(h.date, h.name); }
    return m;
  }, [holidays]);

  const rows = useMemo(() => people.map((p) => {
    const gids = p.group_ids?.length ? p.group_ids : [];
    const off = gids.length ? new Set(gids.flatMap((g) => groupById.get(g)?.weekly_off ?? [])) : new Set([5, 6]);
    const hol = new Map<string, string>();
    for (const g of gids) for (const [d, name] of holByGroup.get(g) ?? []) hol.set(d, name);
    const byDate = new Map<string, Leave>();
    for (const l of leaves) if (l.person_id === p.id) for (const d of dates) if (d >= l.start_date && d <= l.end_date) byDate.set(d, l);
    return { p, off, hol, byDate };
  }), [people, groupById, holByGroup, leaves, dates]);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px] border-separate border-spacing-0 text-xs">
        <thead>
          <tr>
            <th className="sticky left-0 z-[2] w-48 border-b border-border/60 bg-surface px-4 py-2 text-left pf-label">Person</th>
            {dates.map((d) => {
              const wd = weekdayMon0(d);
              return (
                <th key={d} className={cn('border-b border-border/60 px-0 py-1.5 text-center font-medium', wd >= 5 ? 'text-muted/60' : 'text-muted', d === today && 'text-accent')}>
                  <div className="text-[0.6rem] uppercase">{format(fromISO(d), 'EEEEE')}</div>
                  <div className={cn('mx-auto flex h-5 w-5 items-center justify-center rounded-full tabular-nums', d === today && 'bg-accent text-accent-fg font-semibold')}>{Number(d.slice(8))}</div>
                </th>
              );
            })}
            <th className="border-b border-border/60 px-3 text-right pf-label">Days</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ p, off, hol, byDate }) => {
            let total = 0;
            for (const d of dates) { const l = byDate.get(d); if (l && !off.has(weekdayMon0(d)) && !hol.has(d)) total += l.half_day !== 'none' ? 0.5 : 1; }
            return (
              <tr key={p.id} className="group">
                <td className="sticky left-0 z-[1] border-b border-border/40 bg-surface px-4 py-1.5 group-hover:bg-surface-2">
                  <Link to={`/people/${p.id}/leave`} className="flex items-center gap-2 hover:text-accent">
                    <Avatar name={p.name} color={p.color} initials={p.avatar_initials} size="xs" />
                    <span className="truncate text-[0.8125rem] font-medium text-text">{p.name}</span>
                  </Link>
                </td>
                {dates.map((d, i) => {
                  const l = byDate.get(d);
                  const isOff = off.has(weekdayMon0(d));
                  const h = hol.get(d);
                  const t = l ? leaveTypes.get(l.leave_type_id) : undefined;
                  const prevSame = l && byDate.get(dates[i - 1])?.id === l.id;
                  const nextSame = l && byDate.get(dates[i + 1])?.id === l.id;
                  const color = t?.color ?? '#F59E0B';
                  const cellCls = cn('h-9 border-b border-border/40 p-0 text-center', isOff && 'bg-weekend', h && 'bg-holiday/15', d === today && 'bg-accent/[0.06]');
                  if (l) {
                    return (
                      <td key={d} className={cellCls}>
                        <Tooltip content={<div><div className="font-medium">{t?.name ?? 'Leave'}{l.half_day !== 'none' ? ` · ${l.half_day === 'first' ? 'morning' : 'afternoon'}` : ''}</div><div>{l.start_date === l.end_date ? format(fromISO(l.start_date), 'd MMM') : `${format(fromISO(l.start_date), 'd MMM')} – ${format(fromISO(l.end_date), 'd MMM')}`}{l.days != null ? ` · ${l.days} day${l.days === 1 ? '' : 's'}` : ''}</div>{l.note && <div className="text-muted">{l.note}</div>}</div>}>
                          <button
                            type="button"
                            disabled={!onLeave}
                            onClick={() => onLeave?.(l)}
                            aria-label={`${p.name}: ${t?.name ?? 'leave'} on ${d}`}
                            className={cn('relative block h-6 w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent', !prevSame && 'ml-0.5 rounded-l-md', !nextSame && 'rounded-r-md', !prevSame && !nextSame && 'mx-auto w-[calc(100%-4px)]', isOff || h ? 'opacity-40' : '')}
                            style={l.half_day === 'none'
                              ? { backgroundColor: color }
                              : { background: l.half_day === 'first' ? `linear-gradient(90deg, ${color} 50%, ${color}33 50%)` : `linear-gradient(90deg, ${color}33 50%, ${color} 50%)` }}
                          />
                        </Tooltip>
                      </td>
                    );
                  }
                  return (
                    <td key={d} className={cellCls} title={h ?? undefined}>
                      {onCell && !isOff && !h ? (
                        <button type="button" onClick={() => onCell(p.id, d)} aria-label={`Add leave for ${p.name} on ${d}`} className="block h-9 w-full opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none">
                          <span className="mx-auto block h-5 w-5 rounded-md border border-dashed border-accent/60 text-[0.8rem] leading-[1.1rem] text-accent">+</span>
                        </button>
                      ) : h ? <span className="text-[0.6rem] text-holiday">●</span> : null}
                    </td>
                  );
                })}
                <td className="border-b border-border/40 px-3 text-right font-semibold tabular-nums text-text">{total ? +total.toFixed(1) : <span className="text-muted">—</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

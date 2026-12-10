import { AlertTriangle } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from '@/components/ui';
import { cn, formatDate, fromISO, todayISO, weekdayMon0 } from '@/lib';
import type { Person } from '@/api/types';
import type { WorkloadData } from '../data';

export type HeatMetric = 'utilization' | 'free';

export const OVERLOAD_EPS = 0.01;
export const isOver = (c: { capacity: number; load: number }) => c.load > c.capacity + OVERLOAD_EPS;

/**
 * Cell fill. Sequential single hue (accent) for magnitude; overload uses the
 * reserved danger status colour and always carries a "!" glyph (never colour alone);
 * days with no capacity are hatched neutral.
 */
function cellStyle(c: { capacity: number; load: number }, metric: HeatMetric): { background: string; fg: string } {
  if (c.capacity <= 0) {
    if (c.load > OVERLOAD_EPS) return { background: 'rgb(var(--danger) / 0.55)', fg: 'rgb(var(--text))' };
    return { background: OFF_BG, fg: 'rgb(var(--text-muted))' };
  }
  if (isOver(c)) {
    const over = Math.min(1, (c.load - c.capacity) / Math.max(c.capacity, 0.5));
    return { background: `rgb(var(--danger) / ${0.45 + over * 0.45})`, fg: 'rgb(var(--text))' };
  }
  if (metric === 'free') {
    const free = Math.max(0, c.capacity - c.load); // 0..1 days
    return free < 0.05
      ? { background: 'rgb(var(--surface-2))', fg: 'rgb(var(--text-muted))' }
      : { background: `rgb(var(--success) / ${0.12 + free * 0.6})`, fg: 'rgb(var(--text))' };
  }
  const u = c.load / c.capacity; // 0..1
  return u < 0.02
    ? { background: 'rgb(var(--surface-2))', fg: 'rgb(var(--text-muted))' }
    : { background: `rgb(var(--accent) / ${0.14 + u * 0.66})`, fg: 'rgb(var(--text))' };
}

/** Hatched fill for days without capacity — distinct from an empty working day in every theme. */
const OFF_BG = 'repeating-linear-gradient(135deg, transparent 0 3px, rgb(var(--text-muted) / 0.28) 3px 4.5px)';

const pctLabel = (n: number) => `${Math.round(n * 100)}%`;

interface Hover { pi: number; di: number; x: number; y: number }

export interface WorkloadHeatmapProps {
  data: WorkloadData;
  people?: Map<number, Person>;
  metric?: HeatMetric;
  /** Show the value inside each cell (only when cells are wide enough). */
  showValues?: boolean;
  holidays?: Map<string, string>;
}

/** People × days heatmap of load vs capacity (SPEC §6 screen 5). */
export const WorkloadHeatmap = memo(function WorkloadHeatmap({ data, people, metric = 'utilization', showValues, holidays }: WorkloadHeatmapProps) {
  const [hover, setHover] = useState<Hover | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const today = todayISO();
  const n = data.dates.length;
  const nameW = 184;
  const sumW = 64;
  // Fit the days to the available width (12–48px per day); scroll beyond that.
  const [avail, setAvail] = useState(1100);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAvail(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cellW = Math.max(12, Math.min(48, Math.floor((avail - nameW - sumW) / Math.max(1, n))));
  const values = showValues ?? cellW >= 40;

  const rowStats = useMemo(
    () =>
      data.people.map((p) => {
        const cap = p.cells.reduce((s, c) => s + c.capacity, 0);
        const load = p.cells.reduce((s, c) => s + (c.capacity > 0 ? c.load : 0), 0);
        const over = p.cells.filter(isOver).length;
        return { cap, load, over, util: cap > 0 ? load / cap : 0 };
      }),
    [data],
  );
  const colStats = useMemo(
    () =>
      data.dates.map((_, di) => {
        let cap = 0;
        let load = 0;
        let over = 0;
        for (const p of data.people) {
          const c = p.cells[di];
          cap += c.capacity;
          load += c.load;
          if (isOver(c)) over++;
        }
        return { cap, load, over };
      }),
    [data],
  );

  // month labels across the header
  const months = useMemo(() => {
    const out: { label: string; span: number }[] = [];
    for (const d of data.dates) {
      const label = formatDate(d, 'MMM yyyy');
      if (out.length && out[out.length - 1].label === label) out[out.length - 1].span++;
      else out.push({ label, span: 1 });
    }
    return out;
  }, [data.dates]);

  const onCell = (e: React.MouseEvent | React.FocusEvent, pi: number, di: number) => {
    const box = wrap.current?.getBoundingClientRect();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (!box) return;
    setHover({ pi, di, x: r.left - box.left + r.width / 2 + (wrap.current?.scrollLeft ?? 0), y: r.top - box.top });
  };

  const hp = hover ? data.people[hover.pi] : null;
  const hc = hover && hp ? hp.cells[hover.di] : null;
  const hd = hover ? data.dates[hover.di] : null;

  const grid = { gridTemplateColumns: `${nameW}px repeat(${n}, ${cellW}px) ${sumW}px` };

  return (
    <div
      ref={wrap}
      className="pf-workload relative overflow-x-auto"
      // print: scale the grid to the landscape A4 content width (~1000px)
      style={{ ['--wl-print-zoom' as string]: Math.min(1, 1000 / (nameW + sumW + n * cellW)) }}
      onMouseLeave={() => setHover(null)}
    >
      <div role="grid" aria-label="Team workload heatmap" aria-rowcount={data.people.length + 2} className="grid w-max text-xs" style={grid}>
        {/* month row */}
        <div className="sticky left-0 z-[2] bg-surface" />
        {months.map((m, i) => (
          <div key={i} className="truncate border-l border-border/60 px-1 pb-1 text-[0.65rem] font-semibold uppercase tracking-wider text-muted" style={{ gridColumn: `span ${m.span}` }}>
            {m.span * cellW >= 40 ? m.label : ''}
          </div>
        ))}
        <div />

        {/* day header row */}
        <div role="columnheader" className="sticky left-0 z-[2] flex items-end bg-surface pb-1.5 pl-1 text-[0.65rem] font-semibold uppercase tracking-wider text-muted">Person</div>
        {data.dates.map((d) => {
          const wd = weekdayMon0(d);
          const isToday = d === today;
          const hol = holidays?.get(d);
          return (
            <div
              key={d}
              role="columnheader"
              title={hol ? `${formatDate(d)} — ${hol}` : formatDate(d)}
              className={cn('flex flex-col items-center justify-end pb-1.5 leading-tight', wd >= 5 ? 'text-muted/60' : 'text-muted', isToday && 'font-bold text-accent')}
            >
              {cellW >= 22 && <span className="text-[0.6rem]">{'MTWTFSS'[wd]}</span>}
              <span className={cn('tabular-nums', cellW < 22 && 'text-[0.6rem]', isToday && 'rounded bg-accent px-0.5 text-accent-fg')}>
                {cellW >= 22 || wd === 0 || isToday ? fromISO(d).getDate() : '\u00a0'}
              </span>
              <span className={cn('mt-0.5 h-1 w-1 rounded-full', hol ? 'bg-warning' : 'bg-transparent')} aria-label={hol ? `Holiday: ${hol}` : undefined} />
            </div>
          );
        })}
        <div role="columnheader" className="flex items-end justify-end pb-1.5 pr-1 text-[0.65rem] font-semibold uppercase tracking-wider text-muted" title="Utilization: allocated ÷ available person-days">Util.</div>

        {/* person rows */}
        {data.people.map((p, pi) => {
          const person = people?.get(p.person_id);
          const st = rowStats[pi];
          return (
            <div key={p.person_id} role="row" className="contents">
              <div role="rowheader" className="sticky left-0 z-[1] flex min-w-0 items-center gap-2 border-t border-border/40 bg-surface py-1 pl-1 pr-2">
                <Avatar name={p.name} color={person?.color} initials={person?.avatar_initials} size="sm" />
                <div className="min-w-0">
                  <Link to={`/people/${p.person_id}`} className="block truncate text-[0.8125rem] font-medium text-text hover:text-accent">{p.name}</Link>
                  {person?.role_title && <div className="truncate text-[0.68rem] text-muted">{person.role_title}</div>}
                </div>
              </div>
              {p.cells.map((c, di) => {
                const s = cellStyle(c, metric);
                const over = isOver(c);
                const partial = c.capacity > 0 && c.capacity < 0.999;
                const v = metric === 'free' ? Math.max(0, c.capacity - c.load) : c.load;
                return (
                  <div key={di} className="border-t border-border/40 p-[1px]" style={{ height: 40 }}>
                    <button
                      type="button"
                      role="gridcell"
                      aria-label={`${p.name}, ${formatDate(data.dates[di])}: load ${pctLabel(c.load)} of capacity ${pctLabel(c.capacity)}${over ? ', overloaded' : ''}`}
                      className={cn(
                        'pf-wl-cell relative flex h-full w-full items-center justify-center rounded-[4px] tabular-nums transition-[transform,box-shadow] duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                        hover?.pi === pi && hover?.di === di && 'z-[1] scale-110 shadow-lg ring-2 ring-surface',
                        data.dates[di] === today && 'outline outline-1 outline-accent/60',
                      )}
                      style={{ background: s.background, color: s.fg }}
                      onMouseEnter={(e) => onCell(e, pi, di)}
                      onFocus={(e) => onCell(e, pi, di)}
                      onBlur={() => setHover(null)}
                    >
                      {over ? (
                        <span className="text-[0.7rem] font-bold" aria-hidden>{values ? pctLabel(c.load) : '!'}</span>
                      ) : values && c.capacity > 0 && v > 0.004 ? (
                        <span className="text-[0.65rem] font-medium">{pctLabel(v)}</span>
                      ) : null}
                      {partial && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-text/50" aria-hidden />}
                    </button>
                  </div>
                );
              })}
              <div className="flex items-center justify-end gap-1.5 border-t border-border/40 pr-1 tabular-nums">
                {st.over > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-danger/12 px-1.5 py-0.5 text-[0.65rem] font-semibold text-danger" title={`${st.over} overloaded day(s)`}>
                    <AlertTriangle className="h-3 w-3" aria-hidden />{st.over}
                  </span>
                )}
                <span className={cn('font-semibold', st.util > 1 ? 'text-danger' : 'text-text')}>{st.cap > 0 ? pctLabel(st.util) : '—'}</span>
              </div>
            </div>
          );
        })}

        {/* team totals */}
        <div className="sticky left-0 z-[1] flex items-center border-t-2 border-border bg-surface py-1.5 pl-1 text-[0.7rem] font-semibold uppercase tracking-wider text-muted">Team load</div>
        {colStats.map((c, di) => (
          <div
            key={di}
            className="flex flex-col items-center justify-end border-t-2 border-border px-[2px] py-1"
            title={`${formatDate(data.dates[di])}: ${c.load.toFixed(1)} of ${c.cap.toFixed(1)} person-days${c.over ? ` · ${c.over} overloaded` : ''}`}
          >
            <div className="relative h-7 w-full overflow-hidden rounded-[3px] bg-surface-2">
              <div
                className={cn('absolute inset-x-0 bottom-0', c.cap > 0 && c.load > c.cap + OVERLOAD_EPS ? 'bg-danger/80' : 'bg-accent/70')}
                style={{ height: `${c.cap > 0 ? Math.min(100, (c.load / c.cap) * 100) : c.load > 0 ? 100 : 0}%` }}
              />
            </div>
          </div>
        ))}
        <div className="flex items-center justify-end border-t-2 border-border pr-1 font-semibold tabular-nums">
          {(() => {
            const cap = rowStats.reduce((s, r) => s + r.cap, 0);
            const load = rowStats.reduce((s, r) => s + r.load, 0);
            return cap > 0 ? pctLabel(load / cap) : '—';
          })()}
        </div>
      </div>

      {hover && hp && hc && hd && (
        <div
          className="pointer-events-none absolute z-20 w-56 -translate-x-1/2 -translate-y-full rounded-xl border border-border bg-surface p-3 text-xs shadow-xl"
          style={{ left: Math.max(120, hover.x), top: hover.y - 6 }}
          role="tooltip"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="truncate font-semibold text-text">{hp.name}</span>
            <span className="shrink-0 text-muted">{formatDate(hd, 'EEE d MMM')}</span>
          </div>
          {holidays?.get(hd) && <div className="mb-1 text-warning">Holiday · {holidays.get(hd)}</div>}
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 tabular-nums">
            <dt className="text-muted">Capacity</dt>
            <dd className="text-right">{hc.capacity <= 0 ? 'Day off' : pctLabel(hc.capacity)}</dd>
            <dt className="text-muted">Allocated</dt>
            <dd className="text-right">{pctLabel(hc.load)}</dd>
            <dt className="text-muted">{isOver(hc) ? 'Over by' : 'Free'}</dt>
            <dd className={cn('text-right font-semibold', isOver(hc) ? 'text-danger' : 'text-success')}>{pctLabel(Math.abs(hc.capacity - hc.load))}</dd>
          </dl>
          {hc.capacity > 0 && hc.capacity < 0.999 && <div className="mt-1.5 text-muted">Reduced capacity (half-day leave or loan)</div>}
          {isOver(hc) && (
            <div className="mt-1.5 flex items-center gap-1 font-medium text-danger">
              <AlertTriangle className="h-3 w-3" /> Overloaded
            </div>
          )}
        </div>
      )}
    </div>
  );
});

/** Colour key shown under the heatmap. */
export function HeatmapLegend({ metric }: { metric: HeatMetric }) {
  const steps = [0.25, 0.5, 0.75, 1];
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
      <span className="flex items-center gap-1.5">
        {metric === 'free' ? 'Free capacity' : 'Allocated'}
        <span className="flex gap-0.5">
          {steps.map((s) => (
            <span
              key={s}
              className="h-3 w-5 rounded-[3px]"
              style={{ background: metric === 'free' ? `rgb(var(--success) / ${0.12 + s * 0.6})` : `rgb(var(--accent) / ${0.14 + s * 0.66})` }}
              title={pctLabel(s)}
            />
          ))}
        </span>
        <span className="tabular-nums">0 → 100%</span>
      </span>
      <span className="flex items-center gap-1.5">
        <span className="flex h-3 w-5 items-center justify-center rounded-[3px] text-[0.6rem] font-bold text-text" style={{ background: 'rgb(var(--danger) / 0.7)' }}>!</span>
        Overloaded (load &gt; capacity)
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-5 rounded-[3px]" style={{ background: OFF_BG }} />
        Day off (weekend, holiday, leave)
      </span>
      <span className="flex items-center gap-1.5">
        <span className="relative h-3 w-5 rounded-[3px] bg-surface-2"><span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-text/50" /></span>
        Reduced capacity
      </span>
    </div>
  );
}

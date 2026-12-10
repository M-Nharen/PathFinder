import { ChevronDown, ChevronRight, Diamond, ListTree } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { DependencyType, ID, ISODate } from '@/api/types';
import { cn } from '@/lib/cn';
import { addDaysISO, diffDaysISO, eachDayISO, formatDate, formatShort, isWeekendISO, todayISO } from '@/lib/dates';
import { arrowPath, headerTicks, makeScale, paddedRange, type Zoom } from './scale';

export const ROW_H = 36;
const HEADER_H = 52;
const BAR_H = 20;
const SUMMARY_H = 8;
const OVERSCAN = 8;

export interface GanttRow {
  id: ID;
  name: string;
  depth: number;
  start: ISODate | null;
  end: ISODate | null;
  percent: number;
  plannedPercent?: number;
  isSummary: boolean;
  isMilestone: boolean;
  isCritical: boolean;
  color: string;
  conflict?: string | null;
  pinnedStart?: ISODate | null;
  pinnedEnd?: ISODate | null;
  slackDays?: number | null;
  assignee?: { name: string; color?: string | null; inherited?: boolean } | null;
  /** extra line in the hover card (e.g. project name on a personal timeline) */
  subtitle?: string;
  /** whether the row can be dragged (default: !isSummary) */
  draggable?: boolean;
  status?: string;
}

export interface GanttDep { id: ID; predecessor_id: ID; successor_id: ID; type: DependencyType; lag_days: number }

export interface GanttProps {
  rows: GanttRow[];
  dependencies?: GanttDep[];
  zoom: Zoom;
  /** data range; padded automatically */
  range?: { start: ISODate; end: ISODate };
  holidays?: Map<ISODate, string>;
  weeklyOff?: number[];
  showCritical?: boolean;
  editable?: boolean;
  collapsed?: Set<ID>;
  onToggle?: (id: ID) => void;
  onOpen?: (id: ID) => void;
  /** Drag move / resize → new pinned dates */
  onReschedule?: (id: ID, patch: { pinned_start?: ISODate | null; pinned_end?: ISODate | null }) => void;
  onLink?: (predecessorId: ID, successorId: ID, type: DependencyType) => void;
  onDependencyClick?: (dep: GanttDep) => void;
  /** Imperative: scroll to today when this number changes */
  scrollToTodaySignal?: number;
  height?: number | string;
  leftWidth?: number;
  leftHeader?: string;
  ariaLabel?: string;
}

type Drag =
  | { kind: 'move' | 'start' | 'end'; id: ID; x0: number; delta: number; moved: boolean }
  | { kind: 'link'; id: ID; side: 'start' | 'end'; x0: number; y0: number; x: number; y: number; overId: ID | null };

export function Gantt({
  rows, dependencies = [], zoom, range, holidays, weeklyOff = [5, 6], showCritical, editable, collapsed, onToggle, onOpen,
  onReschedule, onLink, onDependencyClick, scrollToTodaySignal, height = 'calc(100vh - 300px)', leftWidth = 300, leftHeader = 'Task', ariaLabel = 'Gantt chart',
}: GanttProps) {
  const today = todayISO();

  /* -------------------------------------------------------------- scale */
  const dataRange = useMemo(() => {
    let s = range?.start ?? null;
    let e = range?.end ?? null;
    for (const r of rows) {
      if (r.start && (!s || r.start < s)) s = r.start;
      if (r.end && (!e || r.end > e)) e = r.end;
    }
    s = s ?? today;
    e = e ?? addDaysISO(s, 30);
    if (today < s && diffDaysISO(s, today) < 60) s = today;
    if (today > e && diffDaysISO(today, e) < 60) e = today;
    return { start: s, end: e };
  }, [rows, range?.start, range?.end, today]);
  const padded = useMemo(() => paddedRange(dataRange.start, dataRange.end, zoom), [dataRange, zoom]);
  const scale = useMemo(() => makeScale(padded.start, padded.end, zoom), [padded, zoom]);
  const ticks = useMemo(() => headerTicks(scale, zoom), [scale, zoom]);
  const allDays = useMemo(() => eachDayISO(scale.start, scale.end), [scale]);

  const index = useMemo(() => new Map(rows.map((r, i) => [r.id, i])), [rows]);
  const totalH = rows.length * ROW_H;

  /* -------------------------------------------------------------- scroll / virtualisation */
  const right = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ top: 0, h: 600, left: 0, w: 1200 });
  const onScroll = useCallback(() => {
    const el = right.current;
    if (!el) return;
    if (left.current) left.current.scrollTop = el.scrollTop;
    setView({ top: el.scrollTop, h: el.clientHeight, left: el.scrollLeft, w: el.clientWidth });
  }, []);
  useLayoutEffect(() => {
    onScroll();
    const el = right.current;
    if (!el) return;
    const ro = new ResizeObserver(onScroll);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onScroll]);

  const scrollToToday = useCallback((smooth = true) => {
    const el = right.current;
    if (!el) return;
    const x = scale.x(today) - el.clientWidth / 3;
    el.scrollTo({ left: Math.max(0, x), behavior: smooth ? 'smooth' : 'auto' });
  }, [scale, today]);
  /** Earliest-starting unfinished leaf: the initial view should show it together with today. */
  const firstOpen = useMemo(() => {
    let best: { i: number; start: ISODate } | null = null;
    rows.forEach((r, i) => {
      if (r.isSummary || !r.start || r.status === 'done' || (r.percent ?? 0) >= 100) return;
      if (!best || r.start < best.start) best = { i, start: r.start };
    });
    return best as { i: number; start: ISODate } | null;
  }, [rows]);

  /** Scroll so today and the earliest unfinished task are both visible (today wins if they don't fit). */
  const scrollToFocus = useCallback(() => {
    const el = right.current;
    if (!el) return;
    const m = 48;
    const w = el.clientWidth;
    const tx = scale.x(today);
    let leftX = tx - w / 3;
    if (firstOpen) {
      const ux = scale.x(firstOpen.start);
      const lo = Math.min(tx, ux);
      const hi = Math.max(tx, ux);
      if (hi - lo + 2 * m <= w) leftX = Math.max(Math.min(lo - m, tx - w / 3), hi + m - w);
      else leftX = ux < tx ? tx - w + 2 * m : tx - m;
      const y = firstOpen.i * ROW_H;
      const visibleH = el.clientHeight - HEADER_H;
      if (y < el.scrollTop || y + ROW_H > el.scrollTop + visibleH) el.scrollTop = Math.max(0, y - 2 * ROW_H);
    }
    el.scrollTo({ left: Math.max(0, leftX), behavior: 'auto' });
  }, [scale, today, firstOpen]);
  // initial + on zoom change: show today and the earliest unfinished task
  useEffect(() => { scrollToFocus(); }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (scrollToTodaySignal) scrollToToday(true); }, [scrollToTodaySignal]); // eslint-disable-line react-hooks/exhaustive-deps

  const first = Math.max(0, Math.floor((view.top - HEADER_H) / ROW_H) - OVERSCAN);
  const last = Math.min(rows.length - 1, Math.ceil((view.top + view.h) / ROW_H) + OVERSCAN);
  const visible = rows.slice(first, last + 1);

  /* -------------------------------------------------------------- interaction */
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<{ id: ID; x: number; y: number } | null>(null);
  const [hoverDep, setHoverDep] = useState<ID | null>(null);

  const svgPoint = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const startBarDrag = (e: RPointerEvent, row: GanttRow, kind: 'move' | 'start' | 'end') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const canDrag = editable && onReschedule && (row.draggable ?? !row.isSummary) && row.start && row.end;
    if (!canDrag) {
      // still allow click-to-open
      setDrag({ kind: 'move', id: row.id, x0: svgPoint(e).x, delta: 0, moved: false });
    } else {
      setDrag({ kind: row.isMilestone ? 'move' : kind, id: row.id, x0: svgPoint(e).x, delta: 0, moved: false });
    }
    svgRef.current?.setPointerCapture(e.pointerId);
    setHover(null);
  };

  const startLink = (e: RPointerEvent, row: GanttRow, side: 'start' | 'end') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const p = svgPoint(e);
    setDrag({ kind: 'link', id: row.id, side, x0: p.x, y0: p.y, x: p.x, y: p.y, overId: null });
    svgRef.current?.setPointerCapture(e.pointerId);
    setHover(null);
  };

  const onPointerMove = (e: RPointerEvent) => {
    if (!drag) return;
    const p = svgPoint(e);
    if (drag.kind === 'link') {
      const i = Math.floor(p.y / ROW_H);
      const over = rows[i];
      setDrag({ ...drag, x: p.x, y: p.y, overId: over && over.id !== drag.id ? over.id : null });
      autoScroll(e);
      return;
    }
    const dx = p.x - drag.x0;
    const moved = drag.moved || Math.abs(dx) > 3;
    const row = rows[index.get(drag.id)!];
    const canDrag = editable && onReschedule && row && (row.draggable ?? !row.isSummary);
    setDrag({ ...drag, moved, delta: canDrag ? Math.round(dx / scale.px) : 0 });
    if (canDrag) autoScroll(e);
  };

  const autoScroll = (e: { clientX: number }) => {
    const el = right.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (e.clientX > r.right - 40) el.scrollLeft += 16;
    else if (e.clientX < r.left + 40) el.scrollLeft -= 16;
  };

  const onPointerUp = (e: RPointerEvent) => {
    const d = drag;
    setDrag(null);
    svgRef.current?.releasePointerCapture?.(e.pointerId);
    if (!d) return;
    if (d.kind === 'link') {
      if (d.overId != null && onLink) {
        // dropping on the target's start → FS from end handle, SS from start handle
        onLink(d.id, d.overId, d.side === 'end' ? 'FS' : 'SS');
      }
      return;
    }
    if (!d.moved) { onOpen?.(d.id); return; }
    if (!d.delta || !onReschedule) return;
    const row = rows[index.get(d.id)!];
    if (!row?.start || !row.end) return;
    const patch = previewPatch(row, d.kind, d.delta);
    if (patch) onReschedule(row.id, patch);
  };

  /** Dates shown while dragging. */
  const preview = (row: GanttRow): { start: ISODate | null; end: ISODate | null } => {
    if (!drag || drag.kind === 'link' || drag.id !== row.id || !drag.delta || !row.start || !row.end) return { start: row.start, end: row.end };
    if (drag.kind === 'move') return { start: addDaysISO(row.start, drag.delta), end: addDaysISO(row.end, drag.delta) };
    if (drag.kind === 'start') { const s = addDaysISO(row.start, drag.delta); return { start: s > row.end ? row.end : s, end: row.end }; }
    const en = addDaysISO(row.end, drag.delta);
    return { start: row.start, end: en < row.start ? row.start : en };
  };

  /* -------------------------------------------------------------- geometry */
  const geom = (row: GanttRow, i: number) => {
    const { start, end } = preview(row);
    if (!start || !end) return null;
    const x1 = scale.x(start);
    const x2 = scale.x(end) + scale.px;
    const y = i * ROW_H;
    return { x1, x2, w: Math.max(row.isMilestone ? 0 : 3, x2 - x1), y, cy: y + ROW_H / 2 };
  };

  const criticalSet = useMemo(() => new Set(rows.filter((r) => r.isCritical).map((r) => r.id)), [rows]);
  const hoverRow = hover ? rows[index.get(hover.id) ?? -1] : undefined;
  const linkedToHover = useMemo(() => {
    const s = new Set<ID>();
    if (hoverDep != null) { const d = dependencies.find((x) => x.id === hoverDep); if (d) { s.add(d.predecessor_id); s.add(d.successor_id); } }
    return s;
  }, [hoverDep, dependencies]);

  const visibleDeps = useMemo(() => dependencies.filter((d) => {
    const a = index.get(d.predecessor_id);
    const b = index.get(d.successor_id);
    if (a == null || b == null) return false;
    return !(Math.max(a, b) < first || Math.min(a, b) > last);
  }), [dependencies, index, first, last]);

  const weekendCols = useMemo(() => (zoom === 'day' || zoom === 'week' ? allDays.filter((d) => isWeekendISO(d, weeklyOff)) : []), [allDays, weeklyOff, zoom]);
  const holidayCols = useMemo(() => (holidays ? allDays.filter((d) => holidays.has(d)) : []), [allDays, holidays]);
  const todayX = today >= scale.start && today <= scale.end ? scale.x(today) + scale.px / 2 : null;

  /* -------------------------------------------------------------- render */
  return (
    <div className="pf-card flex overflow-hidden" style={{ height }} role="group" aria-label={ariaLabel}>
      {/* left: task names */}
      <div className="flex shrink-0 flex-col border-r border-border/70 bg-surface" style={{ width: leftWidth }}>
        <div className="flex shrink-0 items-end border-b border-border/70 px-4 pb-2 text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-muted" style={{ height: HEADER_H }}>
          {leftHeader}
        </div>
        <div
          ref={left}
          className="relative flex-1 overflow-hidden"
          onWheel={(e) => { if (right.current) right.current.scrollTop += e.deltaY; }}
        >
          <div style={{ height: totalH }} className="relative">
            {visible.map((r, k) => {
              const i = first + k;
              const isOpen = !collapsed?.has(r.id);
              return (
                <div
                  key={r.id}
                  className={cn(
                    'absolute inset-x-0 flex items-center gap-1 border-b border-border/30 pr-3 text-[0.8125rem] transition-colors',
                    hover?.id === r.id || linkedToHover.has(r.id) ? 'bg-accent/[0.07]' : '',
                    drag?.kind === 'link' && drag.overId === r.id && 'bg-accent/15',
                    r.isSummary && 'font-medium',
                    showCritical && !criticalSet.has(r.id) && 'opacity-55',
                  )}
                  style={{ top: i * ROW_H, height: ROW_H, paddingLeft: 12 + r.depth * 16 }}
                  onMouseEnter={() => setHover({ id: r.id, x: -1, y: -1 })}
                  onMouseLeave={() => setHover(null)}
                >
                  {r.isSummary && onToggle ? (
                    <button type="button" aria-label={isOpen ? `Collapse ${r.name}` : `Expand ${r.name}`} aria-expanded={isOpen}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted hover:bg-surface-2 hover:text-text" onClick={() => onToggle(r.id)}>
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                  ) : <span className="w-5 shrink-0" />}
                  {r.isMilestone ? <Diamond className="h-3 w-3 shrink-0 text-accent-2" fill="currentColor" />
                    : r.isSummary ? <ListTree className="h-3.5 w-3.5 shrink-0 text-muted" />
                    : <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: r.color }} />}
                  <button type="button" className="ml-1 min-w-0 flex-1 truncate text-left hover:text-accent focus-visible:text-accent" onClick={() => onOpen?.(r.id)} title={r.name}>
                    {r.name}
                  </button>
                  <span className="shrink-0 text-[0.6875rem] tabular-nums text-muted">{Math.round(r.percent)}%</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* right: timeline */}
      <div ref={right} className="relative min-w-0 flex-1 overflow-auto" onScroll={onScroll}>
        <div style={{ width: scale.width, height: totalH + HEADER_H }} className="relative">
          {/* header */}
          <div className="sticky top-0 z-20 border-b border-border/70 bg-surface/95 backdrop-blur" style={{ height: HEADER_H, width: scale.width }}>
            <div className="relative h-1/2 border-b border-border/50">
              {ticks.top.map((t) => (
                <div key={t.key} className="absolute top-0 flex h-full items-center border-l border-border/50 px-2 text-xs font-semibold text-text" style={{ left: t.x, width: t.w }}>
                  <span className="sticky left-2 truncate">{t.label}</span>
                </div>
              ))}
            </div>
            <div className="relative h-1/2">
              {todayX != null && zoom !== 'day' && (
                <span className="absolute -bottom-2 z-10 -translate-x-1/2 rounded-full bg-accent px-1.5 text-[0.625rem] font-semibold leading-4 text-accent-fg" style={{ left: todayX }}>Today</span>
              )}
              {ticks.bottom.map((t) => {
                const isToday = zoom === 'day' && t.date === today;
                const off = zoom === 'day' && isWeekendISO(t.date, weeklyOff);
                return (
                  <div key={t.key}
                    className={cn('absolute top-0 flex h-full items-center border-l border-border/40 text-[0.6875rem] tabular-nums', zoom === 'day' ? 'justify-center' : 'px-1.5',
                      isToday ? 'font-semibold text-accent' : off ? 'text-muted/60' : 'text-muted')}
                    style={{ left: t.x, width: t.w }}
                    title={formatDate(t.date)}
                  >
                    {t.label}
                  </div>
                );
              })}
            </div>
          </div>

          {/* body */}
          <svg
            ref={svgRef}
            width={scale.width}
            height={Math.max(totalH, 1)}
            className={cn('absolute left-0 select-none', drag && drag.kind !== 'link' && drag.moved && 'cursor-grabbing', drag?.kind === 'link' && 'cursor-crosshair')}
            style={{ top: HEADER_H }}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => setDrag(null)}
            role="presentation"
          >
            <defs>
              <marker id="pf-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 8 4 L 0 8 z" fill="rgb(var(--text-muted))" />
              </marker>
              <marker id="pf-arrow-hi" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 8 4 L 0 8 z" fill="rgb(var(--accent))" />
              </marker>
              <marker id="pf-arrow-crit" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 8 4 L 0 8 z" fill="rgb(var(--danger))" />
              </marker>
              <pattern id="pf-holiday" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="rgb(var(--holiday) / 0.08)" />
                <line x1="0" y1="0" x2="0" y2="6" stroke="rgb(var(--holiday) / 0.28)" strokeWidth="2" />
              </pattern>
            </defs>

            {/* background: weekends, holidays, grid */}
            <g aria-hidden>
              {weekendCols.map((d) => <rect key={d} x={scale.x(d)} y={0} width={scale.px} height={totalH} fill="rgb(var(--text-muted) / 0.07)" />)}
              {holidayCols.map((d) => (
                <rect key={`h${d}`} x={scale.x(d)} y={0} width={Math.max(scale.px, 2)} height={totalH} fill="url(#pf-holiday)">
                  <title>{`${holidays?.get(d)} · ${formatDate(d)}`}</title>
                </rect>
              ))}
              {ticks.bottom.map((t) => <line key={t.key} x1={t.x} x2={t.x} y1={0} y2={totalH} stroke="rgb(var(--gantt-grid))" strokeWidth={1} />)}
              {visible.map((r, k) => (
                <rect key={r.id} x={0} y={(first + k) * ROW_H} width={scale.width} height={ROW_H}
                  fill={hover?.id === r.id || linkedToHover.has(r.id) ? 'rgb(var(--accent) / 0.05)' : drag?.kind === 'link' && drag.overId === r.id ? 'rgb(var(--accent) / 0.12)' : 'transparent'} />
              ))}
              {visible.map((r, k) => <line key={`l${r.id}`} x1={0} x2={scale.width} y1={(first + k + 1) * ROW_H - 0.5} y2={(first + k + 1) * ROW_H - 0.5} stroke="rgb(var(--gantt-grid) / 0.6)" />)}
            </g>

            {/* dependency arrows */}
            <g fill="none">
              {visibleDeps.map((d) => {
                const a = rows[index.get(d.predecessor_id)!];
                const b = rows[index.get(d.successor_id)!];
                const ga = geom(a, index.get(a.id)!);
                const gb = geom(b, index.get(b.id)!);
                if (!ga || !gb) return null;
                const x1 = d.type === 'FS' ? (a.isMilestone ? ga.x1 + scale.px / 2 + 6 : ga.x2) : (a.isMilestone ? ga.x1 + scale.px / 2 - 6 : ga.x1);
                const x2 = b.isMilestone ? gb.x1 + scale.px / 2 - 7 : gb.x1;
                const path = arrowPath(x1, ga.cy, x2, gb.cy, d.type, ROW_H);
                const hi = hoverDep === d.id || hover?.id === a.id || hover?.id === b.id;
                const crit = showCritical && criticalSet.has(a.id) && criticalSet.has(b.id);
                const dim = showCritical && !crit;
                return (
                  <g key={d.id} onMouseEnter={() => setHoverDep(d.id)} onMouseLeave={() => setHoverDep(null)}
                    onClick={() => onDependencyClick?.(d)} className={cn(onDependencyClick && 'cursor-pointer')}>
                    <path d={path} stroke="transparent" strokeWidth={12} />
                    <path
                      d={path}
                      stroke={hi ? 'rgb(var(--accent))' : crit ? 'rgb(var(--danger))' : 'rgb(var(--text-muted) / 0.55)'}
                      strokeWidth={hi ? 2 : 1.4}
                      strokeDasharray={d.type === 'SS' ? '4 3' : undefined}
                      markerEnd={`url(#${hi ? 'pf-arrow-hi' : crit ? 'pf-arrow-crit' : 'pf-arrow'})`}
                      opacity={dim ? 0.25 : 1}
                      style={{ transition: 'stroke .15s, opacity .2s' }}
                    >
                      <title>{`${d.type}${d.lag_days ? ` ${d.lag_days > 0 ? '+' : ''}${d.lag_days}d` : ''}: ${a.name} → ${b.name}${onDependencyClick ? ' (click to remove)' : ''}`}</title>
                    </path>
                  </g>
                );
              })}
            </g>

            {/* bars */}
            <g>
              {visible.map((r, k) => {
                const i = first + k;
                const g = geom(r, i);
                if (!g) return null;
                const crit = showCritical && r.isCritical;
                const dim = showCritical && !r.isCritical;
                const color = crit ? 'rgb(var(--danger))' : r.color;
                const dragging = drag && drag.kind !== 'link' && drag.id === r.id && drag.delta !== 0;
                const canDrag = editable && !!onReschedule && (r.draggable ?? !r.isSummary);
                const canLink = editable && !!onLink && !r.isSummary;
                const pctW = (g.w * Math.min(100, Math.max(0, r.percent))) / 100;
                const showHandles = canLink && (hover?.id === r.id || (drag?.kind === 'link' && drag.id === r.id));
                const labelInside = !r.isMilestone && !r.isSummary && g.w > r.name.length * 6.5 + 16;
                const enter = (e: React.MouseEvent) => { if (!drag) { const p = svgPoint(e); setHover({ id: r.id, x: p.x, y: p.y }); } };

                return (
                  <g key={r.id} opacity={dim ? 0.35 : 1} style={{ transition: 'opacity .2s' }}
                    onMouseEnter={enter} onMouseMove={enter} onMouseLeave={() => !drag && setHover(null)}>
                    {r.isMilestone ? (
                      <g transform={`translate(${g.x1 + scale.px / 2}, ${g.cy})`}
                        className={cn(canDrag ? 'cursor-grab' : 'cursor-pointer')}
                        onPointerDown={(e) => startBarDrag(e, r, 'move')}>
                        <rect x={-7} y={-7} width={14} height={14} rx={2.5} transform="rotate(45)"
                          fill={r.percent >= 100 ? 'rgb(var(--success))' : crit ? 'rgb(var(--danger))' : 'rgb(var(--accent-2))'}
                          stroke="rgb(var(--surface))" strokeWidth={2} />
                      </g>
                    ) : r.isSummary ? (
                      <g className="cursor-pointer" onPointerDown={(e) => startBarDrag(e, r, 'move')}>
                        <rect x={g.x1} y={g.cy - SUMMARY_H / 2} width={g.w} height={SUMMARY_H} rx={2} fill={crit ? 'rgb(var(--danger) / 0.35)' : 'rgb(var(--text-muted) / 0.35)'} />
                        <rect x={g.x1} y={g.cy - SUMMARY_H / 2} width={pctW} height={SUMMARY_H} rx={2} fill={crit ? 'rgb(var(--danger))' : 'rgb(var(--text) / 0.75)'} />
                        <path d={`M ${g.x1} ${g.cy + SUMMARY_H / 2} l 0 5 l 5 -5 z M ${g.x2} ${g.cy + SUMMARY_H / 2} l 0 5 l -5 -5 z`} fill={crit ? 'rgb(var(--danger))' : 'rgb(var(--text) / 0.75)'} />
                      </g>
                    ) : (
                      <g>
                        <rect
                          x={g.x1} y={g.cy - BAR_H / 2} width={g.w} height={BAR_H} rx={5}
                          fill={color} fillOpacity={0.22} stroke={color} strokeOpacity={dragging ? 1 : 0.55} strokeWidth={dragging ? 1.5 : 1}
                          strokeDasharray={r.pinnedStart || r.pinnedEnd ? '3 2' : undefined}
                          className={cn(canDrag ? 'cursor-grab' : 'cursor-pointer')}
                          style={{ transition: drag ? undefined : 'x .3s ease, width .3s ease' }}
                          onPointerDown={(e) => startBarDrag(e, r, 'move')}
                        />
                        <rect x={g.x1} y={g.cy - BAR_H / 2} width={pctW} height={BAR_H} rx={5} fill={color} pointerEvents="none"
                          style={{ transition: drag ? undefined : 'x .3s ease, width .4s ease' }} />
                        {labelInside && (
                          <text x={g.x1 + 8} y={g.cy + 4} fontSize={11} fontWeight={500} fill="rgb(var(--text))" pointerEvents="none" className="select-none"
                            style={{ paintOrder: 'stroke', stroke: 'rgb(var(--surface) / 0.55)', strokeWidth: 3 }}>
                            {r.name}
                          </text>
                        )}
                        {canDrag && (
                          <>
                            <rect x={g.x1 - 2} y={g.cy - BAR_H / 2} width={7} height={BAR_H} fill="transparent" className="cursor-ew-resize" onPointerDown={(e) => startBarDrag(e, r, 'start')} />
                            <rect x={g.x2 - 5} y={g.cy - BAR_H / 2} width={7} height={BAR_H} fill="transparent" className="cursor-ew-resize" onPointerDown={(e) => startBarDrag(e, r, 'end')} />
                          </>
                        )}
                      </g>
                    )}

                    {/* outside label */}
                    {!labelInside && (
                      <text x={(r.isMilestone ? g.x1 + scale.px / 2 + 12 : g.x2 + 8)} y={g.cy + 4} fontSize={11} fill="rgb(var(--text-muted))" pointerEvents="none" className="select-none">
                        {r.isSummary ? `${r.name} · ${Math.round(r.percent)}%` : r.name}
                      </text>
                    )}

                    {/* conflict badge */}
                    {r.conflict && (
                      <g transform={`translate(${(r.isMilestone ? g.x1 + scale.px / 2 : g.x2) + (labelInside || r.isMilestone ? 10 : -2)}, ${g.cy - BAR_H / 2 - 2})`} pointerEvents="all">
                        <circle r={7} fill="rgb(var(--warning))" stroke="rgb(var(--surface))" strokeWidth={2} />
                        <text textAnchor="middle" y={3.5} fontSize={10} fontWeight={700} fill="rgb(var(--bg))">!</text>
                        <title>{`Conflict: ${r.conflict}`}</title>
                      </g>
                    )}

                    {/* link handles */}
                    {showHandles && (
                      <>
                        {[{ side: 'start' as const, x: r.isMilestone ? g.x1 + scale.px / 2 - 11 : g.x1 - 7 }, { side: 'end' as const, x: r.isMilestone ? g.x1 + scale.px / 2 + 11 : g.x2 + 7 }].map((h) => (
                          <circle key={h.side} cx={h.x} cy={g.cy} r={4.5} fill="rgb(var(--surface))" stroke="rgb(var(--accent))" strokeWidth={2} className="cursor-crosshair"
                            onPointerDown={(e) => startLink(e, r, h.side)}>
                            <title>{h.side === 'end' ? 'Drag to another task: finish → start' : 'Drag to another task: start → start'}</title>
                          </circle>
                        ))}
                      </>
                    )}

                    {/* drag date preview */}
                    {dragging && (
                      <text x={g.x1} y={g.cy - BAR_H / 2 - 5} fontSize={10.5} fontWeight={600} fill="rgb(var(--accent))" className="select-none">
                        {formatShort(preview(r).start)} → {formatShort(preview(r).end)}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>

            {/* link rubber-band */}
            {drag?.kind === 'link' && (
              <g pointerEvents="none">
                <path d={`M ${drag.x0} ${drag.y0} C ${drag.x0 + 40 * (drag.side === 'end' ? 1 : -1)} ${drag.y0}, ${drag.x - 40} ${drag.y}, ${drag.x} ${drag.y}`}
                  fill="none" stroke="rgb(var(--accent))" strokeWidth={2} strokeDasharray="5 4" markerEnd="url(#pf-arrow-hi)" />
              </g>
            )}

            {/* today */}
            {todayX != null && (
              <g pointerEvents="none">
                <line x1={todayX} x2={todayX} y1={0} y2={totalH} stroke="rgb(var(--accent))" strokeWidth={1.5} />
              </g>
            )}
          </svg>
          {/* hover card */}
          {hoverRow && hover && hover.x >= 0 && !drag && (
            <HoverCard row={hoverRow} x={hover.x} y={hover.y + HEADER_H} maxX={view.left + view.w} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Translate a drag into new pinned dates. */
export function previewPatch(row: GanttRow, kind: 'move' | 'start' | 'end', delta: number): { pinned_start?: ISODate | null; pinned_end?: ISODate | null } | null {
  if (!row.start || !row.end || !delta) return null;
  if (kind === 'move') {
    const patch: { pinned_start: ISODate; pinned_end?: ISODate } = { pinned_start: addDaysISO(row.start, delta) };
    if (row.pinnedEnd || row.isMilestone) patch.pinned_end = addDaysISO(row.end, delta);
    return patch;
  }
  if (kind === 'start') {
    const s = addDaysISO(row.start, delta);
    return { pinned_start: s > row.end ? row.end : s, pinned_end: row.pinnedEnd ?? row.end };
  }
  const e = addDaysISO(row.end, delta);
  return { pinned_start: row.pinnedStart ?? row.start, pinned_end: e < row.start ? row.start : e };
}

function HoverCard({ row: r, x, y, maxX }: { row: GanttRow; x: number; y: number; maxX: number }) {
  const W = 260;
  const left = Math.min(x + 14, maxX - W - 12);
  const variance = r.plannedPercent != null ? r.percent - r.plannedPercent : null;
  return (
    <div className="pointer-events-none absolute z-30 rounded-xl border border-border bg-surface p-3 text-xs shadow-pop" style={{ left, top: y + 16, width: W }} role="tooltip">
      <div className="flex items-start gap-2">
        {r.isMilestone ? <Diamond className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-2" fill="currentColor" /> : <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: r.color }} />}
        <div className="min-w-0">
          <div className="text-[0.8125rem] font-semibold leading-snug text-text">{r.name}</div>
          {r.subtitle && <div className="truncate text-muted">{r.subtitle}</div>}
        </div>
      </div>
      <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted">{r.isMilestone ? 'Date' : 'Dates'}</dt>
        <dd className="tabular-nums">{r.isMilestone ? formatDate(r.start) : `${formatShort(r.start)} → ${formatShort(r.end)}`}{(r.pinnedStart || r.pinnedEnd) && <span className="ml-1 text-accent">· pinned</span>}</dd>
        {!r.isMilestone && r.start && r.end && <><dt className="text-muted">Span</dt><dd className="tabular-nums">{diffDaysISO(r.end, r.start) + 1} calendar days</dd></>}
        <dt className="text-muted">Progress</dt>
        <dd className="tabular-nums">{Math.round(r.percent)}%{r.plannedPercent != null && <span className="text-muted"> / planned {Math.round(r.plannedPercent)}%</span>}
          {variance != null && variance < -5 && <span className="ml-1 text-warning">({Math.round(variance)} pts)</span>}</dd>
        {r.assignee && <><dt className="text-muted">Assignee</dt><dd className={cn(r.assignee.inherited && 'italic text-muted')}>{r.assignee.name}{r.assignee.inherited && ' (inherited)'}</dd></>}
        {r.slackDays != null && <><dt className="text-muted">Slack</dt><dd className={cn('tabular-nums', r.isCritical && 'text-danger')}>{+r.slackDays.toFixed(1)} working days{r.isCritical && ' · critical'}</dd></>}
      </dl>
      {r.conflict && <div className="mt-2 rounded-md bg-warning/12 px-2 py-1.5 text-warning">{r.conflict}</div>}
    </div>
  );
}

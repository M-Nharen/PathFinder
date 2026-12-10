import { format, getDaysInMonth } from 'date-fns';
import { memo } from 'react';
import type { Holiday } from '@/api';
import { cn } from '@/lib/cn';
import { todayISO, weekdayMon0 } from '@/lib/dates';
import { WEEKDAYS_MON0 } from '@/lib/format';

const pad = (n: number) => String(n).padStart(2, '0');

/** 12 mini month grids. Clicking a day calls `onDay(date, el)`. */
export const YearView = memo(function YearView({ year, weeklyOff, holidays, color, onDay, selected }: {
  year: number;
  weeklyOff: number[];
  holidays: Map<string, Holiday>;
  color: string;
  onDay?: (date: string, el: HTMLElement) => void;
  selected?: string | null;
}) {
  const today = todayISO();
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {Array.from({ length: 12 }, (_, m) => {
        const first = `${year}-${pad(m + 1)}-01`;
        const lead = weekdayMon0(first);
        const n = getDaysInMonth(new Date(year, m, 1));
        const count = [...holidays.keys()].filter((d) => d.startsWith(`${year}-${pad(m + 1)}`)).length;
        return (
          <div key={m}>
            <div className="mb-1.5 flex items-baseline justify-between">
              <div className="text-sm font-semibold text-text">{format(new Date(year, m, 1), 'MMMM')}</div>
              {count > 0 && <div className="text-[0.7rem] text-muted">{count} holiday{count > 1 ? 's' : ''}</div>}
            </div>
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {WEEKDAYS_MON0.map((w, i) => <div key={w} className={cn('pb-0.5 text-[0.6rem] font-semibold uppercase', weeklyOff.includes(i) ? 'text-muted/60' : 'text-muted')}>{w.slice(0, 2)}</div>)}
              {Array.from({ length: lead }, (_, i) => <div key={`l${i}`} />)}
              {Array.from({ length: n }, (_, i) => {
                const d = `${year}-${pad(m + 1)}-${pad(i + 1)}`;
                const off = weeklyOff.includes((lead + i) % 7);
                const h = holidays.get(d);
                return (
                  <button
                    key={d}
                    type="button"
                    title={h ? h.name : off ? 'Weekly off' : undefined}
                    aria-label={`${format(new Date(year, m, i + 1), 'EEEE d MMMM')}${h ? ` — holiday: ${h.name}` : off ? ' — weekly off' : ''}`}
                    aria-pressed={!!h}
                    disabled={!onDay}
                    onClick={(e) => onDay?.(d, e.currentTarget)}
                    className={cn(
                      'relative flex h-7 items-center justify-center rounded-md text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70',
                      h ? 'font-semibold text-white' : off ? 'bg-weekend/60 text-muted/70' : 'text-text',
                      onDay && !h && 'hover:bg-surface-2',
                      onDay && 'cursor-pointer',
                      !onDay && 'cursor-default',
                      d === today && !h && 'ring-1 ring-inset ring-accent',
                      selected === d && 'ring-2 ring-accent',
                    )}
                    style={h ? { backgroundColor: color } : undefined}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
});

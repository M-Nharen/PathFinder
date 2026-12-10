import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek, subMonths } from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatDate, fromISO, getWeekStart, toISO, todayISO } from '@/lib/dates';
import type { ISODate } from '@/api/types';
import { Popover } from './Popover';

export interface DatePickerProps {
  value: ISODate | null | undefined;
  onChange: (v: ISODate | null) => void;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  min?: ISODate;
  max?: ISODate;
  className?: string;
  id?: string;
  invalid?: boolean;
  /** Highlight days (e.g. holidays) */
  marked?: Set<string>;
  'aria-label'?: string;
}

export function DatePicker({ value, onChange, placeholder = 'Pick a date', clearable, disabled, min, max, className, id, invalid, marked, ...aria }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <div className={cn('relative', className)}>
      <button
        ref={anchor}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={aria['aria-label']}
        onClick={() => setOpen((v) => !v)}
        className={cn('pf-input flex items-center gap-2 text-left', !value && 'text-muted', invalid && 'border-danger')}
      >
        <CalendarDays className="h-4 w-4 shrink-0 text-muted" aria-hidden />
        <span className="flex-1 truncate tabular-nums">{value ? formatDate(value) : placeholder}</span>
      </button>
      {clearable && value && !disabled && (
        <button type="button" aria-label="Clear date" onClick={() => onChange(null)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-text">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      <Popover open={open} onOpenChange={setOpen} anchor={anchor} className="p-3">
        <Calendar
          value={value ?? null}
          min={min}
          max={max}
          marked={marked}
          onSelect={(d) => {
            onChange(d);
            setOpen(false);
            anchor.current?.focus();
          }}
        />
      </Popover>
    </div>
  );
}

export function Calendar({ value, onSelect, min, max, marked }: { value: ISODate | null; onSelect: (d: ISODate) => void; min?: ISODate; max?: ISODate; marked?: Set<string> }) {
  const [month, setMonth] = useState(() => startOfMonth(fromISO(value ?? todayISO())));
  const [focus, setFocus] = useState<ISODate>(value ?? todayISO());
  const grid = useRef<HTMLDivElement>(null);
  const ws = getWeekStart();
  const days = eachDayOfInterval({ start: startOfWeek(month, { weekStartsOn: ws }), end: endOfWeek(endOfMonth(month), { weekStartsOn: ws }) });
  const today = todayISO();
  const labels = Array.from({ length: 7 }, (_, i) => format(days[i], 'EEEEEE'));

  useEffect(() => {
    grid.current?.querySelector<HTMLElement>(`[data-day="${focus}"]`)?.focus();
  }, [focus, month]);

  const move = (n: number) => {
    const d = fromISO(focus);
    d.setDate(d.getDate() + n);
    const iso = toISO(d);
    if (!isSameMonth(d, month)) setMonth(startOfMonth(d));
    setFocus(iso);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const map: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (map[e.key] !== undefined) { e.preventDefault(); move(map[e.key]); }
    if (e.key === 'PageUp') { e.preventDefault(); setMonth((m) => subMonths(m, 1)); }
    if (e.key === 'PageDown') { e.preventDefault(); setMonth((m) => addMonths(m, 1)); }
  };

  return (
    <div className="w-[15.5rem] select-none" role="dialog" aria-label="Choose date">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="Previous month" className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-text" onClick={() => setMonth((m) => subMonths(m, 1))}>
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-sm font-semibold" aria-live="polite">{format(month, 'MMMM yyyy')}</div>
        <button type="button" aria-label="Next month" className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-text" onClick={() => setMonth((m) => addMonths(m, 1))}>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[0.65rem] font-medium uppercase text-muted">
        {labels.map((l, i) => <div key={i} className="py-1">{l}</div>)}
      </div>
      <div ref={grid} role="grid" className="grid grid-cols-7 gap-0.5" onKeyDown={onKey}>
        {days.map((d) => {
          const iso = toISO(d);
          const sel = iso === value;
          const out = !isSameMonth(d, month);
          const dis = (min && iso < min) || (max && iso > max);
          return (
            <button
              key={iso}
              type="button"
              data-day={iso}
              role="gridcell"
              aria-selected={sel}
              tabIndex={iso === focus ? 0 : -1}
              disabled={!!dis}
              onClick={() => onSelect(iso)}
              className={cn(
                'relative h-8 rounded-lg text-xs tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-25',
                sel ? 'bg-accent font-semibold text-accent-fg' : 'hover:bg-surface-2',
                !sel && out && 'text-muted/50',
                !sel && iso === today && 'font-semibold text-accent ring-1 ring-inset ring-accent/40',
              )}
            >
              {d.getDate()}
              {marked?.has(iso) && <span className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-holiday" />}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between border-t border-border/70 pt-2">
        <button type="button" className="text-xs font-medium text-accent hover:underline" onClick={() => onSelect(today)}>
          Today
        </button>
        <span className="text-[0.65rem] text-muted">←↑→↓ · PgUp/PgDn</span>
      </div>
    </div>
  );
}

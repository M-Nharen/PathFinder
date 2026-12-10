import { addWeeks, format } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, IconButton } from '@/components/ui';
import { addDaysISO, fromISO, mondayOf, toISO, todayISO } from '@/lib/dates';

/** Prev / this week / next control. `week` is always a Monday ISO date. */
export function WeekNav({ week, onChange, className }: { week: string; onChange: (w: string) => void; className?: string }) {
  const end = addDaysISO(week, 6);
  const thisWeek = mondayOf(todayISO());
  const label = `${format(fromISO(week), 'd MMM')} – ${format(fromISO(end), week.slice(0, 4) === end.slice(0, 4) ? 'd MMM yyyy' : 'd MMM yyyy')}`;
  return (
    <div className={`flex items-center gap-1 ${className ?? ''}`}>
      <IconButton label="Previous week" variant="secondary" size="sm" onClick={() => onChange(toISO(addWeeks(fromISO(week), -1)))}><ChevronLeft className="h-4 w-4" /></IconButton>
      <div className="min-w-[11rem] text-center text-sm font-medium tabular-nums text-text">{label}</div>
      <IconButton label="Next week" variant="secondary" size="sm" onClick={() => onChange(toISO(addWeeks(fromISO(week), 1)))}><ChevronRight className="h-4 w-4" /></IconButton>
      {week !== thisWeek && <Button size="sm" variant="ghost" onClick={() => onChange(thisWeek)}>This week</Button>}
    </div>
  );
}

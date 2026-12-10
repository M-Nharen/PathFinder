import { Check, MessageSquare, Undo2 } from 'lucide-react';
import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Person } from '@/api';
import { Avatar, Badge, IconButton, Tooltip } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatShort } from '@/lib/dates';
import { STATUS_LABEL, STATUS_TONE, clamp } from '@/lib/format';
import type { WeekRow } from '@/features/people/shared/normalize';

export type Mode = 'abs' | 'delta';
export interface Draft { mode: Mode; value: number; note: string }

/** Resulting cumulative % for a draft. */
export const resultOf = (row: WeekRow, d: Draft) => clamp(d.mode === 'abs' ? d.value : row.previous + d.value, 0, 100);

export function initialDraft(row: WeekRow, mode: Mode): Draft {
  const note = row.week_log?.note ?? '';
  if (mode === 'delta') return { mode, value: row.week_log?.delta_entered ?? Math.max(0, row.current - row.previous), note };
  return { mode, value: row.current, note };
}

export const ProgressRow = memo(function ProgressRow({ row, draft, dirty, editable, assignee, onChange, onReset }: {
  row: WeekRow;
  draft: Draft;
  dirty: boolean;
  editable: boolean;
  assignee?: Person;
  onChange: (taskId: number, d: Draft) => void;
  onReset: (taskId: number) => void;
}) {
  const [noteOpen, setNoteOpen] = useState(!!draft.note);
  const result = resultOf(row, draft);
  const gap = result - row.planned;
  const behind = gap < -5;
  const set = (patch: Partial<Draft>) => onChange(row.task_id, { ...draft, ...patch });
  const setResult = (v: number) => set({ value: draft.mode === 'abs' ? clamp(Math.round(v), 0, 100) : clamp(Math.round(v) - row.previous, -row.previous, 100 - row.previous) });

  return (
    <div className={cn('group grid items-center gap-x-4 gap-y-2 border-b border-border/40 px-5 py-3 transition-colors last:border-b-0 md:grid-cols-[minmax(14rem,1.3fr)_minmax(18rem,2fr)_auto]', dirty && 'bg-accent/[0.05]')}>
      {/* task */}
      <div className="flex min-w-0 items-center gap-3">
        {assignee ? <Avatar name={assignee.name} color={assignee.color} initials={assignee.avatar_initials} size="sm" tooltip /> : <Avatar name="Unassigned" size="sm" muted />}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Link to={`/projects/${row.project_id}?task=${row.task_id}`} className="truncate text-sm font-medium text-text hover:text-accent">{row.name}</Link>
            {row.status === 'blocked' && <Badge size="sm" tone={STATUS_TONE.blocked}>{STATUS_LABEL.blocked}</Badge>}
            {dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-label="Unsaved" />}
          </div>
          <div className="truncate text-xs text-muted">
            {row.path.length > 0 && <span>{row.path.join(' › ')} · </span>}
            <span className={cn(row.end && row.end < new Date().toISOString().slice(0, 10) && result < 100 && 'text-danger')}>{formatShort(row.start)} – {formatShort(row.end)}</span>
          </div>
        </div>
      </div>

      {/* slider */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="relative flex-1 py-2">
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-surface-2">
            <div className="absolute inset-y-0 left-0 bg-muted/30" style={{ width: `${row.previous}%` }} />
            <div className={cn('absolute inset-y-0 left-0 rounded-full transition-[width] duration-150', result >= 100 ? 'bg-success' : behind ? 'bg-warning' : 'bg-accent')} style={{ width: `${result}%` }} />
          </div>
          <Tooltip content={`Planned by end of week: ${Math.round(row.planned)}%`}>
            <div className="absolute top-0 h-full w-0.5 -translate-x-1/2 rounded bg-text/60" style={{ left: `${clamp(row.planned, 0, 100)}%` }} aria-hidden />
          </Tooltip>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={result}
            disabled={!editable}
            aria-label={`${row.name} percent complete`}
            onChange={(e) => setResult(Number(e.target.value))}
            className="pf-progress-range relative z-[1] w-full cursor-pointer appearance-none bg-transparent disabled:cursor-default"
          />
        </div>
        <div className="w-24 shrink-0 text-right text-xs leading-tight">
          <div className={cn('font-semibold tabular-nums', behind ? 'text-warning' : 'text-text')}>{Math.round(result)}%{result !== row.previous && <span className="ml-1 font-normal text-muted">({result > row.previous ? '+' : ''}{Math.round(result - row.previous)})</span>}</div>
          <div className="text-muted">plan {Math.round(row.planned)}%</div>
        </div>
      </div>

      {/* inputs */}
      <div className="flex items-center gap-1.5 md:justify-end">
        {editable ? (
          <>
            <div className="flex h-8 overflow-hidden rounded-lg border border-border bg-surface-2/60" role="group" aria-label="Entry mode">
              {(['abs', 'delta'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={draft.mode === m}
                  title={m === 'abs' ? 'Absolute: total % complete' : `Delta: add to last week's ${Math.round(row.previous)}%`}
                  onClick={() => m !== draft.mode && onChange(row.task_id, { mode: m, value: m === 'abs' ? result : result - row.previous, note: draft.note })}
                  className={cn('w-7 text-sm font-semibold transition-colors', draft.mode === m ? 'bg-accent text-accent-fg' : 'text-muted hover:text-text')}>
                  {m === 'abs' ? '=' : '+'}
                </button>
              ))}
            </div>
            <div className="relative">
              <input
                type="number"
                inputMode="numeric"
                aria-label={draft.mode === 'abs' ? 'Percent complete' : 'Percent added this week'}
                min={draft.mode === 'abs' ? 0 : -row.previous}
                max={draft.mode === 'abs' ? 100 : 100 - row.previous}
                value={Number.isFinite(draft.value) ? draft.value : ''}
                onChange={(e) => set({ value: e.target.value === '' ? 0 : Number(e.target.value) })}
                onBlur={() => set({ value: draft.mode === 'abs' ? clamp(draft.value, 0, 100) : clamp(draft.value, -row.previous, 100 - row.previous) })}
                className="pf-input pf-num h-8 w-[4.75rem] pl-2 pr-6 text-right tabular-nums"
              />
              <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted">%</span>
            </div>
            <IconButton label={noteOpen ? 'Hide note' : 'Add note'} size="sm" variant={draft.note ? 'subtle' : 'ghost'} onClick={() => setNoteOpen((v) => !v)}><MessageSquare className="h-3.5 w-3.5" /></IconButton>
            <IconButton label="Mark done (100%)" size="sm" variant={result >= 100 ? 'subtle' : 'ghost'} onClick={() => setResult(100)}><Check className="h-4 w-4" /></IconButton>
            <IconButton label="Undo changes" size="sm" className={cn(!dirty && 'invisible')} onClick={() => onReset(row.task_id)}><Undo2 className="h-3.5 w-3.5" /></IconButton>
          </>
        ) : (
          row.week_log?.note ? <Tooltip content={row.week_log.note}><MessageSquare className="h-4 w-4 text-muted" /></Tooltip> : null
        )}
      </div>

      {editable && noteOpen && (
        <div className="md:col-span-3">
          <input
            className="pf-input h-8 w-full text-sm"
            placeholder={row.last_log?.note ? `Last note: ${row.last_log.note}` : 'Note for this week (optional)'}
            value={draft.note}
            aria-label="Note"
            onChange={(e) => set({ note: e.target.value })}
          />
        </div>
      )}
    </div>
  );
});

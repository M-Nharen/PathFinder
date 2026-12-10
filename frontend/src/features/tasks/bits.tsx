import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Person, Priority, TaskRow, TaskStatus } from '@/api/types';
import { Avatar, Tooltip } from '@/components/ui';
import { cn } from '@/lib/cn';
import { PRIORITY_LABEL, STATUS_LABEL } from '@/lib/format';

export const STATUSES: TaskStatus[] = ['not_started', 'in_progress', 'blocked', 'done'];
export const PRIORITIES: Priority[] = ['low', 'med', 'high', 'critical'];

export const STATUS_COLOR: Record<TaskStatus, string> = {
  not_started: 'rgb(var(--text-muted))',
  in_progress: 'rgb(var(--info))',
  blocked: 'rgb(var(--danger))',
  done: 'rgb(var(--success))',
};
export const PRIORITY_COLOR: Record<Priority, string> = {
  low: 'rgb(var(--text-muted))', med: 'rgb(var(--info))', high: 'rgb(var(--warning))', critical: 'rgb(var(--danger))',
};

/** Assignee avatar + name; inherited assignees are shown muted with a hint. */
export function AssigneeChip({ row, personById, compact }: { row: Pick<TaskRow, 'assignee_id' | 'effective_assignee_id'>; personById: Map<number, Person>; compact?: boolean }) {
  const id = row.assignee_id ?? row.effective_assignee_id;
  const inherited = row.assignee_id == null && row.effective_assignee_id != null;
  const p = id != null ? personById.get(id) : undefined;
  if (!p) {
    return <span className="inline-flex items-center gap-1.5 text-xs text-muted/80"><span className="h-5 w-5 rounded-full border border-dashed border-border" />{!compact && 'Unassigned'}</span>;
  }
  const chip = (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5 text-xs', inherited ? 'text-muted' : 'text-text')}>
      <Avatar name={p.name} color={p.color} initials={p.avatar_initials} size="xs" muted={inherited} />
      {!compact && <span className={cn('truncate', inherited && 'italic')}>{p.name}</span>}
    </span>
  );
  return <Tooltip content={inherited ? `${p.name} (inherited from parent)` : p.name}>{chip}</Tooltip>;
}

export function StatusDot({ status }: { status: TaskStatus }) {
  return <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: STATUS_COLOR[status] }} aria-label={STATUS_LABEL[status]} />;
}

const cellInput = 'h-7 w-full rounded-md border border-accent bg-surface px-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-accent/25';

/** Click-to-edit text. Enter commits, Escape cancels. */
export function EditableText({ value, onCommit, disabled, className, placeholder, ariaLabel }: {
  value: string; onCommit: (v: string) => void; disabled?: boolean; className?: string; placeholder?: string; ariaLabel?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (editing) { setDraft(value); setTimeout(() => ref.current?.select(), 0); } }, [editing, value]);
  const commit = () => {
    setEditing(false);
    const v = draft.trim();
    if (v && v !== value) onCommit(v);
  };
  if (editing) {
    return (
      <input
        ref={ref}
        className={cellInput}
        value={draft}
        aria-label={ariaLabel}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e: KeyboardEvent) => {
          e.stopPropagation();
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setEditing(false);
        }}
      />
    );
  }
  return (
    <span
      className={cn('block truncate rounded px-1 -mx-1', !disabled && 'cursor-text hover:bg-surface-2/80', className)}
      onDoubleClick={(e) => { if (!disabled) { e.stopPropagation(); setEditing(true); } }}
      onKeyDown={(e) => { if (!disabled && e.key === 'F2') { e.stopPropagation(); setEditing(true); } }}
      title={disabled ? value : `${value} — double-click to rename`}
    >
      {value || <span className="text-muted">{placeholder}</span>}
    </span>
  );
}

/** Click-to-edit number. */
export function EditableNumber({ value, onCommit, disabled, min = 0, max, step = 1, suffix, className, ariaLabel, emptyLabel = '—' }: {
  value: number | null; onCommit: (v: number) => void; disabled?: boolean; min?: number; max?: number; step?: number; suffix?: string; className?: string; ariaLabel?: string; emptyLabel?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (editing) { setDraft(value == null ? '' : String(value)); setTimeout(() => ref.current?.select(), 0); } }, [editing, value]);
  const commit = () => {
    setEditing(false);
    const n = Number(draft);
    if (draft.trim() === '' || Number.isNaN(n)) return;
    const c = Math.max(min, max != null ? Math.min(max, n) : n);
    if (c !== value) onCommit(c);
  };
  if (editing) {
    return (
      <input
        ref={ref}
        type="number"
        className={cn(cellInput, 'text-right tabular-nums')}
        value={draft}
        min={min}
        max={max}
        step={step}
        aria-label={ariaLabel}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setEditing(false);
        }}
      />
    );
  }
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn('w-full rounded px-1 text-right tabular-nums disabled:cursor-default', !disabled && 'hover:bg-surface-2/80', className)}
      onClick={(e) => { if (!disabled) { e.stopPropagation(); setEditing(true); } }}
    >
      {value == null ? <span className="text-muted">{emptyLabel}</span> : `${+value.toFixed(2)}${suffix ?? ''}`}
    </button>
  );
}

/** Compact native select used inside table cells. */
export function CellSelect<V extends string>({ value, options, onChange, disabled, ariaLabel, className, render }: {
  value: V; options: { value: V; label: string }[]; onChange: (v: V) => void; disabled?: boolean; ariaLabel: string; className?: string; render?: React.ReactNode;
}) {
  return (
    <span className={cn('relative inline-flex max-w-full items-center', className)} onClick={(e) => e.stopPropagation()}>
      {render}
      {!disabled && (
        <select
          aria-label={ariaLabel}
          className="absolute inset-0 cursor-pointer opacity-0"
          value={value}
          onChange={(e) => onChange(e.target.value as V)}
        >
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </span>
  );
}

export const STATUS_OPTIONS = STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }));
export const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }));

/** Parents don't store a meaningful status — derive it from the rolled-up percent. */
export function displayStatus(r: Pick<TaskRow, 'has_children' | 'percent' | 'status'>): TaskStatus {
  if (!r.has_children) return r.status;
  return r.percent >= 100 ? 'done' : r.percent > 0 ? 'in_progress' : 'not_started';
}

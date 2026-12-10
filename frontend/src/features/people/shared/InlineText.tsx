import { Check, Pencil, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

/**
 * Click-to-edit text. Enter/blur saves, Escape cancels. Renders plain text when
 * `editable` is false (view-only users).
 */
export function InlineText({ value, onSave, editable, className, inputClassName, label, placeholder, mono }: {
  value: string;
  onSave: (next: string) => Promise<unknown> | void;
  editable: boolean;
  className?: string;
  inputClassName?: string;
  label: string;
  placeholder?: string;
  mono?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Enter disables the input while saving, which fires blur → guard against a second save.
  const inFlight = useRef(false);

  useEffect(() => { if (!editing) setDraft(value); }, [value, editing]);
  useEffect(() => { if (editing) input.current?.select(); }, [editing]);

  const commit = async () => {
    if (inFlight.current) return;
    const next = draft.trim();
    if (!next || next === value) { setEditing(false); setDraft(value); return; }
    inFlight.current = true;
    setSaving(true);
    let failed = false;
    try {
      await onSave(next);
      setEditing(false);
    } catch {
      failed = true;
    } finally {
      setSaving(false);
      inFlight.current = false;
    }
    if (failed) setTimeout(() => input.current?.focus(), 0);
  };

  if (!editable) return <span className={cn(mono && 'font-mono', className)}>{value}</span>;

  if (!editing) {
    return (
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setEditing(true); }}
        onKeyDown={(e) => e.stopPropagation()}
        className={cn('group/inline inline-flex max-w-full items-center gap-1.5 rounded-md px-1 -mx-1 text-left transition-colors hover:bg-surface-2/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60', mono && 'font-mono', className)}
        aria-label={`Edit ${label}`}
        title={`Edit ${label}`}
      >
        <span className="whitespace-nowrap">{value || <span className="text-muted">{placeholder}</span>}</span>
        <Pencil className="h-3 w-3 shrink-0 text-muted opacity-0 transition-opacity group-hover/inline:opacity-100 group-focus-visible/inline:opacity-100" aria-hidden />
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      <input
        ref={input}
        aria-label={label}
        value={draft}
        disabled={saving}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') { e.preventDefault(); void commit(); }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(value); setEditing(false); }
        }}
        onBlur={() => void commit()}
        className={cn('pf-input h-8 min-w-[8rem] px-2 py-0', mono && 'font-mono', inputClassName)}
      />
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => void commit()} className="rounded p-1 text-success hover:bg-success/10" aria-label="Save"><Check className="h-3.5 w-3.5" /></button>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setDraft(value); setEditing(false); }} className="rounded p-1 text-muted hover:bg-surface-2" aria-label="Cancel"><X className="h-3.5 w-3.5" /></button>
    </span>
  );
}

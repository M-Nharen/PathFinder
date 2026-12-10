import { useEffect, useState } from 'react';
import type { CalendarGroupInput } from '@/api';
import { Button, ColorPicker, Field, Input, Modal, Textarea } from '@/components/ui';
import { cn } from '@/lib/cn';
import { WEEKDAYS_MON0 } from '@/lib/format';

const EMPTY: CalendarGroupInput = { name: '', color: '#A78BFA', description: '', weekly_off: [5, 6] };

export function GroupModal({ open, onClose, onSubmit, saving }: { open: boolean; onClose: () => void; onSubmit: (b: CalendarGroupInput) => void; saving?: boolean }) {
  const [f, setF] = useState(EMPTY);
  useEffect(() => { if (open) setF(EMPTY); }, [open]);
  const ok = f.name.trim().length > 0;
  const submit = () => ok && onSubmit({ ...f, name: f.name.trim(), description: f.description?.trim() ?? '' });
  return (
    <Modal open={open} onClose={onClose} title="New calendar" description="A group of people sharing weekly-off days and holidays."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={saving} disabled={!ok} onClick={submit}>Create</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Name" required>{(id) => <Input id={id} data-autofocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Head Office, Remote EU" />}</Field>
        <Field label="Description">{(id) => <Textarea id={id} rows={2} value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Optional" />}</Field>
        <Field label="Weekly off">
          <div className="flex gap-1.5">
            {WEEKDAYS_MON0.map((w, i) => {
              const off = f.weekly_off?.includes(i);
              return (
                <button key={w} type="button" aria-pressed={off} onClick={() => setF({ ...f, weekly_off: off ? f.weekly_off!.filter((x) => x !== i) : [...(f.weekly_off ?? []), i].sort() })}
                  className={cn('h-9 w-11 rounded-lg border text-xs font-semibold', off ? 'border-border bg-weekend/60 text-muted' : 'border-accent/40 bg-accent/15 text-accent')}>{w}</button>
              );
            })}
          </div>
        </Field>
        <Field label="Colour"><ColorPicker value={f.color} onChange={(c) => setF({ ...f, color: c })} /></Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

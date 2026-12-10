import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { leaveApi, type HalfDay, type ID, type Leave, type LeaveInput } from '@/api';
import { Button, DatePicker, Field, Modal, Segmented, Select, Textarea, confirm, toast } from '@/components/ui';
import { todayISO, formatDate, workingDaysBetween } from '@/lib/dates';
import { useLookups } from '@/lib/useSettings';

/** Invalidate everything leave touches: balances, schedules, workload, Gantt (rescheduled server-side). */
export function invalidateLeaveRelated(qc: ReturnType<typeof useQueryClient>) {
  for (const k of [['leave'], ['people'], ['workload'], ['projects'], ['reports'], ['progress']]) qc.invalidateQueries({ queryKey: k });
}

export function LeaveModal({ open, onClose, personId, leave, defaultDate, lockPerson = true }: {
  open: boolean;
  onClose: () => void;
  /** Pre-select (and lock) a person. */
  personId?: ID;
  /** Edit an existing record. */
  leave?: Leave | null;
  defaultDate?: string;
  lockPerson?: boolean;
}) {
  const qc = useQueryClient();
  const { people, leaveTypes, groupById, personById } = useLookups();
  const [form, setForm] = useState<LeaveInput>({ person_id: 0, leave_type_id: 0, start_date: todayISO(), end_date: todayISO(), half_day: 'none', note: '' });

  useEffect(() => {
    if (!open) return;
    if (leave) setForm({ person_id: leave.person_id, leave_type_id: leave.leave_type_id, start_date: leave.start_date, end_date: leave.end_date, half_day: leave.half_day, note: leave.note ?? '' });
    else {
      const d = defaultDate ?? todayISO();
      setForm({ person_id: personId ?? 0, leave_type_id: leaveTypes[0]?.id ?? 0, start_date: d, end_date: d, half_day: 'none', note: '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, leave?.id]);

  const set = <K extends keyof LeaveInput>(k: K, v: LeaveInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const single = form.start_date === form.end_date;
  const half: HalfDay = single ? form.half_day ?? 'none' : 'none';

  const estimate = useMemo(() => {
    if (!form.start_date || !form.end_date || form.end_date < form.start_date) return null;
    const person = personById.get(form.person_id);
    const offs = person?.group_ids?.length ? [...new Set(person.group_ids.flatMap((g) => groupById.get(g)?.weekly_off ?? []))] : [5, 6];
    const n = workingDaysBetween(form.start_date, form.end_date, offs);
    return half !== 'none' ? Math.min(n, 0.5) : n;
  }, [form.start_date, form.end_date, form.person_id, half, personById, groupById]);

  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, half_day: half, note: form.note?.trim() || '' };
      return leave ? leaveApi.update(leave.id, body) : leaveApi.create(body);
    },
    onSuccess: () => { invalidateLeaveRelated(qc); toast.success(leave ? 'Leave updated' : 'Leave added', { description: 'Schedules were recalculated.' }); onClose(); },
    onError: (e) => toast.fromError(e, 'Could not save leave'),
  });
  const del = useMutation({
    mutationFn: () => leaveApi.remove(leave!.id),
    onSuccess: () => { invalidateLeaveRelated(qc); toast.success('Leave deleted'); onClose(); },
    onError: (e) => toast.fromError(e),
  });

  const invalid = !form.person_id || !form.leave_type_id || !form.start_date || !form.end_date || form.end_date < form.start_date;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={leave ? 'Edit leave' : 'Add leave'}
      description="Leave removes capacity; affected tasks are rescheduled automatically."
      footer={<>
        {leave && <Button variant="ghost" className="mr-auto text-danger" loading={del.isPending} onClick={async () => { if (await confirm({ title: 'Delete this leave?', confirmLabel: 'Delete', danger: true })) del.mutate(); }}>Delete</Button>}
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={save.isPending} disabled={invalid} onClick={() => save.mutate()}>{leave ? 'Save' : 'Add leave'}</Button>
      </>}
    >
      <form className="grid grid-cols-2 gap-4" onSubmit={(e) => { e.preventDefault(); if (!invalid) save.mutate(); }}>
        <Field label="Person" required className="col-span-2">
          {(id) => (
            <Select id={id} value={form.person_id || ''} placeholder="Choose a person" disabled={lockPerson && !!personId && !leave}
              onChange={(v) => set('person_id', Number(v))}
              options={people.filter((p) => p.active || p.id === form.person_id).map((p) => ({ value: p.id, label: `${p.name} · ${p.employee_no}` }))} />
          )}
        </Field>
        <Field label="Type" required className="col-span-2">
          {(id) => <Select id={id} value={form.leave_type_id || ''} placeholder="Leave type" onChange={(v) => set('leave_type_id', Number(v))} options={leaveTypes.map((t) => ({ value: t.id, label: `${t.name}${t.paid ? '' : ' (unpaid)'}` }))} />}
        </Field>
        <Field label="From" required>
          {(id) => <DatePicker id={id} value={form.start_date} onChange={(v) => v && setForm((f) => ({ ...f, start_date: v, end_date: f.end_date < v ? v : f.end_date }))} />}
        </Field>
        <Field label="To" required error={form.end_date < form.start_date ? 'Must be on or after the start' : undefined}>
          {(id) => <DatePicker id={id} value={form.end_date} min={form.start_date} onChange={(v) => v && set('end_date', v)} />}
        </Field>
        <Field label="Duration" className="col-span-2" hint={single ? 'Half days are only possible for single-day leave.' : undefined}>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented size="sm" value={half} onChange={(v) => set('half_day', v)} items={[
              { value: 'none', label: single ? 'Full day' : 'Full days' },
              { value: 'first', label: 'Morning', disabled: !single },
              { value: 'second', label: 'Afternoon', disabled: !single },
            ]} />
            {estimate != null && <span className="text-sm text-muted">≈ <b className="text-text tabular-nums">{estimate}</b> working day{estimate === 1 ? '' : 's'} · {formatDate(form.start_date)}{single ? '' : ` – ${formatDate(form.end_date)}`}</span>}
          </div>
        </Field>
        <Field label="Note" className="col-span-2">
          {(id) => <Textarea id={id} rows={2} value={form.note ?? ''} onChange={(e) => set('note', e.target.value)} placeholder="Optional" />}
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { loansApi, type ID, type Loan, type LoanInput } from '@/api';
import { Button, DatePicker, Field, Input, Modal, Segmented, Select, Textarea, confirm, toast } from '@/components/ui';
import { addDaysISO, todayISO } from '@/lib/dates';
import { useLookups } from '@/lib/useSettings';

export function invalidateLoanRelated(qc: ReturnType<typeof useQueryClient>) {
  for (const k of [['loans'], ['people'], ['workload'], ['projects'], ['reports'], ['progress']]) qc.invalidateQueries({ queryKey: k });
}

type Dest = 'project' | 'external';

export function LoanModal({ open, onClose, personId, loan }: { open: boolean; onClose: () => void; personId?: ID; loan?: Loan | null }) {
  const qc = useQueryClient();
  const { people, projects } = useLookups();
  const [form, setForm] = useState<LoanInput>({ person_id: 0, start_date: todayISO(), end_date: addDaysISO(todayISO(), 13), allocation_pct: 50 });
  const [dest, setDest] = useState<Dest>('project');

  useEffect(() => {
    if (!open) return;
    if (loan) {
      setForm({ person_id: loan.person_id, start_date: loan.start_date, end_date: loan.end_date, allocation_pct: loan.allocation_pct, destination_project_id: loan.destination_project_id, destination_label: loan.destination_label, reason: loan.reason ?? '' });
      setDest(loan.destination_project_id ? 'project' : 'external');
    } else {
      setForm({ person_id: personId ?? 0, start_date: todayISO(), end_date: addDaysISO(todayISO(), 13), allocation_pct: 50, destination_project_id: null, destination_label: '', reason: '' });
      setDest('project');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, loan?.id]);

  const set = <K extends keyof LoanInput>(k: K, v: LoanInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const body = (): LoanInput => ({
    ...form,
    destination_project_id: dest === 'project' ? form.destination_project_id ?? null : null,
    destination_label: dest === 'external' ? (form.destination_label ?? '').trim() : null,
    reason: form.reason?.trim() ?? '',
  });
  const invalid = !form.person_id || form.end_date < form.start_date || form.allocation_pct < 1 || form.allocation_pct > 100
    || (dest === 'project' ? !form.destination_project_id : !(form.destination_label ?? '').trim());

  const save = useMutation({
    mutationFn: () => (loan ? loansApi.update(loan.id, body()) : loansApi.create(body())),
    onSuccess: () => { invalidateLoanRelated(qc); toast.success(loan ? 'Loan updated' : 'Loan recorded', { description: 'Capacity and schedules were recalculated.' }); onClose(); },
    onError: (e) => toast.fromError(e, 'Could not save loan'),
  });
  const del = useMutation({
    mutationFn: () => loansApi.remove(loan!.id),
    onSuccess: () => { invalidateLoanRelated(qc); toast.success('Loan deleted'); onClose(); },
    onError: (e) => toast.fromError(e),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={loan ? 'Edit loan' : 'Lend a person'}
      description="While lent, the person's capacity here drops by the allocation."
      footer={<>
        {loan && <Button variant="ghost" className="mr-auto text-danger" loading={del.isPending} onClick={async () => { if (await confirm({ title: 'Delete this loan?', confirmLabel: 'Delete', danger: true })) del.mutate(); }}>Delete</Button>}
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={save.isPending} disabled={invalid} onClick={() => save.mutate()}>{loan ? 'Save' : 'Record loan'}</Button>
      </>}
    >
      <form className="grid grid-cols-2 gap-4" onSubmit={(e) => { e.preventDefault(); if (!invalid) save.mutate(); }}>
        <Field label="Person" required className="col-span-2">
          {(id) => <Select id={id} value={form.person_id || ''} placeholder="Choose a person" disabled={!!personId && !loan} onChange={(v) => set('person_id', Number(v))}
            options={people.filter((p) => p.active || p.id === form.person_id).map((p) => ({ value: p.id, label: `${p.name} · ${p.employee_no}` }))} />}
        </Field>
        <Field label="Lent to" className="col-span-2">
          <div className="space-y-2">
            <Segmented size="sm" value={dest} onChange={setDest} items={[{ value: 'project', label: 'Internal project' }, { value: 'external', label: 'External / other' }]} />
            {dest === 'project'
              ? <Select aria-label="Destination project" value={form.destination_project_id ?? ''} placeholder="Choose a project" onChange={(v) => set('destination_project_id', v ? Number(v) : null)} options={projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))} />
              : <Input aria-label="Destination" value={form.destination_label ?? ''} onChange={(e) => set('destination_label', e.target.value)} placeholder="e.g. Client onsite, Support rota" />}
          </div>
        </Field>
        <Field label="From" required>
          {(id) => <DatePicker id={id} value={form.start_date} onChange={(v) => v && setForm((f) => ({ ...f, start_date: v, end_date: f.end_date < v ? v : f.end_date }))} />}
        </Field>
        <Field label="To" required>
          {(id) => <DatePicker id={id} value={form.end_date} min={form.start_date} onChange={(v) => v && set('end_date', v)} />}
        </Field>
        <Field label={`Allocation · ${form.allocation_pct}% of their day`} className="col-span-2">
          {(id) => (
            <div className="flex items-center gap-3">
              <input id={id} type="range" min={5} max={100} step={5} value={form.allocation_pct} onChange={(e) => set('allocation_pct', Number(e.target.value))} className="pf-range flex-1 accent-[rgb(var(--accent))]" />
              <Input aria-label="Allocation percent" type="number" min={1} max={100} className="w-20" value={form.allocation_pct} onChange={(e) => set('allocation_pct', Math.max(0, Math.min(100, Number(e.target.value))))} />
            </div>
          )}
        </Field>
        <Field label="Reason" className="col-span-2">
          {(id) => <Textarea id={id} rows={2} value={form.reason ?? ''} onChange={(e) => set('reason', e.target.value)} placeholder="Optional" />}
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

import { useEffect, useState } from 'react';
import type { CalendarGroup, PersonInput } from '@/api';
import { Button, Checkbox, ColorPicker, Field, Input, Modal } from '@/components/ui';

const EMPTY: PersonInput = { employee_no: '', name: '', email: '', role_title: '', color: '#60A5FA', daily_hours: 8, active: true, group_ids: [] };

export function PersonFormModal({ open, onClose, onSubmit, groups, initial, title = 'Add person', saving, suggestedNo }: {
  open: boolean;
  onClose: () => void;
  onSubmit: (body: PersonInput) => void;
  groups: CalendarGroup[];
  initial?: Partial<PersonInput>;
  title?: string;
  saving?: boolean;
  suggestedNo?: string;
}) {
  const [form, setForm] = useState<PersonInput>(EMPTY);
  useEffect(() => {
    if (open) setForm({ ...EMPTY, employee_no: suggestedNo ?? '', group_ids: groups[0] ? [groups[0].id] : [], ...initial });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = <K extends keyof PersonInput>(k: K, v: PersonInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const valid = form.name.trim() && form.employee_no.trim();
  const submit = () => valid && onSubmit({ ...form, name: form.name.trim(), employee_no: form.employee_no.trim(), email: form.email?.trim() || null });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description="People are linked by an internal id, so names and employee numbers can change any time."
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={saving} disabled={!valid} onClick={submit}>Save</Button>
      </>}
    >
      <form className="grid grid-cols-2 gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Full name" required className="col-span-2">
          {(id) => <Input id={id} data-autofocus value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Ana Morales" />}
        </Field>
        <Field label="Employee no." required>
          {(id) => <Input id={id} className="font-mono" value={form.employee_no} onChange={(e) => set('employee_no', e.target.value)} placeholder="E1009" />}
        </Field>
        <Field label="Role">
          {(id) => <Input id={id} value={form.role_title ?? ''} onChange={(e) => set('role_title', e.target.value)} placeholder="Engineer" />}
        </Field>
        <Field label="Email" className="col-span-2">
          {(id) => <Input id={id} type="email" value={form.email ?? ''} onChange={(e) => set('email', e.target.value)} placeholder="name@company.com" />}
        </Field>
        <Field label="Hours per day">
          {(id) => <Input id={id} type="number" min={1} max={24} step={0.5} value={form.daily_hours ?? 8} onChange={(e) => set('daily_hours', Number(e.target.value) || 8)} />}
        </Field>
        <Field label="Colour">
          <ColorPicker value={form.color} onChange={(c) => set('color', c)} />
        </Field>
        {groups.length > 0 && (
          <Field label="Calendar groups" hint="Holidays and weekly-off days come from these groups." className="col-span-2">
            <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
              {groups.map((g) => (
                <Checkbox
                  key={g.id}
                  label={<span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: g.color }} />{g.name}</span>}
                  checked={!!form.group_ids?.includes(g.id)}
                  onChange={(v) => set('group_ids', v ? [...(form.group_ids ?? []), g.id] : (form.group_ids ?? []).filter((x) => x !== g.id))}
                />
              ))}
            </div>
          </Field>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/** Next employee number following the highest numeric suffix, e.g. E1008 → E1009. */
export function nextEmployeeNo(existing: string[]): string {
  let best: { prefix: string; n: number; width: number } | null = null;
  for (const e of existing) {
    const m = /^(.*?)(\d+)$/.exec(e);
    if (!m) continue;
    const n = Number(m[2]);
    if (!best || n > best.n) best = { prefix: m[1], n, width: m[2].length };
  }
  return best ? `${best.prefix}${String(best.n + 1).padStart(best.width, '0')}` : 'E1001';
}

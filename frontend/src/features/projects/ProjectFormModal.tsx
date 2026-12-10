import { useEffect, useState } from 'react';
import type { Project, ProjectInput, ProjectStatus } from '@/api/types';
import { Button, ColorPicker, DatePicker, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { todayISO } from '@/lib/dates';
import { PROJECT_STATUS_LABEL } from '@/lib/format';
import { useSaveProject } from './hooks';

const STATUS_OPTIONS = (Object.keys(PROJECT_STATUS_LABEL) as ProjectStatus[]).map((s) => ({ value: s, label: PROJECT_STATUS_LABEL[s] }));

function codeFromName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase();
  return name.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase();
}

const empty = (): ProjectInput => ({ name: '', code: '', description: '', color: '#2DD4BF', start_date: todayISO(), target_end_date: null, status: 'planning' });

export function ProjectFormModal({ open, onClose, project, onSaved }: {
  open: boolean; onClose: () => void; project?: Project | null; onSaved?: (p: Project) => void;
}) {
  const [form, setForm] = useState<ProjectInput>(empty);
  const [codeTouched, setCodeTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const save = useSaveProject();

  useEffect(() => {
    if (!open) return;
    setSubmitted(false);
    setCodeTouched(!!project);
    setForm(project
      ? { name: project.name, code: project.code, description: project.description ?? '', color: project.color, start_date: project.start_date, target_end_date: project.target_end_date, status: project.status }
      : empty());
  }, [open, project]);

  const set = <K extends keyof ProjectInput>(k: K, v: ProjectInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const errors = {
    name: !form.name.trim() ? 'Name is required' : null,
    code: !form.code.trim() ? 'Code is required' : form.code.length > 8 ? 'Max 8 characters' : null,
    start: !form.start_date ? 'Start date is required' : null,
    end: form.target_end_date && form.target_end_date < form.start_date ? 'Target end is before the start' : null,
  };
  const valid = !Object.values(errors).some(Boolean);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    setSubmitted(true);
    if (!valid) return;
    save.mutate(
      { id: project?.id, body: { ...form, name: form.name.trim(), code: form.code.trim().toUpperCase(), description: form.description || null } },
      { onSuccess: (p) => { onSaved?.(p); onClose(); } },
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={project ? 'Edit project' : 'New project'}
      description={project ? undefined : 'Tasks are auto-scheduled from the start date around holidays, leave and capacity.'}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={save.isPending} onClick={() => submit()}>{project ? 'Save changes' : 'Create project'}</Button>
        </>
      }
    >
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-6">
        <Field label="Name" required error={submitted && errors.name} className="sm:col-span-4">
          {(id) => (
            <Input
              id={id}
              autoFocus
              value={form.name}
              invalid={submitted && !!errors.name}
              placeholder="e.g. Atlas Platform Relaunch"
              onChange={(e) => {
                const name = e.target.value;
                setForm((f) => ({ ...f, name, code: codeTouched ? f.code : codeFromName(name) }));
              }}
            />
          )}
        </Field>
        <Field label="Code" required error={submitted && errors.code} className="sm:col-span-2">
          {(id) => (
            <Input id={id} value={form.code} maxLength={8} className="font-mono uppercase" invalid={submitted && !!errors.code}
              onChange={(e) => { setCodeTouched(true); set('code', e.target.value.toUpperCase()); }} />
          )}
        </Field>
        <Field label="Description" className="sm:col-span-6">
          {(id) => <Textarea id={id} rows={2} value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} placeholder="What is this project about?" />}
        </Field>
        <Field label="Start date" required error={submitted && errors.start} className="sm:col-span-2">
          {(id) => <DatePicker id={id} value={form.start_date} onChange={(v) => set('start_date', v ?? '')} />}
        </Field>
        <Field label="Target end" error={errors.end} hint="Optional deadline" className="sm:col-span-2">
          {(id) => <DatePicker id={id} value={form.target_end_date} clearable min={form.start_date} onChange={(v) => set('target_end_date', v)} invalid={!!errors.end} />}
        </Field>
        <Field label="Status" className="sm:col-span-2">
          {(id) => <Select id={id} options={STATUS_OPTIONS} value={form.status} onChange={(v) => set('status', v as ProjectStatus)} />}
        </Field>
        <div className="sm:col-span-6">
          <ColorPicker value={form.color} onChange={(c) => set('color', c)} />
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

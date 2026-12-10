import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { leaveTypesApi, qk, type LeaveType, type LeaveTypeInput } from '@/api';
import { Badge, Button, Card, CardHeader, ColorPicker, DataTable, EmptyState, Field, IconButton, Input, Modal, Switch, confirm, toast, type Column } from '@/components/ui';
import { useIsAdmin } from '@/lib/auth';

const EMPTY: LeaveTypeInput = { name: '', color: '#2DD4BF', annual_quota_days: 20, paid: true };

export function LeaveTypesSection() {
  const isAdmin = useIsAdmin();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: qk.leaveTypes, queryFn: leaveTypesApi.list });
  const [editing, setEditing] = useState<{ id: number | null; form: LeaveTypeInput } | null>(null);
  const invalidate = () => { qc.invalidateQueries({ queryKey: qk.leaveTypes }); qc.invalidateQueries({ queryKey: ['leave'] }); };

  const save = useMutation({
    mutationFn: ({ id, form }: { id: number | null; form: LeaveTypeInput }) => (id ? leaveTypesApi.update(id, form) : leaveTypesApi.create(form)),
    onSuccess: (_r, v) => { invalidate(); setEditing(null); toast.success(v.id ? 'Leave type updated' : 'Leave type added'); },
    onError: (e) => toast.fromError(e),
  });
  const del = useMutation({
    mutationFn: (id: number) => leaveTypesApi.remove(id),
    onSuccess: () => { invalidate(); toast.success('Leave type deleted'); },
    onError: (e) => toast.fromError(e),
  });

  const columns: Column<LeaveType>[] = [
    { key: 'name', header: 'Type', sort: (r) => r.name, cell: (r) => <span className="flex items-center gap-2.5 font-medium"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color }} />{r.name}</span> },
    { key: 'quota', header: 'Annual quota', align: 'right', sort: (r) => r.annual_quota_days, cell: (r) => <span className="tabular-nums">{r.annual_quota_days} days</span> },
    { key: 'paid', header: 'Paid', cell: (r) => <Badge tone={r.paid ? 'success' : 'neutral'}>{r.paid ? 'Paid' : 'Unpaid'}</Badge> },
    ...(isAdmin
      ? [{
          key: 'actions', header: '', align: 'right' as const, width: 96, cell: (r: LeaveType) => (
            <div className="flex justify-end gap-1 opacity-60 transition-opacity group-hover:opacity-100">
              <IconButton label={`Edit ${r.name}`} size="sm" onClick={() => setEditing({ id: r.id, form: { name: r.name, color: r.color, annual_quota_days: r.annual_quota_days, paid: r.paid } })}><Pencil className="h-3.5 w-3.5" /></IconButton>
              <IconButton label={`Delete ${r.name}`} size="sm" variant="danger" onClick={async () => {
                if (await confirm({ title: `Delete “${r.name}”?`, description: 'Types already used by leave records cannot be deleted.', confirmLabel: 'Delete', danger: true })) del.mutate(r.id);
              }}><Trash2 className="h-3.5 w-3.5" /></IconButton>
            </div>
          ),
        }]
      : []),
  ];

  return (
    <Card padded={false}>
      <div className="p-5 pb-0">
        <CardHeader
          title="Leave types"
          subtitle="Default annual quota per person. Override per person per year in the Leave tracker."
          actions={isAdmin && <Button size="sm" variant="primary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing({ id: null, form: EMPTY })}>Add type</Button>}
        />
      </div>
      <DataTable
        className="rounded-none border-0 border-t shadow-none"
        rows={data}
        loading={isLoading}
        columns={columns}
        rowKey={(r) => r.id}
        empty={<EmptyState compact illustration="calendar" title="No leave types yet" description="Add Annual, Sick, Training… to start tracking leave." />}
      />
      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit leave type' : 'New leave type'}
        footer={<>
          <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
          <Button variant="primary" loading={save.isPending} disabled={!editing?.form.name.trim()} onClick={() => editing && save.mutate(editing)}>Save</Button>
        </>}
      >
        {editing && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (editing.form.name.trim()) save.mutate(editing); }}>
            <Field label="Name" required>
              {(id) => <Input id={id} data-autofocus value={editing.form.name} onChange={(e) => setEditing({ ...editing, form: { ...editing.form, name: e.target.value } })} placeholder="e.g. Annual leave" />}
            </Field>
            <Field label="Annual quota (days)">
              {(id) => <Input id={id} type="number" min={0} step={0.5} value={editing.form.annual_quota_days ?? 0} onChange={(e) => setEditing({ ...editing, form: { ...editing.form, annual_quota_days: Number(e.target.value) } })} />}
            </Field>
            <Field label="Colour">
              <ColorPicker value={editing.form.color} onChange={(c) => setEditing({ ...editing, form: { ...editing.form, color: c } })} />
            </Field>
            <Switch label="Paid leave" description="Unpaid leave still reduces capacity." checked={!!editing.form.paid} onChange={(v) => setEditing({ ...editing, form: { ...editing.form, paid: v } })} />
            <button type="submit" hidden />
          </form>
        )}
      </Modal>
    </Card>
  );
}

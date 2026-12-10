import { useMutation } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { groupsApi, type CalendarGroup, type Person } from '@/api';
import { Avatar, Button, Checkbox, Input, Modal, toast } from '@/components/ui';

export function MembersModal({ open, onClose, group, people, onSaved }: { open: boolean; onClose: () => void; group: CalendarGroup; people: Person[]; onSaved: () => void }) {
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [q, setQ] = useState('');
  useEffect(() => { if (open) { setSel(new Set(group.member_ids ?? [])); setQ(''); } }, [open, group.member_ids]);
  const list = useMemo(() => people.filter((p) => !q || `${p.name} ${p.employee_no}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)), [people, q]);
  const save = useMutation({
    mutationFn: () => groupsApi.setMembers(group.id, [...sel]),
    onSuccess: () => { toast.success('Members updated', { description: 'Schedules were recalculated.' }); onSaved(); onClose(); },
    onError: (e) => toast.fromError(e),
  });
  const toggle = (id: number, v: boolean) => setSel((s) => { const n = new Set(s); if (v) n.add(id); else n.delete(id); return n; });
  return (
    <Modal open={open} onClose={onClose} title={`Members of ${group.name}`} description="People can belong to several calendars; their days off are the union."
      footer={<><span className="mr-auto text-sm text-muted">{sel.size} selected</span><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>Save members</Button></>}>
      <Input leftIcon={<Search className="h-4 w-4" />} placeholder="Filter people" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter people" className="mb-3" />
      <div className="max-h-80 space-y-0.5 overflow-auto pr-1">
        {list.map((p) => (
          <div key={p.id} className="rounded-lg px-2 py-1.5 hover:bg-surface-2/60 [&>label]:flex [&>label]:w-full">
            <Checkbox checked={sel.has(p.id)} onChange={(v) => toggle(p.id, v)} label={
              <span className="flex flex-1 items-center gap-3">
                <Avatar name={p.name} color={p.color} initials={p.avatar_initials} size="sm" muted={!p.active} />
                <span className="flex-1 text-text">{p.name}</span>
                <span className="font-mono text-xs text-muted">{p.employee_no}</span>
              </span>
            } />
          </div>
        ))}
      </div>
    </Modal>
  );
}

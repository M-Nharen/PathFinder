import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Plus, Search, Trash2, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { mondayOf, addDaysISO, todayISO } from '@/lib/dates';
import { groupsApi, peopleApi, qk, workloadApi, type Person } from '@/api';
import { Avatar, Badge, Button, Card, DataTable, EmptyState, IconButton, Input, Segmented, Select, Tooltip, confirm, type Column } from '@/components/ui';
import { Page, PageHeader } from '@/components/PageHeader';
import { useCan } from '@/lib/permissions';
import { InlineText } from './shared/InlineText';
import { usePeopleMutations } from './shared/usePeopleMutations';
import { PersonFormModal, nextEmployeeNo } from './PersonFormModal';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

/** Per-person load ratio for the current week from /workload (handles both payload shapes). */
function useWeekLoad() {
  const from = mondayOf(todayISO());
  const to = addDaysISO(from, 6);
  const q = useQuery({ queryKey: qk.workload(from, to), queryFn: () => workloadApi.get(from, to), staleTime: 60_000 });
  return useMemo(() => {
    const m = new Map<number, { cap: number; load: number; over: number }>();
    const res: Loose = q.data;
    for (const p of res?.people ?? []) {
      const cells: Loose[] = Array.isArray(p.days) ? p.days : Object.values(p.days ?? {});
      let cap = 0, load = 0, over = 0;
      for (const c of cells) { cap += c.capacity; load += c.load; if (c.load > c.capacity + 0.01) over++; }
      m.set(p.person_id, { cap, load, over });
    }
    return m;
  }, [q.data]);
}

export function PeopleListPage() {
  const can = useCan();
  const admin = can('edit');
  const navigate = useNavigate();
  const people = useQuery({ queryKey: qk.people, queryFn: peopleApi.list });
  const groups = useQuery({ queryKey: qk.groups, queryFn: groupsApi.list });
  const load = useWeekLoad();
  const { update, create, remove } = usePeopleMutations();
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<string>('');
  const [status, setStatus] = useState<'active' | 'all' | 'inactive'>('active');
  const [adding, setAdding] = useState(false);

  const groupById = useMemo(() => new Map((groups.data ?? []).map((g) => [g.id, g])), [groups.data]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (people.data ?? []).filter((p) => {
      if (status === 'active' && !p.active) return false;
      if (status === 'inactive' && p.active) return false;
      if (group === 'none' && p.group_ids?.length) return false;
      if (group && group !== 'none' && !p.group_ids?.includes(Number(group))) return false;
      if (!needle) return true;
      return [p.name, p.employee_no, p.role_title ?? '', p.email ?? ''].some((s) => s.toLowerCase().includes(needle));
    });
  }, [people.data, q, group, status]);

  const columns: Column<Person>[] = [
    {
      key: 'name', header: 'Name', sort: (p) => p.name.toLowerCase(),
      cell: (p) => (
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={p.name} color={p.color} initials={p.avatar_initials} size="sm" muted={!p.active} />
          <div className="min-w-0">
            <div className="font-medium text-text">
              <InlineText label="name" value={p.name} editable={admin} onSave={(name) => update.mutateAsync({ id: p.id, body: { name } })} />
            </div>
            {p.role_title && <div className="truncate text-xs text-muted">{p.role_title}</div>}
          </div>
        </div>
      ),
    },
    {
      key: 'emp', header: 'Employee no.', sort: (p) => p.employee_no, width: 150,
      cell: (p) => <InlineText mono className="text-[0.8125rem] text-muted" label="employee number" value={p.employee_no} editable={admin} onSave={(employee_no) => update.mutateAsync({ id: p.id, body: { employee_no } })} />,
    },
    {
      key: 'groups', header: 'Groups',
      cell: (p) => (
        <div className="flex flex-wrap gap-1">
          {(p.group_ids ?? []).map((id) => groupById.get(id)).filter(Boolean).map((g) => <Badge key={g!.id} color={g!.color} dot>{g!.name}</Badge>)}
          {!p.group_ids?.length && <span className="text-xs text-muted">Default calendar</span>}
        </div>
      ),
    },
    {
      key: 'week', header: 'This week', sort: (p) => { const l = load.get(p.id); return l && l.cap ? l.load / l.cap : 0; }, width: 190,
      cell: (p) => {
        const l = load.get(p.id);
        if (!l) return <span className="text-xs text-muted">—</span>;
        const ratio = l.cap > 0 ? l.load / l.cap : l.load > 0 ? 2 : 0;
        const tone = l.over ? 'bg-danger' : ratio >= 0.95 ? 'bg-warning' : 'bg-accent';
        return (
          <Tooltip content={`${l.load.toFixed(1)} of ${l.cap.toFixed(1)} available days booked${l.over ? ` · overloaded on ${l.over} day(s)` : ''}`}>
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-2">
                <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
              </div>
              <span className="w-10 text-right text-xs tabular-nums text-muted">{Math.round(ratio * 100)}%</span>
              {l.over > 0 && <AlertTriangle className="h-3.5 w-3.5 text-danger" aria-label="Overloaded" />}
            </div>
          </Tooltip>
        );
      },
    },
    {
      key: 'status', header: 'Status', sort: (p) => (p.active ? 0 : 1), width: 110,
      cell: (p) => (admin
        ? <button type="button" onClick={(e) => { e.stopPropagation(); update.mutate({ id: p.id, body: { active: !p.active } }); }} className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60" title="Toggle active"><Badge tone={p.active ? 'success' : 'neutral'} dot>{p.active ? 'Active' : 'Inactive'}</Badge></button>
        : <Badge tone={p.active ? 'success' : 'neutral'} dot>{p.active ? 'Active' : 'Inactive'}</Badge>),
    },
    ...(admin ? [{
      key: 'actions', header: '', align: 'right' as const, width: 56,
      cell: (p: Person) => (
        <div className="opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <IconButton label={`Delete ${p.name}`} size="sm" variant="danger" onClick={async (e) => {
            e.stopPropagation();
            if (await confirm({ title: `Delete ${p.name}?`, description: 'Their tasks become unassigned (or inherit from a parent). Leave and loan records are removed. Consider marking them inactive instead.', confirmLabel: 'Delete', danger: true })) remove.mutate(p.id);
          }}><Trash2 className="h-3.5 w-3.5" /></IconButton>
        </div>
      ),
    }] : []),
  ];

  const total = people.data?.length ?? 0;
  const activeCount = people.data?.filter((p) => p.active).length ?? 0;
  const overloaded = [...load.values()].filter((l) => l.over > 0).length;

  return (
    <Page>
      <PageHeader
        title="People"
        description="Everyone on the team, their calendars and this week's load."
        actions={admin && <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>Add person</Button>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input className="w-72" leftIcon={<Search className="h-4 w-4" />} placeholder="Search name, employee no., role…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
        <Select
          className="w-48"
          aria-label="Filter by group"
          value={group}
          onChange={setGroup}
          placeholder="All groups"
          options={[...(groups.data ?? []).map((g) => ({ value: String(g.id), label: g.name })), { value: 'none', label: 'No group' }]}
        />
        <Segmented size="sm" value={status} onChange={setStatus} items={[{ value: 'active', label: 'Active', count: activeCount }, { value: 'inactive', label: 'Inactive', count: total - activeCount }, { value: 'all', label: 'All', count: total }]} />
        <div className="ml-auto flex items-center gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5" />{rows.length} shown</span>
          {overloaded > 0 && <Badge tone="danger" icon={<AlertTriangle className="h-3 w-3" />}>{overloaded} overloaded this week</Badge>}
        </div>
      </div>
      <Card padded={false} className="overflow-hidden">
        <DataTable
          className="rounded-none border-0 shadow-none"
          rows={people.isLoading ? undefined : rows}
          loading={people.isLoading}
          columns={columns}
          rowKey={(p) => p.id}
          onRowClick={(p) => navigate(`/people/${p.id}`)}
          initialSort={{ key: 'name', dir: 'asc' }}
          empty={
            <EmptyState
              illustration="people"
              title={total ? 'No one matches' : 'No people yet'}
              description={total ? 'Try another search or group filter.' : 'Add your team to assign tasks, track leave and see workload.'}
              action={!total && admin ? <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>Add person</Button> : undefined}
            />
          }
        />
      </Card>
      <PersonFormModal
        open={adding}
        onClose={() => setAdding(false)}
        groups={groups.data ?? []}
        saving={create.isPending}
        suggestedNo={nextEmployeeNo((people.data ?? []).map((p) => p.employee_no))}
        onSubmit={(body) => create.mutate(body, { onSuccess: (p) => { setAdding(false); navigate(`/people/${p.id}`); } })}
      />
    </Page>
  );
}

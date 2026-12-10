import { useQuery } from '@tanstack/react-query';
import { Handshake, Plus } from 'lucide-react';
import { useState } from 'react';
import { loansApi, qk, type ID, type Loan } from '@/api';
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, type Column } from '@/components/ui';
import { formatDate, todayISO } from '@/lib/dates';
import { useCan } from '@/lib/permissions';
import { useLookups } from '@/lib/useSettings';
import { LoanModal } from '@/features/loans/LoanModal';

export function loanDestination(l: Loan, projectName: (id: ID) => string | undefined) {
  return l.destination_project_id ? projectName(l.destination_project_id) ?? `Project #${l.destination_project_id}` : l.destination_label || 'External';
}

export function loanState(l: Loan, today = todayISO()): { label: string; tone: 'info' | 'success' | 'neutral' } {
  if (l.end_date < today) return { label: 'Ended', tone: 'neutral' };
  if (l.start_date > today) return { label: 'Upcoming', tone: 'info' };
  return { label: 'Active', tone: 'success' };
}

export function LoansTab({ personId }: { personId: ID }) {
  const can = useCan();
  const { projectById } = useLookups();
  const q = useQuery({ queryKey: qk.loans({ person_id: personId }), queryFn: () => loansApi.list({ person_id: personId }) });
  const [modal, setModal] = useState<{ loan: Loan | null } | null>(null);

  const columns: Column<Loan>[] = [
    { key: 'dest', header: 'Lent to', sort: (l) => loanDestination(l, (id) => projectById.get(id)?.name), cell: (l) => <span className="flex items-center gap-2 font-medium"><Handshake className="h-4 w-4 text-info" />{loanDestination(l, (id) => projectById.get(id)?.name)}</span> },
    { key: 'dates', header: 'Dates', sort: (l) => l.start_date, cell: (l) => <span className="tabular-nums">{formatDate(l.start_date)} – {formatDate(l.end_date)}</span> },
    { key: 'alloc', header: 'Allocation', align: 'right', sort: (l) => l.allocation_pct, cell: (l) => <span className="tabular-nums">{Math.round(l.allocation_pct)}%</span> },
    { key: 'state', header: 'Status', sort: (l) => loanState(l).label, cell: (l) => { const s = loanState(l); return <Badge tone={s.tone} dot>{s.label}</Badge>; } },
    { key: 'reason', header: 'Reason', cell: (l) => <span className="text-muted">{l.reason || '—'}</span> },
  ];

  return (
    <Card padded={false}>
      <div className="p-5 pb-3">
        <CardHeader title="Loans" subtitle="Time this person is lent to other projects or teams" actions={can('edit') && <Button size="sm" variant="primary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setModal({ loan: null })}>Lend</Button>} />
      </div>
      <DataTable
        className="rounded-none border-0 border-t shadow-none"
        rows={q.data}
        loading={q.isLoading}
        columns={columns}
        rowKey={(l) => l.id}
        initialSort={{ key: 'dates', dir: 'asc' }}
        onRowClick={can('edit') ? (l) => setModal({ loan: l }) : undefined}
        empty={<EmptyState compact illustration="people" title="No loans" description="This person hasn't been lent elsewhere." />}
      />
      <LoanModal open={!!modal} onClose={() => setModal(null)} personId={personId} loan={modal?.loan} />
    </Card>
  );
}

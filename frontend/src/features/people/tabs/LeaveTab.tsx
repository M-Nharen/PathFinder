import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { leaveApi, qk, type ID, type Leave } from '@/api';
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, ProgressRing, Segmented, Skeleton, type Column } from '@/components/ui';
import { formatDate } from '@/lib/dates';
import { useCan } from '@/lib/permissions';
import { useLookups } from '@/lib/useSettings';
import { LeaveModal } from '@/features/leave/LeaveModal';
import type { BalanceN } from '../shared/normalize';

const HALF = { none: '', first: 'Morning', second: 'Afternoon' } as const;

export function LeaveTab({ personId }: { personId: ID }) {
  const can = useCan();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const { leaveTypeById } = useLookups();
  const balances = useQuery({ queryKey: qk.leaveBalances(year), queryFn: () => leaveApi.balances(year) });
  const history = useQuery({ queryKey: qk.leave({ person_id: personId }), queryFn: () => leaveApi.list({ person_id: personId }) });
  const [modal, setModal] = useState<{ leave: Leave | null } | null>(null);

  const mine = useMemo(() => ((balances.data ?? []) as BalanceN[]).filter((b) => b.person_id === personId && (b.quota > 0 || b.used > 0)), [balances.data, personId]);
  const rows = useMemo(() => [...(history.data ?? [])].sort((a, b) => b.start_date.localeCompare(a.start_date)), [history.data]);

  const columns: Column<Leave>[] = [
    { key: 'dates', header: 'Dates', sort: (l) => l.start_date, cell: (l) => <span className="font-medium tabular-nums">{l.start_date === l.end_date ? formatDate(l.start_date) : `${formatDate(l.start_date)} – ${formatDate(l.end_date)}`}</span> },
    { key: 'type', header: 'Type', sort: (l) => leaveTypeById.get(l.leave_type_id)?.name ?? '', cell: (l) => { const t = leaveTypeById.get(l.leave_type_id); return <Badge color={t?.color} dot>{t?.name ?? 'Leave'}</Badge>; } },
    { key: 'days', header: 'Days', align: 'right', sort: (l) => l.days ?? 0, cell: (l) => <span className="tabular-nums">{l.days ?? '—'}{l.half_day !== 'none' && <span className="ml-1.5 text-xs text-muted">{HALF[l.half_day]}</span>}</span> },
    { key: 'note', header: 'Note', cell: (l) => <span className="text-muted">{l.note || '—'}</span> },
  ];

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Leave balance"
          subtitle="Used vs quota per leave type"
          actions={<Segmented size="sm" value={String(year)} onChange={(v) => setYear(Number(v))} items={[thisYear - 1, thisYear, thisYear + 1].map((y) => ({ value: String(y), label: String(y) }))} />}
        />
        {balances.isLoading ? <Skeleton className="h-28 w-full" /> : mine.length === 0 ? (
          <EmptyState compact illustration="calendar" title="No leave quotas" description="Set leave types and quotas in Settings or the Leave tracker." />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {mine.map((b) => {
              const t = leaveTypeById.get(b.leave_type_id);
              const pctLeft = b.quota > 0 ? Math.max(0, (b.remaining / b.quota) * 100) : 0;
              return (
                <div key={b.leave_type_id} className="flex flex-col items-center rounded-xl border border-border/60 bg-surface-2/30 p-4 text-center">
                  <ProgressRing value={Math.min(100, pctLeft)} size={84} stroke={8} color={b.remaining < 0 ? 'rgb(var(--danger))' : t?.color} label={<span className="text-base font-semibold tabular-nums">{+b.remaining.toFixed(1)}</span>} sublabel="left" />
                  <div className="mt-2 text-sm font-medium text-text">{b.leave_type_name ?? t?.name}</div>
                  <div className="text-xs tabular-nums text-muted">{+b.used.toFixed(1)} of {+b.quota.toFixed(1)} days used</div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <Card padded={false}>
        <div className="p-5 pb-3">
          <CardHeader title="Leave history" subtitle={`${rows.length} record${rows.length === 1 ? '' : 's'}`} actions={can('edit') && <Button size="sm" variant="primary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setModal({ leave: null })}>Add leave</Button>} />
        </div>
        <DataTable
          className="rounded-none border-0 border-t shadow-none"
          rows={rows}
          loading={history.isLoading}
          columns={columns}
          rowKey={(l) => l.id}
          onRowClick={can('edit') ? (l) => setModal({ leave: l }) : undefined}
          empty={<EmptyState compact illustration="calendar" title="No leave recorded" />}
        />
      </Card>
      <LeaveModal open={!!modal} onClose={() => setModal(null)} personId={personId} leave={modal?.leave} />
    </div>
  );
}

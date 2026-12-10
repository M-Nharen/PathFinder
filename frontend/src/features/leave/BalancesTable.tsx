import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { leaveApi, qk, type LeaveType, type Person } from '@/api';
import { Avatar, Button, Input, Popover, Tooltip, toast } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { BalanceN } from '@/features/people/shared/normalize';

/** People × leave types; each cell shows remaining/quota. Admins click to edit the quota. */
export function BalancesTable({ year, people, types, balances, admin }: { year: number; people: Person[]; types: LeaveType[]; balances: BalanceN[]; admin: boolean }) {
  const qc = useQueryClient();
  const map = new Map(balances.map((b) => [`${b.person_id}:${b.leave_type_id}`, b]));
  const [edit, setEdit] = useState<{ person: Person; type: LeaveType; value: string } | null>(null);
  const anchor = useRef<HTMLElement | null>(null);

  const save = useMutation({
    mutationFn: (v: { person_id: number; leave_type_id: number; quota_days: number }) => leaveApi.setQuota({ ...v, year }),
    onMutate: async (v) => {
      const key = qk.leaveBalances(year);
      const prev = qc.getQueryData<BalanceN[]>(key);
      if (prev) qc.setQueryData<BalanceN[]>(key, prev.map((b) => (b.person_id === v.person_id && b.leave_type_id === v.leave_type_id ? { ...b, quota: v.quota_days, remaining: v.quota_days - b.used } : b)));
      return { prev, key };
    },
    onError: (e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(ctx.key, ctx.prev); toast.fromError(e); },
    onSuccess: () => toast.success('Quota updated'),
    onSettled: () => { qc.invalidateQueries({ queryKey: ['leave'] }); qc.invalidateQueries({ queryKey: ['people'] }); },
  });

  const shown = types.filter((t) => t.annual_quota_days > 0 || balances.some((b) => b.leave_type_id === t.id && (b.used > 0 || b.quota > 0)));

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="text-left">
            <th className="border-b border-border/60 px-4 py-2.5 pf-label">Person</th>
            {shown.map((t) => (
              <th key={t.id} className="border-b border-border/60 px-3 py-2.5 pf-label">
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: t.color }} />{t.name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id} className="hover:bg-surface-2/40">
              <td className="border-b border-border/40 px-4 py-2">
                <Link to={`/people/${p.id}/leave`} className="flex items-center gap-2 font-medium text-text hover:text-accent">
                  <Avatar name={p.name} color={p.color} initials={p.avatar_initials} size="xs" />{p.name}
                </Link>
              </td>
              {shown.map((t) => {
                const b = map.get(`${p.id}:${t.id}`);
                const quota = b?.quota ?? t.annual_quota_days;
                const used = b?.used ?? 0;
                const remaining = b?.remaining ?? quota - used;
                const ratio = quota > 0 ? Math.min(1, used / quota) : used > 0 ? 1 : 0;
                const custom = quota !== t.annual_quota_days;
                const content = (
                  <div className="min-w-[8rem]">
                    <div className="flex items-baseline gap-1 tabular-nums">
                      <span className={cn('font-semibold', remaining < 0 ? 'text-danger' : 'text-text')}>{+remaining.toFixed(1)}</span>
                      <span className="text-xs text-muted">/ {+quota.toFixed(1)} left</span>
                      {custom && <Tooltip content={`Custom quota (default ${t.annual_quota_days})`}><span className="ml-1 h-1.5 w-1.5 rounded-full bg-accent" /></Tooltip>}
                    </div>
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full rounded-full" style={{ width: `${ratio * 100}%`, backgroundColor: remaining < 0 ? 'rgb(var(--danger))' : t.color }} />
                    </div>
                  </div>
                );
                return (
                  <td key={t.id} className="border-b border-border/40 px-3 py-2">
                    {admin ? (
                      <button type="button" className="-mx-1.5 block rounded-md px-1.5 py-1 text-left hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60" title="Edit quota"
                        onClick={(e) => { anchor.current = e.currentTarget; setEdit({ person: p, type: t, value: String(quota) }); }}>
                        {content}
                      </button>
                    ) : content}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <Popover open={!!edit} onOpenChange={(v) => !v && setEdit(null)} anchor={anchor as React.RefObject<HTMLElement>} className="w-64 p-3">
        {edit && (
          <form className="space-y-2.5" onSubmit={(e) => {
            e.preventDefault();
            const v = Number(edit.value);
            if (Number.isFinite(v) && v >= 0) save.mutate({ person_id: edit.person.id, leave_type_id: edit.type.id, quota_days: v });
            setEdit(null);
          }}>
            <div className="text-xs text-muted"><b className="text-text">{edit.person.name}</b> · {edit.type.name} · {year}</div>
            <Input autoFocus type="number" min={0} step={0.5} value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} aria-label="Quota days" rightSlot={<span className="text-xs text-muted">days</span>} />
            <div className="flex justify-between gap-2">
              <Button type="button" size="xs" variant="ghost" onClick={() => setEdit({ ...edit, value: String(edit.type.annual_quota_days) })}>Reset to {edit.type.annual_quota_days}</Button>
              <Button type="submit" size="sm" variant="primary">Save</Button>
            </div>
          </form>
        )}
      </Popover>
    </div>
  );
}

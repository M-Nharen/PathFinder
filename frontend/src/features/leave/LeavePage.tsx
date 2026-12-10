import { useQuery } from '@tanstack/react-query';
import { addMonths, format } from 'date-fns';
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { groupsApi, holidaysApi, leaveApi, leaveTypesApi, peopleApi, qk, type Leave } from '@/api';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, IconButton, Input, Segmented, Select, Skeleton, StatCard } from '@/components/ui';
import { Page, PageHeader } from '@/components/PageHeader';
import { formatRange, relativeDays, todayISO } from '@/lib/dates';
import { useCan } from '@/lib/permissions';
import type { BalanceN } from '@/features/people/shared/normalize';
import { LeaveModal } from './LeaveModal';
import { TeamLeaveCalendar } from './TeamLeaveCalendar';
import { BalancesTable } from './BalancesTable';

const pad = (n: number) => String(n).padStart(2, '0');

export function LeavePage() {
  const can = useCan();
  const admin = can('edit');
  const now = new Date();
  const [cursor, setCursor] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const from = `${year}-${pad(month + 1)}-01`;
  const to = `${year}-${pad(month + 1)}-${pad(new Date(year, month + 1, 0).getDate())}`;
  const [balYear, setBalYear] = useState(now.getFullYear());
  const [group, setGroup] = useState('');
  const [q, setQ] = useState('');
  const [modal, setModal] = useState<{ leave?: Leave | null; personId?: number; date?: string } | null>(null);

  const people = useQuery({ queryKey: qk.people, queryFn: peopleApi.list });
  const groups = useQuery({ queryKey: qk.groups, queryFn: groupsApi.list });
  const types = useQuery({ queryKey: qk.leaveTypes, queryFn: leaveTypesApi.list });
  const leaves = useQuery({ queryKey: qk.leave({ from, to }), queryFn: () => leaveApi.list({ from, to }), placeholderData: (p) => p });
  const holidays = useQuery({ queryKey: qk.holidays({ year }), queryFn: () => holidaysApi.list({ year }) });
  const balances = useQuery({ queryKey: qk.leaveBalances(balYear), queryFn: () => leaveApi.balances(balYear) });
  const today = todayISO();
  const upcomingQ = useQuery({ queryKey: qk.leave({ from: today, to: `${now.getFullYear() + 1}-12-31` }), queryFn: () => leaveApi.list({ from: today, to: `${now.getFullYear() + 1}-12-31` }) });

  const typeById = useMemo(() => new Map((types.data ?? []).map((t) => [t.id, t])), [types.data]);
  const personById = useMemo(() => new Map((people.data ?? []).map((p) => [p.id, p])), [people.data]);
  const shownPeople = useMemo(() => (people.data ?? [])
    .filter((p) => p.active)
    .filter((p) => !group || p.group_ids?.includes(Number(group)))
    .filter((p) => !q || `${p.name} ${p.employee_no}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name)), [people.data, group, q]);

  const monthLeaves = leaves.data ?? [];
  const monthDays = monthLeaves.reduce((s, l) => s + (l.days ?? 0), 0);
  const onToday = monthLeaves.filter((l) => l.start_date <= today && l.end_date >= today);
  const upcoming = useMemo(() => [...(upcomingQ.data ?? [])].filter((l) => l.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date)).slice(0, 8), [upcomingQ.data, today]);
  const lowBalance = ((balances.data ?? []) as BalanceN[]).filter((b) => b.quota > 0 && b.remaining / b.quota < 0.2).length;

  return (
    <Page>
      <PageHeader
        title="Leave"
        description="Team leave calendar, balances and quotas. Leave reduces capacity and reschedules affected tasks."
        actions={admin && <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setModal({})}>Add leave</Button>}
      />
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Out today" value={onToday.length} tone="warning" hint={onToday.length ? onToday.map((l) => personById.get(l.person_id)?.name.split(' ')[0]).join(', ') : 'Everyone is in'} />
        <StatCard label={`Leave days in ${format(cursor, 'MMMM')}`} value={+monthDays.toFixed(1)} tone="accent" hint={`${monthLeaves.length} record${monthLeaves.length === 1 ? '' : 's'}`} />
        <StatCard label="Upcoming" value={upcomingQ.data?.filter((l) => l.start_date > today).length ?? '—'} tone="info" hint="booked from tomorrow" />
        <StatCard label="Low balances" value={lowBalance} tone={lowBalance ? 'danger' : 'success'} hint={`< 20% of quota left in ${balYear}`} />
      </div>

      <Card padded={false} className="mb-5 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-5 py-3">
          <IconButton label="Previous month" variant="secondary" size="sm" onClick={() => setCursor(addMonths(cursor, -1))}><ChevronLeft className="h-4 w-4" /></IconButton>
          <div className="min-w-[9rem] text-center text-sm font-semibold text-text">{format(cursor, 'MMMM yyyy')}</div>
          <IconButton label="Next month" variant="secondary" size="sm" onClick={() => setCursor(addMonths(cursor, 1))}><ChevronRight className="h-4 w-4" /></IconButton>
          {(year !== now.getFullYear() || month !== now.getMonth()) && <Button size="sm" variant="ghost" onClick={() => setCursor(new Date(now.getFullYear(), now.getMonth(), 1))}>Today</Button>}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Input className="w-52" leftIcon={<Search className="h-4 w-4" />} placeholder="Filter people" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter people" />
            <Select className="w-44" aria-label="Group" value={group} onChange={setGroup} placeholder="All groups" options={(groups.data ?? []).map((g) => ({ value: String(g.id), label: g.name }))} />
          </div>
        </div>
        {people.isLoading || types.isLoading ? <div className="p-5"><Skeleton className="h-72 w-full" /></div> : shownPeople.length === 0 ? (
          <EmptyState illustration="people" title="No people to show" />
        ) : (
          <TeamLeaveCalendar
            year={year} month={month}
            people={shownPeople} groups={groups.data ?? []} holidays={holidays.data ?? []} leaves={monthLeaves} leaveTypes={typeById}
            onCell={admin ? (personId, date) => setModal({ personId, date }) : undefined}
            onLeave={admin ? (leave) => setModal({ leave }) : undefined}
          />
        )}
        <div className="flex flex-wrap items-center gap-4 border-t border-border/60 px-5 py-2.5 text-xs text-muted">
          {(types.data ?? []).map((t) => <span key={t.id} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm" style={{ backgroundColor: t.color }} />{t.name}</span>)}
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm" style={{ background: 'linear-gradient(90deg, rgb(var(--text-muted)) 50%, rgb(var(--text-muted) / .25) 50%)' }} />Half day</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-weekend" />Weekly off</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-holiday/40" />Holiday</span>
          {admin && <span className="ml-auto">Click an empty day to add leave, or a leave bar to edit it.</span>}
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[1fr_20rem]">
        <Card padded={false}>
          <div className="p-5 pb-3">
            <CardHeader
              title="Balances"
              subtitle={admin ? 'Remaining of quota per type. Click a cell to override a person’s quota for the year.' : 'Remaining of quota per type.'}
              actions={<Segmented size="sm" value={String(balYear)} onChange={(v) => setBalYear(Number(v))} items={[balYear - 1, now.getFullYear(), now.getFullYear() + 1].filter((v, i, a) => a.indexOf(v) === i).sort().map((y) => ({ value: String(y), label: String(y) }))} />}
            />
          </div>
          {balances.isLoading ? <div className="p-5"><Skeleton className="h-56 w-full" /></div> : (
            <BalancesTable year={balYear} people={shownPeople} types={types.data ?? []} balances={(balances.data ?? []) as BalanceN[]} admin={admin} />
          )}
        </Card>
        <Card padded={false} className="self-start">
          <div className="border-b border-border/60 px-4 py-3">
            <div className="text-sm font-semibold text-text">Upcoming leave</div>
            <div className="text-xs text-muted">Next {upcoming.length} bookings</div>
          </div>
          {upcoming.length === 0 ? <EmptyState compact illustration="calendar" title="Nothing booked" /> : (
            <ul className="divide-y divide-border/40">
              {upcoming.map((l) => {
                const p = personById.get(l.person_id);
                const t = typeById.get(l.leave_type_id);
                return (
                  <li key={l.id}>
                    <button type="button" disabled={!admin} onClick={() => setModal({ leave: l })} className="flex w-full items-center gap-3 px-4 py-2.5 text-left enabled:hover:bg-surface-2/50">
                      {p && <Avatar name={p.name} color={p.color} initials={p.avatar_initials} size="sm" />}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-text">{p?.name ?? 'Someone'}</div>
                        <div className="text-xs text-muted">{formatRange(l.start_date, l.end_date)}{l.half_day !== 'none' ? ` · ${l.half_day === 'first' ? 'AM' : 'PM'}` : ''}</div>
                      </div>
                      <div className="text-right">
                        <Badge color={t?.color} size="sm">{t?.name ?? 'Leave'}</Badge>
                        <div className="mt-0.5 text-[0.7rem] text-muted">{l.start_date <= today ? 'now' : relativeDays(l.start_date)}</div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
      <LeaveModal open={!!modal} onClose={() => setModal(null)} leave={modal?.leave ?? null} personId={modal?.personId} defaultDate={modal?.date} lockPerson={false} />
    </Page>
  );
}

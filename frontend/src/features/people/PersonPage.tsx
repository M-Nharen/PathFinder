import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarDays, CalendarRange, Flame, GanttChartSquare, Handshake, Mail, Pencil, Plane } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { groupsApi, peopleApi, qk } from '@/api';
import { Avatar, Badge, Button, Card, EmptyState, Skeleton, Tabs, type TabItem } from '@/components/ui';
import { Page } from '@/components/PageHeader';
import { ErrorState } from '@/components/ErrorState';
import { useCrumb } from '@/layout/useCrumb';
import { useCan } from '@/lib/permissions';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import type { BalanceN } from './shared/normalize';
import { InlineText } from './shared/InlineText';
import { usePeopleMutations } from './shared/usePeopleMutations';
import { PersonFormModal } from './PersonFormModal';
import { WeekTab } from './tabs/WeekTab';
import { TimelineTab } from './tabs/TimelineTab';
import { WorkloadTab } from './tabs/WorkloadTab';
import { LeaveTab } from './tabs/LeaveTab';
import { LoansTab } from './tabs/LoansTab';

type TabKey = 'week' | 'timeline' | 'workload' | 'leave' | 'loans';
const TABS: TabKey[] = ['week', 'timeline', 'workload', 'leave', 'loans'];

export function PersonPage() {
  const params = useParams();
  const id = Number(params.personId);
  const tab = (TABS.includes(params['*'] as TabKey) ? params['*'] : 'week') as TabKey;
  const navigate = useNavigate();
  const can = useCan();
  const admin = can('edit');
  const { update } = usePeopleMutations();
  const [editing, setEditing] = useState(false);

  const person = useQuery({ queryKey: qk.person(id), queryFn: () => peopleApi.get(id), enabled: Number.isFinite(id) });
  const summary = useQuery({ queryKey: qk.personSummary(id), queryFn: () => peopleApi.summary(id), enabled: Number.isFinite(id) });
  const groups = useQuery({ queryKey: qk.groups, queryFn: groupsApi.list });
  useCrumb(person.data?.name);
  useDocumentTitle(person.data?.name);

  if (person.isError) {
    return <Page><Card><ErrorState error={person.error} title="Couldn't load this person" /></Card></Page>;
  }
  const p = person.data;
  const s = summary.data;
  const myGroups = (groups.data ?? []).filter((g) => p?.group_ids?.includes(g.id));
  const annual = (s?.leave_balance as BalanceN[] | undefined)?.find((b) => b.quota > 0);

  const items: TabItem<TabKey>[] = [
    { value: 'week', label: 'Week', icon: <CalendarDays className="h-4 w-4" /> },
    { value: 'timeline', label: 'Timeline', icon: <GanttChartSquare className="h-4 w-4" />, count: s ? s.active_tasks.length + s.upcoming.length + s.overdue.length : undefined },
    { value: 'workload', label: 'Workload', icon: <Flame className="h-4 w-4" /> },
    { value: 'leave', label: 'Leave', icon: <Plane className="h-4 w-4" /> },
    { value: 'loans', label: 'Loans', icon: <Handshake className="h-4 w-4" />, count: s?.loans.length || undefined },
  ];

  return (
    <Page>
      <div className="mb-5 flex flex-wrap items-start gap-5">
        {p ? <Avatar name={p.name} color={p.color} initials={p.avatar_initials} size="xl" muted={!p.active} /> : <Skeleton className="h-14 w-14" rounded="full" />}
        <div className="min-w-0 flex-1">
          {p ? (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="text-[1.5rem] font-semibold leading-tight tracking-[-0.02em] text-text">
                  <InlineText label="name" value={p.name} editable={admin} onSave={(name) => update.mutateAsync({ id, body: { name } })} />
                </h1>
                {!p.active && <Badge>Inactive</Badge>}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted">
                <span className="inline-flex items-center gap-1">
                  <span className="pf-label">No.</span>
                  <InlineText mono label="employee number" value={p.employee_no} editable={admin} onSave={(employee_no) => update.mutateAsync({ id, body: { employee_no } })} />
                </span>
                {p.role_title && <span>{p.role_title}</span>}
                {p.email && <a className="inline-flex items-center gap-1 hover:text-text" href={`mailto:${p.email}`}><Mail className="h-3.5 w-3.5" />{p.email}</a>}
                <span className="inline-flex items-center gap-1.5">
                  <CalendarRange className="h-3.5 w-3.5" />
                  {myGroups.length ? myGroups.map((g) => (
                    <button key={g.id} type="button" onClick={() => navigate(`/calendars?group=${g.id}`)} className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
                      <Badge color={g.color} dot>{g.name}</Badge>
                    </button>
                  )) : <span>Default calendar (Sat/Sun off)</span>}
                </span>
              </div>
            </>
          ) : (
            <div className="space-y-2"><Skeleton className="h-7 w-56" /><Skeleton className="h-4 w-80" /></div>
          )}
        </div>
        <div className="flex items-center gap-2">
          {s && (
            <div className="hidden items-stretch gap-2 md:flex">
              <MiniStat label="Active" value={s.active_tasks.length} />
              <MiniStat label="Overdue" value={s.overdue.length} tone={s.overdue.length ? 'danger' : undefined} icon={s.overdue.length ? <AlertTriangle className="h-3 w-3" /> : undefined} />
              {annual && <MiniStat label={`${annual.leave_type_name ?? 'Leave'} left`} value={`${+annual.remaining.toFixed(1)}d`} />}
            </div>
          )}
          {admin && p && <Button variant="secondary" leftIcon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(true)}>Edit</Button>}
        </div>
      </div>

      <Tabs items={items} value={tab} onChange={(v) => navigate(v === 'week' ? `/people/${id}` : `/people/${id}/${v}`, { replace: true })} className="mb-5" />

      {!p ? <Card><Skeleton className="h-64 w-full" /></Card> : (
        <>
          {tab === 'week' && <WeekTab personId={id} />}
          {tab === 'timeline' && <TimelineTab personId={id} />}
          {tab === 'workload' && <WorkloadTab personId={id} />}
          {tab === 'leave' && <LeaveTab personId={id} />}
          {tab === 'loans' && <LoansTab personId={id} />}
        </>
      )}
      {p && (
        <PersonFormModal
          open={editing}
          title={`Edit ${p.name}`}
          onClose={() => setEditing(false)}
          groups={groups.data ?? []}
          saving={update.isPending}
          initial={{ name: p.name, employee_no: p.employee_no, email: p.email ?? '', role_title: p.role_title ?? '', color: p.color, daily_hours: p.daily_hours, active: p.active, group_ids: p.group_ids ?? [] }}
          onSubmit={(body) => update.mutate({ id, body }, { onSuccess: () => setEditing(false) })}
        />
      )}
      {!p && !person.isLoading && <EmptyState title="Person not found" />}
    </Page>
  );
}

function MiniStat({ label, value, tone, icon }: { label: string; value: React.ReactNode; tone?: 'danger'; icon?: React.ReactNode }) {
  return (
    <div className="pf-card min-w-[5.5rem] px-3 py-2">
      <div className="pf-label truncate">{label}</div>
      <div className={`mt-0.5 flex items-center gap-1 text-lg font-semibold tabular-nums ${tone === 'danger' ? 'text-danger' : 'text-text'}`}>{icon}{value}</div>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { addMonths, format, startOfMonth } from 'date-fns';
import { ChevronLeft, ChevronRight, Handshake, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { loansApi, peopleApi, projectsApi, qk, type Loan } from '@/api';
import { Avatar, Badge, Button, Card, CardHeader, DataTable, EmptyState, IconButton, Segmented, Skeleton, StatCard, Tooltip, type Column } from '@/components/ui';
import { Page, PageHeader } from '@/components/PageHeader';
import { EChart } from '@/components/EChart';
import { cn } from '@/lib/cn';
import { addDaysISO, diffDaysISO, formatDate, fromISO, toISO, todayISO } from '@/lib/dates';
import { useCan } from '@/lib/permissions';
import { normalizeLoanSummary } from '@/features/people/shared/normalize';
import { loanDestination, loanState } from '@/features/people/tabs/LoansTab';
import { LoanModal } from './LoanModal';

type Span = '3' | '6' | '12';

export function LoansPage() {
  const can = useCan();
  const admin = can('edit');
  const [span, setSpan] = useState<Span>('6');
  const [start, setStart] = useState(() => toISO(addMonths(startOfMonth(new Date()), -1)));
  const months = Number(span);
  const end = addDaysISO(toISO(addMonths(fromISO(start), months)), -1);
  const [modal, setModal] = useState<{ loan: Loan | null } | null>(null);

  const people = useQuery({ queryKey: qk.people, queryFn: peopleApi.list });
  const projects = useQuery({ queryKey: qk.projects, queryFn: projectsApi.list });
  const all = useQuery({ queryKey: qk.loans({}), queryFn: () => loansApi.list() });
  const summary = useQuery({ queryKey: qk.loanSummary(start, end), queryFn: () => loansApi.summary(start, end), placeholderData: (p) => p });
  const sum = useMemo(() => normalizeLoanSummary(summary.data), [summary.data]);

  const personById = useMemo(() => new Map((people.data ?? []).map((p) => [p.id, p])), [people.data]);
  const projectById = useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p])), [projects.data]);
  const dest = (l: Loan) => loanDestination(l, (id) => projectById.get(id)?.name);
  const today = todayISO();

  const inRange = useMemo(() => (all.data ?? []).filter((l) => l.end_date >= start && l.start_date <= end), [all.data, start, end]);
  const lanes = useMemo(() => {
    const m = new Map<number, Loan[]>();
    for (const l of inRange) m.set(l.person_id, [...(m.get(l.person_id) ?? []), l]);
    return [...m.entries()].sort((a, b) => (personById.get(a[0])?.name ?? '').localeCompare(personById.get(b[0])?.name ?? ''));
  }, [inRange, personById]);
  const activeNow = (all.data ?? []).filter((l) => l.start_date <= today && l.end_date >= today);

  const total = diffDaysISO(end, start) + 1;
  const pos = (d: string) => Math.max(0, Math.min(100, (diffDaysISO(d, start) / total) * 100));
  const monthTicks = Array.from({ length: months }, (_, i) => { const d = toISO(addMonths(fromISO(start), i)); return { d, left: pos(d) }; });

  const columns: Column<Loan>[] = [
    { key: 'person', header: 'Person', sort: (l) => personById.get(l.person_id)?.name ?? '', cell: (l) => { const p = personById.get(l.person_id); return p ? <Link onClick={(e) => e.stopPropagation()} to={`/people/${p.id}/loans`} className="flex items-center gap-2 font-medium hover:text-accent"><Avatar name={p.name} color={p.color} initials={p.avatar_initials} size="xs" />{p.name}</Link> : '—'; } },
    { key: 'dest', header: 'Lent to', sort: dest, cell: (l) => <span className="flex items-center gap-1.5">{l.destination_project_id && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: projectById.get(l.destination_project_id)?.color }} />}{dest(l)}</span> },
    { key: 'dates', header: 'Dates', sort: (l) => l.start_date, cell: (l) => <span className="tabular-nums">{formatDate(l.start_date)} – {formatDate(l.end_date)}</span> },
    { key: 'alloc', header: 'Allocation', align: 'right', sort: (l) => l.allocation_pct, cell: (l) => <span className="tabular-nums">{Math.round(l.allocation_pct)}%</span> },
    { key: 'state', header: 'Status', sort: (l) => loanState(l).label, cell: (l) => { const s = loanState(l); return <Badge tone={s.tone} dot>{s.label}</Badge>; } },
    { key: 'reason', header: 'Reason', cell: (l) => <span className="text-muted">{l.reason || '—'}</span> },
  ];

  const perProjectRows = sum.perProject.length ? sum.perProject : sum.perDestination;

  return (
    <Page>
      <PageHeader
        title="Loans"
        description="People lent to other projects or teams, and the capacity it costs your plans."
        actions={admin && <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setModal({ loan: null })}>Lend a person</Button>}
      />
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Active now" value={activeNow.length} tone="info" icon={<Handshake className="h-4 w-4" />} hint={activeNow.map((l) => personById.get(l.person_id)?.name.split(' ')[0]).filter(Boolean).join(', ') || 'No one is lent out'} />
        <StatCard label="Capacity lost" value={`${+sum.total.toFixed(1)}d`} tone="warning" hint={`${format(fromISO(start), 'MMM')} – ${format(fromISO(end), 'MMM yyyy')}`} />
        <StatCard label="People affected" value={sum.perPerson.filter((p) => p.days > 0).length} tone="accent" hint="in this window" />
        <StatCard label="Loans in window" value={inRange.length} tone="success" hint={`${(all.data ?? []).length} total`} />
      </div>

      <Card padded={false} className="mb-5 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-5 py-3">
          <IconButton label="Earlier" variant="secondary" size="sm" onClick={() => setStart(toISO(addMonths(fromISO(start), -1)))}><ChevronLeft className="h-4 w-4" /></IconButton>
          <IconButton label="Later" variant="secondary" size="sm" onClick={() => setStart(toISO(addMonths(fromISO(start), 1)))}><ChevronRight className="h-4 w-4" /></IconButton>
          <span className="ml-1 text-sm font-medium text-text">{format(fromISO(start), 'MMM yyyy')} – {format(fromISO(end), 'MMM yyyy')}</span>
          <Segmented className="ml-auto" size="sm" value={span} onChange={setSpan} items={[{ value: '3', label: '3 months' }, { value: '6', label: '6 months' }, { value: '12', label: '12 months' }]} />
        </div>
        {all.isLoading ? <div className="p-5"><Skeleton className="h-40 w-full" /></div> : lanes.length === 0 ? (
          <EmptyState illustration="people" title="No loans in this window" description="Lent people show up here as bars across time." action={admin && <Button size="sm" variant="primary" onClick={() => setModal({ loan: null })}>Lend a person</Button>} />
        ) : (
          <div className="relative">
            <div className="grid border-b border-border/60" style={{ gridTemplateColumns: '13rem 1fr' }}>
              <div className="px-4 py-2 pf-label">Person</div>
              <div className="relative h-8">
                {monthTicks.map((m) => <span key={m.d} className="absolute top-2 border-l border-border/70 pl-1.5 text-[0.7rem] font-semibold text-muted" style={{ left: `${m.left}%` }}>{format(fromISO(m.d), months > 6 ? 'MMM' : 'MMM yyyy')}</span>)}
              </div>
            </div>
            <div className="pointer-events-none absolute bottom-0 right-0 top-8" style={{ left: '13rem' }}>
              {monthTicks.map((m) => <div key={m.d} className="absolute inset-y-0 border-l border-border/30" style={{ left: `${m.left}%` }} />)}
              {today >= start && today <= end && <div className="absolute inset-y-0 w-px bg-accent" style={{ left: `${pos(today)}%` }} />}
            </div>
            {lanes.map(([pid, list]) => {
              const p = personById.get(pid);
              return (
                <div key={pid} className="grid border-b border-border/30 last:border-b-0" style={{ gridTemplateColumns: '13rem 1fr' }}>
                  <Link to={`/people/${pid}/loans`} className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-text hover:text-accent">
                    {p && <Avatar name={p.name} color={p.color} initials={p.avatar_initials} size="xs" />}<span className="truncate">{p?.name ?? `#${pid}`}</span>
                  </Link>
                  <div className="relative" style={{ height: `${Math.max(1, list.length) * 30 + 12}px` }}>
                    {list.map((l, i) => {
                      const left = pos(l.start_date);
                      const right = pos(addDaysISO(l.end_date, 1));
                      const color = l.destination_project_id ? projectById.get(l.destination_project_id)?.color ?? '#60A5FA' : '#60A5FA';
                      return (
                        <Tooltip key={l.id} content={<div><div className="font-medium">{dest(l)} · {Math.round(l.allocation_pct)}%</div><div>{formatDate(l.start_date)} – {formatDate(l.end_date)}</div>{l.reason && <div className="text-muted">{l.reason}</div>}</div>}>
                          <button
                            type="button"
                            disabled={!admin}
                            onClick={() => setModal({ loan: l })}
                            className={cn('absolute flex h-6 items-center overflow-hidden rounded-md border px-2 text-[0.7rem] font-medium text-text transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent', admin && 'hover:-translate-y-px')}
                            style={{ top: 6 + i * 30, left: `${left}%`, width: `max(${right - left}%, 8px)`, borderColor: `${color}99`, background: `linear-gradient(90deg, ${color}${Math.round(40 + l.allocation_pct * 1.2).toString(16).padStart(2, '0')}, ${color}22)` }}
                          >
                            <span className="truncate">{Math.round(l.allocation_pct)}% · {dest(l)}</span>
                          </button>
                        </Tooltip>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Capacity lost per project" subtitle={sum.perProject.length ? 'Working days the lent people were scheduled on these projects' : 'Working days lent, by destination'} />
          {summary.isLoading ? <Skeleton className="h-56 w-full" /> : perProjectRows.length === 0 ? <EmptyState compact illustration="chart" title="No capacity lost" /> : (
            <EChart
              height={Math.max(160, perProjectRows.length * 44 + 40)}
              ariaLabel="Capacity lost per project"
              option={(t) => ({
                grid: { left: 8, right: 40, top: 8, bottom: 8, containLabel: true },
                tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: number) => `${(+v).toFixed(1)} days` },
                xAxis: { type: 'value', name: 'days', splitLine: { lineStyle: { color: t.border, opacity: 0.5 } } },
                yAxis: { type: 'category', inverse: true, data: perProjectRows.map((r) => r.name) },
                series: [{
                  type: 'bar', barMaxWidth: 22, label: { show: true, position: 'right', color: t.text, textBorderWidth: 0, formatter: (p: { value: number }) => `${(+p.value).toFixed(1)}d` },
                  data: perProjectRows.map((r) => ({ value: +r.days.toFixed(2), itemStyle: { borderRadius: [0, 6, 6, 0], color: (r.project_id && projectById.get(r.project_id)?.color) || undefined } })),
                }],
              })}
            />
          )}
          {sum.perProject.length > 0 && sum.perDestination.length > 0 && (
            <div className="mt-4 border-t border-border/60 pt-3">
              <div className="pf-label mb-2">Lent to</div>
              <div className="flex flex-wrap gap-2">
                {sum.perDestination.map((d) => <Badge key={d.name} color={(d.project_id && projectById.get(d.project_id)?.color) || undefined} dot>{d.name} · {+d.days.toFixed(1)}d</Badge>)}
              </div>
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="Capacity lost per person" subtitle="Working days away in this window" />
          {summary.isLoading ? <Skeleton className="h-56 w-full" /> : sum.perPerson.length === 0 ? <EmptyState compact illustration="people" title="No one lent out" /> : (
            <ul className="space-y-3">
              {[...sum.perPerson].sort((a, b) => b.days - a.days).map((r) => {
                const p = personById.get(r.person_id);
                const max = Math.max(...sum.perPerson.map((x) => x.days), 1);
                return (
                  <li key={r.person_id} className="flex items-center gap-3">
                    {p && <Avatar name={p.name} color={p.color} initials={p.avatar_initials} size="sm" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between text-sm"><span className="truncate font-medium text-text">{p?.name ?? r.name ?? `#${r.person_id}`}</span><span className="tabular-nums text-muted">{+r.days.toFixed(1)} days</span></div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-info" style={{ width: `${(r.days / max) * 100}%`, backgroundColor: p?.color }} /></div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <Card padded={false}>
        <div className="p-5 pb-3"><CardHeader title="All loans" subtitle={`${(all.data ?? []).length} record${(all.data ?? []).length === 1 ? '' : 's'}`} /></div>
        <DataTable className="rounded-none border-0 border-t shadow-none" rows={all.data} loading={all.isLoading} columns={columns} rowKey={(l) => l.id} initialSort={{ key: 'dates', dir: 'desc' }}
          onRowClick={admin ? (l) => setModal({ loan: l }) : undefined}
          empty={<EmptyState compact illustration="people" title="No loans yet" />} />
      </Card>
      <LoanModal open={!!modal} onClose={() => setModal(null)} loan={modal?.loan} />
    </Page>
  );
}

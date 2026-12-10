import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Activity, AlertTriangle, ArrowRight, CalendarCheck2, FolderKanban, Gauge, Palmtree, Plus, Target } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { leaveApi, progressApi, qk, workloadApi } from '@/api';
import type { Leave, Person } from '@/api/types';
import { ErrorState } from '@/components/ErrorState';
import { Page, PageHeader } from '@/components/PageHeader';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, ProgressBar, Skeleton, SkeletonCard, StatCard, Tooltip } from '@/components/ui';
import { cn } from '@/lib/cn';
import { addDaysISO, formatShort, fromISO, mondayOf, relativeDays, todayISO } from '@/lib/dates';
import { STATUS_LABEL, STATUS_TONE, pct, plural, signedPts } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { useLookups, useSettings } from '@/lib/useSettings';
import type { TaskStatus } from '@/api/types';
import { useProjects } from '../projects/hooks';
import { ProjectCard } from '../projects/ProjectCard';
import { ProjectFormModal } from '../projects/ProjectFormModal';
import { normalizeWeek, normalizeWorkload } from './normalize';

/** Greeting for the user's local time: 5–12 morning, 12–17 afternoon, otherwise evening. */
function greeting(d: Date = new Date()) {
  const h = d.getHours();
  if (h >= 5 && h < 12) return 'Good morning';
  if (h >= 12 && h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Re-render periodically so a dashboard left open overnight doesn't keep a stale greeting. */
function useGreeting() {
  const [text, setText] = useState(() => greeting());
  useEffect(() => {
    const t = window.setInterval(() => setText(greeting()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return text;
}

export function DashboardPage() {
  const can = useCan();
  const navigate = useNavigate();
  const settings = useSettings();
  const { personById, leaveTypeById } = useLookups();
  const projectsQ = useProjects();
  const [creating, setCreating] = useState(false);
  const hello = useGreeting();

  const today = todayISO();
  const week = mondayOf(today);
  const weekEnd = addDaysISO(week, 6);
  const leaveTo = addDaysISO(today, 28);

  const workloadQ = useQuery({ queryKey: qk.workload(week, weekEnd), queryFn: () => workloadApi.get(week, weekEnd) });
  const weekQ = useQuery({ queryKey: qk.progressWeek(week), queryFn: () => progressApi.week(week) });
  const leaveQ = useQuery({ queryKey: qk.leave({ from: today, to: leaveTo }), queryFn: () => leaveApi.list({ from: today, to: leaveTo }) });

  const projects = projectsQ.data ?? [];
  const open = projects.filter((p) => p.status !== 'done' && p.status !== 'archived');

  const kpis = useMemo(() => {
    const active = open.length;
    const avg = (k: 'percent' | 'planned_percent') => (active ? open.reduce((s, p) => s + (p[k] ?? 0), 0) / active : 0);
    const counts = { on_track: 0, at_risk: 0, late: 0 };
    for (const p of open) if (p.health) counts[p.health]++;
    return { active, actual: avg('percent'), planned: avg('planned_percent'), ...counts };
  }, [open]);

  const overloaded = useMemo(() => {
    return normalizeWorkload(workloadQ.data)
      .map((p) => {
        const over = p.cells.filter((c) => c.load > c.capacity + 0.01 && c.capacity > 0);
        const peak = over.reduce((m, c) => Math.max(m, c.load / Math.max(c.capacity, 0.01)), 0);
        return { ...p, overDays: over.length, peak };
      })
      .filter((p) => p.overDays > 0)
      .sort((a, b) => b.overDays - a.overDays || b.peak - a.peak);
  }, [workloadQ.data]);

  const thisWeek = useMemo(
    () => normalizeWeek(weekQ.data)
      .filter((t) => t.status !== 'done')
      .sort((a, b) => (a.percent - a.planned) - (b.percent - b.planned)),
    [weekQ.data],
  );

  const upcomingLeave = useMemo(
    () => [...(leaveQ.data ?? [])].filter((l) => l.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date)),
    [leaveQ.data, today],
  );

  const company = settings.data?.company_name;

  return (
    <Page>
      <PageHeader
        eyebrow={fromISO(today).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
        title={`${hello}${company ? ` · ${company}` : ''}`}
        docTitle="Dashboard"
        description="Where every project stands, what's due this week and who needs a hand."
        actions={can('create') && <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>New project</Button>}
      />

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {projectsQ.isLoading ? (
          Array.from({ length: 4 }, (_, i) => <Card key={i}><Skeleton className="h-3 w-20" /><Skeleton className="mt-3 h-7 w-16" /><Skeleton className="mt-3 h-3 w-28" /></Card>)
        ) : (
          <>
            <StatCard label="Open projects" value={kpis.active} icon={<FolderKanban className="h-4 w-4" />} hint={`${plural(projects.length, 'project')} in total`} />
            <StatCard
              label="Avg. progress"
              value={pct(kpis.actual)}
              icon={<Activity className="h-4 w-4" />}
              tone={kpis.actual - kpis.planned < -5 ? 'warning' : 'success'}
              hint={<>Planned {pct(kpis.planned)} · <span className={cn(kpis.actual - kpis.planned < -5 && 'text-warning')}>{signedPts(kpis.actual - kpis.planned, 1)}</span></>}
            />
            <StatCard
              label="Schedule health"
              value={<span className="flex items-baseline gap-3"><span className="text-success">{kpis.on_track}</span><span className="text-warning">{kpis.at_risk}</span><span className="text-danger">{kpis.late}</span></span>}
              icon={<Target className="h-4 w-4" />}
              tone={kpis.late ? 'danger' : kpis.at_risk ? 'warning' : 'success'}
              hint="On track · at risk · late"
            />
            <StatCard
              label="Overloaded this week"
              value={workloadQ.isLoading ? '…' : overloaded.length}
              icon={<Gauge className="h-4 w-4" />}
              tone={overloaded.length ? 'danger' : 'success'}
              hint={overloaded.length ? 'People booked above capacity' : 'Everyone within capacity'}
            />
          </>
        )}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        {/* Projects */}
        <section aria-labelledby="dash-projects">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="dash-projects" className="text-sm font-semibold tracking-tight">Projects</h2>
            <Link to="/projects" className="flex items-center gap-1 text-xs text-muted hover:text-accent">All projects <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
          {projectsQ.error ? (
            <Card><ErrorState error={projectsQ.error} onRetry={() => projectsQ.refetch()} /></Card>
          ) : projectsQ.isLoading ? (
            <div className="grid gap-4 md:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <SkeletonCard key={i} />)}</div>
          ) : !open.length ? (
            <Card>
              <EmptyState
                title="No open projects"
                description="Start a project to see progress, health and milestones here."
                action={can('create') && <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>New project</Button>}
              />
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {open.map((p, i) => <ProjectCard key={p.id} project={p} personById={personById} index={i} />)}
            </div>
          )}

          {/* This week */}
          <Card className="mt-6" padded={false}>
            <div className="p-5 pb-3">
              <CardHeader
                className="mb-0"
                icon={<CalendarCheck2 className="h-4 w-4" />}
                title="This week"
                subtitle={`${formatShort(week)} – ${formatShort(weekEnd)} · tasks in flight, furthest behind first`}
                actions={<Button size="sm" variant="ghost" rightIcon={<ArrowRight className="h-3.5 w-3.5" />} onClick={() => navigate('/weekly')}>Weekly update</Button>}
              />
            </div>
            {weekQ.isLoading ? (
              <div className="space-y-2 px-5 pb-5">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
            ) : !thisWeek.length ? (
              <EmptyState compact illustration="inbox" title="Nothing scheduled this week" description="Active tasks for the current week will show up here." />
            ) : (
              <ul className="divide-y divide-border/50 border-t border-border/60">
                {thisWeek.slice(0, 8).map((t) => {
                  const person = t.assigneeId != null ? personById.get(t.assigneeId) : undefined;
                  const behind = t.percent - t.planned < -5;
                  return (
                    <li key={t.taskId}>
                      <Link to={`/projects/${t.projectId}?task=${t.taskId}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-surface-2/50 focus-visible:bg-surface-2/50 focus-visible:outline-none">
                        {person ? <Avatar name={person.name} color={person.color} initials={person.avatar_initials} size="sm" tooltip /> : <Avatar name="Unassigned" size="sm" muted />}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm text-text">{t.name}</div>
                          <div className="truncate text-[0.6875rem] text-muted">{[t.projectName, ...t.path].join(' › ')}</div>
                        </div>
                        <Badge tone={STATUS_TONE[t.status as TaskStatus] ?? 'neutral'} className="hidden sm:inline-flex">{STATUS_LABEL[t.status as TaskStatus] ?? t.status}</Badge>
                        <div className="w-32 shrink-0">
                          <ProgressBar value={t.percent} planned={t.planned} showLabel tone={behind ? 'warning' : 'auto'} />
                        </div>
                        <span className={cn('hidden w-16 shrink-0 text-right text-xs tabular-nums md:block', t.end && t.end < today ? 'text-danger' : 'text-muted')}>{formatShort(t.end)}</span>
                      </Link>
                    </li>
                  );
                })}
                {thisWeek.length > 8 && (
                  <li className="px-5 py-2.5 text-xs text-muted">+{thisWeek.length - 8} more in the <Link to="/weekly" className="text-accent hover:underline">weekly update</Link></li>
                )}
              </ul>
            )}
          </Card>
        </section>

        {/* Side column */}
        <aside className="space-y-6">
          <Card>
            <CardHeader icon={<AlertTriangle className="h-4 w-4" />} title="Overloaded people" subtitle="Booked above capacity this week" />
            {workloadQ.isLoading ? (
              <div className="space-y-2">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>
            ) : !overloaded.length ? (
              <p className="rounded-lg bg-success/10 px-3 py-2.5 text-sm text-success">No one is overloaded this week.</p>
            ) : (
              <ul className="space-y-1.5">
                {overloaded.slice(0, 6).map((o) => {
                  const person = personById.get(o.personId);
                  return (
                    <li key={o.personId}>
                      <Link to={`/people/${o.personId}`} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-2/60">
                        <Avatar name={o.name} color={person?.color} initials={person?.avatar_initials} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-sm">{o.name}</span>
                        <WeekDots cells={o.cells} />
                        <Badge tone="danger">{Math.round(o.peak * 100)}%</Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader icon={<Palmtree className="h-4 w-4" />} title="Upcoming leave" subtitle="Next 4 weeks" actions={<Link to="/leave" className="text-xs text-muted hover:text-accent">Leave tracker</Link>} />
            {leaveQ.isLoading ? (
              <div className="space-y-2">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>
            ) : !upcomingLeave.length ? (
              <p className="text-sm text-muted">No leave booked in the next four weeks.</p>
            ) : (
              <ul className="space-y-1">
                {upcomingLeave.slice(0, 8).map((l, i) => <LeaveRow key={l.id} leave={l} person={personById.get(l.person_id)} typeColor={leaveTypeById.get(l.leave_type_id)?.color} typeName={leaveTypeById.get(l.leave_type_id)?.name} index={i} today={today} />)}
              </ul>
            )}
          </Card>
        </aside>
      </div>

      <ProjectFormModal open={creating} onClose={() => setCreating(false)} onSaved={(p) => navigate(`/projects/${p.id}`)} />
    </Page>
  );
}

function WeekDots({ cells }: { cells: { date: string; capacity: number; load: number }[] }) {
  return (
    <span className="flex gap-0.5" aria-hidden>
      {cells.slice(0, 7).map((c) => (
        <Tooltip key={c.date} content={`${formatShort(c.date)} · load ${Math.round(c.load * 100)}% / capacity ${Math.round(c.capacity * 100)}%`}>
          <span className={cn('h-3 w-1.5 rounded-sm', c.capacity === 0 ? 'bg-surface-2' : c.load > c.capacity + 0.01 ? 'bg-danger' : c.load > 0 ? 'bg-success/70' : 'bg-border')} />
        </Tooltip>
      ))}
    </span>
  );
}

function LeaveRow({ leave: l, person, typeColor, typeName, index, today }: { leave: Leave; person?: Person; typeColor?: string; typeName?: string; index: number; today: string }) {
  const now = l.start_date <= today;
  return (
    <motion.li initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.03 }} className="flex items-center gap-3 rounded-lg px-2 py-1.5">
      <Avatar name={person?.name ?? 'Unknown'} color={person?.color} initials={person?.avatar_initials} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm">{person?.name ?? `Person #${l.person_id}`}</div>
        <div className="flex items-center gap-1.5 text-[0.6875rem] text-muted">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: typeColor ?? 'rgb(var(--info))' }} />
          {typeName ?? 'Leave'}
          {l.half_day !== 'none' && ' · half day'}
        </div>
      </div>
      <div className="text-right text-xs">
        <div className="tabular-nums">{l.start_date === l.end_date ? formatShort(l.start_date) : `${formatShort(l.start_date)} – ${formatShort(l.end_date)}`}</div>
        <div className={cn('text-[0.6875rem]', now ? 'text-accent' : 'text-muted')}>{now ? 'on leave now' : relativeDays(l.start_date)}</div>
      </div>
    </motion.li>
  );
}

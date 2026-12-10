import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, FileUp, Plus, Trash2, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { groupsApi, holidaysApi, peopleApi, qk, type CalendarGroup, type Holiday } from '@/api';
import { AvatarGroup, Badge, Button, Card, CardHeader, EmptyState, IconButton, Input, Popover, Segmented, Skeleton, confirm, toast } from '@/components/ui';
import { Page, PageHeader } from '@/components/PageHeader';
import { cn } from '@/lib/cn';
import { formatDate, fromISO } from '@/lib/dates';
import { WEEKDAYS_MON0 } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { format } from 'date-fns';
import { InlineText } from '@/features/people/shared/InlineText';
import { YearView } from './YearView';
import { GroupModal } from './GroupModal';
import { MembersModal } from './MembersModal';

/** Everything that depends on calendars: schedules move when holidays / weekly-off change. */
function invalidateCalendar(qc: ReturnType<typeof useQueryClient>) {
  for (const k of [['groups'], ['holidays'], ['people'], ['workload'], ['projects'], ['leave'], ['reports'], ['progress']]) qc.invalidateQueries({ queryKey: k });
}

export function CalendarsPage() {
  const can = useCan();
  const admin = can('edit');
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const groups = useQuery({ queryKey: qk.groups, queryFn: groupsApi.list });
  const people = useQuery({ queryKey: qk.people, queryFn: peopleApi.list });
  const [creating, setCreating] = useState(false);
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);

  const sorted = useMemo(() => [...(groups.data ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [groups.data]);
  const selectedId = Number(params.get('group')) || sorted[0]?.id;
  const group = sorted.find((g) => g.id === selectedId) ?? sorted[0];
  const select = (id: number) => setParams((p) => { p.set('group', String(id)); return p; }, { replace: true });

  const allHolidays = useQuery({ queryKey: qk.holidays({ year }), queryFn: () => holidaysApi.list({ year }) });
  const countByGroup = useMemo(() => {
    const m = new Map<number, number>();
    for (const h of allHolidays.data ?? []) m.set(h.group_id, (m.get(h.group_id) ?? 0) + 1);
    return m;
  }, [allHolidays.data]);

  const createGroup = useMutation({
    mutationFn: groupsApi.create,
    onSuccess: (g) => { invalidateCalendar(qc); setCreating(false); select(g.id); toast.success(`Calendar “${g.name}” created`); },
    onError: (e) => toast.fromError(e),
  });

  return (
    <Page>
      <PageHeader
        title="Calendars"
        description="Calendar groups define weekly-off days and public holidays. People follow every group they belong to."
        actions={admin && <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>New calendar</Button>}
      />
      <div className="grid gap-5 lg:grid-cols-[17rem_1fr]">
        <div className="space-y-2">
          {groups.isLoading && Array.from({ length: 2 }, (_, i) => <Skeleton key={i} className="h-20 w-full" />)}
          {sorted.map((g) => {
            const active = g.id === group?.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => select(g.id)}
                aria-current={active}
                className={cn('pf-card block w-full p-4 text-left transition-all hover:border-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60', active && 'border-accent/60 bg-accent/[0.06] shadow-glow')}
              >
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: g.color }} />
                  <span className="truncate font-semibold text-text">{g.name}</span>
                </div>
                {g.description && <div className="mt-1 line-clamp-2 text-xs text-muted">{g.description}</div>}
                <div className="mt-2.5 flex items-center gap-3 text-xs text-muted">
                  <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />{g.member_ids?.length ?? 0}</span>
                  <span className="inline-flex items-center gap-1"><CalendarPlus className="h-3.5 w-3.5" />{countByGroup.get(g.id) ?? 0} in {year}</span>
                  <span className="ml-auto flex gap-0.5">
                    {WEEKDAYS_MON0.map((w, i) => <span key={w} title={w} className={cn('h-1.5 w-2.5 rounded-sm', g.weekly_off.includes(i) ? 'bg-muted/30' : 'bg-accent/70')} />)}
                  </span>
                </div>
              </button>
            );
          })}
          {!groups.isLoading && !sorted.length && (
            <Card><EmptyState compact illustration="calendar" title="No calendars yet" description="Create a group like “Head Office” to manage holidays." action={admin && <Button size="sm" variant="primary" onClick={() => setCreating(true)}>New calendar</Button>} /></Card>
          )}
        </div>
        {group ? (
          <GroupDetail key={group.id} group={group} year={year} setYear={setYear} thisYear={thisYear} people={people.data ?? []} admin={admin} onDeleted={() => setParams({}, { replace: true })} />
        ) : !groups.isLoading && sorted.length > 0 ? null : groups.isLoading ? <Skeleton className="h-[32rem] w-full" /> : null}
      </div>
      <GroupModal open={creating} onClose={() => setCreating(false)} saving={createGroup.isPending} onSubmit={(b) => createGroup.mutate(b)} />
    </Page>
  );
}

function GroupDetail({ group, year, setYear, thisYear, people, admin, onDeleted }: {
  group: CalendarGroup; year: number; setYear: (y: number) => void; thisYear: number;
  people: import('@/api').Person[]; admin: boolean; onDeleted: () => void;
}) {
  const qc = useQueryClient();
  const holidays = useQuery({ queryKey: qk.holidays({ group_id: group.id, year }), queryFn: () => holidaysApi.list({ group_id: group.id, year }) });
  const byDate = useMemo(() => new Map((holidays.data ?? []).map((h) => [h.date, h])), [holidays.data]);
  const [pop, setPop] = useState<{ date: string } | null>(null);
  const [name, setName] = useState('');
  const anchor = useRef<HTMLElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [members, setMembers] = useState(false);

  useEffect(() => { setPop(null); }, [year]);

  const update = useMutation({
    mutationFn: (body: Partial<CalendarGroup>) => groupsApi.update(group.id, body),
    onMutate: async (body) => {
      const prev = qc.getQueryData<CalendarGroup[]>(qk.groups);
      if (prev) qc.setQueryData<CalendarGroup[]>(qk.groups, prev.map((g) => (g.id === group.id ? { ...g, ...body } : g)));
      return { prev };
    },
    onError: (e, _b, ctx) => { if (ctx?.prev) qc.setQueryData(qk.groups, ctx.prev); toast.fromError(e); },
    onSettled: () => invalidateCalendar(qc),
  });
  const remove = useMutation({
    mutationFn: () => groupsApi.remove(group.id),
    onSuccess: () => { invalidateCalendar(qc); toast.success('Calendar deleted'); onDeleted(); },
    onError: (e) => toast.fromError(e),
  });
  const addHoliday = useMutation({
    mutationFn: (h: { date: string; name: string }) => holidaysApi.create({ ...h, group_id: group.id }),
    onMutate: async (h) => {
      const key = qk.holidays({ group_id: group.id, year });
      const prev = qc.getQueryData<Holiday[]>(key);
      qc.setQueryData<Holiday[]>(key, [...(prev ?? []), { id: -Date.now(), created_at: '', updated_at: '', group_id: group.id, ...h }]);
      return { prev, key };
    },
    onError: (e, _h, ctx) => { if (ctx) qc.setQueryData(ctx.key, ctx.prev); toast.fromError(e); },
    onSuccess: (h) => toast.success(`${h.name} added`, { description: formatDate(h.date) }),
    onSettled: () => invalidateCalendar(qc),
  });
  const delHoliday = useMutation({
    mutationFn: (h: Holiday) => holidaysApi.remove(h.id),
    onMutate: async (h) => {
      const key = qk.holidays({ group_id: group.id, year });
      const prev = qc.getQueryData<Holiday[]>(key);
      qc.setQueryData<Holiday[]>(key, (prev ?? []).filter((x) => x.id !== h.id));
      return { prev, key };
    },
    onError: (e, _h, ctx) => { if (ctx) qc.setQueryData(ctx.key, ctx.prev); toast.fromError(e); },
    onSuccess: (_r, h) => toast.success(`${h.name} removed`),
    onSettled: () => invalidateCalendar(qc),
  });
  const importFile = useMutation({
    mutationFn: (f: File) => holidaysApi.import(f, group.id),
    onSuccess: (r) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const res = r as any;
      const created = res.created ?? res.imported ?? 0;
      toast.success(`Imported ${created} holiday${created === 1 ? '' : 's'}`, { description: res.skipped ? `${res.skipped} skipped (already present or invalid)` : undefined });
      invalidateCalendar(qc);
    },
    onError: (e) => toast.fromError(e, 'Import failed'),
  });

  const onDay = (date: string, el: HTMLElement) => {
    anchor.current = el;
    setName(byDate.get(date)?.name ?? '');
    setPop({ date });
  };
  const current = pop ? byDate.get(pop.date) : undefined;
  const list = [...(holidays.data ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const memberPeople = people.filter((p) => group.member_ids?.includes(p.id));
  const workDays = 7 - group.weekly_off.length;

  return (
    <div className="min-w-0 space-y-5">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: group.color }} />
              <h2 className="text-lg font-semibold text-text">
                <InlineText label="calendar name" value={group.name} editable={admin} onSave={(n) => update.mutateAsync({ name: n })} />
              </h2>
            </div>
            <div className="mt-1 text-sm text-muted">
              <InlineText label="description" value={group.description ?? ''} placeholder="Add a description" editable={admin} onSave={(d) => update.mutateAsync({ description: d })} />
            </div>
          </div>
          {admin && (
            <div className="flex items-center gap-2">
              <input ref={fileRef} type="file" accept=".csv,.ics,text/csv,text/calendar" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile.mutate(f); e.target.value = ''; }} />
              <Button size="sm" variant="secondary" leftIcon={<FileUp className="h-3.5 w-3.5" />} loading={importFile.isPending} onClick={() => fileRef.current?.click()} title="CSV with date,name columns or an .ics calendar">Import CSV / .ics</Button>
              <IconButton label="Delete calendar" variant="danger" size="sm" onClick={async () => {
                if (await confirm({ title: `Delete “${group.name}”?`, description: 'Its holidays are removed and members fall back to their other calendars (or Sat/Sun off).', confirmLabel: 'Delete', danger: true })) remove.mutate();
              }}><Trash2 className="h-4 w-4" /></IconButton>
            </div>
          )}
        </div>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <div>
            <div className="pf-label mb-2">Working week · {workDays} day{workDays === 1 ? '' : 's'}</div>
            <div className="flex gap-1.5" role="group" aria-label="Weekly off days">
              {WEEKDAYS_MON0.map((w, i) => {
                const off = group.weekly_off.includes(i);
                return (
                  <button
                    key={w}
                    type="button"
                    disabled={!admin}
                    aria-pressed={!off}
                    title={off ? `${w}: off — click to make a working day` : `${w}: working — click to make it a weekly off`}
                    onClick={() => update.mutate({ weekly_off: off ? group.weekly_off.filter((x) => x !== i) : [...group.weekly_off, i].sort() })}
                    className={cn('h-10 w-12 rounded-lg border text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-default',
                      off ? 'border-border bg-weekend/60 text-muted line-through decoration-muted/50' : 'border-accent/40 bg-accent/15 text-accent', admin && 'hover:-translate-y-px')}
                  >
                    {w}
                  </button>
                );
              })}
            </div>
            {admin && <div className="mt-1.5 text-xs text-muted">Click a day to toggle it between working and weekly off.</div>}
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="pf-label">Members · {memberPeople.length}</span>
              {admin && <Button size="xs" variant="ghost" leftIcon={<Users className="h-3.5 w-3.5" />} onClick={() => setMembers(true)}>Manage</Button>}
            </div>
            {memberPeople.length ? (
              <div className="flex flex-wrap items-center gap-2">
                <AvatarGroup people={memberPeople} max={8} />
                <span className="text-xs text-muted">{memberPeople.slice(0, 3).map((p) => p.name.split(' ')[0]).join(', ')}{memberPeople.length > 3 ? ` +${memberPeople.length - 3}` : ''}</span>
              </div>
            ) : <div className="text-sm text-muted">No members yet.</div>}
          </div>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[1fr_17rem]">
        <Card>
          <CardHeader
            title={`${year} holidays`}
            subtitle={admin ? 'Click any day to add or remove a holiday.' : 'Holidays and weekly-off days for this calendar.'}
            actions={<Segmented size="sm" value={String(year)} onChange={(v) => setYear(Number(v))} items={[thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => ({ value: String(y), label: String(y) }))} />}
          />
          {holidays.isLoading ? <Skeleton className="h-96 w-full" /> : (
            <YearView year={year} weeklyOff={group.weekly_off} holidays={byDate} color={group.color} onDay={admin ? onDay : undefined} selected={pop?.date} />
          )}
        </Card>
        <Card padded={false} className="self-start">
          <div className="border-b border-border/60 px-4 py-3">
            <div className="text-sm font-semibold text-text">Holiday list</div>
            <div className="text-xs text-muted">{list.length} in {year}</div>
          </div>
          {list.length === 0 ? <EmptyState compact illustration="calendar" title="No holidays" description={admin ? 'Click a date or import a file.' : undefined} /> : (
            <ul className="max-h-[34rem] divide-y divide-border/40 overflow-auto">
              {list.map((h) => (
                <li key={h.id} className="group flex items-center gap-3 px-4 py-2.5">
                  <div className="w-10 shrink-0 rounded-md border border-border/60 text-center">
                    <div className="text-[0.6rem] font-semibold uppercase text-muted">{format(fromISO(h.date), 'MMM')}</div>
                    <div className="text-sm font-semibold tabular-nums text-text">{format(fromISO(h.date), 'd')}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-text">{h.name}</div>
                    <div className="text-xs text-muted">{format(fromISO(h.date), 'EEEE')}{group.weekly_off.includes((fromISO(h.date).getDay() + 6) % 7) && <Badge className="ml-1.5" size="sm">on weekly off</Badge>}</div>
                  </div>
                  {admin && h.id > 0 && <IconButton label={`Remove ${h.name}`} size="xs" variant="danger" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => delHoliday.mutate(h)}><Trash2 className="h-3.5 w-3.5" /></IconButton>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Popover open={!!pop} onOpenChange={(v) => !v && setPop(null)} anchor={anchor as React.RefObject<HTMLElement>} className="w-72 p-3">
        {pop && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (current) { if (name.trim() && name.trim() !== current.name) { /* rename = delete + add */ delHoliday.mutate(current); addHoliday.mutate({ date: pop.date, name: name.trim() }); } }
              else if (name.trim()) addHoliday.mutate({ date: pop.date, name: name.trim() });
              setPop(null);
            }}
            className="space-y-2.5"
          >
            <div className="text-xs font-semibold text-muted">{format(fromISO(pop.date), 'EEEE d MMMM yyyy')}</div>
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Holiday name, e.g. Spring Festival" aria-label="Holiday name" />
            <div className="flex justify-between gap-2">
              {current ? (
                <Button type="button" size="sm" variant="ghost" className="text-danger" leftIcon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => { delHoliday.mutate(current); setPop(null); }}>Remove</Button>
              ) : <span />}
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setPop(null)}>Cancel</Button>
                <Button type="submit" size="sm" variant="primary" disabled={!name.trim()}>{current ? 'Rename' : 'Add holiday'}</Button>
              </div>
            </div>
          </form>
        )}
      </Popover>
      <MembersModal open={members} onClose={() => setMembers(false)} group={group} people={people} onSaved={() => invalidateCalendar(qc)} />
    </div>
  );
}


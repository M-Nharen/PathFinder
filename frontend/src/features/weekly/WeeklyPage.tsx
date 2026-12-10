import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ClipboardCheck, Save, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { progressApi, qk, type ProgressEntry, type WeekProgressResponse } from '@/api';
import { Button, Card, DatePicker, EmptyState, Input, Kbd, Segmented, Select, Skeleton, Tooltip, toast } from '@/components/ui';
import { Page, PageHeader } from '@/components/PageHeader';
import { ErrorState } from '@/components/ErrorState';
import { cn } from '@/lib/cn';
import { mondayOf, todayISO } from '@/lib/dates';
import { useCan } from '@/lib/permissions';
import { modKeyLabel, useHotkey } from '@/lib/useHotkey';
import { useLookups } from '@/lib/useSettings';
import { normalizeWeek, type WeekRow } from '@/features/people/shared/normalize';
import { WeekNav } from '@/features/people/shared/WeekNav';
import { ProgressRow, initialDraft, resultOf, type Draft, type Mode } from './ProgressRow';

const RANGE_CSS = `
.pf-progress-range { height: 1.25rem; }
.pf-progress-range::-webkit-slider-runnable-track { background: transparent; height: 1.25rem; }
.pf-progress-range::-moz-range-track { background: transparent; }
.pf-progress-range::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 16px; height: 16px; margin-top: 2px; border-radius: 9999px; background: rgb(var(--surface)); border: 2px solid rgb(var(--accent)); box-shadow: 0 1px 4px rgb(0 0 0 / .35); transition: transform .12s; }
.pf-progress-range::-moz-range-thumb { width: 14px; height: 14px; border-radius: 9999px; background: rgb(var(--surface)); border: 2px solid rgb(var(--accent)); }
.pf-progress-range:hover::-webkit-slider-thumb { transform: scale(1.15); }
.pf-progress-range:focus-visible { outline: none; }
.pf-progress-range:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 4px rgb(var(--accent) / .35); }
.pf-progress-range:disabled::-webkit-slider-thumb { display: none; }
.pf-progress-range:disabled::-moz-range-thumb { display: none; }
.pf-num::-webkit-inner-spin-button, .pf-num::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
.pf-num { -moz-appearance: textfield; }
`;

type Filter = 'all' | 'behind' | 'changed' | 'untouched';

export function WeeklyPage() {
  const can = useCan();
  const editable = can('edit');
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const week = mondayOf(params.get('week') || todayISO());
  const setWeek = (w: string) => setParams((p) => { p.set('week', mondayOf(w)); return p; }, { replace: true });
  const { personById } = useLookups();

  const q = useQuery({ queryKey: qk.progressWeek(week), queryFn: () => progressApi.week(week) });
  const rows = useMemo(() => normalizeWeek(q.data), [q.data]);
  const rowById = useMemo(() => new Map(rows.map((r) => [r.task_id, r])), [rows]);

  const [defaultMode, setDefaultMode] = useState<Mode>(() => (localStorage.getItem('pf-weekly-mode') as Mode) || 'abs');
  const [drafts, setDrafts] = useState<Map<number, Draft>>(new Map());
  const [search, setSearch] = useState('');
  const [person, setPerson] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());

  useEffect(() => { localStorage.setItem('pf-weekly-mode', defaultMode); }, [defaultMode]);
  // drafts belong to a week
  useEffect(() => { setDrafts(new Map()); }, [week]);

  const draftOf = useCallback((r: WeekRow) => drafts.get(r.task_id) ?? initialDraft(r, defaultMode), [drafts, defaultMode]);
  const isDirty = useCallback((r: WeekRow, d: Draft | undefined) => !!d && (Math.abs(resultOf(r, d) - r.current) > 0.001 || d.note !== (r.week_log?.note ?? '')), []);

  const onChange = useCallback((taskId: number, d: Draft) => setDrafts((m) => new Map(m).set(taskId, d)), []);
  const onReset = useCallback((taskId: number) => setDrafts((m) => { const n = new Map(m); n.delete(taskId); return n; }), []);

  const dirtyIds = useMemo(() => [...drafts.entries()].filter(([id, d]) => { const r = rowById.get(id); return r && isDirty(r, d); }).map(([id]) => id), [drafts, rowById, isDirty]);

  const visible = useMemo(() => rows.filter((r) => {
    if (person && String(r.assignee_id ?? 'none') !== person) return false;
    if (search && !`${r.name} ${r.path.join(' ')} ${r.project_name}`.toLowerCase().includes(search.toLowerCase())) return false;
    const d = drafts.get(r.task_id);
    if (filter === 'behind' && (d ? resultOf(r, d) : r.current) - r.planned >= -5) return false;
    if (filter === 'changed' && !(isDirty(r, d) || r.week_log)) return false;
    if (filter === 'untouched' && (r.week_log || isDirty(r, d))) return false;
    return true;
  }), [rows, person, search, filter, drafts, isDirty]);

  const grouped = useMemo(() => {
    const g = new Map<number, { name: string; code: string | null; color: string | null; rows: WeekRow[] }>();
    for (const r of visible) {
      if (!g.has(r.project_id)) g.set(r.project_id, { name: r.project_name, code: r.project_code, color: r.project_color, rows: [] });
      g.get(r.project_id)!.rows.push(r);
    }
    return [...g.entries()];
  }, [visible]);

  const save = useMutation({
    mutationFn: (entries: ProgressEntry[]) => progressApi.save(entries),
    onMutate: async (entries) => {
      await qc.cancelQueries({ queryKey: qk.progressWeek(week) });
      const prev = qc.getQueryData<WeekProgressResponse>(qk.progressWeek(week));
      // optimistic: bump each row's current % in the cached payload (handles both shapes)
      if (prev) {
        const results = new Map(entries.map((e) => {
          const r = rowById.get(e.task_id)!;
          return [e.task_id, e.percent_complete ?? Math.min(100, Math.max(0, r.previous + (e.delta ?? 0)))];
        }));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const patch = (x: any) => (results.has(x.task_id) ? { ...x, percent: results.get(x.task_id), current_percent: results.get(x.task_id) } : x);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const p = prev as any;
        qc.setQueryData(qk.progressWeek(week), { ...p, ...(p.tasks ? { tasks: p.tasks.map(patch) } : {}), ...(p.rows ? { rows: p.rows.map(patch) } : {}) });
      }
      const saved = new Map(drafts);
      setDrafts(new Map());
      return { prev, saved };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.progressWeek(week), ctx.prev);
      if (ctx?.saved) setDrafts(ctx.saved);
      toast.fromError(e, 'Could not save progress');
    },
    onSuccess: (_r, entries) => toast.success(`Saved ${entries.length} update${entries.length === 1 ? '' : 's'}`, { description: 'Project progress and reports were refreshed.' }),
    onSettled: () => {
      for (const k of [['progress'], ['projects'], ['reports'], ['tasks'], ['people']]) qc.invalidateQueries({ queryKey: k });
    },
  });

  const saveAll = () => {
    if (!dirtyIds.length || save.isPending) return;
    const entries: ProgressEntry[] = dirtyIds.map((id) => {
      const r = rowById.get(id)!;
      const d = drafts.get(id)!;
      const note = d.note.trim() || null;
      return d.mode === 'delta' && Math.abs(resultOf(r, d) - r.current) > 0.001
        ? { task_id: id, week_start: week, delta: d.value, note }
        : { task_id: id, week_start: week, percent_complete: resultOf(r, d), note };
    });
    save.mutate(entries);
  };
  useHotkey('mod+s', (e) => { e.preventDefault(); saveAll(); });

  // warn on navigation away with unsaved changes
  useEffect(() => {
    if (!dirtyIds.length) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirtyIds.length]);

  const stats = useMemo(() => {
    const n = rows.length;
    const updated = rows.filter((r) => r.week_log).length;
    const behind = rows.filter((r) => r.current - r.planned < -5).length;
    return { n, updated, behind };
  }, [rows]);

  const assigneeOptions = useMemo(() => {
    const ids = [...new Set(rows.map((r) => r.assignee_id))];
    return ids.map((id) => ({ value: String(id ?? 'none'), label: id ? personById.get(id)?.name ?? `#${id}` : 'Unassigned' })).sort((a, b) => a.label.localeCompare(b.label));
  }, [rows, personById]);

  return (
    <Page className="pb-28">
      <style>{RANGE_CSS}</style>
      <PageHeader
        title="Weekly Update"
        description="Log this week’s progress on every active task. Use = for the total % complete or + to add to last week."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <WeekNav week={week} onChange={setWeek} />
            <DatePicker value={week} onChange={(v) => v && setWeek(v)} className="w-40" />
          </div>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-3 sm:max-w-xl">
        <MiniStat label="Active tasks" value={stats.n} />
        <MiniStat label="Updated this week" value={`${stats.updated}/${stats.n}`} tone={stats.n && stats.updated === stats.n ? 'success' : undefined} />
        <MiniStat label="Behind plan" value={stats.behind} tone={stats.behind ? 'warning' : 'success'} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input className="w-64" leftIcon={<Search className="h-4 w-4" />} placeholder="Filter tasks" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Filter tasks" />
        <Select className="w-48" aria-label="Assignee" value={person} onChange={setPerson} placeholder="Everyone" options={assigneeOptions} />
        <Segmented size="sm" value={filter} onChange={setFilter} items={[
          { value: 'all', label: 'All' }, { value: 'behind', label: 'Behind plan' }, { value: 'untouched', label: 'Not updated' }, { value: 'changed', label: 'Updated' },
        ]} />
        {editable && (
          <div className="ml-auto flex items-center gap-2 text-xs text-muted">
            <span>New entries default to</span>
            <Segmented size="sm" value={defaultMode} onChange={(m) => { setDefaultMode(m); setDrafts((d) => new Map([...d].map(([id, x]) => { const r = rowById.get(id); return [id, r ? { mode: m, value: m === 'abs' ? resultOf(r, x) : resultOf(r, x) - r.previous, note: x.note } : x]; }))); }}
              items={[{ value: 'abs', label: '= absolute' }, { value: 'delta', label: '+ delta' }]} />
          </div>
        )}
      </div>

      {q.isError ? <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card> : q.isLoading ? (
        <Card padded={false}>{Array.from({ length: 6 }, (_, i) => <div key={i} className="border-b border-border/40 px-5 py-4"><Skeleton className="h-6 w-full" /></div>)}</Card>
      ) : rows.length === 0 ? (
        <Card><EmptyState illustration="inbox" title="No active tasks this week" description="Leaf tasks scheduled in this week (or overdue and unfinished) show up here." /></Card>
      ) : grouped.length === 0 ? (
        <Card><EmptyState compact illustration="search" title="No tasks match these filters" /></Card>
      ) : (
        <div className="space-y-4">
          {grouped.map(([pid, g]) => {
            const isCollapsed = collapsed.has(pid);
            const changed = g.rows.filter((r) => dirtyIds.includes(r.task_id)).length;
            const avg = g.rows.reduce((s, r) => s + resultOf(r, draftOf(r)), 0) / g.rows.length;
            const plan = g.rows.reduce((s, r) => s + r.planned, 0) / g.rows.length;
            return (
              <Card key={pid} padded={false} className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => setCollapsed((s) => { const n = new Set(s); if (n.has(pid)) n.delete(pid); else n.add(pid); return n; })}
                  aria-expanded={!isCollapsed}
                  className="flex w-full items-center gap-3 border-b border-border/60 bg-surface-2/40 px-5 py-2.5 text-left hover:bg-surface-2/70"
                >
                  <ChevronDown className={cn('h-4 w-4 text-muted transition-transform', isCollapsed && '-rotate-90')} />
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: g.color ?? 'rgb(var(--accent))' }} />
                  <span className="font-semibold text-text">{g.name}</span>
                  {g.code && <span className="font-mono text-xs text-muted">{g.code}</span>}
                  <span className="text-xs text-muted">{g.rows.length} task{g.rows.length === 1 ? '' : 's'}</span>
                  {changed > 0 && <span className="rounded-full bg-accent/15 px-2 text-xs font-medium text-accent">{changed} unsaved</span>}
                  <Tooltip content="Average across these tasks (unweighted)">
                    <span className="ml-auto text-xs tabular-nums text-muted">avg <b className="text-text">{Math.round(avg)}%</b> · plan {Math.round(plan)}%</span>
                  </Tooltip>
                </button>
                {!isCollapsed && g.rows.map((r) => (
                  <ProgressRow
                    key={r.task_id}
                    row={r}
                    draft={draftOf(r)}
                    dirty={dirtyIds.includes(r.task_id)}
                    editable={editable}
                    assignee={r.assignee_id ? personById.get(r.assignee_id) : undefined}
                    onChange={onChange}
                    onReset={onReset}
                  />
                ))}
              </Card>
            );
          })}
        </div>
      )}

      <AnimatePresence>
        {editable && dirtyIds.length > 0 && (
          <motion.div
            initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-4 rounded-2xl border border-border bg-surface/95 px-5 py-3 shadow-pop backdrop-blur"
            role="region" aria-label="Unsaved changes"
          >
            <ClipboardCheck className="h-5 w-5 text-accent" />
            <span className="text-sm text-text"><b className="tabular-nums">{dirtyIds.length}</b> unsaved update{dirtyIds.length === 1 ? '' : 's'}</span>
            <Button variant="ghost" size="sm" onClick={() => setDrafts(new Map())}>Discard</Button>
            <Button variant="primary" size="sm" leftIcon={<Save className="h-3.5 w-3.5" />} loading={save.isPending} onClick={saveAll}>
              Save all <Kbd>{modKeyLabel}</Kbd><Kbd>S</Kbd>
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </Page>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'success' | 'warning' }) {
  return (
    <div className="pf-card px-3.5 py-2.5">
      <div className="pf-label">{label}</div>
      <div className={cn('mt-0.5 text-lg font-semibold tabular-nums', tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : 'text-text')}>{value}</div>
    </div>
  );
}

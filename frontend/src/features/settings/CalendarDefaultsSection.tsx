import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { qk, settingsApi, type DateFormat, type Settings } from '@/api';
import { Button, Card, CardHeader, Input, Segmented, Select, SkeletonText, toast } from '@/components/ui';
import { useIsAdmin } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { formatDate, todayISO } from '@/lib/dates';
import { WEEKDAYS_MON0 } from '@/lib/format';
import { useSettings } from '@/lib/useSettings';
import { SettingRow } from './SettingRow';

const FORMATS: DateFormat[] = ['d MMM yyyy', 'yyyy-MM-dd', 'dd/MM/yyyy', 'MM/dd/yyyy'];

export function CalendarDefaultsSection() {
  const { data, isLoading } = useSettings();
  const isAdmin = useIsAdmin();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Settings | null>(null);
  useEffect(() => { if (data) setDraft(data); }, [data]);

  const save = useMutation({
    mutationFn: (s: Partial<Settings>) => settingsApi.update(s),
    onSuccess: (s) => { qc.setQueryData(qk.settings, s); toast.success('Calendar defaults saved'); },
    onError: (e) => toast.fromError(e),
  });

  if (isLoading || !draft) return <Card><SkeletonText lines={6} /></Card>;
  const dirty = JSON.stringify(draft) !== JSON.stringify(data);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const off = draft.default_weekly_off ?? [5, 6];

  return (
    <Card>
      <CardHeader title="Calendar defaults" subtitle="Workspace-wide. Calendar groups can override weekly-off days." />
      <fieldset disabled={!isAdmin} className="disabled:opacity-70">
        <SettingRow title="Company name" description="Shown on reports and exports.">
          <Input className="w-64" value={draft.company_name ?? ''} onChange={(e) => set('company_name', e.target.value)} aria-label="Company name" />
        </SettingRow>
        <SettingRow title="Week starts on" description="Affects calendars, date pickers and week grids. Progress weeks are always stored by Monday.">
          <Segmented items={[{ value: '1', label: 'Monday' }, { value: '0', label: 'Sunday' }]} value={String(draft.week_start ?? 1)} onChange={(v) => set('week_start', Number(v) as 0 | 1)} />
        </SettingRow>
        <SettingRow title="Date format" description={`Today: ${formatDate(todayISO(), draft.date_format)}`}>
          <Select className="w-64" value={draft.date_format} onChange={(v) => set('date_format', v as DateFormat)} options={FORMATS.map((f) => ({ value: f, label: `${formatDate(todayISO(), f)}  (${f})` }))} aria-label="Date format" />
        </SettingRow>
        <SettingRow title="Hours per day" description="Default working hours for new people; used to convert effort.">
          <Input type="number" className="w-28" min={1} max={24} step={0.5} value={draft.hours_per_day ?? 8} onChange={(e) => set('hours_per_day', Number(e.target.value))} aria-label="Hours per day" />
        </SettingRow>
        <SettingRow title="Default weekly off" description="Used for people without a calendar group and for unassigned tasks.">
          <div className="flex gap-1" role="group" aria-label="Weekly off days">
            {WEEKDAYS_MON0.map((d, i) => {
              const on = off.includes(i);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set('default_weekly_off', on ? off.filter((x) => x !== i) : [...off, i].sort())}
                  className={cn('h-8 w-11 rounded-lg border text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent', on ? 'border-accent/50 bg-accent/15 text-accent' : 'border-border bg-surface-2/50 text-muted hover:text-text')}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </SettingRow>
      </fieldset>
      {isAdmin && (
        <div className="mt-5 flex justify-end gap-2 border-t border-border/60 pt-4">
          <Button variant="ghost" disabled={!dirty} onClick={() => setDraft(data!)}>Discard</Button>
          <Button variant="primary" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate(draft)}>Save changes</Button>
        </div>
      )}
    </Card>
  );
}

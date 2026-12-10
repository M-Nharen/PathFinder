import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Monitor, RotateCcw } from 'lucide-react';
import { qk, settingsApi } from '@/api';
import { Button, Card, CardHeader, ColorPicker, Segmented, Switch, toast } from '@/components/ui';
import { useIsAdmin } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { useSettings } from '@/lib/useSettings';
import { THEMES, useAppearance, useTheme, type ThemeChoice, type ThemeMeta } from '@/theme';
import { SettingRow } from './SettingRow';

function ThemePreview({ t, selected, onSelect }: { t: ThemeMeta | 'system'; selected: boolean; onSelect: () => void }) {
  const sw = t === 'system' ? null : t.swatch;
  const label = t === 'system' ? 'System' : t.label;
  const desc = t === 'system' ? 'Follows your OS — Midnight / Daylight' : t.description;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'group overflow-hidden rounded-xl border text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
        selected ? 'border-accent shadow-glow' : 'border-border hover:border-muted/50',
      )}
    >
      <div className="relative h-24 overflow-hidden" style={sw ? { background: sw[0] } : { background: 'linear-gradient(135deg,#0B1220 0 50%,#F8FAFC 50% 100%)' }}>
        {sw ? (
          <div className="absolute inset-0 flex p-2.5">
            <div className="w-1/4 space-y-1.5 rounded-md p-1.5" style={{ background: sw[1] }}>
              <div className="h-1.5 w-3/4 rounded-full" style={{ background: sw[2] }} />
              <div className="h-1 w-full rounded-full opacity-40" style={{ background: sw[4] }} />
              <div className="h-1 w-2/3 rounded-full opacity-40" style={{ background: sw[4] }} />
            </div>
            <div className="ml-2 flex-1 space-y-1.5">
              <div className="h-2 w-1/2 rounded-full opacity-80" style={{ background: sw[4] }} />
              <div className="rounded-md p-1.5" style={{ background: sw[1] }}>
                <div className="flex gap-1">
                  <div className="h-5 w-1/3 rounded" style={{ background: sw[2] }} />
                  <div className="h-5 w-1/4 rounded" style={{ background: sw[3] }} />
                </div>
                <div className="mt-1.5 h-1 w-3/4 rounded-full opacity-40" style={{ background: sw[4] }} />
              </div>
            </div>
          </div>
        ) : (
          <Monitor className="absolute left-1/2 top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2 text-slate-400" />
        )}
        {selected && (
          <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-fg">
            <Check className="h-3 w-3" strokeWidth={3} />
          </span>
        )}
      </div>
      <div className="bg-surface px-3 py-2.5">
        <div className="text-sm font-medium">{label}</div>
        <div className="truncate text-xs text-muted">{desc}</div>
      </div>
    </button>
  );
}

export function AppearanceSection() {
  const a = useAppearance();
  const { resolved } = useTheme();
  const isAdmin = useIsAdmin();
  const settings = useSettings();
  const qc = useQueryClient();
  const saveDefault = useMutation({
    mutationFn: () => settingsApi.update({ theme_default: a.theme }),
    onSuccess: (s) => { qc.setQueryData(qk.settings, s); toast.success('Saved as workspace default theme'); },
    onError: (e) => toast.fromError(e),
  });

  return (
    <>
      <Card>
        <CardHeader
          title="Theme"
          subtitle="Saved on this device. Admins can set the default for new visitors."
          actions={isAdmin && (
            <Button size="sm" variant="secondary" loading={saveDefault.isPending} disabled={settings.data?.theme_default === a.theme} onClick={() => saveDefault.mutate()}>
              {settings.data?.theme_default === a.theme ? 'Workspace default' : 'Make workspace default'}
            </Button>
          )}
        />
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {THEMES.map((t) => (
            <ThemePreview key={t.name} t={t} selected={a.theme === t.name} onSelect={() => a.setTheme(t.name as ThemeChoice)} />
          ))}
          <ThemePreview t="system" selected={a.theme === 'system'} onSelect={() => a.setTheme('system')} />
        </div>
      </Card>

      <Card>
        <CardHeader title="Display" subtitle="Fine-tune colour, spacing and type." actions={
          <Button size="sm" variant="ghost" leftIcon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => { a.reset(); toast.info('Appearance reset to defaults'); }}>Reset</Button>
        } />
        <SettingRow
          title="Accent colour"
          description={resolved === 'contrast' ? 'Accent override is disabled in High contrast to preserve AAA contrast.' : 'Override the theme accent. Clear to use the theme’s own.'}
          stacked
        >
          <div className="flex flex-wrap items-center gap-3">
            <ColorPicker value={a.accentOverride} onChange={a.setAccentOverride} />
            {a.accentOverride && <Button size="xs" variant="ghost" onClick={() => a.setAccentOverride(null)}>Use theme accent</Button>}
          </div>
        </SettingRow>
        <SettingRow title="Density" description="Compact shows more rows in tables, plans and the Gantt.">
          <Segmented items={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} value={a.density} onChange={a.setDensity} />
        </SettingRow>
        <SettingRow title="Font size" description="Scales all text and spacing.">
          <div className="flex w-64 items-center gap-3">
            <span className="text-xs text-muted">A</span>
            <input
              type="range"
              min={90}
              max={120}
              step={5}
              value={a.fontScale}
              onChange={(e) => a.setFontScale(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-surface-2 accent-[rgb(var(--accent))]"
              aria-label="Font scale"
              aria-valuetext={`${a.fontScale}%`}
            />
            <span className="text-base text-muted">A</span>
            <span className="w-10 text-right text-xs tabular-nums text-muted">{a.fontScale}%</span>
          </div>
        </SettingRow>
        <SettingRow title="Reduce motion" description="Turns off animations and transitions. Your OS setting is respected automatically.">
          <Switch checked={a.reduceMotion} onChange={a.setReduceMotion} />
        </SettingRow>
      </Card>
    </>
  );
}

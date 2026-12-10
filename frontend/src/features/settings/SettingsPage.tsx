import { CalendarCog, Database, KeyRound, Palette, Palmtree } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Page, PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui';
import { useIsAdmin } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { AppearanceSection } from './AppearanceSection';
import { CalendarDefaultsSection } from './CalendarDefaultsSection';
import { DataSection } from './DataSection';
import { LeaveTypesSection } from './LeaveTypesSection';
import { SecuritySection } from './SecuritySection';

const SECTIONS = [
  { id: 'appearance', label: 'Appearance', icon: Palette, desc: 'Theme, accent, density, type size' },
  { id: 'calendar', label: 'Calendar defaults', icon: CalendarCog, desc: 'Week start, date format, hours' },
  { id: 'leave-types', label: 'Leave types', icon: Palmtree, desc: 'Types, colours and quotas' },
  { id: 'security', label: 'Admin password', icon: KeyRound, desc: 'Change the admin password' },
  { id: 'data', label: 'Backup & data', icon: Database, desc: 'Download, restore, demo reset' },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

export default function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const isAdmin = useIsAdmin();
  const tab = (SECTIONS.find((s) => s.id === params.get('tab'))?.id ?? 'appearance') as SectionId;
  const setTab = (id: SectionId) => setParams((p) => { p.set('tab', id); return p; }, { replace: true });

  return (
    <Page>
      <PageHeader
        title="Settings"
        description="Personalise PathFinder on this device and manage workspace defaults."
        actions={!isAdmin && <Badge tone="warning" dot size="md">View only — unlock to change workspace settings</Badge>}
      />
      <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
        <nav aria-label="Settings sections" className="lg:sticky lg:top-20 lg:self-start">
          <ul className="flex gap-1 overflow-x-auto lg:flex-col">
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const active = tab === s.id;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setTab(s.id)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex w-full items-start gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                      active ? 'bg-surface text-text shadow-card ring-1 ring-border/70' : 'text-muted hover:bg-surface-2/60 hover:text-text',
                    )}
                  >
                    <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', active && 'text-accent')} />
                    <span>
                      <span className="block text-sm font-medium">{s.label}</span>
                      <span className="hidden text-xs text-muted lg:block">{s.desc}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="min-w-0 space-y-6">
          {tab === 'appearance' && <AppearanceSection />}
          {tab === 'calendar' && <CalendarDefaultsSection />}
          {tab === 'leave-types' && <LeaveTypesSection />}
          {tab === 'security' && <SecuritySection />}
          {tab === 'data' && <DataSection />}
        </div>
      </div>
    </Page>
  );
}

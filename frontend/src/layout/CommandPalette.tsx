import { useQuery } from '@tanstack/react-query';
import { Command } from 'cmdk';
import { AnimatePresence, motion } from 'framer-motion';
import { CornerDownLeft, FolderKanban, ListTodo, Lock, LockOpen, Monitor, Moon, PanelLeft, Plus, Search, Sun, User, GraduationCap } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { qk, searchApi } from '@/api';
import { Avatar, Spinner, toast } from '@/components/ui';
import { useAuthUi, useIsAdmin, useLogout } from '@/lib/auth';
import { useHotkey } from '@/lib/useHotkey';
import { THEMES, useAppearance } from '@/theme';
import { ALL_NAV } from './nav';
import { useTour } from '@/features/tour';
import { useUi } from './uiStore';

function useDebounced<T>(v: T, ms = 180) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

function Item({ onSelect, icon, children, hint, value }: { onSelect: () => void; icon?: ReactNode; children: ReactNode; hint?: ReactNode; value: string }) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="group flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm text-text data-[selected=true]:bg-accent/10 data-[selected=true]:text-text"
    >
      <span className="flex h-6 w-6 shrink-0 items-center justify-center text-muted group-data-[selected=true]:text-accent [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="shrink-0 text-xs text-muted">{hint}</span>}
      <CornerDownLeft className="hidden h-3.5 w-3.5 text-muted group-data-[selected=true]:block" />
    </Command.Item>
  );
}

const Group = ({ heading, children }: { heading: string; children: ReactNode }) => (
  <Command.Group heading={heading} className="px-2 pb-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[0.65rem] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.1em] [&_[cmdk-group-heading]]:text-muted/80">
    {children}
  </Command.Group>
);

/**
 * Ctrl/⌘+K palette: navigation, quick actions and live search over
 * projects, tasks and people (GET /search).
 */
export function CommandPalette() {
  const { paletteOpen: open, setPalette, toggleSidebar } = useUi();
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const navigate = useNavigate();
  const { setTheme } = useAppearance();
  const isAdmin = useIsAdmin();
  const openUnlock = useAuthUi((s) => s.openUnlock);
  const logout = useLogout();

  useHotkey('mod+k', (e) => { e.preventDefault(); setPalette(!useUi.getState().paletteOpen); });
  useHotkey('mod+b', (e) => { e.preventDefault(); toggleSidebar(); });
  useEffect(() => { if (!open) setQ(''); }, [open]);

  // "g x" navigation chords
  useEffect(() => {
    let armed = false;
    let t: number | undefined;
    const fn = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!armed && e.key === 'g') {
        armed = true;
        t = window.setTimeout(() => (armed = false), 900);
        return;
      }
      if (armed) {
        armed = false;
        window.clearTimeout(t);
        const item = ALL_NAV.find((n) => n.key === e.key.toLowerCase());
        if (item) navigate(item.to);
      }
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [navigate]);

  const search = useQuery({
    queryKey: qk.search(dq),
    queryFn: ({ signal }) => searchApi.search(dq, signal),
    enabled: open && dq.length >= 2,
    staleTime: 30_000,
  });

  const run = (fn: () => void) => () => { setPalette(false); fn(); };
  const needle = q.trim().toLowerCase();
  const match = (s: string) => !needle || s.toLowerCase().includes(needle);
  const navItems = ALL_NAV.filter((n) => match(n.label));
  const actions = useMemo(
    () => [
      { id: 'new-project', label: 'Create project', icon: <Plus />, run: () => navigate('/projects?new=1'), admin: true },
      { id: 'log-week', label: 'Log this week’s progress', icon: <ListTodo />, run: () => navigate('/weekly') },
      { id: 'add-leave', label: 'Add leave', icon: <Plus />, run: () => navigate('/leave?new=1'), admin: true },
      { id: 'tutorial', label: 'Start tutorial', icon: <GraduationCap />, run: () => useTour.getState().openHub() },
      { id: 'toggle-sidebar', label: 'Toggle sidebar', icon: <PanelLeft />, run: toggleSidebar },
      isAdmin
        ? { id: 'lock', label: 'Lock (switch to view-only)', icon: <Lock />, run: () => logout.mutate(undefined, { onSuccess: () => toast.info('Locked') }) }
        : { id: 'unlock', label: 'Unlock admin mode', icon: <LockOpen />, run: openUnlock },
    ].filter((a) => match(a.label)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [needle, isAdmin],
  );
  const themes = [...THEMES.map((t) => ({ id: t.name, label: `Theme: ${t.label}`, icon: t.mode === 'light' ? <Sun /> : <Moon /> })), { id: 'system' as const, label: 'Theme: System', icon: <Monitor /> }].filter((t) =>
    match(t.label),
  );
  const res = search.data;
  const hasResults = !!res && (res.projects.length || res.tasks.length || res.people.length);
  // Keep the highlight on the first item whenever the result set changes.
  const firstValue = hasResults
    ? res!.projects[0] ? `project-${res!.projects[0].id}` : res!.tasks[0] ? `task-${res!.tasks[0].id}` : `person-${res!.people[0].id}`
    : navItems[0] ? `nav-${navItems[0].to}` : actions[0] ? `action-${actions[0].id}` : themes[0] ? `theme-${themes[0].id}` : '';
  const [selected, setSelected] = useState('');
  useEffect(() => { setSelected(firstValue); }, [firstValue]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center p-4 pt-[12vh]">
          <motion.div className="fixed inset-0 bg-black/50 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPalette(false)} />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 500, damping: 36 }}
            className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-surface shadow-pop"
          >
            <Command
              label="Command palette"
              shouldFilter={false}
              value={selected}
              onValueChange={setSelected}
              loop
              onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setPalette(false); } }}
            >
              <div className="flex items-center gap-3 border-b border-border/70 px-4">
                <Search className="h-4 w-4 shrink-0 text-muted" />
                <Command.Input
                  autoFocus
                  value={q}
                  onValueChange={setQ}
                  placeholder="Search projects, tasks, people — or type a command"
                  className="h-12 w-full bg-transparent text-[0.9375rem] text-text placeholder:text-muted/70 focus:outline-none"
                />
                {search.isFetching && <Spinner />}
                <kbd className="pf-kbd">Esc</kbd>
              </div>
              <Command.List className="max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain py-1">
                <Command.Empty className="px-4 py-10 text-center text-sm text-muted">
                  {dq.length >= 2 && search.isFetching ? 'Searching…' : 'No results.'}
                </Command.Empty>
                {hasResults ? (
                  <>
                    {res!.projects.length > 0 && (
                      <Group heading="Projects">
                        {res!.projects.map((p) => (
                          <Item key={`p${p.id}`} value={`project-${p.id}`} icon={<span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: p.color }} />} hint={p.code} onSelect={run(() => navigate(`/projects/${p.id}`))}>
                            {p.name}
                          </Item>
                        ))}
                      </Group>
                    )}
                    {res!.tasks.length > 0 && (
                      <Group heading="Tasks">
                        {res!.tasks.map((t) => (
                          <Item key={`t${t.id}`} value={`task-${t.id}`} icon={<ListTodo />} hint={t.project_code} onSelect={run(() => navigate(`/projects/${t.project_id}?task=${t.id}`))}>
                            {t.name}
                          </Item>
                        ))}
                      </Group>
                    )}
                    {res!.people.length > 0 && (
                      <Group heading="People">
                        {res!.people.map((p) => (
                          <Item key={`u${p.id}`} value={`person-${p.id}`} icon={<Avatar name={p.name} color={p.color} initials={p.avatar_initials} size="xs" />} hint={p.employee_no} onSelect={run(() => navigate(`/people/${p.id}`))}>
                            {p.name}
                          </Item>
                        ))}
                      </Group>
                    )}
                  </>
                ) : null}
                {navItems.length > 0 && (
                  <Group heading="Go to">
                    {navItems.map((n) => (
                      <Item key={n.to} value={`nav-${n.to}`} icon={<n.icon />} hint={n.key ? <span className="flex gap-1"><kbd className="pf-kbd">G</kbd><kbd className="pf-kbd">{n.key.toUpperCase()}</kbd></span> : undefined} onSelect={run(() => navigate(n.to))}>
                        {n.label}
                      </Item>
                    ))}
                  </Group>
                )}
                {actions.length > 0 && (
                  <Group heading="Actions">
                    {actions.map((a) => (
                      <Item key={a.id} value={`action-${a.id}`} icon={a.icon} hint={'admin' in a && a.admin && !isAdmin ? 'admin' : undefined} onSelect={run(a.run)}>
                        {a.label}
                      </Item>
                    ))}
                  </Group>
                )}
                {themes.length > 0 && (
                  <Group heading="Appearance">
                    {themes.map((t) => (
                      <Item key={t.id} value={`theme-${t.id}`} icon={t.icon} onSelect={run(() => setTheme(t.id))}>
                        {t.label}
                      </Item>
                    ))}
                  </Group>
                )}
                {dq.length < 2 && !needle && (
                  <div className="flex items-center gap-2 px-5 pb-2 pt-3 text-xs text-muted">
                    <FolderKanban className="h-3.5 w-3.5" /> Type 2+ characters to search projects, tasks and <User className="h-3.5 w-3.5" /> people
                  </div>
                )}
              </Command.List>
              <div className="flex items-center gap-4 border-t border-border/70 px-4 py-2 text-[0.6875rem] text-muted">
                <span className="flex items-center gap-1"><kbd className="pf-kbd">↑</kbd><kbd className="pf-kbd">↓</kbd> navigate</span>
                <span className="flex items-center gap-1"><kbd className="pf-kbd">↵</kbd> open</span>
                <span className="ml-auto flex items-center gap-1"><kbd className="pf-kbd">G</kbd> then letter to jump</span>
              </div>
            </Command>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

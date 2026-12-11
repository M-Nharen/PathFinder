import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronsLeft, ChevronsRight, GraduationCap, Lock, LockOpen, Search } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { projectsApi, qk, USE_MOCK } from '@/api';
import { LogoMark } from '@/components/Logo';
import { Tooltip } from '@/components/ui';
import { useTour } from '@/features/tour';
import { useAuthUi, useIsAdmin } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { modKeyLabel } from '@/lib/useHotkey';
import { NAV_INSIGHT, NAV_MAIN, NAV_PLAN, NAV_SETTINGS, type NavItem } from './nav';
import { useUi } from './uiStore';

function NavRow({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  const link = (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-[0.8125rem] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
          isActive ? 'bg-accent/10 text-text' : 'text-muted hover:bg-surface-2/70 hover:text-text',
          collapsed && 'justify-center px-0',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <motion.span layoutId="nav-active" className="absolute -left-3 top-1.5 h-6 w-1 rounded-r-full bg-accent" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
          <Icon className={cn('h-[1.05rem] w-[1.05rem] shrink-0', isActive ? 'text-accent' : 'text-muted group-hover:text-text')} strokeWidth={2} />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </>
      )}
    </NavLink>
  );
  return collapsed ? <Tooltip content={item.label} side="right">{link}</Tooltip> : link;
}

function Section({ title, items, collapsed, onNavigate }: { title: string; items: NavItem[]; collapsed: boolean; onNavigate?: () => void }) {
  return (
    <div className="space-y-0.5">
      {!collapsed ? <div className="px-2.5 pb-1.5 pt-4 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-muted/70">{title}</div> : <div className="mx-3 my-3 h-px bg-border/60" />}
      {items.map((it) => <NavRow key={it.to} item={it} collapsed={collapsed} onNavigate={onNavigate} />)}
    </div>
  );
}

export function SidebarContent({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { toggleSidebar, setPalette } = useUi();
  const isAdmin = useIsAdmin();
  const openUnlock = useAuthUi((s) => s.openUnlock);
  const openTutorial = useTour((s) => s.openHub);
  const projects = useQuery({ queryKey: qk.projects, queryFn: projectsApi.list, staleTime: 60_000 });
  const navigate = useNavigate();
  const active = (projects.data ?? []).filter((p) => p.status !== 'archived' && p.status !== 'done').slice(0, 6);

  return (
    <div className="flex h-full flex-col">
      <div className={cn('flex h-14 items-center gap-2 px-4', collapsed && 'justify-center px-0')}>
        <button type="button" onClick={() => { navigate('/'); onNavigate?.(); }} className="flex items-center gap-2.5 rounded-lg text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label="PathFinder home">
          <LogoMark className="h-7 w-7" />
          {!collapsed && (
            <span className="text-[1rem] font-bold tracking-[-0.02em]">
              Path<span className="text-accent">Finder</span>
            </span>
          )}
        </button>
        {!collapsed && USE_MOCK && <span className="ml-auto rounded-md bg-accent-2/15 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-accent-2">Mock</span>}
      </div>

      <div className={cn('px-3', collapsed && 'px-2')}>
        <button
          type="button"
          onClick={() => setPalette(true)}
          className={cn(
            'flex h-9 w-full items-center gap-2 rounded-lg border border-border/80 bg-surface-2/50 px-2.5 text-[0.8125rem] text-muted transition-colors hover:border-muted/40 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
            collapsed && 'justify-center px-0',
          )}
          aria-label="Search and commands"
        >
          <Search className="h-4 w-4 shrink-0" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">Search…</span>
              <span className="pf-kbd">{modKeyLabel}</span>
              <span className="pf-kbd -ml-1">K</span>
            </>
          )}
        </button>
      </div>

      <nav className={cn('mt-1 flex-1 overflow-y-auto px-3 pb-4', collapsed && 'px-2')} aria-label="Main">
        <Section title="Workspace" items={NAV_MAIN} collapsed={collapsed} onNavigate={onNavigate} />
        <Section title="Planning" items={NAV_PLAN} collapsed={collapsed} onNavigate={onNavigate} />
        <Section title="Insights" items={NAV_INSIGHT} collapsed={collapsed} onNavigate={onNavigate} />
        {!collapsed && active.length > 0 && (
          <div className="space-y-0.5">
            <div className="px-2.5 pb-1.5 pt-4 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-muted/70">Active projects</div>
            {active.map((p) => (
              <NavLink
                key={p.id}
                to={`/projects/${p.id}`}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn('flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[0.8125rem] transition-colors', isActive ? 'bg-surface-2 text-text' : 'text-muted hover:bg-surface-2/70 hover:text-text')
                }
              >
                <span className="h-2 w-2 shrink-0 rounded-[3px]" style={{ backgroundColor: p.color }} />
                <span className="truncate">{p.name}</span>
                {p.percent != null && <span className="ml-auto text-[0.6875rem] tabular-nums text-muted/80">{Math.round(p.percent)}%</span>}
              </NavLink>
            ))}
          </div>
        )}
      </nav>

      <div className={cn('space-y-0.5 border-t border-border/60 p-3', collapsed && 'px-2')}>
        <Tooltip content="Guided tour of every feature" side="right">
          <button
            type="button"
            aria-label="Tutorial"
            onClick={() => { onNavigate?.(); openTutorial(); }}
            className={cn(
              'flex h-9 w-full items-center gap-3 rounded-lg px-2.5 text-[0.8125rem] font-medium text-muted transition-colors hover:bg-surface-2/70 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
              collapsed && 'justify-center px-0',
            )}
          >
            <GraduationCap className="h-[1.05rem] w-[1.05rem] shrink-0" />
            {!collapsed && <span>Tutorial</span>}
          </button>
        </Tooltip>
        <NavRow item={NAV_SETTINGS} collapsed={collapsed} onNavigate={onNavigate} />
        <Tooltip content={isAdmin ? 'Admin mode — edits enabled' : 'View-only — click to unlock'} side="right">
          <button
            type="button"
            onClick={openUnlock}
            className={cn(
              'flex h-9 w-full items-center gap-3 rounded-lg px-2.5 text-[0.8125rem] font-medium transition-colors hover:bg-surface-2/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
              isAdmin ? 'text-success' : 'text-muted hover:text-text',
              collapsed && 'justify-center px-0',
            )}
          >
            {isAdmin ? <LockOpen className="h-[1.05rem] w-[1.05rem]" /> : <Lock className="h-[1.05rem] w-[1.05rem]" />}
            {!collapsed && <span>{isAdmin ? 'Admin' : 'View only'}</span>}
          </button>
        </Tooltip>
        <button
          type="button"
          onClick={toggleSidebar}
          className={cn('hidden h-9 w-full items-center gap-3 rounded-lg px-2.5 text-[0.8125rem] text-muted transition-colors hover:bg-surface-2/70 hover:text-text lg:flex', collapsed && 'justify-center px-0')}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (${modKeyLabel}+B)`}
        >
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
          {!collapsed && <span>Collapse</span>}
        </button>
      </div>
    </div>
  );
}

export function Sidebar() {
  const { sidebarCollapsed, mobileNavOpen, setMobileNav } = useUi();
  return (
    <>
      <motion.aside
        className="no-print sticky top-0 z-30 hidden h-screen shrink-0 border-r border-border/70 bg-surface/80 backdrop-blur-xl lg:block"
        animate={{ width: sidebarCollapsed ? 64 : 248 }}
        transition={{ type: 'spring', stiffness: 400, damping: 40 }}
        initial={false}
      >
        <SidebarContent collapsed={sidebarCollapsed} />
      </motion.aside>
      <AnimatePresence>
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div className="absolute inset-0 bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileNav(false)} />
            <motion.aside
              className="absolute inset-y-0 left-0 w-[260px] border-r border-border bg-surface shadow-pop"
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', stiffness: 400, damping: 40 }}
            >
              <SidebarContent collapsed={false} onNavigate={() => setMobileNav(false)} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

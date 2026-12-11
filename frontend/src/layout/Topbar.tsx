import { CircleHelp, Lock, LockOpen, Menu as MenuIcon, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button, IconButton, Menu, Tooltip, toast } from '@/components/ui';
import { useTour } from '@/features/tour';
import { useAuthUi, useIsAdmin, useLogout } from '@/lib/auth';
import { modKeyLabel } from '@/lib/useHotkey';
import { Breadcrumbs } from './Breadcrumbs';
import { ThemeMenu } from './ThemeMenu';
import { useUi } from './uiStore';

export function Topbar() {
  const { setPalette, setMobileNav } = useUi();
  const isAdmin = useIsAdmin();
  const openUnlock = useAuthUi((s) => s.openUnlock);
  const logout = useLogout();
  const navigate = useNavigate();
  const openTutorial = useTour((s) => s.openHub);
  return (
    <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border/60 bg-bg/75 px-4 backdrop-blur-xl lg:px-8">
      <IconButton label="Open navigation" className="lg:hidden" onClick={() => setMobileNav(true)}>
        <MenuIcon className="h-5 w-5" />
      </IconButton>
      <div className="min-w-0 flex-1">
        <Breadcrumbs />
      </div>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="sm" className="hidden text-muted sm:inline-flex" leftIcon={<Search className="h-4 w-4" />} onClick={() => setPalette(true)}>
          <span className="pf-kbd">{modKeyLabel}</span><span className="pf-kbd -ml-1">K</span>
        </Button>
        <Tooltip content="Tutorial">
          <IconButton label="Open tutorial" onClick={() => openTutorial()}>
            <CircleHelp className="h-[1.05rem] w-[1.05rem]" />
          </IconButton>
        </Tooltip>
        <ThemeMenu />
        {isAdmin ? (
          <Menu
            align="end"
            trigger={(p) => (
              <Tooltip content="Admin mode">
                <IconButton {...p} label="Admin menu" className="text-success hover:text-success">
                  <LockOpen className="h-[1.05rem] w-[1.05rem]" />
                </IconButton>
              </Tooltip>
            )}
            items={[
              { label: 'Change password', icon: <Lock />, onSelect: () => navigate('/settings?tab=security') },
              'separator',
              {
                label: 'Lock (view only)',
                icon: <Lock />,
                onSelect: () => logout.mutate(undefined, { onSuccess: () => toast.info('Locked — now in view-only mode') }),
              },
            ]}
          />
        ) : (
          <Tooltip content="View only — unlock to edit">
            <IconButton label="Unlock admin" onClick={openUnlock}>
              <Lock className="h-[1.05rem] w-[1.05rem]" />
            </IconButton>
          </Tooltip>
        )}
      </div>
    </header>
  );
}

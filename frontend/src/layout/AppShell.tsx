import { Suspense, useEffect } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { ConfirmHost, Spinner, Toaster } from '@/components/ui';
import { TourRoot } from '@/features/tour';
import { useSettings } from '@/lib/useSettings';
import { THEMES, useAppearance, type ThemeChoice } from '@/theme';
import { CommandPalette } from './CommandPalette';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { UnlockModal } from './UnlockModal';

export function PageFallback() {
  return (
    <div className="flex h-[50vh] items-center justify-center">
      <Spinner className="h-6 w-6" />
    </div>
  );
}

/** Root layout: sidebar + topbar + routed page, plus global overlays. */
export function AppShell() {
  const settings = useSettings(); // apply server date format / week start globally
  const setTheme = useAppearance((s) => s.setTheme);
  // First visit on this device: adopt the workspace default theme.
  useEffect(() => {
    const def = settings.data?.theme_default as ThemeChoice | undefined;
    if (!def || localStorage.getItem('pf-theme-chosen') || localStorage.getItem('pf-appearance')) return;
    if (def === 'system' || THEMES.some((t) => t.name === def)) setTheme(def);
    localStorage.setItem('pf-theme-chosen', '1');
  }, [settings.data?.theme_default, setTheme]);
  const { pathname } = useLocation();
  const section = pathname.split('/').slice(0, 3).join('/');
  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-accent-fg">
        Skip to content
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main id="main" className="min-w-0 flex-1" tabIndex={-1}>
          {/* CSS fade-in keyed by section. No exit animation: framer-motion's
              mode="wait" could get stuck at opacity 0 on quick navigation. */}
          <div key={section} className="pf-page-in">
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
      <CommandPalette />
      <UnlockModal />
      <ConfirmHost />
      <Toaster />
      <TourRoot />
      <ScrollRestoration />
    </div>
  );
}

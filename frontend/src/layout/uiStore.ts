import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UiState {
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  paletteOpen: boolean;
  /** Runtime override for the last breadcrumb (e.g. project name). */
  crumbOverride: { path: string; label: string } | null;
  toggleSidebar: () => void;
  setMobileNav: (v: boolean) => void;
  setPalette: (v: boolean) => void;
  setCrumbOverride: (v: UiState['crumbOverride']) => void;
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      mobileNavOpen: false,
      paletteOpen: false,
      crumbOverride: null,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setMobileNav: (mobileNavOpen) => set({ mobileNavOpen }),
      setPalette: (paletteOpen) => set({ paletteOpen }),
      setCrumbOverride: (crumbOverride) => set({ crumbOverride }),
    }),
    { name: 'pf-ui', partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed }) },
  ),
);

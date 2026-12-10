import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ThemeChoice } from './themes';

export type Density = 'comfortable' | 'compact';

export interface AppearanceState {
  theme: ThemeChoice;
  accentOverride: string | null;
  density: Density;
  fontScale: number; // 90–120
  reduceMotion: boolean;
  setTheme: (t: ThemeChoice) => void;
  setAccentOverride: (hex: string | null) => void;
  setDensity: (d: Density) => void;
  setFontScale: (n: number) => void;
  setReduceMotion: (v: boolean) => void;
  reset: () => void;
}

const DEFAULTS = { theme: 'midnight' as ThemeChoice, accentOverride: null, density: 'comfortable' as Density, fontScale: 100, reduceMotion: false };

export const useAppearance = create<AppearanceState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setTheme: (theme) => set({ theme }),
      setAccentOverride: (accentOverride) => set({ accentOverride }),
      setDensity: (density) => set({ density }),
      setFontScale: (fontScale) => set({ fontScale: Math.min(120, Math.max(90, Math.round(fontScale))) }),
      setReduceMotion: (reduceMotion) => set({ reduceMotion }),
      reset: () => set(DEFAULTS),
    }),
    { name: 'pf-appearance', version: 1 },
  ),
);

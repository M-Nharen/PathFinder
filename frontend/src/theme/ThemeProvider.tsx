import { MotionConfig } from 'framer-motion';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAppearance } from './store';
import { hexToTriplet, readableOn, resolveTheme, themeMeta, type ThemeName } from './themes';

interface ThemeCtx {
  /** Concrete theme in use (system resolved). */
  resolved: ThemeName;
  mode: 'dark' | 'light';
  /** Bumps whenever any token changes — use as a dep to recompute chart colors. */
  version: number;
}
const Ctx = createContext<ThemeCtx>({ resolved: 'midnight', mode: 'dark', version: 0 });
export const useTheme = () => useContext(Ctx);

function usePrefersLight() {
  const [v, setV] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: light)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const fn = () => setV(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);
  return v;
}

function usePrefersReducedMotion() {
  const [v, setV] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fn = () => setV(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);
  return v;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { theme, accentOverride, density, fontScale, reduceMotion } = useAppearance();
  const prefersLight = usePrefersLight();
  const osReduced = usePrefersReducedMotion();
  const resolved = resolveTheme(theme, prefersLight);
  const mode = themeMeta(resolved).mode;
  const [version, setVersion] = useState(0);
  const reduced = reduceMotion || osReduced;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.mode = mode;
    root.dataset.density = density;
    root.dataset.reduceMotion = String(reduced);
    root.style.setProperty('--font-scale', String(fontScale / 100));
    const trip = accentOverride && resolved !== 'contrast' ? hexToTriplet(accentOverride) : null;
    if (trip) {
      root.style.setProperty('--accent', trip);
      root.style.setProperty('--accent-fg', readableOn(accentOverride!));
    } else {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-fg');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', themeMeta(resolved).swatch[0]);
    setVersion((v) => v + 1);
  }, [resolved, mode, density, fontScale, reduced, accentOverride]);

  const value = useMemo(() => ({ resolved, mode, version }), [resolved, mode, version]);
  return (
    <Ctx.Provider value={value}>
      <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>{children}</MotionConfig>
    </Ctx.Provider>
  );
}

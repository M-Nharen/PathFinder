/**
 * Theme definitions. Every token is an "R G B" triplet so Tailwind can apply
 * alpha (`bg-accent/20`). The CSS in `src/index.css` mirrors these values on
 * `[data-theme]`; this file is the typed source used by JS (charts, Gantt, previews).
 */
export type ThemeName = 'midnight' | 'daylight' | 'forest' | 'dusk' | 'contrast';
export type ThemeChoice = ThemeName | 'system';

export const THEME_TOKENS = [
  'bg', 'surface', 'surface-2', 'border', 'text', 'text-muted', 'accent', 'accent-2', 'accent-fg',
  'success', 'warning', 'danger', 'info', 'gantt-grid', 'weekend', 'holiday',
] as const;
export type ThemeToken = (typeof THEME_TOKENS)[number];

export interface ThemeMeta {
  name: ThemeName;
  label: string;
  description: string;
  mode: 'dark' | 'light';
  /** Hex swatches for previews: bg, surface, accent, accent-2, text */
  swatch: [string, string, string, string, string];
}

export const THEMES: ThemeMeta[] = [
  { name: 'midnight', label: 'Midnight', description: 'Deep navy with teal & amber', mode: 'dark', swatch: ['#0B1220', '#111A2E', '#2DD4BF', '#F59E0B', '#E2E8F0'] },
  { name: 'daylight', label: 'Daylight', description: 'Crisp white & slate, blue accent', mode: 'light', swatch: ['#F8FAFC', '#FFFFFF', '#2563EB', '#7C3AED', '#0F172A'] },
  { name: 'forest', label: 'Forest', description: 'Dark green with warm gold', mode: 'dark', swatch: ['#0F1A14', '#15241B', '#E0B252', '#4ADE80', '#E7EFE9'] },
  { name: 'dusk', label: 'Dusk', description: 'Deep purple, coral & violet', mode: 'dark', swatch: ['#1A1028', '#231637', '#FB7185', '#A78BFA', '#F3E8FF'] },
  { name: 'contrast', label: 'High contrast', description: 'Black, white & yellow — WCAG AAA', mode: 'dark', swatch: ['#000000', '#0A0A0A', '#FFE600', '#00E5FF', '#FFFFFF'] },
];

export const themeMeta = (name: ThemeName) => THEMES.find((t) => t.name === name)!;

export function resolveTheme(choice: ThemeChoice, prefersLight: boolean): ThemeName {
  if (choice === 'system') return prefersLight ? 'daylight' : 'midnight';
  return choice;
}

/** Read a token from the live document as a CSS color string, e.g. `rgb(45 212 191)`. */
export function cssVar(token: ThemeToken, alpha = 1): string {
  if (typeof document === 'undefined') return '#888';
  const raw = getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim();
  if (!raw) return '#888';
  return alpha === 1 ? `rgb(${raw})` : `rgb(${raw} / ${alpha})`;
}

export function hexToTriplet(hex: string): string | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

/** Pick black or white text for a given background hex. */
export function readableOn(hex: string): string {
  const t = hexToTriplet(hex);
  if (!t) return '0 0 0';
  const [r, g, b] = t.split(' ').map(Number);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.6 ? '10 12 20' : '255 255 255';
}

/** Theme-aware chart palette (reads live CSS variables). */
export function chartPalette(): string[] {
  return [cssVar('accent'), cssVar('accent-2'), cssVar('info'), cssVar('success'), cssVar('warning'), cssVar('danger')];
}

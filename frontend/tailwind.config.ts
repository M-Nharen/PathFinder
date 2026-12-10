import type { Config } from 'tailwindcss';

const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-mode="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: v('bg'),
        surface: v('surface'),
        'surface-2': v('surface-2'),
        border: v('border'),
        text: v('text'),
        muted: v('text-muted'),
        accent: v('accent'),
        'accent-2': v('accent-2'),
        'accent-fg': v('accent-fg'),
        success: v('success'),
        warning: v('warning'),
        danger: v('danger'),
        info: v('info'),
        'gantt-grid': v('gantt-grid'),
        weekend: v('weekend'),
        holiday: v('holiday'),
      },
      fontFamily: {
        sans: ['"Inter var"', 'Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      opacity: { 3: '0.03', 6: '0.06', 8: '0.08', 12: '0.12', 35: '0.35', 55: '0.55', 65: '0.65', 85: '0.85' },
      borderRadius: { xl: '0.875rem', '2xl': '1.125rem' },
      boxShadow: {
        card: '0 1px 0 0 rgb(var(--border) / 0.6), 0 1px 3px rgb(0 0 0 / 0.08)',
        pop: '0 12px 40px -8px rgb(0 0 0 / 0.35), 0 0 0 1px rgb(var(--border) / 0.8)',
        glow: '0 0 0 1px rgb(var(--accent) / 0.4), 0 8px 24px -6px rgb(var(--accent) / 0.35)',
      },
      keyframes: {
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: { shimmer: 'shimmer 1.6s infinite' },
    },
  },
  plugins: [],
} satisfies Config;

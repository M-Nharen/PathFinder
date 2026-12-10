import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { useRef, useState } from 'react';
import { IconButton, Popover } from '@/components/ui';
import { cn } from '@/lib/cn';
import { THEMES, useAppearance, useTheme, type ThemeChoice } from '@/theme';

export function ThemeMenu() {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const { theme, setTheme } = useAppearance();
  const { mode } = useTheme();
  const Icon = theme === 'system' ? Monitor : mode === 'light' ? Sun : Moon;
  const choose = (t: ThemeChoice) => { setTheme(t); setOpen(false); };
  return (
    <>
      <IconButton ref={anchor} label="Change theme" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <Icon className="h-[1.05rem] w-[1.05rem]" />
      </IconButton>
      <Popover open={open} onOpenChange={setOpen} anchor={anchor} align="end" className="w-64 p-1.5">
        <div className="flex items-center gap-2 px-2 pb-1.5 pt-1 text-xs font-semibold text-muted"><Palette className="h-3.5 w-3.5" /> Theme</div>
        <div role="menu">
          {THEMES.map((t) => (
            <button key={t.name} type="button" role="menuitemradio" aria-checked={theme === t.name} onClick={() => choose(t.name)}
              className={cn('flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-surface-2 focus:bg-surface-2 focus:outline-none', theme === t.name && 'bg-surface-2/60')}>
              <span className="flex h-6 w-9 shrink-0 overflow-hidden rounded-md border border-border/80">
                <span className="w-1/2" style={{ background: t.swatch[0] }} />
                <span className="w-1/4" style={{ background: t.swatch[2] }} />
                <span className="w-1/4" style={{ background: t.swatch[3] }} />
              </span>
              <span className="flex-1">{t.label}</span>
              {theme === t.name && <Check className="h-4 w-4 text-accent" />}
            </button>
          ))}
          <div className="my-1 h-px bg-border/70" />
          <button type="button" role="menuitemradio" aria-checked={theme === 'system'} onClick={() => choose('system')}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-surface-2 focus:bg-surface-2 focus:outline-none">
            <span className="flex h-6 w-9 items-center justify-center rounded-md border border-border/80"><Monitor className="h-3.5 w-3.5 text-muted" /></span>
            <span className="flex-1">System</span>
            {theme === 'system' && <Check className="h-4 w-4 text-accent" />}
          </button>
        </div>
      </Popover>
    </>
  );
}

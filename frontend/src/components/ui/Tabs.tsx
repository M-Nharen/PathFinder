import { motion } from 'framer-motion';
import { useId, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface TabItem<T extends string = string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  count?: number;
  disabled?: boolean;
}

export interface TabsProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  variant?: 'underline' | 'pill';
  className?: string;
  size?: 'sm' | 'md';
}

/** Accessible tab list (arrow-key navigation, roving tabindex). Render panels yourself. */
export function Tabs<T extends string>({ items, value, onChange, variant = 'underline', className, size = 'md' }: TabsProps<T>) {
  const group = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const enabled = items.map((it, idx) => (!it.disabled ? idx : -1)).filter((x) => x >= 0);
    const pos = enabled.indexOf(i);
    let next = -1;
    if (e.key === 'ArrowRight') next = enabled[(pos + 1) % enabled.length];
    if (e.key === 'ArrowLeft') next = enabled[(pos - 1 + enabled.length) % enabled.length];
    if (e.key === 'Home') next = enabled[0];
    if (e.key === 'End') next = enabled[enabled.length - 1];
    if (next >= 0) {
      e.preventDefault();
      refs.current[next]?.focus();
      onChange(items[next].value);
    }
  };
  return (
    <div
      role="tablist"
      className={cn(
        'pf-scroll-x relative flex max-w-full items-center overflow-x-auto',
        variant === 'underline' ? 'gap-1 border-b border-border/70' : 'inline-flex gap-0.5 rounded-xl border border-border bg-surface-2/60 p-1',
        className,
      )}
    >
      {items.map((it, i) => {
        const active = it.value === value;
        return (
          <button
            key={it.value}
            ref={(el) => (refs.current[i] = el)}
            role="tab"
            type="button"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            disabled={it.disabled}
            onClick={() => onChange(it.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              'relative inline-flex items-center gap-2 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40',
              size === 'sm' ? 'text-xs' : 'text-sm',
              variant === 'underline'
                ? cn('px-3 pb-2.5 pt-2', active ? 'text-text' : 'text-muted hover:text-text')
                : cn('z-0 rounded-lg px-3 py-1.5', active ? 'text-text' : 'text-muted hover:text-text'),
            )}
          >
            {it.icon}
            {it.label}
            {it.count != null && (
              <span className={cn('rounded-full px-1.5 text-[0.6875rem] tabular-nums', active ? 'bg-accent/15 text-accent' : 'bg-surface-2 text-muted')}>{it.count}</span>
            )}
            {active && variant === 'underline' && (
              <motion.span layoutId={`${group}-ul`} className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />
            )}
            {active && variant === 'pill' && (
              <motion.span layoutId={`${group}-pill`} className="absolute inset-0 -z-10 rounded-lg bg-surface shadow-card" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Small segmented control (e.g. "= absolute | + delta", zoom levels). */
export function Segmented<T extends string>(props: Omit<TabsProps<T>, 'variant'>) {
  return <Tabs {...props} variant="pill" size={props.size ?? 'sm'} />;
}

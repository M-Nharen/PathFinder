import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { Health } from '@/api/types';
import { HEALTH_LABEL, HEALTH_TONE } from '@/lib/format';

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-muted border-border',
  accent: 'bg-accent/12 text-accent border-accent/25',
  success: 'bg-success/12 text-success border-success/25',
  warning: 'bg-warning/12 text-warning border-warning/25',
  danger: 'bg-danger/12 text-danger border-danger/25',
  info: 'bg-info/12 text-info border-info/25',
};
const dots: Record<Tone, string> = {
  neutral: 'bg-muted', accent: 'bg-accent', success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger', info: 'bg-info',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
  dot?: boolean;
  icon?: ReactNode;
  size?: 'sm' | 'md';
  /** Custom hex color (e.g. leave type, project color). */
  color?: string;
}

export function Badge({ tone = 'neutral', dot, icon, size = 'sm', color, className, style, children, ...rest }: BadgeProps) {
  const custom = color ? { backgroundColor: `${color}1f`, color, borderColor: `${color}40`, ...style } : style;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-medium',
        size === 'sm' ? 'h-5 px-2 text-[0.6875rem]' : 'h-6 px-2.5 text-xs',
        !color && tones[tone],
        className,
      )}
      style={custom}
      {...rest}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', !color && dots[tone])} style={color ? { backgroundColor: color } : undefined} />}
      {icon}
      {children}
    </span>
  );
}

export function HealthPill({ health, size = 'sm' }: { health: Health; size?: 'sm' | 'md' }) {
  return (
    <Badge tone={HEALTH_TONE[health]} dot size={size}>
      {HEALTH_LABEL[health]}
    </Badge>
  );
}

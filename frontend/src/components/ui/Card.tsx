import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  padded?: boolean;
}

export function Card({ className, interactive, padded = true, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        'pf-card',
        padded && 'p-5',
        interactive && 'cursor-pointer transition-[border,transform,box-shadow] duration-200 hover:-translate-y-px hover:border-accent/40 hover:shadow-glow',
        className,
      )}
      {...rest}
    />
  );
}

export function CardHeader({ title, subtitle, actions, icon, className }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-4 flex items-start justify-between gap-3', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {icon && <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">{icon}</div>}
        <div className="min-w-0">
          <h3 className="truncate text-[0.9375rem] font-semibold tracking-tight text-text">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/** KPI tile used by dashboard / reports. */
export function StatCard({ label, value, hint, icon, tone = 'accent', className }: {
  label: ReactNode; value: ReactNode; hint?: ReactNode; icon?: ReactNode;
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info'; className?: string;
}) {
  const toneCls = { accent: 'text-accent bg-accent/10', success: 'text-success bg-success/10', warning: 'text-warning bg-warning/10', danger: 'text-danger bg-danger/10', info: 'text-info bg-info/10' }[tone];
  return (
    <Card className={cn('relative overflow-hidden', className)}>
      <div className="flex items-start justify-between">
        <span className="pf-label">{label}</span>
        {icon && <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg', toneCls)}>{icon}</span>}
      </div>
      <div className="mt-2 text-[1.75rem] font-semibold leading-none tracking-tight tabular-nums">{value}</div>
      {hint && <div className="mt-2 text-xs text-muted">{hint}</div>}
    </Card>
  );
}

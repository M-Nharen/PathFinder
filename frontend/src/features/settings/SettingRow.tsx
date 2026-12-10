import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function SettingRow({ title, description, children, className, stacked }: { title: ReactNode; description?: ReactNode; children: ReactNode; className?: string; stacked?: boolean }) {
  return (
    <div className={cn('flex gap-6 border-b border-border/50 py-5 last:border-b-0 first:pt-0 last:pb-0', stacked ? 'flex-col gap-3' : 'flex-col sm:flex-row sm:items-center sm:justify-between', className)}>
      <div className="min-w-0 sm:max-w-sm">
        <div className="text-sm font-medium text-text">{title}</div>
        {description && <div className="mt-0.5 text-xs leading-relaxed text-muted">{description}</div>}
      </div>
      <div className={cn('shrink-0', stacked && 'w-full')}>{children}</div>
    </div>
  );
}

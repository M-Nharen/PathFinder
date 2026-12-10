import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface EmptyStateProps {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  illustration?: 'route' | 'calendar' | 'people' | 'chart' | 'search' | 'inbox';
  className?: string;
  compact?: boolean;
}

/** Friendly empty state with a themed line illustration and a CTA. */
export function EmptyState({ title, description, action, illustration = 'route', className, compact }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center', compact ? 'py-8' : 'py-16', className)}>
      <div className={cn('mb-5 text-muted', compact ? 'h-16 w-24' : 'h-24 w-36')}>
        <Illustration kind={illustration} />
      </div>
      <h3 className="text-[0.9375rem] font-semibold tracking-tight text-text">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5 flex gap-2">{action}</div>}
    </div>
  );
}

function Illustration({ kind }: { kind: NonNullable<EmptyStateProps['illustration']> }) {
  const accent = 'rgb(var(--accent))';
  const accent2 = 'rgb(var(--accent-2))';
  const line = 'rgb(var(--border))';
  const common = { fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 144 96" className="h-full w-full" aria-hidden>
      <rect x="4" y="8" width="136" height="80" rx="14" fill="rgb(var(--surface-2) / 0.6)" stroke={line} />
      {kind === 'route' && (
        <>
          <path d="M24 70 C 44 70, 44 40, 66 40 S 92 22, 116 26" stroke={accent2} strokeWidth="3" strokeDasharray="0.1 8" {...common} />
          <circle cx="24" cy="70" r="5" fill={accent} />
          <circle cx="116" cy="26" r="6" fill={accent2} />
          <circle cx="116" cy="26" r="11" stroke={accent2} strokeOpacity=".35" {...common} />
        </>
      )}
      {kind === 'calendar' && (
        <>
          <rect x="34" y="22" width="76" height="56" rx="8" stroke={line} strokeWidth="2" {...common} />
          <path d="M34 36h76" stroke={line} strokeWidth="2" />
          {[0, 1, 2, 3].map((c) => [0, 1, 2].map((r) => (
            <rect key={`${c}${r}`} x={42 + c * 17} y={42 + r * 11} width="10" height="6" rx="2" fill={c === 2 && r === 1 ? accent : line} opacity={c === 2 && r === 1 ? 1 : 0.7} />
          )))}
        </>
      )}
      {kind === 'people' && (
        <>
          <circle cx="56" cy="40" r="10" stroke={accent} strokeWidth="2.5" {...common} />
          <path d="M38 72c3-10 10-15 18-15s15 5 18 15" stroke={accent} strokeWidth="2.5" {...common} />
          <circle cx="90" cy="44" r="8" stroke={accent2} strokeWidth="2.5" {...common} />
          <path d="M76 72c2-8 8-12 14-12s12 4 14 12" stroke={accent2} strokeWidth="2.5" {...common} />
        </>
      )}
      {kind === 'chart' && (
        <>
          <path d="M28 74h88" stroke={line} strokeWidth="2" />
          {[18, 30, 24, 42, 36].map((h, i) => (
            <rect key={i} x={34 + i * 16} y={72 - h} width="9" height={h} rx="2.5" fill={i === 3 ? accent : line} />
          ))}
          <path d="M36 54 L52 44 L68 48 L84 28 L100 34" stroke={accent2} strokeWidth="2.5" {...common} />
        </>
      )}
      {kind === 'search' && (
        <>
          <circle cx="66" cy="46" r="16" stroke={accent} strokeWidth="3" {...common} />
          <path d="M78 58l14 14" stroke={accent} strokeWidth="4" {...common} />
          <path d="M60 42h12M60 50h8" stroke={line} strokeWidth="2.5" {...common} />
        </>
      )}
      {kind === 'inbox' && (
        <>
          <path d="M36 54l10-24h52l10 24v18H36z" stroke={line} strokeWidth="2.5" {...common} />
          <path d="M36 54h20l4 8h24l4-8h20" stroke={accent} strokeWidth="2.5" {...common} />
        </>
      )}
    </svg>
  );
}

import { useId } from 'react';

/**
 * PathFinder mark: a compass needle whose tail becomes a dotted route ending in a
 * waypoint. Uses currentColor + theme accent vars so it recolors per theme.
 */
export function LogoMark({ className, animated = false, title = 'PathFinder' }: { className?: string; animated?: boolean; title?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className ?? 'h-8 w-8'} role="img" aria-labelledby={id}>
      <title id={id}>{title}</title>
      <circle cx="32" cy="32" r="27" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.5" />
      <path d="M14 32h3M47 32h3M32 14v3M32 47v3" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M27.5 37.5 C 22 43, 16 44, 14 50 S 18 58, 24 56"
        stroke="rgb(var(--accent-2))"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="0.1 6"
        className={animated ? 'pf-route-anim' : undefined}
      />
      <circle cx="24" cy="56" r="3.6" fill="rgb(var(--accent-2))" />
      <circle cx="24" cy="56" r="6.2" stroke="rgb(var(--accent-2))" strokeOpacity="0.35" strokeWidth="1.5" />
      <path d="M43.5 14.5 L35.2 35.2 L28.8 28.8 Z" fill="rgb(var(--accent))" />
      <path d="M28.8 28.8 L35.2 35.2 L27.5 37.5 Z" fill="currentColor" fillOpacity="0.85" />
      <circle cx="32" cy="32" r="2.4" fill="currentColor" />
    </svg>
  );
}

export function LogoWordmark({ className, markClassName }: { className?: string; markClassName?: string }) {
  return (
    <span className={['inline-flex items-center gap-2.5', className].filter(Boolean).join(' ')}>
      <LogoMark className={markClassName ?? 'h-8 w-8'} />
      <span className="text-[1.0625rem] font-bold tracking-[-0.02em] text-text">
        Path<span className="text-accent">Finder</span>
      </span>
    </span>
  );
}

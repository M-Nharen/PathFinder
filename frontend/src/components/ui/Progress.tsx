import { motion } from 'framer-motion';
import { cn } from '@/lib/cn';
import { clamp } from '@/lib/format';

type Tone = 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'auto';
const toneVar = (t: Exclude<Tone, 'auto'>) => `rgb(var(--${t}))`;
const autoTone = (v: number): Exclude<Tone, 'auto'> => (v >= 100 ? 'success' : 'accent');

export interface ProgressBarProps {
  value: number;
  /** Optional planned marker (0–100) drawn as a tick. */
  planned?: number | null;
  tone?: Tone;
  size?: 'xs' | 'sm' | 'md';
  showLabel?: boolean;
  className?: string;
  label?: string;
  color?: string;
}

export function ProgressBar({ value, planned, tone = 'auto', size = 'sm', showLabel, className, label, color }: ProgressBarProps) {
  const v = clamp(value || 0, 0, 100);
  const h = size === 'xs' ? 'h-1' : size === 'sm' ? 'h-1.5' : 'h-2.5';
  const fill = color ?? toneVar(tone === 'auto' ? autoTone(v) : tone);
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div
        className={cn('relative w-full overflow-hidden rounded-full bg-surface-2', h)}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(v)}
        aria-label={label ?? 'Progress'}
      >
        <motion.div className="h-full rounded-full" style={{ background: fill }} initial={{ width: 0 }} animate={{ width: `${v}%` }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }} />
        {planned != null && (
          <span className="absolute top-0 h-full w-0.5 bg-text/60" style={{ left: `calc(${clamp(planned, 0, 100)}% - 1px)` }} title={`Planned ${Math.round(planned)}%`} />
        )}
      </div>
      {showLabel && <span className="w-9 shrink-0 text-right text-xs tabular-nums text-muted">{Math.round(v)}%</span>}
    </div>
  );
}

export interface ProgressRingProps {
  value: number;
  size?: number;
  stroke?: number;
  tone?: Tone;
  color?: string;
  /** Optional planned arc (thin, under the main arc). */
  planned?: number | null;
  label?: React.ReactNode;
  sublabel?: React.ReactNode;
  className?: string;
}

export function ProgressRing({ value, size = 64, stroke = 6, tone = 'auto', color, planned, label, sublabel, className }: ProgressRingProps) {
  const v = clamp(value || 0, 0, 100);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const fill = color ?? toneVar(tone === 'auto' ? autoTone(v) : tone);
  return (
    <div className={cn('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }} role="img" aria-label={`${Math.round(v)}% complete`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--surface-2))" strokeWidth={stroke} />
        {planned != null && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--text-muted) / 0.35)" strokeWidth={Math.max(2, stroke / 3)} strokeDasharray={`${(clamp(planned, 0, 100) / 100) * c} ${c}`} strokeLinecap="round" />
        )}
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={fill}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c - (v / 100) * c }}
          transition={{ duration: 0.8, ease: [0.2, 0.8, 0.2, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="font-semibold tabular-nums" style={{ fontSize: Math.max(10, size * 0.22) }}>{label ?? `${Math.round(v)}%`}</span>
        {sublabel && <span className="mt-0.5 text-[0.6rem] text-muted">{sublabel}</span>}
      </div>
    </div>
  );
}

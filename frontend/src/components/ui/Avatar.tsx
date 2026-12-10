import { cn } from '@/lib/cn';
import { initials as mkInitials } from '@/lib/format';
import { Tooltip } from './Tooltip';

export interface AvatarProps {
  name: string;
  color?: string | null;
  initials?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  muted?: boolean;
  className?: string;
  tooltip?: boolean;
}

const sizes = { xs: 'h-5 w-5 text-[0.55rem]', sm: 'h-6 w-6 text-[0.625rem]', md: 'h-8 w-8 text-xs', lg: 'h-10 w-10 text-sm', xl: 'h-14 w-14 text-lg' };

export function Avatar({ name, color, initials, size = 'md', muted, className, tooltip }: AvatarProps) {
  const c = color || '#64748B';
  const el = (
    <span
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold tracking-tight ring-2 ring-surface',
        sizes[size],
        muted && 'opacity-55 saturate-50',
        className,
      )}
      style={{ backgroundColor: `${c}2e`, color: c, boxShadow: `inset 0 0 0 1px ${c}55` }}
      aria-label={name}
      role="img"
    >
      {initials || mkInitials(name)}
    </span>
  );
  return tooltip ? <Tooltip content={name}>{el}</Tooltip> : el;
}

export function AvatarGroup({ people, max = 4, size = 'sm' }: { people: { id: number; name: string; color?: string | null; avatar_initials?: string }[]; max?: number; size?: AvatarProps['size'] }) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <div className="flex items-center -space-x-1.5">
      {shown.map((p) => (
        <Avatar key={p.id} name={p.name} color={p.color} initials={p.avatar_initials} size={size} tooltip />
      ))}
      {rest > 0 && (
        <span className={cn('inline-flex items-center justify-center rounded-full bg-surface-2 font-semibold text-muted ring-2 ring-surface', sizes[size ?? 'sm'])}>+{rest}</span>
      )}
    </div>
  );
}

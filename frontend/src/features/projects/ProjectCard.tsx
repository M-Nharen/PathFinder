import { motion } from 'framer-motion';
import { AlertTriangle, CalendarClock, Diamond } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Person } from '@/api/types';
import { AvatarGroup, Badge, HealthPill, ProgressRing, Tooltip } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDate, formatShort, relativeDays } from '@/lib/dates';
import { PROJECT_STATUS_LABEL, PROJECT_STATUS_TONE, signedPts } from '@/lib/format';
import type { ProjectView } from './hooks';

export function ProjectCard({ project: p, personById, index = 0 }: { project: ProjectView; personById: Map<number, Person>; index?: number }) {
  const people = p.memberIds.map((id) => personById.get(id)).filter(Boolean) as Person[];
  const percent = p.percent ?? 0;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 8) * 0.04, duration: 0.25 }}>
      <Link
        to={`/projects/${p.id}`}
        className="group pf-card relative flex h-full flex-col overflow-hidden p-5 transition-[border,transform,box-shadow] duration-200 hover:-translate-y-px hover:border-accent/40 hover:shadow-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span className="absolute inset-x-0 top-0 h-0.5 opacity-80" style={{ background: `linear-gradient(90deg, ${p.color}, transparent)` }} aria-hidden />
        <div className="flex items-start gap-4">
          <ProgressRing value={percent} planned={p.planned_percent ?? null} size={60} stroke={6} color={p.color} label={<span className="text-sm font-semibold tabular-nums">{Math.round(percent)}%</span>} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="rounded px-1.5 py-0.5 font-mono text-[0.625rem] font-semibold tracking-wide" style={{ background: `${p.color}22`, color: p.color }}>{p.code}</span>
              <Badge tone={PROJECT_STATUS_TONE[p.status]}>{PROJECT_STATUS_LABEL[p.status]}</Badge>
            </div>
            <h3 className="mt-1.5 truncate text-[0.9375rem] font-semibold tracking-tight text-text group-hover:text-accent">{p.name}</h3>
            <p className="mt-0.5 line-clamp-1 text-xs text-muted">{p.description || 'No description'}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
          <div>
            <div className="pf-label mb-1">Health</div>
            <div className="flex items-center gap-1.5">
              {p.health ? <HealthPill health={p.health} /> : <span className="text-muted">—</span>}
              <span className={cn('tabular-nums', p.variance < -5 ? 'text-danger' : 'text-muted')}>{signedPts(p.variance, 0)}</span>
            </div>
          </div>
          <div>
            <div className="pf-label mb-1">Finish</div>
            <div className="flex items-center gap-1.5 text-text">
              <CalendarClock className="h-3.5 w-3.5 text-muted" />
              <span className={cn(p.target_end_date && p.computed_end && p.computed_end > p.target_end_date && 'text-danger')}>{formatDate(p.computed_end)}</span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/60 pt-3">
          {p.milestone ? (
            <Tooltip content={`${p.milestone.name} · ${formatDate(p.milestone.date)}`}>
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
                <Diamond className="h-3.5 w-3.5 shrink-0 text-accent-2" fill="currentColor" />
                <span className="truncate text-text">{p.milestone.name}</span>
                <span className="shrink-0">· {formatShort(p.milestone.date)} ({relativeDays(p.milestone.date)})</span>
              </span>
            </Tooltip>
          ) : <span className="text-xs text-muted">No upcoming milestone</span>}
          <div className="flex shrink-0 items-center gap-2">
            {p.conflictCount > 0 && (
              <Tooltip content={`${p.conflictCount} scheduling conflict${p.conflictCount === 1 ? '' : 's'}`}>
                <span className="flex items-center gap-1 text-xs text-warning"><AlertTriangle className="h-3.5 w-3.5" />{p.conflictCount}</span>
              </Tooltip>
            )}
            <AvatarGroup people={people} max={4} size="sm" />
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

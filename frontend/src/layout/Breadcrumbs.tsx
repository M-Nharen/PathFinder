import { ChevronRight, Home } from 'lucide-react';
import { Link, useMatches } from 'react-router-dom';
import type { RouteHandle } from './routeHandle';
import { useUi } from './uiStore';

export function Breadcrumbs() {
  const matches = useMatches();
  const override = useUi((s) => s.crumbOverride);
  const crumbs = matches
    .filter((m) => (m.handle as RouteHandle | undefined)?.crumb)
    .map((m) => {
      const c = (m.handle as RouteHandle).crumb!;
      return { path: m.pathname, label: typeof c === 'function' ? c(m.params) : c };
    })
    // collapse duplicate path segments (index routes share the parent's pathname)
    .filter((c, i, arr) => arr.findIndex((x) => x.path === c.path) === i);
  if (override && crumbs.length) {
    const last = crumbs[crumbs.length - 1];
    if (override.path.startsWith(last.path.replace(/\/$/, ''))) crumbs[crumbs.length - 1] = { ...last, label: override.label };
  }
  const isHome = crumbs.length === 1 && crumbs[0].path === '/';
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1 text-[0.8125rem]">
        {!isHome && (
          <li className="flex items-center">
            <Link to="/" className="rounded p-1 text-muted hover:text-text" aria-label="Dashboard"><Home className="h-3.5 w-3.5" /></Link>
          </li>
        )}
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          if (c.path === '/' && !isHome) return null;
          return (
            <li key={c.path} className="flex min-w-0 items-center gap-1">
              {!isHome && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted/60" aria-hidden />}
              {last ? (
                <span aria-current="page" className="truncate font-medium text-text">{c.label}</span>
              ) : (
                <Link to={c.path} className="truncate text-muted hover:text-text">{c.label}</Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

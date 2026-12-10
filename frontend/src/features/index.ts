/**
 * Route registry. Each feature owns its `routes.tsx`; the AppShell mounts them all
 * as children of the root layout. Order matters only for readability.
 */
import type { RouteObject } from 'react-router-dom';
import { routes as dashboard } from './dashboard/routes';
import { routes as projects } from './projects/routes';
import { routes as gantt } from './gantt/routes';
import { routes as tasks } from './tasks/routes';
import { routes as people } from './people/routes';
import { routes as calendars } from './calendars/routes';
import { routes as leave } from './leave/routes';
import { routes as loans } from './loans/routes';
import { routes as weekly } from './weekly/routes';
import { routes as reports } from './reports/routes';
import { routes as settings } from './settings/routes';

export const featureRoutes: RouteObject[] = [
  ...dashboard,
  ...projects,
  ...gantt,
  ...tasks,
  ...people,
  ...calendars,
  ...leave,
  ...loans,
  ...weekly,
  ...reports,
  ...settings,
];

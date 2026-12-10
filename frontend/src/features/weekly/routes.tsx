import type { RouteObject } from 'react-router-dom';
import type { RouteHandle } from '@/layout/routeHandle';
import { WeeklyPage } from './WeeklyPage';

/** Workstream D — SPEC §6 screen 9. */
export const routes: RouteObject[] = [
  { path: 'weekly', element: <WeeklyPage />, handle: { crumb: 'Weekly Update' } satisfies RouteHandle },
];

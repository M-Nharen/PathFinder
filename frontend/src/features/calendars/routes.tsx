import type { RouteObject } from 'react-router-dom';
import type { RouteHandle } from '@/layout/routeHandle';
import { CalendarsPage } from './CalendarsPage';

/** Workstream D — SPEC §6 screen 6. */
export const routes: RouteObject[] = [
  { path: 'calendars', element: <CalendarsPage />, handle: { crumb: 'Calendars' } satisfies RouteHandle },
];

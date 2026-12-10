import type { RouteObject } from 'react-router-dom';
import type { RouteHandle } from '@/layout/routeHandle';
import { LeavePage } from './LeavePage';

/** Workstream D — SPEC §6 screen 7. */
export const routes: RouteObject[] = [
  { path: 'leave', element: <LeavePage />, handle: { crumb: 'Leave' } satisfies RouteHandle },
];

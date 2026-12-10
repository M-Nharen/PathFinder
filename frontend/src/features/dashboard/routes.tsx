import type { RouteObject } from 'react-router-dom';
import type { RouteHandle } from '@/layout/routeHandle';
import { DashboardPage } from './DashboardPage';

/** SPEC §6 screen 1. */
export const routes: RouteObject[] = [
  {
    index: true,
    element: <DashboardPage />,
    handle: { crumb: 'Dashboard' } satisfies RouteHandle,
  },
];

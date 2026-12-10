import { lazy } from 'react';
import type { RouteObject } from 'react-router-dom';
import type { RouteHandle } from '@/layout/routeHandle';

const SettingsPage = lazy(() => import('./SettingsPage'));

export const routes: RouteObject[] = [
  {
    path: 'settings',
    element: <SettingsPage />,
    handle: { crumb: 'Settings' } satisfies RouteHandle,
  },
];

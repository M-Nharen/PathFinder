import { createBrowserRouter } from 'react-router-dom';
import { RouteErrorBoundary } from '@/components/ErrorState';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import { featureRoutes } from '@/features';
import { AppShell } from '@/layout/AppShell';
import type { RouteHandle } from '@/layout/routeHandle';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteErrorBoundary />,
    handle: { crumb: 'Dashboard' } satisfies RouteHandle,
    children: [
      { errorElement: <RouteErrorBoundary />, children: featureRoutes },
      { path: '*', element: <FeaturePlaceholder title="Page not found" description="That page doesn't exist." /> },
    ],
  },
]);

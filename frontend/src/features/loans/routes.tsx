import type { RouteObject } from 'react-router-dom';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import type { RouteHandle } from '@/layout/routeHandle';

/** Workstream D fills this in (SPEC §6 screen 8). */
export const routes: RouteObject[] = [
  {
    path: 'loans',
    element: <FeaturePlaceholder title="Loans" description="People lent to other projects and the capacity lost." owner="D" />,
    handle: { crumb: 'Loans' } satisfies RouteHandle,
  },
];

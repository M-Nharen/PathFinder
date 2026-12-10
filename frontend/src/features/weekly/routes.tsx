import type { RouteObject } from 'react-router-dom';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import type { RouteHandle } from '@/layout/routeHandle';

/** Workstream D fills this in (SPEC §6 screen 9). */
export const routes: RouteObject[] = [
  {
    path: 'weekly',
    element: <FeaturePlaceholder title="Weekly Update" description="Log this week's progress across every active task." owner="D" />,
    handle: { crumb: 'Weekly Update' } satisfies RouteHandle,
  },
];

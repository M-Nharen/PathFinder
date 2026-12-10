import type { RouteObject } from 'react-router-dom';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import type { RouteHandle } from '@/layout/routeHandle';

/** Workstream D fills this in (SPEC §6 screen 7). */
export const routes: RouteObject[] = [
  {
    path: 'leave',
    element: <FeaturePlaceholder title="Leave" description="Team leave calendar, balances and quotas." owner="D" />,
    handle: { crumb: 'Leave' } satisfies RouteHandle,
  },
];

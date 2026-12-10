import type { RouteObject } from 'react-router-dom';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import type { RouteHandle } from '@/layout/routeHandle';

/** Workstream C fills this in (SPEC §6 screen 1). */
export const routes: RouteObject[] = [
  {
    index: true,
    element: <FeaturePlaceholder title="Dashboard" description="Portfolio KPIs, project cards, this week and upcoming leave." owner="C" />,
    handle: { crumb: 'Dashboard' } satisfies RouteHandle,
  },
];

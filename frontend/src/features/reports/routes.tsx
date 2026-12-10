import type { RouteObject } from 'react-router-dom';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import type { RouteHandle } from '@/layout/routeHandle';

/** Workstream E fills this in (SPEC §6 screens 5 and 10). */
export const routes: RouteObject[] = [
  {
    path: 'reports',
    handle: { crumb: 'Reports' } satisfies RouteHandle,
    children: [
      { index: true, element: <FeaturePlaceholder title="Reports" description="Portfolio health, burn-up and variance." owner="E" /> },
      {
        path: 'workload',
        element: <FeaturePlaceholder title="Team workload" description="People × days heatmap of capacity vs load." owner="E" />,
        handle: { crumb: 'Team workload' } satisfies RouteHandle,
      },
      {
        path: ':projectId',
        element: <FeaturePlaceholder title="Project report" description="KPIs, burn-up, phases, people and milestones." owner="E" />,
        handle: { crumb: (p) => `Project #${p.projectId}` } satisfies RouteHandle,
      },
    ],
  },
];

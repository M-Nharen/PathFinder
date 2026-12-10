import type { RouteObject } from 'react-router-dom';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import type { RouteHandle } from '@/layout/routeHandle';

/** Workstream D fills this in (SPEC §6 screen 4). */
export const routes: RouteObject[] = [
  {
    path: 'people',
    handle: { crumb: 'People' } satisfies RouteHandle,
    children: [
      { index: true, element: <FeaturePlaceholder title="People" description="Everyone, their groups, capacity and current work." owner="D" /> },
      {
        path: ':personId/*',
        element: <FeaturePlaceholder title="Person" description="Week · Timeline · Workload · Leave · Loans" owner="D" />,
        handle: { crumb: (p) => `Person #${p.personId}` } satisfies RouteHandle,
      },
    ],
  },
];

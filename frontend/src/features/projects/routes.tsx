import type { RouteObject } from 'react-router-dom';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import type { RouteHandle } from '@/layout/routeHandle';

/** Workstream C fills this in (SPEC §6 screen 2). Project page tabs: plan | timeline | board | report. */
export const routes: RouteObject[] = [
  {
    path: 'projects',
    handle: { crumb: 'Projects' } satisfies RouteHandle,
    children: [
      { index: true, element: <FeaturePlaceholder title="Projects" description="All projects with progress and health." owner="C" /> },
      {
        path: ':projectId/*',
        element: <FeaturePlaceholder title="Project" description="Plan · Timeline · Board · Report" owner="C" />,
        handle: { crumb: (p) => `Project #${p.projectId}` } satisfies RouteHandle,
      },
    ],
  },
];

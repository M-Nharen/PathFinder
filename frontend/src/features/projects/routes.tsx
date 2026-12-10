import type { RouteObject } from 'react-router-dom';
import type { RouteHandle } from '@/layout/routeHandle';
import { ProjectPage } from './ProjectPage';
import { ProjectsPage } from './ProjectsPage';

/**
 * SPEC §6 screens 2–3. Project page tabs live under `/projects/:id/{plan|timeline|board|report}`;
 * `?task=<id>` opens the task drawer on any tab.
 */
export const routes: RouteObject[] = [
  {
    path: 'projects',
    handle: { crumb: 'Projects' } satisfies RouteHandle,
    children: [
      { index: true, element: <ProjectsPage /> },
      {
        path: ':projectId/*',
        element: <ProjectPage />,
        handle: { crumb: (p) => `Project #${p.projectId}` } satisfies RouteHandle,
      },
    ],
  },
];

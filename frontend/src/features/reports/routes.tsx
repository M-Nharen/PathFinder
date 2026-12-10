import type { RouteObject } from 'react-router-dom';
import type { RouteHandle } from '@/layout/routeHandle';
import { PortfolioReportPage } from './PortfolioReport';
import { ProjectReportPage } from './ProjectReport';
import { TeamWorkloadPage } from './workload/TeamWorkload';

/** Workstream E: SPEC §6 screens 5 (team workload) and 10 (reports). */
export const routes: RouteObject[] = [
  {
    path: 'reports',
    handle: { crumb: 'Reports' } satisfies RouteHandle,
    children: [
      { index: true, element: <PortfolioReportPage /> },
      { path: 'workload', element: <TeamWorkloadPage />, handle: { crumb: 'Team workload' } satisfies RouteHandle },
      { path: ':projectId', element: <ProjectReportPage />, handle: { crumb: (p) => `Project #${p.projectId}` } satisfies RouteHandle },
    ],
  },
];

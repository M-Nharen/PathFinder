import type { RouteObject } from 'react-router-dom';
import type { RouteHandle } from '@/layout/routeHandle';
import { LoansPage } from './LoansPage';

/** Workstream D — SPEC §6 screen 8. */
export const routes: RouteObject[] = [
  { path: 'loans', element: <LoansPage />, handle: { crumb: 'Loans' } satisfies RouteHandle },
];

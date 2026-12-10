import type { RouteObject } from 'react-router-dom';
import type { RouteHandle } from '@/layout/routeHandle';
import { PeopleListPage } from './PeopleListPage';
import { PersonPage } from './PersonPage';

/** Workstream D — SPEC §6 screen 4: People list + Person page. */
export const routes: RouteObject[] = [
  {
    path: 'people',
    handle: { crumb: 'People' } satisfies RouteHandle,
    children: [
      { index: true, element: <PeopleListPage /> },
      {
        path: ':personId/*',
        element: <PersonPage />,
        handle: { crumb: (p) => `Person #${p.personId}` } satisfies RouteHandle,
      },
    ],
  },
];

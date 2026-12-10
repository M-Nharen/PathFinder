import type { RouteObject } from 'react-router-dom';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';
import type { RouteHandle } from '@/layout/routeHandle';

/** Workstream D fills this in (SPEC §6 screen 6). */
export const routes: RouteObject[] = [
  {
    path: 'calendars',
    element: <FeaturePlaceholder title="Calendars" description="Calendar groups, holidays, weekly-off days and members." owner="D" />,
    handle: { crumb: 'Calendars' } satisfies RouteHandle,
  },
];

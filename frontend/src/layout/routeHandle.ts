import type { Params } from 'react-router-dom';

/**
 * Put on a route's `handle` to label its breadcrumb. Dynamic pages (project/person
 * names) can override the last crumb at runtime with `useCrumb(label)`.
 */
export interface RouteHandle {
  crumb?: string | ((params: Params<string>) => string);
}

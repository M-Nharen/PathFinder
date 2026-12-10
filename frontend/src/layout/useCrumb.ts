import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useUi } from './uiStore';

/** Replace the current page's breadcrumb label (e.g. with the project's name). */
export function useCrumb(label: string | null | undefined) {
  const { pathname } = useLocation();
  const set = useUi((s) => s.setCrumbOverride);
  useEffect(() => {
    if (!label) return;
    set({ path: pathname, label });
    return () => set(null);
  }, [label, pathname, set]);
}

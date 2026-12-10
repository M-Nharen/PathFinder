import { useCallback } from 'react';
import { useAuthUi, useIsAdmin } from './auth';

export type Action = 'view' | 'edit' | 'create' | 'delete' | 'admin';

/**
 * Permission hook (SPEC §6). Reads are public; every mutation needs the admin
 * session. Usage:
 *   const can = useCan();  if (can('edit')) …
 *   const { can, requireAdmin } = useCan.withPrompt();
 */
export function useCan() {
  const isAdmin = useIsAdmin();
  return useCallback((action: Action = 'edit') => action === 'view' || isAdmin, [isAdmin]);
}

/** Returns a guard that runs `fn` if admin, otherwise opens the unlock modal. */
export function useRequireAdmin() {
  const isAdmin = useIsAdmin();
  const open = useAuthUi((s) => s.openUnlock);
  return useCallback(
    <A extends unknown[]>(fn: (...args: A) => void) =>
      (...args: A) => {
        if (isAdmin) fn(...args);
        else open();
      },
    [isAdmin, open],
  );
}

/** Render children only for admins. */
export function AdminOnly({ children, fallback = null }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  const can = useCan();
  return can('edit') ? children : fallback;
}

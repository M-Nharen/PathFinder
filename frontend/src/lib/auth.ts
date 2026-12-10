import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { authApi, onUnauthorized, qk } from '@/api';

/** UI state for the admin unlock modal. */
export const useAuthUi = create<{ unlockOpen: boolean; openUnlock: () => void; closeUnlock: () => void }>((set) => ({
  unlockOpen: false,
  openUnlock: () => set({ unlockOpen: true }),
  closeUnlock: () => set({ unlockOpen: false }),
}));

export function useMe() {
  return useQuery({ queryKey: qk.me, queryFn: authApi.me, staleTime: 5 * 60_000, retry: false });
}

export function useIsAdmin(): boolean {
  return useMe().data?.is_admin ?? false;
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.login,
    onSuccess: (me) => qc.setQueryData(qk.me, me),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.logout,
    onSettled: () => qc.setQueryData(qk.me, { is_admin: false }),
  });
}

/** Wire 401 responses to admin state (call once at the app root). */
export function installUnauthorizedHandler(qc: ReturnType<typeof useQueryClient>) {
  return onUnauthorized(() => {
    qc.setQueryData(qk.me, { is_admin: false });
  });
}

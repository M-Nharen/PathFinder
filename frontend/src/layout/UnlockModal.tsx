import { AnimatePresence, motion } from 'framer-motion';
import { KeyRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { USE_MOCK } from '@/api';
import { LogoMark } from '@/components/Logo';
import { Button, Checkbox, Input, Modal, toast } from '@/components/ui';
import { useAuthUi, useIsAdmin, useLogin, useLogout } from '@/lib/auth';

/** Admin login ("unlock") — reads are public; this enables edits. */
export function UnlockModal() {
  const { unlockOpen, closeUnlock } = useAuthUi();
  const isAdmin = useIsAdmin();
  const login = useLogin();
  const logout = useLogout();
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);

  useEffect(() => {
    if (unlockOpen) {
      setPassword('');
      setError(null);
    }
  }, [unlockOpen]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    login.mutate(
      { password, remember },
      {
        onSuccess: () => {
          closeUnlock();
          toast.success('Unlocked', { description: 'Admin mode — editing is enabled.' });
        },
        onError: (err) => {
          setError((err as Error).message || 'Incorrect password');
          setShake((s) => s + 1);
        },
      },
    );
  };

  if (isAdmin) {
    return (
      <Modal open={unlockOpen} onClose={closeUnlock} size="sm" title="You're in admin mode" description="Editing is enabled on this device."
        footer={<>
          <Button variant="ghost" onClick={closeUnlock}>Close</Button>
          <Button variant="secondary" onClick={() => logout.mutate(undefined, { onSuccess: () => { closeUnlock(); toast.info('Locked — now in view-only mode'); } })} loading={logout.isPending}>Lock</Button>
        </>}
      />
    );
  }

  return (
    <Modal open={unlockOpen} onClose={closeUnlock} size="sm" hideClose>
      <form onSubmit={submit} className="flex flex-col items-center pb-2 pt-4 text-center">
        <div className="relative mb-4">
          <div className="absolute inset-0 -z-10 rounded-full bg-accent/20 blur-2xl" />
          <LogoMark className="h-14 w-14 text-text" animated />
        </div>
        <h2 className="text-lg font-semibold tracking-tight">Unlock PathFinder</h2>
        <p className="mt-1 text-sm text-muted">Enter the admin password to make changes.</p>
        <AnimatePresence mode="wait">
          <motion.div key={shake} className="mt-5 w-full text-left" animate={shake ? { x: [0, -8, 8, -5, 5, 0] } : {}} transition={{ duration: 0.35 }}>
            <Input
              type="password"
              autoComplete="current-password"
              placeholder="Admin password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(null); }}
              leftIcon={<KeyRound />}
              invalid={!!error}
              data-autofocus
              aria-label="Admin password"
            />
            {error && <p className="mt-1.5 text-xs text-danger" role="alert">{error}</p>}
          </motion.div>
        </AnimatePresence>
        <div className="mt-3 flex w-full items-center justify-between">
          <Checkbox checked={remember} onChange={setRemember} label={<span className="text-xs text-muted">Remember me for 30 days</span>} />
          {USE_MOCK && <span className="text-[0.6875rem] text-muted">mock password: <code className="text-accent">admin</code></span>}
        </div>
        <div className="mt-5 flex w-full gap-2">
          <Button variant="ghost" block onClick={closeUnlock}>Stay view-only</Button>
          <Button variant="primary" type="submit" block loading={login.isPending} disabled={!password}>Unlock</Button>
        </div>
      </form>
    </Modal>
  );
}

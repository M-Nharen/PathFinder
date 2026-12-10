import { useMutation } from '@tanstack/react-query';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { authApi } from '@/api';
import { Button, Card, CardHeader, EmptyState, Field, Input, toast } from '@/components/ui';
import { useAuthUi, useIsAdmin } from '@/lib/auth';

export function SecuritySection() {
  const isAdmin = useIsAdmin();
  const openUnlock = useAuthUi((s) => s.openUnlock);
  const [form, setForm] = useState({ old: '', next: '', confirm: '' });
  const mismatch = form.confirm.length > 0 && form.next !== form.confirm;
  const tooShort = form.next.length > 0 && form.next.length < 8;
  const change = useMutation({
    mutationFn: () => authApi.changePassword({ old: form.old, new: form.next }),
    onSuccess: () => { setForm({ old: '', next: '', confirm: '' }); toast.success('Admin password changed'); },
    onError: (e) => toast.fromError(e),
  });

  if (!isAdmin)
    return (
      <Card>
        <EmptyState
          illustration="search"
          title="Admin only"
          description="Unlock admin mode to change the admin password."
          action={<Button variant="primary" leftIcon={<KeyRound className="h-4 w-4" />} onClick={openUnlock}>Unlock</Button>}
        />
      </Card>
    );

  return (
    <Card>
      <CardHeader title="Admin password" subtitle="Used to unlock editing. Sessions stay signed in for up to 30 days with “remember me”." icon={<ShieldCheck className="h-4 w-4" />} />
      <form
        className="max-w-md space-y-4"
        onSubmit={(e) => { e.preventDefault(); if (!mismatch && !tooShort && form.old && form.next) change.mutate(); }}
      >
        <Field label="Current password" required>
          {(id) => <Input id={id} type="password" autoComplete="current-password" value={form.old} onChange={(e) => setForm({ ...form, old: e.target.value })} />}
        </Field>
        <Field label="New password" required hint="At least 8 characters." error={tooShort ? 'Use at least 8 characters.' : undefined}>
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={form.next} invalid={tooShort} onChange={(e) => setForm({ ...form, next: e.target.value })} />}
        </Field>
        <Field label="Confirm new password" required error={mismatch ? 'Passwords don’t match.' : undefined}>
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={form.confirm} invalid={mismatch} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />}
        </Field>
        <div className="flex justify-end pt-2">
          <Button type="submit" variant="primary" loading={change.isPending} disabled={!form.old || !form.next || mismatch || tooShort}>Change password</Button>
        </div>
        <p className="text-xs text-muted">Forgot it? Stop the app and run <code className="rounded bg-surface-2 px-1 py-0.5 text-text">python run.py --reset-password</code> (see README).</p>
      </form>
    </Card>
  );
}

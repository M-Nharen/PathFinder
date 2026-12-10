import { useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { Button } from './Button';
import { Modal } from './Modal';

interface ConfirmReq {
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (v: boolean) => void;
}
const useConfirmStore = create<{ req: ConfirmReq | null; set: (r: ConfirmReq | null) => void }>((set) => ({ req: null, set: (req) => set({ req }) }));

/** `if (await confirm({ title: 'Delete?' , danger: true })) …` */
export function confirm(opts: Omit<ConfirmReq, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => useConfirmStore.getState().set({ ...opts, resolve }));
}

export function ConfirmHost() {
  const { req, set } = useConfirmStore();
  const [busy] = useState(false);
  const close = (v: boolean) => {
    req?.resolve(v);
    set(null);
  };
  return (
    <Modal
      open={!!req}
      onClose={() => close(false)}
      size="sm"
      title={req?.title}
      description={req?.description}
      footer={
        <>
          <Button variant="ghost" onClick={() => close(false)}>Cancel</Button>
          <Button variant={req?.danger ? 'danger' : 'primary'} loading={busy} onClick={() => close(true)} data-autofocus>
            {req?.confirmLabel ?? 'Confirm'}
          </Button>
        </>
      }
    />
  );
}

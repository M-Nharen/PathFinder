import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';

export interface PopoverProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Element the popover anchors to. */
  anchor: React.RefObject<HTMLElement>;
  children: ReactNode;
  align?: 'start' | 'end' | 'center';
  side?: 'bottom' | 'top';
  className?: string;
  offset?: number;
  matchWidth?: boolean;
}

/** Portal-positioned floating panel; closes on outside click / Escape. */
export function Popover({ open, onOpenChange, anchor, children, align = 'start', side = 'bottom', className, offset = 6, matchWidth }: PopoverProps) {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);

  const place = useCallback(() => {
    const a = anchor.current;
    if (!a) return;
    const r = a.getBoundingClientRect();
    const pw = panel.current?.offsetWidth ?? 0;
    const ph = panel.current?.offsetHeight ?? 0;
    let left = align === 'start' ? r.left : align === 'end' ? r.right - pw : r.left + r.width / 2 - pw / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
    let top = side === 'bottom' ? r.bottom + offset : r.top - ph - offset;
    if (side === 'bottom' && top + ph > window.innerHeight - 8 && r.top - ph - offset > 8) top = r.top - ph - offset;
    setPos({ top, left, width: r.width });
  }, [anchor, align, side, offset]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    const raf = requestAnimationFrame(place);
    return () => cancelAnimationFrame(raf);
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return;
      onOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onOpenChange(false);
        anchor.current?.focus();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, onOpenChange, anchor, place]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panel}
          initial={{ opacity: 0, y: side === 'bottom' ? -4 : 4, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.12 }}
          style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, minWidth: matchWidth ? pos?.width : undefined, zIndex: 70 }}
          className={cn('rounded-xl border border-border bg-surface shadow-pop', className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export interface MenuItem {
  label: ReactNode;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  shortcut?: string;
}

/** Dropdown menu with keyboard navigation. */
export function Menu({ trigger, items, align = 'end' }: { trigger: (props: { ref: React.Ref<any>; onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'menu' }) => ReactNode; items: (MenuItem | 'separator')[]; align?: 'start' | 'end' }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) setTimeout(() => list.current?.querySelector<HTMLElement>('[role=menuitem]:not([disabled])')?.focus(), 20);
  }, [open]);
  const onKey = (e: React.KeyboardEvent) => {
    const els = Array.from(list.current?.querySelectorAll<HTMLElement>('[role=menuitem]:not([disabled])') ?? []);
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
    if (e.key === 'Tab') setOpen(false);
  };
  return (
    <>
      {trigger({ ref: anchor, onClick: () => setOpen((v) => !v), 'aria-expanded': open, 'aria-haspopup': 'menu' })}
      <Popover open={open} onOpenChange={setOpen} anchor={anchor} align={align} className="min-w-[11rem] p-1">
        <div ref={list} role="menu" onKeyDown={onKey}>
          {items.map((it, i) =>
            it === 'separator' ? (
              <div key={i} className="my-1 h-px bg-border/70" role="separator" />
            ) : (
              <button
                key={i}
                role="menuitem"
                type="button"
                disabled={it.disabled}
                onClick={() => { setOpen(false); it.onSelect(); }}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors focus:outline-none disabled:opacity-40',
                  it.danger ? 'text-danger hover:bg-danger/10 focus:bg-danger/10' : 'text-text hover:bg-surface-2 focus:bg-surface-2',
                )}
              >
                {it.icon && <span className="flex text-muted [&>svg]:h-4 [&>svg]:w-4">{it.icon}</span>}
                <span className="flex-1">{it.label}</span>
                {it.shortcut && <span className="pf-kbd">{it.shortcut}</span>}
              </button>
            ),
          )}
        </div>
      </Popover>
    </>
  );
}

import { AnimatePresence, motion } from 'framer-motion';
import { cloneElement, isValidElement, useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';

export interface TooltipProps {
  content: ReactNode;
  children: ReactElement;
  side?: 'top' | 'bottom' | 'left' | 'right';
  delay?: number;
  className?: string;
  disabled?: boolean;
}

export function Tooltip({ content, children, side = 'top', delay = 250, className, disabled }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const timer = useRef<number>();
  const id = useId();

  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(true), delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
  };

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    const map = {
      top: { x: r.left + r.width / 2, y: r.top - 8 },
      bottom: { x: r.left + r.width / 2, y: r.bottom + 8 },
      left: { x: r.left - 8, y: r.top + r.height / 2 },
      right: { x: r.right + 8, y: r.top + r.height / 2 },
    };
    setPos(map[side]);
  }, [open, side]);

  if (!isValidElement(children) || disabled || content == null || content === '') return children;
  const child = children as ReactElement<any>;
  const trigger = cloneElement(child, {
    ref: (el: HTMLElement) => {
      anchor.current = el;
      const r = (child as any).ref;
      if (typeof r === 'function') r(el);
      else if (r) r.current = el;
    },
    onMouseEnter: (e: any) => { show(); child.props.onMouseEnter?.(e); },
    onMouseLeave: (e: any) => { hide(); child.props.onMouseLeave?.(e); },
    onFocus: (e: any) => { show(); child.props.onFocus?.(e); },
    onBlur: (e: any) => { hide(); child.props.onBlur?.(e); },
    'aria-describedby': open ? id : undefined,
  });

  const transform = {
    top: 'translate(-50%, -100%)',
    bottom: 'translate(-50%, 0)',
    left: 'translate(-100%, -50%)',
    right: 'translate(0, -50%)',
  }[side];

  return (
    <>
      {trigger}
      {createPortal(
        <AnimatePresence>
          {open && pos && (
            <div style={{ position: 'fixed', left: pos.x, top: pos.y, transform, zIndex: 80, pointerEvents: 'none' }}>
              <motion.div
                id={id}
                role="tooltip"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.12 }}
                className={cn(
                  'max-w-xs rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-text shadow-pop',
                  className,
                )}
              >
                {content}
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}

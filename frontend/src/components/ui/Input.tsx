import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ leftIcon, rightSlot, invalid, className, ...rest }, ref) {
  if (!leftIcon && !rightSlot)
    return <input ref={ref} className={cn('pf-input', invalid && 'border-danger focus:border-danger focus:ring-danger/25', className)} aria-invalid={invalid || undefined} {...rest} />;
  return (
    <div className={cn('relative flex items-center', className)}>
      {leftIcon && <span className="pointer-events-none absolute left-3 flex text-muted [&>svg]:h-4 [&>svg]:w-4">{leftIcon}</span>}
      <input
        ref={ref}
        className={cn('pf-input', leftIcon && 'pl-9', rightSlot && 'pr-10', invalid && 'border-danger focus:border-danger focus:ring-danger/25')}
        aria-invalid={invalid || undefined}
        {...rest}
      />
      {rightSlot && <span className="absolute right-2 flex items-center text-muted">{rightSlot}</span>}
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(function Textarea(
  { className, invalid, rows = 3, ...rest },
  ref,
) {
  return <textarea ref={ref} rows={rows} className={cn('pf-input h-auto resize-y py-2 leading-relaxed', invalid && 'border-danger', className)} {...rest} />;
});

/** Label + control + hint/error wrapper. Children receive the generated id via render prop or use `htmlFor`. */
export function Field({ label, hint, error, children, className, required, id: idProp }: {
  label?: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode | ((id: string) => ReactNode); className?: string; required?: boolean; id?: string;
}) {
  const gen = useId();
  const id = idProp ?? gen;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-xs font-medium text-muted">
          {label}
          {required && <span className="ml-0.5 text-danger">*</span>}
        </label>
      )}
      {typeof children === 'function' ? children(id) : children}
      {error ? <p className="text-xs text-danger">{error}</p> : hint ? <p className="text-xs text-muted/80">{hint}</p> : null}
    </div>
  );
}

export function Switch({ checked, onChange, label, description, disabled, id }: {
  checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; description?: ReactNode; disabled?: boolean; id?: string;
}) {
  const gen = useId();
  const sid = id ?? gen;
  const btn = (
    <button
      id={sid}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:opacity-50',
        checked ? 'border-accent bg-accent' : 'border-border bg-surface-2',
      )}
    >
      <span className={cn('inline-block h-3.5 w-3.5 rounded-full shadow transition-transform', checked ? 'translate-x-[1.1rem] bg-accent-fg' : 'translate-x-[0.2rem] bg-muted')} />
    </button>
  );
  if (!label) return btn;
  return (
    <div className="flex items-start justify-between gap-4">
      <label htmlFor={sid} className="min-w-0 cursor-pointer">
        <div className="text-sm font-medium text-text">{label}</div>
        {description && <div className="mt-0.5 text-xs text-muted">{description}</div>}
      </label>
      {btn}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, disabled, indeterminate }: {
  checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean; indeterminate?: boolean;
}) {
  return (
    <label className={cn('inline-flex cursor-pointer select-none items-center gap-2 text-sm', disabled && 'cursor-not-allowed opacity-50')}>
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        ref={(el) => { if (el) el.indeterminate = !!indeterminate; }}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        className={cn(
          'flex h-4 w-4 items-center justify-center rounded border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent',
          checked || indeterminate ? 'border-accent bg-accent text-accent-fg' : 'border-border bg-surface-2',
        )}
        aria-hidden
      >
        {indeterminate ? (
          <svg viewBox="0 0 12 12" className="h-3 w-3"><path d="M2.5 6h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        ) : checked ? (
          <svg viewBox="0 0 12 12" className="h-3 w-3"><path d="M2.5 6.2 5 8.5l4.5-5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        ) : null}
      </span>
      {label}
    </label>
  );
}

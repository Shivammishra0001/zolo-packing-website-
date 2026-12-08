import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/format';

type FieldProps = { label: string; error?: string; hint?: ReactNode };

export const inputClass =
  'h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base text-ink outline-none transition-colors placeholder:text-muted focus:border-ink aria-invalid:border-error';

/** Labelled text input with inline error. */
export function TextField({ label, error, hint, className, ...props }: ComponentProps<'input'> & FieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={inputClass}
        {...props}
      />
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-error">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function SelectField({ label, error, className, children, ...props }: ComponentProps<'select'> & FieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
      </label>
      <select id={id} aria-invalid={Boolean(error)} className={cn(inputClass, 'appearance-none')} {...props}>
        {children}
      </select>
      {error && <p className="mt-1.5 text-sm text-error">{error}</p>}
    </div>
  );
}

/** Labelled multi-line input. */
export function TextAreaField({ label, hint, className, ...props }: ComponentProps<'textarea'> & FieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
      </label>
      <textarea id={id} aria-describedby={hint ? `${id}-hint` : undefined} className={cn(inputClass, 'h-auto py-3')} {...props} />
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

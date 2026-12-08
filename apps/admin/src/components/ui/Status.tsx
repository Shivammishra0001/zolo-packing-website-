import type { ReactNode } from 'react';
import { AlertCircle, Inbox } from 'lucide-react';
import { Button } from './Button';

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex justify-center py-16">
      <span className="size-8 animate-spin rounded-full border-3 border-line border-t-accent" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-sm flex-col items-center gap-3 py-16 text-center">
      <AlertCircle className="size-8 text-error" aria-hidden />
      <p className="text-ink">{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-3 py-16 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-surface">
        <Inbox className="size-7 text-muted" aria-hidden />
      </span>
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      {text && <p className="text-sm text-muted">{text}</p>}
      {action}
    </div>
  );
}

/** Inline error under a form or action. */
export function InlineError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-2xl bg-error-surface px-4 py-3 text-sm text-error">
      {message}
    </p>
  );
}

export function SkeletonCard() {
  return (
    <div className="animate-pulse rounded-card bg-surface p-2" aria-hidden>
      <div className="aspect-square rounded-2xl bg-surface-2" />
      <div className="mt-3 h-4 w-3/4 rounded bg-surface-2" />
      <div className="mt-2 mb-2 h-4 w-1/2 rounded bg-surface-2" />
    </div>
  );
}

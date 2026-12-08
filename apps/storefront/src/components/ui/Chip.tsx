import type { ComponentProps } from 'react';
import { cn } from '@/lib/format';

/** Pill toggle for categories and filters. */
export function Chip({ active, className, ...props }: ComponentProps<'button'> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        'inline-flex h-10 shrink-0 items-center rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors',
        active ? 'bg-ink text-page' : 'bg-surface text-ink hover:bg-surface-2',
        className,
      )}
      {...props}
    />
  );
}

import type { ComponentProps } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/format';

type Variant = 'primary' | 'dark' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover',
  dark: 'bg-nav text-on-nav hover:opacity-90',
  secondary: 'bg-surface text-ink border border-line hover:bg-surface-2',
  ghost: 'text-ink hover:bg-surface-2',
  danger: 'bg-surface text-error border border-line hover:bg-error-surface',
};
// 44px minimum touch target from md up.
const sizes: Record<Size, string> = {
  sm: 'h-9 px-4 text-sm',
  md: 'h-11 px-5 text-sm',
  lg: 'h-13 px-6 text-base',
};

type Style = { variant?: Variant; size?: Size; block?: boolean };

const classes = ({ variant = 'primary', size = 'md', block }: Style, className?: string) =>
  cn(
    'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors select-none',
    'disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98]',
    variants[variant],
    sizes[size],
    block && 'w-full',
    className,
  );

export function Button({
  variant,
  size,
  block,
  loading,
  className,
  children,
  disabled,
  ...props
}: ComponentProps<'button'> & Style & { loading?: boolean }) {
  return (
    <button className={classes({ variant, size, block }, className)} disabled={disabled || loading} aria-busy={loading} {...props}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({ variant, size, block, className, ...props }: ComponentProps<typeof Link> & Style) {
  return <Link className={classes({ variant, size, block }, className)} {...props} />;
}

/** Round icon button (header, favourites). Always pass an aria-label. */
export function IconButton({ className, ...props }: ComponentProps<'button'> & { 'aria-label': string }) {
  return (
    <button
      className={cn(
        'relative inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-surface text-ink transition-colors hover:bg-surface-2',
        className,
      )}
      {...props}
    />
  );
}

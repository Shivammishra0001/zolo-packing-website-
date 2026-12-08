import type { ComponentProps } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

type Variant = 'primary' | 'secondary' | 'ghost' | 'eco'
type Size = 'md' | 'lg'

const base =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60'

const variants: Record<Variant, string> = {
  primary: 'bg-brand-500 text-white hover:bg-brand-600',
  secondary: 'border border-ink-200 bg-white text-ink-800 hover:border-ink-300 hover:bg-ink-50',
  ghost: 'text-ink-700 hover:bg-ink-100',
  eco: 'bg-eco-600 text-white hover:bg-eco-700',
}

const sizes: Record<Size, string> = {
  md: 'h-10 px-5 text-sm',
  lg: 'h-12 px-7 text-base',
}

type StyleProps = { variant?: Variant; size?: Size }

function buttonClasses({ variant = 'primary', size = 'md' }: StyleProps = {}, className?: string) {
  return cn(base, variants[variant], sizes[size], className)
}

export function Button({ variant, size, className, ...props }: ComponentProps<'button'> & StyleProps) {
  return <button className={buttonClasses({ variant, size }, className)} {...props} />
}

/** A router link styled as a button. */
export function ButtonLink({ variant, size, className, ...props }: ComponentProps<typeof Link> & StyleProps) {
  return <Link className={buttonClasses({ variant, size }, className)} {...props} />
}

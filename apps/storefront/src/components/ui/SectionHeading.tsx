import { cn } from '@/lib/utils'

type Props = {
  eyebrow?: string
  title: string
  text?: string
  align?: 'left' | 'center'
  className?: string
}

export function SectionHeading({ eyebrow, title, text, align = 'left', className }: Props) {
  return (
    <div className={cn('max-w-2xl', align === 'center' && 'mx-auto text-center', className)}>
      {eyebrow && <p className="text-sm font-semibold tracking-wide text-brand-600 uppercase">{eyebrow}</p>}
      <h2 className="mt-2 text-3xl font-bold tracking-tight text-ink-900 sm:text-4xl">{title}</h2>
      {text && <p className="mt-4 text-lg text-ink-600">{text}</p>}
    </div>
  )
}

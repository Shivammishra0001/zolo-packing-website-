import { Link } from 'react-router-dom'
import logo from '@/assets/images/logo.webp'
import { cn } from '@/lib/utils'

export function Logo({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <Link to="/" className={cn('flex items-center gap-2', className)} aria-label="Zolo Packing home">
      <img src={logo} alt="" width={36} height={36} className="size-9 rounded-md" />
      <span className={cn('text-lg font-extrabold tracking-tight', inverted ? 'text-white' : 'text-ink-900')}>
        Zolo <span className="text-brand-500">Packing</span>
      </span>
    </Link>
  )
}

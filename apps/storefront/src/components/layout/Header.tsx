import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Menu, Phone, X } from 'lucide-react'
import { mainNav } from '@/data/navigation'
import { site } from '@/data/site'
import { cn } from '@/lib/utils'
import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { Logo } from '@/components/ui/Logo'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn('text-sm font-medium transition-colors', isActive ? 'text-brand-600' : 'text-ink-700 hover:text-ink-900')

export function Header() {
  const [open, setOpen] = useState(false)

  return (
    <header className="sticky top-0 z-40 border-b border-ink-100 bg-white/90 backdrop-blur">
      <Container className="flex h-16 items-center justify-between gap-6">
        <Logo />

        <nav aria-label="Main" className="hidden items-center gap-8 lg:flex">
          {mainNav.map((item) => (
            <NavLink key={item.to} to={item.to} className={linkClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden items-center gap-4 lg:flex">
          <a href={site.phoneHref} className="flex items-center gap-2 text-sm font-medium text-ink-700 hover:text-ink-900">
            <Phone className="size-4" aria-hidden />
            {site.phone}
          </a>
          <ButtonLink to="/contact">Get a quote</ButtonLink>
        </div>

        <button
          type="button"
          className="rounded-md p-2 text-ink-700 lg:hidden"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-6" /> : <Menu className="size-6" />}
        </button>
      </Container>

      <AnimatePresence>
        {open && (
          <motion.nav
            id="mobile-menu"
            aria-label="Mobile"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-ink-100 bg-white lg:hidden"
            onClick={(e) => (e.target as HTMLElement).closest('a') && setOpen(false)}
          >
            <Container className="flex flex-col gap-1 py-4">
              {mainNav.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn('rounded-lg px-3 py-3 font-medium', isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-800 hover:bg-ink-50')
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <ButtonLink to="/contact" className="mt-3">
                Get a quote
              </ButtonLink>
            </Container>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  )
}

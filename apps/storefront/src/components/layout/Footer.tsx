import { Link } from 'react-router-dom'
import { Mail, MessageCircle, Phone } from 'lucide-react'
import { footerNav } from '@/data/navigation'
import { site } from '@/data/site'
import { Container } from '@/components/ui/Container'
import { Logo } from '@/components/ui/Logo'

const YEAR = new Date().getFullYear()

export function Footer() {
  return (
    <footer className="bg-ink-900 text-ink-300">
      <Container className="grid gap-10 py-14 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo inverted />
          <p className="mt-4 max-w-sm text-sm">
            Custom and sustainable packaging for Indian businesses, from first order to full scale.
          </p>
          <p className="mt-4 text-sm font-semibold text-brand-400">{site.tagline}</p>
        </div>

        {footerNav.map((group) => (
          <div key={group.title}>
            <h3 className="text-sm font-semibold text-white">{group.title}</h3>
            <ul className="mt-4 space-y-3 text-sm">
              {group.links.map((link) => (
                <li key={link.to + link.label}>
                  <Link to={link.to} className="hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Container>

      <div className="border-t border-ink-800">
        <Container className="flex flex-col gap-4 py-6 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>© {YEAR} {site.name}. All rights reserved.</p>
          <div className="flex flex-wrap gap-5">
            <a href={`mailto:${site.email}`} className="flex items-center gap-2 hover:text-white">
              <Mail className="size-4" aria-hidden /> {site.email}
            </a>
            <a href={site.phoneHref} className="flex items-center gap-2 hover:text-white">
              <Phone className="size-4" aria-hidden /> {site.phone}
            </a>
            <a href={site.whatsappHref} target="_blank" rel="noreferrer" className="flex items-center gap-2 hover:text-white">
              <MessageCircle className="size-4" aria-hidden /> WhatsApp
            </a>
          </div>
        </Container>
      </div>
    </footer>
  )
}

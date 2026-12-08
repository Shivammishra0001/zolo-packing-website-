import { useState, type FormEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Mail, MessageCircle, Phone } from 'lucide-react'
import { site } from '@/data/site'
import { Button } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'

const fieldClass = 'mt-2 w-full rounded-xl border border-ink-200 px-4 py-3 outline-none focus:border-brand-500'

export default function ContactPage() {
  const [params] = useSearchParams()
  const product = params.get('product')
  const [form, setForm] = useState({
    name: '',
    company: '',
    phone: '',
    message: product ? `I'd like a quote for ${product}.` : '',
  })

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })

  // There is no public enquiry endpoint yet, so the form opens WhatsApp with the details filled in.
  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    const text = [
      `Hi Zolo Packing, I'm ${form.name}${form.company ? ` from ${form.company}` : ''}.`,
      form.message,
      `Phone: ${form.phone}`,
    ].join('\n')
    window.open(`${site.whatsappHref}?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
  }

  return (
    <>
      <PageHeader title="Contact us" text="Ask for a quote, a sample or a recycling pickup. We reply within one working day." />

      <Container className="grid gap-12 py-16 lg:grid-cols-3">
        <div className="space-y-4">
          <ContactCard icon={<Phone className="size-5" />} label="Call" value={site.phone} href={site.phoneHref} />
          <ContactCard icon={<MessageCircle className="size-5" />} label="WhatsApp" value={site.phone} href={site.whatsappHref} />
          <ContactCard icon={<Mail className="size-5" />} label="Email" value={site.email} href={`mailto:${site.email}`} />
        </div>

        <form onSubmit={onSubmit} className="space-y-5 rounded-3xl border border-ink-100 p-6 sm:p-8 lg:col-span-2">
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block text-sm font-medium text-ink-700">
              Your name
              <input required value={form.name} onChange={set('name')} autoComplete="name" className={fieldClass} />
            </label>
            <label className="block text-sm font-medium text-ink-700">
              Company (optional)
              <input value={form.company} onChange={set('company')} autoComplete="organization" className={fieldClass} />
            </label>
          </div>
          <label className="block text-sm font-medium text-ink-700">
            Phone
            <input required type="tel" value={form.phone} onChange={set('phone')} autoComplete="tel" className={fieldClass} />
          </label>
          <label className="block text-sm font-medium text-ink-700">
            What do you need?
            <textarea
              required
              rows={5}
              value={form.message}
              onChange={set('message')}
              placeholder="Product, size, quantity, branding…"
              className={fieldClass}
            />
          </label>
          <Button type="submit" size="lg">
            <MessageCircle className="size-5" aria-hidden /> Send on WhatsApp
          </Button>
          <p className="text-sm text-ink-500">This opens WhatsApp with your details filled in, ready to send.</p>
        </form>
      </Container>
    </>
  )
}

function ContactCard({ icon, label, value, href }: { icon: ReactNode; label: string; value: string; href: string }) {
  return (
    <a href={href} className="flex items-center gap-4 rounded-2xl border border-ink-100 p-5 hover:border-brand-300">
      <span className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600" aria-hidden>
        {icon}
      </span>
      <span>
        <span className="block text-sm text-ink-500">{label}</span>
        <span className="font-semibold text-ink-900">{value}</span>
      </span>
    </a>
  )
}

import { site } from '@/data/site'
import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'

type Props = { title?: string; text?: string }

export function CtaBanner({
  title = 'Need packaging in bulk?',
  text = 'Tell us what you are packing and how many. We will reply with options and a quote.',
}: Props) {
  return (
    <section className="bg-brand-500">
      <Container className="flex flex-col items-start justify-between gap-6 py-14 md:flex-row md:items-center">
        <div>
          <h2 className="text-3xl font-bold text-white">{title}</h2>
          <p className="mt-2 max-w-xl text-brand-50">{text}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <ButtonLink to="/contact" size="lg" className="bg-white !text-brand-700 hover:bg-brand-50">
            Request a quote
          </ButtonLink>
          <a
            href={site.whatsappHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-12 items-center rounded-full border border-white/60 px-7 font-semibold text-white hover:bg-white/10"
          >
            Chat on WhatsApp
          </a>
        </div>
      </Container>
    </section>
  )
}

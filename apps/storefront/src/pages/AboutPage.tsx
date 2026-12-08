import { services } from '@/data/pages'
import { site } from '@/data/site'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { Reveal } from '@/components/ui/Reveal'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { CtaBanner } from '@/components/sections/CtaBanner'

export default function AboutPage() {
  return (
    <>
      <PageHeader
        title="About Zolo Packing"
        text="We help Indian businesses pack, brand and grow, with packaging that is easy to order and better for the planet."
      />

      <section className="py-20">
        <Container className="grid gap-12 lg:grid-cols-2">
          <SectionHeading eyebrow="Our promise" title={site.tagline} />
          <div className="space-y-5 text-lg text-ink-600">
            <p>
              <strong className="text-ink-900">Pack Smart.</strong> The right packaging for each product, at a fair
              bulk price, ordered online in minutes.
            </p>
            <p>
              <strong className="text-ink-900">Grow Faster.</strong> Branding, marketing and lead generation support so
              your packaging works as hard as your product.
            </p>
            <p>
              <strong className="text-ink-900">Recycle Better.</strong> A take-back programme that turns used
              packaging into rewards instead of waste.
            </p>
          </div>
        </Container>
      </section>

      <section className="bg-ink-50 py-20">
        <Container>
          <SectionHeading eyebrow="One stop for startups" title="More than packaging" align="center" />
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {services.map(({ icon: Icon, title, text }, i) => (
              <Reveal key={title} delay={(i % 3) * 0.08} className="rounded-2xl bg-white p-6">
                <Icon className="size-8 text-brand-500" aria-hidden />
                <h3 className="mt-4 text-lg font-semibold text-ink-900">{title}</h3>
                <p className="mt-2 text-ink-600">{text}</p>
              </Reveal>
            ))}
          </div>
        </Container>
      </section>

      <CtaBanner />
    </>
  )
}

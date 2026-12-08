import recycleImage from '@/assets/images/recycle.webp'
import { recycleSteps } from '@/data/home'
import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { Reveal } from '@/components/ui/Reveal'
import { SectionHeading } from '@/components/ui/SectionHeading'

export default function SustainabilityPage() {
  return (
    <>
      <section className="bg-eco-900 text-white">
        <Container className="grid items-center gap-10 py-16 lg:grid-cols-2 lg:py-24">
          <div>
            <p className="text-sm font-semibold tracking-wide text-eco-500 uppercase">Sustainability</p>
            <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">Recycle Better.</h1>
            <p className="mt-6 text-lg text-eco-100">
              Packaging should not end up in landfill. Return your used boxes and mailers to Zolo, and we will make
              sure they are recycled. You earn eco rewards toward your next order.
            </p>
            <ButtonLink to="/contact" variant="eco" size="lg" className="mt-8">
              Request a pickup
            </ButtonLink>
          </div>
          <img src={recycleImage} alt="" className="w-full rounded-3xl" />
        </Container>
      </section>

      <section className="py-20">
        <Container>
          <SectionHeading eyebrow="The loop" title="How Zolo recycling works" align="center" />
          <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
            {recycleSteps.map((step, i) => (
              <Reveal key={step.title} delay={i * 0.08}>
                <li className="h-full rounded-2xl border border-eco-100 bg-eco-50/50 p-6 text-center">
                  <img src={step.image} alt="" loading="lazy" className="mx-auto h-28 object-contain" />
                  <p className="mt-4 text-xs font-semibold text-eco-700">STEP {i + 1}</p>
                  <h3 className="mt-1 font-semibold text-ink-900">{step.title}</h3>
                  <p className="mt-2 text-sm text-ink-600">{step.text}</p>
                </li>
              </Reveal>
            ))}
          </ol>
        </Container>
      </section>
    </>
  )
}

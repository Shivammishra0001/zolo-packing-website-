import { Recycle } from 'lucide-react'
import recycleImage from '@/assets/images/recycle.webp'
import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { Reveal } from '@/components/ui/Reveal'

export function SustainabilityBanner() {
  return (
    <section className="py-20">
      <Container>
        <Reveal className="grid overflow-hidden rounded-3xl bg-eco-900 text-white lg:grid-cols-2">
          <div className="p-8 sm:p-12">
            <Recycle className="size-10 text-eco-500" aria-hidden />
            <h2 className="mt-6 text-3xl font-bold sm:text-4xl">Recycle Better.</h2>
            <p className="mt-4 text-lg text-eco-100">
              Send your used packaging back to us. We collect it, recycle it, and reward you with eco credits for
              your next order.
            </p>
            <ButtonLink to="/sustainability" variant="eco" size="lg" className="mt-8">
              How recycling works
            </ButtonLink>
          </div>
          <img src={recycleImage} alt="" loading="lazy" className="h-64 w-full bg-eco-50 object-contain p-6 lg:h-full" />
        </Reveal>
      </Container>
    </section>
  )
}

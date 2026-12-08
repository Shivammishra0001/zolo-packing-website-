import { Link } from 'react-router-dom'
import { packagingTypes } from '@/data/home'
import { Container } from '@/components/ui/Container'
import { Reveal } from '@/components/ui/Reveal'
import { SectionHeading } from '@/components/ui/SectionHeading'

export function PackagingTypes() {
  return (
    <section className="py-20">
      <Container>
        <SectionHeading
          eyebrow="Shop by type"
          title="Packaging for every product"
          text="From shipping cartons to food boxes and branded tape."
        />
        <div className="mt-10 grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-4">
          {packagingTypes.map((type, i) => (
            <Reveal key={type.name} delay={(i % 4) * 0.06}>
              <Link
                to={`/products?q=${encodeURIComponent(type.search)}`}
                className="group block overflow-hidden rounded-2xl border border-ink-100 bg-ink-50 transition-shadow hover:shadow-lg"
              >
                <img
                  src={type.image}
                  alt=""
                  loading="lazy"
                  className="aspect-square w-full object-contain p-6 transition-transform group-hover:scale-105"
                />
                <p className="bg-white px-4 py-3 font-semibold text-ink-900 group-hover:text-brand-600">{type.name}</p>
              </Link>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  )
}

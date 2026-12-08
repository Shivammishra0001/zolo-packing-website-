import { benefits } from '@/data/home'
import { Container } from '@/components/ui/Container'
import { Reveal } from '@/components/ui/Reveal'

export function Benefits() {
  return (
    <section className="border-y border-ink-100 bg-white">
      <Container className="grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-4">
        {benefits.map(({ icon: Icon, title, text }, i) => (
          <Reveal key={title} delay={i * 0.08} className="flex gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Icon className="size-6" aria-hidden />
            </span>
            <div>
              <h3 className="font-semibold text-ink-900">{title}</h3>
              <p className="mt-1 text-sm text-ink-600">{text}</p>
            </div>
          </Reveal>
        ))}
      </Container>
    </section>
  )
}

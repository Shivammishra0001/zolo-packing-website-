import { Check } from 'lucide-react'
import { customOptions, customSteps } from '@/data/pages'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { Reveal } from '@/components/ui/Reveal'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { CtaBanner } from '@/components/sections/CtaBanner'

export default function CustomPackagingPage() {
  return (
    <>
      <PageHeader
        title="Custom packaging"
        text="Packaging made to your size, printed with your brand, in the quantity your business needs."
      />

      <section className="py-20">
        <Container>
          <SectionHeading eyebrow="How it works" title="From brief to doorstep in five steps" />
          <ol className="mt-12 grid gap-6 md:grid-cols-5">
            {customSteps.map(({ icon: Icon, title, text }, i) => (
              <Reveal key={title} delay={i * 0.08}>
                <li className="h-full rounded-2xl border border-ink-100 p-6">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <p className="mt-4 text-xs font-semibold text-ink-400">STEP {i + 1}</p>
                  <h3 className="mt-1 font-semibold text-ink-900">{title}</h3>
                  <p className="mt-2 text-sm text-ink-600">{text}</p>
                </li>
              </Reveal>
            ))}
          </ol>
        </Container>
      </section>

      <section className="bg-ink-50 py-20">
        <Container className="grid gap-10 lg:grid-cols-2">
          <SectionHeading
            eyebrow="What we make"
            title="Custom options"
            text="Tell us what you are packing. We will recommend the material, size and print."
          />
          <ul className="grid gap-3 sm:grid-cols-2">
            {customOptions.map((option) => (
              <li key={option} className="flex items-center gap-3 rounded-xl bg-white p-4 font-medium text-ink-800">
                <Check className="size-5 shrink-0 text-brand-500" aria-hidden />
                {option}
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <CtaBanner title="Start your custom order" text="Share your brief and we will reply with options and a quote." />
    </>
  )
}

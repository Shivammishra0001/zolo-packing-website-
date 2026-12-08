import type { ReactNode } from 'react'
import { Container } from './Container'

/** The title band at the top of every inner page. */
export function PageHeader({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <section className="border-b border-ink-100 bg-ink-50">
      <Container className="py-12 sm:py-16">
        <h1 className="text-4xl font-bold tracking-tight text-ink-900 sm:text-5xl">{title}</h1>
        {text && <p className="mt-4 max-w-2xl text-lg text-ink-600">{text}</p>}
        {children}
      </Container>
    </section>
  )
}

import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'

export default function NotFoundPage() {
  return (
    <Container className="flex flex-col items-center py-32 text-center">
      <p className="text-6xl font-extrabold text-brand-500">404</p>
      <h1 className="mt-4 text-2xl font-bold text-ink-900">Page not found</h1>
      <p className="mt-2 text-ink-600">The page you are looking for has moved or does not exist.</p>
      <ButtonLink to="/" className="mt-8">
        Back to home
      </ButtonLink>
    </Container>
  )
}

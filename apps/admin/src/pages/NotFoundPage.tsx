import { ButtonLink } from '@/components/ui/Button';

export default function NotFoundPage() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-xl font-bold">Page not found</h1>
      <ButtonLink to="/" className="mt-4">Back to dashboard</ButtonLink>
    </div>
  );
}

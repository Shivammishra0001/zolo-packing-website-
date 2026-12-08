import { ButtonLink } from '@/components/ui/Button';
import { Page } from '@/components/ui/Page';
import { EmptyState } from '@/components/ui/Status';

export default function NotFoundPage() {
  return (
    <Page>
      <EmptyState title="Page not found" text="The page you're looking for has moved or doesn't exist." action={<ButtonLink to="/">Go home</ButtonLink>} />
    </Page>
  );
}

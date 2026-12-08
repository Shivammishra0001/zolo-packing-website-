import { Button } from './Button';
import { InlineError } from './Status';

export function LoadMore({ hasMore, loading, error, onClick }: { hasMore: boolean; loading: boolean; error: string | null; onClick: () => void }) {
  if (!hasMore && !error) return null;
  return (
    <div className="mt-4 flex flex-col items-center gap-2">
      <InlineError message={error} />
      {hasMore && (
        <Button variant="secondary" onClick={onClick} loading={loading}>
          Load more
        </Button>
      )}
    </div>
  );
}

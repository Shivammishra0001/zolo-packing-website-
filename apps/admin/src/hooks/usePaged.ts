import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import type { Page } from '@/lib/types';
import { useQuery } from './useQuery';

/** First page via useQuery, then "Load more" with the API's cursor. Extra pages reset when the path changes. */
export function usePaged<T>(path: string) {
  const first = useQuery<Page<T>>(path);
  const [extra, setExtra] = useState<{ path: string; items: T[]; cursor: string | null }>({ path: '', items: [], cursor: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const mine = extra.path === path ? extra : null;
  const cursor = mine ? mine.cursor : (first.data?.nextCursor ?? null);

  const loadMore = async () => {
    if (!cursor) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const sep = path.includes('?') ? '&' : '?';
      const page = await api.get<Page<T>>(`${path}${sep}cursor=${encodeURIComponent(cursor)}`);
      setExtra({ path, items: [...(mine?.items ?? []), ...page.items], cursor: page.nextCursor });
    } catch (e) {
      setMoreError(errorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  };

  return {
    ...first,
    items: [...(first.data?.items ?? []), ...(mine?.items ?? [])],
    hasMore: Boolean(cursor),
    loadMore,
    loadingMore,
    moreError,
  };
}

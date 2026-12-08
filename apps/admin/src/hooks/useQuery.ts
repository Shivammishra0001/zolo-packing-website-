import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';

type Result<T> = { key: string; data: T; error: null } | { key: string; data: null; error: string };

/**
 * GET a path and track loading / success / error. Pass null to skip.
 * A failed request is an error state, never an empty list.
 */
export function useQuery<T>(path: string | null) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<Result<T> | null>(null);
  const key = `${version}:${path}`;

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api
      .get<T>(path, controller.signal)
      .then((data) => setResult({ key, data, error: null }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ key, data: null, error: errorMessage(error) });
      });
    return () => controller.abort();
  }, [path, key]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  /** Replace the data locally after a mutation that returned the new value. */
  const setData = useCallback((data: T) => setResult({ key, data, error: null }), [key]);

  if (!path) return { status: 'idle', data: null, error: null, reload, setData } as const;
  if (!result || result.key !== key) {
    // Keep showing the previous data while reloading the same path.
    return { status: 'loading', data: result?.data ?? null, error: null, reload, setData } as const;
  }
  if (result.error !== null) return { status: 'error', data: null, error: result.error, reload, setData } as const;
  return { status: 'success', data: result.data as T, error: null, reload, setData } as const;
}

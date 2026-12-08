import { useEffect, useState } from 'react'
import { apiGet } from '@/lib/api'

type Result<T> = { key: string; data: T; error: null } | { key: string; data: null; error: string }

/**
 * Fetch a GET endpoint and track loading / success / error.
 * A failed request is reported as an error, never as an empty list.
 * Pass null to skip the request.
 */
export function useApi<T>(path: string | null) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result<T> | null>(null)
  const key = `${attempt}:${path}`

  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    apiGet<T>(path, controller.signal)
      .then((data) => setResult({ key, data, error: null }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setResult({ key, data: null, error: error instanceof Error ? error.message : 'Something went wrong.' })
      })
    return () => controller.abort()
  }, [path, key])

  const retry = () => setAttempt((n) => n + 1)

  // A result for an older path or attempt is stale: show loading until the new one lands.
  if (!result || result.key !== key) return { status: 'loading', data: null, error: null, retry } as const
  if (result.error !== null) return { status: 'error', data: null, error: result.error, retry } as const
  return { status: 'success', data: result.data as T, error: null, retry } as const
}

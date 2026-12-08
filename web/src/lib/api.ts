// Thin client for the existing Zolo API (server/ in the repo root).
// Every response is shaped { success: true, data } or { success: false, error }.

const API_BASE = (import.meta.env.VITE_API_BASE_URL?.trim() || '/api/v1').replace(/\/+$/, '')

export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, { signal, headers: { Accept: 'application/json' } })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0)
  }

  const body = await res.json().catch(() => null)
  if (!res.ok || !body?.success) {
    const message = body?.error?.message ?? body?.message ?? `Request failed (${res.status})`
    throw new ApiError(message, res.status)
  }
  return body.data as T
}

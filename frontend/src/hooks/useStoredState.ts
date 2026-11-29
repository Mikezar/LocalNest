import { useEffect, useState } from 'react'

function read<T>(key: string, fallback: T, isValid: (value: unknown) => value is T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    const parsed: unknown = JSON.parse(raw)
    return isValid(parsed) ? parsed : fallback
  } catch {
    return fallback
  }
}

/**
 * `useState` that survives a page reload. Values that fail `isValid` (old formats, hand
 * edits) fall back to `fallback`; storage errors are ignored, the state just isn't kept.
 */
export function useStoredState<T>(
  key: string,
  fallback: T,
  isValid: (value: unknown) => value is T,
) {
  const [value, setValue] = useState<T>(() => read(key, fallback, isValid))

  useEffect(() => {
    try {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // Storage blocked (private mode, policy): nothing to do.
    }
  }, [key, value])

  return [value, setValue] as const
}

export const isString = (value: unknown): value is string => typeof value === 'string'

export const isStringOrNull = (value: unknown): value is string | null =>
  value === null || typeof value === 'string'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppError, Result } from '@/utils/result'

export type AsyncState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'empty' }
  | { status: 'error'; error: AppError }

const defaultIsEmpty = (data: unknown): boolean => data === null || (Array.isArray(data) && data.length === 0)

export interface UseAsyncOptions<T> {
  isEmpty?: (data: T) => boolean
}

export function useAsync<A extends unknown[], T>(
  task: (...args: A) => Promise<Result<T>>,
  { isEmpty = defaultIsEmpty }: UseAsyncOptions<T> = {}
) {
  const [state, setState] = useState<AsyncState<T>>({ status: 'idle' })
  const running = useRef(false)
  const mounted = useRef(true)
  const latest = useRef({ task, isEmpty })
  latest.current = { task, isEmpty }

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const run = useCallback(async (...args: A): Promise<Result<T> | null> => {
    if (running.current) return null
    running.current = true
    setState({ status: 'loading' })
    try {
      const res = await latest.current.task(...args)
      if (!mounted.current) return null
      if (!res.ok) setState({ status: 'error', error: res.error })
      else setState(latest.current.isEmpty(res.value) ? { status: 'empty' } : { status: 'success', data: res.value })
      return res
    } finally {
      running.current = false
    }
  }, [])

  const reset = useCallback(() => setState({ status: 'idle' }), [])

  return { state, run, reset, loading: state.status === 'loading' }
}

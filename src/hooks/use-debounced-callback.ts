import { useEffect, useMemo, useRef } from 'react'

export interface DebouncedFn<A extends unknown[]> {
  (...args: A): void
  cancel(): void
}

/** 防抖：停止调用 delayMs 后执行最后一次；组件卸载时自动取消。返回的函数引用稳定 */
export function useDebouncedCallback<A extends unknown[]>(fn: (...args: A) => void, delayMs: number): DebouncedFn<A> {
  const latest = useRef(fn)
  latest.current = fn
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const debounced = useMemo(() => {
    const cancel = () => {
      if (timer.current !== null) clearTimeout(timer.current)
      timer.current = null
    }
    const call = (...args: A) => {
      cancel()
      timer.current = setTimeout(() => {
        timer.current = null
        latest.current(...args)
      }, delayMs)
    }
    return Object.assign(call, { cancel })
  }, [delayMs])

  useEffect(() => debounced.cancel, [debounced])
  return debounced
}

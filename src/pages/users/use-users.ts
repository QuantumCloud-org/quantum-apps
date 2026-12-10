import { useCallback, useEffect, useRef, useState } from 'react'
import { useAsync } from '@/hooks/use-async'
import { http, navigation } from '@/platform'
import { listUsers, type UserPage } from '@/services/user-api'

const PAGE_SIZE = 20
const PULL_DISTANCE = 64

function usePullToRefresh(refresh: () => void) {
  const start = useRef<number>()
  // Taro H5 ScrollView emits scroll events but does not implement the mini-program refresher props.
  const nativeRefresh = typeof document === 'undefined'
  return {
    nativeRefresh,
    onTouchStart: nativeRefresh
      ? undefined
      : (event: unknown) => {
          const { touches, currentTarget } = event as TouchEvent
          start.current =
            currentTarget instanceof Element && currentTarget.scrollTop <= 0 ? touches[0]?.clientY : undefined
        },
    onTouchEnd: nativeRefresh
      ? undefined
      : (event: unknown) => {
          const end = (event as TouchEvent).changedTouches[0]?.clientY
          if (start.current !== undefined && end !== undefined && end - start.current >= PULL_DISTANCE) refresh()
          start.current = undefined
        }
  }
}

export function useUsers() {
  const [page, setPage] = useState<UserPage>()
  const requestPage = useRef(1)
  const { run, state, loading } = useAsync((pageNum: number) => {
    requestPage.current = pageNum
    return listUsers(http, { pageNum, pageSize: PAGE_SIZE })
  })
  const load = useCallback(
    async (pageNum: number) => {
      const result = await run(pageNum)
      if (result?.ok) {
        setPage((previous) => ({
          ...result.value,
          records: pageNum === 1 ? result.value.records : [...(previous?.records ?? []), ...result.value.records]
        }))
      }
    },
    [run]
  )
  const refresh = useCallback(() => void load(1), [load])

  useEffect(refresh, [refresh])

  const hasMore = page !== undefined && page.pageNum < page.pages
  return {
    ...usePullToRefresh(refresh),
    records: page?.records ?? [],
    error: state.status === 'error' ? state.error : undefined,
    loading: state.status === 'idle' || loading,
    refreshing: loading && requestPage.current === 1,
    hasMore,
    refresh,
    more: () => {
      if (hasMore && !loading && state.status !== 'error') void load(page.pageNum + 1)
    },
    retry: () => void load(requestPage.current),
    back: () => void navigation.back()
  }
}

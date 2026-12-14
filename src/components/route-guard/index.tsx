import { useLayoutEffect, type ComponentType } from 'react'
import { releaseLoginShell } from '@/config/login-shell'
import type { PageKey } from '@/config/routes'
import { useRouteGuard } from '@/hooks/use-route-guard'
import { navigation } from '@/platform'
import { ErrorBoundary } from '../error-boundary'
import { Page } from '../ui/page'
import { ResultView } from '../ui/result'
import { Spinner } from '../ui/spinner'

function ReleaseLoginShell() {
  useLayoutEffect(releaseLoginShell, [])
  return null
}

export function guardPage(page: PageKey, Content: ComponentType) {
  function GuardedPage() {
    const { allowed, forbidden, error, retry, title } = useRouteGuard(page)
    const failed = forbidden || Boolean(error && error.code !== 'unauthenticated')
    useLayoutEffect(() => {
      if (failed) releaseLoginShell()
    }, [failed])
    if (allowed)
      return (
        <>
          <Content />
          {page === 'login' && <ReleaseLoginShell />}
        </>
      )
    return (
      <Page title={title}>
        {forbidden || error?.code === 'forbidden' ? (
          <ResultView
            kind='forbidden'
            action={{ label: '返回首页', onClick: () => void navigation.relaunch('home') }}
          />
        ) : error && error.code !== 'unauthenticated' ? (
          <ResultView kind='error' message={error.message} action={{ label: '重试', onClick: () => void retry() }} />
        ) : (
          <Spinner />
        )}
      </Page>
    )
  }
  return function SafePage() {
    return (
      <ErrorBoundary>
        <GuardedPage />
      </ErrorBoundary>
    )
  }
}

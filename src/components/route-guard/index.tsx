import type { ComponentType } from 'react'
import type { PageKey } from '@/config/routes'
import { useRouteGuard } from '@/hooks/use-route-guard'
import { navigation } from '@/platform'
import { Page } from '../ui/page'
import { ResultView } from '../ui/result'
import { Spinner } from '../ui/spinner'

export function guardPage(page: PageKey, Content: ComponentType) {
  return function GuardedPage() {
    const { allowed, forbidden, error, retry, title } = useRouteGuard(page)
    if (allowed) return <Content />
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
}

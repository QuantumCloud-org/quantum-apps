import { ScrollView, View } from '@tarojs/components'
import { guardPage } from '@/components/route-guard'
import { Button } from '@/components/ui/button'
import { List, ListRow } from '@/components/ui/list'
import { Page } from '@/components/ui/page'
import { ResultView } from '@/components/ui/result'
import { Spinner } from '@/components/ui/spinner'
import { PAGES } from '@/config/routes'
import styles from './index.module.scss'
import { useUsers } from './use-users'

function UsersContent({ list }: { list: ReturnType<typeof useUsers> }) {
  return (
    <View className='grid gap-4'>
      {list.records.length > 0 && (
        <List>
          {list.records.map((user) => (
            <ListRow
              key={user.id}
              label={user.nickname || user.username}
              value={user.nickname ? user.username : undefined}
            />
          ))}
        </List>
      )}
      {list.loading && <Spinner />}
      {list.error && (
        <ResultView kind='error' message={list.error.message} action={{ label: '重试', onClick: list.retry }} />
      )}
      {!list.loading && !list.error && list.records.length === 0 && (
        <ResultView kind='empty' action={{ label: '刷新', onClick: list.refresh }} />
      )}
      {list.records.length > 0 && (
        <View className={styles.actions}>
          <Button variant='secondary' disabled={list.loading} onClick={list.refresh}>
            刷新
          </Button>
          {list.hasMore && !list.error && (
            <Button variant='secondary' loading={list.loading} onClick={list.more}>
              加载更多
            </Button>
          )}
        </View>
      )}
    </View>
  )
}

function UsersPage() {
  const list = useUsers()
  const forbidden = list.error?.code === 'forbidden'
  return (
    <Page
      title={PAGES.users.title}
      onBack={list.back}
      scroll={
        forbidden
          ? undefined
          : (content) => (
              <ScrollView
                className={styles.scroll}
                scrollY
                refresherEnabled={list.nativeRefresh}
                refresherTriggered={list.nativeRefresh && list.refreshing}
                onRefresherRefresh={list.nativeRefresh ? list.refresh : undefined}
                onScrollToLower={list.more}
                onTouchStart={list.onTouchStart}
                onTouchEnd={list.onTouchEnd}
              >
                {content}
              </ScrollView>
            )
      }
    >
      {forbidden ? (
        <ResultView kind='forbidden' action={{ label: '返回', onClick: list.back }} />
      ) : (
        <UsersContent list={list} />
      )}
    </Page>
  )
}

export default guardPage('users', UsersPage)

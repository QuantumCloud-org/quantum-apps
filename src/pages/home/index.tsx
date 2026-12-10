import { View } from '@tarojs/components'
import { guardPage } from '@/components/route-guard'
import { Button } from '@/components/ui/button'
import { List, ListRow } from '@/components/ui/list'
import { Page } from '@/components/ui/page'
import { ResultView } from '@/components/ui/result'
import { PAGES } from '@/config/routes'
import styles from './index.module.scss'
import { useHome } from './use-home'

function HomePage() {
  const home = useHome()
  if (home.forbidden)
    return (
      <Page title={PAGES.home.title}>
        <ResultView kind='forbidden' action={{ label: '返回', onClick: home.dismissError }} />
      </Page>
    )
  return (
    <Page title={`你好，${home.name}`}>
      <View className='grid gap-4'>
        {home.showUsers && (
          <View className={styles.grid}>
            <Button variant='secondary' className={styles.entry} onClick={home.openUsers}>
              {PAGES.users.title}
            </Button>
          </View>
        )}
        <List title='账号'>
          <ListRow label={PAGES.changePassword.title} arrow onClick={home.openPassword} />
        </List>
        <Button variant='danger' loading={home.loading} onClick={home.logout}>
          {home.loading ? '正在退出…' : '退出登录'}
        </Button>
      </View>
    </Page>
  )
}

export default guardPage('home', HomePage)

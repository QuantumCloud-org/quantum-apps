import { View } from '@tarojs/components'
import { Button } from '../button'
import styles from './index.module.scss'

export function NavBar({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View className={styles.bar} role='navigation' aria-label={title}>
      <Button variant='secondary' size='compact' onClick={onBack}>
        返回
      </Button>
    </View>
  )
}

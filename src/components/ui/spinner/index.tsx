import { Text, View } from '@tarojs/components'
import styles from './index.module.scss'

export function Spinner({ label = '加载中' }: { label?: string }) {
  return (
    <View className={styles.status} role='status'>
      <View className={styles.spinner} aria-hidden='true' />
      <Text>{label}</Text>
    </View>
  )
}

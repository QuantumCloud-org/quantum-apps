import { Text, View } from '@tarojs/components'
import { Button } from '../button'
import styles from './index.module.scss'

const titles = { forbidden: '无权访问', empty: '暂无数据', error: '加载失败' }

interface ResultProps {
  kind: keyof typeof titles
  message?: string
  action?: { label: string; onClick: () => void }
}

export function ResultView({ kind, message, action }: ResultProps) {
  return (
    <View className={styles.result} role={kind === 'empty' ? 'status' : 'alert'}>
      <Text className={styles.title}>{titles[kind]}</Text>
      {message && <Text className={styles.message}>{message}</Text>}
      {action && (
        <Button variant='secondary' onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </View>
  )
}

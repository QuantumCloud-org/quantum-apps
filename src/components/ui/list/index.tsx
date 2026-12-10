import { Text, View } from '@tarojs/components'
import type { PropsWithChildren } from 'react'
import { Button } from '../button'
import styles from './index.module.scss'

export function List({ title, children }: PropsWithChildren<{ title?: string }>) {
  return (
    <View className={styles.group}>
      {title && <Text className={styles.title}>{title}</Text>}
      <View className={styles.items}>{children}</View>
    </View>
  )
}

interface ListRowProps {
  label: string
  value?: string
  arrow?: boolean
  onClick?: () => void
}

export function ListRow({ label, value, arrow, onClick }: ListRowProps) {
  const content = (
    <>
      <Text>{label}</Text>
      {value && <Text className={styles.value}>{value}</Text>}
      {arrow && <View className={styles.chevron} aria-hidden='true' />}
    </>
  )
  return onClick ? (
    <Button variant='secondary' className={styles.row} onClick={onClick}>
      {content}
    </Button>
  ) : (
    <View className={styles.row}>{content}</View>
  )
}

import { View } from '@tarojs/components'
import type { PropsWithChildren, ReactNode } from 'react'
import { NavBar } from '../nav-bar'
import styles from './index.module.scss'

type PageProps = PropsWithChildren<{
  title: string
  onBack?: () => void
  scroll?: (content: ReactNode) => ReactNode
}>

export function Page({ title, onBack, children, scroll }: PageProps) {
  const content = (
    <View className={styles.content}>
      {onBack && <NavBar title={title} onBack={onBack} />}
      <View className={styles.title} role='heading' aria-level={1}>
        {title}
      </View>
      {children}
    </View>
  )
  return (
    <View role='main' className={styles.frame}>
      {scroll ? scroll(content) : <View className={styles.scroll}>{content}</View>}
    </View>
  )
}

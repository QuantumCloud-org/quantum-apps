import { cva } from 'class-variance-authority'
import styles from './index.module.scss'

export const buttonStyles = cva(styles.button, {
  variants: {
    variant: {
      primary: styles.primary,
      secondary: styles.secondary,
      danger: styles.danger
    },
    size: { default: styles.standard, compact: styles.compact }
  },
  defaultVariants: { variant: 'primary', size: 'default' }
})

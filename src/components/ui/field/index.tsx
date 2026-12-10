import { Input, Text, View } from '@tarojs/components'
import type { ReactNode } from 'react'
import styles from './index.module.scss'

interface FieldProps {
  id: string
  label: string
  value: string
  placeholder?: string
  onChange: (value: string) => void
  onConfirm?: () => void
  password?: boolean
  disabled?: boolean
  maxLength?: number
  autoComplete?: string
  error?: string
  action?: ReactNode
}

export function Field({
  id,
  label,
  value,
  placeholder,
  onChange,
  onConfirm,
  password,
  disabled,
  maxLength,
  autoComplete,
  error,
  action
}: FieldProps) {
  const errorId = error ? `${id}-error` : undefined
  const miniProps = { onConfirm, ariaLabel: label, placeholderClass: styles.placeholder }
  const webProps = {
    autoComplete,
    onChange: () => undefined,
    onKeyDown: (event: { key: string }) => {
      if (event.key === 'Enter') onConfirm?.()
    }
  }
  return (
    <View className={styles.field}>
      <Text id={`${id}-label`} className={styles.label}>
        {label}
      </Text>
      <View className={styles.controls}>
        <Input
          id={id}
          className={styles.input}
          {...(typeof document === 'undefined' ? miniProps : webProps)}
          aria-labelledby={`${id}-label`}
          aria-invalid={Boolean(error)}
          aria-describedby={errorId}
          value={value}
          placeholder={placeholder}
          password={password}
          maxlength={maxLength}
          disabled={disabled}
          onInput={(event) => onChange(event.detail.value)}
        />
        {action}
      </View>
      {error && (
        <View id={errorId} role='alert' className={styles.error}>
          {error}
        </View>
      )}
    </View>
  )
}

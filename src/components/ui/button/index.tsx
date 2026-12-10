import { Button as TaroButton } from '@tarojs/components'
import type { VariantProps } from 'class-variance-authority'
import type { KeyboardEvent, PropsWithChildren } from 'react'
import { buttonStyles } from './styles'

type ButtonProps = PropsWithChildren<
  VariantProps<typeof buttonStyles> & {
    onClick?: () => void
    loading?: boolean
    disabled?: boolean
    label?: string
    className?: string
  }
>

export function Button({ children, variant, size, disabled, loading, onClick, className, label }: ButtonProps) {
  const blocked = Boolean(disabled || loading)
  function onKeyDown(event: KeyboardEvent) {
    if (!blocked && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault()
      onClick?.()
    }
  }
  const interaction = { role: 'button', tabIndex: blocked ? -1 : 0, onKeyDown }
  return (
    <TaroButton
      {...interaction}
      className={buttonStyles({ variant, size, className })}
      aria-label={label}
      aria-busy={loading}
      aria-disabled={blocked}
      disabled={blocked}
      onClick={blocked ? undefined : onClick}
    >
      {children}
    </TaroButton>
  )
}

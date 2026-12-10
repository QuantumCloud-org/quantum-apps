import { useCallback } from 'react'
import { hasPermission, hasRole } from '@/platform'
import { useAuth } from './use-auth'

export function usePermission() {
  const { user } = useAuth()
  return {
    hasPermission: useCallback((permission: string) => hasPermission(user, permission), [user]),
    hasRole: useCallback((role: string) => hasRole(user, role), [user])
  }
}

import { PAGES } from '@/config/routes'
import { useAsync } from '@/hooks/use-async'
import { useAuth } from '@/hooks/use-auth'
import { usePermission } from '@/hooks/use-permission'
import { auth, navigation, showError } from '@/platform'

export function useHome() {
  const { user } = useAuth()
  const permission = usePermission()
  const { run: logout, loading, state, reset } = useAsync(auth.logout)
  async function submitLogout() {
    const result = await logout()
    if (result && !result.ok && result.error.code !== 'forbidden') showError(result.error)
  }
  return {
    name: user?.nickname || user?.username,
    showUsers: permission.hasPermission(PAGES.users.access.permission),
    loading,
    forbidden: state.status === 'error' && state.error.code === 'forbidden',
    dismissError: reset,
    openUsers: () => void navigation.to('users'),
    openPassword: () => void navigation.to('changePassword'),
    logout: () => void submitLogout()
  }
}

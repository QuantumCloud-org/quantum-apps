import { PAGES, type PageKey } from '@/config/routes'
import type { AuthState } from '@/services/auth'
import { hasPermission } from '@/services/permission'

type RouteSession = Pick<AuthState, 'phase' | 'pwdResetRequired' | 'user'>

/** Resolve a route before its content or business requests can mount. */
export function decideRoute(page: PageKey, { phase, pwdResetRequired, user }: RouteSession) {
  const { access } = PAGES[page]
  if (phase === 'initial') return 'pending'
  if (phase !== 'active') return access === 'public' ? 'allow' : 'login'
  if (pwdResetRequired) return page === 'changePassword' ? 'allow' : 'changePassword'
  if (access === 'public') return 'home'
  if (!user) return 'pending'
  if (typeof access === 'object' && !hasPermission(user, access.permission)) return 'forbidden'
  return 'allow'
}

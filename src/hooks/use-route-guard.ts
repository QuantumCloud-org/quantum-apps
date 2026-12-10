import { useRouter } from '@tarojs/taro'
import { useEffect, useRef } from 'react'
import { PAGES, type PageKey } from '@/config/routes'
import { auth, decideRoute, navigation } from '@/platform'
import { useAsync } from './use-async'
import { useAuth } from './use-auth'

export function useRouteGuard(page: PageKey) {
  const session = useAuth()
  const { phase } = session
  const { params } = useRouter()
  const decision = decideRoute(page, session)
  const sawGuest = useRef(false)
  const sawActive = useRef(false)
  const { run: retry, state } = useAsync(auth.restore)
  const redirect = page === 'login' ? params.redirect : navigation.currentTarget(page, params)
  const error = state.status === 'error' ? state.error : undefined
  const signedOut = phase === 'signedOut'
  const guest = signedOut || phase === 'expired'
  const active = phase === 'active'

  useEffect(() => {
    if (decision === 'pending') void retry()
  }, [decision, retry])

  useEffect(() => {
    if (guest) sawGuest.current = true
    if (active) sawActive.current = true
    if (!navigation.isCurrent(page)) return
    // An explicit logout or completed password change starts a new session at home.
    const signedOutRedirect = signedOut && sawActive.current ? undefined : redirect
    if (decision === 'login') void navigation.relaunch('login', { redirect: signedOutRedirect })
    if (decision === 'home') void navigation.afterLogin(sawGuest.current ? redirect : undefined)
    if (decision === 'changePassword') void navigation.relaunch('changePassword')
  }, [active, decision, guest, page, redirect, signedOut])

  return { allowed: decision === 'allow', forbidden: decision === 'forbidden', error, retry, title: PAGES[page].title }
}

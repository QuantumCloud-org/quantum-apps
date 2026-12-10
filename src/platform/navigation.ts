import Taro from '@tarojs/taro'
import { PAGES, type PageKey } from '@/config/routes'
import { appendQuery, parseQuery, type QueryInput } from '@/utils/url'
import { createLogger } from './logger'

import { toast } from './feedback'
import { decideRoute } from './route-access'
import { auth } from './session'

export type { PageKey } from '@/config/routes'

const log = createLogger('navigation')
export type ProtectedPage = Exclude<PageKey, 'login'>

const HOME: PageKey = 'home'
const urlOf = (page: PageKey, query?: QueryInput) => (query ? appendQuery(PAGES[page].url, query) : PAGES[page].url)

/** 跳转失败（页面栈满、路由不存在）只记日志并返回 false，不抛到点击回调里 */
async function attempt(action: string, run: () => Promise<unknown>): Promise<boolean> {
  try {
    await run()
    return true
  } catch (e) {
    log.warn(`${action} 失败`, e)
    return false
  }
}

function afterLogin(redirect?: string): string {
  if (!redirect) return urlOf(HOME)
  try {
    // H5 的 Taro 路由参数仍保留百分号编码。
    const target = redirect.startsWith('/') ? redirect : decodeURIComponent(redirect)
    const [path, ...query] = target.split('?')
    const page = Object.entries(PAGES).find(([key, route]) => key !== 'login' && route.url === path)
    if (page) return urlOf(page[0] as ProtectedPage, parseQuery(query.join('?')))
  } catch {
    // 损坏的外部链接回首页。
  }
  return urlOf(HOME)
}

function currentTarget(page: ProtectedPage, params: Readonly<Record<string, unknown>>): string {
  const search = Object.entries(params)
    .filter(([key]) => key !== 'stamp' && key !== '$taroTimestamp')
    .flatMap(([key, value]) => (Array.isArray(value) ? value : [value]).map((item) => `${key}=${String(item ?? '')}`))
    .join('&')
  try {
    return urlOf(page, parseQuery(search))
  } catch {
    return urlOf(page)
  }
}

/** 类型化导航：只能跳到 PAGES 里登记的页面 */
export const navigation = {
  currentTarget,
  isCurrent(page: PageKey) {
    const pages = Taro.getCurrentPages()
    const current = pages[pages.length - 1]
    return current?.route?.replace(/^\//, '') === PAGES[page].path
  },
  afterLogin: (redirect?: string) => attempt('reLaunch', () => Taro.reLaunch({ url: afterLogin(redirect) })),
  async to(page: PageKey, query?: QueryInput) {
    const state = auth.store.get()
    let decision = decideRoute(page, state)
    if (decision === 'pending') {
      const restored = await auth.restore()
      decision = decideRoute(page, auth.store.get())
      if (decision === 'pending' && !restored.ok) {
        toast(restored.error.message)
        return false
      }
    }
    if (decision === 'forbidden') {
      toast('没有权限访问此页面')
      return false
    }
    if (decision === 'login') return navigation.relaunch('login', { redirect: urlOf(page, query) })
    if (decision === 'changePassword' || decision === 'home') return navigation.relaunch(decision)
    return attempt('navigateTo', () => Taro.navigateTo({ url: urlOf(page, query) }))
  },
  redirect: (page: PageKey, query?: QueryInput) =>
    attempt('redirectTo', () => Taro.redirectTo({ url: urlOf(page, query) })),
  /** 清空页面栈后打开，用于登录 / 退出登录后 */
  relaunch: (page: PageKey, query?: QueryInput) =>
    attempt('reLaunch', () => Taro.reLaunch({ url: urlOf(page, query) })),
  /** 返回上一页；没有上一页（H5 直接打开深链接）时回首页 */
  back: () =>
    Taro.getCurrentPages().length > 1
      ? attempt('navigateBack', () => Taro.navigateBack())
      : attempt('reLaunch', () => Taro.reLaunch({ url: PAGES[HOME].url }))
} as const

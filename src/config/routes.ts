type Access = 'public' | 'user' | { permission: string }

const page = <P extends string, A extends Access>(path: P, title: string, access: A) => ({
  path,
  url: `/${path}` as const,
  title,
  access
})

export const PAGES = {
  home: page('pages/home/index', '首页', 'user'),
  login: page('pages/login/index', '登录', 'public'),
  changePassword: page('pages/change-password/index', '修改密码', 'user'),
  users: page('pages/users/index', '用户管理', { permission: 'system:user:list' })
} as const

export type PageKey = keyof typeof PAGES

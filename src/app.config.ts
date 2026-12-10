import { PAGES } from './config/routes'

export default defineAppConfig({
  animation: false,
  pages: Object.values(PAGES).map((p) => p.path),
  window: { navigationStyle: 'custom', navigationBarTitleText: process.env.TARO_APP_NAME }
})

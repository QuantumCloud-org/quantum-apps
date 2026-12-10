import type { CapacitorConfig } from '@capacitor/cli'

// Capacitor CLI 不会自动加载 .env；这里读取公用的 .env（App 标识与环境无关）。命令行同名变量优先
process.loadEnvFile('.env')

const APP_ID_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/

const appId = process.env.APP_ID ?? ''
const appName = process.env.TARO_APP_NAME ?? ''
if (!APP_ID_PATTERN.test(appId)) throw new Error(`.env 的 APP_ID 不合法（需形如 com.company.app）：${appId}`)
if (!appName) throw new Error('.env 缺少 TARO_APP_NAME')

const config: CapacitorConfig = {
  // iOS Bundle ID / Android applicationId 共用；上架后不可再改
  appId,
  // 注意：原生桌面显示名只在 cap add 时写入 native/ 工程，之后修改需同步改 strings.xml / Info.plist
  appName,
  // App 端承载 Taro 的 H5 产物
  webDir: 'dist/h5',
  // 原生工程是需要提交的源码（权限声明、图标、签名配置），与 dist/ 下的产出物分开
  android: { path: 'native/android' },
  ios: { path: 'native/ios' },
  plugins: {
    // 把 fetch / XHR 改走原生网络栈：App 内请求不受 WebView 的 CORS 限制
    CapacitorHttp: { enabled: true }
  }
}

export default config

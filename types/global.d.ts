/// <reference types="@tarojs/taro" />

declare module '*.png'
declare module '*.gif'
declare module '*.jpg'
declare module '*.jpeg'
declare module '*.svg'
declare module '*.css'
declare module '*.less'
declare module '*.scss'
declare module '*.sass'
declare module '*.styl'

declare namespace NodeJS {
  interface ProcessEnv {
    /** NODE 内置环境变量, 会影响到最终构建生成产物 */
    NODE_ENV: 'development' | 'production'
    /** 当前构建的平台 */
    TARO_ENV: 'weapp' | 'swan' | 'alipay' | 'h5' | 'rn' | 'tt' | 'qq' | 'jd' | 'harmony' | 'jdrn'
    /**
     * 当前构建的小程序 appid
     * @description 若不同环境有不同的小程序，可通过在 env 文件中配置环境变量`TARO_APP_ID`来方便快速切换 appid， 而不必手动去修改 dist/project.config.json 文件
     * @see https://taro-docs.jd.com/docs/next/env-mode-config#特殊环境变量-taro_app_id
     */
    TARO_APP_ID: string
    /** 以下变量来自 .env / .env.<mode>，构建期由 config/index.ts 校验；说明见 README.md */
    TARO_APP_NAME: string
    TARO_APP_API_BASE_URL?: string
    TARO_APP_API_TIMEOUT_MS?: string
    TARO_APP_E2E_SERVER_KEY?: string
    APP_ID?: string
    H5_PUBLIC_PATH?: string
    H5_DEV_PORT?: string
    H5_DEV_HOST?: string
    H5_DEV_PROXY_TARGET?: string
  }
}

/** 环境配置结构：值来自 .env.<mode>，由 config/index.ts 校验后注入 __APP_ENV__ */
interface AppEnv {
  mode: 'development' | 'test' | 'production'
  app: { name: string }
  api: {
    /** 后端 API 根地址（含代理前缀，不以 / 结尾） */
    baseUrl: string
    timeoutMs: number
    /** 后端 E2E 签名公钥（SPKI base64）；非生产为 null 时运行时从 /crypto/server-key 获取 */
    e2eServerKeySpki: string | null
  }
}

/** 只允许在 src/config/env.ts 中读取 */
declare const __APP_ENV__: AppEnv

/**
 * ESLint = 前端规范的强制部分（规范全文：.ai_state/architecture/conventions.md）。
 * 目录依赖方向只在 DEPS 一处定义；改分层先改这里和规范文档。
 */
const fs = require('node:fs')
const path = require('node:path')

/** 每个目录允许依赖的其他目录（目录内部可互相引用）。未列出 = 禁止 */
const DEPS = {
  utils: [],
  services: ['utils'],
  config: [],
  styles: [],
  platform: ['services', 'utils', 'config'],
  hooks: ['services', 'utils', 'config', 'platform'],
  components: ['services', 'utils', 'config', 'platform', 'hooks', 'styles', 'assets'],
  pages: ['services', 'utils', 'config', 'platform', 'hooks', 'components', 'styles', 'assets'],
  assets: []
}
const DIRS = Object.keys(DEPS)

/** 纯 TS 目录：不得依赖平台；npm 包只允许纯计算库 */
const PURE_DIRS = ['services', 'utils']
const PURE_NPM_ALLOW = ['dayjs', 'zod']

const layerZones = DIRS.map((dir) => ({
  target: `./src/${dir}`,
  from: DIRS.filter((d) => d !== dir && !DEPS[dir].includes(d)).map((d) => `./src/${d}`),
  message: `src/${dir} 只允许依赖：${DEPS[dir].join(', ') || '（无）'}`
}))

const pagesRoot = path.join(__dirname, 'src/pages')
const pageDirs = fs.existsSync(pagesRoot)
  ? fs.readdirSync(pagesRoot, { withFileTypes: true }).filter((d) => d.isDirectory())
  : []
const pageIsolationZones = pageDirs.map((d) => ({
  target: `./src/pages/${d.name}`,
  from: './src/pages',
  except: [`./${d.name}`],
  message: '页面之间禁止互相引用，共享部分放 components / hooks / services'
}))

const escapeForEsquery = (p) => p.replace(/[.]/g, '\\.').replace(/\//g, '\\/')
const pureImportRegex = `^(?!\\.|@\\/|${PURE_NPM_ALLOW.map(escapeForEsquery).join('|')})`
const RELATIVE_DEPTH_RULE = { group: ['../../../*'], message: '跨目录引用用 @/ 别名，不写三级以上相对路径' }

const syntax = (selector, message) => ({ selector: selector.replaceAll('~', '\\/'), message })
const sources = ['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression']
const from = (pattern, message) => sources.map((type) => syntax(`${type}[source.value=/${pattern}/]`, message))
const capacitor = '@capacitor~(?!core(?:~|$))'
const arbitraryClass = '\\b[a-z0-9-]+-\\[|\\[(?:&|@|[a-z-]+:)'
const componentSyntax = [
  syntax('JSXOpeningElement > JSXIdentifier[name=/^[a-z]/]', 'pages / components 只使用 Taro 组件'),
  syntax(`Literal[value=/${arbitraryClass}/i]`, '禁止 Tailwind 任意值类'),
  syntax(`TemplateElement[value.raw=/${arbitraryClass}/i]`, '禁止 Tailwind 任意值类'),
  syntax(
    "JSXAttribute[name.name='style'] Literal[value=/(?:^|\\s)#[0-9a-f]{3,8}\\b|(?:rgba?|hsla?|oklch)\\(/i]",
    '内联样式颜色必须引用主题变量'
  )
]
const pageLayout =
  '(?:block|inline|inline-block|hidden|(?:inline-)?(?:flex|grid)(?:-[a-z0-9-]+)?|(?:gap|p[trblxyse]?|m[trblxyse]?|(?:min-|max-)?[wh]|size|space-[xy]|items|justify|content|self|place-items|col|row)-[a-z0-9.~-]+)(?:\\s+|$)'
const pageClassName = `^(?:\\s|${pageLayout})*$`
const commonSyntax = [
  syntax("JSXAttribute[name.name='dangerouslySetInnerHTML']", '禁止 dangerouslySetInnerHTML（XSS）'),
  ...from(capacitor, 'Capacitor 插件需在函数内通过 import() 按需加载')
    .slice(0, 3)
    .map((rule) => ({ ...rule, selector: `${rule.selector}:not([importKind='type']):not([exportKind='type'])` })),
  syntax(
    `ImportExpression[source.value=/${capacitor}/]:not(:function ImportExpression)`,
    'Capacitor 插件需在函数内按需加载'
  ),
  syntax(
    `CallExpression[callee.name='require'][arguments.0.value=/${capacitor}/]`,
    'Capacitor 插件需在函数内通过 import() 按需加载'
  )
]
const pageViewSyntax = [
  ...from('(?:^|~)services(?:~|$)', '页面视图禁止引用 services，请从页面 hook 取数据和事件'),
  syntax(
    'ImportExpression[source.value=/(?:^|~)platform(?:~|$)/]',
    '页面视图禁止动态引用 platform，请从页面 hook 取数据和事件'
  ),
  syntax(
    'CallExpression[callee.name="require"][arguments.0.value=/(?:^|~)(?:platform|services)(?:~|$)/]',
    '页面视图禁止引用 platform / services，请从页面 hook 取数据和事件'
  ),
  syntax(
    'ImportDeclaration[source.value=/(?:^|~)platform(?:~(?:index(?:\\.ts)?|http(?:\\.ts)?))?$/] > :matches(ImportNamespaceSpecifier, ImportDefaultSpecifier, ImportSpecifier[imported.name=/^(?:http|auth|httpTransport)$/])',
    '页面视图禁止引用 platform 的 http / auth'
  ),
  syntax(
    `JSXAttribute[name.name='className'] > Literal[value]:not([value=/${pageClassName}/])`,
    '页面布局只允许布局工具类，视觉样式请写 CSS Module'
  ),
  syntax(
    `JSXAttribute[name.name='className'] JSXExpressionContainer > Literal[value]:not([value=/${pageClassName}/])`,
    '页面布局只允许布局工具类，视觉样式请写 CSS Module'
  ),
  syntax(
    "JSXAttribute[name.name='className'] > JSXExpressionContainer > :not(Literal):not(MemberExpression[object.name='styles'][computed=false])",
    '页面布局只允许布局工具类或 CSS Module 样式引用'
  )
]
const noBarrel = [
  syntax('ExportAllDeclaration', '组件禁止汇总导出，请按组件路径直接引用'),
  syntax('ExportNamedDeclaration[source]', '组件禁止汇总导出，请按组件路径直接引用')
]

module.exports = {
  root: true,
  extends: ['taro/react', 'prettier'],
  settings: {
    'import/resolver': { typescript: { project: './tsconfig.json' }, node: true }
  },
  rules: {
    'react/jsx-uses-react': 'off',
    'react/react-in-jsx-scope': 'off',
    // 日志统一走 @/platform 的 createLogger（自动脱敏）；只有 platform/logger.ts 可以直接用 console
    'no-console': 'error',
    'no-restricted-syntax': ['error', ...commonSyntax],
    'max-depth': ['error', 3],
    'max-params': ['error', 4],
    complexity: ['error', 10],
    eqeqeq: ['error', 'always'],
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          RELATIVE_DEPTH_RULE,
          { group: ['@/platform/*'], message: "只能 import '@/platform'（组装入口），不能深引用 platform 内部文件" }
        ]
      }
    ],
    'import/no-restricted-paths': ['error', { zones: [...layerZones, ...pageIsolationZones] }],
    'import/no-cycle': 'error'
  },
  overrides: [
    {
      files: ['**/*.ts', '**/*.tsx'],
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/no-non-null-assertion': 'error',
        '@typescript-eslint/consistent-type-imports': [
          'error',
          { prefer: 'type-imports', fixStyle: 'inline-type-imports' }
        ]
      }
    },
    {
      // platform 内部文件互相引用不受深引用限制
      files: ['src/platform/**'],
      rules: { 'no-restricted-imports': ['error', { patterns: [RELATIVE_DEPTH_RULE] }] }
    },
    {
      files: PURE_DIRS.map((d) => `src/${d}/**`),
      rules: {
        'no-restricted-syntax': [
          'error',
          ...commonSyntax,
          ...['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].map((t) => ({
            selector: `${t}[source.value=/${pureImportRegex}/]`,
            message: `services / utils 只能引用相对路径、@/ 与 ${PURE_NPM_ALLOW.join(' / ')}；平台能力通过 ports 注入`
          })),
          { selector: 'ImportExpression', message: 'services / utils 不允许动态 import' }
        ]
      }
    },
    {
      files: ['src/pages/**/*.tsx'],
      rules: { 'no-restricted-syntax': ['error', ...commonSyntax, ...componentSyntax, ...pageViewSyntax] }
    },
    {
      files: ['src/components/**/*.{ts,tsx}'],
      rules: { 'no-restricted-syntax': ['error', ...commonSyntax, ...componentSyntax, ...noBarrel] }
    },
    {
      files: ['src/components/ui/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-syntax': [
          'error',
          ...commonSyntax,
          ...componentSyntax,
          ...noBarrel,
          ...from(
            '^(?!\\.(?:~|\\.~(?!\\.\\.~))|@~(?:components~ui|styles)~|(?:react|class-variance-authority|@tarojs~components)$)',
            '基础组件只允许引用 React、Taro 组件、cva、样式和其他基础组件'
          )
        ]
      }
    },
    {
      // 运行期配置只从 @/config/env 读；*.config.ts 是构建期文件除外
      files: ['src/**'],
      excludedFiles: ['src/**/*.config.ts'],
      rules: {
        'no-restricted-properties': [
          'error',
          { object: 'process', property: 'env', message: '运行期配置从 @/config/env 读取，不直接读 process.env' }
        ]
      }
    }
  ]
}

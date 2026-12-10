/** 金额、文件大小等展示格式化。金额全程按字符串运算，避免浮点误差（1.005 不会变成 1.00） */

const AMOUNT = /^(-)?(\d+)(?:\.(\d+))?$/
/** 超过此值的 number 已无法精确表示为十进制串，直接视为非法 */
const MAX_PLAIN_NUMBER = 1e21

/** number 转十进制字符串；String(1e-7) 会得到科学计数法，需改用 toFixed */
function numberToPlain(n: number): string {
  if (!Number.isFinite(n) || Math.abs(n) >= MAX_PLAIN_NUMBER) return ''
  const s = String(n)
  return s.includes('e') ? n.toFixed(20) : s
}

function incrementDigits(digits: string): string {
  const arr = digits.split('')
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i] !== '9') {
      arr[i] = String(Number(arr[i]) + 1)
      return arr.join('')
    }
    arr[i] = '0'
  }
  return `1${arr.join('')}`
}

const groupThousands = (int: string): string => int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

export function formatAmount(value: string | number, decimals = 2): string | null {
  const m = AMOUNT.exec(typeof value === 'number' ? numberToPlain(value) : value.trim())
  if (!m) return null
  const [, sign = '', int, frac = ''] = m
  const digits = int + frac.padEnd(decimals + 1, '0').slice(0, decimals + 1)
  const rounded = Number(digits[digits.length - 1]) >= 5 ? incrementDigits(digits.slice(0, -1)) : digits.slice(0, -1)
  const intPart = rounded.slice(0, rounded.length - decimals).replace(/^0+(?=\d)/, '') || '0'
  const fracPart = rounded.slice(rounded.length - decimals)
  const isZero = /^[0.]*$/.test(intPart + fracPart)
  const body = groupThousands(intPart) + (decimals > 0 ? `.${fracPart}` : '')
  return (isZero ? '' : sign) + body
}

const SIZE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const
const SIZE_BASE = 1024

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) throw new RangeError(`非法文件大小：${bytes}`)
  let size = bytes
  let unit = 0
  while (size >= SIZE_BASE && unit < SIZE_UNITS.length - 1) {
    size /= SIZE_BASE
    unit++
  }
  const text = unit === 0 ? String(size) : size.toFixed(1).replace(/\.0$/, '')
  return `${text} ${SIZE_UNITS[unit]}`
}

const STARS = (n: number) => '*'.repeat(Math.max(n, 0))

export function maskMiddle(value: string, keepStart: number, keepEnd: number): string {
  if (value.length <= keepStart + keepEnd) return STARS(value.length)
  return value.slice(0, keepStart) + STARS(value.length - keepStart - keepEnd) + value.slice(value.length - keepEnd)
}

export const maskPhone = (v: string): string => maskMiddle(v, 3, 4)

export const maskIdCard = (v: string): string => maskMiddle(v, 3, 4)

export function maskName(v: string): string {
  const chars = Array.from(v)
  if (chars.length <= 1) return v
  if (chars.length === 2) return `${chars[0]}*`
  return chars[0] + STARS(chars.length - 2) + chars[chars.length - 1]
}

export function maskEmail(v: string): string {
  const at = v.indexOf('@')
  if (at <= 0) return STARS(v.length)
  return `${v[0]}***${v.slice(at)}`
}

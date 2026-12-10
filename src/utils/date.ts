import dayjs from 'dayjs'
import customParseFormat from 'dayjs/plugin/customParseFormat'
import relativeTime from 'dayjs/plugin/relativeTime'
import utc from 'dayjs/plugin/utc'
import 'dayjs/locale/zh-cn'

dayjs.extend(customParseFormat)
dayjs.extend(relativeTime)
dayjs.extend(utc)
dayjs.locale('zh-cn')

/** 后端 Jackson 约定（quantum-backend JacksonConfig）：LocalDateTime 格式与时区 */
export const SERVER_DATETIME_FORMAT = 'YYYY-MM-DD HH:mm:ss'
export const SERVER_DATE_FORMAT = 'YYYY-MM-DD'
/** 后端时区 Asia/Shanghai（UTC+8，无夏令时）；展示也统一按北京时间，不随设备时区漂移 */
const SERVER_UTC_OFFSET_MINUTES = 480

export const DISPLAY_DATETIME = 'YYYY-MM-DD HH:mm'
export const DISPLAY_DATE = 'YYYY-MM-DD'

/** 解析后端时间字符串为绝对时刻；格式不符返回 null */
export function parseServerDateTime(text: string): Date | null {
  const d = dayjs.utc(text, SERVER_DATETIME_FORMAT, true)
  if (!d.isValid()) return null
  return d.subtract(SERVER_UTC_OFFSET_MINUTES, 'minute').toDate()
}

/** 绝对时刻 → 后端时间字符串（用于请求参数） */
export function toServerDateTime(date: Date): string {
  return dayjs(date).utcOffset(SERVER_UTC_OFFSET_MINUTES).format(SERVER_DATETIME_FORMAT)
}

/** 按北京时间格式化展示 */
export function formatDateTime(date: Date, pattern: string = DISPLAY_DATETIME): string {
  return dayjs(date).utcOffset(SERVER_UTC_OFFSET_MINUTES).format(pattern)
}

/** 相对时间（"3 分钟前"），now 由调用方传入以便测试与跨端一致 */
export function formatRelative(date: Date, now: Date): string {
  return dayjs(date).from(dayjs(now))
}

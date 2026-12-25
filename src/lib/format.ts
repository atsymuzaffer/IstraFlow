import { english, t } from './i18n'
/**
 * Display formatting helpers — currency and timestamps per DESIGN.md §3/§11.
 * tr-TR conventions: "." thousands, "," decimals, "₺" symbol.
 */

const intFmt = new Intl.NumberFormat(english ? 'en-GB' : 'tr-TR', { maximumFractionDigits: 0 })
const decFmt = new Intl.NumberFormat(english ? 'en-GB' : 'tr-TR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Compact list/badge format: `₺25.000`, `₺9.999,99` (decimals only when needed). */
export function formatTryCompact(amount: number): string {
  const formatted = Number.isInteger(amount)
    ? intFmt.format(amount)
    : decFmt.format(amount)
  return `₺${formatted}`
}

/** Detail format per DESIGN.md §3: `10.000,00 ₺`. */
export function formatTryDetail(amount: number): string {
  return `${decFmt.format(amount)} ₺`
}

const timeFmt = new Intl.DateTimeFormat(english ? 'en-GB' : 'tr-TR', {
  hour: '2-digit',
  minute: '2-digit',
})
const dayFmt = new Intl.DateTimeFormat(english ? 'en-GB' : 'tr-TR', {
  day: 'numeric',
  month: 'short',
})

const dateTimeFmt = new Intl.DateTimeFormat(english ? 'en-GB' : 'tr-TR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/** Absolute audit timestamp: `20 Ara 2026 14:02` in tr-TR conventions. */
export function formatDateTime(iso: string): string {
  const time = new Date(iso).getTime()
  return Number.isNaN(time) ? '' : dateTimeFmt.format(time)
}

function startOfDay(time: number): number {
  const d = new Date(time)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Relative request timestamp: `az önce`, `12 dk önce`, `14:02`, `Dün`, `18 Ara`. */
export function formatRequestTime(iso: string, now: number = Date.now()): string {
  const time = new Date(iso).getTime()
  if (Number.isNaN(time)) return ''
  const diff = now - time
  if (diff < 60_000) return t('az önce')
  if (english && diff < 3_600_000) return new Intl.RelativeTimeFormat('en', { style: 'short' }).format(-Math.floor(diff / 60000), 'minute')
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} dk önce`
  if (startOfDay(time) === startOfDay(now)) return timeFmt.format(time)
  if (startOfDay(time) === startOfDay(now - 86_400_000)) return t('Dün')
  return dayFmt.format(time)
}

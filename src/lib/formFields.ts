import { toNumber } from '../domain/engine'
import type { FormField } from '../domain/types'
import { formatTryDetail } from './format'

const numberFmt = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 })

/** Currency-like form data keys use the detail currency format. */
export function isMonetaryFieldKey(key: string): boolean {
  return key === 'total' || /price/i.test(key)
}

/** Turkish compact numeric value for non-monetary quantities/thresholds. */
export function formatNumericValue(value: number): string {
  return numberFmt.format(value)
}

/**
 * Turkish display value for one submitted Form field. Currency-like numeric
 * values use the detail format; other numbers stay tabular but compact.
 */
export function formatFormFieldValue(field: FormField, value: unknown, displayLabel?: string): string {
  if (value === undefined || value === null || value === '') return 'Belirtilmedi'
  if (field.type === 'lookup' && displayLabel) return displayLabel
  if (field.type === 'checkbox') return '✓'
  if (field.type === 'number') {
    const numeric = toNumber(value)
    if (numeric === null) return String(value)
    if (isMonetaryFieldKey(field.key)) {
      return formatTryDetail(numeric)
    }
    return formatNumericValue(numeric)
  }
  return String(value)
}

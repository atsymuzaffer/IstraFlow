import { validSpan } from './layout.ts'
import { widgetIssue } from './widgets.ts'
import type { FormField, FormValues } from './types.ts'

export const phoneMask = '(###) ### ## ##'

export function validMask(mask: string) {
  return mask.length <= 48 && /^[#(][# ()/.-]*#$|^#$/.test(mask) && mask.replace(/[^#]/g, '').length <= 32
}

// Only insert a separator once there is a digit after it. Backspacing over
// a boundary then removes the separator with the last digit of that group.
export function formatMasked(mask: string, input: string) {
  const digits = input.replace(/\D/g, '')
  let index = 0
  let result = ''
  for (const token of mask) {
    if (index >= digits.length) break
    result += token === '#' ? digits[index++] : token
  }
  return result + digits.slice(index)
}

export function structuredFieldIssue(fields: FormField[], field: FormField) {
  if (
    (field.tabletSpan !== undefined && !validSpan(field.tabletSpan)) ||
    (field.phoneSpan !== undefined && field.phoneSpan !== 6 && field.phoneSpan !== 12)
  ) {
    return 'Cihaz için geçerli bir sütun genişliği seçin.'
  }
  const issue = widgetIssue(field)
  if (issue) return issue
  if (field.mask !== undefined && (field.type !== 'text' || field.fill || !validMask(field.mask))) {
    return 'Metin alanı için geçerli bir rakam maskesi girin.'
  }
  if (field.dateFrom !== undefined) {
    const source = fields.slice(0, fields.indexOf(field)).find((f) => f.key === field.dateFrom)
    if (field.type !== 'date' || !source || source.type !== 'date' || source.visibleIf || source.dateFrom)
      return 'Başlangıç için daha önce gelen, her zaman görünen bir tarih alanı seçin.'
  }
}

export function reversedRange(field: FormField, values: FormValues) {
  if (!field.dateFrom) return false
  const start = String(values[field.dateFrom] ?? '').trim()
  const end = String(values[field.key] ?? '').trim()
  return !!start && !!end && end < start
}

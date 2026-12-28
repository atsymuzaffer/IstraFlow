import type { FormField } from './types.ts'

export function validSpan(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 3 && value <= 12
}

export function fieldSpan(field: FormField, legacyDetail = false) {
  if (validSpan(field.span)) return field.span
  if (field.half) return 6
  return legacyDetail && !['textarea', 'grid', 'lines'].includes(field.type) ? 6 : 12
}

// Sections are contiguous. Never sort the fields: a formula or lookup can
// rely on an earlier control, even when a page has several named groups.
export function fieldGroups<T extends FormField>(fields: T[]) {
  const groups: { tab: string; section: string; start: number; items: T[] }[] = []
  fields.forEach((field, i) => {
    const tab = field.tab?.trim() || 'Genel'
    const section = field.section?.trim() || ''
    const last = groups.at(-1)
    if (last && last.tab === tab && last.section === section) last.items.push(field)
    else groups.push({ tab, section, start: i, items: [field] })
  })
  return groups
}

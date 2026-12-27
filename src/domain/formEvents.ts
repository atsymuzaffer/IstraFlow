import { fieldVisible, matchesRule } from './fields.ts'
import { gridText, recalculate, rowLimit } from './grid.ts'
import type { LookupOption } from './lookup.ts'
import type { FormEvent, FormField, FormValues } from './types.ts'

export function canLoad(field: FormField) {
  return (
    !!field.fill ||
    field.type === 'lookup' ||
    (field.type === 'grid' &&
      !!field.lookupId &&
      !!field.grid?.some((c) => c.type === 'lookup' && !c.rowFilter))
  )
}

export function eventIssue(fields: FormField[], field: FormField) {
  if (field.type === 'grid' && field.tools?.add === false && !canLoad(field)) {
    return 'Satır eklemeyi kapatmak için tabloya toplu yüklenebilen bir SQL listesi bağlayın.'
  }
  for (const event of field.events ?? []) {
    const { when, action, source, condition } = event
    if (when === 'change') {
      const i = fields.findIndex((f) => f.key === source)
      if (i < 0 || (action !== 'message' && i >= fields.indexOf(field))) {
        return 'Değişiklik işlemi için hedefin önünde bir kaynak alan seçin.'
      }
    }
    if (when === 'button' && !event.caption?.trim()) return 'Düğme adı girin.'
    if (action === 'load' && !canLoad(field)) return 'Veri getirmek için SQL kaynağını kontrol edin.'
    if (action === 'clear' && (field.fill || field.computed || when === 'open'))
      return 'Bu alan temizlenemez.'
    if ((when === 'submit') !== (action === 'block') || (action === 'block' && !condition))
      return 'Gönderimi durdurmak için bir koşul seçin.'
    if ((action === 'message' || action === 'block') && !event.message?.trim()) return 'Uyarı metni girin.'
    if (condition) {
      const f = fields.find((f) => f.key === condition.key)
      if (
        !f ||
        f.computed ||
        f.fill ||
        !['text', 'checkbox', 'radio', 'select', 'number', 'lookup'].includes(f.type) ||
        !condition.value.trim() ||
        (f.type === 'number' && !Number.isFinite(Number(condition.value))) ||
        (f.type !== 'number' && !['eq', 'neq'].includes(condition.operator ?? 'eq'))
      )
        return 'Olay koşulunu kontrol edin.'
    }
  }
}

export function formEvents(
  fields: FormField[],
  when: FormEvent['when'],
  values: FormValues,
  source?: string,
) {
  return fields.flatMap((field) =>
    (field.events ?? [])
      .filter(
        (event) =>
          event.when === when &&
          (when !== 'change' || source === event.source) &&
          fieldVisible(field, values) &&
          matchesRule(event.condition, values),
      )
      .map((event) => ({ field, event })),
  )
}

export function submitGuards(fields: FormField[], values: FormValues) {
  return Object.fromEntries(
    formEvents(fields, 'submit', values).map(({ field, event }) => [field.key, event.message!]),
  )
}

export function loadRows(field: FormField, options: LookupOption[]) {
  const columns = field.grid ?? []
  const key = columns.find((c) => c.type === 'lookup')
  if (!key || key.rowFilter) throw new Error('Tablo kaynağını kontrol edin.')
  if (options.length > rowLimit) throw new Error('Liste 100 satırı aşıyor. Filtreyi daraltın.')
  return gridText(options.map((o) => recalculate(columns, { [key.key]: o.value }, options)))
}

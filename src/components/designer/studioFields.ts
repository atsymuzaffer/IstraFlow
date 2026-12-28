import { renameDependencies } from '../../domain/fields'
import type { FormField, FormFieldType } from '../../domain/types'

export type StudioTool = FormFieldType | import('../../domain/widgets').Widget | 'dateRange' | 'masked'
export type StudioField = FormField & { draftId: string }

// Reserve all destination names before copying. Internal dependencies move
// with a selection, external references still target the original fields.
export function duplicateFields(fields: StudioField[], source: StudioField[], nextId: () => string) {
  const names = new Set([...fields, ...source].map((f) => f.key.trim().toLowerCase()))
  const remap = new Map<string, string>()
  let num = fields.length + 1
  for (const item of source) {
    while (names.has('alan' + num)) num++
    remap.set(item.key, 'alan' + num++)
  }
  return source.map((item) => {
    let copy = structuredClone(item)
    for (const [key, newKey] of remap) if (key) copy = renameDependencies(copy, key, newKey)
    return {
      ...copy,
      draftId: nextId(),
      label: item.label.slice(0, 190) + ' kopyası',
      key: remap.get(item.key)!,
    }
  })
}

// "to" is an insertion point in the unmodified array (including the end).
export function moveFields(fields: StudioField[], ids: string[], to: number) {
  const selected = new Set(ids)
  const other = fields.filter((f) => !selected.has(f.draftId))
  const before = fields.slice(0, to).filter((f) => !selected.has(f.draftId)).length
  other.splice(before, 0, ...fields.filter((f) => selected.has(f.draftId)))
  return other
}

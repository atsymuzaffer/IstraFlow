import type { ApprovalConfig, FormField } from './types.ts'
import type { GridColumn } from './grid.ts'

function columns(grid: GridColumn[]): GridColumn[] {
  return grid.map((c) => ({
    ...c,
    label: c.labelEn?.trim() || c.label,
    children: c.children && columns(c.children),
  }))
}

// Translate presentation copies only. Choice values and binding keys stay canonical.
export function translatedFields<T extends FormField>(fields: T[], en: boolean): T[] {
  if (!en) return fields
  return fields.map((f) => ({
    ...f,
    label: f.labelEn?.trim() || f.label,
    help: f.helpEn?.trim() || f.help,
    placeholder: f.placeholderEn?.trim() || f.placeholder,
    grid: f.grid && columns(f.grid),
    events: f.events?.map((e) => ({ ...e, caption: e.captionEn?.trim() || e.caption })),
  }))
}

export function decisionCaptions(c: ApprovalConfig, en: boolean) {
  const name = (translation?: string, original?: string) => (en && translation?.trim()) || original
  return {
    approve: name(c.approveEn, c.approveLabel) || (en ? 'Approve' : 'Onayla'),
    reject: name(c.rejectEn, c.rejectLabel) || (en ? 'Reject' : 'Reddet'),
    back: c.returnLabel ? name(c.returnEn, c.returnLabel) : undefined,
    actions: c.actions?.map((a) => ({ ...a, label: name(a.labelEn, a.label)! })),
  }
}

export function ambiguousEnglish(c: ApprovalConfig) {
  const names = decisionCaptions(c, true)
  const all = [names.approve, names.reject, names.back, ...(names.actions ?? []).map((a) => a.label)].filter(
    Boolean,
  )
  return new Set(all.map((s) => s!.trim().normalize('NFC').toLowerCase())).size !== all.length
}

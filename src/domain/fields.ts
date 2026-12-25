import type { FormField } from './types.ts'

export const FIELD_TYPES = [
  'text', 'number', 'textarea', 'date', 'time', 'email', 'tel', 'checkbox', 'select', 'lookup', 'multi', 'lines',
] as const

/** Shared browser and server checks for the non-numeric form controls. */
export function inputIssue(field: FormField, value: string) {
  if (!value) return field.required ? `${field.label} zorunludur.` : undefined
  const invalid = `${field.label} için geçerli bir değer girin.`
  switch (field.type) {
    case 'date': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return invalid
      const date = new Date(value)
      if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(value)) return invalid
      break
    }
    case 'time':
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return invalid
      break
    case 'email':
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return invalid
      break
    case 'tel':
      if (!/^\+?[\d ()-]{7,24}$/.test(value) || value.replace(/\D/g, '').length < 7) return invalid
      break
    case 'lines': {
      const rows=readLines(value)
      if (!rows.length || rows.some(r=>!r.name.trim() || r.name.length>60 || cents(r)===null)) return invalid
      break
    }
    case 'multi': {
      const selected=selections(value)
      if (!selected.length || new Set(selected).size!==selected.length || selected.some(v=>!field.choices?.includes(v))) return invalid
      break
    }
    case 'select':
      if (!field.choices?.includes(value)) return invalid
      break
    case 'checkbox':
      if (value !== 'yes') return invalid
  }
}

export function fieldVisible(field:FormField, values:Record<string,string|number>) {
  if (!field.visibleIf) return true
  return String(values[field.visibleIf.key] ?? '').trim() === field.visibleIf.value
}

export interface Line { name:string; units:string; price:string }

export function readLines(text:string): Line[] {
  try {
    const rows = JSON.parse(text)
    if (Array.isArray(rows) && rows.length <= 30 && rows.every(row=>row &&
        typeof row.name==='string' && typeof row.units==='string' && typeof row.price==='string' &&
        Object.keys(row).length===3)) return rows
  } catch { /* An empty field has no rows. */ }
  return []
}

export function cents(row:Line) {
  if (!/^[1-9]\d{0,4}$/.test(row.units) || !/^\d{1,7}([.,]\d{1,2})?$/.test(row.price)) return null
  const [whole,fraction=''] = row.price.split(/[.,]/)
  return Number(row.units)*(Number(whole)*100+Number(fraction.padEnd(2,'0')))
}

export function selections(text:string):string[] {
  try {
    const values=JSON.parse(text)
    if (Array.isArray(values) && values.every(v=>typeof v==='string')) return values
  } catch { /* Empty selection. */ }
  return []
}

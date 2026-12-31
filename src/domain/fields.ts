import { captureIssue } from './capture.ts'
import { formatMasked } from './structuredInput.ts'
import { calculate, checkGrid, type GridColumn } from './grid.ts'
import type { FieldCondition, FormField, FormValues } from './types.ts'

export const FIELD_TYPES = [
  'text',
  'number',
  'textarea',
  'date',
  'time',
  'email',
  'tel',
  'checkbox',
  'select',
  'lookup',
  'multi',
  'lines',
  'grid',
  'radio',
  'url',
] as const

/** Shared browser and server checks for the non-numeric form controls. */
export function inputIssue(field: FormField, value: string) {
  if (!value) return field.required ? `${field.label} zorunludur.` : undefined
  const capture = captureIssue(field,value)
  if(capture)return capture
  const invalid = `${field.label} için geçerli bir değer girin.`
  if (field.mask && (value.length !== field.mask.length || formatMasked(field.mask, value) !== value))
    return field.label + ' için ' + field.mask + ' biçimini kullanın.'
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
    case 'grid':
      try {
        checkGrid(field.grid ?? [], value)
      } catch (e) {
        return field.label + ' — ' + (e as Error).message
      }
      break
    case 'lines': {
      const rows = readLines(value)
      if (!rows.length || rows.some((r) => !r.name.trim() || r.name.length > 60 || cents(r) === null))
        return invalid
      break
    }
    case 'multi': {
      const selected = selections(value)
      if (
        !selected.length ||
        new Set(selected).size !== selected.length ||
        selected.some((v) => !field.choices?.includes(v))
      )
        return invalid
      break
    }
    case 'url':
      try {
        const link = new URL(value)
        if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) return invalid
      } catch {
        return invalid
      }
      break
    case 'radio':
    case 'select':
      if (!field.choices?.includes(value)) return invalid
      break
    case 'checkbox':
      if (value !== 'yes') return invalid
  }
}

export function validFieldRule(fields: FormField[], field: FormField, rule: FieldCondition) {
  const source = fields.find((f) => f.key.trim() === rule.key)
  if (
    !source ||
    source === field ||
    source.visibleIf ||
    source.computed ||
    field.computed ||
    field.type === 'lookup'
  )
    return false
  if (source.type === 'number')
    return (
      ['gt', 'gte', 'lt', 'lte'].includes(rule.operator ?? '') &&
      rule.value.trim() !== '' &&
      Number.isFinite(Number(rule.value))
    )
  if (!['eq', 'neq'].includes(rule.operator ?? 'eq')) return false
  if (source.type === 'checkbox') return rule.value === 'yes'
  return ['select', 'radio'].includes(source.type) && !!source.choices?.some((v) => v.trim() === rule.value)
}

export function matchesRule(rule: FieldCondition | undefined, values: FormValues) {
  if (!rule) return true
  const text = String(values[rule.key] ?? '').trim()
  if (rule.operator === 'neq') return text !== rule.value
  if (!rule.operator || rule.operator === 'eq') return text === rule.value
  const a = Number(text),
    b = Number(rule.value)
  if (!text || !Number.isFinite(a) || !Number.isFinite(b)) return false
  switch (rule.operator) {
    case 'gt':
      return a > b
    case 'gte':
      return a >= b
    case 'lt':
      return a < b
    case 'lte':
      return a <= b
    default:
      return false
  }
}

export function fieldVisible(field: FormField, values: FormValues) {
  return matchesRule(field.visibleIf, values)
}

// A reviewer cannot unlock a second edit by changing a controlling value in the same decision.
export function reviewable(field: FormField, incoming: FormValues, editable?: string[]) {
  return (
    !!editable?.includes(field.key) &&
    !field.computed &&
    !field.fill &&
    field.type !== 'lookup' &&
    fieldVisible(field, incoming) &&
    matchesRule(field.reviewIf, incoming)
  )
}

export interface Line {
  name: string
  units: string
  price: string
}

export function readLines(text: string): Line[] {
  try {
    const rows = JSON.parse(text)
    if (
      Array.isArray(rows) &&
      rows.length <= 30 &&
      rows.every(
        (row) =>
          row &&
          typeof row.name === 'string' &&
          typeof row.units === 'string' &&
          typeof row.price === 'string' &&
          Object.keys(row).length === 3,
      )
    )
      return rows
  } catch {
    /* An empty field has no rows. */
  }
  return []
}

export function cents(row: Line) {
  if (!/^[1-9]\d{0,4}$/.test(row.units) || !/^\d{1,7}([.,]\d{1,2})?$/.test(row.price)) return null
  const [whole, fraction = ''] = row.price.split(/[.,]/)
  return Number(row.units) * (Number(whole) * 100 + Number(fraction.padEnd(2, '0')))
}

export function selections(text: string): string[] {
  try {
    const values = JSON.parse(text)
    if (Array.isArray(values) && values.every((v) => typeof v === 'string')) return values
  } catch {
    /* Empty selection. */
  }
  return []
}

/** Compute the entire table in integer kuruş before converting to currency. */
export function lineTotal(raw: string): number | null {
  if (!raw) return 0
  const rows = readLines(raw)
  if (!rows.length) return null
  let total = 0
  for (const row of rows) {
    const amount = cents(row)
    if (amount === null) return null
    total += amount
  }
  return total / 100
}

/** Keep both form editors consistent when a field key changes. */
export function renameDependencies<T extends FormField>(field: T, oldKey: string, nextKey: string): T {
  const name = (value: string) => (value === oldKey ? nextKey : value)
  const next = { ...field }
  if (field.events) next.events = field.events.map(event=>({
    ...event, source:event.source && name(event.source),
    condition:event.condition && {...event.condition,key:name(event.condition.key)},
  }))
  if (field.dateFrom) next.dateFrom = name(field.dateFrom)
  if (field.fill) next.fill = { ...field.fill, from: name(field.fill.from) }
  if (field.reviewIf) next.reviewIf = { ...field.reviewIf, key: name(field.reviewIf.key) }
  if (field.visibleIf) next.visibleIf = { ...field.visibleIf, key: name(field.visibleIf.key) }
  if (field.requiredIf) next.requiredIf = { ...field.requiredIf, key: name(field.requiredIf.key) }
  if (field.requiredAbove)
    next.requiredAbove = { ...field.requiredAbove, key: name(field.requiredAbove.key) }
  const rule = field.computed
  if (rule?.op === 'formula') {
    next.computed = { op: 'formula', expression: rule.expression.replace(/[\p{L}_][\p{L}\d_]*/gu, name) }
  } else if (rule) {
    next.computed =
      rule.op === 'multiply'
        ? { op: rule.op, operands: [name(rule.operands[0]), name(rule.operands[1])] }
        : { ...rule, operands: [name(rule.operands[0])] }
  }
  return next
}

// Formula dependencies always point backwards. This keeps evaluation in
// display order without cycles, even if a designer reorders the fields.
export function formulaSources(fields: FormField[], key: string): GridColumn[] {
  const index = fields.findIndex((f) => f.key === key)
  if (index < 0) return []
  return fields
    .slice(0, index)
    .filter((f) => f.type === 'number' && !f.visibleIf && /^[\p{L}_][\p{L}\d_]*$/u.test(f.key))
    .map((f) => ({
      key: f.key,
      label: f.label,
      required: f.required || !!f.computed,
      type: 'number',
    }))
}

export function formulaIssue(fields: FormField[], field: FormField) {
  if (field.computed?.op !== 'formula') return
  try {
    calculate(field.computed.expression, formulaSources(fields, field.key))
  } catch {
    return field.label + ' için önceki sayısal alanları, sayıları ve + − × / işaretlerini kullanın.'
  }
}

export function formPages(fields: FormField[], values: Record<string, string>, selected: string) {
  const visible = fields.filter((f) => fieldVisible(f, values))
  const names = [...new Set(visible.map((f) => f.tab || 'Genel'))]
  const current = names.includes(selected) ? selected : (names[0] ?? 'Genel')
  return { names, current, items: visible.filter((f) => (f.tab || 'Genel') === current) }
}

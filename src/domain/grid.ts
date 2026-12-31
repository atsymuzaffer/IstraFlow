import type { FieldAccess } from './types.ts'
import { inputIssue } from './fields.ts'
import { Decimal } from 'decimal.js'
import type { LookupOption } from './lookup.ts'
import { project } from './lookup.ts'

export const columnTypes = [
  'text',
  'number',
  'date',
  'select',
  'checkbox',
  'lookup',
  'formula',
  'detail',
] as const
export interface GridCheck {
  operator: 'gt' | 'lt' | 'gte' | 'lte'
  other?: string
  limit?: string
  effect: 'warn' | 'block' | 'require'
  reason?: string
  message: string
}

export interface GridColumn extends FieldAccess {
  labelEn?: string
  children?: GridColumn[]
  check?: GridCheck
  width?: 'compact' | 'normal' | 'wide'
  readOnly?: boolean
  key: string
  label: string
  type: (typeof columnTypes)[number]
  required?: boolean
  choices?: string[]
  bind?: string
  rowFilter?: { key: string; column: string }
  formula?: string
  review?: boolean
  sum?: boolean
}
export type Row = Record<string, string>
export const rowLimit = 100
export const cellLimit = 256
export const gridLimit = 48000
export const numeric = (c: GridColumn) => c.type === 'number' || c.type === 'formula'
export const locked = (c: GridColumn) => c.type === 'formula' || !!c.bind
export const validNumber = (v: string) => /^-?\d{1,10}([.,]\d{1,4})?$/.test(v)
const amount = (v: string) => new Decimal(v.replace(',', '.'))

export function orderColumns(): GridColumn[] {
  return [
    { key: 'product', label: 'Ürün', type: 'text', required: true },
    { key: 'units', label: 'Miktar', type: 'number', required: true, review: true },
    { key: 'price', label: 'Birim fiyat', type: 'number', required: true },
    { key: 'discount', label: 'İskonto', type: 'number', review: true },
    { key: 'amount', label: 'Tutar', type: 'formula', formula: 'units * price - discount', sum: true },
  ]
}

// Parse only arithmetic over earlier numeric cells. Never evaluate JavaScript.
export function calculate(expression: string, columns: GridColumn[], row?: Row) {
  const fail = (): never => {
    throw new Error('Formülde sayı, önceki sayısal sütunlar ve + − × / işaretlerini kullanın.')
  }
  const tokens: string[] = []
  const lexer = /\s+|\d+(?:[.,]\d+)?|[\p{L}_][\p{L}\d_]*|[-+*/()]/uy
  if (expression.length > 160) fail()
  for (let i = 0; i < expression.length; ) {
    lexer.lastIndex = i
    const token = lexer.exec(expression)?.[0] || fail()
    if (token.trim()) tokens.push(token)
    i += token.length
  }
  let i = 0
  function part(): Decimal {
    const t = tokens[i++] || fail()
    if (t === '-') return part().negated()
    if (t === '(') {
      const v = sum()
      if (tokens[i++] !== ')') fail()
      return v
    }
    if (validNumber(t)) return amount(t)
    const column = columns.find((c) => c.key === t && numeric(c)) ?? fail()
    if (!row) return new Decimal(1)
    const value = row[t] ?? ''
    if (!value && !column.required && column.type !== 'formula') return new Decimal(0)
    if (!validNumber(value)) fail()
    return amount(value)
  }
  function product(): Decimal {
    let result = part()
    while (['*', '/'].includes(tokens[i])) {
      const op = tokens[i++],
        rhs = part()
      if (row && op === '/' && rhs.isZero()) throw new Error('Sıfıra bölme yapılamaz.')
      result = op === '*' ? result.times(rhs) : result.div(rhs)
    }
    return result
  }
  function sum(): Decimal {
    let result = product()
    while (['+', '-'].includes(tokens[i])) {
      const op = tokens[i++],
        rhs = product()
      result = op === '+' ? result.plus(rhs) : result.minus(rhs)
    }
    return result
  }
  const result = sum()
  if (i !== tokens.length) fail()
  if (!row) return ''
  const value = result.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed()
  if (!validNumber(value)) throw new Error('Hesaplama sınırı aşıldı.')
  return value
}

export function gridIssue(columns: GridColumn[] = [], lookupId?: string): string | undefined {
  if (!columns.length || columns.length > 20) return 'Tabloda 1 ile 20 arasında sütun olmalı.'
  const keys = new Set<string>()
  const count = columns.filter((c) => c.type === 'lookup').length
  if (count !== Number(!!lookupId)) return 'SQL listesi sütunu için bir veri kaynağı seçin.'
  if (!columns.some((c) => !locked(c))) return 'Düzenlenebilir bir sütun ekleyin.'
  for (const [i, c] of columns.entries()) {
    const key = c.key.toLowerCase()
    if (
      !/^[\p{L}_][\p{L}\d_]{0,39}$/u.test(c.key) ||
      c.key in Object.prototype ||
      keys.has(key) ||
      !c.label.trim() ||
      !columnTypes.includes(c.type)
    ) {
      return i + 1 + '. sütunun adını ve benzersiz değişkenini kontrol edin.'
    }
    if (c.children) {
      if (c.type !== 'detail' || c.children.some(child => child.type === 'detail' || child.type === 'lookup' ||
        child.children || child.review || child.bind || child.viewRoles || child.editRoles))
        return 'Alt tabloda başka bir alt tablo, SQL sütunu veya ayrı izin kullanılamaz.'
      const problem = gridIssue(c.children)
      if (problem) return c.label + ' / ' + problem
    }
    keys.add(key)
    if (c.check) {
      const rule = c.check
      const other = columns.find(item => item.key === rule.other)
      const reason = columns.find(item => item.key === rule.reason)
      if (!numeric(c) || !rule.message.trim() ||
        (rule.other ? !other || other === c || !numeric(other) : !validNumber(rule.limit ?? '')) ||
        (rule.effect === 'require' && (reason?.type !== 'text' || locked(reason)))) {
        return c.label + ' için sayısal karşılaştırma, mesaj ve gerekçe sütununu kontrol edin.'
      }
    }
    if (c.rowFilter) {
      const parent = columns.slice(0, i).find((p) => p.key === c.rowFilter?.key)
      if (
        c.type !== 'lookup' ||
        parent?.type !== 'select' ||
        !parent.required ||
        parent.review ||
        !c.rowFilter.column
      )
        return 'Satır filtresi için önce zorunlu ve onayda kilitli bir seçim sütunu ekleyin.'
    }
    if (c.bind && (!count || !['number', 'text'].includes(c.type)))
      return 'Kaynak sütun için bir SQL seçimi ekleyin.'
    if (c.review && (locked(c) || c.type === 'lookup'))
      return 'Hesaplanan ve SQL’den alınan değerler onayda değiştirilemez.'
    if (
      c.type === 'select' &&
      (!c.choices?.length ||
        c.choices.some((s) => !s.trim()) ||
        new Set(c.choices).size !== c.choices.length)
    )
      return 'Benzersiz ve dolu seçenekler girin.'
    if (c.type === 'formula') {
      try {
        calculate(c.formula ?? '', columns.slice(0, i))
      } catch (e) {
        return c.label + ' — ' + (e as Error).message
      }
    }
  }
}

export function rowsOf(text: string): Row[] {
  if (!text) return []
  if (text.length > gridLimit) throw new Error('Tablo çok büyük. Satırları azaltın.')
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Tablo verisi geçersiz.')
  }
  if (
    !Array.isArray(data) ||
    !data.length ||
    data.length > rowLimit ||
    !data.every(
      (row) =>
        row &&
        typeof row === 'object' &&
        !Array.isArray(row) &&
        Object.keys(row).every((k) => !(k in Object.prototype) && typeof row[k] === 'string'),
    )
  )
    throw new Error('Tabloda 1 ile 100 arasında geçerli satır kullanın.')
  return data
}

export function gridText(rows: Row[]) {
  const text = rows.length ? JSON.stringify(rows) : ''
  if (text.length > gridLimit || rows.length > rowLimit) throw new Error('Tablo boyut sınırını aştı.')
  return text
}

export function rowOptions(column: GridColumn, row: Row, options?: LookupOption[]) {
  const dependency = column.rowFilter
  if (!dependency) return options
  const parent = row[dependency.key]
  return parent ? options?.filter((o) => o.rowValue === parent) : []
}

export function editCell(
  columns: GridColumn[],
  original: Row,
  column: GridColumn,
  value: string,
  options?: LookupOption[],
) {
  const row = { ...original, [column.key]: value }
  if (original[column.key] !== value) {
    for (const child of columns)
      if (child.rowFilter?.key === column.key) {
        delete row[child.key]
        for (const bound of columns) if (bound.bind) delete row[bound.key]
      }
  }
  return recalculate(columns, row, options)
}

// When options are omitted, retain the submitted snapshot, e.g. during approval.
// Actual submissions always provide an authoritative (possibly empty) list.
export function recalculate(
  columns: GridColumn[],
  input: Row,
  options?: LookupOption[],
  strict = false,
): Row {
  const row: Row = { ...input }
  const key = columns.find((c) => c.type === 'lookup')
  const selected = key && rowOptions(key, row, options)?.find((o) => o.value === row[key.key])
  if (strict && key && options && row[key.key] && !selected)
    throw new Error('SQL seçimi artık geçerli değil.')
  for (const c of columns) {
    if (c.bind && options) {
      const value = project(selected, c.bind)
      if (strict && Object.hasOwn(row, c.key) && row[c.key] !== value)
        throw new Error(c.label + ' kaynaktaki değerle eşleşmiyor.')
      row[c.key] = value
    }
  }
  for (const [i, c] of columns.entries()) {
    if (c.type !== 'formula') continue
    try {
      const value = calculate(c.formula ?? '', columns.slice(0, i), row)
      if (strict && Object.hasOwn(row, c.key) && row[c.key] !== value)
        throw new Error(c.label + ' hesaplama ile uyuşmuyor.')
      row[c.key] = value
    } catch (e) {
      if (strict) throw e
      row[c.key] = ''
    }
  }
  return row
}

export function rowChecks(columns: GridColumn[], row: Row) {
  return columns.flatMap(c => {
    const check = c.check
    if (!check) return []
    const a = row[c.key]
    const b = check.other ? row[check.other] : check.limit
    if (!a || !b || !validNumber(a) || !validNumber(b) || !amount(a)[check.operator](amount(b))) return []
    const reason = columns.find(other => other.key === check.reason)
    const missing = check.effect === 'require' && (!reason || !row[reason.key]?.trim())
    return [{
      key: c.key,
      blocking: check.effect === 'block' || missing,
      message: check.message + (missing ? ' ' + (reason?.label ?? 'Gerekçe') + ' zorunludur.' : ''),
    }]
  })
}

export function checkGrid(columns: GridColumn[], text: string, options?: LookupOption[]): string {
  const rows = rowsOf(text)
  return gridText(
    rows.map((input, i) => {
      try {
        if (Object.keys(input).some((k) => !columns.some((c) => c.key === k)))
          throw new Error('Tanımsız sütun.')
        const row = recalculate(columns, input, options, true)
        for (const c of columns) {
          const v = row[c.key] ?? ''
          if (c.type === 'detail' && c.children && v) {
            if (v.length > 16000) throw new Error(c.label + ' alt tablosu çok büyük.')
            row[c.key] = checkGrid(c.children, v)
            continue
          }
          const date = c.type === 'date' && v ? new Date(v) : undefined
          if (
            (c.type === 'detail' &&
              !!inputIssue({ key: c.key, label: c.label, type: 'lines', required: !!c.required }, v)) ||
            (c.required && !v.trim()) ||
            v.length > (c.type === 'detail' ? 4096 : c.bind ? 512 : cellLimit) ||
            (v &&
              ((numeric(c) && !validNumber(v)) ||
                (c.type === 'select' && !c.choices?.includes(v)) ||
                (c.type === 'checkbox' && v !== 'yes') ||
                (date &&
                  (!/^\d{4}-\d\d-\d\d$/.test(v) ||
                    !Number.isFinite(+date) ||
                    !date.toISOString().startsWith(v)))))
          ) {
            throw new Error(c.label + ' değerini kontrol edin.')
          }
        }
        const violation = rowChecks(columns, row).find(item => item.blocking)
        if (violation) throw new Error(violation.message)
        return row
      } catch (e) {
        throw new Error(i + 1 + '. satır — ' + (e as Error).message, { cause: e })
      }
    }),
  )
}

export function sumColumn(rows: Row[], key: string) {
  let total = new Decimal(0)
  for (const row of rows) {
    if (!row[key]) continue
    if (!validNumber(row[key])) return null
    total = total.plus(amount(row[key]))
  }
  return total.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
}

export function checkReview(columns: GridColumn[], before: string, after: string) {
  const old = rowsOf(before),
    updated = rowsOf(after)
  if (
    old.length !== updated.length ||
    updated.some((row, i) =>
      columns.some(
        (c) =>
          c.type !== 'formula' &&
          (!c.review || c.bind || c.type === 'lookup') &&
          (old[i][c.key] ?? '') !== (row[c.key] ?? ''),
      ),
    )
  ) {
    throw new Error('Onayda yalnızca izin verilen hücreler değiştirilebilir.')
  }
}

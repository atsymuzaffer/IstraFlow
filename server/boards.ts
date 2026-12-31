import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { Decimal } from 'decimal.js'
import {
  metrics,
  newCard,
  summary,
  type CardSpec,
  type Board,
  type ResultTable,
  type ReportSource,
} from '../src/domain/board.ts'
import type { Persona } from '../src/domain/types.ts'
import { permitted } from '../src/domain/access.ts'
import { project } from '../src/domain/lookup.ts'
import { listLookups, definitionById, queryLookup } from './lookup.ts'
import { report } from './reports.ts'
import { Problem, transaction } from './database.ts'

// Leave room for 500 summands, 30 integer and 20 fractional digits.
const Amount = Decimal.clone({ precision: 60 })
const decimalValue = /^[-+]?\d{1,30}([.,]\d{1,20})?$/
const text = z.string().max(128)
const definition = z.strictObject({
  id: z.string().min(1).max(64),
  title: text.trim().min(1),
  source: text,
  kind: z.enum(['number', 'bars', 'table', 'pivot']),
  cross: text.optional(),
  parameters: z
    .array(
      z.strictObject({
        column: text,
        label: text.trim().min(1),
        operator: z.enum(['eq', 'contains', 'gt', 'gte', 'lt', 'lte']),
        value: text,
        required: z.boolean(),
      }),
    )
    .max(4)
    .optional(),
  columns: z.array(text).max(12),
  group: text,
  metric: z.enum(['rows', 'sum', 'average']),
  value: text,
  filter: text,
  phrase: text,
  sort: text,
  descending: z.boolean(),
  wide: z.boolean(),
})
const save = z.strictObject({ version: z.int().nonnegative(), cards: z.array(definition).max(12) })
export const runInput = z.strictObject({ spec: definition, format: z.enum(['json', 'pdf', 'xlsx']) })

function check(actor: Persona, sql = false) {
  if (!permitted(actor, 'reports') || (sql && !permitted(actor, 'sources')))
    throw new Problem(403, 'Bu rapor kaynağı için yetkiniz yok.')
}
function sources(db: DatabaseSync, actor: Persona): ReportSource[] {
  check(actor)
  const result = [summary]
  if (permitted(actor, 'sources'))
    for (const sql of listLookups(db)) {
      // A dependent list requires a validated parent selection. Never drop that predicate.
      if (sql.filters.some((f) => f.operator === 'selection')) continue
      result.push({
        id: sql.id,
        title: sql.name,
        limit: sql.limit,
        columns: [
          { key: '$value', title: sql.valueColumn },
          { key: '$label', title: sql.labelColumn },
          ...(sql.extra ?? []).map((key) => ({ key, title: key })),
        ],
      })
    }
  return result
}
function validate(s: CardSpec, choices: ReportSource[]) {
  const source = choices.find((d) => d.id === s.source)
  if (!source) throw new Problem(403, 'Rapor kaynağı kullanılamıyor.')
  const known = (key: string) => source.columns.some((c) => c.key === key)
  if (
    (s.kind === 'table' &&
      (!s.columns.length ||
        new Set(s.columns).size !== s.columns.length ||
        s.columns.some((k) => !known(k)))) ||
    (s.kind === 'bars' && !known(s.group)) ||
    (s.kind === 'pivot' && (!known(s.group) || !s.cross || !known(s.cross) || s.cross === s.group)) ||
    s.parameters?.some((p) => !source.limit || !known(p.column)) ||
    (s.kind !== 'table' && s.metric !== 'rows' && !known(s.value)) ||
    (s.phrase && !known(s.filter)) ||
    (s.sort && !known(s.sort))
  )
    throw new Problem(422, 'Rapor sütunlarını ve filtreleri kontrol edin.')
  return source
}
export function board(db: DatabaseSync, actor: Persona): Board {
  const choices = sources(db, actor)
  const saved = db.prepare('SELECT version,settings FROM dashboards WHERE user_id=?').get(actor.id)
  const base = newCard(summary, 'requests')
  const cards: CardSpec[] = saved
    ? JSON.parse(String(saved.settings))
    : [
        {
          ...base,
          id: 'open',
          kind: 'number',
          title: 'Açık başvurular',
          value: 'open',
          metric: 'sum',
          wide: false,
        },
        {
          ...base,
          id: 'status',
          kind: 'bars',
          title: 'Sürece göre başvurular',
          value: 'total',
          metric: 'sum',
          wide: false,
        },
        base,
      ]
  return {
    version: Number(saved?.version ?? 0),
    cards: cards.filter((s) => choices.some((c) => c.id === s.source)),
    sources: choices,
  }
}
export function saveBoard(db: DatabaseSync, actor: Persona, body: unknown) {
  const choices = sources(db, actor)
  const input = save.safeParse(body)
  if (!input.success) throw new Problem(400, 'En fazla 12 rapor ekleyin ve adlarını kontrol edin.')
  const { version, cards } = input.data
  if (new Set(cards.map((c) => c.id)).size !== cards.length)
    throw new Problem(422, 'Aynı rapor iki kez eklendi.')
  for (const card of cards) validate(card, choices)
  return transaction(db, () => {
    const old = db.prepare('SELECT version FROM dashboards WHERE user_id=?').get(actor.id)
    if (Number(old?.version ?? 0) !== version)
      throw new Problem(409, 'Pano başka bir sekmede değişti. Yenileyin.')
    db.prepare('INSERT OR REPLACE INTO dashboards VALUES (?,?,?)').run(
      actor.id,
      version + 1,
      JSON.stringify(cards),
    )
    return { version: version + 1 }
  })
}

export async function runReport(db: DatabaseSync, actor: Persona, s: CardSpec): Promise<ResultTable> {
  check(actor, s.source !== summary.id)
  const source = validate(s, sources(db, actor))
  type Cell = number | string
  type RecordRow = Record<string, Cell>
  let records: RecordRow[]
  if (s.source === summary.id) {
    records = report(db, actor).groups.map((row) => ({ ...row, averageMinutes: row.averageMinutes ?? '' }))
  } else {
    const sql = definitionById(db, s.source)
    const data = await queryLookup(sql, actor, undefined, s.parameters)
    records = data.map((row) => Object.fromEntries(source.columns.map((c) => [c.key, project(row, c.key)])))
  }
  const title = (key: string) => source.columns.find((c) => c.key === key)!.title
  const phrase = s.phrase.trim().toLocaleLowerCase('tr')
  if (phrase) records = records.filter((r) => String(r[s.filter]).toLocaleLowerCase('tr').includes(phrase))
  const compare = new Intl.Collator('tr', { numeric: true, sensitivity: 'base' })
  if (s.sort) {
    const cells = records.map((r) => String(r[s.sort]).trim()).filter(Boolean)
    const numeric = cells.length > 0 && cells.every((v) => decimalValue.test(v))
    records.sort((a, b) => {
      const x = String(a[s.sort]).trim(),
        y = String(b[s.sort]).trim()
      const order =
        numeric && x && y ? new Amount(x.replace(',', '.')).cmp(y.replace(',', '.')) : compare.compare(x, y)
      return (s.descending ? -1 : 1) * order
    })
  }
  const note = { sample: records.length, limit: source.limit }
  if (s.kind === 'table')
    return { ...note, headings: s.columns.map(title), rows: records.map((r) => s.columns.map((k) => r[k])) }
  const groups = new Map<string, RecordRow[]>()
  if (s.kind === 'number') groups.set(s.title, records)
  else
    for (const row of records) {
      const group = String(row[s.group]) || 'Belirtilmedi'
      if (!groups.has(group)) groups.set(group, [])
      groups.get(group)!.push(row)
    }
  const headings = [
    s.kind === 'number' ? 'Gösterge' : title(s.group),
    metrics[s.metric] + (s.metric === 'rows' ? '' : ' / ' + title(s.value)),
  ]
  function aggregate(items: RecordRow[]): Cell {
    if (s.metric === 'rows') return items.length
    const nums = items.map((row) => String(row[s.value]).trim()).filter(Boolean)
    if (nums.some((v) => !decimalValue.test(v)))
      throw new Problem(422, 'Toplam veya ortalama için sayısal bir sütun seçin.')
    const sum = nums.reduce((n, v) => n.add(v.replace(',', '.')), new Amount(0))
    const result = s.metric === 'sum' ? sum : nums.length ? sum.div(nums.length) : null
    if (!result) return ''
    const rounded = result.toDecimalPlaces(4)
    // Keep high-precision totals as exact text across JSON and Excel.
    return rounded.precision() > 15 ? rounded.toFixed() : rounded.toNumber()
  }
  if (s.kind === 'pivot' && s.cross) {
    const key = s.cross
    const axis = (r: RecordRow) => String(r[key]) || 'Belirtilmedi'
    const columns = Array.from(new Set(records.map(axis)))
    if (columns.length > 20)
      throw new Problem(422, 'Pivot için en fazla 20 farklı sütun değeri seçin. Filtreleri daraltın.')
    const pivotRow = (name: string, items: RecordRow[]) => [
      name,
      ...columns.map((c) => aggregate(items.filter((r) => axis(r) === c))),
      aggregate(items),
    ]
    // Averages in the margins use source records, never unweighted cell averages.
    const rows = Array.from(groups, ([name, items]) => pivotRow(name, items))
    if (records.length) rows.push(pivotRow('Genel', records))
    return {
      ...note,
      headings: [title(s.group) + ' × ' + title(key) + ' · ' + headings[1], ...columns, 'Genel'],
      rows,
    }
  }
  return { ...note, headings, rows: Array.from(groups, ([key, items]) => [key, aggregate(items)]) }
}

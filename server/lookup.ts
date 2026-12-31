import type { ReportParameter } from '../src/domain/board.ts'
import { visibleFields } from '../src/domain/formAccess.ts'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { Connection, Request, TYPES } from 'tedious'
import { z } from 'zod'
import type { Column, DataConnection, Lookup, LookupOption, SavedLookup } from '../src/domain/lookup.ts'
import type { Persona, Workflow } from '../src/domain/types.ts'
import { rowsOf } from '../src/domain/grid.ts'
import { formFieldsOf } from '../src/domain/engine.ts'
import { Problem } from './database.ts'

const name = z.string().trim().min(1).max(128)
const source = z.discriminatedUnion('driver', [
  z.object({
    driver: z.literal('sqlite'),
    id: name,
    path: name,
    tables: z.array(name).min(1),
    writable: z.array(name).default([]),
  }),
  z.object({
    driver: z.literal('mssql'),
    id: name,
    host: name,
    port: z.int().min(1).max(65535).default(1433),
    database: name,
    schema: name.default('dbo'),
    username: name,
    passwordVariable: name,
    tables: z.array(name).min(1),
    writable: z.array(name).default([]),
  }),
])
type Source = z.infer<typeof source>
const definition = z.strictObject({
  name,
  connection: name,
  table: name,
  extra: z
    .array(name.refine((c) => !c.startsWith('$') && !(c in Object.prototype)))
    .max(8)
    .optional(),
  valueColumn: name,
  labelColumn: name,
  join: z.object({ table: name, local: name, foreign: name }).optional(),
  filters: z
    .array(
      z.object({
        column: name,
        operator: z.enum(['eq', 'ne', 'gt', 'lt', 'contains', 'user', 'branch', 'department', 'selection']),
        value: z.string().max(256),
      }),
    )
    .max(6),
  descending: z.boolean(),
  limit: z.int().min(1).max(500),
})

function config() {
  const path = process.env.ISTRA_SQL_CONFIG
  const demo: Source = {
    id: 'IstraFlow',
    driver: 'sqlite',
    path: ':memory:',
    tables: ['Departmanlar', 'Hizmetler', 'Cihazlar', 'Stoklar'],
    writable: [],
  }
  if (!path) return [demo]
  try {
    const sources = z.array(source).parse(JSON.parse(readFileSync(path, 'utf8')))
    if (new Set([demo.id, ...sources.map((s) => s.id)]).size !== sources.length + 1) throw new Error()
    return [demo, ...sources]
  } catch {
    throw new Problem(503, 'Bağlantı ayarları okunamadı. Sunucu yapılandırmasını kontrol edin.')
  }
}

export function connections(): DataConnection[] {
  return config().map(({ id, driver, tables, writable }) => ({ id, driver, tables, writable }))
}

export function resolve(connection: string, table: string) {
  const src = config().find((item) => item.id === connection && item.tables.includes(table))
  if (!src) throw new Problem(422, 'Bu bağlantı veya tablo kullanılamıyor.')
  return src
}

function sqlite(src: Extract<Source, { driver: 'sqlite' }>) {
  if (src.id !== 'IstraFlow')
    return new DatabaseSync(src.path, { readOnly: true, enableDoubleQuotedStringLiterals: false })
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE Departmanlar (Kod TEXT, Ad TEXT, Aktif INTEGER);
    INSERT INTO Departmanlar VALUES ('IT','Bilgi Teknolojileri',1),('HR','İnsan Kaynakları',1),('FN','Finans',1),('OLD','Eski birim',0);
    CREATE TABLE Cihazlar (Kod TEXT, Ad TEXT, Birim TEXT);
    INSERT INTO Cihazlar VALUES ('PC1','Teknik bilgisayar','IT'),('PC2','Görüşme odası bilgisayarı','HR'),('PR1','Muhasebe yazıcısı','FN');
    CREATE TABLE Stoklar (Kod TEXT, Ad TEXT, Fiyat NUMERIC, Birim TEXT, Grup TEXT);
    INSERT INTO Stoklar VALUES ('STK001','Monitör',5000,'Adet','Donanım'),('STK002','Klavye',500,'Adet','Donanım'),('STK003','Ağ kablosu',42.5,'Metre','Ağ');
    CREATE TABLE Hizmetler (Kod TEXT, Ad TEXT, Kategori TEXT);
    INSERT INTO Hizmetler VALUES ('VPN','Uzaktan erişim','Ağ'),('PC','Bilgisayar','Donanım'),('NET','İnternet','Ağ');
  `)
  db.exec('PRAGMA query_only=ON')
  return db
}

export async function sqlServer(
  src: Extract<Source, { driver: 'mssql' }>,
  sql: string,
  values: (string | null)[],
  write = false,
) {
  const password = process.env[src.passwordVariable]
  if (!password) throw new Error('Missing connection secret')
  const connection = new Connection({
    server: src.host,
    authentication: { type: 'default', options: { userName: src.username, password } },
    options: {
      port: src.port,
      database: src.database,
      encrypt: true,
      trustServerCertificate: false,
      readOnlyIntent: !write,
      connectTimeout: 5000,
      requestTimeout: 8000,
    },
  })
  try {
    return await new Promise<unknown[][]>((ok, fail) => {
      const rows: unknown[][] = []
      connection.on('error', fail)
      connection.connect((err) => {
        if (err) return fail(err)
        const query = new Request(sql, (error) => (error ? fail(error) : ok(rows)))
        values.forEach((value, index) => query.addParameter('p' + index, TYPES.NVarChar, value))
        query.on('row', (columns) => rows.push(columns.map((column: { value: unknown }) => column.value)))
        connection.execSql(query)
      })
    })
  } finally {
    connection.close()
  }
}

const databaseError = () =>
  new Problem(503, 'Veri kaynağı okunamadı. Bağlantı, tablo ve filtreleri kontrol edin.')

export async function columns(connection: string, table: string): Promise<Column[]> {
  const src = resolve(connection, table)
  try {
    if (src.driver === 'mssql') {
      const rows = await sqlServer(
        src,
        'SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=@p0 AND TABLE_NAME=@p1 ORDER BY ORDINAL_POSITION',
        [src.schema, table],
      )
      return rows.map(([name, type]) => ({ name: String(name), type: String(type) }))
    }
    const db = sqlite(src)
    try {
      return db
        .prepare('SELECT name, type FROM pragma_table_info(?)')
        .all(table)
        .map((row) => ({ name: String(row.name), type: String(row.type) }))
    } finally {
      db.close()
    }
  } catch {
    throw databaseError()
  }
}

// Identifiers come only from the configured catalog and live schema.
// Values are separate parameters even for substring filters and the session ID.
export function buildQuery(
  lookup: Lookup,
  schema: Column[],
  actor: Persona,
  msSchema?: string,
  other: Column[] = [],
  selected?: Record<string, string>,
  parameters: ReportParameter[] = [],
) {
  const ms = msSchema !== undefined
  const quote = (identifier: string) =>
    ms ? '[' + identifier.replaceAll(']', ']]') + ']' : '"' + identifier.replaceAll('"', '""') + '"'
  const col = (field: string, joined = false) => {
    if (!(joined ? other : schema).some((c) => c.name === field))
      throw new Problem(422, 'Seçilen sütun bulunamadı.')
    return (lookup.join ? (joined ? 'j.' : 'b.') : '') + quote(field)
  }
  const prefix = ms ? quote(msSchema) + '.' : ''
  let table = prefix + quote(lookup.table)
  if (lookup.join) {
    const { table: related, local, foreign } = lookup.join
    table +=
      ' AS b INNER JOIN ' + prefix + quote(related) + ' AS j ON ' + col(local) + ' = ' + col(foreign, true)
  }
  const values: string[] = []
  const operators = {
    eq: '=',
    ne: '<>',
    gt: '>',
    lt: '<',
    user: '=',
    branch: '=',
    department: '=',
    selection: '=',
  }
  const key = col(lookup.valueColumn)
  const label = col(lookup.labelColumn, !!lookup.join)
  const where = [key + ' IS NOT NULL', label + ' IS NOT NULL']
  for (const filter of lookup.filters) {
    const column = col(filter.column)
    const param = ms ? '@p' + values.length : '?'
    const op = filter.operator
    // An admin preview has no parent form. Never relax profile-based restrictions.
    if (op === 'selection' && selected === undefined) continue
    const value =
      op === 'user'
        ? actor.id
        : op === 'branch' || op === 'department'
          ? actor[op]
          : op === 'selection'
            ? selected?.[filter.value]
            : filter.value
    if (!value && ['branch', 'department', 'selection'].includes(op)) {
      where.push('1=0')
      continue
    }
    values.push(value ?? '')
    if (filter.operator === 'contains') {
      where.push(ms ? `CHARINDEX(${param}, ${column}) > 0` : `instr(${column}, ${param}) > 0`)
    } else where.push(`${column} ${operators[filter.operator]} ${param}`)
  }
  const compare = { eq: '=', gt: '>', gte: '>=', lt: '<', lte: '<=' }
  for (const p of parameters) {
    if (!p.value.trim()) {
      if (p.required) throw new Problem(422, 'Zorunlu rapor parametrelerini doldurun.')
      continue
    }
    const column =
      p.column === '$value'
        ? key
        : p.column === '$label'
          ? label
          : lookup.extra?.includes(p.column)
            ? col(p.column)
            : null
    if (!column) throw new Problem(422, 'Rapor parametresi için geçersiz sütun.')
    const param = ms ? '@p' + values.length : '?'
    values.push(p.value.trim())
    if (p.operator === 'contains')
      where.push(
        ms ? 'CHARINDEX(' + param + ', ' + column + ') > 0' : 'instr(' + column + ', ' + param + ') > 0',
      )
    else where.push(column + ' ' + compare[p.operator] + ' ' + param)
  }
  const projection = (lookup.extra ?? []).map((name, i) => ', ' + col(name) + ' AS x' + i).join('')
  const top = ms ? `TOP (${lookup.limit}) ` : ''
  const limit = ms ? '' : ` LIMIT ${lookup.limit}`
  return {
    sql: `SELECT ${top}${key} AS v, ${label} AS l${projection} FROM ${table} WHERE ${where.join(' AND ')} ORDER BY ${label} ${lookup.descending ? 'DESC' : 'ASC'}, ${key}${limit}`,
    values,
  }
}

export async function queryLookup(
  lookup: Lookup,
  actor: Persona,
  selected?: Record<string, string>,
  parameters?: ReportParameter[],
): Promise<LookupOption[]> {
  const src = resolve(lookup.connection, lookup.table)
  const schema = await columns(lookup.connection, lookup.table)
  const other = lookup.join ? await columns(lookup.connection, lookup.join.table) : []
  const { sql, values } = buildQuery(
    lookup,
    schema,
    actor,
    src.driver === 'mssql' ? src.schema : undefined,
    other,
    selected,
    parameters,
  )
  let rows: unknown[][]
  try {
    if (src.driver === 'mssql') rows = await sqlServer(src, sql, values)
    else {
      const db = sqlite(src)
      try {
        const statement = db.prepare(sql)
        statement.setReadBigInts(true)
        rows = statement
          .all(...values)
          .map((row) => [row.v, row.l, ...(lookup.extra ?? []).map((_, i) => row['x' + i])])
      } finally {
        db.close()
      }
    }
  } catch {
    throw databaseError()
  }
  const seen = new Set<string>()
  return rows.map(([key, text, ...projected]) => {
    const value = String(key).trim()
    const label = String(text).trim()
    if (
      !value ||
      !label ||
      seen.has(value) ||
      value.length > 256 ||
      label.length > 512 ||
      typeof key === 'object' ||
      typeof text === 'object'
    ) {
      throw new Problem(422, 'Benzersiz ve kısa bir değer sütunu ile geçerli bir etiket sütunu seçin.')
    }
    seen.add(value)
    if (!lookup.extra?.length) return { value, label }
    const extra = Object.fromEntries(
      lookup.extra.map((column, i) => {
        const raw = projected[i]
        const result = raw instanceof Date ? raw.toISOString() : String(raw ?? '').trim()
        if (result.length > 512 || (raw != null && typeof raw === 'object' && !(raw instanceof Date))) {
          throw new Problem(422, 'Ek sütun için kısa bir metin veya sayı seçin.')
        }
        return [column, result]
      }),
    )
    return { value, label, extra }
  })
}

export function parseLookup(body: unknown) {
  const parsed = definition.safeParse(body)
  if (!parsed.success) throw new Problem(400, 'Veri kaynağı alanlarını kontrol edin.')
  if (
    parsed.data.filters.some(
      (f) => f.operator === 'selection' && (!f.value.trim() || f.value in Object.prototype),
    )
  ) {
    throw new Problem(422, 'Bağlı liste için üst alanın değişken adını girin.')
  }
  if (new Set(parsed.data.extra).size !== (parsed.data.extra?.length ?? 0))
    throw new Problem(422, 'Ek sütunları bir kez seçin.')
  return parsed.data
}

export function listLookups(db: DatabaseSync): SavedLookup[] {
  return db
    .prepare('SELECT id, definition FROM lookups ORDER BY name')
    .all()
    .map((row) => ({ ...parseLookup(JSON.parse(String(row.definition))), id: String(row.id) }))
}

export function saveLookup(db: DatabaseSync, actor: Persona, lookup: Lookup) {
  const id = randomUUID()
  const result = db
    .prepare('INSERT INTO lookups VALUES (?,?,?,?,?) ON CONFLICT(name) DO NOTHING')
    .run(id, lookup.name, JSON.stringify(lookup), actor.id, new Date().toISOString())
  if (!result.changes) throw new Problem(409, 'Veri kaynağı adı kullanılıyor.')
  return { ...lookup, id }
}

export function definitionById(db: DatabaseSync, id: string) {
  const row = db.prepare('SELECT definition FROM lookups WHERE id=?').get(id)
  if (!row) throw new Problem(422, 'Form veri kaynağı bulunamadı.')
  return parseLookup(JSON.parse(String(row.definition)))
}

// Dependencies point only to prior, always-visible choices, so no query can
// use an unvalidated selection, or depend on itself through a cycle.
export function linkLookups(db: DatabaseSync, workflow: Workflow) {
  const fields = formFieldsOf(workflow)
  const editable = new Set(
    workflow.nodes.flatMap((n) => (n.type === 'approval' ? (n.config.editable ?? []) : [])),
  )
  if (fields.filter((f) => !!f.lookupId).length > 8)
    throw new Problem(422, 'En fazla sekiz SQL alanı kullanın.')
  for (const [index, field] of fields.entries()) {
    if (field.fill) {
      const { from, column } = field.fill
      const parent = fields.find((f) => f.key === from && f.type === 'lookup')
      if (
        !parent?.lookupId ||
        editable.has(field.key) ||
        !['$label', '$value', ...(definitionById(db, parent.lookupId).extra ?? [])].includes(column)
      ) {
        throw new Problem(422, field.label + ' için SQL eşlemesini ve düzenleme izinlerini kontrol edin.')
      }
    }
    if (field.type !== 'lookup' && !(field.type==='grid' && field.lookupId)) continue
    const lookup = definitionById(db, field.lookupId ?? '')
    if(field.grid?.some(c=>c.bind && !['$value','$label',...lookup.extra??[]].includes(c.bind))){
      throw new Problem(422,field.label+' için geçersiz SQL sütunu.')
    }
    const dependency=field.grid?.find(c=>c.rowFilter)?.rowFilter
    if(dependency && (!lookup.extra?.includes(dependency.column) || fields.filter(f=>f.lookupId===field.lookupId).length!==1)){
      throw new Problem(422,field.label+' için ayrı bir SQL listesi ve geçerli filtre sütunu seçin.')
    }
    const parents = lookup.filters.filter((f) => f.operator === 'selection').map((f) => f.value)
    for (const key of parents) {
      if (
        !fields
          .slice(0, index)
          .some((f) => f.key === key && !f.visibleIf && ['lookup', 'select','radio'].includes(f.type)) ||
        editable.has(key)
      ) {
        throw new Problem(422, field.label + ' için önce sabit bir seçim alanı ekleyin. Üst alan — ' + key)
      }
    }
    field.parents = parents
  }
}

export async function formOptions(
  db: DatabaseSync,
  actor: Persona,
  workflow: Workflow,
  input: Record<string, unknown> = {},
  clientView = false,
) {
  const options = new Map<string, LookupOption[]>()
  const selected: Record<string, string> = Object.create(null)
  let remaining=16
  const fields = clientView ? visibleFields(formFieldsOf(workflow),actor) : formFieldsOf(workflow)
  for (const field of fields) {
    const value = typeof input[field.key] === 'string' ? String(input[field.key]).trim() : ''
    if ((field.type === 'select'||field.type==='radio') && field.choices?.includes(value)) selected[field.key] = value
    if (!field.lookupId || !['grid','lookup'].includes(field.type)) continue
    if (clientView && field.type==='grid' && !field.grid?.some(c=>c.type==='lookup')) continue
    if (!options.has(field.lookupId)) {
      const def = definitionById(db, field.lookupId)
      const used = new Set(
        fields.flatMap((f) =>
          f.fill &&
          fields.some((parent) => parent.key === f.fill?.from && parent.lookupId === field.lookupId)
            ? [f.fill.column]
            : [],
        ),
      )
      for(const f of fields) if(f.lookupId===field.lookupId) for(const c of f.grid??[]) if(c.bind) used.add(c.bind)
      def.extra = def.extra?.filter((c) => used.has(c))
      const missing = def.filters.some((f) => f.operator === 'selection' && !selected[f.value])
      const dependency=field.grid?.find(c=>c.rowFilter)?.rowFilter
      if(dependency && !missing){
        const parent=field.grid?.find(c=>c.key===dependency.key)
        let values:string[]
        try{
          values=[...new Set(rowsOf(value).map(row=>row[dependency.key]).filter(Boolean))]
        }catch{ throw new Problem(422,'Satır filtresi okunamadı.') }
        remaining-=values.length
        if(remaining<0)throw new Problem(422,'Formda en fazla 16 farklı satır filtresi kullanın.')
        const items:LookupOption[]=[]
        for(const rowValue of values){
          if(!parent?.choices?.includes(rowValue))throw new Problem(422,'Geçersiz satır filtresi.')
          const scoped:Lookup={...def, filters:[...def.filters,{column:dependency.column,operator:'eq',value:rowValue}]}
          const rows=await queryLookup(scoped,actor,selected)
          items.push(...rows.map(o=>({...o,rowValue})))
        }
        options.set(field.lookupId,items)
      }else options.set(field.lookupId, missing ? [] : await queryLookup(def, actor, selected))
    }
    if (options.get(field.lookupId)?.some((v) => v.value === value)) selected[field.key] = value
  }
  return options
}

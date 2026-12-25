import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { Connection, Request, TYPES } from 'tedious'
import { z } from 'zod'
import type { Column, DataConnection, Lookup, LookupOption, SavedLookup } from '../src/domain/lookup.ts'
import type { Persona, Workflow } from '../src/domain/types.ts'
import { formFieldsOf } from '../src/domain/engine.ts'
import { Problem } from './database.ts'

const name = z.string().trim().min(1).max(128)
const source = z.discriminatedUnion('driver', [
  z.object({ driver: z.literal('sqlite'), id: name, path: name, tables: z.array(name).min(1), writable: z.array(name).default([]) }),
  z.object({ driver: z.literal('mssql'), id: name, host: name, port: z.int().min(1).max(65535).default(1433),
    database: name, schema: name.default('dbo'), username: name, passwordVariable: name, tables: z.array(name).min(1), writable: z.array(name).default([]) }),
])
type Source = z.infer<typeof source>
const definition = z.strictObject({
  name, connection: name, table: name, valueColumn: name, labelColumn: name,
  filters: z.array(z.object({ column: name, operator: z.enum(['eq','ne','gt','lt','contains','user']),
    value: z.string().max(256) })).max(6),
  descending: z.boolean(), limit: z.int().min(1).max(500),
})

function config() {
  const path = process.env.ISTRA_SQL_CONFIG
  const demo: Source = { id: 'IstraFlow', driver: 'sqlite', path: ':memory:', tables: ['Departmanlar', 'Hizmetler'], writable: [] }
  if (!path) return [demo]
  try {
    const sources = z.array(source).parse(JSON.parse(readFileSync(path, 'utf8')))
    if (new Set([demo.id, ...sources.map(s => s.id)]).size !== sources.length + 1) throw new Error()
    return [demo, ...sources]
  } catch {
    throw new Problem(503, 'Bağlantı ayarları okunamadı. Sunucu yapılandırmasını kontrol edin.')
  }
}

export function connections(): DataConnection[] {
  return config().map(({ id, driver, tables, writable }) => ({ id, driver, tables, writable }))
}

export function resolve(connection: string, table: string) {
  const src = config().find(item => item.id === connection && item.tables.includes(table))
  if (!src) throw new Problem(422, 'Bu bağlantı veya tablo kullanılamıyor.')
  return src
}

function sqlite(src: Extract<Source, { driver: 'sqlite' }>) {
  if (src.id !== 'IstraFlow') return new DatabaseSync(src.path, { readOnly: true, enableDoubleQuotedStringLiterals: false })
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE Departmanlar (Kod TEXT, Ad TEXT, Aktif INTEGER);
    INSERT INTO Departmanlar VALUES ('IT','Bilgi Teknolojileri',1),('HR','İnsan Kaynakları',1),('FN','Finans',1),('OLD','Eski birim',0);
    CREATE TABLE Hizmetler (Kod TEXT, Ad TEXT, Kategori TEXT);
    INSERT INTO Hizmetler VALUES ('VPN','Uzaktan erişim','Ağ'),('PC','Bilgisayar','Donanım'),('NET','İnternet','Ağ');
  `)
  db.exec('PRAGMA query_only=ON')
  return db
}

export async function sqlServer(src: Extract<Source, { driver: 'mssql' }>, sql: string, values: (string|null)[], write = false) {
  const password = process.env[src.passwordVariable]
  if (!password) throw new Error('Missing connection secret')
  const connection = new Connection({
    server: src.host, authentication: { type: 'default', options: { userName: src.username, password } },
    options: { port: src.port, database: src.database, encrypt: true, trustServerCertificate: false,
      readOnlyIntent: !write, connectTimeout: 5000, requestTimeout: 8000 },
  })
  try {
    return await new Promise<unknown[][]>((ok, fail) => {
      const rows: unknown[][] = []
      connection.on('error', fail)
      connection.connect(err => {
        if (err) return fail(err)
        const query = new Request(sql, error => error ? fail(error) : ok(rows))
        values.forEach((value, index) => query.addParameter('p' + index, TYPES.NVarChar, value))
        query.on('row', columns => rows.push(columns.map((column: { value: unknown }) => column.value)))
        connection.execSql(query)
      })
    })
  } finally {
    connection.close()
  }
}

const databaseError = () => new Problem(503, 'Veri kaynağı okunamadı. Bağlantı, tablo ve filtreleri kontrol edin.')

export async function columns(connection: string, table: string): Promise<Column[]> {
  const src = resolve(connection, table)
  try {
    if (src.driver === 'mssql') {
      const rows = await sqlServer(src, 'SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=@p0 AND TABLE_NAME=@p1 ORDER BY ORDINAL_POSITION', [src.schema, table])
      return rows.map(([name, type]) => ({ name: String(name), type: String(type) }))
    }
    const db = sqlite(src)
    try {
      return db.prepare('SELECT name, type FROM pragma_table_info(?)').all(table)
        .map(row => ({ name: String(row.name), type: String(row.type) }))
    } finally { db.close() }
  } catch { throw databaseError() }
}

// Identifiers come only from the configured catalog and live schema.
// Values are separate parameters even for substring filters and the session ID.
export function buildQuery(lookup: Lookup, schema: Column[], actor: Persona, msSchema?: string) {
  const ms = msSchema !== undefined
  const quote = (identifier: string) => ms
    ? '[' + identifier.replaceAll(']', ']]') + ']'
    : '"' + identifier.replaceAll('"', '""') + '"'
  const col = (field: string) => {
    if (!schema.some(c => c.name === field)) throw new Problem(422, 'Seçilen sütun bulunamadı.')
    return quote(field)
  }
  const table = (ms ? quote(msSchema) + '.' : '') + quote(lookup.table)
  const values: string[] = []
  const operators = { eq: '=', ne: '<>', gt: '>', lt: '<', user: '=' }
  const key = col(lookup.valueColumn)
  const label = col(lookup.labelColumn)
  const where = [key + ' IS NOT NULL', label + ' IS NOT NULL']
  for (const filter of lookup.filters) {
    const column = col(filter.column)
    const param = ms ? '@p' + values.length : '?'
    values.push(filter.operator === 'user' ? actor.id : filter.value)
    if (filter.operator === 'contains') {
      where.push(ms ? `CHARINDEX(${param}, ${column}) > 0` : `instr(${column}, ${param}) > 0`)
    } else where.push(`${column} ${operators[filter.operator]} ${param}`)
  }
  const top = ms ? `TOP (${lookup.limit}) ` : ''
  const limit = ms ? '' : ` LIMIT ${lookup.limit}`
  return { sql: `SELECT ${top}${key} AS v, ${label} AS l FROM ${table} WHERE ${where.join(' AND ')} ORDER BY ${label} ${lookup.descending ? 'DESC' : 'ASC'}, ${key}${limit}`, values }
}

export async function queryLookup(lookup: Lookup, actor: Persona): Promise<LookupOption[]> {
  const src = resolve(lookup.connection, lookup.table)
  const schema = await columns(lookup.connection, lookup.table)
  const { sql, values } = buildQuery(lookup, schema, actor, src.driver === 'mssql' ? src.schema : undefined)
  let rows: unknown[][]
  try {
    if (src.driver === 'mssql') rows = await sqlServer(src, sql, values)
    else {
      const db = sqlite(src)
      try {
        const statement = db.prepare(sql)
        statement.setReadBigInts(true)
        rows = statement.all(...values).map(row => [row.v, row.l])
      } finally { db.close() }
    }
  } catch { throw databaseError() }
  const seen = new Set<string>()
  return rows.map(([key, text]) => {
    const value = String(key).trim()
    const label = String(text).trim()
    if (!value || !label || seen.has(value) || value.length > 256 || label.length > 512
      || typeof key === 'object' || typeof text === 'object') {
      throw new Problem(422, 'Benzersiz ve kısa bir değer sütunu ile geçerli bir etiket sütunu seçin.')
    }
    seen.add(value)
    return { value, label }
  })
}

export function parseLookup(body: unknown) {
  const parsed = definition.safeParse(body)
  if (!parsed.success) throw new Problem(400, 'Veri kaynağı alanlarını kontrol edin.')
  return parsed.data
}

export function listLookups(db: DatabaseSync): SavedLookup[] {
  return db.prepare('SELECT id, definition FROM lookups ORDER BY name').all()
    .map(row => ({ ...parseLookup(JSON.parse(String(row.definition))), id: String(row.id) }))
}

export function saveLookup(db: DatabaseSync, actor: Persona, lookup: Lookup) {
  const id = randomUUID()
  const result = db.prepare('INSERT INTO lookups VALUES (?,?,?,?,?) ON CONFLICT(name) DO NOTHING')
    .run(id, lookup.name, JSON.stringify(lookup), actor.id, new Date().toISOString())
  if (!result.changes) throw new Problem(409, 'Veri kaynağı adı kullanılıyor.')
  return { ...lookup, id }
}

export async function formOptions(db: DatabaseSync, actor: Persona, workflow: Workflow) {
  const options = new Map<string, LookupOption[]>()
  for (const field of formFieldsOf(workflow)) {
    if (!field.lookupId || options.has(field.lookupId)) continue
    const row = db.prepare('SELECT definition FROM lookups WHERE id=?').get(field.lookupId)
    if (!row) throw new Problem(422, 'Form veri kaynağı bulunamadı.')
    options.set(field.lookupId, await queryLookup(parseLookup(JSON.parse(String(row.definition))), actor))
  }
  return options
}

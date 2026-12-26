import { rowsOf, numeric, checkGrid, rowLimit } from '../src/domain/grid.ts'
import { DatabaseSync } from 'node:sqlite'
import { finishSql, formFieldsOf } from '../src/domain/engine.ts'
import { parseMutation, type Binding, type Mutation } from '../src/domain/mutation.ts'
import type { FormValues, Persona, WorkflowSnapshot } from '../src/domain/types.ts'
import { columns, resolve, sqlServer } from './lookup.ts'
import { Problem, readWorkspace, transaction, writeWorkspace } from './database.ts'

export function plan(config: Mutation, graph: WorkflowSnapshot) {
  let query: ReturnType<typeof parseMutation>
  try {
    query = parseMutation(config.statement)
  } catch (error) {
    throw new Problem(422, (error as Error).message)
  }
  const src = resolve(config.connection, query.table)
  if (!src.writable.includes(query.table))
    throw new Problem(403, 'Bu tablo için SQL yazma izni tanımlanmamış.')
  const fields = formFieldsOf(graph)
  const grid = fields.find((f) => f.key === config.each && f.type === 'grid')
  const rowKeys = new Set<string>()
  if (config.each) {
    if (!grid?.grid) throw new Problem(422, 'Satır kaynağı bulunamadı.')
    rowKeys.add('_rowNumber')
    for (const column of grid.grid) rowKeys.add('_row_' + column.key)
    if (fields.some((f) => rowKeys.has(f.key)))
      throw new Problem(422, 'Satır değişkeni ile form anahtarı çakışıyor.')
    if (query.operation === 'INSERT') {
      if (!query.bindings.some((b) => rowKeys.has(b.key)))
        throw new Problem(422, 'En az bir satır değişkeni seçin.')
    } else if (
      !query.where.some((b) => rowKeys.has(b.key)) ||
      !query.where.some((b) => ['_requestId', '_ownerId'].includes(b.key))
    ) {
      throw new Problem(422, 'Satır filtresi ile başvuru veya başvuran kimliği birlikte kullanılmalı.')
    }
  }
  for (const b of [...query.bindings, ...query.where]) {
    if (rowKeys.has(b.key)) continue
    if (b.key !== '_requestId' && b.key !== '_ownerId' && !fields.some((f) => f.key === b.key))
      throw new Problem(422, 'Formda bulunmayan SQL değişkeni @' + b.key)
  }
  return { query, src, grid }
}

// Derive the only admissible lookup key from the saved step. A SET
// assignment or a form-controlled filter is not a stable request identity.
export function requestColumn(query: ReturnType<typeof parseMutation>) {
  const pairs = query.operation === 'INSERT' ? query.bindings : query.where
  const ids = pairs.filter((b) => b.key === '_requestId')
  return ids.length === 1 ? ids[0].column : undefined
}

function identifier(value: string, ms: boolean) {
  return ms ? '[' + value.replaceAll(']', ']]') + ']' : '"' + value.replaceAll('"', '""') + '"'
}

export function presenceQuery(query: ReturnType<typeof parseMutation>, schema?: string) {
  const column = requestColumn(query)
  if (!column) throw new Problem(422, 'Bu adımda talep numarasına bağlı bir hedef sütunu yok.')
  const ms = schema !== undefined
  const table = (ms ? identifier(schema, true) + '.' : '') + identifier(query.table, ms)
  const cap = rowLimit + 1
  const target = table + ' WHERE ' + identifier(column, ms)
  return ms
    ? 'SELECT TOP (' + cap + ') 1 FROM ' + target + ' = @p0'
    : 'SELECT 1 FROM ' + target + ' = ? LIMIT ' + cap
}

export async function inspectTarget(config: Mutation, graph: WorkflowSnapshot, requestId: string) {
  const { query, src } = plan(config, graph)
  const sql = presenceQuery(query, src.driver === 'mssql' ? src.schema : undefined)
  let count: number
  try {
    if (src.driver === 'sqlite') {
      const target = new DatabaseSync(src.path, { readOnly: true, enableDoubleQuotedStringLiterals: false })
      try {
        count = target.prepare(sql).all(requestId).length
      } finally {
        target.close()
      }
    } else {
      count = (await sqlServer(src, sql, [requestId])).length
    }
  } catch {
    throw new Problem(
      503,
      'Hedef kontrol edilemedi. Bağlantıyı, okuma iznini ve hedef sütunu kontrol edin.',
    )
  }
  return { count: Math.min(count, rowLimit), more: count > rowLimit, checkedAt: new Date().toISOString() }
}

export function compileWrite(
  query: ReturnType<typeof parseMutation>,
  schema: string[],
  data: FormValues,
  owner?: string,
  offset = 0,
) {
  const ms = owner !== undefined
  const quote = (s: string) => identifier(s, ms)
  const table = (ms ? quote(owner) + '.' : '') + quote(query.table)
  const values: (string | number | null)[] = []
  function col(b: Binding) {
    if (!schema.includes(b.column)) throw new Problem(422, 'Sütun bulunamadı.')
    return quote(b.column)
  }
  function param(b: Binding) {
    const placeholder = ms ? '@p' + (values.length + offset) : '?'
    values.push(Object.hasOwn(data, b.key) ? data[b.key] : null)
    return placeholder
  }
  const pair = (b: Binding) => col(b) + ' = ' + param(b)
  const sql =
    query.operation === 'INSERT'
      ? 'INSERT INTO ' +
        table +
        ' (' +
        query.bindings.map(col).join(', ') +
        ') VALUES (' +
        query.bindings.map(param).join(', ') +
        ')'
      : (query.operation === 'UPDATE'
          ? 'UPDATE ' + table + ' SET ' + query.bindings.map(pair).join(', ')
          : 'DELETE FROM ' + table) +
        ' WHERE ' +
        query.where.map(pair).join(' AND ')
  return { sql, values }
}

// Only inspect the live schema. This endpoint never runs the generated DML.
export async function inspectWrite(config: Mutation, graph: WorkflowSnapshot) {
  const { query, src } = plan(config, graph)
  const schema = await columns(src.id, query.table)
  compileWrite(
    query,
    schema.map((c) => c.name),
    {},
    src.driver === 'mssql' ? src.schema : undefined,
  )
  return {
    operation: query.operation,
    table: query.table,
    parameters: [...new Set([...query.bindings, ...query.where].map((b) => b.key))],
  }
}

// Shared by the workflow writer and the isolated SQL Server check.
export function sqlServerBatch(statements: ReturnType<typeof compileWrite>[]) {
  const values = statements.flatMap((s) => s.values)
  if (!statements.length || values.length > 2000) throw new Error('Invalid SQL Server batch size')
  const sql = statements
    .map((c) => c.sql + "; IF @@ROWCOUNT <> 1 THROW 50001, 'Expected one row', 1;")
    .join('\n')
  return {
    sql: `SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;
        ${sql}
        COMMIT TRANSACTION;
      END TRY
      BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
      END CATCH`,
    values: values.map((v) => (v === null ? null : String(v))),
  }
}

export async function applyMutation(
  config: Mutation,
  graph: WorkflowSnapshot,
  data: FormValues,
  requestId: string,
  ownerId?: string,
) {
  const { query, src, grid } = plan(config, graph)
  const schema = (await columns(src.id, query.table)).map((c) => c.name)
  const base: FormValues = { ...data, _requestId: requestId }
  if (ownerId) base._ownerId = ownerId
  const records: FormValues[] = []
  if (grid?.grid) {
    const cols = grid.grid
    const rows = rowsOf(checkGrid(cols, String(data[grid.key] ?? '')))
    if (!rows.length) throw new Error('A row write requires a non-empty table')
    for (const [i, row] of rows.entries()) {
      const record: FormValues = { ...base, _rowNumber: i + 1 }
      for (const c of cols) {
        const value = row[c.key]
        if (!value) continue
        record['_row_' + c.key] = numeric(c) ? value.replace(',', '.') : value
      }
      records.push(record)
    }
  } else records.push(base)
  let offset = 0
  const filters = new Set<string>()
  const statements = records.map((record) => {
    if (query.where.some((b) => !Object.hasOwn(record, b.key) || record[b.key] === ''))
      throw new Error('Missing filter value')
    if (query.where.length) {
      const filter = JSON.stringify(query.where.map((b) => record[b.key]))
      if (filters.has(filter)) throw new Error('Repeated row filter')
      filters.add(filter)
    }
    const command = compileWrite(
      query,
      schema,
      record,
      src.driver === 'mssql' ? src.schema : undefined,
      offset,
    )
    offset += command.values.length
    return command
  })
  if (src.driver === 'sqlite') {
    const external = new DatabaseSync(src.path, { enableDoubleQuotedStringLiterals: false })
    try {
      transaction(external, () => {
        const statement = external.prepare(statements[0].sql)
        for (const command of statements) {
          if (statement.run(...command.values).changes !== 1) throw new Error('Expected one row')
        }
      })
    } finally {
      external.close()
    }
  } else {
    const batch = sqlServerBatch(statements)
    await sqlServer(src, batch.sql, batch.values, true)
  }
  return query.operation
}

// A committed, parked execution is the durable intent. Only the command that
// reached it can claim it. Never replay a write after a timeout or process exit.
export async function runWrites(db: DatabaseSync, actor: Persona | null, executionId: string) {
  for (;;) {
    const job = transaction(db, () => {
      const { state } = readWorkspace(db)
      const execution = state.executions.find((e) => e.id === executionId && e.status === 'running')
      const node = execution?.workflowSnapshot.nodes.find((n) => n.id === execution.currentNodeId)
      if (!execution || node?.type !== 'sql') return
      const request = state.requests.find((r) => r.id === execution.requestId)!
      const claim = db
        .prepare("INSERT OR IGNORE INTO writes VALUES (?,?,?, 'pending', ?)")
        .run(execution.id, node.id, request.id, new Date().toISOString())
      if (!claim.changes) return
      return { node, execution, request }
    })
    if (!job) return
    let operation = ''
    try {
      operation = await applyMutation(
        job.node.config,
        job.execution.workflowSnapshot,
        job.request.formData,
        job.request.id,
        job.request.ownerId,
      )
    } catch {
      /* Raw database errors may contain customer data. */
    }
    transaction(db, () => {
      const { revision, state } = readWorkspace(db)
      const execution = state.executions.find((e) => e.id === executionId)!
      if (execution.currentNodeId !== job.node.id) throw new Error('Unexpected write position')
      finishSql(state, execution, !!operation, operation)
      db.prepare('UPDATE writes SET status=? WHERE execution=? AND node=?').run(
        operation || 'check',
        executionId,
        job.node.id,
      )
      writeWorkspace(db, actor, operation || 'checkSql', job.request.id, revision + 1, state)
    })
    if (!operation) return
  }
}

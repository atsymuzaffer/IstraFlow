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
  for (const b of [...query.bindings, ...query.where]) {
    if (b.key !== '_requestId' && b.key !== '_ownerId' && !fields.some((f) => f.key === b.key))
      throw new Problem(422, 'Formda bulunmayan SQL değişkeni @' + b.key)
  }
  return { query, src }
}

export function compileWrite(
  query: ReturnType<typeof parseMutation>,
  schema: string[],
  data: FormValues,
  owner?: string,
) {
  const ms = owner !== undefined
  const quote = (s: string) =>
    ms ? '[' + s.replaceAll(']', ']]') + ']' : '"' + s.replaceAll('"', '""') + '"'
  const table = (ms ? quote(owner) + '.' : '') + quote(query.table)
  const values: (string | number | null)[] = []
  function col(b: Binding) {
    if (!schema.includes(b.column)) throw new Problem(422, 'Sütun bulunamadı.')
    return quote(b.column)
  }
  function param(b: Binding) {
    const placeholder = ms ? '@p' + values.length : '?'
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

export async function applyMutation(
  config: Mutation,
  graph: WorkflowSnapshot,
  data: FormValues,
  requestId: string,
  ownerId?: string,
) {
  const { query, src } = plan(config, graph)
  const schema = await columns(src.id, query.table)
  const valuesToBind = { ...data, _requestId: requestId }
  if (ownerId) Object.assign(valuesToBind, { _ownerId: ownerId })
  if (query.where.some((b) => !Object.hasOwn(valuesToBind, b.key))) throw new Error('Missing filter value')
  const { sql, values } = compileWrite(
    query,
    schema.map((c) => c.name),
    valuesToBind,
    src.driver === 'mssql' ? src.schema : undefined,
  )
  if (src.driver === 'sqlite') {
    const external = new DatabaseSync(src.path, { enableDoubleQuotedStringLiterals: false })
    try {
      transaction(external, () => {
        if (external.prepare(sql).run(...values).changes !== 1) throw new Error('Expected one row')
      })
    } finally {
      external.close()
    }
  } else {
    await sqlServer(
      src,
      `SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;
        ${sql};
        IF @@ROWCOUNT <> 1 THROW 50001, 'Expected one row', 1;
        COMMIT TRANSACTION;
      END TRY
      BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
      END CATCH`,
      values.map((v) => (v === null ? null : String(v))),
      true,
    )
  }
  return query.operation
}

// A committed, parked execution is the durable intent. Only the command that
// reached it can claim it. Never replay a write after a timeout or process exit.
export async function runWrites(db: DatabaseSync, actor: Persona, executionId: string) {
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

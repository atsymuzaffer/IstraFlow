import type { DatabaseSync } from 'node:sqlite'
import { parseMutation } from '../src/domain/mutation.ts'
import { permitted } from '../src/domain/access.ts'
import type { Persona } from '../src/domain/types.ts'
import type { TableUse } from '../src/domain/lookup.ts'
import { readWorkspace } from './database.ts'
import { listLookups } from './lookup.ts'
import { isActive } from './workflows.ts'

// Check references to one table against its metadata. Do not materialize
// business values or disclose write steps to read-only source designers.
export function tableUsage(
  db: DatabaseSync,
  actor: Persona,
  connection: string,
  table: string,
  schema: string[],
  writable: boolean,
) {
  const uses: TableUse[] = []
  const check = (kind: TableUse['kind'], label: string, required: string[]) => {
    const missing = [...new Set(required.filter((name) => !schema.includes(name)))]
    uses.push({ kind, label, missing, blocked: kind === 'write' && !writable })
  }
  for (const lookup of listLookups(db)) {
    if (lookup.connection !== connection) continue
    const required: string[] = []
    if (lookup.table === table) {
      required.push(
        lookup.valueColumn,
        lookup.join?.local ?? lookup.labelColumn,
        ...(lookup.extra ?? []),
        ...lookup.filters.map((f) => f.column),
      )
    }
    if (lookup.join?.table === table) required.push(lookup.join.foreign, lookup.labelColumn)
    if (required.length) check('lookup', lookup.name, required)
  }
  const writes = permitted(actor, 'design') && permitted(actor, 'write')
  if (writes) {
    for (const process of readWorkspace(db).state.workflows.filter(isActive)) {
      for (const node of process.nodes) {
        if (node.type !== 'sql' || node.config.connection !== connection) continue
        const query = parseMutation(node.config.statement)
        if (query.table !== table) continue
        check(
          'write',
          process.name + ' v' + (process.version ?? 1) + ' · ' + (node.label || query.operation),
          [...query.bindings, ...query.where].map((b) => b.column),
        )
      }
    }
  }
  return { uses, writes, columns: schema.length, at: new Date().toISOString() }
}

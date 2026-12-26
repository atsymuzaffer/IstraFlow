import type { DatabaseSync } from 'node:sqlite'
import type { Persona } from '../src/domain/types.ts'
import { digest } from './auth.ts'
import { visibleState } from './commands.ts'
import { readWorkspace } from './database.ts'

// Only cache the parsed input to read-only projections. Never cache a
// personalized response or hand the shared object to a command.
function snapshot(db: DatabaseSync, changes: number, version: number) {
  const { state, revision } = readWorkspace(db)
  const deadlines: number[] = []
  for (const e of state.executions) {
    if (e.status !== 'running' || !e.delegateId || e.returned) continue
    const node = e.workflowSnapshot.nodes.find((n) => n.id === e.currentNodeId)
    if (node?.type === 'approval')
      deadlines.push(Date.parse(e.updatedAt) + (node.config.deadline ?? 24) * 3600000)
  }
  deadlines.sort((a, b) => a - b)
  return { revision, state, deadlines, changes, version }
}

const snapshots = new WeakMap<DatabaseSync, ReturnType<typeof snapshot>>()
function current(db: DatabaseSync) {
  // Detect updates from both this connection and other SQLite connections.
  // Do not retain state loaded within a transaction that may roll back.
  const version = Number(db.prepare('PRAGMA data_version').get()?.data_version)
  const meta = db.prepare('SELECT revision,total_changes() AS changes FROM workspace WHERE id=1').get()
  const changes = Number(meta?.changes)
  const cached = snapshots.get(db)
  if (
    cached &&
    cached.revision === meta?.revision &&
    cached.changes === changes &&
    cached.version === version
  )
    return cached
  const result = snapshot(db, changes, version)
  if (!db.isTransaction) snapshots.set(db, result)
  return result
}

// Delegations expire even when nobody writes to the workspace.
function elapsed(deadlines: number[], now: number) {
  let left = 0,
    right = deadlines.length
  while (left < right) {
    const middle = Math.floor((left + right) / 2)
    if (deadlines[middle] <= now) left = middle + 1
    else right = middle
  }
  return left
}

export function workspaceView(db: DatabaseSync, actor: Persona, previous?: unknown) {
  const { state, revision, deadlines } = current(db)
  const watch = digest(JSON.stringify([actor, revision, elapsed(deadlines, Date.now())]))
  const info = { userId: actor.id, revision, watch }
  return previous === watch ? info : { ...info, state: visibleState(state, actor) }
}

export function currentView(db: DatabaseSync, actor: Persona) {
  const {state,revision}=current(db)
  return {revision,state:visibleState(state,actor)}
}

import type { DatabaseSync } from 'node:sqlite'
import { resumeTimer } from '../src/domain/engine.ts'
import { readWorkspace, transaction, writeWorkspace } from './database.ts'
import { runWrites } from './mutation.ts'

// No in-memory queue to lose on restart. Recheck the parked step while
// holding the write lock so concurrent workers cannot advance it twice.
export async function tickTimers(db: DatabaseSync, now = Date.now()) {
  const jobs = transaction(db, () => {
    const { state, revision } = readWorkspace(db)
    const resumed = state.executions.filter((e) => resumeTimer(state, e, now))
    if (!resumed.length) return []
    writeWorkspace(db, null, 'timer', resumed.map((e) => e.requestId).join(', '), revision + 1, state)
    return resumed
      .filter(
        (e) =>
          e.status === 'running' &&
          e.workflowSnapshot.nodes.some((n) => n.id === e.currentNodeId && n.type === 'sql'),
      )
      .map((e) => e.id)
  })
  for (const id of jobs) await runWrites(db, null, id)
}

export function startTimers(db: DatabaseSync) {
  let busy = false
  async function check() {
    if (busy) return
    busy = true
    try {
      await tickTimers(db)
    } catch {
      console.error('Workflow timer check failed. Inspect the workspace and SQL write journal.')
    } finally {
      busy = false
    }
  }
  void check()
  setInterval(check, 15000).unref()
}

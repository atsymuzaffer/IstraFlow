import { tickCoverage } from './coverage.ts'
import { tickSchedules } from './schedules.ts'
import type { DatabaseSync } from 'node:sqlite'
import { resumeTimer } from '../src/domain/engine.ts'
import { readWorkspace, transaction, writeWorkspace } from './database.ts'
import { driveProcesses, readyProcesses } from './processes.ts'

// No in-memory queue to lose on restart. Recheck the parked step while
// holding the write lock so concurrent workers cannot advance it twice.
export async function tickTimers(db: DatabaseSync, now = Date.now()) {
  tickCoverage(db,now)
  await tickSchedules(db,now)
  const jobs = transaction(db, () => {
    const { state, revision } = readWorkspace(db)
    const resumed = state.executions.filter((e) => resumeTimer(state, e, now))
    if (resumed.length)
      writeWorkspace(db, null, 'timer', resumed.map((e) => e.requestId).join(', '), revision + 1, state)
    const ready = new Map(readyProcesses(state, now).map((e) => [e.id, false]))
    for (const e of resumed) ready.set(e.id, true)
    return ready
  })
  for (const [id, fresh] of jobs) await driveProcesses(db, null, id, now, fresh)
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

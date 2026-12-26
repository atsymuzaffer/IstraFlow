import { backup, DatabaseSync } from 'node:sqlite'
import { openSync, closeSync } from 'node:fs'
import { readWorkspace, openDatabase } from './database.ts'

/** Never overwrite a workspace or a previous backup. A failed copy must be discarded. */
export async function snapshot(source: string, target: string) {
  const input = new DatabaseSync(source, { readOnly: true })
  try {
    if (!input.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='workspace'").get()) {
      throw new Error('Source is not a workspace')
    }
    closeSync(openSync(target, 'wx', 0o600))
    await backup(input, target)
  } finally {
    input.close()
  }
  const copy = openDatabase(target)
  try {
    copy.exec('DELETE FROM sessions')
    if (
      copy.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
      copy.prepare('PRAGMA foreign_key_check').get()
    )
      throw new Error('Invalid backup')
    const { revision, state } = readWorkspace(copy)
    const accounts = copy.prepare('SELECT COUNT(*) AS n FROM users').get()?.n
    const unresolved = copy
      .prepare("SELECT COUNT(*) AS n FROM writes WHERE status IN ('pending','check')")
      .get()?.n
    return {
      revision,
      accounts,
      requests: state.requests.length,
      executions: state.executions.length,
      unresolved,
    }
  } finally {
    copy.close()
  }
}

if (import.meta.main) {
  const [source, target] = process.argv.slice(2)
  if (!source || !target) throw new Error('Supply an existing source and a new destination path')
  process.umask(0o077)
  console.log(await snapshot(source, target))
}

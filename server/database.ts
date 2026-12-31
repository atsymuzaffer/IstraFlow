import { syncCoverage } from './coverage.ts'
import { encodeWorkspace, decodeWorkspace } from './workspaceCodec.ts'
import { DatabaseSync } from 'node:sqlite'
import { seedAppState } from '../src/domain/seed.ts'
import { isAppState } from '../src/domain/service.ts'
import type { AppState, Persona } from '../src/domain/types.ts'

export class Problem extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function transaction<T>(db: DatabaseSync, operation: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = operation()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function openDatabase(path = process.env.ISTRA_DB || 'istra.sqlite') {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON')
  transaction(db, () => {
    const version = db.prepare('PRAGMA user_version').get()?.user_version
    if (version === 13) return
    if (typeof version !== 'number' || version < 0 || version > 12) throw new Error('Unsupported database version')
    if (version === 0) initialize(db)
    if (version < 2) db.exec(`
      CREATE TABLE files (
        id TEXT PRIMARY KEY, request_id TEXT NOT NULL, name TEXT NOT NULL, content BLOB NOT NULL
      ) STRICT;
      PRAGMA user_version=2;
    `)
    if (version < 3) db.exec(`
      CREATE TABLE lookups (
        id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, definition TEXT NOT NULL,
        author TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
      ) STRICT;
      PRAGMA user_version=3;
    `)
    if (version < 4) db.exec(`
      CREATE TABLE staff (
        user_id TEXT PRIMARY KEY REFERENCES users(id), active INTEGER NOT NULL,
        reset INTEGER NOT NULL, profile TEXT NOT NULL
      ) STRICT;
      CREATE TABLE drafts (
        user_id TEXT REFERENCES users(id), workflow TEXT, content TEXT NOT NULL, updated TEXT NOT NULL,
        PRIMARY KEY(user_id,workflow)
      ) STRICT;
      CREATE TABLE writes (
        execution TEXT, node TEXT, request_id TEXT NOT NULL, status TEXT NOT NULL, started TEXT NOT NULL,
        PRIMARY KEY(execution,node)
      ) STRICT;
      PRAGMA user_version=4;
    `)
    if (version < 5) db.exec(`
      CREATE TABLE pins (
        user_id TEXT NOT NULL REFERENCES users(id), family TEXT NOT NULL,
        PRIMARY KEY(user_id, family)
      ) STRICT;
      PRAGMA user_version=5;
    `)
    // A null actor denotes a server action, without creating a login account.
    if(version<6) db.exec(`
      ALTER TABLE audit RENAME TO previous_audit;
      CREATE TABLE audit (
        revision INTEGER PRIMARY KEY, actor TEXT REFERENCES users(id),
        action TEXT NOT NULL, target TEXT NOT NULL, at TEXT NOT NULL
      ) STRICT;
      INSERT INTO audit SELECT * FROM previous_audit;
      DROP TABLE previous_audit;
      CREATE TABLE read_notices (
        user_id TEXT NOT NULL REFERENCES users(id), notice TEXT NOT NULL,
        PRIMARY KEY(user_id, notice)
      ) STRICT;
      PRAGMA user_version=6;
    `)
    if (version < 7) db.exec(`
      CREATE TABLE submissions (
        user_id TEXT NOT NULL REFERENCES users(id), key TEXT NOT NULL,
        fingerprint TEXT NOT NULL, request_id TEXT NOT NULL,
        PRIMARY KEY(user_id, key)
      ) STRICT;
      PRAGMA user_version=7;
    `)
    if (version < 8) db.exec(`
      CREATE TABLE write_reviews (
        revision INTEGER PRIMARY KEY REFERENCES audit(revision),
        execution TEXT NOT NULL, node TEXT NOT NULL, request_id TEXT NOT NULL,
        observed TEXT NOT NULL, reviewer TEXT NOT NULL, note TEXT NOT NULL,
        decision TEXT NOT NULL CHECK(decision IN ('note','applied','absent','reopen'))
      ) STRICT;
      CREATE INDEX reviews_by_step ON write_reviews(execution,node,revision DESC);
      PRAGMA user_version=8;
    `)
    if (version < 9) db.exec(`
      CREATE TABLE mail_deliveries (
        user_id TEXT NOT NULL REFERENCES users(id), notice TEXT NOT NULL,
        batch TEXT NOT NULL, claimed_at TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('sending','accepted','check')),
        PRIMARY KEY(user_id,notice)
      ) STRICT;
      CREATE INDEX deliveries_by_batch ON mail_deliveries(batch);
      PRAGMA user_version=9;
    `)
    if (version < 10) db.exec(`
      CREATE TABLE IF NOT EXISTS draft_edits (
        workflow TEXT NOT NULL, revision INTEGER PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(id),
        before TEXT NOT NULL, after TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE INDEX IF NOT EXISTS edits_by_workflow ON draft_edits(workflow, revision);
      CREATE TABLE IF NOT EXISTS deliveries (
        entry TEXT PRIMARY KEY, execution TEXT NOT NULL, node TEXT NOT NULL,
        started INTEGER NOT NULL, status TEXT NOT NULL, code INTEGER
      ) STRICT;
      CREATE TABLE IF NOT EXISTS schedules (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), workflow TEXT NOT NULL,
        payload TEXT NOT NULL, due INTEGER NOT NULL, interval_days INTEGER NOT NULL,
        occurrence TEXT NOT NULL, status TEXT NOT NULL, last_request TEXT
      ) STRICT;
      CREATE INDEX IF NOT EXISTS schedules_due ON schedules(status, due);
      CREATE TABLE IF NOT EXISTS leave_plans (
        id TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES users(id), substitute TEXT NOT NULL REFERENCES users(id),
        starts INTEGER NOT NULL, ends INTEGER NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE TABLE IF NOT EXISTS dashboards (
        user_id TEXT PRIMARY KEY REFERENCES users(id), version INTEGER NOT NULL, settings TEXT NOT NULL
      ) STRICT;
      PRAGMA user_version=10;
    `)
    if (version < 11) db.exec(`
      CREATE TABLE IF NOT EXISTS form_files (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id),
        name TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL, created INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS form_files_by_owner ON form_files(owner,created);
      PRAGMA user_version=11;
    `)
    if (!db.prepare("SELECT 1 FROM pragma_table_info('deliveries') WHERE name='receipt'").get())
      db.exec('ALTER TABLE deliveries ADD COLUMN receipt TEXT')
    db.exec(`
      CREATE TABLE IF NOT EXISTS incoming_mail (
        id TEXT PRIMARY KEY, message_key TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES users(id), workflow TEXT NOT NULL,
        sender TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
        received INTEGER NOT NULL, closed INTEGER, request_id TEXT
      ) STRICT;
      CREATE INDEX IF NOT EXISTS mail_queue ON incoming_mail(user_id,closed,received);
      PRAGMA user_version=13;
    `)
  })
  return db
}

function initialize(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      role TEXT NOT NULL, salt TEXT NOT NULL, hash BLOB NOT NULL
    ) STRICT;
    CREATE TABLE sessions (
      digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
      expires INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE workspace (
      id INTEGER PRIMARY KEY CHECK (id=1), revision INTEGER NOT NULL, state TEXT NOT NULL
    ) STRICT;
    CREATE TABLE audit (
      revision INTEGER PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(id),
      action TEXT NOT NULL, target TEXT NOT NULL, at TEXT NOT NULL
    ) STRICT;
    PRAGMA user_version=1;
  `)
  db.prepare('INSERT INTO workspace VALUES (1,0,?)').run(
    JSON.stringify({ ...seedAppState(), personas: [] }),
  )
}

export function readWorkspace(db: DatabaseSync) {
  const row = db.prepare('SELECT revision,state FROM workspace WHERE id=1').get()
  const state=decodeWorkspace(String(row?.state))
  return { revision: Number(row?.revision), state }
}

// Resolve personal assignment once on entry. The existing role pool remains
// the fallback when no eligible person matches the requested scope.
function assignApprovals(db: DatabaseSync, state: AppState) {
  const load = new Map<string, number>()
  const count = (id: string) => load.get(id) ?? 0
  for (const e of state.executions) {
    if (e.status === 'running' && !e.returned && e.delegateId) load.set(e.delegateId, count(e.delegateId) + 1)
  }
  for (const execution of state.executions) {
    if (execution.status !== 'running' || execution.delegateId || execution.returned) continue
    const node = execution.workflowSnapshot.nodes.find(n => n.id === execution.currentNodeId)
    if (node?.type !== 'approval' || !(node.config.supervisor || node.config.routing)) continue
    const event = state.historyEvents.findLast(h => h.executionId === execution.id)
    if (event?.type !== 'node-entered' || event.data?.assignmentChecked) continue
    const owner = state.requests.find(r => r.id === execution.requestId)?.ownerId
    if (!owner) continue
    const { role, routing } = node.config
    const path = '$.' + (routing ?? 'manager')
    const candidates = db.prepare(`SELECT u.id,u.name FROM staff s JOIN users u ON u.id<>s.user_id
      LEFT JOIN staff m ON m.user_id=u.id
      WHERE s.user_id=? AND coalesce(m.active,1)=1 AND coalesce(m.reset,0)=0
      AND (u.role=? OR ? IN (SELECT value FROM json_each(m.profile,'$.roles')))
      AND trim(json_extract(s.profile,?))<>''
      AND json_extract(s.profile,?)=CASE WHEN ?='$.manager' THEN u.id ELSE json_extract(m.profile,?) END
      ORDER BY u.login`).all(owner,role,role,path,path,path,path)
    const recipient = candidates.sort((a,b) => count(String(a.id)) - count(String(b.id)))[0]
    event.data = { ...event.data, assignmentChecked: true, role, routing: routing ?? 'manager' }
    if (recipient) {
      const id = String(recipient.id)
      execution.delegateId = id
      event.data.recipient = recipient.name
      load.set(id, count(id)+1)
    }
  }
}

// Keep the revision check, state update and audit insert in the same transaction.
export function writeWorkspace(db: DatabaseSync, actor: Persona | null, action: string,
  target: string, revision: number, state: AppState,now=Date.now()) {
  assignApprovals(db,state)
  syncCoverage(db,state,now)
  if (!isAppState(state)) throw new Error('Invalid command result')
  db.prepare('UPDATE workspace SET revision=?,state=? WHERE id=1')
    .run(revision, encodeWorkspace(state))
  db.prepare('INSERT INTO audit VALUES (?,?,?,?,?)')
    .run(revision, actor?.id ?? null, action, target, new Date().toISOString())
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodeWorkspace, encodeWorkspace } from './workspaceCodec.ts'
import { dispatch } from './commands.ts'
import { openDatabase, readWorkspace } from './database.ts'
import { seedAppState } from '../src/domain/seed.ts'
import { submitRequest } from '../src/domain/engine.ts'

function fixture() {
  let state = seedAppState()
  const actor = state.personas[0]
  for (let i = 0; i < 3; i++) {
    if (i === 2) state.workflows[0].nodes[0].label = 'Edited after submission'
    state = submitRequest(state, {
      actor,
      workflowId: state.workflows[0].id,
      formData: { product: 'Test', quantity: 1, unitPrice: 1 },
    }).state
  }
  return JSON.parse(JSON.stringify(state)) as typeof state
}

test('snapshot sharing uses equal content, preserves historical differences and stays private to storage', () => {
  const state = fixture()
  const legacy = decodeWorkspace(JSON.stringify(state))
  const compact = encodeWorkspace(legacy)
  const restored = decodeWorkspace(compact)
  assert.deepEqual(restored, state)
  assert.equal(JSON.parse(compact).snapshots.length, 2)
  const [first, second, third] = restored.executions
  assert.equal(first.workflowSnapshot, second.workflowSnapshot)
  assert.notEqual(first.workflowSnapshot, third.workflowSnapshot)
  assert.ok(Object.isFrozen(first.workflowSnapshot.nodes[0]))
  assert.equal(encodeWorkspace(restored), compact)
  assert.equal(Object.hasOwn(restored, 'snapshots'), false)
  for (const bad of [null, 0.25, -1, 2, '1', {}]) {
    const data = JSON.parse(compact)
    data.executions[0].workflowSnapshot = bad
    assert.throws(() => decodeWorkspace(JSON.stringify(data)))
  }
  const invalid = JSON.parse(compact)
  invalid.snapshots[0].nodes[0].type = 'invalid'
  assert.throws(() => decodeWorkspace(JSON.stringify(invalid)))
})

test('a version 6 file with inline graphs upgrades, accepts a new submission and reopens without replaying it', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'v6-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const path = join(folder, 'old.sqlite')
  const db = openDatabase(path)
  const old = fixture()
  const actor = old.personas[0]
  db.prepare("INSERT INTO users VALUES (?,?,?,?,'',x'00')").run(actor.id, 'user', actor.name, actor.role)
  db.prepare('UPDATE workspace SET state=?').run(JSON.stringify(old))
  db.exec('DROP TABLE mail_deliveries; DROP TABLE write_reviews; DROP TABLE submissions; PRAGMA user_version=6')
  db.close()
  const updated = openDatabase(path)
  const input = {
    revision: 0,
    userId: actor.id,
    command: {
      action: 'submitRequest',
      workflowId: old.workflows[0].id,
      formData: { product: 'Extra', quantity: 1, unitPrice: 3 },
      submissionId: crypto.randomUUID(),
    },
  }
  try {
    assert.deepEqual(readWorkspace(updated).state, old)
    dispatch(updated, actor, input)
  } finally {
    updated.close()
  }
  const reopened = openDatabase(path)
  try {
    assert.equal(dispatch(reopened, actor, input).replayed, true)
    const after = readWorkspace(reopened)
    assert.equal(after.revision, 1)
    assert.equal(after.state.requests.length, 4)
    assert.deepEqual(after.state.executions.slice(0, 3), old.executions)
  } finally {
    reopened.close()
  }
})

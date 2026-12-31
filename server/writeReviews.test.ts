import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from './api.ts'
import { digest } from './auth.ts'
import { snapshot } from './backup.ts'
import { dispatch } from './commands.ts'
import { openDatabase, readWorkspace } from './database.ts'
import { parseMutation } from '../src/domain/mutation.ts'
import { presenceQuery, runWrites } from './mutation.ts'
import { inspectReviewedTarget, reviewWrite, writeJournal } from './writeReviews.ts'
import type { JournalEntry, JournalPage } from '../src/domain/writeReviews.ts'

const admin = { id: 'admin', role: 'Admin', name: 'Ece' }
const owner = { id: 'owner', role: 'Requester', name: 'Owner' }
const manager = { id: 'manager', role: 'Manager', name: 'Manager' }
const second = { id: 'other', role: 'Admin', name: 'Deniz' }

async function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'write-log-'))
  const file = join(root, 'work.db')
  const db = openDatabase(file)
  const path = join(root, 'erp.db')
  const target = new DatabaseSync(path)
  const config = process.env.ISTRA_SQL_CONFIG
  process.env.ISTRA_SQL_CONFIG = join(root, 'config.json')
  writeFileSync(
    process.env.ISTRA_SQL_CONFIG,
    JSON.stringify([{ id: 'ERP', driver: 'sqlite', path, tables: ['Sales'], writable: ['Sales'] }]),
  )
  const server = createApp(db).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    db.close()
    target.close()
    if (config === undefined) delete process.env.ISTRA_SQL_CONFIG
    else process.env.ISTRA_SQL_CONFIG = config
    rmSync(root, { recursive: true })
  })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const url = 'http://127.0.0.1:' + address.port + '/api/'
  function call(user: string, route: string, body?: object) {
    return fetch(url + route, {
      method: body ? 'POST' : 'GET',
      headers: { cookie: 'istra=' + user, 'X-Istra': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  }
  target.exec("CREATE TABLE Sales (Id TEXT PRIMARY KEY, Name TEXT CHECK(Name='ok'))")
  for (const a of [admin, owner, manager, second]) {
    db.prepare("INSERT INTO users VALUES (?,?,?,?,'',x'00')").run(a.id, a.id, a.name, a.role)
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(a.id), a.id, Date.now() + 90000)
  }
  function issue(actor: typeof admin, command: object) {
    return dispatch(db, actor, { userId: actor.id, revision: readWorkspace(db).revision, command })
  }
  function idOf(command: object) {
    return (issue(admin, command).result as { id: string }).id
  }
  const workflowId = idOf({ action: 'createProcess', template: 'general', name: 'Sipariş' })
  const nodeId = idOf({
    action: 'addWorkflowNode',
    type: 'sql',
    workflowId,
    position: { x: 700, y: 0 },
    edgeId: 'finish',
  })
  issue(admin, {
    action: 'configureWorkflowNode',
    config: {
      workflowId,
      nodeId,
      type: 'sql',
      connection: 'ERP',
      label: 'Aktarım',
      statement: 'INSERT INTO Sales (Id,Name) VALUES (@_requestId,@subject)',
    },
  })
  issue(admin, { action: 'publish', workflowId })
  function park(subject: string) {
    const state = issue(owner, { action: 'submitRequest', workflowId, formData: { subject } }).state
    const executionId = state.executions.at(-1)!.id
    issue(manager, { action: 'approve', executionId })
    return executionId
  }
  const journal = async (filter = 'open') => {
    const response = await call('admin', 'reports/writes?filter=' + filter)
    assert.equal(response.status, 200)
    return (await response.json()) as JournalPage
  }
  return { db, target, park, call, journal, file, root }
}
function input(row: JournalEntry, decision = 'note') {
  const { execution, node, request, status, latest, started } = row
  return {
    execution,
    node,
    request,
    status,
    latest,
    started,
    decision,
    userId: admin.id,
    note: 'Verified in ERP',
    verified: true,
  }
}

test('review authorization, redaction, concurrent decisions and reopening never change or replay a failed write', async (t) => {
  const { db, park, call, target, journal, root, file } = await setup(t)
  const id = park('Confidential')
  await runWrites(db, manager, id)
  const before = readWorkspace(db)
  assert.equal(before.state.requests[0].status, 'failed')
  const route = 'reports/writes'
  const initial = await journal()
  assert.equal(initial.open, 1)
  const row = initial.entries[0]
  assert.equal(row.status, 'check')
  assert.equal(row.operation, 'INSERT')
  assert.equal(row.table, 'Sales')
  assert.equal(row.label, 'Aktarım')
  assert.equal(writeJournal(db, admin, { query: 'sipariş #' + row.request.slice(-6) }).total, 1)
  assert.doesNotMatch(
    JSON.stringify(initial),
    /Confidential|INSERT INTO|@subject|config.json|CHECK constraint/,
  )
  const data = input(row, 'absent')
  for (const user of ['manager', 'owner']) {
    assert.equal((await call(user, route)).status, 403)
    assert.equal((await call(user, route, { ...data, userId: user })).status, 403)
  }
  for (const permission of ['reports', 'write', 'audit']) {
    db.prepare("INSERT OR REPLACE INTO staff VALUES ('other',1,0,?)").run(
      JSON.stringify({ permissions: [permission] }),
    )
    assert.equal((await call('other', route)).status, 403)
    assert.equal((await call('other', route, { ...data, userId: 'other' })).status, 403)
    if (permission === 'reports')
      assert.deepEqual(
        ((await (await call('other', 'reports')).json()) as { writes: unknown[] }).writes,
        [],
      )
  }
  db.exec("DELETE FROM staff WHERE user_id='other'")
  assert.equal((await call('other', route, data)).status, 403)
  assert.equal((await call('admin', route, { ...data, note: '  ' })).status, 400)
  assert.equal((await call('admin', route, { ...data, note: 'x'.repeat(1001) })).status, 400)
  assert.equal((await call('admin', route, { ...data, verified: false })).status, 422)
  assert.equal((await call('admin', route, { ...data, request: 'other' })).status, 409)
  assert.equal((await call('admin', route, { ...data, decision: 'reopen' })).status, 422)
  assert.equal((await call('admin', route, { ...data, decision: 'retry' })).status, 400)
  assert.equal((await call('admin', route + '?page=-1')).status, 400)
  const responses = await Promise.all([
    call('admin', route, data),
    call('other', route, { ...data, userId: 'other' }),
  ])
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409])
  assert.equal((await journal()).total, 0)
  const reviewed = (await journal('reviewed')).entries[0]
  assert.equal(reviewed.reviews.length, 1)
  assert.equal(reviewed.reviews[0].decision, 'absent')
  assert.equal(reviewed.status, 'check')
  assert.equal(readWorkspace(db).revision, before.revision + 1)
  assert.deepEqual(readWorkspace(db).state, before.state)
  for (const route of ['reports', 'audit', 'state', 'reports.csv']) {
    assert.doesNotMatch(await (await call('admin', route)).text(), /Verified in ERP/)
  }
  const backup = join(root, 'backup.db')
  assert.equal((await snapshot(file, backup)).unresolved, 0)
  const restored = openDatabase(backup)
  try {
    assert.deepEqual(structuredClone(writeJournal(restored, admin, { filter: 'reviewed' }).entries), [
      reviewed,
    ])
  } finally {
    restored.close()
  }
  assert.equal((await call('admin', route, input(reviewed, 'reopen'))).status, 200)
  assert.equal((await snapshot(file, join(root, 'reopened.db'))).unresolved, 1)
  const reopened = (await journal()).entries[0]
  assert.deepEqual(
    reopened.reviews.map((r) => r.decision),
    ['reopen', 'absent'],
  )
  assert.equal((await call('admin', route, input(reopened, 'applied'))).status, 200)
  await runWrites(db, manager, id)
  assert.deepEqual(readWorkspace(db).state, before.state)
  assert.equal(target.prepare('SELECT count(*) AS n FROM Sales').get()?.n, 0)
  assert.equal(db.prepare('SELECT status FROM writes').get()?.status, 'check')
})

test('parked and pending steps remain visible and cannot be closed while a write is in progress', async (t) => {
  const { db, park, call, journal, file, root, target } = await setup(t)
  const executionId = park('ok')
  const parked = (await journal()).entries[0]
  assert.equal(parked.status, 'unclaimed')
  assert.equal((await snapshot(file, join(root, 'unclaimed.db'))).unresolved, 1)
  assert.equal((await call('admin', 'reports/writes', input(parked, 'absent'))).status, 422)
  assert.equal((await call('admin', 'reports/writes', input(parked))).status, 200)
  const stale = (await journal()).entries[0]
  const running = runWrites(db, manager, executionId)
  const pending = writeJournal(db, admin, {}).entries[0]
  assert.equal(pending.status, 'pending')
  assert.throws(() => reviewWrite(db, () => admin, input(stale)), { status: 409 })
  assert.throws(() => reviewWrite(db, () => admin, input(pending, 'applied')), { status: 422 })
  reviewWrite(db, () => admin, input(pending))
  await running
  assert.equal((await journal()).open, 0)
  const success = (await journal('completed')).entries[0]
  assert.equal(success.status, 'INSERT')
  assert.deepEqual(
    success.reviews.map((r) => r.observed),
    ['pending', 'unclaimed'],
  )
  assert.equal((await call('admin', 'reports/writes', input(pending))).status, 409)
  assert.equal(target.prepare('SELECT count(*) AS n FROM Sales').get()?.n, 1)
  assert.equal(readWorkspace(db).state.requests[0].status, 'approved')
})

test('schema 7 upgrades preserve old write records beyond the former 100 row limit', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'old-journal-'))
  t.after(() => rmSync(root, { recursive: true }))
  const file = join(root, 'work.db')
  const old = openDatabase(file)
  old.exec('DROP TABLE mail_deliveries; DROP TABLE write_reviews; PRAGMA user_version=7')
  const insert = old.prepare("INSERT INTO writes VALUES (?, 'step', ?, 'check', ?)")
  for (let i = 0; i < 101; i++) insert.run('id-' + i, 'ref-' + i, new Date(i * 1000).toISOString())
  old.close()
  const db = openDatabase(file)
  t.after(() => db.close())
  assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 12)
  const page = writeJournal(db, admin, { page: '6' })
  assert.equal(page.total, 101)
  assert.equal(page.entries.length, 1)
  assert.equal(page.entries[0].request, 'ref-0')
  assert.equal(writeJournal(db, admin, { query: 'REF-100' }).total, 1)
})

test('target inspection uses the recorded request only, caps matches and releases no row values', async (t) => {
  const { db, park, call, target, journal } = await setup(t)
  const execution = park('invalid')
  await runWrites(db, manager, execution)
  const before = readWorkspace(db)
  const entry = (await journal()).entries[0]
  assert.ok(entry.canInspect)
  const { node, request, status, started, latest } = entry
  const input = { execution, node, request, status, started, latest, userId: admin.id }
  const route = 'reports/writes/inspect'
  const inspect = async () => {
    const response = await call('admin', route, input)
    assert.equal(response.status, 200)
    const result = (await response.json()) as { count: number; more: boolean; checkedAt: string }
    assert.deepEqual(Object.keys(result).sort(), ['checkedAt', 'count', 'more'])
    return result
  }
  assert.equal((await call('admin', route, { ...input, table: 'Sales' })).status, 400)
  assert.equal((await call('admin', route, { ...input, request: 'another-id' })).status, 409)
  assert.equal((await call('owner', route, { ...input, userId: 'owner' })).status, 403)
  db.prepare("INSERT INTO staff VALUES ('other',1,0,?)").run(
    JSON.stringify({ permissions: ['reports', 'write'] }),
  )
  assert.equal((await call('other', route, { ...input, userId: 'other' })).status, 403)
  const page = (await (await call('other', 'reports/writes')).json()) as JournalPage
  assert.equal(page.entries[0].canInspect, false)
  target.prepare("INSERT INTO Sales VALUES ('unrelated','ok')").run()
  assert.equal((await inspect()).count, 0)
  target.prepare("INSERT INTO Sales VALUES (?,'ok')").run(request)
  const one = await inspect()
  assert.equal(one.count, 1)
  assert.equal(one.more, false)
  let checked = 0
  await assert.rejects(
    inspectReviewedTarget(db, () => (checked++ ? owner : admin), input),
    { status: 403 },
  )
  target.exec('DROP TABLE Sales; CREATE TABLE Sales(Id TEXT, Name TEXT)')
  const insert = target.prepare('INSERT INTO Sales VALUES (?,?)')
  for (let i = 0; i < 101; i++) insert.run(request, 'confidential')
  const multiple = await inspect()
  assert.equal(multiple.count, 100)
  assert.equal(multiple.more, true)
  assert.equal(target.prepare('SELECT count(*) AS n FROM Sales').get()?.n, 101)
  target.exec('DROP TABLE Sales')
  const unavailable = await call('admin', route, input)
  assert.equal(unavailable.status, 503)
  assert.doesNotMatch(await unavailable.text(), /Sales|SQLITE|no such table/)
  assert.deepEqual(readWorkspace(db), before)
  assert.equal(
    (
      await call('admin', 'reports/writes', {
        ...input,
        decision: 'absent',
        verified: true,
        note: 'Confirmed separately',
      })
    ).status,
    200,
  )
  assert.equal((await call('admin', route, input)).status, 409)
  const closed = (await journal('reviewed')).entries[0]
  assert.equal(closed.canInspect, false)
  assert.equal((await call('admin', route, { ...input, latest: closed.latest })).status, 422)
})

test('target queries bind the request ID and require a single explicit identity mapping', () => {
  const insert = parseMutation('INSERT INTO [Order Lines] ([Order id], Name) VALUES (@_requestId,@name)')
  assert.equal(
    presenceQuery(insert, 'sales]data'),
    'SELECT TOP (101) 1 FROM [sales]]data].[Order Lines] WHERE [Order id] = @p0',
  )
  assert.equal(presenceQuery(insert), 'SELECT 1 FROM "Order Lines" WHERE "Order id" = ? LIMIT 101')
  for (const sql of [
    'DELETE FROM Sales WHERE Id=@_requestId',
    'UPDATE Sales SET Name=@name WHERE Id=@_requestId AND Line=@_rowNumber',
  ]) {
    assert.equal(
      presenceQuery(parseMutation(sql), 'dbo'),
      'SELECT TOP (101) 1 FROM [dbo].[Sales] WHERE [Id] = @p0',
    )
  }
  for (const sql of [
    'INSERT INTO Sales (Name) VALUES (@name)',
    'INSERT INTO Sales (Id,Other) VALUES (@_requestId,@_requestId)',
    'DELETE FROM Sales WHERE Id=@_ownerId',
    'UPDATE Sales SET Id=@_requestId WHERE Name=@name',
  ]) {
    assert.throws(() => presenceQuery(parseMutation(sql)), { status: 422 })
  }
})

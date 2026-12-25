import type { AppState, Request } from "../src/domain/types.ts"
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createApp } from './api.ts'
import { createUser } from './auth.ts'
import { openDatabase, readWorkspace } from './database.ts'

test('sessions, request isolation, routing, concurrent decisions and persistence', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'istra-'))
  const path = join(directory, 'test.sqlite')
  let db = openDatabase(path)
  const server = createApp(db).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    db.close()
    rmSync(directory, { recursive: true })
  })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const base = 'http://127.0.0.1:' + address.port + '/api/'
  function call(route: string, cookie = '', body?: unknown) {
    return fetch(base + route, { method: body ? 'POST' : 'GET',
      headers: { cookie, 'Content-Type': 'application/json', 'X-Istra': '1' },
      body: JSON.stringify(body) })
  }
  async function account(login: string, role: string) {
    const password = randomUUID()
    await createUser(db, { login, name: 'Same name', password, role })
    const response = await call('login', '', { login, password })
    assert.equal(response.status, 204)
    const header = response.headers.get('set-cookie')!
    assert.match(header, /HttpOnly/)
    assert.match(header, /SameSite=Strict/)
    const cookie = header.split(';')[0]
    const read = async () => (await call('state', cookie)).json() as Promise<{ state: AppState }>
    const userId = (await read()).state.personas[0].id
    const send = (revision: number, command: object) => call('commands', cookie, { userId, revision, command })
    return { read, send, cookie, userId }
  }
  assert.equal((await call('state')).status, 401)
  assert.equal((await fetch(base + 'login', { method: 'POST' })).status, 403)
  const owner = await account('one', 'Requester')
  const other = await account('two', 'Requester')
  const manager = await account('boss', 'Manager')
  const finance = await account('finance', 'Finance Manager')
  assert.equal((await call('login', '', { login: 'one', password: randomUUID() })).status, 401)
  const submit = { action: 'submitRequest', workflowId: 'wf-purchase-approval',
    formData: { product: 'Desk', quantity: 2, unitPrice: 5000 }, actor: { id: other.userId } }
  assert.equal((await manager.send(0, submit)).status, 403)
  assert.equal((await owner.send(0, { ...submit, formData: null })).status, 400)
  assert.equal((await owner.send(0, { ...submit, formData: { ...submit.formData, total: 1 } })).status, 422)
  const created = await (await owner.send(0, submit)).json() as { state: AppState, result: Request }
  assert.equal(created.result.ownerId, owner.userId)
  assert.equal(created.result.formData.total, 10000)
  assert.equal((await other.read()).state.requests.length, 0)
  assert.equal((await finance.read()).state.historyEvents.length, 0)
  const approve = { action: 'approve', executionId: created.state.executions[0].id }
  assert.equal((await owner.send(1, approve)).status, 403)
  const outcomes = await Promise.all([manager.send(1, approve), manager.send(1, approve)])
  assert.deepEqual(outcomes.map(r => r.status).sort(), [200,409])
  assert.equal((await finance.read()).state.requests.length, 1)
  assert.equal((await finance.send(2, { ...approve, action: 'reject' })).status, 422)
  assert.equal((await finance.send(2, approve)).status, 200)
  assert.equal((await owner.read()).state.requests[0].status, 'approved')
  assert.equal((await call('logout', owner.cookie, {})).status, 204)
  assert.equal((await call('state', owner.cookie)).status, 401)
  db.close()
  db = openDatabase(path)
  assert.equal(readWorkspace(db).state.requests[0].status, 'approved')
  assert.equal(db.prepare('SELECT * FROM audit').all().length, 3)
})

test('only owners can withdraw and resubmit, history remains linked and append-only', async t => {
  const { dispatch } = await import('./commands.ts')
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const owner = { name: 'Ece', role: 'Requester', id: 'owner' }
  const manager = { name: 'Ada', role: 'Manager', id: 'manager' }
  const other = { name: 'Ece', role: 'Requester', id: 'other' }
  for (const actor of [owner, other, manager]) {
    db.prepare("INSERT INTO users VALUES (?,?,?,?, '', x'00')").run(actor.id, actor.id, actor.name, actor.role)
  }
  const run = (command: object, actor = owner) => dispatch(db, actor, {
    command, userId: actor.id, revision: readWorkspace(db).revision,
  })
  const submit = { action: 'submitRequest', workflowId: 'wf-purchase-approval',
    formData: { product: 'Desk', quantity: 2, unitPrice: 12 } }
  const first = run(submit).state
  const requestId = first.requests[0].id
  const cancel = { action: 'cancel', requestId }
  const comment = { action: 'comment', requestId, comment: 'Check' }
  const retry = { ...submit, sourceId: requestId }
  assert.throws(() => run(cancel, manager), { status: 403 })
  assert.throws(() => run(comment, other), { status: 403 })
  assert.throws(() => run(retry), { status: 422 })
  assert.equal(run(comment, manager).state.historyEvents.at(-1)?.type, 'commented')
  const cancelled = run(cancel).state
  assert.equal(cancelled.requests[0].status, 'cancelled')
  assert.throws(() => run({ action: 'approve', executionId: first.executions[0].id }, manager), { status: 403 })
  assert.throws(() => run(retry, other), { status: 403 })
  const resubmitted = run(retry).state
  assert.equal(resubmitted.requests.find(r => r.sourceId === requestId)?.status, 'in-progress')
  assert.deepEqual(resubmitted.historyEvents.slice(0, cancelled.historyEvents.length), cancelled.historyEvents)
  assert.throws(() => run(retry), { status: 422 })
})

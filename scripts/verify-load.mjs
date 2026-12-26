// Run only on loopback against an isolated SQLite file. No real users or data.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { digest } from '../server/auth.ts'
import { openDatabase, readWorkspace } from '../server/database.ts'
import { createApp } from '../server/api.ts'
import { createWorkflowService } from '../src/domain/service.ts'

delete process.env.ISTRA_SQL_CONFIG
delete process.env.ISTRA_SECURE
const folder = mkdtempSync(join(tmpdir(), 'istraflow-load-'))
const db = openDatabase(join(folder, 'workspace.sqlite'))
const server = createApp(db).listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port + '/api/'
const accounts = Array.from({ length: 50 }, (_, i) => 'manager-' + i)
const owner = { id: 'owner', name: 'Owner', role: 'Requester' }
const count = 1000
const stats = {}
function seed() {
  for (const id of [...accounts, owner.id]) {
    db.prepare("INSERT INTO users VALUES (?,?,?,?,'',x'00')").run(
      id,
      id,
      id,
      id === owner.id ? 'Requester' : 'Manager',
    )
    if (id !== owner.id)
      db.prepare('INSERT INTO staff VALUES (?,1,0,?)').run(id, JSON.stringify({ roles: ['Requester'] }))
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(id), id, Date.now() + 600000)
  }
  const service = createWorkflowService(null, readWorkspace(db).state)
  service.submitRequest({
    actor: owner,
    workflowId: 'wf-purchase-approval',
    formData: { product: 'Fixture', quantity: 1, unitPrice: 1 },
  })
  const state = service.getState()
  const [request] = state.requests
  const [execution] = state.executions
  const events = state.historyEvents
  state.requests = []
  state.executions = []
  state.historyEvents = []
  for (let i = 0; i < count; i++) {
    const requestId = 'r' + i,
      executionId = 'e' + i
    state.requests.push({ ...request, id: requestId, ownerId: owner.id, title: 'Fixture ' + i })
    state.executions.push({
      ...execution,
      id: executionId,
      requestId,
      delegateId: i < accounts.length ? undefined : accounts[i % accounts.length],
    })
    for (const event of events)
      state.historyEvents.push({
        ...event,
        id: event.id + '-' + i,
        executionId,
        actorId: event.type === 'submitted' ? owner.id : undefined,
      })
  }
  db.prepare('UPDATE workspace SET state=? WHERE id=1').run(JSON.stringify(state))
}
async function sample(label, make, n = 1) {
  const results = []
  for (let round = 0; round < n; round++) {
    results.push(
      ...(await Promise.all(
        accounts.map(async (userId, index) => {
          const { route, body } = make(index, userId)
          const start = performance.now()
          const response = await fetch(base + route, {
            method: body ? 'POST' : 'GET',
            headers: { cookie: 'istra=' + userId, 'Content-Type': 'application/json', 'X-Istra': '1' },
            body: body ? JSON.stringify(body) : undefined,
          })
          const text = await response.text()
          return {
            ms: performance.now() - start,
            bytes: Buffer.byteLength(text),
            status: response.status,
            data: JSON.parse(text),
            index,
          }
        }),
      )),
    )
  }
  const timings = results.map((r) => r.ms).sort((a, b) => a - b)
  const percentile = (p) => Math.round(timings[Math.ceil(p * timings.length) - 1])
  stats[label] = {
    requests: results.length,
    ok: results.filter((r) => r.status === 200).length,
    conflicts: results.filter((r) => r.status === 409).length,
    medianMs: percentile(0.5),
    p95Ms: percentile(0.95),
    bodyBytes: results.reduce((a, r) => a + r.bytes, 0),
  }
  return results
}
try {
  seed()
  const initial = await sample('initial', () => ({ route: 'state' }))
  for (const { data, index } of initial) {
    assert.equal(data.state.requests.length, 69)
    assert.ok(data.state.executions.every((e) => !e.delegateId || e.delegateId === accounts[index]))
  }
  const polled = await sample(
    'unchanged',
    (index) => ({ route: 'state?watch=' + encodeURIComponent(initial[index].data.watch ?? 'missing') }),
    2,
  )
  assert.ok(polled.every((r) => r.status === 200))
  const inbox = await sample('notices', () => ({ route: 'notifications' }), 2)
  for (const { data, index } of inbox) {
    assert.equal(data.items.length, 69)
    const allowed = new Set(initial[index].data.state.requests.map((r) => r.id))
    assert.ok(data.items.every((n) => allowed.has(n.requestId)))
  }
  const decisions = await sample('decisions', (index, userId) => {
    const executionId = 'e' + (accounts.length + index)
    const { revision, state } = initial[index].data
    const lastEventId = state.historyEvents.findLast((e) => e.executionId === executionId).id
    return {
      route: 'commands',
      body: { userId, revision, lastEventId, command: { action: 'approve', executionId } },
    }
  })
  const after = readWorkspace(db)
  assert.ok(decisions.every((r) => r.status === 200))
  assert.equal(after.revision, accounts.length)
  assert.equal(after.state.requests.filter((r) => r.status === 'approved').length, accounts.length)
  assert.equal(after.state.historyEvents.filter((h) => h.type === 'approved').length, accounts.length)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audit').get().n, accounts.length)
  assert.ok(polled.every((r) => !r.data.state && r.data.watch === initial[r.index].data.watch))
  const keys = accounts.map(() => randomUUID())
  const send = (index, userId) => ({
    route: 'commands',
    body: {
      userId,
      revision: after.revision,
      command: {
        action: 'submitRequest',
        workflowId: 'wf-purchase-approval',
        submissionId: keys[index],
        formData: { product: 'Parallel ' + index, quantity: 1, unitPrice: 1 },
      },
    },
  })
  const created = await sample('submissions', send)
  const repeated = await sample('retries', send)
  const bytes=db.prepare('SELECT length(CAST(state AS BLOB)) AS n FROM workspace WHERE id=1').get().n
  const inlineBytes=Buffer.byteLength(JSON.stringify(readWorkspace(db).state))
  console.log(JSON.stringify({ accounts: accounts.length, requests: count, storage: 'file', bytes,inlineBytes,stats }))
  assert.ok(bytes<inlineBytes)
  assert.ok(created.every((r) => r.status === 200 && !r.data.replayed))
  assert.ok(
    repeated.every(
      (r) => r.status === 200 && r.data.replayed && r.data.result.id === created[r.index].data.result.id,
    ),
  )
  const final = readWorkspace(db)
  assert.equal(final.revision, accounts.length * 2)
  assert.equal(final.state.requests.length, count + accounts.length)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM submissions').get().n, accounts.length)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audit').get().n, accounts.length * 2)
} finally {
  server.close()
  db.close()
  rmSync(folder, { recursive: true })
}

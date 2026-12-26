import assert from 'node:assert/strict'
import { once } from 'node:events'
import { performance } from 'node:perf_hooks'
import { digest } from '../server/auth.ts'
import { openDatabase, readWorkspace } from '../server/database.ts'
import { createApp } from '../server/api.ts'
import { createWorkflowService } from '../src/domain/service.ts'
delete process.env.ISTRA_SQL_CONFIG
// A fresh in-memory workspace with synthetic users only. Timing is
// informational, while exclusivity and visibility are hard assertions.
const db = openDatabase(':memory:')
const server = createApp(db).listen(0, '127.0.0.1')
await once(server, 'listening')
try {
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/api/'
  const users = Array.from({ length: 12 }, (_, i) => 'manager-' + i)
  for (const id of users) {
    db.prepare("INSERT INTO users VALUES (?,?,?,'Manager','',x'00')").run(id, id, id)
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(id), id, Date.now() + 60000)
  }
  db.prepare("INSERT INTO users VALUES ('Requester','requester','Requester','Requester','',x'00')").run()
  const actor = { id: 'Requester', name: 'Requester', role: 'Requester' }
  const svc = createWorkflowService(null, readWorkspace(db).state)
  for (let i = 0; i < 100; i++) {
    const request = svc.submitRequest({
      actor,
      workflowId: 'wf-purchase-approval',
      formData: { product: 'Fixture ' + i, quantity: 1, unitPrice: 1 },
    })
    request.ownerId = actor.id
  }
  const state = svc.getState()
  db.prepare('UPDATE workspace SET state=? WHERE id=1').run(JSON.stringify(state))
  async function action(userId, command) {
    const started = performance.now()
    const r = await fetch(endpoint + (command ? 'commands' : 'state'), {
      method: command ? 'POST' : 'GET',
      headers: { cookie: 'istra=' + userId, 'X-Istra': '1', 'Content-Type': 'application/json' },
      body: command
        ? JSON.stringify({
            userId,
            revision: 0,
            command,
            lastEventId: state.historyEvents.findLast((h) => h.executionId === state.executions.at(-1).id)
              .id,
          })
        : undefined,
    })
    const data = await r.json()
    return {
      userId,
      status: r.status,
      ms: Math.round(performance.now() - started),
      count: data.state?.requests.length,
    }
  }
  const reads = []
  for (let round = 0; round < 4; round++) {
    const group = await Promise.all(users.map((id) => action(id)))
    assert.ok(group.every((r) => r.status === 200 && r.count === 100))
    reads.push(...group.map((r) => r.ms))
  }
  async function notices(id) {
    const r = await fetch(endpoint + 'notifications', { headers: { cookie: 'istra=' + id } })
    assert.equal(r.status, 200)
    return (await r.json()).items
  }
  const requestId = state.requests.at(-1).id
  const before = await Promise.all(users.map(notices))
  assert.ok(before.every((items) => items.some((n) => n.requestId === requestId)))
  const contenders = await Promise.all(users.map((id) => action(id, { action: 'claim', requestId })))
  assert.equal(contenders.filter((r) => r.status === 200).length, 1)
  assert.equal(contenders.filter((r) => r.status === 409).length, 11)
  const winner = contenders.find((r) => r.status === 200).userId
  const after = await Promise.all(users.map((id) => action(id)))
  assert.ok(after.every((r) => r.count === (r.userId === winner ? 100 : 99)))
  assert.equal(readWorkspace(db).state.historyEvents.filter((e) => e.type === 'claimed').length, 1)
  const messages = await Promise.all(users.map(notices))
  assert.ok(
    messages.every(
      (items, index) => items.some((n) => n.requestId === requestId) === (users[index] === winner),
    ),
  )
  reads.sort((a, b) => a - b)
  console.log(
    JSON.stringify({
      node: process.version,
      workspace: 'in-memory SQLite',
      fixtureRequests: 100,
      parallelAccounts: 12,
      reads: reads.length,
      read_p50_ms: reads[Math.ceil(reads.length * 0.5) - 1],
      read_p95_ms: reads[Math.ceil(reads.length * 0.95) - 1],
      simultaneousClaims: 12,
      granted: 1,
      versionConflicts: 11,
      visibilityChecks: 12,
      noticeChecks: 24,
    }),
  )
} finally {
  server.close()
  db.close()
}

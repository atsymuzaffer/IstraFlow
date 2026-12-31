import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import type { Persona } from '../src/domain/types.ts'
import { newCard } from '../src/domain/board.ts'
import { simulatePath } from '../src/domain/simulation.ts'
import { dispatch } from './commands.ts'
import { openDatabase, readWorkspace } from './database.ts'
import { changeLeave, tickCoverage } from './coverage.ts'
import { changeSchedule, tickSchedules, mySchedules } from './schedules.ts'
import { driveProcesses } from './processes.ts'
import { checkEndpoint, publicEndpoints } from './delivery.ts'
import { board, runReport, saveBoard } from './boards.ts'
import { excel, pdf } from './boardExport.ts'
import { saveLookup } from './lookup.ts'

const person = (id: string, role: string): Persona => ({ id, name: id, role })
const admin = person('ada', 'Admin'),
  owner = person('can', 'Requester'),
  manager = person('ece', 'Manager'),
  cover = person('ali', 'Manager'),
  other = person('oya', 'Admin')
const formData = { subject: 'Tedarik' }
function fixture(t: TestContext) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  for (const p of [admin, owner, manager, cover, other])
    db.prepare("INSERT INTO users VALUES(?,?,?,?, '',x'00')").run(p.id, p.id, p.name, p.role)
  const state = () => readWorkspace(db).state
  const rev = () => readWorkspace(db).revision
  const cmd = (command: object, actor = admin) =>
    dispatch(db, actor, { userId: actor.id, revision: rev(), command })
  const workflowId = cmd({ action: 'createProcess', name: 'Planlama', template: 'general' }).result!.id
  const run = (action: string, extras: object = {}, actor = admin) =>
    cmd({ action, workflowId, ...extras }, actor)
  const graph = () => state().workflows.find((w) => w.id === workflowId)!
  return { db, state, rev, cmd, run, graph, workflowId }
}

test('layout and draft history are isolated by actor and redo is invalidated on new edits', (t) => {
  const { graph, run, db } = fixture(t)
  const initial = graph()
  run('alignDraft')
  assert.ok(graph().nodes[3].position.x > graph().nodes[2].position.x)
  run('pasteStep', { nodeId: 'form' })
  const copy = graph().nodes.at(-1)!
  assert.ok(copy.type === 'form' && copy.config.fields[0].key !== 'subject')
  assert.equal(graph().edges.length, 3)
  assert.throws(() => run('pasteStep', { nodeId: 'start' }))
  assert.throws(() => run('undoDraft', {}, other))
  run('undoDraft')
  run('undoDraft')
  assert.deepEqual(graph(), initial)
  run('redoDraft')
  run('pasteStep', { nodeId: 'approval' })
  assert.throws(() => run('redoDraft'))
  run('undoDraft')
  run('pasteStep', { nodeId: 'approval' }, other)
  assert.throws(() => run('undoDraft'))
  run('undoDraft', {}, other)
  run('publish')
  assert.throws(() => run('undoDraft', {}, other))
  assert.equal(db.prepare('SELECT count(*) n FROM draft_edits').get()?.n, 0)
})

test('once and daily plans coalesce missed runs, survive overlapping workers and reject revoked owners', async (t) => {
  const { db, run, state, workflowId } = fixture(t)
  run('publish')
  const due = Date.now() + 30000,
    day = 86400000
  const plan = { id: randomUUID(), workflowId, due, formData, days: 1 }
  await assert.rejects(changeSchedule(db, () => owner, { ...plan, formData: {} }))
  await changeSchedule(db, () => owner, plan)
  assert.equal(state().requests.length, 0)
  assert.equal(mySchedules(db, admin).length, 0)
  await assert.rejects(changeSchedule(db, () => admin, { cancel: plan.id }))
  await Promise.all([tickSchedules(db, due + 3 * day), tickSchedules(db, due + 3 * day)])
  assert.equal(state().requests.length, 1)
  assert.equal(mySchedules(db, owner)[0].due, due + 4 * day)
  assert.equal(mySchedules(db, owner)[0].lastRequest, state().requests[0].id)
  await changeSchedule(db, () => owner, { cancel: plan.id })
  await changeSchedule(db, () => owner, { ...plan, id: randomUUID(), days: 0 })
  await tickSchedules(db, due + 5 * day)
  await tickSchedules(db, due + 5 * day)
  assert.equal(state().requests.length, 2)
  await changeSchedule(db, () => owner, { ...plan, id: randomUUID(), days: 7 })
  db.prepare("UPDATE users SET role='Manager' WHERE id=?").run(owner.id)
  await tickSchedules(db, due)
  assert.equal(state().requests.length, 2)
  assert.deepEqual(
    mySchedules(db, owner)
      .map((s) => s.status)
      .sort(),
    ['cancelled', 'done', 'failed'],
  )
})

test('leave transfers only assigned tasks, records history and returns the assignment', (t) => {
  const { db, cmd, rev, state, run } = fixture(t)
  run('publish')
  const requestId = run('submitRequest', { formData }, owner).result!.id
  const e = () => state().executions.find((x) => x.requestId === requestId)!
  const starts = Date.now() - 1000,
    ends = starts + 86400000
  const plan = (extra: object = {}, actor = admin) =>
    changeLeave(db, actor, {
      person: manager.id,
      substitute: cover.id,
      starts,
      ends,
      revision: rev(),
      ...extra,
    })
  assert.throws(() => plan({}, manager))
  assert.throws(() => plan({ substitute: owner.id }))
  const first = plan()[0]
  assert.throws(() => plan())
  assert.equal(e().delegateId, undefined)
  cmd({ action: 'claim', requestId }, manager)
  assert.equal(e().delegateId, cover.id)
  assert.throws(() => cmd({ action: 'approve', executionId: e().id }, manager))
  changeLeave(db, admin, { revision: rev(), cancel: first.id })
  assert.equal(e().delegateId, manager.id)
  plan()
  tickCoverage(db, ends)
  assert.equal(e().delegateId, manager.id)
  assert.equal(e().coverage, undefined)
  assert.equal(state().historyEvents.filter((h) => h.type === 'delegated').length, 4)
})

test('HTTP rehearsal has no side effects and two workers send one filtered webhook per entry', async (t) => {
  const { db, run, state, graph, workflowId, cmd } = fixture(t)
  const folder = mkdtempSync(join(tmpdir(), 'istra-delivery-'))
  const config = join(folder, 'endpoints.json')
  const original = process.env.ISTRA_HTTP_CONFIG
  const originalFetch = globalThis.fetch
  t.after(() => {
    if (original === undefined) delete process.env.ISTRA_HTTP_CONFIG
    else process.env.ISTRA_HTTP_CONFIG = original
    globalThis.fetch = originalFetch
    rmSync(folder, { recursive: true, force: true })
  })
  process.env.ISTRA_HTTP_CONFIG = config
  const endpoint = {
    id: 'factory',
    url: 'https://example.invalid/hook',
    method: 'POST',
    webhook: true,
    fields: ['subject'],
  }
  writeFileSync(config, JSON.stringify([endpoint]))
  assert.ok(!('url' in publicEndpoints()[0]))
  const nodeId = run('addWorkflowNode', {
    type: 'automation',
    edgeId: 'review',
    position: { x: 500, y: 250 },
  }).result!.id
  const error = run('addWorkflowEdge', { sourceNodeId: nodeId, targetNodeId: 'end' }).result!.id
  const step = { kind: 'http' as const, endpoint: 'factory', fields: ['subject'], error }
  assert.throws(() => checkEndpoint({ ...step, fields: ['private'] }))
  const configure = {
    action: 'configureWorkflowNode',
    config: { workflowId, nodeId, type: 'automation', label: 'Servis', config: step },
  }
  assert.throws(() => cmd(configure, { ...admin, permissions: ['design', 'sources'] }))
  cmd(configure)
  run('publish')
  let count = 0
  const calls: RequestInit[] = []
  globalThis.fetch = async (_, options) => {
    calls.push(options!)
    return new Response(null, { status: ++count === 1 ? 503 : 204 })
  }
  const route = simulatePath(graph(), state().roles, formData, {}, { [nodeId]: error })
  assert.equal(route.at(-1)?.node.type, 'end')
  assert.equal(
    route.some((s) => s.node.type === 'approval'),
    false,
  )
  assert.equal(count, 0)
  for (const success of [false, true]) {
    const result = run('submitRequest', { formData }, owner)
    const id = result.drive!.id
    const stepView = result.state.executions
      .find((e) => e.id === id)!
      .workflowSnapshot.nodes.find((n) => n.id === nodeId)
    assert.ok(stepView?.type === 'automation' && stepView.config.kind === 'http')
    assert.deepEqual(stepView.config.fields, [])
    assert.notEqual(stepView.config.endpoint, 'factory')
    await Promise.all([driveProcesses(db, owner, id), driveProcesses(db, owner, id)])
    const execution = state().executions.find((e) => e.id === id)!
    assert.equal(execution.currentNodeId, success ? 'approval' : 'end')
    const options = calls.at(-1)!
    const payload = JSON.parse(String(options.body))
    assert.equal(payload.event, 'workflow.step')
    assert.deepEqual(payload.data, formData)
    assert.equal(payload.entry, (options.headers as Record<string, string>)['Idempotency-Key'])
    assert.equal(options.redirect, 'error')
    if (success) assert.throws(() => cmd({ action: 'cancel', requestId: execution.requestId }, owner))
  }
  assert.equal(count, 2)
})

test('personal dashboards use permitted lookups, bounded totals and safe Excel and PDF exports', async (t) => {
  const { db } = fixture(t)
  await saveLookup(db, admin, {
    name: 'Stok bilgisi',
    connection: 'IstraFlow',
    table: 'Stoklar',
    valueColumn: 'Kod',
    labelColumn: 'Ad',
    extra: ['Fiyat', 'Grup'],
    filters: [],
    descending: false,
    limit: 50,
  })
  const defaults = board(db, other)
  assert.equal(new Set(defaults.cards.map((c) => c.id)).size, defaults.cards.length)
  const source = board(db, admin).sources[1]
  const s = {
    ...newCard(source, 'stock'),
    kind: 'bars' as const,
    group: 'Grup',
    metric: 'sum' as const,
    value: 'Fiyat',
  }
  const report = await runReport(db, admin, s)
  assert.deepEqual(Object.fromEntries(report.rows), { Donanım: 5500, Ağ: 42.5 })
  assert.equal(report.limit, 50)
  assert.equal(
    (await runReport(db, admin, { ...s, metric: 'average', filter: 'Grup', phrase: 'donanım' })).rows[0][1],
    2750,
  )
  await assert.rejects(runReport(db, admin, { ...s, value: '$label' }))
  const limited: Persona = { ...admin, permissions: ['reports'] }
  await assert.rejects(runReport(db, limited, s))
  assert.throws(() => board(db, owner))
  assert.equal(saveBoard(db, admin, { version: 0, cards: [s] }).version, 1)
  assert.throws(() => saveBoard(db, admin, { version: 0, cards: [] }))
  assert.equal(board(db, admin).cards.length, 1)
  assert.equal(board(db, limited).cards.length, 0)
  assert.equal(board(db, other).version, 0)
  const xlsx = excel({ ...report, rows: [...report.rows, ['=1+1', 1]] })
  const sheet = Buffer.from(unzipSync(xlsx)['xl/worksheets/sheet1.xml']).toString()
  assert.match(sheet, /<v>5500<\/v>/)
  assert.match(sheet, /=1\+1/)
  assert.doesNotMatch(sheet, /<f>/)
  const bytes = await pdf('Değerler', { ...report, rows: Array.from({ length: 70 }, () => report.rows[0]) })
  assert.equal(bytes.subarray(0, 4).toString(), '%PDF')
  assert.ok((bytes.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length >= 3)
})

test('the schema 9 upgrade preserves old work and a scheduled form survives a server restart', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'istra-upgrade-'))
  const file = join(folder, 'workspace.sqlite')
  let db = openDatabase(file)
  t.after(() => {
    db.close()
    rmSync(folder, { recursive: true, force: true })
  })
  db.prepare("INSERT INTO users VALUES(?,?,?,?, '',x'00')").run(owner.id, owner.id, owner.name, owner.role)
  const original = readWorkspace(db)
  db.exec(`
   DROP TABLE draft_edits;
   DROP TABLE deliveries;
   DROP TABLE schedules;
   DROP TABLE dashboards;
   DROP TABLE leave_plans;
   PRAGMA user_version=9;
 `)
  db.close()
  db = openDatabase(file)
  assert.deepEqual(readWorkspace(db), original)
  assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 12)
  const due = Date.now() + 10000
  await changeSchedule(db, () => owner, {
    id: randomUUID(),
    due,
    days: 0,
    workflowId: 'wf-purchase-approval',
    formData: { product: 'Cable', quantity: 2, unitPrice: 3 },
  })
  db.close()
  db = openDatabase(file)
  await tickSchedules(db, due)
  assert.equal(mySchedules(db, owner)[0].status, 'done')
  assert.equal(readWorkspace(db).state.requests[0].ownerId, owner.id)
})

test('an eligible substitute cannot inherit or decide their own request', (t) => {
  const { db, cmd, run, rev, state } = fixture(t)
  const requester = { ...owner, roles: ['Requester', 'Manager'] }
  db.prepare('INSERT INTO staff VALUES (?,1,0,?)').run(owner.id, JSON.stringify({ roles: requester.roles }))
  run('publish')
  const requestId = run('submitRequest', { formData }, requester).result!.id
  cmd({ action: 'claim', requestId }, manager)
  changeLeave(db, admin, {
    person: manager.id,
    substitute: owner.id,
    revision: rev(),
    starts: Date.now() - 1000,
    ends: Date.now() + 60000,
  })
  const e = state().executions.find((x) => x.requestId === requestId)!
  assert.equal(e.delegateId, manager.id)
  assert.throws(() => cmd({ action: 'approve', executionId: e.id }, requester))
})

test('only the latest 25 saved edits are retained per draft', (t) => {
  const { run, db } = fixture(t)
  for (let i = 0; i < 28; i++) run('pasteStep', { nodeId: 'approval' })
  assert.equal(db.prepare('SELECT count(*) n FROM draft_edits').get()?.n, 25)
  for (let i = 0; i < 25; i++) run('undoDraft')
  assert.throws(() => run('undoDraft'))
})

test('ERP purchase orders require approval, reserve once and stop on ambiguous delivery', async (t) => {
  const { db, cmd, state } = fixture(t)
  const folder = mkdtempSync(join(tmpdir(), 'istra-orders-'))
  const previous = process.env.ISTRA_HTTP_CONFIG
  const original = globalThis.fetch
  const variable = 'TEST_ERP_' + randomUUID().replaceAll('-', '')
  t.after(() => {
    globalThis.fetch = original
    delete process.env[variable]
    if (previous === undefined) delete process.env.ISTRA_HTTP_CONFIG
    else process.env.ISTRA_HTTP_CONFIG = previous
    rmSync(folder, { recursive: true, force: true })
  })
  const path = join(folder, 'orders.json')
  process.env.ISTRA_HTTP_CONFIG = path
  const step = {
    kind: 'http' as const,
    operation: 'purchaseOrder' as const,
    endpoint: 'orders',
    fields: ['product', 'quantity', 'unitPrice'],
  }
  const endpoint = {
    id: 'orders',
    operation: step.operation,
    method: 'POST',
    fields: step.fields,
    url: 'https://erp.example.invalid/orders',
    bearerVariable: variable,
  }
  writeFileSync(path, JSON.stringify([endpoint]))
  assert.throws(() => checkEndpoint(step))
  process.env[variable] = 'fixture'
  assert.throws(() => checkEndpoint({ ...step, operation: undefined }))
  assert.throws(() => checkEndpoint({ ...step, fields: ['product'] }))
  assert.ok(!JSON.stringify(publicEndpoints()).includes(variable))
  const early = cmd({ action: 'copy', name: 'Early', workflowId: 'wf-purchase-approval' }).result!.id
  const earlyNode = cmd({
    action: 'addWorkflowNode',
    workflowId: early,
    type: 'automation',
    edgeId: 'e-form-condition',
    position: { x: 400, y: 400 },
  }).result!.id
  cmd({
    action: 'configureWorkflowNode',
    config: { workflowId: early, nodeId: earlyNode, type: 'automation', label: 'ERP', config: step },
  })
  assert.throws(() => cmd({ action: 'publish', workflowId: early }), /onay ve bitiş/)
  const workflowId = cmd({ action: 'version', workflowId: 'wf-purchase-approval' }).result!.id
  const nodeId = cmd({
    action: 'addWorkflowNode',
    workflowId,
    type: 'automation',
    edgeId: 'e-manager-low-end',
    position: { x: 900, y: 400 },
  }).result!.id
  cmd({
    action: 'configureWorkflowNode',
    config: { workflowId, nodeId, type: 'automation', label: 'ERP', config: step },
  })
  cmd({ action: 'publish', workflowId })
  const data = { product: 'Kablo', quantity: 2, unitPrice: 3 }
  const calls: RequestInit[] = []
  let mode = 'ok'
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), endpoint.url)
    calls.push(options!)
    if (mode === 'timeout') throw new DOMException('private error', 'TimeoutError')
    return new Response(null, {
      status: mode === 'pending' ? 202 : 201,
      headers: { 'X-Order-Id': mode === 'bad' ? 'invalid reference' : 'PO-42' },
    })
  }
  for (mode of ['ok', 'timeout', 'pending', 'bad', 'invalid']) {
    const before = calls.length
    const formData = { ...data, description: 'private', quantity: mode === 'invalid' ? 1.5 : 2 }
    const result = cmd({ action: 'submitRequest', workflowId, formData }, owner)
    const id = state().executions.find((e) => e.requestId === result.result!.id)!.id
    assert.equal(calls.length, before)
    cmd({ action: 'approve', executionId: id }, manager)
    const current = () => state().executions.find((e) => e.id === id)!
    const execution = current()
    const request = state().requests.find((r) => r.id === execution.requestId)!
    await Promise.all([driveProcesses(db, manager, id), driveProcesses(db, manager, id)])
    assert.equal(current().status, mode === 'ok' ? 'approved' : 'failed')
    const history = JSON.stringify(state().historyEvents.filter((e) => e.executionId === id))
    assert.ok(!history.includes('private error'))
    assert.match(history, mode === 'ok' ? /PO-42/ : mode === 'invalid' ? /gönderilmedi/ : /doğrulanamadı/)
    const { deliver } = await import('./delivery.ts')
    await deliver(db, execution, request, randomUUID(), step)
    assert.equal(calls.length, before + Number(mode !== 'invalid'))
    if (mode === 'invalid') continue
    const call = calls.at(-1)!
    assert.equal(call.redirect, 'error')
    assert.ok(call.signal)
    const headers = new Headers(call.headers)
    assert.equal(headers.get('Authorization'), 'Bearer fixture')
    assert.equal(headers.get('Idempotency-Key'), 'purchase-' + request.id)
    assert.deepEqual(JSON.parse(String(call.body)), { requestId: request.id, ...data })
  }
})

test('schema 11 preserves earlier HTTP deliveries when adding order references', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'istra-upgrade-'))
  const path = join(folder, 'team.sqlite')
  let db = openDatabase(path)
  t.after(() => {
    db.close()
    rmSync(folder, { recursive: true, force: true })
  })
  db.exec(`ALTER TABLE deliveries DROP COLUMN receipt;
    INSERT INTO deliveries VALUES('old','execution','node',100,'sent',204);
    PRAGMA user_version=11`)
  db.close()
  db = openDatabase(path)
  const row = db.prepare("SELECT * FROM deliveries WHERE entry='old'").get()
  assert.equal(row?.status, 'sent')
  assert.equal(row?.receipt, null)
  assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 12)
})

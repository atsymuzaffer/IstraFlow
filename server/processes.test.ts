import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Persona, Workflow, Execution } from '../src/domain/types.ts'
import type { Automation } from '../src/domain/automation.ts'
import { dispatch, visibleState } from './commands.ts'
import { openDatabase, readWorkspace } from './database.ts'
import { driveProcesses } from './processes.ts'
import { saveLookup } from './lookup.ts'
import { tickTimers } from './timers.ts'

const person = (role: string): Persona => ({ id: role, name: role, role })
const admin = person('Admin'),
  owner = person('Requester'),
  manager = person('Manager'),
  finance = person('Finance Manager')
function fixture(t: TestContext) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  for (const user of [admin, owner, manager, finance]) {
    db.prepare("INSERT INTO users VALUES (?,?,?,?, '', x'00')").run(user.id, user.name, user.name, user.role)
  }
  const state = () => readWorkspace(db).state
  const cmd = (command: object, actor = admin) =>
    dispatch(db, actor, { command, userId: actor.id, revision: readWorkspace(db).revision })
  const draft = (name: string) =>
    (cmd({ action: 'createProcess', template: 'general', name }).result as Workflow).id
  const publish = (workflowId: string) => cmd({ action: 'publish', workflowId })
  function add(workflowId: string, edgeId?: string, type = 'automation') {
    return cmd({ action: 'addWorkflowNode', workflowId, type, edgeId, position: { x: 100, y: 350 } }).result!
      .id
  }
  function setup(workflowId: string, nodeId: string, config: Automation, actor = admin) {
    return cmd(
      {
        action: 'configureWorkflowNode',
        config: { type: 'automation', workflowId, nodeId, label: config.kind, config },
      },
      actor,
    )
  }
  const configure = (workflowId: string, nodeId: string, type: string, values: object) =>
    cmd({ action: 'configureWorkflowNode', config: { workflowId, nodeId, label: type, type, ...values } })
  const edge = (workflowId: string, sourceNodeId: string, targetNodeId: string) =>
    cmd({ action: 'addWorkflowEdge', workflowId, sourceNodeId, targetNodeId }).result!.id
  const exit = (workflowId: string, nodeId: string) =>
    state()
      .workflows.find((w) => w.id === workflowId)!
      .edges.find((e) => e.sourceNodeId === nodeId)!.id
  const get = (id: string) => state().executions.find((e) => e.id === id)!
  async function submit(workflowId: string, subject = 'Bearing') {
    const result = cmd({ action: 'submitRequest', workflowId, formData: { subject } }, owner)
    const e = result.state.executions.find((e) => e.requestId === result.result!.id)!
    if (result.drive) await driveProcesses(db, owner, result.drive.id)
    return get(e.id)
  }
  async function decide(e: Execution, actor = manager, opts: object = {}) {
    const { drive } = cmd({ action: 'approve', executionId: e.id, ...opts }, actor)
    if (drive) await driveProcesses(db, actor, drive.id)
    return get(e.id)
  }
  const child = draft('Factory')
  configure(child, 'approval', 'approval', { role: finance.role })
  publish(child)
  const main = draft('Procurement')
  function branch(name: string, wait = true, workflowId = child) {
    return { name, workflowId, wait, bindings: [{ source: 'field:subject', target: 'subject' }] }
  }
  return {
    db,
    main,
    child,
    state,
    get,
    cmd,
    draft,
    publish,
    setup,
    configure,
    add,
    edge,
    exit,
    submit,
    decide,
    branch,
  }
}

test('two required children join once before a real write while independent work stays open', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'istra-groups-'))
  const path = join(folder, 'erp.sqlite')
  const sql = new DatabaseSync(path)
  const previous = process.env.ISTRA_SQL_CONFIG
  process.env.ISTRA_SQL_CONFIG = join(folder, 'config.json')
  writeFileSync(
    process.env.ISTRA_SQL_CONFIG,
    JSON.stringify([{ id: 'ERP', driver: 'sqlite', path, tables: ['Orders'], writable: ['Orders'] }]),
  )
  t.after(() => {
    sql.close()
    if (previous) process.env.ISTRA_SQL_CONFIG = previous
    else delete process.env.ISTRA_SQL_CONFIG
    rmSync(folder, { recursive: true })
  })
  sql.exec('CREATE TABLE Orders (Id TEXT, Title TEXT)')
  const { db, main, branch, cmd, get, state, publish, setup, configure, add, submit, decide } = fixture(t)
  const write = add(main, 'finish', 'sql')
  configure(main, write, 'sql', {
    connection: 'ERP',
    statement: 'INSERT INTO Orders (Id,Title) VALUES (@_requestId,@subject)',
  })
  const fork = add(main, 'finish')
  setup(main, fork, {
    kind: 'fork',
    branches: [branch('Warehouse'), branch('Plant'), branch('Reporting', false)],
  })
  configure(main, 'approval', 'approval', { role: manager.role, editable: ['subject'] })
  publish(main)
  const e = await decide(await submit(main), manager, { edits: { subject: 'Updated' } })
  assert.equal(e.currentNodeId, fork)
  await tickTimers(db)
  const children = state().executions.filter((c) => c.parent?.executionId === e.id)
  assert.equal(children.length, 3)
  assert.equal(visibleState(state(), owner).executions.length, 4)
  assert.equal(visibleState(state(), manager).executions.length, 1)
  assert.equal(
    visibleState(state(), finance).executions.some((c) => c.parent),
    false,
  )
  assert.equal(state().requests.filter((r) => r.formData.subject === 'Updated').length, 4)
  assert.throws(() => cmd({ action: 'cancel', requestId: e.requestId }, owner), /Bağlı/)
  await decide(children[1], finance)
  assert.equal(get(e.id).currentNodeId, fork)
  assert.equal(sql.prepare('SELECT * FROM Orders').all().length, 0)
  cmd({ action: 'approve', executionId: children[0].id }, finance)
  await Promise.all([
    driveProcesses(db, finance, children[0].id),
    tickTimers(db),
    driveProcesses(db, finance, children[1].id),
  ])
  await tickTimers(db)
  assert.equal(get(e.id).status, 'approved')
  assert.equal(get(children[2].id).status, 'running')
  assert.deepEqual(
    sql
      .prepare('SELECT * FROM Orders')
      .all()
      .map((r) => [r.Id, r.Title]),
    [[e.requestId, 'Updated']],
  )
  assert.equal(
    state().historyEvents.filter((h) => h.executionId === e.id && h.type === 'automated').length,
    1,
  )
  await decide(children[2], finance, { action: 'reject', comment: 'No' })
  assert.equal(get(e.id).status, 'approved')
})

for (const reason of ['reject', 'cancel', 'timeout']) {
  test('required child stops continuation on ' + reason, async (t) => {
    const { main, db, state, get, branch, cmd, setup, add, publish, submit, decide } = fixture(t)
    const fork = add(main, 'review')
    setup(main, fork, { kind: 'fork', timeout: 1, branches: [branch('Required')] })
    publish(main)
    const e = await submit(main)
    const child = state().executions.at(-1)!
    if (reason === 'reject')
      await decide(child, finance, { action: 'reject', comment: 'Rejected by finance' })
    if (reason === 'cancel') {
      cmd({ action: 'cancel', requestId: child.requestId }, owner)
      await driveProcesses(db, owner, child.id)
    }
    if (reason === 'timeout') {
      await tickTimers(db, Date.parse(e.updatedAt) + 3600000)
      await decide(child, finance)
    }
    assert.equal(get(e.id).status, reason === 'reject' ? 'rejected' : 'failed')
    assert.equal(get(e.id).currentNodeId, fork)
    assert.throws(
      () =>
        cmd(
          { action: 'submitRequest', workflowId: main, sourceId: e.requestId, formData: { subject: 'x' } },
          owner,
        ),
      /Bağlı/,
    )
  })
}

test('an independent child starts at timer expiry, survives parent completion and never restarts', async (t) => {
  const { main, db, state, get, branch, setup, add, publish, submit, decide, configure } = fixture(t)
  setup(main, add(main, 'finish'), { kind: 'fork', branches: [branch('Independent', false)] })
  configure(main, add(main, 'finish', 'timer'), 'timer', { minutes: 1 })
  publish(main)
  const parked = await decide(await submit(main))
  const now = Date.parse(parked.updatedAt) + 60000
  await Promise.all([tickTimers(db, now), tickTimers(db, now)])
  assert.equal(get(parked.id).status, 'approved')
  assert.equal(state().executions.length, 2)
  assert.equal(state().executions.at(-1)!.status, 'running')
})

test('ineligible targets cannot start a partial group and self-links are refused', async (t) => {
  const { main, cmd, state, branch, setup, add, publish, submit, draft } = fixture(t)
  const fork = add(main, 'review')
  setup(main, fork, { kind: 'fork', branches: [branch('Self', true, main)] })
  assert.throws(() => publish(main), /kendisini/)
  const restricted = draft('Restricted')
  cmd({ action: 'audience', workflowId: restricted, roles: [], branch: 'Other', department: '' })
  publish(restricted)
  setup(main, fork, { kind: 'fork', branches: [branch('A'), branch('B', false, restricted)] })
  publish(main)
  assert.equal((await submit(main)).status, 'failed')
  assert.equal(state().requests.length, 1)
})

test('named decisions require valid codes, a reason and post-edit fields, then route on the stored decision', async (t) => {
  const { main, cmd, configure, add, setup, exit, edge, publish, submit, decide, state } = fixture(t)
  configure(main, 'approval', 'approval', {
    role: manager.role,
    editable: ['description'],
    actions: [{ code: 'inspect', label: 'Inspect', reason: true, required: ['description'] }],
  })
  const route = add(main, 'finish')
  const review = add(main, undefined, 'approval')
  configure(main, review, 'approval', { role: finance.role })
  edge(main, review, 'end')
  setup(main, route, {
    kind: 'route',
    source: 'action:approval',
    routes: [
      { edgeId: exit(main, route), value: '' },
      { edgeId: edge(main, route, review), value: 'inspect' },
    ],
  })
  publish(main)
  const e = await submit(main)
  const run = (opts: object) =>
    cmd({ action: 'approve', executionId: e.id, code: 'inspect', ...opts }, manager)
  assert.throws(() => run({ code: 'bogus' }), /geçersiz/)
  assert.throws(() => run({}), /gerekçe/)
  assert.throws(() => run({ comment: 'reason' }), /zorunlu/)
  const next = await decide(e, manager, {
    code: 'inspect',
    comment: 'Check',
    edits: { description: 'Changed' },
  })
  assert.equal(next.currentNodeId, review)
  assert.equal(next.variables?.['action:approval'], 'inspect')
  assert.equal(visibleState(state(), owner).executions[0].variables, undefined)
  assert.equal(state().historyEvents.find((h) => h.type === 'approved')?.data?.actionLabel, 'Inspect')
  assert.equal((await decide(await submit(main))).status, 'approved')
})

test('form variables are reassigned on correction and restricted fields cannot be forwarded', async (t) => {
  const { main, cmd, setup, publish, configure, branch, add, submit, get, db } = fixture(t)
  const assign = add(main, 'review')
  setup(main, assign, { kind: 'set', source: 'field:subject', dataType: 'text', name: 'part' })
  configure(main, 'approval', 'approval', { role: 'Manager', returnLabel: 'Return' })
  const target = branch('Transfer')
  target.bindings[0].source = 'var:' + assign
  setup(main, add(main, 'finish'), { kind: 'fork', branches: [target] })
  const field = { key: 'subject', type: 'text', label: 'Subject', required: true }
  configure(main, 'form', 'form', { fields: [{ ...field, viewRoles: ['Requester'] }] })
  assert.throws(() => publish(main), /Kısıtlı/)
  configure(main, 'form', 'form', { fields: [field] })
  publish(main)
  const e = await submit(main)
  assert.equal(e.variables?.['var:' + assign], 'Bearing')
  cmd({ action: 'returnForCorrection', executionId: e.id, comment: 'Correction' }, manager)
  cmd(
    {
      action: 'submitRequest',
      workflowId: main,
      correctionId: e.requestId,
      formData: { subject: 'Revised' },
    },
    owner,
  )
  assert.equal(get(e.id).variables, undefined)
  await driveProcesses(db, owner, e.id)
  assert.equal(get(e.id).variables?.['var:' + assign], 'Revised')
})

function priceList(db: DatabaseSync) {
  return saveLookup(db, admin, {
    name: 'Unit prices',
    connection: 'IstraFlow',
    table: 'Stoklar',
    valueColumn: 'Kod',
    labelColumn: 'Ad',
    extra: ['Fiyat'],
    filters: [{ column: 'Grup', operator: 'department', value: '' }],
    descending: false,
    limit: 10,
  })
}

test('saved reads are scoped to the applicant, typed, private and usable after approval', async (t) => {
  const { db, main, state, exit, edge, setup, add, configure, publish, submit, decide } = fixture(t)
  db.prepare("INSERT INTO staff VALUES ('Requester',1,0,?)").run(JSON.stringify({ department: 'Ağ' }))
  const route = add(main, 'finish')
  const read = add(main, 'finish')
  const second = add(main, undefined, 'approval')
  configure(main, second, 'approval', { role: finance.role })
  edge(main, second, 'end')
  const config = {
    kind: 'read',
    name: 'price',
    lookupId: priceList(db).id,
    column: 'Fiyat',
    dataType: 'number',
  } as const
  assert.throws(() => setup(main, read, config, { ...admin, permissions: ['design'] }), /yetkiniz/)
  setup(main, read, config)
  setup(main, route, {
    kind: 'route',
    source: 'var:' + read,
    routes: [
      { edgeId: exit(main, route), value: '' },
      { edgeId: edge(main, route, second), value: '42.5' },
    ],
  })
  publish(main)
  const e = await decide(await submit(main))
  assert.equal(e.variables?.['var:' + read], 42.5)
  assert.equal(e.currentNodeId, second)
  const view = visibleState(state(), finance)
  assert.ok(!Object.hasOwn(view.executions[0], 'variables'))
  assert.ok(!JSON.stringify(view.historyEvents).includes('42.5'))
})

test('missing and multiple SQL rows take different exits, without manufacturing a numeric value', async (t) => {
  const { db, main, setup, add, edge, publish, submit } = fixture(t)
  const read = add(main, 'review')
  const empty = add(main, undefined, 'end')
  const error = add(main, undefined, 'end')
  setup(main, read, {
    kind: 'read',
    name: 'price',
    lookupId: priceList(db).id,
    column: 'Fiyat',
    dataType: 'number',
    empty: edge(main, read, empty),
    error: edge(main, read, error),
  })
  publish(main)
  const missing = await submit(main)
  assert.equal(missing.currentNodeId, empty)
  assert.equal(missing.variables, undefined)
  db.prepare("INSERT INTO staff VALUES ('Requester',1,0,?)").run(JSON.stringify({ department: 'Donanım' }))
  const ambiguous = await submit(main)
  assert.equal(ambiguous.currentNodeId, error)
  assert.equal(ambiguous.variables, undefined)
})

test('a cancelled read or changed requester cannot apply stale results', async (t) => {
  const { db, main, cmd, setup, add, publish, get } = fixture(t)
  db.prepare("INSERT INTO staff VALUES ('Requester',1,0,?)").run(JSON.stringify({ department: 'Ağ' }))
  setup(main, add(main, 'review'), {
    kind: 'read',
    name: 'price',
    lookupId: priceList(db).id,
    column: 'Fiyat',
    dataType: 'number',
  })
  publish(main)
  for (const cancel of [true, false]) {
    const sent = cmd({ action: 'submitRequest', workflowId: main, formData: { subject: 'Switch' } }, owner)
    const e = sent.state.executions.at(-1)!
    const pending = driveProcesses(db, owner, e.id)
    if (cancel) cmd({ action: 'cancel', requestId: e.requestId }, owner)
    else db.exec('UPDATE staff SET active=0')
    await pending
    assert.equal(get(e.id).status, cancel ? 'cancelled' : 'failed')
    assert.equal(get(e.id).variables, undefined)
  }
})

test('publish blocks a route that can bypass the variable assignment', (t) => {
  const { main, setup, add, edge, exit, publish } = fixture(t)
  const route = add(main, 'review')
  const assign = add(main, 'finish')
  setup(main, assign, { kind: 'set', name: 'part', source: 'field:subject', dataType: 'text' })
  setup(main, route, {
    kind: 'route',
    source: 'var:' + assign,
    routes: [
      { edgeId: exit(main, route), value: 'match' },
      { edgeId: edge(main, route, 'end'), value: '' },
    ],
  })
  assert.throws(() => publish(main), /önce atanmalı/)
})

test('additional permission is enforced on the server even for an otherwise valid reviewer', async (t) => {
  const { main, configure, cmd, publish, submit, decide } = fixture(t)
  configure(main, 'approval', 'approval', {
    role: manager.role,
    actions: [{ code: 'release', label: 'Release', reason: false, required: [], requiredRole: finance.role }],
  })
  publish(main)
  const e = await submit(main)
  const action = { action: 'approve', executionId: e.id, code: 'release' }
  assert.throws(() => cmd(action, manager), /ek rol/)
  assert.throws(() => cmd(action, finance), /yetkiniz/)
  assert.equal((await decide(e, { ...manager, roles: [finance.role] }, action)).status, 'approved')
})

test('exception exits can only open a human review and leave the success path distinct', async (t) => {
  const { main, db, state, setup, add, publish, get, exit, submit, decide, branch, edge, configure } =
    fixture(t)
  const fork = add(main, 'finish')
  const review = add(main, undefined, 'approval')
  configure(main, review, 'approval', { role: manager.role })
  const reviewEdge = edge(main, fork, review)
  edge(main, review, 'end')
  const config = { kind: 'fork' as const, timeout: 1, branches: [branch('A')] }
  setup(main, fork, { ...config, review: { rejected: exit(main, fork) } })
  assert.throws(() => publish(main), /ayrı onay/)
  setup(main, fork, { ...config, review: { rejected: reviewEdge, timeout: reviewEdge } })
  publish(main)
  for (const result of ['rejected', 'timeout', 'approved']) {
    const parent = await decide(await submit(main))
    const child = state().executions.at(-1)!
    if (result === 'timeout') await tickTimers(db, Date.parse(parent.updatedAt) + 3600000)
    else await decide(child, finance, result === 'rejected' ? { action: 'reject', comment: 'Declined' } : {})
    const e = get(parent.id)
    assert.equal(e.currentNodeId, result === 'approved' ? 'end' : review)
    if (result !== 'approved') {
      assert.equal(e.status, 'running')
      assert.equal((await decide(e)).status, 'approved')
    }
  }
})

test('a retired decision code blocks publication until its routes are repaired', (t) => {
  const { main, add, setup, publish, configure, edge, exit } = fixture(t)
  const route = add(main, 'finish')
  configure(main, 'approval', 'approval', {
    role: manager.role,
    actions: [{ code: 'inspect', label: 'Inspect', required: [], reason: false }],
  })
  setup(main, route, {
    kind: 'route',
    source: 'action:approval',
    routes: [
      { edgeId: exit(main, route), value: '' },
      { edgeId: edge(main, route, add(main, undefined, 'end')), value: 'removed' },
    ],
  })
  assert.throws(() => publish(main), /güncel işlemler/)
})

test('a deactivated pinned version cannot be silently replaced by a newer form', async (t) => {
  const { main, child, add, setup, cmd, state, publish, branch, submit } = fixture(t)
  setup(main, add(main, 'review'), { kind: 'fork', branches: [branch('Pinned')] })
  publish(main)
  const replacement = cmd({ action: 'version', workflowId: child }).result!.id
  publish(replacement)
  assert.equal((await submit(main)).status, 'failed')
  assert.equal(state().executions.length, 1)
})

test('an empty optional field uses the default exit on a three-way decision', async (t) => {
  const { main, add, setup, exit, edge, publish, submit } = fixture(t)
  const route = add(main, 'review')
  setup(main, route, {
    kind: 'route',
    source: 'field:description',
    routes: [
      { edgeId: exit(main, route), value: '' },
      { edgeId: edge(main, route, add(main, undefined, 'end')), value: 'A' },
      { edgeId: edge(main, route, add(main, undefined, 'end')), value: 'B' },
    ],
  })
  publish(main)
  assert.equal((await submit(main)).currentNodeId, 'approval')
})

test('a two-level group recovers an unprocessed submission and resumes each ancestor once', async (t) => {
  const { db, cmd, state, get, main, draft, branch, setup, add, publish, decide } = fixture(t)
  const middle = draft('Production')
  setup(middle, add(middle, 'finish'), { kind: 'fork', branches: [branch('Parts')] })
  publish(middle)
  setup(main, add(main, 'finish'), { kind: 'fork', branches: [branch('Planning', true, middle)] })
  publish(main)
  const sent = cmd({ action: 'submitRequest', workflowId: main, formData: { subject: 'Parts' } }, owner)
  const parent = sent.state.executions[0]
  cmd({ action: 'approve', executionId: parent.id }, manager)
  await Promise.all([tickTimers(db), tickTimers(db)])
  assert.equal(state().executions.length, 2)
  const planning = state().executions.at(-1)!
  await decide(planning)
  const leaf = state().executions.at(-1)!
  assert.equal(leaf.parent?.executionId, planning.id)
  await decide(leaf, finance)
  assert.equal(get(parent.id).status, 'approved')
  assert.equal(get(planning.id).status, 'approved')
  assert.equal(state().historyEvents.filter((h) => h.type === 'automated').length, 2)
})

test('typed SQL lists remain private until mapped and incompatible child fields block publication', async (t) => {
  const { db, main, branch, setup, add, publish, submit, state } = fixture(t)
  db.prepare("INSERT INTO staff VALUES ('Requester',1,0,?)").run(JSON.stringify({ department: 'Donanım' }))
  const lookupId = priceList(db).id
  const rows = add(main, 'review')
  const count = add(main, 'review')
  setup(main, count, { kind: 'read', name: 'count', dataType: 'number', column: '$count', lookupId })
  setup(main, rows, { kind: 'read', name: 'items', dataType: 'table', column: '$rows', lookupId })
  const fork = add(main, 'finish')
  const target = branch('Factory')
  target.bindings[0].source = 'var:' + count
  setup(main, fork, { kind: 'fork', branches: [target] })
  assert.throws(() => publish(main), /alan türlerini/)
  setup(main, fork, { kind: 'fork', branches: [branch('Factory')] })
  publish(main)
  const e = await submit(main)
  const items = e.variables?.['var:' + rows]
  assert.ok(Array.isArray(items))
  assert.equal(items.length, 2)
  assert.equal(e.variables?.['var:' + count], 2)
  assert.ok(!JSON.stringify(visibleState(state(), owner)).includes('STK001'))
})

test('SQL type mismatch cannot become zero or take the normal path', async (t) => {
  const { db, main, setup, add, publish, submit } = fixture(t)
  db.prepare("INSERT INTO staff VALUES ('Requester',1,0,?)").run(JSON.stringify({ department: 'Ağ' }))
  const read = add(main, 'review')
  setup(main, read, {
    kind: 'read',
    name: 'amount',
    lookupId: priceList(db).id,
    column: '$label',
    dataType: 'number',
  })
  publish(main)
  const result = await submit(main)
  assert.equal(result.status, 'failed')
  assert.equal(result.currentNodeId, read)
  assert.equal(result.variables, undefined)
})

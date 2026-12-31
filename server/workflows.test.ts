import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dispatch, visibleState } from './commands.ts'
import { openDatabase, readWorkspace } from './database.ts'

test('version, publish, copy and archive preserve historical graphs and hide drafts', t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const designer = { name: 'Ada', role: 'Admin', id: 'designer' }
  const owner = { name: 'Ece', role: 'Requester', id: 'owner' }
  for (const actor of [designer, owner]) {
    db.prepare("INSERT INTO users VALUES (?,?,?,?, '', x'00')").run(actor.id, actor.id, actor.name, actor.role)
  }
  const run = (command: object, actor = designer) => dispatch(db, actor, {
    command, userId: actor.id, revision: readWorkspace(db).revision,
  })
  const workflowId = 'wf-purchase-approval'
  const move = { action: 'moveWorkflowNode', nodeId: 'n-start', position: { x: 60, y: 80 }, workflowId }
  const submit = { action: 'submitRequest', workflowId, formData: { product: 'Pen', quantity: 1, unitPrice: 3 } }
  run(submit, owner)
  assert.throws(() => run(move), { status: 403 })
  const draft = run({ workflowId, action: 'version' }).state.workflows[1]
  assert.equal(draft.version, 2)
  assert.throws(() => run({ workflowId, action: 'version' }), { status: 422 })
  assert.throws(() => run({ ...submit, workflowId: draft.id }, owner), { status: 403 })
  assert.equal(visibleState(readWorkspace(db).state, owner).workflows.length, 1)
  run({ ...move, workflowId: draft.id })
  const published = run({ workflowId: draft.id, action: 'publish' })
  assert.equal(published.state.workflows[0].lifecycle, 'archived')
  assert.equal(published.state.workflows[1].nodes[0].position.x, 60)
  assert.equal(readWorkspace(db).state.executions[0].workflowSnapshot.nodes[0].position.x, 24)
  assert.throws(() => run(submit, owner), { status: 403 })
  const copy = run({ workflowId, action: 'copy', name: 'Second' }).state.workflows[2]
  run({ action: 'removeWorkflowNode', workflowId: copy.id, nodeId: 'n-start' })
  assert.throws(() => run({ action: 'publish', workflowId: copy.id }), { status: 422 })
  assert.equal(run({ action: 'archive', workflowId: copy.id }).state.workflows[2].lifecycle, 'archived')
})

test('retargeting is atomic and preserves the condition branch and published version', (t) => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const actor = { id: 'editor', name: 'Editor', role: 'Admin' }
  db.prepare("INSERT INTO users VALUES (?,?,?,?, '', x'00')").run(actor.id, actor.id, actor.name, actor.role)
  const run = (command: object) =>
    dispatch(db, actor, { command, userId: actor.id, revision: readWorkspace(db).revision })
  const published = readWorkspace(db).state.workflows[0]
  const draft = run({ action: 'version', workflowId: published.id }).state.workflows[1]
  const edge = draft.edges.find((e) => e.label === 'otherwise')!
  const move = {
    action: 'retargetWorkflowEdge',
    workflowId: draft.id,
    edgeId: edge.id,
    targetNodeId: 'n-end',
  }
  const before = readWorkspace(db).revision
  for (const targetNodeId of ['n-condition', 'n-start', 'n-approval-manager', 'missing']) {
    assert.throws(() => run({ ...move, targetNodeId }))
  }
  assert.throws(() => run({ ...move, workflowId: published.id }), { status: 403 })
  assert.equal(readWorkspace(db).revision, before)
  run(move)
  const after = readWorkspace(db)
  assert.equal(after.revision, before + 1)
  assert.deepEqual(after.state.workflows[0], published)
  assert.deepEqual(
    after.state.workflows[1].edges.find((e) => e.id === edge.id),
    { ...edge, targetNodeId: 'n-end' },
  )
})

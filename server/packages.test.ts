import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDatabase, readWorkspace } from './database.ts'
import { exportPackage, loadPackage } from './packages.ts'
import { dispatch } from './commands.ts'

const admin = { id: 'ada', name: 'Ada', role: 'Admin' }
const id = 'wf-purchase-approval'
const mapping = { 'role:Manager': 'Manager', 'role:Finance Manager': 'Finance Manager' }
test('portable package creates an independent, unpublished family with no runtime records', (t) => {
  const source = openDatabase(':memory:')
  const target = openDatabase(':memory:')
  t.after(() => {
    source.close()
    target.close()
  })
  for (const db of [source, target])
    db.prepare("INSERT INTO users VALUES(?,?,?,?, '',x'00')").run('ada', 'ada', 'Ada', 'Admin')
  const owner = { id: 'can', role: 'Requester', name: 'Can' }
  source.prepare("INSERT INTO users VALUES(?,?,?,?, '',x'00')").run('can', 'can', 'Can', 'Requester')
  dispatch(source, owner, {
    userId: 'can',
    revision: readWorkspace(source).revision,
    command: {
      action: 'submitRequest',
      workflowId: id,
      formData: { product: 'SECRET PRODUCT', quantity: 1, unitPrice: 5 },
    },
  })
  const file = JSON.parse(JSON.stringify(exportPackage(source, admin, id)))
  assert.ok(!JSON.stringify(file).includes('SECRET PRODUCT'))
  assert.equal(file.requests, undefined)
  assert.equal(file.lifecycle, undefined)
  assert.throws(() => exportPackage(source, owner, id))
  assert.throws(() => exportPackage(source, { ...admin, permissions: ['design'] }, id))
  const initial = readWorkspace(target)
  const input = { file, name: 'Imported', mapping }
  const preview = loadPackage(target, admin, { file }, false)
  assert.ok('needs' in preview)
  assert.deepEqual(
    preview.needs?.map((n) => n.source),
    ['Manager', 'Finance Manager'],
  )
  assert.throws(() => loadPackage(target, owner, input, true))
  assert.throws(() => loadPackage(target, admin, { ...input, mapping: {} }, true))
  assert.throws(() =>
    loadPackage(target, admin, { ...input, mapping: { ...mapping, 'role:Manager': 'unknown' } }, true),
  )
  assert.throws(() => loadPackage(target, admin, { ...input, file: { ...file, version: 2 } }, true))
  assert.throws(() => loadPackage(target, admin, { ...input, file: { ...file, requests: [] } }, true))
  assert.deepEqual(readWorkspace(target), initial)
  const result = loadPackage(target, admin, input, true)
  const { state, revision } = readWorkspace(target)
  const draft = state.workflows.at(-1)!
  assert.equal(result.id, draft.id)
  assert.notEqual(draft.id, id)
  assert.equal(draft.familyId, draft.id)
  assert.equal(draft.lifecycle, 'draft')
  assert.equal(state.requests.length, 0)
  assert.deepEqual(state.workflows[0], initial.state.workflows[0])
  assert.deepEqual(JSON.parse(JSON.stringify(draft.nodes)), file.nodes)
  assert.deepEqual(draft.edges, file.edges)
  assert.throws(() => loadPackage(target, admin, input, true))
  dispatch(target, admin, {
    userId: admin.id,
    revision,
    command: { action: 'publish', workflowId: draft.id },
  })
  assert.equal(readWorkspace(target).state.workflows.at(-1)?.lifecycle, 'active')
})

test('a missing lookup blocks import and a mapped lookup retains local credentials and field permissions', (t) => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  db.prepare("INSERT INTO users VALUES(?,?,?,?, '',x'00')").run('ada', 'ada', 'Ada', 'Admin')
  const file = JSON.parse(JSON.stringify(exportPackage(db, admin, id)))
  const form = file.nodes.find((n: { type: string }) => n.type === 'form')
  form.config.fields.push({
    type: 'lookup',
    key: 'stock',
    label: 'Stok',
    labelEn: 'Stock',
    lookupId: 'Legacy stock',
    required: false,
    viewRoles: ['Old manager'],
    editRoles: ['Old manager'],
  })
  file.printLayout = { title: 'Review', blocks: [{ kind: 'field', value: 'stock', half: false }] }
  const input = {
    file,
    name: 'Mapped',
    mapping: { ...mapping, 'role:Old manager': 'Manager', 'lookup:Legacy stock': 'local' },
  }
  const preview = loadPackage(db, admin, input, false)
  assert.deepEqual(preview.needs?.find((n) => n.kind === 'lookup')?.options, [])
  assert.throws(() => loadPackage(db, admin, input, true))
  assert.throws(() => loadPackage(db, { ...admin, permissions: ['design'] }, input, false))
  const definition = {
    name: 'Stock',
    connection: 'IstraFlow',
    table: 'Stoklar',
    valueColumn: 'Kod',
    labelColumn: 'Ad',
    filters: [],
    descending: false,
    limit: 50,
  }
  db.prepare('INSERT INTO lookups VALUES (?,?,?,?,?)').run(
    'local',
    'Stock',
    JSON.stringify(definition),
    admin.id,
    new Date().toISOString(),
  )
  const result = loadPackage(db, admin, input, true)
  const graph = readWorkspace(db).state.workflows.at(-1)!
  const node = graph.nodes.find((n) => n.type === 'form')!
  const field = node.config.fields.at(-1)!
  assert.equal(field.lookupId, 'local')
  assert.deepEqual(field.viewRoles, ['Manager'])
  assert.equal(field.labelEn, 'Stock')
  assert.deepEqual(graph.printLayout, file.printLayout)
  const exported = JSON.stringify(exportPackage(db, admin, result.id!))
  assert.ok(!exported.includes('Stoklar'))
  assert.ok(exported.includes('"lookupId":"Stock"'))
})

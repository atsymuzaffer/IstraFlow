import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import type { Persona } from '../src/domain/types.ts'
import { newCard } from '../src/domain/board.ts'
import { openDatabase, readWorkspace } from './database.ts'
import { board, runReport, saveBoard } from './boards.ts'
import { excel, pdf } from './boardExport.ts'
import { dispatch, visibleState } from './commands.ts'
import { uploadFile, readFileFor } from './formFiles.ts'
import { buildQuery, definitionById, saveLookup } from './lookup.ts'
import { checkGrid, gridIssue, rowsOf, type GridColumn } from '../src/domain/grid.ts'
import { captureIssue } from '../src/domain/capture.ts'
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

const stock = {
  name: 'Stok bilgisi',
  connection: 'IstraFlow',
  table: 'Stoklar',
  valueColumn: 'Kod',
  labelColumn: 'Ad',
  extra: ['Fiyat', 'Grup', 'Birim'],
  filters: [],
  descending: false,
  limit: 50,
}
const document = { name: 'Form.pdf', content: Buffer.from('%PDF-1.7\n%%EOF').toString('base64') }
const ink = '[[[3,5],[130,85],[220,90]]]'
const file = { type: 'textarea', widget: 'attachment', key: 'file', label: 'Belge', required: true }
const signature = {
  type: 'textarea' as const,
  widget: 'signature' as const,
  key: 'sign',
  label: 'İmza',
  required: true,
}
const fields = [{ type: 'text', label: 'Konu', key: 'subject', required: true }, file, signature]
const layout = { title: 'İş emri', blocks: [{ kind: 'field', value: 'sign', half: true }] }

test('files are bound to the uploader or readable request fields, signatures and layouts survive snapshots', (t) => {
  const { db, state, run, cmd, workflowId, graph } = fixture(t)
  const attach = uploadFile(db, owner, document)
  const read = (actor: Persona) => readFileFor(db, actor, attach.id, () => visibleState(state(), actor))
  assert.equal(read(owner).type, 'application/pdf')
  assert.throws(() => read(manager))
  assert.throws(() => uploadFile(db, owner, { ...document, name: 'doc.png' }))
  assert.throws(() =>
    uploadFile(db, owner, { ...document, content: Buffer.alloc(1048577).toString('base64') }),
  )
  cmd({
    action: 'configureWorkflowNode',
    config: { workflowId, nodeId: 'form', label: 'Form', type: 'form', fields },
  })
  assert.throws(() => run('printLayout', { layout }, owner))
  assert.throws(() =>
    run('printLayout', { layout: { ...layout, blocks: [{ kind: 'field', value: 'lost', half: false }] } }),
  )
  run('printLayout', { layout })
  run('undoDraft')
  assert.equal(graph().printLayout, undefined)
  run('redoDraft')
  run('publish')
  assert.throws(() => run('printLayout', { layout }))
  const submit = (sign: string, id = attach.id) =>
    run('submitRequest', { formData: { ...formData, file: id, sign } }, owner)
  assert.throws(() => submit(ink, uploadFile(db, other, document).id))
  for (const bad of ['[[[1,2],[1,2]]]', '[[[0,1],[999,1]]]', '<svg/>']) assert.throws(() => submit(bad))
  assert.ok(captureIssue(signature, JSON.stringify([Array(361).fill([1, 1])])))
  submit(ink)
  assert.deepEqual(state().executions[0].workflowSnapshot.printLayout, layout)
  assert.equal(read(manager).name, document.name)
  assert.throws(() => read(other))
  const hidden = structuredClone(state())
  const node = hidden.executions[0].workflowSnapshot.nodes.find((n) => n.type === 'form')!
  node.config.fields.find((f) => f.key === 'file')!.viewRoles = ['Requester']
  const view = visibleState(hidden, manager)
  assert.equal(view.requests[0].formData.file, undefined)
  assert.throws(() => readFileFor(db, manager, attach.id, () => view))
})

test('child grids validate inner schema, recalculate cells and reject excessive nesting', () => {
  const children: GridColumn[] = [
    { key: 'n', label: 'Adet', type: 'number', required: true },
    { key: 'total', label: 'Tutar', type: 'formula', formula: 'n * 2' },
  ]
  const parent: GridColumn[] = [{ type: 'detail', key: 'parts', label: 'Kalemler', children, required: true }]
  assert.equal(gridIssue(parent), undefined)
  const check = (rows: object[]) =>
    rowsOf(checkGrid(parent, JSON.stringify([{ parts: JSON.stringify(rows) }])))
  assert.throws(() => check([{ n: '5', total: '99' }]))
  assert.equal(rowsOf(check([{ n: '5' }])[0].parts)[0].total, '10')
  for (const invalid of [[], [{}], [{ missing: '1' }], [{ n: 'abc' }], Array(101).fill({ n: '1' })])
    assert.throws(() => check(invalid))
  assert.ok(gridIssue([{ ...parent[0], children: parent }]))
  assert.ok(gridIssue([{ ...parent[0], children: [{ ...children[0], viewRoles: ['Admin'] }] }]))
})

test('SQL report predicates bind before the row limit without dropping profile restrictions', async (t) => {
  const { db } = fixture(t)
  await saveLookup(db, admin, {
    ...stock,
    limit: 1,
    filters: [{ column: 'Grup', operator: 'branch', value: '' }],
  })
  const source = board(db, admin).sources[1]
  const p = { column: 'Fiyat', operator: 'gte' as const, value: '1000', required: true, label: 'En az' }
  const s = { ...newCard(source, 'p'), parameters: [p] }
  const actor = { ...admin, branch: 'Donanım' }
  assert.equal((await runReport(db, actor, s)).rows[0][0], 'STK001')
  assert.equal((await runReport(db, admin, s)).sample, 0)
  await assert.rejects(runReport(db, actor, { ...s, parameters: [{ ...p, value: '' }] }))
  await assert.rejects(runReport(db, actor, { ...s, parameters: [{ ...p, column: 'hidden' }] }))
  const q = { ...p, column: '$label', operator: 'contains' as const, value: "' OR 1=1 --" }
  assert.equal((await runReport(db, actor, { ...s, parameters: [q] })).sample, 0)
  const sql = buildQuery(
    definitionById(db, source.id),
    ['Kod', 'Ad', ...stock.extra].map((name) => ({ name, type: 'text' })),
    actor,
    'dbo',
    [],
    undefined,
    [p, q],
  )
  assert.deepEqual(sql.values, ['Donanım', '1000', q.value])
  assert.ok(sql.sql.includes('CHARINDEX(@p2, [Ad])') && !sql.sql.includes(q.value))
})

test('pivots keep exact totals, weighted averages and the same parameters for export', async (t) => {
  const { db } = fixture(t)
  await saveLookup(db, admin, stock)
  const source = board(db, admin).sources[1]
  const s = {
    ...newCard(source, 'pivot'),
    kind: 'pivot' as const,
    group: 'Grup',
    cross: 'Birim',
    metric: 'sum' as const,
    value: 'Fiyat',
    parameters: [{ column: 'Grup', operator: 'eq' as const, label: 'Grup', value: '', required: false }],
  }
  saveBoard(db, admin, { version: 0, cards: [s] })
  assert.deepEqual(board(db, admin).cards, [s])
  const table = await runReport(db, admin, s)
  assert.deepEqual(table.rows.at(-1), ['Genel', 42.5, 5500, 5542.5])
  assert.equal((await runReport(db, admin, { ...s, metric: 'average' })).rows.at(-1)?.at(-1), 1847.5)
  assert.equal((await runReport(db, admin, { ...s, metric: 'rows' })).rows.at(-1)?.at(-1), 3)
  await assert.rejects(runReport(db, admin, { ...s, cross: 'Grup' }))
  await assert.rejects(runReport(db, { ...admin, permissions: ['reports'] }, s))
  const filtered = await runReport(db, admin, { ...s, parameters: [{ ...s.parameters[0], value: 'Ağ' }] })
  assert.equal(filtered.sample, 1)
  assert.equal(excel(filtered).toString('ascii', 0, 2), 'PK')
  assert.equal((await pdf(s.title, filtered)).toString('ascii', 0, 4), '%PDF')
})

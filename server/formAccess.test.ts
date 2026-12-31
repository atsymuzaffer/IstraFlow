import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { WorkflowSnapshot, FormField, Persona, FormValues } from '../src/domain/types.ts'
import { formEvents, eventIssue, loadRows } from '../src/domain/formEvents.ts'
import { visibleFields, projectValues } from '../src/domain/formAccess.ts'
import { checkGrid, type GridColumn, rowChecks } from '../src/domain/grid.ts'
import { prepareValues, requestFor } from './formAccess.ts'
import { validateFormValues } from '../src/domain/engine.ts'

const user: Persona = { id: 'u1', name: 'Operator', role: 'Requester' }
const manager: Persona = { id: 'u2', name: 'Manager', role: 'Manager' }
const columns: GridColumn[] = [
  {
    key: 'units',
    label: 'Adet',
    type: 'number',
    required: true,
    check: { other: 'stock', operator: 'gt', message: 'Stok yetersiz.', effect: 'require', reason: 'reason' },
  },
  { key: 'stock', label: 'Stok', type: 'number' },
  { key: 'reason', label: 'Gerekçe', type: 'text' },
  { key: 'cost', label: 'Maliyet', type: 'number', viewRoles: ['Manager'] },
  { key: 'total', label: 'Tutar', type: 'formula', formula: 'units * cost' },
]
const fields: FormField[] = [
  { key: 'title', label: 'Konu', type: 'text', required: false, viewRoles: ['Manager'] },
  { key: 'locked', label: 'Sabit', type: 'text', required: false, editRoles: ['Manager'] },
  { key: 'parts', label: 'Parçalar', type: 'grid', required: true, grid: columns },
  {
    key: 'total',
    label: 'Toplam',
    type: 'number',
    required: true,
    computed: { op: 'sumLines', operands: ['parts'], column: 'total' },
  },
  {
    key: 'double',
    label: 'Genel toplam',
    type: 'number',
    required: true,
    computed: { op: 'formula', expression: 'total * 2' },
  },
]
const graph: WorkflowSnapshot = {
  edges: [],
  nodes: [{ id: 'form', type: 'form', position: { x: 0, y: 0 }, label: 'Talep', config: { fields } }],
}
const row = { units: '2', stock: '3', cost: '762', total: '1524' }
const data: FormValues = {
  title: 'private',
  locked: 'keep',
  parts: JSON.stringify([row]),
  total: 1524,
  double: 3048,
}

test('redaction includes title, labels, table formulas and transitive totals', () => {
  const shown = visibleFields(fields, user)
  assert.deepEqual(
    shown.map((f) => f.key),
    ['locked', 'parts'],
  )
  const view = requestFor(
    {
      id: 'r',
      workflowId: 'w',
      status: 'in-progress',
      createdAt: '',
      formData: data,
      lookupLabels: { title: 'private' },
      title: 'private',
    },
    fields,
    shown,
  )
  assert.deepEqual(view.formData, { locked: 'keep', parts: '[{"units":"2","stock":"3"}]' })
  assert.equal(view.title, undefined)
  assert.deepEqual(view.lookupLabels, {})
  assert.deepEqual(projectValues(visibleFields(fields, manager), data), data)
})

test('a partial correction preserves private columns and cannot forge grants', () => {
  const input: FormValues = { parts: '[{"units":"1","stock":"3"}]' }
  prepareValues(graph, user, input, data)
  assert.equal(input.title, 'private')
  assert.equal(input.locked, 'keep')
  assert.equal(JSON.parse(String(input.parts))[0].cost, '762')
  const attempts: FormValues[] = [{ title: 'other' }, { locked: 'other' }, { parts: JSON.stringify([row]) }]
  for (const forged of attempts)
    assert.throws(() => prepareValues(graph, user, forged, data), { status: 403 })
  assert.throws(() => prepareValues(graph, user, { parts: '' }, data, true), { status: 403 })
})

test('numeric comparisons use exact decimals and explain blocked imports', () => {
  const insufficient = { units: '2,01', stock: '2' }
  assert.equal(rowChecks(columns, insufficient)[0].blocking, true)
  assert.throws(() => checkGrid(columns, JSON.stringify([insufficient])), /Gerekçe/)
  assert.doesNotThrow(() => checkGrid(columns, JSON.stringify([{ ...insufficient, reason: 'Bakım' }])))
  assert.deepEqual(rowChecks(columns, { units: '2,00', stock: '2' }), [])
})

test('event validation rejects loops and runs conditional submission guards', () => {
  const input: FormField = {
    key: 'qty',
    label: 'Adet',
    required: true,
    type: 'number',
    events: [
      {
        when: 'submit',
        action: 'block',
        condition: { key: 'qty', operator: 'gt', value: '5' },
        message: 'Limit aşıldı.',
      },
    ],
  }
  assert.equal(validateFormValues([input], { qty: '6' }).qty, 'Limit aşıldı.')
  assert.equal(formEvents([input], 'submit', { qty: '5' }).length, 0)
  input.events = [{ when: 'change', action: 'clear', source: 'qty' }]
  assert.ok(eventIssue([input], input))
})

test('saved reads map rows without accepting table identifiers from the browser', () => {
  const field: FormField = {
    key: 'list',
    label: 'Veriler',
    required: false,
    type: 'grid',
    lookupId: 'saved',
    grid: [
      { type: 'lookup', key: 'id', label: 'Kod' },
      { type: 'text', key: 'name', label: 'Ad', bind: '$label' },
    ],
  }
  assert.deepEqual(JSON.parse(loadRows(field, [{ value: '001', label: 'Parça' }])), [
    { id: '001', name: 'Parça' },
  ])
  assert.equal(loadRows(field, []), '')
})

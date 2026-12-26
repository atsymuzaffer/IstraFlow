import { it, expect } from 'vitest'
import { parseMutation, renderMutation, type WriteMapping } from './mutation'

it('preserves bound columns across SQL and visual mode for all write operations', () => {
  const bindings = [
    { column: 'Title', key: 'subject' },
    { column: 'Sorumlu kişi', key: '_ownerId' },
  ]
  const where = [
    { column: 'Id', key: '_requestId' },
    { column: 'Owner', key: '_ownerId' },
  ]
  const mappings: WriteMapping[] = [
    { operation: 'INSERT', table: 'İş emri', bindings, where: [] },
    { operation: 'UPDATE', table: 'Details', bindings, where },
    { operation: 'DELETE', table: 'Details', bindings: [], where },
  ]
  for (const m of mappings) expect(parseMutation(renderMutation(m))).toEqual(m)
  expect(() => renderMutation({ ...mappings[1], where: [] })).toThrow()
  expect(() => renderMutation({ ...mappings[0], table: 'Invalid]' })).toThrow()
})

import { expect, test } from 'vitest'
import { seedAppState } from '../domain/seed'
import { catalogFolder, processCatalog, processFolders } from './processCatalog'

const workflow = seedAppState().workflows[0]
const actor = {
  id: 'owner',
  name: 'Deniz',
  role: 'Manager',
  roles: ['Requester'],
  branch: 'İzmir',
  department: 'BT',
}
const restricted = {
  ...workflow,
  name: 'İş emri',
  folder: 'Operasyon / Servisler',
  audience: { roles: ['Manager', 'Finance Manager'], branch: 'İzmir', department: 'BT' },
}

test('start rights include secondary roles, exclude drafts, historical versions and mismatched audiences', () => {
  expect(processCatalog([restricted], actor)).toEqual([restricted])
  for (const profile of [{ department: 'İK' }, { branch: 'Bursa' }, { roles: [] }, { role: 'Requester' }]) {
    expect(processCatalog([restricted], { ...actor, ...profile })).toEqual([])
  }
  expect(
    processCatalog(
      [
        { ...workflow, lifecycle: 'draft' },
        { ...workflow, lifecycle: 'archived' },
      ],
      actor,
    ),
  ).toEqual([])
  expect(processCatalog([workflow], { ...actor, role: 'Admin', roles: [] })).toEqual([])
  expect(processCatalog([workflow], undefined)).toEqual([])
})

test('search matches Turkish names, nested folders and descriptions without exposing other branches', () => {
  const other = { ...restricted, audience: { ...restricted.audience, branch: 'Ankara' } }
  const visible = { ...restricted, description: 'Bakım' }
  for (const search of ['iş', 'SERVİSLER', 'BAKIM', 'operasyon']) {
    expect(processCatalog([other, visible], actor, search)).toEqual([visible])
  }
  expect(processCatalog([other, visible], actor, 'malzeme')).toEqual([])
})

test('tree keeps sibling counts and process order, normalizes slashes and defaults to department or general', () => {
  const item = { ...restricted, folder: ' / Operasyon // Servisler / ', name: 'Arıza' }
  expect(catalogFolder(item)).toBe('Operasyon / Servisler')
  expect(catalogFolder({ ...restricted, folder: ' / ' })).toBe('BT')
  expect(catalogFolder(workflow)).toBe('Genel')
  const [branch] = processFolders([restricted, item, { ...restricted, folder: 'Operasyon' }])
  expect(branch.count).toBe(3)
  expect(branch.processes).toHaveLength(1)
  expect(branch.children.get('Servisler')?.processes).toEqual([item, restricted])
})

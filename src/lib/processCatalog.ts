import { canStartProcess } from '../domain/access'
import type { Persona, Workflow } from '../domain/types'
import { t } from './i18n'

function folderPath(workflow: Workflow) {
  const parts = workflow.folder
    ?.split('/')
    .map((part) => part.trim())
    .filter(Boolean)
  return parts?.length ? parts : [workflow.audience?.department || t('Genel')]
}

export function catalogFolder(workflow: Workflow) {
  return folderPath(workflow).join(' / ')
}

export function processCatalog(workflows: Workflow[], actor?: Persona, query = '') {
  const phrase = query.trim().toLocaleLowerCase('tr')
  return workflows.filter(
    (w) =>
      canStartProcess(actor, w) &&
      (!phrase ||
        [w.name, w.description, catalogFolder(w), w.audience?.department]
          .join(' ')
          .toLocaleLowerCase('tr')
          .includes(phrase)),
  )
}

export interface ProcessFolder {
  name: string
  path: string
  count: number
  children: Map<string, ProcessFolder>
  processes: Workflow[]
}

export function processFolders(catalog: Workflow[]) {
  const root = new Map<string, ProcessFolder>()
  const order = new Intl.Collator('tr', { numeric: true })
  for (const workflow of catalog) {
    let children = root
    let path = ''
    const names = folderPath(workflow)
    for (const [index, name] of names.entries()) {
      path = path ? path + ' / ' + name : name
      let folder = children.get(name)
      if (!folder) {
        folder = { name, path, count: 0, children: new Map(), processes: [] }
        children.set(name, folder)
      }
      folder.count++
      children = folder.children
      if (index === names.length - 1) folder.processes.push(workflow)
    }
  }
  function sort(branch: Map<string, ProcessFolder>): ProcessFolder[] {
    const folders = [...branch.values()].sort((a, b) => order.compare(a.name, b.name))
    for (const folder of folders) {
      folder.processes.sort((a, b) => order.compare(a.name, b.name))
      folder.children = new Map(sort(folder.children).map((child) => [child.name, child]))
    }
    return folders
  }
  return sort(root)
}

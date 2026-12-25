import { randomUUID } from 'node:crypto'
import { validateWorkflow } from '../src/domain/engine.ts'
import type { AppState, Workflow } from '../src/domain/types.ts'
import { Problem } from './database.ts'

export function isActive(workflow: Workflow) {
  return !workflow.lifecycle || workflow.lifecycle === 'active'
}

export function findWorkflow(state: AppState, id: string) {
  const workflow = state.workflows.find(w => w.id === id)
  if (!workflow) throw new Problem(404, 'Akış bulunamadı.')
  return workflow
}

export function manageWorkflow(state: AppState, workflow: Workflow,
  operation: 'copy' | 'version' | 'publish' | 'archive', name?: string) {
  const family = workflow.familyId ?? workflow.id
  const related = state.workflows.filter(w => (w.familyId ?? w.id) === family)
  if (operation === 'copy' || operation === 'version') {
    const copy = operation === 'copy'
    if (copy && !name) throw new Problem(400, 'Akış adı girin.')
    if (copy && state.workflows.some(w => w.name.toLocaleLowerCase('tr') === name?.toLocaleLowerCase('tr'))) {
      throw new Problem(422, 'Bu akış adı kullanılıyor.')
    }
    if (!copy && related.some(w => w.lifecycle === 'draft')) {
      throw new Problem(422, 'Bu akışın açık bir taslağı var.')
    }
    const id = randomUUID()
    const draft: Workflow = {
      ...structuredClone(workflow), id, name: copy ? name! : workflow.name,
      createdAt: new Date().toISOString(), familyId: copy ? id : family, lifecycle: 'draft',
      version: copy ? 1 : Math.max(...related.map(w => w.version ?? 1)) + 1,
    }
    state.workflows.push(draft)
    return draft
  }
  if (operation === 'archive') {
    workflow.lifecycle = 'archived'
    return workflow
  }
  if (workflow.lifecycle !== 'draft') throw new Problem(422, 'Yalnızca taslaklar yayımlanabilir.')
  const issues = validateWorkflow(workflow, state.roles.filter(r => r.name !== 'Requester'))
  const blocker = issues.find(issue => issue.severity === 'error')
  if (blocker) throw new Problem(422, blocker.message)
  for (const previous of related) {
    if (isActive(previous)) previous.lifecycle = 'archived'
  }
  workflow.lifecycle = 'active'
  return workflow
}

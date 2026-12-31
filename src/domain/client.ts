import { lastExecutionEventId } from './engine'
import { serverMessage } from '../lib/i18n'
import { createWorkflowService, STORAGE_KEY, type StorageLike } from './service'

/**
 * Resolves the persistence backend for the app-wide service. localStorage
 * when available; an in-memory map otherwise (e.g. storage disabled).
 * Kept out of service.ts so the domain layer stays DOM-free (ADR-0001).
 */
function resolveStorage(): StorageLike {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage
    }
  } catch {
    // Storage access can throw (e.g. disabled cookies) — fall through.
  }
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

export const team = import.meta.env.MODE === 'team'
export const workflowService = createWorkflowService(team ? null : resolveStorage())

if (!team && typeof window !== 'undefined') {
  workflowService.loadState()
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) workflowService.syncFromStorage()
  })
}

let revision = -1
let userId = ''
let watch = ''

export function stateWatch() { return watch }

export async function api(route: string, body?: unknown) {
  const response = await fetch('/api/' + route, body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Istra': '1' },
    body: JSON.stringify(body),
  })
  if (response.status === 401 && route !== 'login') {
    if (userId) location.reload()
    return null
  }
  if (response.status === 428) throw new Error('activation')
  if (response.status === 204) return
  const data = await response.json()
  if (!response.ok) {
    if (response.status === 409) await refresh()
    throw new Error(serverMessage(data.error || 'İşlem tamamlanamadı.'))
  }
  return data
}

function adopt(data: { revision: number; watch?:string; state: import('./types').AppState }) {
  const id = data.state.personas[0].id
  if (userId && userId !== id) {
    location.reload()
    return
  }
  if (data.revision < revision) return
  revision = data.revision
  watch = data.watch ?? ''
  userId = id
  workflowService.saveState(data.state)
}

export async function refresh() {
  const data = await api('state')
  if (!data) return false
  adopt(data)
  return true
}

export async function sendCommand<T>(command: object): Promise<T> {
  const state=workflowService.getState()
  const executionId='executionId' in command ? command.executionId :
    'requestId' in command ? state.executions.find(e=>e.requestId===command.requestId)?.id : undefined
  const lastEventId=typeof executionId==='string' ? lastExecutionEventId(state,executionId) : undefined
  const data = await api('action' in command && command.action === 'attach' ? 'files' : 'commands', { userId, revision, lastEventId, command })
  if (!data) throw new Error('Oturum açın.')
  adopt(data)
  return data.result
}

// A canvas gesture can emit multiple ordered edge and node changes.
// Abort any remaining writes in the group on conflict.
let edits: Promise<unknown> | undefined
function edit<T extends object, R>(action: string, local: (input: T) => R) {
  return (input: T) => {
    if (!team) return local(input)
    const command = action === 'configureWorkflowNode' ? { action, config: input } : { action, ...input }
    const next = (edits ?? Promise.resolve()).then(() => sendCommand<R>(command))
    edits = next
    return next.finally(() => { if (edits === next) edits = undefined })
  }
}

function intent<T extends { actor: unknown }, R>(action: string, local: (input: T) => R) {
  return (input: T) => team
    ? sendCommand<R>({ ...input, actor: undefined, action })
    : local(input)
}

export const actions = {
  addWorkflowNode: edit('addWorkflowNode', workflowService.addWorkflowNode),
  removeWorkflowNode: edit('removeWorkflowNode', workflowService.removeWorkflowNode),
  moveWorkflowNode: edit('moveWorkflowNode', workflowService.moveWorkflowNode),
  configureWorkflowNode: edit('configureWorkflowNode', workflowService.configureWorkflowNode),
  addWorkflowEdge: edit('addWorkflowEdge', workflowService.addWorkflowEdge),
  retargetWorkflowEdge: edit('retargetWorkflowEdge', workflowService.retargetWorkflowEdge),
  removeWorkflowEdge: edit('removeWorkflowEdge', workflowService.removeWorkflowEdge),
  submitRequest: intent('submitRequest', workflowService.submitRequest),
  approve: intent('approve', workflowService.approve),
  reject: intent('reject', workflowService.reject),
}

import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { isActive, permitted } from '../src/domain/access.ts'
import { validateWorkflow } from '../src/domain/engine.ts'
import { parseMutation } from '../src/domain/mutation.ts'
import type { AppState, Persona, Workflow, WorkflowNode } from '../src/domain/types.ts'
import { command } from './commands.ts'
import { Problem, readWorkspace, transaction, writeWorkspace } from './database.ts'
import { connections, linkLookups, listLookups } from './lookup.ts'
import { publicEndpoints } from './delivery.ts'
import { plan } from './mutation.ts'
import { linkAutomation } from './processes.ts'
import { createProcess, findWorkflow } from './workflows.ts'

const id = z.string().min(1).max(128)
const name = z.string().trim().min(1).max(80)
const node = z.strictObject({
  id,
  type: id,
  label: z.string().max(200).optional(),
  position: z.strictObject({ x: z.number(), y: z.number() }),
  config: z.record(z.string(), z.unknown()).optional(),
})
const file = z.strictObject({
  format: z.literal('IstraFlow'),
  version: z.literal(1),
  name,
  description: z.string().max(300).optional(),
  folder: z.string().max(80).optional(),
  audience: z
    .strictObject({ roles: z.array(id).max(32), department: z.string().max(80), branch: z.string().max(80) })
    .optional(),
  printLayout: z.unknown().optional(),
  nodes: z.array(node).max(200),
  edges: z
    .array(z.strictObject({ id, sourceNodeId: id, targetNodeId: id, label: z.string().max(200).optional() }))
    .max(500),
})
const invalid = () => new Problem(422, 'Süreç paketi geçersiz veya sürümü desteklenmiyor.')
const forbidden = () => new Problem(403, 'Bu paket için gerekli yetkileriniz yok.')

// Reconstruct only properties accepted by the existing designer commands.
function normalize(n: z.infer<typeof node>): WorkflowNode {
  const { id, type, position, label, config } = n
  const base = { id, position, label }
  if (type === 'start' || type === 'end') {
    if (config) throw invalid()
    return { ...base, type }
  }
  const parsed = command.safeParse({
    action: 'configureWorkflowNode',
    config: {
      ...(type === 'automation' ? { config } : config),
      workflowId: 'package',
      nodeId: id,
      type,
      label: label ?? '',
      branches: [],
    },
  })
  if (!parsed.success || parsed.data.action !== 'configureWorkflowNode') throw invalid()
  const c = parsed.data.config
  if (c.type === 'automation') return { ...base, type: c.type, config: c.config }
  if (c.type === 'condition') return { ...base, type: c.type, config: { rule: c.rule, group: c.group } }
  if (c.type === 'sql') {
    try {
      parseMutation(c.statement)
    } catch {
      throw invalid()
    }
  }
  const settings = Object.fromEntries(
    Object.entries(c).filter(([key]) => !['workflowId', 'nodeId', 'type', 'label'].includes(key)),
  )
  return { ...base, type: c.type, config: settings } as WorkflowNode
}

function decode(input: unknown, actor: Persona) {
  if (!permitted(actor, 'design')) throw forbidden()
  const parsed = file.safeParse(input)
  if (!parsed.success) throw invalid()
  const { name, description, folder, audience, nodes, edges, printLayout } = parsed.data
  const ids = new Set(nodes.map((n) => n.id))
  if (
    ids.size !== nodes.length ||
    new Set(edges.map((e) => e.id)).size !== edges.length ||
    edges.some((e) => !ids.has(e.sourceNodeId) || !ids.has(e.targetNodeId))
  )
    throw invalid()
  const graph: Workflow = {
    id: 'package',
    createdAt: '',
    name,
    description,
    folder,
    audience,
    nodes: nodes.map(normalize),
    edges,
  }
  if (printLayout !== undefined) {
    const result = command.safeParse({ action: 'printLayout', workflowId: 'package', layout: printLayout })
    if (!result.success || result.data.action !== 'printLayout') throw invalid()
    graph.printLayout = result.data.layout
  }
  for (const n of graph.nodes) {
    const write = n.type === 'sql' || (n.type === 'automation' && n.config.kind === 'http')
    const read =
      (n.type === 'automation' && n.config.kind === 'read') ||
      (n.type === 'form' && n.config.fields.some((f) => f.lookupId))
    if ((write && !permitted(actor, 'write')) || ((write || read) && !permitted(actor, 'sources')))
      throw forbidden()
  }
  return graph
}

type Kind = 'role' | 'lookup' | 'connection' | 'endpoint' | 'process'
type Option = { id: string; name: string }
type Need = { kind: Kind; source: string; options: Option[] }
function remap(w: Workflow, map: (kind: Kind, value: string) => string) {
  const role = (r: string) => map('role', r)
  if (w.audience) w.audience.roles = w.audience.roles.map(role)
  for (const n of w.nodes) {
    if (n.type === 'approval') {
      const c = n.config
      c.role = role(c.role)
      if (c.parallel) c.parallel = c.parallel.map(role)
      for (const a of c.actions ?? []) if (a.requiredRole) a.requiredRole = role(a.requiredRole)
    }
    if (n.type === 'form')
      for (const f of n.config.fields) {
        if (f.lookupId) f.lookupId = map('lookup', f.lookupId)
        for (const field of [f, ...(f.grid ?? [])]) {
          if (field.viewRoles) field.viewRoles = field.viewRoles.map(role)
          if (field.editRoles) field.editRoles = field.editRoles.map(role)
        }
      }
    if (n.type === 'sql') n.config.connection = map('connection', n.config.connection)
    if (n.type === 'automation') {
      const c = n.config
      if (c.kind === 'read') c.lookupId = map('lookup', c.lookupId)
      if (c.kind === 'http') c.endpoint = map('endpoint', c.endpoint)
      if (c.kind === 'fork')
        for (const branch of c.branches) branch.workflowId = map('process', branch.workflowId)
    }
  }
}

export function exportPackage(db: DatabaseSync, actor: Persona, workflowId: string) {
  if (!permitted(actor, 'design') || !permitted(actor, 'export')) throw forbidden()
  const { state } = readWorkspace(db)
  const { name, description, folder, audience, printLayout, nodes, edges } = findWorkflow(state, workflowId)
  const graph = decode(
    { format: 'IstraFlow', version: 1, name, description, folder, audience, printLayout, nodes, edges },
    actor,
  )
  // Replace installation-specific IDs with human-readable references.
  remap(graph, (kind, value) => {
    if (kind === 'lookup')
      return String(db.prepare('SELECT name FROM lookups WHERE id=?').get(value)?.name ?? value)
    if (kind === 'process') return findWorkflow(state, value).name
    return value
  })
  const result = file.parse({
    format: 'IstraFlow',
    version: 1,
    name,
    description,
    folder,
    audience: graph.audience,
    printLayout: graph.printLayout,
    nodes: graph.nodes,
    edges,
  })
  if (Buffer.byteLength(JSON.stringify(result)) > 200000)
    throw new Problem(422, 'Paket 200 KB sınırını aşıyor.')
  return result
}

function options(db: DatabaseSync, state: AppState, kind: Kind): Option[] {
  switch (kind) {
    case 'role':
      return state.roles.map((r) => ({ id: r.name, name: r.name }))
    case 'lookup':
      return listLookups(db).map(({ id, name }) => ({ id, name }))
    case 'connection':
      return connections()
        .filter((c) => c.writable.length)
        .map((c) => ({ id: c.id, name: c.id }))
    case 'endpoint':
      return publicEndpoints().map((e) => ({ id: e.id, name: e.id }))
    case 'process':
      return state.workflows.filter(isActive).map((w) => ({ id: w.id, name: w.name }))
  }
}

const request = z.strictObject({
  file: z.unknown(),
  name: name.optional(),
  mapping: z.record(z.string(), id).optional(),
})
export function loadPackage(db: DatabaseSync, actor: Persona, input: unknown, save: boolean) {
  const parsed = request.safeParse(input)
  if (!parsed.success) throw invalid()
  const data = parsed.data
  const graph = decode(data.file, actor)
  return transaction(db, () => {
    const { state, revision } = readWorkspace(db)
    const needs = new Map<string, Need>()
    const local = new Map<Kind, Option[]>()
    remap(graph, (kind, source) => {
      const key = kind + ':' + source
      if (!local.has(kind)) local.set(kind, options(db, state, kind))
      const choices = local.get(kind)!
      needs.set(key, { kind, source, options: choices })
      if (!save) return source
      const target = data.mapping?.[key]
      if (!target || !choices.some((o) => o.id === target))
        throw new Problem(422, 'Tüm rol ve kaynakları yerel seçeneklerle eşleştirin.')
      return target
    })
    if (!save) return { name: graph.name, nodes: graph.nodes.length, needs: [...needs.values()] }
    if (!data.name) throw invalid()
    const draft = createProcess(state, { name: data.name, description: graph.description, template: 'blank' })
    Object.assign(draft, {
      nodes: graph.nodes,
      edges: graph.edges,
      audience: graph.audience,
      folder: graph.folder,
      printLayout: graph.printLayout,
    })
    const issue = validateWorkflow(
      draft,
      state.roles.filter((r) => r.name !== 'Requester'),
    ).find((i) => i.severity === 'error')
    if (issue) throw new Problem(422, issue.message)
    linkLookups(db, draft)
    linkAutomation(db, state, draft)
    for (const n of draft.nodes) if (n.type === 'sql') plan(n.config, draft)
    writeWorkspace(db, actor, 'importPackage', draft.id, revision + 1, state)
    return { id: draft.id }
  })
}

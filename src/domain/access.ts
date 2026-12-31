import type { Persona, Workflow } from './types.ts'

export const permissions = [
  'accounts',
  'design',
  'publish',
  'sources',
  'write',
  'audit',
  'reports',
  'export',
] as const
export type Permission = (typeof permissions)[number]

export function permitted(actor: Persona | undefined, permission: Permission) {
  return actor?.role === 'Admin' && (!actor.permissions || actor.permissions.includes(permission))
}

export function hasRole(actor: Persona | undefined, role: string) {
  return actor?.role === role || !!actor?.roles?.includes(role)
}

export function inAudience(actor: Persona | undefined, w: Workflow) {
  const a = w.audience
  return (
    !a ||
    ((!a.branch || a.branch === actor?.branch) &&
      (!a.department || a.department === actor?.department) &&
      (!a.roles.length || a.roles.some((r) => hasRole(actor, r))))
  )
}

export function isActive(workflow: Workflow) {
  return !workflow.lifecycle || workflow.lifecycle === 'active'
}

export function canStartProcess(actor: Persona | undefined, workflow: Workflow) {
  return hasRole(actor, 'Requester') && isActive(workflow) && inAudience(actor, workflow)
}

export interface Staff extends Persona {
  login: string
  branch: string
  department: string
  title: string
  manager: string
  active: boolean
}

export interface Directory {
  assignments: { personId: string; role: string; count: number }[]
  staff: Staff[]
  roles: string[]
  revision: number
  audit: { revision: number; name: string; action: string; target: string; at: string }[]
}

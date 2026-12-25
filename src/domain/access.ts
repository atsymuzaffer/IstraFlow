import type { Persona } from './types.ts'

export const permissions = ['accounts', 'design', 'publish', 'sources', 'write', 'audit'] as const
export type Permission = typeof permissions[number]

export function permitted(actor: Persona | undefined, permission: Permission) {
  return actor?.role === 'Admin' && (!actor.permissions || actor.permissions.includes(permission))
}

export function hasRole(actor: Persona | undefined, role: string) {
  return actor?.role === role || !!actor?.roles?.includes(role)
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
  staff: Staff[]
  roles: string[]
  revision: number
  audit: { revision: number; name: string; action: string; target: string; at: string }[]
}

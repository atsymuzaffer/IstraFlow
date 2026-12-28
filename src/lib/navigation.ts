import { team } from '../domain/client'
import { permitted } from '../domain/access'
import type { Persona } from '../domain/types'
import type { ViewId } from '../state/uiStore'

const managementViews: ViewId[] = ['designer', 'people', 'sources', 'reports', 'audit']

export function isManagement(view: ViewId) {
  return managementViews.includes(view)
}

export function managementHome(actor?: Persona) {
  return managementViews.find((view) => canNavigate(view, actor))
}

export function canNavigate(view: ViewId, actor?: Persona) {
  if (!team) return ['designer', 'requests', 'inbox'].includes(view)
  if (view === 'designer') return permitted(actor, 'design')
  if (view === 'sources') return permitted(actor, 'sources')
  if (view === 'people') return permitted(actor, 'accounts')
  if (view === 'reports') return permitted(actor, 'reports')
  if (view === 'audit') return permitted(actor, 'audit')
  if (view === 'inbox')
    return (
      !!actor &&
      [actor.role, ...(actor.roles ?? [])].some((r) => !['Admin', 'Requester', 'Designer'].includes(r))
    )
  return true
}

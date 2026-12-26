import { team } from '../domain/client'
import { permitted } from '../domain/access'
import type { Persona } from '../domain/types'
import type { ViewId } from '../state/uiStore'

export function canNavigate(view: ViewId, actor?: Persona) {
  if (!team) return ['designer','requests','inbox'].includes(view)
  if (view === 'designer') return permitted(actor, 'design')
  if (view === 'sources') return permitted(actor, 'sources')
  if (view === 'people') return permitted(actor, 'accounts')
  if (view === 'reports') return permitted(actor,'reports')
  if (view === 'audit') return permitted(actor, 'audit')
  if (view === 'inbox') return !!actor && (actor.roles ?? [actor.role]).some(r => !['Admin','Requester','Designer'].includes(r))
  return true
}

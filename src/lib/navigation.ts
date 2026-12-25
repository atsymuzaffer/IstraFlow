import { team } from '../domain/client'
import type { ViewId } from '../state/uiStore'

export function canNavigate(view: ViewId, role?: string) {
  if (!team) return view !== 'overview'
  if (role === 'Designer') return view === 'designer'
  if (view === 'designer') return false
  return view !== 'inbox' || role !== 'Requester'
}

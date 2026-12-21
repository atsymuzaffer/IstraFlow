import { useSyncExternalStore } from 'react'
import { workflowService } from '../domain/client'
import type { AppState } from '../domain/types'

/**
 * Read-only view of domain state for React. The service layer stays the
 * single source of truth; this subscribes to its commits instead of
 * duplicating state into the UI store.
 */
export function useDomainState(): AppState {
  return useSyncExternalStore(workflowService.subscribe, workflowService.getState)
}

/** Whether the last domain persistence write failed (e.g. quota/storage denial). */
export function usePersistenceDegraded(): boolean {
  return useSyncExternalStore(
    workflowService.subscribe,
    workflowService.isPersistenceDegraded,
  )
}

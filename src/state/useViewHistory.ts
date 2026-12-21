import { useEffect } from 'react'
import { useUiStore } from './uiStore'
import {
  readNavigationSnapshot,
  sameNavigationSnapshot,
  writeNavigationSnapshot,
} from './navigationHistory'

/**
 * Keeps the router-free view state compatible with browser Back/Forward.
 * The app still has no router dependency; this hook only maps History API
 * entries onto the same Zustand UI state used by the shell.
 */
export function useViewHistory(): void {
  const restoreNavigation = useUiStore((state) => state.restoreNavigation)

  useEffect(() => {
    const current = useUiStore.getState()
    writeNavigationSnapshot(
      {
        view: current.view,
        selectedRequestId: current.selectedRequestId,
        selectedApprovalExecutionId: current.selectedApprovalExecutionId,
      },
      { replace: true },
    )

    function onPopState(event: PopStateEvent) {
      const snapshot = readNavigationSnapshot(event.state)
      if (!snapshot) return
      const state = useUiStore.getState()
      if (
        sameNavigationSnapshot(snapshot, {
          view: state.view,
          selectedRequestId: state.selectedRequestId,
          selectedApprovalExecutionId: state.selectedApprovalExecutionId,
        })
      ) {
        return
      }
      restoreNavigation(
        snapshot.view,
        snapshot.selectedRequestId,
        snapshot.selectedApprovalExecutionId,
      )
    }

    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('popstate', onPopState)
    }
  }, [restoreNavigation])
}

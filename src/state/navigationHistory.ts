export type NavigationView = 'designer' | 'requests' | 'inbox' | 'overview' | 'home' | 'people' | 'sources' | 'audit' | 'reports'

export interface NavigationSnapshot {
  view: NavigationView
  selectedRequestId: string | null
  selectedApprovalExecutionId: string | null
}

const HISTORY_KEY = 'istraflow'
const VIEWS: readonly NavigationView[] = ['designer', 'requests', 'inbox', 'overview', 'home', 'people', 'sources', 'audit', 'reports']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Extract a validated IstraFlow navigation snapshot from a History API state object. */
export function readNavigationSnapshot(value: unknown): NavigationSnapshot | null {
  if (!isRecord(value)) return null
  const entry = value[HISTORY_KEY]
  if (!isRecord(entry)) return null
  const view = VIEWS.find((candidate) => candidate === entry.view)
  if (!view) return null
  const selectedRequestId =
    typeof entry.selectedRequestId === 'string' ? entry.selectedRequestId : null
  const selectedApprovalExecutionId =
    typeof entry.selectedApprovalExecutionId === 'string'
      ? entry.selectedApprovalExecutionId
      : null
  return { view, selectedRequestId, selectedApprovalExecutionId }
}

export function sameNavigationSnapshot(
  left: NavigationSnapshot,
  right: NavigationSnapshot,
): boolean {
  return (
    left.view === right.view &&
    left.selectedRequestId === right.selectedRequestId &&
    left.selectedApprovalExecutionId === right.selectedApprovalExecutionId
  )
}

/**
 * Write one view-navigation entry through the History API. User actions push;
 * boot/hydration replaces the current entry so refresh never creates a ghost
 * entry. Unknown foreign history state is preserved alongside our key.
 */
export function writeNavigationSnapshot(
  snapshot: NavigationSnapshot,
  options: { replace?: boolean } = {},
): void {
  if (typeof window === 'undefined') return
  try {
    const existing = readNavigationSnapshot(window.history.state)
    const base = isRecord(window.history.state) ? { ...window.history.state } : {}
    const nextState = { ...base, [HISTORY_KEY]: snapshot }
    if (options.replace || (existing && sameNavigationSnapshot(existing, snapshot))) {
      window.history.replaceState(nextState, '')
    } else {
      window.history.pushState(nextState, '')
    }
  } catch {
    // History can be unavailable in embedded contexts — view state still works.
  }
}

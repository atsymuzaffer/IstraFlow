import type { AppState, WorkflowSnapshot } from '../src/domain/types.ts'
import { freezeSnapshot } from '../src/domain/engine.ts'
import { isAppState } from '../src/domain/service.ts'

// A submitted graph is immutable. Share only identical serialized content,
// never an ID that could later point at an edited workflow. These references
// never leave the storage layer or cross a workspace boundary.
export function encodeWorkspace(state: AppState) {
  const snapshots: WorkflowSnapshot[] = []
  const byObject = new Map<WorkflowSnapshot, number>()
  const byText = new Map<string, number>()
  const executions = state.executions.map((execution) => {
    const graph = execution.workflowSnapshot
    let index = byObject.get(graph)
    if (index === undefined) {
      const text = JSON.stringify(graph)
      index = byText.get(text)
      if (index === undefined) {
        index = snapshots.length
        snapshots.push(graph)
        byText.set(text, index)
      }
      byObject.set(graph, index)
    }
    return { ...execution, workflowSnapshot: index }
  })
  return JSON.stringify({ ...state, executions, snapshots })
}

export function decodeWorkspace(text: string): AppState {
  const data = JSON.parse(text)
  // Pre-v7 rows contain complete inline snapshots. They convert on write.
  if (data && typeof data === 'object' && Object.hasOwn(data, 'snapshots')) {
    if (!Array.isArray(data.snapshots) || !Array.isArray(data.executions))
      throw new Error('Invalid graph table')
    const graphs = freezeSnapshot(data.snapshots)
    for (const execution of data.executions) {
      const index = execution?.workflowSnapshot
      if (!Number.isSafeInteger(index) || index < 0 || index >= graphs.length)
        throw new Error('Invalid graph reference')
      execution.workflowSnapshot = graphs[index]
    }
    delete data.snapshots
  }
  if (!isAppState(data)) throw new Error('Invalid workspace data')
  return data
}

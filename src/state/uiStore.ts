import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  writeNavigationSnapshot,
  type NavigationView,
} from './navigationHistory'

export type ViewId = NavigationView

interface UiState {
  launchId: string | null
  draftValues: Record<string,string> | undefined
  startProcess: (id?:string, draftValues?:Record<string,string>) => void
  view: ViewId
  personaId: string | null
  /** UI-only request selection shared by Requests and cross-view navigation. */
  selectedRequestId: string | null
  /** UI-only approval selection restored when navigation returns to Inbox. */
  selectedApprovalExecutionId: string | null
  /** UI-only selected designer node backing the contextual configuration panel. */
  selectedDesignerNodeId: string | null
  setView: (view: ViewId) => void
  setPersonaId: (personaId: string) => void
  setSelectedRequestId: (requestId: string) => void
  /** Synchronize implicit list fallback selection without recording navigation. */
  syncSelectedRequestId: (requestId: string) => void
  setSelectedApprovalExecutionId: (executionId: string) => void
  /** Synchronize implicit Inbox fallback selection without recording navigation. */
  syncSelectedApprovalExecutionId: (executionId: string | null) => void
  setSelectedDesignerNodeId: (nodeId: string | null) => void
  openRequest: (requestId: string) => void
  /** Restore a History API entry without recording a duplicate navigation. */
  restoreNavigation: (
    view: ViewId,
    selectedRequestId: string | null,
    selectedApprovalExecutionId: string | null,
  ) => void
}

/**
 * UI-only state: active view, selected persona, and view-local selections.
 * Persisted to localStorage so view-level routing and selections survive
 * refresh. Domain state is NOT here — it lives in the service layer.
 */
export const useUiStore = create<UiState>()(
  persist(
    (set, get) => {
      const recordNavigation = () => {
        const { view, selectedRequestId, selectedApprovalExecutionId } = get()
        writeNavigationSnapshot({
          view,
          selectedRequestId,
          selectedApprovalExecutionId,
        })
      }

      return {
        launchId: null,
        draftValues: undefined,
        startProcess: (id = '', draftValues) => {
          set({view:'requests', launchId:id, draftValues, selectedDesignerNodeId:null})
          recordNavigation()
        },
        view: 'designer',
        personaId: null,
        selectedRequestId: null,
        selectedApprovalExecutionId: null,
        selectedDesignerNodeId: null,
        setView: (view) => {
          if (get().view === view) return
          set({ view, launchId:null, draftValues:undefined, selectedDesignerNodeId: null })
          recordNavigation()
        },
        setPersonaId: (personaId) => set({ personaId }),
        setSelectedRequestId: (requestId) => {
          if (get().selectedRequestId === requestId) return
          set({ selectedRequestId: requestId })
          recordNavigation()
        },
        syncSelectedRequestId: (requestId) => {
          if (get().selectedRequestId === requestId) return
          set({ selectedRequestId: requestId })
        },
        setSelectedApprovalExecutionId: (executionId) => {
          if (get().selectedApprovalExecutionId === executionId) return
          set({ selectedApprovalExecutionId: executionId })
          recordNavigation()
        },
        syncSelectedApprovalExecutionId: (executionId) => {
          if (get().selectedApprovalExecutionId === executionId) return
          set({ selectedApprovalExecutionId: executionId })
        },
        setSelectedDesignerNodeId: (nodeId) => {
          if (get().selectedDesignerNodeId === nodeId) return
          set({ selectedDesignerNodeId: nodeId })
        },
        openRequest: (requestId) => {
          const current = get()
          if (current.view === 'requests' && current.selectedRequestId === requestId) return
          set({ view: 'requests', launchId:null, draftValues:undefined, selectedRequestId: requestId, selectedDesignerNodeId: null })
          recordNavigation()
        },
        restoreNavigation: (view, selectedRequestId, selectedApprovalExecutionId) => {
          set({
            launchId:null, draftValues:undefined, view,
            selectedRequestId,
            selectedApprovalExecutionId,
            selectedDesignerNodeId: null,
          })
        },
      }
    },
    {
      name: import.meta.env.MODE === 'team' ? 'istraflow:team:ui' : 'istraflow:ui:v1',
      partialize: (state) => ({
        view: state.view,
        personaId: state.personaId,
        selectedRequestId: state.selectedRequestId,
        selectedApprovalExecutionId: state.selectedApprovalExecutionId,
      }),
    },
  ),
)

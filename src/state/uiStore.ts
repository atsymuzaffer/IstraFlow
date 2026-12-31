import { t } from '../lib/i18n'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  writeNavigationSnapshot,
  type NavigationView,
} from './navigationHistory'

export type ViewId = NavigationView

interface UiState {
  launch: { mail?: {id:string; sender:string}; id?: string; draftValues?: Record<string, string>; sequence: number } | null
  formDirty: boolean
  startProcess: (id?: string, draftValues?: Record<string, string>, mail?: {id:string;sender:string}) => boolean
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

      const leaveForm = () =>
        !get().formDirty || window.confirm(t('Formdaki kaydedilmemiş değişiklikler silinecek. Devam edilsin mi?'))

      return {
        launch: null,
        formDirty: false,
        startProcess: (id, draftValues, mail) => {
          if (!leaveForm()) return false
          const sequence = (get().launch?.sequence ?? 0) + 1
          set({ view: 'requests', launch: { id, draftValues, sequence, mail }, selectedDesignerNodeId: null })
          recordNavigation()
          return true
        },
        view: 'designer',
        personaId: null,
        selectedRequestId: null,
        selectedApprovalExecutionId: null,
        selectedDesignerNodeId: null,
        setView: (view) => {
          if ((get().view === view && !get().launch) || !leaveForm()) return
          set({ view, launch: null, selectedDesignerNodeId: null })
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
          if (!current.launch && current.view === 'requests' && current.selectedRequestId === requestId) return
          set({ view: 'requests', launch: null, selectedRequestId: requestId, selectedDesignerNodeId: null })
          recordNavigation()
        },
        restoreNavigation: (view, selectedRequestId, selectedApprovalExecutionId) => {
          set({
            launch: null, view,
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

import { createWorkflowService, STORAGE_KEY, type StorageLike } from './service'

/**
 * Resolves the persistence backend for the app-wide service. localStorage
 * when available; an in-memory map otherwise (e.g. storage disabled).
 * Kept out of service.ts so the domain layer stays DOM-free (ADR-0001).
 */
function resolveStorage(): StorageLike {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage
    }
  } catch {
    // Storage access can throw (e.g. disabled cookies) — fall through.
  }
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

/**
 * App-wide service singleton. `loadState()` runs once at boot: it rehydrates
 * domain state from localStorage or falls back to the seeded demo state.
 */
export const workflowService = createWorkflowService(resolveStorage())
workflowService.loadState()

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) workflowService.syncFromStorage()
  })
}

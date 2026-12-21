import { useUiStore } from './uiStore'
import { useDomainState } from './useDomainState'
import type { Persona } from '../domain/types'

/**
 * Currently selected persona. `personaId === null` (or a stale id) resolves
 * to the first seeded persona, so the shell always has a valid persona.
 */
export function useSelectedPersona(): {
  persona: Persona | undefined
  personas: Persona[]
} {
  const personaId = useUiStore((s) => s.personaId)
  const { personas } = useDomainState()
  const persona = personas.find((p) => p.id === personaId) ?? personas[0]
  return { persona, personas }
}

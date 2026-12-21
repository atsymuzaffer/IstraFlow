import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Repeat } from 'lucide-react'
import { useUiStore } from '../../state/uiStore'
import { useSelectedPersona } from '../../state/useSelectedPersona'
import { roleLabel } from '../../lib/trLabels'
import type { Persona } from '../../domain/types'

/**
 * Persona avatar chip — brand accent tint only. Node accents are reserved
 * for workflow nodes (DESIGN.md §2/§14: they never leak into chrome).
 */
const AVATAR_STYLE = {
  background: 'color-mix(in srgb, var(--accent) 16%, transparent)',
  color: 'var(--accent)',
} as const

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toLocaleUpperCase('tr')
}

function Avatar({ persona, size = 28 }: { persona: Persona; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex flex-none items-center justify-center rounded-full text-[11px] font-semibold"
      style={{ width: size, height: size, ...AVATAR_STYLE }}
    >
      {initials(persona.name)}
    </span>
  )
}

/**
 * Persona switcher pinned to the sidebar bottom (DESIGN.md §9): reads as a
 * switchable control — repeat glyph, avatar, name/role, chevron — under a
 * "Demo personaları" micro label. Opens a listbox upward.
 */
export function PersonaSwitcher() {
  const { persona, personas } = useSelectedPersona()
  const setPersonaId = useUiStore((s) => s.setPersonaId)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const restoreTriggerFocus = useCallback(() => {
    window.setTimeout(() => triggerRef.current?.focus(), 0)
  }, [])

  const closeAndRestoreFocus = useCallback(() => {
    setOpen(false)
    restoreTriggerFocus()
  }, [restoreTriggerFocus])

  function moveOptionFocus(key: string) {
    const options = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [],
    )
    if (options.length === 0) return false
    const activeIndex = options.findIndex((option) => option === document.activeElement)
    const selectedIndex = personas.findIndex((p) => p.id === persona?.id)
    const currentIndex = activeIndex >= 0 ? activeIndex : Math.max(selectedIndex, 0)
    let nextIndex: number | null = null
    if (key === 'ArrowDown') nextIndex = (currentIndex + 1) % options.length
    if (key === 'ArrowUp') nextIndex = (currentIndex - 1 + options.length) % options.length
    if (key === 'Home') nextIndex = 0
    if (key === 'End') nextIndex = options.length - 1
    if (nextIndex === null) return false
    options[nextIndex]?.focus()
    return true
  }

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeAndRestoreFocus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, closeAndRestoreFocus])

  useEffect(() => {
    if (open) {
      const selected = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')
      selected?.focus()
    }
  }, [open])

  if (!persona) return null

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Demo personaları değiştir"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2.5 rounded-md border border-(--border) bg-(--surface) px-2.5 py-2 text-left transition-colors hover:border-(--fg-4) max-[1279px]:justify-center max-[1279px]:border-transparent max-[1279px]:bg-transparent max-[1279px]:p-2"
      >
        <Repeat
          size={14}
          className="flex-none text-(--fg-3) max-[1279px]:hidden"
          aria-hidden="true"
        />
        <Avatar persona={persona} />
        <span className="min-w-0 flex-1 leading-tight max-[1279px]:hidden">
          <span className="block truncate text-[13px] font-semibold text-(--fg-1)">
            {persona.name}
          </span>
          <span className="block truncate text-xs text-(--fg-2)">
            {roleLabel(persona.role)}
          </span>
        </span>
        <ChevronDown
          size={14}
          className="flex-none text-(--fg-3) max-[1279px]:hidden"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          ref={listRef}
          role="listbox"
          aria-label="Demo personaları"
          onKeyDown={(event) => {
            if (moveOptionFocus(event.key)) event.preventDefault()
          }}
          className="absolute bottom-full left-0 z-30 mb-2 w-[210px] overflow-hidden rounded-lg border border-(--border) bg-(--surface) shadow-float max-[1279px]:bottom-0 max-[1279px]:left-full max-[1279px]:mb-0 max-[1279px]:ml-2 max-[1023px]:right-0 max-[1023px]:bottom-full max-[1023px]:left-auto max-[1023px]:mb-4 max-[1023px]:ml-0"
        >
          {personas.map((p) => {
            const selected = p.id === persona.id
            return (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  setPersonaId(p.id)
                  closeAndRestoreFocus()
                }}
                className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left transition-colors hover:bg-(--bg) focus-visible:bg-(--bg)"
              >
                <Avatar persona={p} size={24} />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[13px] font-medium text-(--fg-1)">
                    {p.name}
                  </span>
                  <span className="block truncate text-xs text-(--fg-2)">
                    {roleLabel(p.role)}
                  </span>
                </span>
                {selected && (
                  <Check size={14} className="flex-none text-(--accent)" aria-hidden="true" />
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

import type { ReactNode } from 'react'

interface ViewHeaderProps {
  title: string
  /** Muted context text next to the title (12px, --fg-2). */
  meta?: ReactNode
  actions?: ReactNode
}

/** 48px view header: title left, meta + actions right (DESIGN.md §9). */
export function ViewHeader({ title, meta, actions }: ViewHeaderProps) {
  return (
    <header className="flex h-12 flex-none items-center gap-3 border-b border-(--border) px-5">
      <h1 className="text-base leading-6 font-semibold tracking-[-0.01em] text-(--fg-1)">
        {title}
      </h1>
      {meta}
      <div className="flex-1" />
      {actions}
    </header>
  )
}

import type { ReactNode } from 'react'

/** Amber decision-pending badge: dot + text label, never color alone. */
export function PendingBadge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex flex-none items-center gap-1.5 rounded-sm bg-[color-mix(in_srgb,var(--pending)_12%,transparent)] px-2.5 py-1 text-xs font-medium whitespace-nowrap text-(--pending)">
      <span aria-hidden="true" className="size-1.5 flex-none rounded-full bg-current" />
      {children}
    </span>
  )
}

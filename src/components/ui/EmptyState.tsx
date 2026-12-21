import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

interface EmptyStateProps {
  icon: LucideIcon
  /** One sentence saying what to do next (DESIGN.md §11). */
  children: ReactNode
  action?: ReactNode
}

/** Centered empty state: dashed icon medallion + one guiding sentence. */
export function EmptyState({ icon: Icon, children, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 px-6 py-12 text-center">
      <div className="mb-1 flex size-10 items-center justify-center rounded-full border-[1.5px] border-dashed border-(--fg-4) text-(--fg-4)">
        <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
      </div>
      <p className="max-w-[34ch] text-[13px] leading-5 text-(--fg-2)">{children}</p>
      {action}
    </div>
  )
}

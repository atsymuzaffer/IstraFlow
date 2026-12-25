import type { RequestStatus } from '../../domain/types'
import { requestStatusLabel } from '../../lib/trLabels'

const STYLES: Record<RequestStatus, string> = {
  // Execution in progress — accent "running" treatment (DESIGN.md §2, preview).
  'in-progress': 'text-(--accent) bg-[rgba(99,102,241,0.12)]',
  cancelled: 'text-(--fg-2) bg-(--surface)',
  approved: 'text-(--approved) bg-[rgba(16,185,129,0.12)]',
  rejected: 'text-(--rejected) bg-[rgba(244,63,94,0.12)]',
  // System failure shares the destructive rose token — the text label
  // distinguishes it from a human rejection (DESIGN.md §2/§11).
  failed: 'text-(--rejected) bg-[rgba(244,63,94,0.12)]',
}

/** Semantic status badge: 6px dot + text label, never color alone (DESIGN.md §11). */
export function StatusBadge({ status }: { status: RequestStatus }) {
  return (
    <span
      className={`inline-flex flex-none items-center gap-1.5 rounded-sm px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STYLES[status]}`}
    >
      <span
        aria-hidden="true"
        className="size-1.5 flex-none rounded-full bg-current"
      />
      {requestStatusLabel(status)}
    </span>
  )
}

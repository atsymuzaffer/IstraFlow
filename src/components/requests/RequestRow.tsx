import type { Request } from '../../domain/types'
import { formatRequestTime, formatTryCompact } from '../../lib/format'
import { requestTitle, requestTotal } from '../../lib/requests'
import { StatusBadge } from './StatusBadge'

interface RequestRowProps {
  request: Request
  workflowName?: string
  selected: boolean
  onSelect: () => void
}

/** Request list row — content-driven height, 6px row gaps (DESIGN.md §11). */
export function RequestRow({
  request,
  workflowName,
  selected,
  onSelect,
}: RequestRowProps) {
  const total = requestTotal(request)

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? 'true' : undefined}
      className={`w-full flex-none rounded-md px-3 py-3 text-left transition-colors duration-100 hover:bg-(--surface) ${
        selected ? 'bg-(--surface) shadow-[inset_2px_0_0_var(--accent)]' : ''
      }`}
    >
      <span className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-(--fg-1)">
          {requestTitle(request)}
        </span>
        {total !== null && (
          <span className="flex-none text-xs font-semibold text-(--fg-2) tabular-nums">
            {formatTryCompact(total)}
          </span>
        )}
      </span>
      <span className="mt-1.5 flex items-center gap-2 text-xs text-(--fg-2)">
        <StatusBadge status={request.status} />
        {workflowName && (
          <span className="min-w-0 flex-1 truncate">{workflowName}</span>
        )}
        <span className="flex-none">{formatRequestTime(request.createdAt)}</span>
      </span>
    </button>
  )
}

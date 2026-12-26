import { t } from '../../lib/i18n'
import { overdue } from '../../domain/engine'
import { team } from '../../domain/client'
import type { InboxItem } from '../../lib/inbox'
import { formatRequestTime, formatTryCompact } from '../../lib/format'
import { requestTitle, requestTotal } from '../../lib/requests'
import { roleLabel } from '../../lib/trLabels'

interface ApprovalRowProps {
  item: InboxItem
  selected: boolean
  onSelect: () => void
}

/** Pending approval queue row — content-driven height, 6px row gaps. */
export function ApprovalRow({ item, selected, onSelect }: ApprovalRowProps) {
  const total = requestTotal(item.request)

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? 'true' : undefined}
      className={`w-full flex-none rounded-md px-3 py-3 text-left transition-colors duration-100 hover:bg-(--surface) ${
        selected ? 'bg-(--surface) shadow-[inset_2px_0_0_var(--accent)]' : ''
      }`}
    >
      {team && overdue(item.approval.parkedAt,undefined,item.approval.deadline) && (
        <span className="text-xs font-medium text-(--pending)">{item.approval.deadline?'Süresi geçti, öncelikli':t('24 saati geçti, öncelikli')}</span>
      )}
      <span className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-(--fg-1)">
          {requestTitle(item.request)}
        </span>
        {total !== null && (
          <span className="flex-none text-xs font-semibold text-(--fg-2) tabular-nums">
            {formatTryCompact(total)}
          </span>
        )}
      </span>
      <span className="mt-1.5 flex items-center gap-2 text-xs text-(--fg-2)">
        <span className="min-w-0 flex-1 truncate">
          {item.submitter ?? 'Bilinmeyen talep sahibi'}
          {team && ' · #' + item.request.id.slice(-6)}
        </span>
        <span className="flex-none">{formatRequestTime(item.approval.parkedAt)}</span>
        <span className="flex-none rounded-sm border border-(--border) px-1.5 py-0.5 text-[11px] leading-3 font-medium text-(--fg-2)">
          {roleLabel(item.approval.role)}
        </span>
      </span>
    </button>
  )
}

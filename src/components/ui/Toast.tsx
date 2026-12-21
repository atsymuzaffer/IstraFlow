import { AlertTriangle, CheckCircle2 } from 'lucide-react'

interface ToastProps {
  kind: 'success' | 'error'
  message: string
}

/** Bottom-center floating feedback toast (DESIGN.md §11). */
export function Toast({ kind, message }: ToastProps) {
  const Icon = kind === 'success' ? CheckCircle2 : AlertTriangle
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
      <div
        role={kind === 'error' ? 'alert' : 'status'}
        aria-live={kind === 'error' ? 'assertive' : 'polite'}
        className="toast-enter pointer-events-auto flex max-w-full items-center gap-2 rounded-lg border border-(--border) bg-(--surface) px-3.5 py-2.5 shadow-float"
      >
        <Icon
          size={16}
          strokeWidth={1.5}
          aria-hidden="true"
          className={kind === 'success' ? 'text-(--approved)' : 'text-(--rejected)'}
        />
        <span className="text-[13px] font-medium text-(--fg-1)">{message}</span>
      </div>
    </div>
  )
}

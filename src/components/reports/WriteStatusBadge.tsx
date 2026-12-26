import type { JournalEntry } from '../../domain/writeReviews'
import { PendingBadge } from '../inbox/PendingBadge'

export function WriteStatusBadge({ entry }: { entry: JournalEntry }) {
  if (entry.category === 'open') {
    return (
      <PendingBadge>
        {entry.status === 'unclaimed'
          ? 'Kayıt bekleniyor'
          : entry.status === 'pending'
            ? 'Sonuç bekleniyor'
            : 'Kontrol gerekli'}
      </PendingBadge>
    )
  }
  const complete = entry.category === 'completed'
  return (
    <span
      className={
        'inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium ' +
        (complete
          ? 'bg-[color-mix(in_srgb,var(--approved)_12%,transparent)] text-(--approved)'
          : 'bg-(--surface) text-(--fg-2)')
      }
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {complete
        ? 'SQL başarılı'
        : entry.reviews[0]?.decision === 'applied'
          ? 'Hedefte uygulandı'
          : 'Hedefte uygulanmadı'}
    </span>
  )
}

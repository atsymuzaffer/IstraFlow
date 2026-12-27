import type { FormField } from '../../domain/types'
import { phoneMask, validMask } from '../../domain/structuredInput'
import { inputClass } from '../ui/controls'
import { Button } from '../ui/Button'

export function StructuredProperties({
  field,
  fields,
  patch,
}: {
  field: FormField
  fields: FormField[]
  patch: (p: Partial<FormField>) => void
}) {
  const label = 'grid gap-1 text-xs text-(--fg-2)'
  if (field.type === 'date') {
    const starts = fields
      .slice(0, fields.indexOf(field))
      .filter((f) => f.type === 'date' && !f.visibleIf && !f.dateFrom)
    if (!starts.length && !field.dateFrom) return null
    const missing = !!field.dateFrom && !starts.some((f) => f.key === field.dateFrom)
    return (
      <div className="space-y-1 text-xs text-(--fg-2)">
        <label className={label}>
          Bağlı başlangıç tarihi
          <select
            className={inputClass(missing)}
            value={field.dateFrom ?? ''}
            onChange={(e) => patch({ dateFrom: e.target.value || undefined })}
          >
            <option value="">Bağımsız tarih</option>
            {missing && (
              <option disabled value={field.dateFrom}>
                Başlangıcı yeniden seçin
              </option>
            )}
            {starts.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        {field.dateFrom && <p>İki tarih birlikte doldurulur. Bitiş tarihi başlangıçtan önce olamaz.</p>}
      </div>
    )
  }
  if (field.type !== 'text' || field.fill) return null
  return (
    <div className="grid gap-2">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={field.mask !== undefined}
          className="accent-(--accent)"
          onChange={(e) => patch({ mask: e.target.checked ? phoneMask : undefined })}
        />
        Giriş maskesi kullan
      </label>
      {field.mask !== undefined && (
        <>
          <label className={label}>
            Rakam maskesi
            <input
              className={inputClass(!validMask(field.mask))}
              maxLength={48}
              value={field.mask}
              onChange={(e) => patch({ mask: e.target.value })}
            />
          </label>
          <div className="flex flex-wrap gap-1">
            {[
              [phoneMask, 'Cep telefonu'],
              ['#####', 'Posta kodu'],
              ['####-####', 'Seri no'],
            ].map(([mask, title]) => (
              <Button
                key={mask}
                size="sm"
                aria-pressed={field.mask === mask}
                onClick={() => patch({ mask })}
              >
                {title}
              </Button>
            ))}
          </div>
          <p className="text-xs text-(--fg-2)">
            Her # bir rakamı temsil eder. Ayraçlar otomatik eklenir ve kayda dahil edilir.
          </p>
        </>
      )}
    </div>
  )
}

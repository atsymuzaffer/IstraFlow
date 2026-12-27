import type { FieldCondition, FormField } from '../../domain/types'
import { inputClass } from '../ui/controls'

export function FieldRuleEditor({
  field,
  fields,
  kind,
  change,
}: {
  field: FormField
  fields: FormField[]
  kind: 'visibleIf' | 'reviewIf' | 'requiredIf'
  change: (rule?: FieldCondition) => void
}) {
  const rule = field[kind]
  const choices = fields.filter(
    (f) =>
      f !== field &&
      !f.visibleIf &&
      !f.computed &&
      ['checkbox', 'select', 'radio', 'number'].includes(f.type),
  )
  const source = choices.find((c) => c.key === rule?.key)
  const review = kind === 'reviewIf'
  const required = kind === 'requiredIf'
  const title = review ? 'Onayda düzenleme koşulu' : required ? 'Zorunluluk koşulu' : 'Görünürlük'
  if (field.computed || field.type === 'lookup' || (review && field.fill) || (!choices.length && !rule))
    return null
  return (
    <div className="grid gap-2 text-xs text-(--fg-2)">
      <label className="grid gap-1">
        {title}
        <select
          className={inputClass()}
          aria-label={title}
          value={rule?.key ?? ''}
          onChange={(e) => {
            const c = choices.find((f) => f.key === e.target.value)
            change(
              c
                ? {
                    key: c.key,
                    operator: c.type === 'number' ? 'gte' : 'eq',
                    value:
                      c.type === 'number'
                        ? '0'
                        : c.type === 'checkbox'
                          ? 'yes'
                          : (c.choices?.[0]?.trim() ?? ''),
                  }
                : undefined,
            )
          }}
        >
          <option value="">
            {review ? 'Onay adımının iznini kullan' : required ? 'İsteğe bağlı' : 'Her zaman göster'}
          </option>
          {choices.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      {rule && source && (
        <>
          <select
            className={inputClass()}
            aria-label={title + ' karşılaştırması'}
            value={rule.operator ?? 'eq'}
            onChange={(e) => change({ ...rule, operator: e.target.value as FieldCondition['operator'] })}
          >
            {source.type === 'number' ? (
              <>
                <option value="gte">En az</option>
                <option value="gt">Büyük</option>
                <option value="lte">En çok</option>
                <option value="lt">Küçük</option>
              </>
            ) : (
              <>
                <option value="eq">{source.type === 'checkbox' ? 'İşaretliyse' : 'Eşitse'}</option>
                <option value="neq">
                  {source.type === 'checkbox' ? 'İşaretli değilse' : 'Eşit değilse'}
                </option>
              </>
            )}
          </select>
          {source.type === 'number' ? (
            <input
              type="number"
              step="any"
              className={inputClass()}
              aria-label={title + ' sınırı'}
              value={rule.value}
              onChange={(e) => change({ ...rule, value: e.target.value })}
            />
          ) : (
            source.type !== 'checkbox' && (
              <select
                className={inputClass()}
                aria-label={
                  review ? 'Bu değerde düzenle' : required ? 'Bu değerde zorunlu' : 'Bu değerde göster'
                }
                value={rule.value}
                onChange={(e) => change({ ...rule, value: e.target.value })}
              >
                {source.choices?.map((v, i) => (
                  <option key={i}>{v.trim()}</option>
                ))}
              </select>
            )
          )}
          {review && <p>Onay adımında da izin verin. Koşul adımın başındaki değerle denetlenir.</p>}
        </>
      )}
      {rule && !source && (
        <p role="alert" className="text-(--rejected)">
          Koşul alanını yeniden seçin.
        </p>
      )}
    </div>
  )
}

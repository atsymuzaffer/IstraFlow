import { EnglishInput } from './EnglishInput'
import type { FieldAccess, FormEvent, FormField, Role } from '../../domain/types'
import { canLoad } from '../../domain/formEvents'
import { roleLabel } from '../../lib/trLabels'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

const group = 'space-y-2 rounded-lg border border-(--border) p-3 text-xs text-(--fg-2)'
const summary = 'cursor-pointer font-medium text-(--fg-1)'

export function AccessEditor({
  item,
  roles,
  patch,
  column = false,
}: {
  item: FieldAccess
  roles: Role[]
  patch: (change: FieldAccess) => void
  column?: boolean
}) {
  const all = [
    ...new Set([
      'Requester',
      ...roles.map((r) => r.name),
      ...(item.viewRoles ?? []),
      ...(item.editRoles ?? []),
    ]),
  ]
  const title = column ? 'Sütun izinleri' : 'Alan izinleri'
  return (
    <details className={group}>
      <summary className={summary}>
        {title}
        {item.viewRoles || item.editRoles ? ' (sınırlı)' : ''}
      </summary>
      <p>Seçim yapılmayan sütun tüm rollere açıktır. Düzenlemek için görme ve adım izni de gerekir.</p>
      <div className="grid grid-cols-[1fr_auto_auto] gap-2 text-center">
        <span className="text-left">Rol</span>
        <span>Gör</span>
        <span>Düzenle</span>
        {all.map((role) => (
          <div key={role} className="contents">
            <span className="break-words text-left">{roleLabel(role)}</span>
            {(['viewRoles', 'editRoles'] as const).map((key) => (
              <input
                type="checkbox"
                key={key}
                aria-label={
                  title + ' / ' + roleLabel(role) + (key === 'viewRoles' ? ' görebilir' : ' düzenleyebilir')
                }
                className="accent-(--accent)"
                disabled={key === 'editRoles' && item.editRoles?.length === 0}
                checked={!!item[key]?.includes(role)}
                onChange={(e) => {
                  const next = e.target.checked
                    ? [...(item[key] ?? []), role]
                    : item[key]?.filter((r) => r !== role)
                  patch({ [key]: next?.length ? next : undefined })
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={item.editRoles?.length === 0}
          onChange={(e) => patch({ editRoles: e.target.checked ? [] : undefined })}
        />
        Herkes için salt okunur
      </label>
      <p>Gizli bir değerden hesaplanan toplamlar da gizlenir.</p>
    </details>
  )
}

const triggers = {
  open: 'Form açıldığında',
  change: 'Alan değiştiğinde',
  button: 'Düğmeye basıldığında',
  submit: 'Göndermeden önce',
}
const actions = {
  message: 'Mesaj göster',
  clear: 'Bu alanı temizle',
  load: 'SQL verilerini getir',
  block: 'Gönderimi durdur',
}

export function EventEditor({
  field,
  fields,
  patch,
}: {
  field: FormField
  fields: FormField[]
  patch: (change: Partial<FormField>) => void
}) {
  const events = field.events ?? []
  const conditions = fields.filter(
    (f) =>
      !f.computed && !f.fill && ['number', 'text', 'checkbox', 'radio', 'select', 'lookup'].includes(f.type),
  )
  return (
    <details className={group}>
      <summary className={summary}>Olaylar ve işlemler ({events.length})</summary>
      {events.map((event, index) => {
        function set(change: Partial<FormEvent>) {
          patch({ events: events.map((e, i) => (i === index ? { ...e, ...change } : e)) })
        }
        const cond = event.condition
        const controller = conditions.find((f) => f.key === cond?.key)
        const sources = event.action === 'message' ? fields : fields.slice(0, fields.indexOf(field))
        return (
          <div key={index} className="grid gap-2 border-t border-(--border) pt-3">
            <label>
              Olay
              <select
                className={inputClass()}
                value={event.when}
                onChange={(e) => {
                  const when = e.target.value as FormEvent['when']
                  set({
                    when,
                    action: when === 'submit' ? 'block' : 'message',
                    source: undefined,
                    captionEn: undefined,
                    caption: when === 'button' ? 'Verileri getir' : undefined,
                  })
                }}
              >
                {Object.entries(triggers).map(([v, name]) => (
                  <option key={v} value={v}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {event.when === 'change' && (
              <label>
                Değişen alan
                <select
                  className={inputClass()}
                  value={event.source ?? ''}
                  onChange={(e) => set({ source: e.target.value || undefined })}
                >
                  <option value="">Alan seçin</option>
                  {sources.map((f) => (
                    <option value={f.key} key={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {event.when === 'button' && (
              <label>
                Düğme adı
                <input
                  className={inputClass()}
                  maxLength={48}
                  value={event.caption ?? ''}
                  onChange={(e) => set({ caption: e.target.value })}
                />
              </label>
            )}
            {event.when==='button'&&<EnglishInput label="İngilizce düğme" fallback={event.caption} value={event.captionEn} change={captionEn=>set({captionEn})}/>}
            <label>
              İşlem
              <select
                className={inputClass()}
                value={event.action}
                onChange={(e) => set({ action: e.target.value as FormEvent['action'] })}
              >
                {Object.entries(actions)
                  .filter(
                    ([a]) =>
                      (event.when === 'submit') === (a === 'block') &&
                      (a !== 'load' || canLoad(field)) &&
                      (a !== 'clear' || (!field.computed && !field.fill && event.when !== 'open')),
                  )
                  .map(([v, name]) => (
                    <option key={v} value={v}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
            {event.action === 'load' && (
              <p>Tanımlı SQL listesini yeniler. Tabloda sonuç satırlarını getirir.</p>
            )}
            <label>
              Koşul alanı
              <select
                className={inputClass()}
                value={cond?.key ?? ''}
                onChange={(e) => {
                  const f = conditions.find((f) => f.key === e.target.value)
                  set({
                    condition: f
                      ? {
                          key: f.key,
                          operator: 'eq',
                          value: f.type === 'checkbox' ? 'yes' : (f.choices?.[0] ?? ''),
                        }
                      : undefined,
                  })
                }}
              >
                <option value="">{event.when === 'submit' ? 'Alan seçin' : 'Her zaman'}</option>
                {conditions.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            {cond && (
              <>
                <select
                  aria-label="Olay karşılaştırması"
                  className={inputClass()}
                  value={cond.operator ?? 'eq'}
                  onChange={(e) =>
                    set({ condition: { ...cond, operator: e.target.value as typeof cond.operator } })
                  }
                >
                  <option value="eq">{controller?.type === 'checkbox' ? 'İşaretliyse' : 'Eşitse'}</option>
                  <option value="neq">
                    {controller?.type === 'checkbox' ? 'İşaretli değilse' : 'Eşit değilse'}
                  </option>
                  {controller?.type === 'number' && (
                    <>
                      <option value="gt">Büyük</option>
                      <option value="gte">En az</option>
                      <option value="lt">Küçük</option>
                      <option value="lte">En çok</option>
                    </>
                  )}
                </select>
                {controller?.type !== 'checkbox' &&
                  (controller?.choices ? (
                    <select
                      aria-label="Olay koşul değeri"
                      className={inputClass()}
                      value={cond.value}
                      onChange={(e) => set({ condition: { ...cond, value: e.target.value } })}
                    >
                      {controller.choices.map((v, i) => (
                        <option key={i}>{v}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className={inputClass()}
                      aria-label="Olay koşul değeri"
                      placeholder={controller?.type === 'lookup' ? 'Kayıt kodu' : 'Değer'}
                      maxLength={200}
                      value={cond.value}
                      onChange={(e) => set({ condition: { ...cond, value: e.target.value } })}
                    />
                  ))}
              </>
            )}
            {(event.action === 'message' || event.action === 'block') && (
              <label>
                Uyarı metni
                <input
                  className={inputClass()}
                  maxLength={200}
                  value={event.message ?? ''}
                  onChange={(e) => set({ message: e.target.value })}
                />
              </label>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => patch({ events: events.filter((_, i) => i !== index) })}
            >
              Olayı sil
            </Button>
          </div>
        )
      })}
      <Button
        size="sm"
        disabled={events.length >= 8}
        onClick={() => patch({ events: [...events, { when: 'open', action: 'message' }] })}
      >
        Olay ekle
      </Button>
    </details>
  )
}

import { useEffect, useState } from 'react'
import type { Automation } from '../../domain/automation'
import { api } from '../../domain/client'
import { inputClass } from '../ui/controls'

type Config = Extract<Automation, { kind: 'http' }>
type Endpoint = {
  operation?: 'purchaseOrder'
  id: string
  method: string
  webhook: boolean
  fields: string[]
}
export function HttpStep({
  config,
  change,
  exits,
  fields,
}: {
  config: Config
  change: (c: Config) => void
  exits: { id: string; label: string }[]
  fields: { key: string; label: string }[]
}) {
  const [items, set] = useState<Endpoint[]>()
  const [failure, fail] = useState('')
  useEffect(() => {
    api('studio/endpoints')
      .then(set)
      .catch((e) => fail(e.message))
  }, [])
  const selected = items?.find((i) => i.id === config.endpoint)
  const allowed = fields.filter((f) => selected?.fields.includes(f.key.slice(6)))
  return (
    <>
      <label className="grid gap-1">
        Sunucu hedefi
        <select
          className={inputClass()}
          value={config.endpoint}
          onChange={(e) => {
            const endpoint = e.target.value
            const item = items?.find((i) => i.id === endpoint)
            change({
              ...config,
              endpoint,
              operation: item?.operation,
              fields: item?.operation ? item.fields : [],
              error: item?.operation ? undefined : config.error,
            })
          }}
        >
          <option value="">Hedef seçin</option>
          {items?.map((x) => (
            <option key={x.id} value={x.id}>
              {x.operation ? 'ERP siparişi' : x.webhook ? 'Webhook' : x.method} / {x.id}
            </option>
          ))}
        </select>
      </label>
      {failure && <p role="alert">{failure}</p>}
      {items && !items.length && <p>Sunucuda ISTRA_HTTP_CONFIG ile bir HTTPS hedefi tanımlayın.</p>}
      {selected && (
        <fieldset className="space-y-1">
          <legend>Gönderilecek alanlar</legend>
          {allowed.map((f) => {
            const key = f.key.slice(6)
            return (
              <label key={key} className="flex min-h-8 items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!!selected.operation}
                  checked={config.fields.includes(key)}
                  onChange={(e) =>
                    change({
                      ...config,
                      fields: e.target.checked
                        ? [...config.fields, key]
                        : config.fields.filter((k) => k !== key),
                    })
                  }
                />
                {f.label}
              </label>
            )
          })}
          <p>
            {selected.operation
              ? 'Onay ve bitiş arasına ekleyin. Her talep için tek sipariş gönderilir. Sonuç doğrulanamazsa akış durur.'
              : selected.webhook
                ? 'Talep kimliği ve seçilen alanlar JSON olarak gönderilir.'
                : selected.method === 'GET'
                  ? 'Alanlar URL parametresi olarak gönderilir.'
                  : 'Seçilen alanlar JSON olarak gönderilir.'}
          </p>
          {selected.operation && allowed.length !== selected.fields.length && (
            <p role="alert">
              Eksik alanlar{' '}
              {selected.fields.filter((k) => !allowed.some((f) => f.key === 'field:' + k)).join(', ')}
            </p>
          )}
        </fieldset>
      )}
      {!selected?.operation && (
        <>
          <label className="grid gap-1">
            Hata olursa
            <select
              className={inputClass()}
              value={config.error ?? ''}
              onChange={(e) => change({ ...config, error: e.target.value || undefined })}
            >
              <option value="">Akışı durdur</option>
              {exits.map((x) => (
                <option value={x.id} key={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          <p>
            Başarı için tek çıkış bırakın. Hata için ek bir çıkış bağlayın. 10 saniye içinde yanıt alınamazsa
            gönderim tekrarlanmaz.
          </p>
        </>
      )}
    </>
  )
}

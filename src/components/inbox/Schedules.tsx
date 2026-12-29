import { useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { api, refresh } from '../../domain/client'
import { Button } from '../ui/Button'

interface Plan {
  id: string
  due: number
  days: number
  status: 'active' | 'cancelled' | 'failed' | 'done'
  name: string
  lastRequest?: string
}
export function Schedules({ open }: { open: (id: string) => void }) {
  const [plans, set] = useState<Plan[]>([])
  const [failure, fail] = useState('')
  const [loading, wait] = useState(false)
  async function load(cancel?: string) {
    if (cancel && !window.confirm('Bu planın sonraki çalıştırmaları iptal edilsin mi?')) return
    fail('')
    wait(true)
    try {
      if (cancel) {
        await api('schedules', { cancel })
        await refresh()
      }
      set(await api('schedules'))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <details
      className="rounded-lg border border-(--border) bg-(--bg-sidebar) p-4"
      onToggle={(e) => {
        if (e.currentTarget.open) void load()
      }}
    >
      <summary className="cursor-pointer font-semibold">
        <CalendarClock size={15} className="mr-2 inline" />
        Zamanlanmış süreçlerim
      </summary>
      <div className="mt-3 space-y-2 text-xs">
        {loading ? (
          <p>Yükleniyor…</p>
        ) : failure ? (
          <p role="alert">{failure}</p>
        ) : !plans.length ? (
          <p className="text-(--fg-2)">Bir süreç formunda “Zamanlayarak başlat” seçeneğini kullanın.</p>
        ) : null}
        {plans.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md bg-(--surface) p-3">
            <div className="mr-auto">
              <strong>{p.name}</strong>
              <p className="mt-1 text-(--fg-2)">
                {new Date(p.due).toLocaleString('tr-TR')} /{' '}
                {p.days === 7 ? 'Haftalık' : p.days ? 'Günlük' : 'Bir kez'}
              </p>
            </div>
            <span>
              {
                {
                  done: 'Başlatıldı',
                  active: 'Planlandı',
                  cancelled: 'İptal edildi',
                  failed: 'Başlatılamadı. Yetki, sürüm ve form değerlerini kontrol edin.',
                }[p.status]
              }
            </span>
            {p.lastRequest && (
              <Button size="sm" onClick={() => open(p.lastRequest!)}>
                Son talep
              </Button>
            )}
            {p.status === 'active' && (
              <Button disabled={loading} variant="danger" size="sm" onClick={() => load(p.id)}>
                Planı iptal et
              </Button>
            )}
          </div>
        ))}
      </div>
    </details>
  )
}

import { useState } from 'react'
import { CheckCircle2, AlertTriangle, ScanSearch } from 'lucide-react'
import { api } from '../../domain/client'
import type { Column, TableUse } from '../../domain/lookup'
import { Button } from '../ui/Button'

interface Summary {
  uses: TableUse[]
  writes: boolean
  columns: number
  schema: Column[]
  at: string
}

export function TableUsage({
  connection,
  table,
  lock,
  refresh,
}: {
  connection: string
  table: string
  lock: (value: boolean) => void
  refresh: (columns: Column[]) => void
}) {
  const [report, set] = useState<Summary>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  async function inspect() {
    lock(true)
    wait(true)
    fail('')
    set(undefined)
    try {
      const data: Summary = await api('studio/usage', { connection, table })
      refresh(data.schema)
      set(data)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      lock(false)
      wait(false)
    }
  }
  return (
    <section aria-label="Tablo kullanımı" className="grid gap-2 text-xs text-(--fg-2)">
      <Button onClick={inspect} disabled={busy}>
        <ScanSearch size={15} />
        {busy ? 'Denetleniyor…' : 'Tablo kullanımını denetle'}
      </Button>
      {error && (
        <p role="alert" className="text-(--rejected)">
          {error}
        </p>
      )}
      {report && (
        <div className="space-y-2 rounded-md border border-(--border) bg-(--surface) p-3">
          <p role="status" className="font-medium text-(--fg-1)">
            {report.columns} sütun · {report.uses.length} kullanım
          </p>
          <p>
            {report.writes ? 'Kayıtlı listeler ve yayımlanmış SQL adımları' : 'Kayıtlı listeler'} ·{' '}
            {new Date(report.at).toLocaleTimeString('tr')}
          </p>
          {!report.columns && <p className="text-(--pending)">Tablo veya sütun bilgisine erişilemedi.</p>}
          <ul className="max-h-56 space-y-2 overflow-y-auto">
            {report.uses.map((u, i) => {
              const bad = u.missing.length > 0 || u.blocked
              return (
                <li key={i} className="flex items-start gap-2 border-t border-(--border-hover) pt-2">
                  {bad ? (
                    <AlertTriangle className="shrink-0 text-(--pending)" size={14} />
                  ) : (
                    <CheckCircle2 size={14} className="shrink-0 text-(--approved)" />
                  )}
                  <div className="min-w-0 break-words">
                    <span className="text-(--fg-1)">
                      {u.kind === 'lookup' ? 'Liste' : 'SQL'} · {u.label}
                    </span>
                    {u.blocked && <p className="text-(--pending)">Yazma izni kapalı</p>}
                    {!!u.missing.length && (
                      <p className="text-(--pending)">Eksik sütunlar · {u.missing.join(', ')}</p>
                    )}
                    {!bad && <p>Sütunlar eşleşiyor</p>}
                  </div>
                </li>
              )
            })}
          </ul>
          <p>
            Yalnızca seçilen tablonun sütun adları ve uygulama izinleri denetlenir. Kayıt okunmaz veya
            yazılmaz.
          </p>
        </div>
      )}
    </section>
  )
}

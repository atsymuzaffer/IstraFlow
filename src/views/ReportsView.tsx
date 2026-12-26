import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { api } from '../domain/client'
import { permitted } from '../domain/access'
import { useSelectedPersona } from '../state/useSelectedPersona'
import { ViewHeader } from '../components/shell/ViewHeader'
import { Button } from '../components/ui/Button'

interface Group {
  name: string
  version: number
  total: number
  open: number
  approved: number
  rejected: number
  failed: number
  cancelled: number
  late: number
  averageMinutes: number | null
}
interface Report {
  groups: Group[]
  writes: { request: string; node: string; status: string; started: string }[]
}

export function ReportsView() {
  const { persona } = useSelectedPersona()
  const [data, set] = useState<Report>()
  const [round, reload] = useState(0)
  const [error, fail] = useState('')
  useEffect(() => {
    let active = true
    api('reports')
      .then((d) => {
        if (active) {
          set(d)
          fail('')
        }
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [round])
  const rows = data?.groups ?? []
  const totals = (key: 'total' | 'open' | 'late' | 'failed') => rows.reduce((sum, g) => sum + g[key], 0)
  return (
    <>
      <ViewHeader
        title="Şirket raporları"
        actions={
          <>
            <Button size="sm" onClick={() => reload(round + 1)}>
              Yenile
            </Button>
            {permitted(persona, 'export') && (
              <a href="/api/reports.csv" download className="flex items-center gap-1 text-xs">
                <Download size={14} />
                CSV
              </a>
            )}
          </>
        }
      />
      <div className="flex-1 space-y-6 overflow-auto p-5">
        {error && <p role="alert">{error}</p>}
        {!data && !error && <p>Rapor yükleniyor…</p>}
        <dl className="flex flex-wrap gap-6">
          {(
            [
              ['Başvuru', 'total'],
              ['Açık', 'open'],
              ['Geciken adım', 'late'],
              ['Süreç hatası', 'failed'],
            ] as const
          ).map(([title, key]) => (
            <div key={key}>
              <dt className="text-xs text-(--fg-2)">{title}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{totals(key)}</dd>
            </div>
          ))}
        </dl>
        <div className="overflow-auto rounded-lg border border-(--border)">
          <table className="w-full text-right text-xs whitespace-nowrap tabular-nums">
            <thead className="bg-(--surface) text-(--fg-2)">
              <tr>
                {['Süreç', 'Toplam', 'Açık', 'Onay', 'Ret', 'İptal', 'Hata', 'Geciken', 'Ort. dakika'].map(
                  (c) => (
                    <th key={c} className="p-3 first:text-left">
                      {c}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name + '/' + r.version} className="border-t border-(--border)">
                  <td className="p-3 text-left">
                    {r.name} / v{r.version}
                  </td>
                  {[
                    r.total,
                    r.open,
                    r.approved,
                    r.rejected,
                    r.cancelled,
                    r.failed,
                    r.late,
                    r.averageMinutes,
                  ].map((v, i) => (
                    <td key={i} className="p-3">
                      {v ?? '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-(--fg-2)">
          Ortalama süre, başvurunun açılışından son onay veya ret kararına kadar geçen süredir. Geciken
          sütunu süresi dolan görevleri sayar.
        </p>
        {!!data?.writes.length && (
          <section className="space-y-2">
            <h2 className="font-semibold">Kontrol gerektiren SQL işlemleri</h2>
            <p className="text-xs text-(--fg-2)">
              Yeniden işlem yapmadan önce hedef sistemde başvuru numarasını kontrol edin.
            </p>
            {data.writes.map((w) => (
              <div
                key={w.request + w.node}
                className="flex flex-wrap gap-3 border-b border-(--border) py-2"
              >
                <span>{w.status === 'pending' ? 'Sonuç bekleniyor' : 'Sonuç doğrulanamadı'}</span>
                <span>{w.request}</span>
                <span>{w.node}</span>
                <span>{new Date(w.started).toLocaleString('tr')}</span>
              </div>
            ))}
          </section>
        )}
      </div>
    </>
  )
}

import { useEffect, useState } from 'react'
import { PerformanceCharts, type Performance } from '../components/reports/PerformanceCharts'
import { BoardDesigner } from '../components/reports/BoardDesigner'
import { WriteJournal } from '../components/reports/WriteJournal'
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
  mail?: { accepted: number; review: number; sending: number }
  performance: Performance
  groups: Group[]
  openWrites: number
}

export function ReportsView() {
  const { persona } = useSelectedPersona()
  const [data, set] = useState<Report>()
  const [designing, design] = useState(false)
  const [journal, showJournal] = useState(false)
  const canReview = permitted(persona, 'write') && permitted(persona, 'reports')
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
        if (active) {
          set(undefined)
          fail(e.message)
        }
      })
    return () => {
      active = false
    }
  }, [round, persona?.id])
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
            {!designing && !journal && permitted(persona, 'export') && (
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
        <div role="group" aria-label="Rapor seçimi" className="flex flex-wrap gap-1">
          <Button
            variant={journal || designing ? 'ghost' : 'secondary'}
            aria-pressed={!journal && !designing}
            onClick={() => {
              design(false)
              showJournal(false)
            }}
          >
            Süreç özeti
          </Button>
          <Button
            variant={designing ? 'secondary' : 'ghost'}
            aria-pressed={designing}
            onClick={() => {
              design(true)
              showJournal(false)
            }}
          >
            Pano ve SQL raporları
          </Button>
          {canReview && (
            <Button
              aria-label="SQL işlemleri"
              variant={journal ? 'secondary' : 'ghost'}
              aria-pressed={journal}
              onClick={() => {
                design(false)
                showJournal(true)
              }}
            >
              SQL işlemleri
              {!!data?.openWrites && (
                <span className="text-(--pending)" aria-label="İnceleme bekleyen">
                  {data.openWrites}
                </span>
              )}
            </Button>
          )}
        </div>
        {designing ? (
          <BoardDesigner key={persona?.id + '-' + round} canExport={permitted(persona, 'export')} />
        ) : canReview && persona && journal ? (
          <WriteJournal userId={persona.id} round={round} onUpdate={() => reload((value) => value + 1)} />
        ) : !data ? (
          !error && <p>Rapor yükleniyor…</p>
        ) : (
          <>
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
            <PerformanceCharts {...data.performance} />
            {data.mail && data.mail.accepted + data.mail.review + data.mail.sending > 0 && (
              <section className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-(--border) p-4 text-xs tabular-nums text-(--fg-2)">
                <h3 className="text-sm font-semibold text-(--fg-1)">E-posta özetleri</h3>
                <span>Sunucu kabul etti · {data.mail.accepted}</span>
                <span>Gönderim başladı · {data.mail.sending}</span>
                <span className={data.mail.review ? 'text-(--pending)' : ''}>
                  Kontrol gerekli · {data.mail.review}
                </span>
              </section>
            )}
            <div className="overflow-auto rounded-lg border border-(--border)">
              <table className="w-full text-right text-xs whitespace-nowrap tabular-nums">
                <thead className="bg-(--surface) text-(--fg-2)">
                  <tr>
                    {[
                      'Süreç',
                      'Toplam',
                      'Açık',
                      'Onay',
                      'Ret',
                      'İptal',
                      'Hata',
                      'Geciken',
                      'Ort. dakika',
                    ].map((c) => (
                      <th key={c} className="p-3 first:text-left">
                        {c}
                      </th>
                    ))}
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
          </>
        )}
      </div>
    </>
  )
}

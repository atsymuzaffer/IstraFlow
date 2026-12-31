import { comparisons, type ReportSource, type ReportParameter } from '../../domain/board'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

export function ReportParameters({
  source,
  params,
  change,
}: {
  source: ReportSource
  params: ReportParameter[]
  change: (a: ReportParameter[]) => void
}) {
  const first = source.columns[0]
  const patch = (i: number, data: Partial<ReportParameter>) =>
    change(params.map((p, j) => (i === j ? { ...p, ...data } : p)))
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-3 items-center">
        <Button
          size="sm"
          disabled={params.length >= 4}
          onClick={() =>
            change([
              ...params,
              { column: first.key, label: first.title, operator: 'eq', value: '', required: false },
            ])
          }
        >
          SQL parametresi ekle
        </Button>
        <span className="text-(--fg-2)">
          Parametreler SQL satır sınırından önce uygulanır. Boş bırakılan isteğe bağlı değerler atlanır.
        </span>
      </div>
      {params.map((p, i) => (
        <div key={i} className="grid gap-2 items-end sm:grid-cols-2 xl:grid-cols-6">
          <label>
            Parametre sütunu
            <select
              className={inputClass()}
              value={p.column}
              onChange={(e) =>
                patch(i, {
                  column: e.target.value,
                  label: source.columns.find((c) => c.key === e.target.value)!.title,
                })
              }
            >
              {source.columns.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Karşılaştırma
            <select
              className={inputClass()}
              value={p.operator}
              onChange={(e) => patch(i, { operator: e.target.value as ReportParameter['operator'] })}
            >
              {Object.entries(comparisons).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Parametre adı
            <input
              className={inputClass()}
              value={p.label}
              maxLength={128}
              onChange={(e) => patch(i, { label: e.target.value })}
            />
          </label>
          <label>
            Varsayılan değer
            <input
              className={inputClass()}
              value={p.value}
              maxLength={128}
              onChange={(e) => patch(i, { value: e.target.value })}
            />
          </label>
          <label className="py-2">
            <input
              type="checkbox"
              checked={p.required}
              onChange={(e) => patch(i, { required: e.target.checked })}
            />{' '}
            Zorunlu
          </label>
          <Button size="sm" onClick={() => change(params.filter((_, j) => i !== j))}>
            Parametreyi kaldır
          </Button>
        </div>
      ))}
    </div>
  )
}

import { EnglishInput } from './EnglishInput'
import { HttpStep } from './HttpStep'
import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import {
  automationLabels,
  exceptionKeys,
  exceptions,
  fieldType,
  typeLabels,
  variableSources,
  type Automation,
  type Branch,
  type DataType,
  type ReviewAction,
} from '../../domain/automation'
import { roleLabel } from '../../lib/trLabels'
import { permitted } from '../../domain/access'
import { api } from '../../domain/client'
import { formFieldsOf, nodeById, outgoingEdges } from '../../domain/engine'
import type { SavedLookup } from '../../domain/lookup'
import type { FormField, Workflow } from '../../domain/types'
import { nodeDisplayLabel } from '../../lib/workflowNodes'
import { useDomainState } from '../../state/useDomainState'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

type Sources = ReturnType<typeof variableSources>
type Exit = { id: string; label: string }
const section = 'grid min-w-0 gap-3 text-xs leading-4 text-(--fg-2)'
const group = 'grid min-w-0 gap-2 border-l-2 border-(--border) pl-3'
const control = 'grid min-w-0 gap-1'

function Source({
  options,
  value,
  change,
  label,
}: {
  options: Sources
  value: string
  change: (v: string) => void
  label: string
}) {
  return (
    <label className={control}>
      {label}
      <select className={inputClass()} value={value} onChange={(e) => change(e.target.value)}>
        <option value="">Seçin</option>
        {options.map((s) => (
          <option key={s.key} value={s.key}>
            {s.label} ({typeLabels[s.type]})
          </option>
        ))}
      </select>
    </label>
  )
}

type Fork = Extract<Automation, { kind: 'fork' }>
function BranchEditor({
  nodeId,
  config,
  change,
  workflow,
  sources,
}: {
  nodeId: string
  config: Fork
  change: (value: Fork) => void
  workflow: Workflow
  sources: Sources
}) {
  const targets = useDomainState().workflows.filter(
    (w) =>
      (!w.lifecycle || w.lifecycle === 'active') &&
      (w.familyId ?? w.id) !== (workflow.familyId ?? workflow.id),
  )
  const reviewSteps = outgoingEdges(workflow.edges, nodeId).flatMap((edge) => {
    const step = nodeById(workflow, edge.targetNodeId)
    return step?.type === 'approval' ? [{ id: edge.id, label: nodeDisplayLabel(step) }] : []
  })
  const branches = config.branches
  function update(index: number, patch: Partial<Branch>) {
    change({ ...config, branches: branches.map((b, i) => (index === i ? { ...b, ...patch } : b)) })
  }
  return (
    <>
      <p>Her kol ayrı bir talep açar. Ana süreç yalnızca beklenen kolların tümü onaylandığında ilerler.</p>
      {branches.map((b, i) => {
        const target = targets.find((w) => w.id === b.workflowId)
        const fields = target ? formFieldsOf(target).filter((f) => !f.computed) : []
        return (
          <div key={i} className={group}>
            <div className="flex items-center justify-between">
              <strong className="text-(--fg-1)">Kol {i + 1}</strong>
              <Button
                size="sm"
                variant="ghost"
                aria-label={'Kolu kaldır ' + (i + 1)}
                onClick={() => change({ ...config, branches: branches.filter((_, j) => j !== i) })}
              >
                <Trash2 size={14} />
              </Button>
            </div>
            <label className={control}>
              Bağlı süreç
              <select
                className={inputClass()}
                value={b.workflowId}
                onChange={(e) => {
                  const w = targets.find((t) => t.id === e.target.value)
                  const bindings = w
                    ? formFieldsOf(w).flatMap((f) => {
                        const source = 'field:' + f.key
                        return f.required &&
                          !f.computed &&
                          sources.some((s) => s.key === source && s.type === fieldType(f))
                          ? [{ source, target: f.key }]
                          : []
                      })
                    : []
                  update(i, {
                    workflowId: e.target.value,
                    bindings,
                    name:
                      !b.name || b.name === target?.name.slice(0, 48) ? (w?.name.slice(0, 48) ?? '') : b.name,
                  })
                }}
              >
                <option value="">Yayındaki sürümü seçin</option>
                {targets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} / v{w.version ?? 1}
                  </option>
                ))}
              </select>
            </label>
            <label className={control}>
              Kol adı
              <input
                className={inputClass()}
                value={b.name}
                maxLength={48}
                onChange={(e) => update(i, { name: e.target.value })}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={b.wait}
                onChange={(e) => update(i, { wait: e.target.checked })}
              />{' '}
              Tamamlanmasını bekle
            </label>
            {!b.wait && <p>Bu iş bağımsız ilerler. Sonucu ana akışı etkilemez.</p>}
            {fields.some((f) => f.lookupId || f.fill) ? (
              <p className="text-(--rejected)">Giriş formunda SQL listesi olmayan bir süreç seçin.</p>
            ) : (
              fields.length > 0 && (
                <>
                  <strong>Hedef alanlara gönderilecek değerler</strong>
                  {fields.map((f) => (
                    <Source
                      key={f.key}
                      label={f.label + (f.required ? ' *' : '')}
                      value={b.bindings.find((m) => m.target === f.key)?.source ?? ''}
                      options={sources.filter((s) => s.type === fieldType(f))}
                      change={(source) =>
                        update(i, {
                          bindings: [
                            ...b.bindings.filter((m) => m.target !== f.key),
                            ...(source ? [{ source, target: f.key }] : []),
                          ],
                        })
                      }
                    />
                  ))}
                </>
              )
            )}
          </div>
        )
      })}
      {!targets.length && <p>Önce farklı bir süreci yayımlayın.</p>}
      <Button
        size="sm"
        disabled={!targets.length || branches.length >= 12}
        onClick={() =>
          change({
            ...config,
            branches: [...branches, { workflowId: '', name: '', wait: true, bindings: [] }],
          })
        }
      >
        <Plus size={14} /> Kol ekle
      </Button>
      {(branches.some((b) => b.wait) || Object.values(config.review ?? {}).some(Boolean)) && (
        <>
          <label className={control}>
            En uzun bekleme (saat)
            <input
              type="number"
              min={1}
              max={8760}
              className={inputClass()}
              placeholder="Sınırsız"
              value={config.timeout ?? ''}
              onChange={(e) => change({ ...config, timeout: Number(e.target.value) || undefined })}
            />
          </label>
          <details className="grid min-w-0 gap-2">
            <summary className="cursor-pointer font-medium">Sorun yaşanırsa</summary>
            <p className="my-2">
              Ana akış varsayılan olarak durur. İnceleme için bu düğümden ayrı bir onay adımına çıkış
              bağlayın.
            </p>
            {exceptionKeys.map((key) => (
              <label key={key} className={control + ' mb-2'}>
                {exceptions[key]}
                <select
                  className={inputClass()}
                  value={config.review?.[key] ?? ''}
                  disabled={
                    !config.review?.[key] && (!reviewSteps.length || (key === 'timeout' && !config.timeout))
                  }
                  onChange={(e) =>
                    change({ ...config, review: { ...config.review, [key]: e.target.value || undefined } })
                  }
                >
                  <option value="">Akışı durdur</option>
                  {reviewSteps.map((step) => (
                    <option value={step.id} key={step.id}>
                      {step.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </details>
        </>
      )}
    </>
  )
}

type Read = Extract<Automation, { kind: 'read' }>
function ReadEditor({ config, change, exits }: { config: Read; change: (v: Read) => void; exits: Exit[] }) {
  const [lookups, setLookups] = useState<SavedLookup[]>([])
  const [error, fail] = useState('')
  useEffect(() => {
    api('studio/sources')
      .then((r) => setLookups(r.lookups))
      .catch((e) => fail(e.message))
  }, [])
  const chosen = lookups.find((l) => l.id === config.lookupId)
  return (
    <>
      <label className={control}>
        Kayıtlı SQL listesi
        <select
          className={inputClass()}
          value={config.lookupId}
          onChange={(e) =>
            change({ ...config, lookupId: e.target.value, column: '$value', dataType: 'text' })
          }
        >
          <option value="">Liste seçin</option>
          {lookups.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      {chosen && (
        <p>Başvuranın yetkileri ve liste filtreleri uygulanır. En fazla {chosen.limit} kayıt okunur.</p>
      )}
      <label className={control}>
        Okunacak sonuç
        <select
          className={inputClass()}
          value={config.column}
          onChange={(e) => {
            const column = e.target.value
            change({
              ...config,
              column,
              dataType: column === '$count' ? 'number' : column === '$rows' ? 'table' : 'text',
            })
          }}
        >
          <option value="$value">Değer</option>
          <option value="$label">Etiket</option>
          {chosen?.extra?.map((c) => (
            <option key={c}>{c}</option>
          ))}
          <option value="$count">Dönen satır sayısı</option>
          <option value="$rows">Tablo</option>
        </select>
      </label>
      {!['$count', '$rows'].includes(config.column) && (
        <>
          <label className={control}>
            Sonuç türü
            <select
              value={config.dataType}
              className={inputClass()}
              onChange={(e) => change({ ...config, dataType: e.target.value as DataType })}
            >
              {Object.entries(typeLabels)
                .filter(([k]) => k !== 'table')
                .map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <p>Tek değer için listeden yalnızca bir satır dönmeli.</p>
        </>
      )}
      <p>Başarı için bir çıkış bırakın. Boş sonuç ve hata için ek yollar bağlayabilirsiniz.</p>
      {(['empty', 'error'] as const).map((k) => (
        <label className={control} key={k}>
          {k === 'empty' ? 'Kayıt yoksa' : 'Hata olursa'}
          <select
            className={inputClass()}
            value={config[k] ?? ''}
            onChange={(e) => change({ ...config, [k]: e.target.value || undefined })}
          >
            <option value="">Akışı durdur</option>
            {exits.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
      ))}
    </>
  )
}

export function AutomationEditor({
  workflow,
  nodeId,
  config,
  change,
}: {
  workflow: Workflow
  nodeId: string
  config: Automation
  change: (value: Automation) => void
}) {
  const actor=useDomainState().personas[0]
  const canRead = permitted(actor,'sources')
  const sources = variableSources(workflow, nodeId)
  const fields = sources.filter((s) => s.key.startsWith('field:'))
  const exits = outgoingEdges(workflow.edges, nodeId).map((e) => ({
    id: e.id,
    label: nodeDisplayLabel(nodeById(workflow, e.targetNodeId)),
  }))
  const source =
    config.kind === 'route' && config.source.startsWith('action:')
      ? nodeById(workflow, config.source.slice(7))
      : undefined
  const routes = exits.map((x) => ({
    edgeId: x.id,
    value: config.kind === 'route' ? (config.routes.find((r) => r.edgeId === x.id)?.value ?? '') : '',
  }))
  function select(kind: string) {
    switch (kind) {
      case 'http':
        change({kind,endpoint:'',fields:[]})
        break
      case 'fork':
        change({ kind, branches: [] })
        break
      case 'set':
        change({ kind, name: 'deger', source: fields[0]?.key ?? '', dataType: fields[0]?.type ?? 'text' })
        break
      case 'read':
        change({ kind, name: 'sonuc', lookupId: '', column: '$value', dataType: 'text' })
        break
      case 'route':
        change({ kind, source: sources.find((s) => s.type !== 'table')?.key ?? '', routes })
        break
    }
  }
  return (
    <div className={section}>
      <label className={control}>
        İşlem türü
        <select className={inputClass()} value={config.kind} onChange={(e) => select(e.target.value)}>
          {Object.entries(automationLabels)
            .filter(([key]) => key==='http'?canRead&&permitted(actor,'write'):key !== 'read' || canRead)
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </select>
      </label>
      {(config.kind === 'set' || config.kind === 'read') && (
        <label className={control}>
          Değişken adı
          <input
            className={inputClass()}
            value={config.name}
            maxLength={48}
            onChange={(e) => change({ ...config, name: e.target.value })}
          />
        </label>
      )}
      {config.kind==='http'&&<HttpStep fields={fields} config={config} change={change} exits={exits}/>}
      {config.kind === 'set' && (
        <Source
          label="Form alanı"
          options={fields}
          value={config.source}
          change={(source) =>
            change({ ...config, source, dataType: fields.find((f) => f.key === source)?.type ?? 'text' })
          }
        />
      )}
      {config.kind === 'fork' && (
        <BranchEditor nodeId={nodeId} config={config} workflow={workflow} change={change} sources={sources} />
      )}
      {config.kind === 'read' && <ReadEditor config={config} change={change} exits={exits} />}
      {config.kind === 'route' && (
        <>
          <Source
            label="Karar kaynağı"
            options={sources.filter((s) => s.type !== 'table')}
            value={config.source}
            change={(source) =>
              change({ ...config, source, routes: routes.map((r) => ({ ...r, value: '' })) })
            }
          />
          <p>En az iki çıkış bağlayın. Eşleşmeyen değerler için bir yolu boş bırakın.</p>
          {routes.map((r, i) => {
            const update = (value: string) =>
              change({ ...config, routes: routes.map((v) => (r === v ? { ...r, value } : v)) })
            return (
              <label key={r.edgeId} className={control}>
                {exits[i].label}
                {source?.type === 'approval' ? (
                  <select className={inputClass()} value={r.value} onChange={(e) => update(e.target.value)}>
                    <option value="">Varsayılan yol</option>
                    <option value="approve">{source.config.approveLabel || 'Onayla'}</option>
                    {source.config.actions?.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className={inputClass()}
                    maxLength={200}
                    placeholder="Varsayılan yol"
                    value={r.value}
                    onChange={(e) => update(e.target.value)}
                  />
                )}
              </label>
            )
          })}
        </>
      )}
    </div>
  )
}

export function ActionEditor({
  actions,
  change,
  fields,
}: {
  actions: ReviewAction[]
  change: (a: ReviewAction[]) => void
  fields: FormField[]
}) {
  const roles = useDomainState().roles.filter((r) => r.name !== 'Requester')
  function update(index: number, patch: Partial<ReviewAction>) {
    change(actions.map((a, i) => (index === i ? { ...a, ...patch } : a)))
  }
  return (
    <div className={section}>
      {actions.map((a, i) => (
        <div key={i} className={group}>
          <div className="flex items-center justify-between">
            <strong>Özel işlem {i + 1}</strong>
            <Button
              size="sm"
              variant="ghost"
              aria-label={'İşlemi kaldır ' + (i + 1)}
              onClick={() => change(actions.filter((_, j) => j !== i))}
            >
              <Trash2 size={14} />
            </Button>
          </div>
          <label className={control}>
            Düğme adı
            <input
              className={inputClass()}
              maxLength={48}
              value={a.label}
              onChange={(e) => update(i, { label: e.target.value })}
            />
          </label>
          <EnglishInput label="İngilizce işlem adı" fallback={a.label} value={a.labelEn} change={labelEn=>update(i,{labelEn})}/>
          <label className={control}>
            İşlem kodu
            <input
              className={inputClass()}
              maxLength={48}
              value={a.code}
              onChange={(e) => update(i, { code: e.target.value })}
            />
          </label>
          <label className={control}>
            Ek rol şartı
            <select
              className={inputClass()}
              value={a.requiredRole ?? ''}
              onChange={(e) => update(i, { requiredRole: e.target.value || undefined })}
            >
              <option value="">Adımın onay yetkisi yeterli</option>
              {roles.map((role) => (
                <option key={role.id} value={role.name}>
                  {roleLabel(role.name)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={a.reason}
              onChange={(e) => update(i, { reason: e.target.checked })}
            />{' '}
            Gerekçe zorunlu
          </label>
          <details>
            <summary className="cursor-pointer">Zorunlu alanlar ({a.required.length})</summary>
            {fields.map((f) => (
              <label className="mt-2 block" key={f.key}>
                <input
                  type="checkbox"
                  checked={a.required.includes(f.key)}
                  onChange={(e) =>
                    update(i, {
                      required: e.target.checked
                        ? [...a.required, f.key]
                        : a.required.filter((k) => k !== f.key),
                    })
                  }
                />{' '}
                {f.label}
              </label>
            ))}
          </details>
        </div>
      ))}
      {actions.length > 0 && (
        <p>Özel işlem onayı tamamlar. Farklı yollara yönlendirmek için ardından Çoklu karar ekleyin.</p>
      )}
      <Button
        size="sm"
        disabled={actions.length >= 10}
        onClick={() => {
          let n = 1
          while (actions.some((a) => a.code === 'islem_' + n)) n++
          change([...actions, { label: 'İşlem ' + n, code: 'islem_' + n, required: [], reason: false }])
        }}
      >
        <Plus size={14} /> Özel işlem ekle
      </Button>
    </div>
  )
}

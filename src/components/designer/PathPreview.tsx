import { useEffect, useRef, useState } from 'react'
import { FormLayout } from '../requests/FormLayout'
import { Play, X } from 'lucide-react'
import { computedFormFieldValue, formFieldsOf, isRequired, validateFormValues } from '../../domain/engine'
import { fieldVisible } from '../../domain/fields'
import { simulatePath, type SimulatedStep } from '../../domain/simulation'
import type { Workflow, Role } from '../../domain/types'
import { conditionRuleSummary, nodeDisplayLabel } from '../../lib/workflowNodes'
import { roleLabel } from '../../lib/trLabels'
import { FieldControl } from '../requests/NewRequestPanel'
import { inputClass } from '../ui/controls'
import { Button } from '../ui/Button'
import { NODE_TYPE_ICONS } from './nodeVisuals'

function Step({ step, workflow }: { step: SimulatedStep; workflow: Workflow }) {
  const { node, evaluation } = step
  const Icon = NODE_TYPE_ICONS[node.type]
  return (
    <li className="flex gap-3 rounded-lg border border-(--border) bg-(--surface) p-3">
      <Icon className="mt-0.5 shrink-0 text-(--accent)" size={16} />
      <div className="min-w-0 space-y-1 break-words text-xs text-(--fg-2)">
        <p className="text-[13px] font-medium text-(--fg-1)">{nodeDisplayLabel(node)}</p>
        {node.type === 'condition' && evaluation && (
          <>
            <p>
              {node.config.group && (node.config.group.mode === 'any' ? 'En az biri · ' : 'Tümü · ')}
              {evaluation.matched ? 'Sağlandı' : 'Sağlanmadı'}
            </p>
            {[node.config.rule, ...(node.config.group?.rules ?? [])].map((rule, index) => (
              <p key={index}>
                {evaluation.results[index] ? '✓ ' : '✕ '}
                {conditionRuleSummary({ ...node, config: { rule } }, workflow)}
              </p>
            ))}
          </>
        )}
        {node.type === 'approval' && (
          <p>
            {node.config.supervisor ? 'Önce doğrudan amir, yedek rol — ' : ''}
            {node.config.routing && (node.config.routing === 'branch' ? 'Aynı şube · ' : 'Aynı departman · ')}
            {node.config.quorum && `${node.config.quorum} onay gerekli · `}
            {[node.config.role, ...(node.config.parallel ?? [])]
              .map(roleLabel)
              .join(node.config.quorum ? ', ' : node.config.firstResponse ? ' veya ' : ' ve ')}
            {' · '}
            {node.config.deadline ?? 24} saat
          </p>
        )}
        {step.actionLabel && <p>Seçilen işlem — {step.actionLabel}</p>}
        {node.type==='automation' && node.config.kind==='read' && <p>Deneme SQL okumasından önce durdu. Veri kaynağına bağlanılmadı.</p>}
        {node.type==='automation' && node.config.kind==='fork' && <>
          <p>Denemede bağlı talep açılmaz. Zorunlu kollar onaylanmış sayılır.</p>
          {node.config.branches.map(b=><p key={b.name}>{b.name} / {b.wait?'Zorunlu':'Bağımsız'}</p>)}
        </>}
        {node.type === 'timer' && <p>Bekleme süresi — {node.config.minutes} dakika (denemede atlandı)</p>}
        {node.type === 'notify' && <p>Başvurana bildirim — {node.config.message}</p>}
        {node.type === 'sql' && <p>SQL adımı atlandı. Veri yazılmadı.</p>}
      </div>
    </li>
  )
}

export function PathPreview({
  workflow,
  roles,
  close,
}: {
  workflow: Workflow
  roles: Role[]
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [decisions,selectDecision]=useState<Record<string,string>>({})
  const [values, setValues] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, fail] = useState('')
  const [path, setPath] = useState<SimulatedStep[]>()
  const fields = formFieldsOf(workflow)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  function run() {
    const issues = validateFormValues(fields, values)
    setErrors(issues)
    if (Object.keys(issues).length) return
    try {
      setPath(simulatePath(workflow, roles, values, decisions))
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="preview-title"
      onCancel={close}
      className="m-auto max-h-[90dvh] w-[min(960px,96vw)] overflow-y-auto rounded-xl border border-(--border) bg-(--bg) text-[13px] text-(--fg-1) backdrop:bg-black/60"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-(--border) bg-(--bg-sidebar) px-5 py-4">
        <div>
          <h2 id="preview-title" className="font-semibold">
            Akış denemesi · {workflow.name} / v{workflow.version ?? 1}
          </h2>
          <p className="mt-1 text-xs text-(--fg-2)">
            Son kaydedilen tasarım kullanılır. Talep oluşturulmaz ve veritabanına bağlanılmaz.
          </p>
        </div>
        <Button variant="ghost" aria-label="Denemeyi kapat" onClick={close}>
          <X size={16} />
        </Button>
      </div>
      <div className="grid gap-6 p-5 md:grid-cols-2">
        <form
          className="min-w-0 space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            run()
          }}
        >
          <h3 className="font-semibold">Örnek form</h3>
          <FormLayout fields={fields.filter(f=>fieldVisible(f,values))} errors={errors}>
            {f => <>
                <FieldControl
                  fields={fields}
                  field={{
                    ...f,
                    type: f.type === 'lookup' ? 'text' : f.type,
                    required: isRequired(f, fields, values),
                  }}
                  value={values[f.key] ?? ''}
                  error={errors[f.key]}
                  computedValue={computedFormFieldValue(f, values,fields)}
                  onChange={(value) => {
                    setValues({ ...values, [f.key]: value })
                    setPath(undefined)
                    setErrors({})
                    fail('')
                  }}
                />
                {f.type === 'lookup' && (
                  <p className="mt-1 text-xs text-(--fg-2)">Listeden kaydedilecek örnek kodu girin.</p>
                )}
            </>}
          </FormLayout>
          {workflow.nodes.map(n=>n.type==='approval' && !!n.config.actions?.length && <label key={n.id} className="grid gap-1 text-xs text-(--fg-2)">
            Örnek karar / {n.label}
            <select className={inputClass()} value={decisions[n.id]??'approve'} onChange={e=>{
              selectDecision({...decisions,[n.id]:e.target.value})
              setPath(undefined)
              fail('')
            }}>
              <option value="approve">{n.config.approveLabel||'Onayla'}</option>
              {n.config.actions.map(a=><option value={a.code} key={a.code}>{a.label}</option>)}
            </select>
          </label>)}
          <Button type="submit" variant="primary">
            <Play size={14} />
            Rotayı göster
          </Button>
          {failure && (
            <p role="alert" className="text-(--rejected)">
              {failure}
            </p>
          )}
        </form>
        <section
          className="min-w-0 space-y-3 rounded-lg border border-(--border) bg-(--bg-sidebar) p-4"
          aria-live="polite"
        >
          <h3 className="font-semibold">İzlenecek adımlar{path && ' · ' + path.length}</h3>
          <p className="text-xs leading-5 text-(--fg-2)">
            Form değerleri değişmez. Yetki ve gerekçe denetlenmez. SQL yazımı atlanır, okuma adımında deneme durur.
          </p>
          {path && (
            <ol className="space-y-2">
              {path.map((step) => (
                <Step key={step.node.id} workflow={workflow} step={step} />
              ))}
            </ol>
          )}
        </section>
      </div>
    </dialog>
  )
}

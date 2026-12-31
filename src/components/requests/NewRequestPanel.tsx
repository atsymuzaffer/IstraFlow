import { displayFields } from '../../lib/displayFields'
import { useUiStore } from '../../state/uiStore'
import { visibleFields,canEdit } from '../../domain/formAccess'
import { formEvents,loadRows } from '../../domain/formEvents'
import { Scanner } from './Scanner'
import { Signature } from './Signature'
import { FileField } from './FileField'
import { FieldWidget } from './FieldWidget'
import { MaskedInput } from './MaskedInput'
import { FormLayout } from './FormLayout'
import {DataGrid} from './DataGrid'
import {recalculate,rowsOf,gridText} from '../../domain/grid'
import { LineEditor } from './LineEditor'
import { FormTabs } from './FormTabs'
import { fillForms } from '../../domain/lookup'
import { formPages, selections } from '../../domain/fields'
import { countLabel, t } from '../../lib/i18n'
import type { LookupOption } from '../../domain/lookup'
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { EmptyState } from '../ui/EmptyState'
import { AlertTriangle, Check, ClipboardList, Plus } from 'lucide-react'
import type { FormField, FormValues, Persona, Request, Workflow } from '../../domain/types'
import { isRequired, validateFormValues } from '../../domain/engine'
import { api, refresh, team, actions, workflowService } from '../../domain/client'
import type { ValidationIssue } from '../../domain/service'
import { formatFormFieldValue } from '../../lib/formFields'
import { formatTryDetail } from '../../lib/format'
import { requestTitle, requestTotal } from '../../lib/requests'
import { nodeDisplayLabel } from '../../lib/workflowNodes'
import { Button } from '../ui/Button'
import { StatusBadge } from './StatusBadge'
import { inputClass, NUMBER_INPUT_CLASS, textareaClass } from '../ui/controls'

type Step = 'pick' | 'form' | 'success'

interface NewRequestPanelProps {
  correcting?: boolean
  mail?: {id:string;sender:string}
  initialId?: string
  initialDraft?: Record<string,string>
  source?: Request
  workflows: Workflow[]
  actor: Persona | undefined
  onCancel: () => void
  onCreated: (requestId: string) => void
}

export function FieldControl({
  upload,
  locked,
  importOptions,
  fields,
  options,
  field,
  value,
  error,
  computedValue,
  onChange,
}: {
  field: FormField
  upload?: boolean
  locked?: boolean
  importOptions?:(text:string)=>Promise<LookupOption[]>
  fields?: FormField[]
  options?: LookupOption[]
  value: string
  error?: string
  /** Live-derived value for computed fields (read-only display). */
  computedValue?: number | null
  onChange: (value: string) => void
}) {
  const id = `field-${field.key}`
  const errorId = `${id}-error`
  const shared = {
    id,
    value,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      onChange(e.target.value),
    'aria-invalid': error ? true : undefined,
    'aria-describedby': [field.help && id+'-help', error && errorId].filter(Boolean).join(' ') || undefined,
    placeholder:field.placeholder,
    'aria-required': field.required ? true : undefined,
    className: `${field.type === 'textarea' ? textareaClass(!!error) : `${inputClass(!!error)} ${field.type === 'number' ? NUMBER_INPUT_CLASS : ''}`}`,
  }

  return (
    <div>
      <label
        htmlFor={field.widget === 'rating' || field.type === 'radio' ? undefined : id}
        className="mb-1.5 block text-xs font-medium text-(--fg-2)"
      >
        {field.label}{field.money?' (₺)':''}
        {field.required && <span className="text-(--fg-3)"> *</span>}
      </label>
      {locked ? (
        <input {...shared} type="text" readOnly placeholder="SQL listesinden doldurulur"/>
      ) : field.computed ? (
        <input
          id={id}
          type="text"
          readOnly
          aria-readonly="true"
          placeholder={t('Otomatik hesaplanır')}
          value={computedValue != null ? formatFormFieldValue(field,computedValue) : ''}
          className={`${inputClass(false)} tabular-nums text-(--fg-2)`}
        />
      ) : field.widget==='scan' ? (
        <Scanner id={id} value={value} onChange={onChange} invalid={!!error}/>
      ) : field.widget==='signature' ? (
        <Signature id={id} label={field.label} value={value} onChange={onChange}/>
      ) : field.widget==='attachment' ? (
        <FileField id={id} value={value} onChange={onChange} upload={upload}/>
      ) : field.widget ? (
        <FieldWidget key={field.key} id={id} field={field} options={options} value={value}
          onChange={onChange} invalid={!!error} describedBy={shared['aria-describedby']} />
      ) : field.type==='grid' ? (
        <DataGrid tools={field.tools} importOptions={importOptions} columns={field.grid??[]} options={options} label={field.label} text={value} onChange={onChange}/>
      ) : field.type==='lines' ? (
        <LineEditor value={value} onChange={onChange}/>
      ) : field.type==='radio' ? (
        <div className="flex flex-wrap gap-3" role="radiogroup" aria-label={field.label} aria-required={field.required}>
          {field.choices?.map((choice,i)=><label key={choice} className="flex min-h-8 items-center gap-2">
            <input type="radio" id={i===0?id:undefined} name={id} value={choice} checked={value===choice}
              className="accent-(--accent)" onChange={()=>onChange(choice)} />{choice}
          </label>)}
          {!field.required && value && <Button size="sm" variant="ghost" onClick={()=>onChange('')}>Seçimi temizle</Button>}
        </div>
      ) : field.type==='multi' ? (
        <div className="flex flex-wrap gap-3">{field.choices?.map(choice=><label key={choice}>
          <input type="checkbox" checked={selections(value).includes(choice)} onChange={e=>{
            const choices=selections(value)
            const next=e.target.checked?[...choices,choice]:choices.filter(c=>c!==choice)
            onChange(next.length?JSON.stringify(next):'')
          }}/> {choice}
        </label>)}</div>
      ) : field.type === 'checkbox' ? (
        <input type="checkbox" id={id} checked={value==='yes'} onChange={e=>onChange(e.target.checked?'yes':'')} />
      ) : field.type==='lookup' || field.type==='select' ? (
        <select {...shared}><option value="">Seçin</option>
          {(options ?? field.choices?.map(v=>({label:v,value:v})) ?? []).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : field.mask ? (
        <MaskedInput {...shared} mask={field.mask}/>
      ) : field.type === 'textarea' ? (
        <textarea {...shared} />
      ) : (
        <input
          {...shared}
          type={field.type}
          step={field.type === 'number' ? 'any' : undefined}
          min={field.type === 'number' ? 0 : undefined}
        />
      )}
      {field.help && <p id={id+'-help'} className="mt-1 text-xs text-(--fg-2)">{field.help}</p>}
      {field.requiredAbove && (
        <p className="mt-1 text-xs text-(--fg-2)">
          {fields?.find(f => f.key === field.requiredAbove?.key)?.label ?? field.requiredAbove.key} değeri {field.requiredAbove.threshold.toLocaleString('tr')} üzerinde olduğunda zorunlu.
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-xs text-(--rejected)">
          {error}
        </p>
      )}
    </div>
  )
}

function WorkflowValidationNotice({
  issues,
  workflow,
  blocking,
}: {
  issues: ValidationIssue[]
  workflow: Workflow
  blocking: boolean
}) {
  const nodesById = new Map(workflow.nodes.map((node) => [node.id, node]))
  return (
    <div
      role={blocking ? 'alert' : 'status'}
      className={`workflow-submit-validation ${blocking ? 'is-blocking' : 'is-warning'}`}
    >
      <div className="workflow-submit-validation-heading">
        <AlertTriangle size={14} strokeWidth={2} aria-hidden="true" />
        <p>
          {blocking
            ? 'Akış geçersiz; talep oluşturulmadı.'
            : 'Akışta yürütme riski oluşturabilecek uyarılar var.'}
        </p>
      </div>
      <ul>
        {issues.map((issue, index) => {
          const node = issue.nodeId ? nodesById.get(issue.nodeId) : undefined
          return (
            <li key={`${issue.nodeId ?? 'workflow'}-${index}`} className="workflow-submit-validation-issue">
              {node && <span className="workflow-submit-validation-node">{nodeDisplayLabel(node)}:</span>}
              {issue.message}
            </li>
          )
        })}
      </ul>
      {blocking && (
        <p className="workflow-submit-validation-guidance">
          Akış Tasarımı görünümündeki doğrulama panelinden etkilenen düğümlere gidebilirsiniz.
        </p>
      )}
    </div>
  )
}

/**
 * "Yeni Talep" creation flow — dedicated panel state (DESIGN.md §9), not a
 * modal: workflow pick → form generated from Form node fields → validated
 * submit → success feedback. All mutations go through the service layer.
 */
export function NewRequestPanel({
  source, initialId, initialDraft, correcting, mail,
  workflows,
  actor,
  onCancel,
  onCreated,
}: NewRequestPanelProps) {
  // A retry after a lost response keeps the same key for this open form.
  const [schedule,plan]=useState(false)
  const [startAt,when]=useState('')
  const [repeat,every]=useState(0)
  const [scheduled,done]=useState(false)
  const [submissionId] = useState(() => {
    if (!team || source) return
    if (mail) return mail.id
    if (crypto.randomUUID) return crypto.randomUUID()
    // randomUUID is unavailable on HTTP intranets. Keep the same retry ID there.
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    bytes[6] = (bytes[6] & 15) | 64
    bytes[8] = (bytes[8] & 63) | 128
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')
  })
  const [step, setStep] = useState<Step>(source || initialId ? 'form' : 'pick')
  const [workflowId, setWorkflowId] = useState<string | null>(
    initialId ?? workflows[0]?.id ?? null,
  )
  const [tab, selectTab] = useState('')
  const [inputs, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(source?.formData ?? initialDraft ?? {}).map(([k, v]) => [k, String(v)])),
  )
  const [busy, setBusy] = useState(false)
  const [validationAttempt, recheck] = useState(0)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [createdId, setCreatedId] = useState<string | null>(null)

  const workflow = useMemo(
    () => workflows.find((w) => w.id === workflowId),
    [workflows, workflowId],
  )
  const formTitle = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (initialId) formTitle.current?.focus({ preventScroll: true })
  }, [initialId])
  const [savedInputs, setSavedInputs] = useState(inputs)
  const dirty = team && !!workflow && step === 'form' && inputs !== savedInputs
  useEffect(() => {
    if (!dirty) return
    useUiStore.setState({ formDirty: true })
    return () => { useUiStore.setState({ formDirty: false }) }
  }, [dirty])
  const fields = useMemo(
    () => {
      if(!workflow)return []
      const all=displayFields(workflow)
      return actor && team ? visibleFields(all,actor) : all
    },[workflow,actor],
  )
  const [selection, setSelection] = useState<{
    key: string
    data?: Record<string, LookupOption[]>
    error?: string
  }>()
  const [attempt,retry] = useState(0)
  const [targets,load] = useState<string[]|null>(null)
  const [notice,inform] = useState<string>()
  const opening=formEvents(fields,'open',inputs)
  const messages=notice??opening.filter(x=>x.event.action==='message').map(x=>x.event.message).join(' ')
  const jobs=JSON.stringify((targets??opening.filter(x=>x.event.action==='load' && !inputs[x.field.key]).map(x=>x.field.key))
    .flatMap(key=>fields.filter(f=>f.key===key && f.type==='grid' && !!f.lookupId && actor && canEdit(f,actor))))
  const buttons=formEvents(fields,'button',inputs)
  const [draftMsg,notify] = useState('')
  const lookup = fields.some(f=>!!f.lookupId)
  const filters = JSON.stringify(Object.fromEntries(
    fields.flatMap(field => {
      const pairs=(field.parents??[]).map(key=>[key,inputs[key]??''])
      const filter=field.grid?.find(c=>c.rowFilter)?.rowFilter
      if(filter && inputs[field.key]){
        try{
          const values=[...new Set(rowsOf(inputs[field.key]).map(row=>row[filter.key]).filter(Boolean))].sort()
          if(values.length)pairs.push([field.key,gridText(values.map(value=>({[filter.key]:value})))])
        }catch{ /* Draft validation reports malformed grids. */ }
      }
      return pairs
    }),
  ))
  const queryKey = JSON.stringify([workflowId, filters, attempt])
  const current = selection?.key === queryKey ? selection : undefined
  const options = current?.data ?? {}
  const values = {...inputs,...fillForms(fields,inputs,options)}
  for(const field of fields){
    if (!field.grid || !field.lookupId || !options[field.lookupId] || !inputs[field.key]) continue
    try {
      const rows=rowsOf(inputs[field.key]).map(row=>recalculate(field.grid!,row,options[field.lookupId!]))
      values[field.key]=gridText(rows)
    } catch { /* The control and submission validator report invalid draft content. */ }
  }
  const pages = formPages(fields,values,tab)
  const lookupError = current?.error
  const waiting = lookup && !current?.data
  useEffect(() => {
    if (!lookup || !workflowId || step !== 'form') return
    let active = true
    api('options/' + encodeURIComponent(workflowId), { values: JSON.parse(filters) })
      .then(data => {
        if(!active)return
        const loaded:Record<string,string>={}
        for(const f of JSON.parse(jobs) as FormField[])loaded[f.key]=loadRows(f,data[f.lookupId!]??[])
        if(Object.keys(loaded).length) {
          setValues(prev=>({...prev,...loaded}))
          inform(Object.values(loaded).some(Boolean)?'Veriler getirildi.':'Kayıt bulunamadı.')
        }
        setSelection({ key: queryKey, data })
      })
      .catch(e => { if (active) setSelection({ key: queryKey, error: e.message }) })
    return () => { active = false }
  }, [lookup, workflowId, step, filters, queryKey,jobs])

  function apply(next:Record<string,string>,jobs:ReturnType<typeof formEvents>,key?:string) {
    const changed=new Set(key?[key]:[])
    const targets:string[]=[]
    const notices:string[]=[]
    for(const f of fields){
      const events=jobs.filter(job=>job.field.key===f.key).map(job=>job.event)
      const refresh=events.some(e=>e.action==='load')
      const reset=f.parents?.some(parent=>changed.has(parent)) ||
        events.some(e=>e.action==='clear') || (refresh && !!f.grid)
      if(reset && actor && canEdit(f,actor)){
        if(f.grid && next[f.key] && !window.confirm(f.label+' satırları değiştirilecek. Devam edilsin mi?'))return
        delete next[f.key]
        changed.add(f.key)
      }
      if(refresh)targets.push(f.key)
      for(const event of events)if(event.action==='message' && event.message)notices.push(event.message)
    }
    setSubmitError(null)
    inform(notices.join(' '))
    if(targets.length)retry(n=>n+1)
    load(targets)
    setValues(next)
  }
  function updateField(key: string, value: string) {
    const next={...inputs,[key]:value}
    apply(next,formEvents(fields,'change',next,key),key)
  }
  async function draft(save:boolean) {
    try {
      const data = await api('drafts/'+encodeURIComponent(workflowId??''), save ? {values}:undefined)
      if (save) setSavedInputs(inputs)
      else if (data.values) {
        setValues(data.values)
        setSavedInputs(data.values)
      }
      notify(save ? t('Taslak kaydedildi.') : data.values ? t('Taslak açıldı.') : t('Kayıtlı taslak yok.'))
    } catch(e) {notify((e as Error).message)}
  }
  const workflowIssues = useMemo(
    () => (workflow ? workflowService.validateWorkflow(workflow) : []),
    [workflow],
  )
  const blockingWorkflowIssues = useMemo(
    () => workflowIssues.filter((issue) => issue.severity === 'error'),
    [workflowIssues],
  )
  const warningWorkflowIssues = useMemo(
    () => workflowIssues.filter((issue) => issue.severity === 'warning'),
    [workflowIssues],
  )

  function validate(): Record<string, string> {
    return workflow ? validateFormValues(fields, values) : {}
  }

  const errors = validationAttempt ? validate() : {}

  async function handleSubmit() {
    if (waiting || busy) return
    const found = validate()
    recheck(n => n+1)
    const invalid = fields.find(f=>found[f.key])
    if(invalid) selectTab(invalid.tab||'Genel')
    setSubmitError(null)
    if(document.querySelector('[data-uploading]')){setSubmitError('Dosyanın yüklenmesini bekleyin.');return}
    if (Object.keys(found).length > 0 || !workflow) return
    if (!actor) {
      setSubmitError('Oturum açılmadığı için talep oluşturulamadı.')
      return
    }
    if (blockingWorkflowIssues.length > 0) return

    const formData: FormValues = {}
    for (const field of fields) {
      if (field.computed || (team && !canEdit(field,actor))) continue // engine derives it — never client-supplied
      const raw = (values[field.key] ?? '').trim()
      if (raw === '') continue
      formData[field.key] =
        field.type === 'number' && !field.fill ? Number(raw) : raw
    }

    try {
      setBusy(true)
      if(schedule&&team&&!source){
        const due=Date.parse(startAt)
        if(!Number.isFinite(due)||due<=Date.now())throw new Error('Gelecek bir tarih ve saat seçin.')
        await api('schedules',{id:submissionId,workflowId:workflow.id,formData,due,days:repeat})
        setSavedInputs(inputs)
        done(true)
        void refresh().catch(()=>{})
        return
      }
      const request = await actions.submitRequest({
        submissionId,
        mailId: mail?.id,
        correctionId: correcting ? source?.id : undefined,
        sourceId: correcting ? undefined : source?.id,
        workflowId: workflow.id,
        formData,
        actor,
      })
      setCreatedId(request.id)
      setStep('success')
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'Talep oluşturulamadı.',
      )
    } finally {
      setBusy(false)
    }
  }

  if(scheduled)return <div className="mx-auto max-w-lg space-y-4 p-6">
    <h2 className="text-base font-semibold">{t('Süreç planlandı')}</h2>
    <p>{workflow?.name} / {new Date(startAt).toLocaleString('tr-TR')}</p>
    <p className="text-(--fg-2)">{t('İş merkezim bölümündeki Zamanlanmış süreçlerim listesinden planı izleyebilir veya iptal edebilirsiniz.')}</p>
    <Button onClick={onCancel}>{t('Kapat')}</Button>
  </div>
  if (step === 'success' && createdId) {
    const request = workflowService
      .getState()
      .requests.find((r) => r.id === createdId)
    const total = request ? requestTotal(request) : null
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
        <div className="flex size-11 items-center justify-center rounded-full bg-[rgba(16,185,129,0.12)] text-(--approved)">
          <Check size={22} strokeWidth={1.5} aria-hidden="true" />
        </div>
        <div>
          <p className="text-base font-semibold text-(--fg-1)">
            {correcting?'Düzeltmeniz kaydedildi':t('Talebiniz oluşturuldu')}
          </p>
          <p className="mt-1 flex items-baseline justify-center gap-2 text-[13px] text-(--fg-2)">
            <span>{request ? requestTitle(request) : ''}</span>
            {total !== null && (
              <span className="font-medium text-(--fg-1) tabular-nums">
                {formatTryDetail(total)}
              </span>
            )}
          </p>
        </div>
        {request && <StatusBadge status={request.status} />}
        <Button
          variant="primary"
          className="mt-2"
          onClick={() => onCreated(createdId)}
        >
          {t('Talep listesine dön')}
        </Button>
      </div>
    )
  }

  if (!workflow && (step === 'form' || workflows.length === 0)) {
    return (
      <EmptyState icon={ClipboardList} action={<Button onClick={onCancel}>{t('Talep listesine dön')}</Button>}>
        {workflows.length === 0
          ? t('Başlatılabilecek iş akışı yok.')
          : t('Bu sürüm artık yayında değil. Güncel sürümle yeni bir talep başlatın.')}
      </EmptyState>
    )
  }

  if (step === 'pick') {
    return (
      <div className="flex flex-col gap-4 px-6 py-6">
        <div>
          <h2 className="text-base font-semibold text-(--fg-1)">{t('Yeni talep')}</h2>
          <p className="mt-1 text-[13px] text-(--fg-2)">
            {t('Talebinize uygun iş akışını seçin.')}
          </p>
        </div>
        <div role="radiogroup" aria-label={t('İş akışı')} className="flex flex-col gap-2">
          {workflows.map((w) => {
            const selected = w.id === (workflow?.id ?? null)
            return (
              <button
                key={w.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setWorkflowId(w.id)}
                className={`flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
                  selected
                    ? 'border-(--accent) bg-[rgba(99,102,241,0.12)]'
                    : 'border-(--border) bg-(--surface) hover:border-(--fg-4)'
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-(--fg-1)">
                    {w.name}
                  </span>
                  {w.description && (
                    <span className="mt-0.5 block text-xs leading-5 text-(--fg-2)">
                      {w.description}
                    </span>
                  )}
                  <span className="mt-1.5 flex gap-3 text-[11px] text-(--fg-2)">
                    <span>{countLabel(w.nodes.length, 'düğüm')}</span>
                    <span>{countLabel(w.edges.length, 'bağlantı')}</span>
                  </span>
                </span>
                {selected && (
                  <Check
                    size={16}
                    strokeWidth={1.5}
                    className="mt-0.5 flex-none text-(--accent)"
                    aria-hidden="true"
                  />
                )}
              </button>
            )
          })}
        </div>
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>
            {t('Vazgeç')}
          </Button>
          <Button
            variant="primary"
            disabled={!workflow}
            onClick={() => setStep('form')}
          >
            {t('Devam et')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 px-6 py-6">
      <div>
        <h2 ref={formTitle} tabIndex={-1} className="text-base font-semibold text-(--fg-1)">
          {workflow?.name ?? t('Yeni talep')}
        </h2>
        <p className="mt-1 text-[13px] text-(--fg-2)">
          {t('Formu doldurun, talebiniz onay akışına gönderilsin.')}
        </p>
      </div>

      <form noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          handleSubmit()
        }}
      >
        {workflow && blockingWorkflowIssues.length > 0 && (
          <WorkflowValidationNotice
            issues={blockingWorkflowIssues}
            workflow={workflow}
            blocking
          />
        )}
        {workflow && blockingWorkflowIssues.length === 0 && warningWorkflowIssues.length > 0 && (
          <WorkflowValidationNotice
            issues={warningWorkflowIssues}
            workflow={workflow}
            blocking={false}
          />
        )}
        {mail && <p className="break-words rounded-md border border-(--border) p-3 text-sm text-(--fg-2)">
          {t('Doğrulanmamış gönderen')} <bdi>{mail.sender}</bdi>. {t('Talebi oluşturmadan önce içeriği kontrol edin.')}
        </p>}
        {team && !source && !mail && <div className="flex flex-wrap items-center gap-2">
          <Button onClick={()=>draft(true)}>{t('Taslağı kaydet')}</Button>
          <Button variant="ghost" onClick={()=>draft(false)}>{t('Taslağı aç')}</Button>
          <span role="status" className="text-xs text-(--fg-2)">{draftMsg}</span>
        </div>}
        {waiting && !lookupError && <p role="status" className="text-xs text-(--fg-2)">Seçenekler yükleniyor…</p>}
        {lookup && lookupError && <p role="alert">{lookupError} <Button onClick={()=>retry(n=>n+1)}>{t('Tekrar dene')}</Button></p>}
        {lookup && !waiting && <div><Button size="sm" onClick={()=>retry(n=>n+1)}>SQL verilerini yenile</Button></div>}
        {messages && <p className="rounded-lg bg-(--surface) p-3 text-(--fg-2)" role="status">{messages}</p>}
        <FormTabs names={pages.names} current={pages.current} choose={selectTab}/>
        <FormLayout fields={pages.items} errors={errors} validationAttempt={validationAttempt}>
        {field => <>
          <fieldset className="min-w-0" disabled={team && !!actor && !canEdit(field,actor)}>
          <FieldControl upload={team}
            importOptions={field.grid?.some(c=>c.rowFilter) && field.lookupId && workflowId ? async text=>{
              const data=await api('options/'+encodeURIComponent(workflowId),{values:{...JSON.parse(filters),[field.key]:text}})
              return data[field.lookupId!]??[]
            }:undefined}
            key={field.key} locked={!!field.fill} fields={fields} options={field.lookupId ? options[field.lookupId] : undefined}
            field={{...field, required:isRequired(field, fields, values)}}
            value={values[field.key] ?? ''}
            error={errors[field.key]}
            computedValue={
              field.computed && workflow
                ? workflowService.previewComputedFormField(workflow.id, field.key, values)
                : undefined
            }
            onChange={v => updateField(field.key, v)}
          />
          {buttons.filter(b=>b.field.key===field.key).map((job,index)=>
            <Button className="mt-2" key={index} size="sm" disabled={busy || waiting}
              onClick={()=>apply({...inputs},[job])}>{job.event.caption}</Button>)}
          </fieldset>
          {field.parents?.some(key => !values[key]) && (
            <p className="mt-1 text-xs text-(--fg-2)">
              Önce şu alanları seçin — {field.parents.filter(k => !values[k]).map(k => fields.find(f => f.key === k)?.label).join(', ')}
            </p>
          )}
        </>}
        </FormLayout>

        {team&&!source&&!mail&&<div className="space-y-3 rounded-lg border border-(--border) p-3">
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-(--accent)" checked={schedule} onChange={e=>plan(e.target.checked)}/>{t('Zamanlayarak başlat')}</label>
          {schedule&&<><div className="grid gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1">{t('Başlangıç zamanı')}<input className={inputClass()} type="datetime-local" value={startAt} onChange={e=>when(e.target.value)}/></label>
            <label className="grid gap-1">{t('Tekrar')}<select className={inputClass()} value={repeat} onChange={e=>every(Number(e.target.value))}><option value="0">{t('Bir kez')}</option><option value="1">{t('Her gün')}</option><option value="7">{t('Her hafta')}</option></select></label>
          </div><p className="text-xs text-(--fg-2)">{t('Yerel saatinizi girin. Bu sürüm ve form bilgileri kullanılır. Tekrarlar 24 veya 168 saat arayla çalışır.')}</p></>}
        </div>}
        {submitError && (
          <p role="alert" className="text-[13px] text-(--rejected)">
            {submitError}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onCancel}>
            {t('Vazgeç')}
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={busy || waiting || blockingWorkflowIssues.length > 0}
          >
            <Plus size={14} aria-hidden="true" />
            {schedule?t('Planı kaydet'):correcting?t('Düzeltmeyi gönder'):t('Talebi Oluştur')}
          </Button>
        </div>
      </form>
    </div>
  )
}

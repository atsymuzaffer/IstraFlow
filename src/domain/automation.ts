import type { Edge, FormField, FormValues, WorkflowNode, WorkflowSnapshot } from './types.ts'
import { rowsOf } from './grid.ts'

export interface ReviewAction {
  labelEn?: string
  code: string
  label: string
  reason: boolean
  requiredRole?: string
  required: string[]
}
export interface Branch {
  name: string
  workflowId: string
  wait: boolean
  bindings: { source: string; target: string }[]
}
export type DataType = 'number' | 'text' | 'date' | 'boolean' | 'table'
export type Variable = string | number | boolean | Record<string, string>[]
export const exceptions = {
  rejected: 'Ret',
  cancelled: 'İptal',
  failed: 'Hata',
  timeout: 'Süre aşımı',
}
export type ExceptionKey = keyof typeof exceptions
export const exceptionKeys = Object.keys(exceptions) as ExceptionKey[]
export type Automation =
  | { kind: 'http'; operation?: 'purchaseOrder'; endpoint:string; fields:string[]; error?:string }
  | { kind: 'fork'; branches: Branch[]; timeout?: number; review?: Partial<Record<ExceptionKey, string>> }
  | { kind: 'set'; name: string; source: string; dataType: DataType }
  | {
      kind: 'read'
      name: string
      lookupId: string
      column: string
      dataType: DataType
      empty?: string
      error?: string
    }
  | { kind: 'route'; source: string; routes: { edgeId: string; value: string }[] }

export const automationLabels = {
  fork: 'Bağlı süreç başlat',
  set: 'Değişken ata',
  read: 'SQL verisi oku',
  route: 'Çoklu karar',
  http: 'REST API / Webhook',
}
export const typeLabels = {
  number: 'Sayı',
  text: 'Metin',
  date: 'Tarih',
  boolean: 'Evet / hayır',
  table: 'Tablo',
}
export const identifier = /^[a-zA-Z_][a-zA-Z0-9_]{0,47}$/

export function fieldType(f: FormField): DataType {
  switch (f.type) {
    case 'grid':
      return 'table'
    case 'checkbox':
      return 'boolean'
    case 'number':
    case 'date':
      return f.type
    default:
      return 'text'
  }
}

export function convert(value: unknown, type: DataType): Variable {
  const text = String(value ?? '').trim()
  if (type === 'table' && typeof value === 'string') return rowsOf(value)
  if (type === 'boolean') {
    if (['yes', 'true', '1'].includes(text)) return true
    if (['no', 'false', '0'].includes(text)) return false
  }
  if (
    type === 'date' &&
    /^\d{4}-\d\d-\d\d$/.test(text) &&
    Number.isFinite(Date.parse(text)) &&
    new Date(text).toISOString().startsWith(text)
  )
    return text
  if (type === 'text' && text && text.length <= 4096) return text
  if (
    type === 'number' &&
    /^-?\d+(?:[.,]\d+)?$/.test(text) &&
    Number.isFinite(Number(text.replace(',', '.')))
  )
    return Number(text.replace(',', '.'))
  throw new Error('Değişkenin değeri boş veya türü geçersiz.')
}

export function variableSources(graph: WorkflowSnapshot, except: string) {
  return graph.nodes.flatMap((n) => {
    if (n.id === except) return []
    if (n.type === 'form')
      return n.config.fields.map((f) => ({ key: 'field:' + f.key, label: f.label, type: fieldType(f) }))
    if (n.type === 'approval' && n.config.actions?.length)
      return [{ key: 'action:' + n.id, label: 'Karar / ' + n.label, type: 'text' as DataType }]
    if (n.type === 'automation' && (n.config.kind === 'set' || n.config.kind === 'read'))
      return [{ key: 'var:' + n.id, label: 'Değişken / ' + n.config.name, type: n.config.dataType }]
    return []
  })
}

export function sourceValue(
  key: string,
  form: FormValues,
  fields: FormField[],
  variables: Record<string, Variable> = {},
) {
  if (fields.some((f) => 'field:' + f.key === key && f.type === 'checkbox'))
    return form[key.slice(6)] === 'yes'

  const record = key.startsWith('field:') ? form : variables
  const name = key.startsWith('field:') ? key.slice(6) : key
  return Object.hasOwn(record, name) ? record[name] : undefined
}

export function routeTarget(config: Extract<Automation, { kind: 'route' }>, value: Variable | undefined) {
  if ((value === undefined && !config.source.startsWith('field:')) || Array.isArray(value))
    throw new Error('Karar değeri bulunamadı.')
  const match =
    config.routes.find((r) => r.value !== '' && r.value === String(value ?? '')) ??
    config.routes.find((r) => !r.value)
  if (!match) throw new Error('Varsayılan çıkış bulunamadı.')
  return match.edgeId
}

export function actionIssue(actions: ReviewAction[], fields: FormField[], parallel: boolean) {
  if (!actions.length) return
  if (parallel) return 'Özel işlemler tek rollü onay gerektirir.'
  const codes = new Set(['approve', 'reject', 'return'])
  for (const a of actions) {
    if (!identifier.test(a.code) || codes.has(a.code) || !a.label.trim())
      return 'Her işleme benzersiz kod ve düğme adı verin.'
    if (a.required.some((k) => !fields.some((f) => f.key === k)))
      return 'İşlem için zorunlu alanları kontrol edin.'
    codes.add(a.code)
  }
}

export const orderFields = ['product', 'quantity', 'unitPrice']

export function automationIssue(
  node: Extract<WorkflowNode, { type: 'automation' }>,
  graph: WorkflowSnapshot,
  outs: Edge[],
) {
  const c = node.config
  if (c.kind==='http'){
    if (c.operation === 'purchaseOrder') {
      const inputs = graph.edges.filter(e => e.targetNodeId === node.id)
      const source = graph.nodes.find(n => n.id === inputs[0]?.sourceNodeId)
      const target = graph.nodes.find(n => n.id === outs[0]?.targetNodeId)
      if (inputs.length !== 1 || source?.type !== 'approval' || target?.type !== 'end' || c.error)
        return 'ERP siparişini doğrudan onay ve bitiş arasına yerleştirin.'
      const fields = graph.nodes.flatMap(n => n.type === 'form' ? n.config.fields : [])
      if (c.fields.length !== orderFields.length || orderFields.some(key =>
        !c.fields.includes(key) || !fields.some(f => f.key === key && f.required &&
          f.type === (key === 'product' ? 'text' : 'number'))))
        return 'ERP için zorunlu ürün (product), adet (quantity) ve birim fiyat (unitPrice) alanlarını ekleyin.'
    }
    if (!c.endpoint || new Set(c.fields).size!==c.fields.length ||
      c.fields.some(key=>!graph.nodes.some(n=>n.type==='form'&&n.config.fields.some(f=>f.key===key))))return 'Hedefi ve gönderilecek alanları kontrol edin.'
    if (outs.length!==1+Number(!!c.error) || (c.error&&!outs.some(e=>e.id===c.error)))return 'Başarı için bir çıkış ve isteğe bağlı ayrı bir hata yolu bağlayın.'
    return
  }
  if (c.kind === 'route') {
    const src = variableSources(graph, node.id).find((s) => s.key === c.source)
    if (!src || src.type === 'table') return 'Karar için alan, değişken veya işlem seçin.'
    if (
      outs.length < 2 ||
      c.routes.length !== outs.length ||
      !outs.every((e) => c.routes.some((r) => r.edgeId === e.id)) ||
      c.routes.filter((r) => r.value === '').length !== 1 ||
      new Set(c.routes.map((r) => r.value)).size !== outs.length
    )
      return 'En az iki çıkış bağlayın. Tek bir varsayılan yol bırakın ve farklı değerler girin.'
    if (c.source.startsWith('action:')) {
      const decision = graph.nodes.find((n) => 'action:' + n.id === c.source)
      if (
        decision?.type !== 'approval' ||
        c.routes.some(
          (r) =>
            r.value && r.value !== 'approve' && !decision.config.actions?.some((a) => a.code === r.value),
        )
      )
        return 'Çıkışlarda yalnızca bu onay adımının güncel işlemlerini seçin.'
    }
    for (const r of c.routes)
      if (r.value && src.type !== 'text') {
        try {
          if (String(convert(r.value, src.type)) !== r.value) return 'Karar değerinin biçimini kontrol edin.'
        } catch {
          return 'Karar değeri seçilen türle uyuşmuyor.'
        }
      }
    return
  }
  if (c.kind === 'read' || c.kind === 'set') {
    if (
      !identifier.test(c.name) ||
      graph.nodes.some(
        (n) =>
          n.id !== node.id &&
          n.type === 'automation' &&
          (n.config.kind === 'read' || n.config.kind === 'set') &&
          n.config.name === c.name,
      )
    )
      return 'Benzersiz bir değişken adı girin. Harf, rakam ve alt çizgi kullanın.'
    if (c.kind === 'read') {
      if (
        !c.lookupId ||
        !c.column ||
        (c.column === '$count' && c.dataType !== 'number') ||
        (c.column === '$rows') !== (c.dataType === 'table')
      )
        return 'SQL listesi, sonuç sütunu ve türünü kontrol edin.'
      const exits = [...new Set([c.empty, c.error].filter(Boolean))]
      if (exits.some((id) => !outs.some((e) => e.id === id)) || outs.length !== 1 + exits.length)
        return 'Başarı için tek çıkış ayırın. Ek çıkışları boş sonuç veya hata için seçin.'
      return
    }
    if (
      !variableSources(graph, node.id).some(
        (s) => s.key === c.source && s.key.startsWith('field:') && s.type === c.dataType,
      )
    )
      return 'Değişken için uyumlu bir form alanı seçin.'
  }
  if (c.kind === 'fork') {
    if (
      !c.branches.length ||
      new Set(c.branches.map((b) => b.name.trim())).size !== c.branches.length ||
      c.branches.some((b) => !b.workflowId || !b.name.trim())
    )
      return 'Her kol için ayrı bir ad ve süreç seçin.'
    const review = new Set(Object.values(c.review ?? {}).filter(Boolean))
    if (review.size && (!c.branches.some((b) => b.wait) || (c.review?.timeout && !c.timeout)))
      return 'İnceleme yolları için beklenen bir kol ve süre aşımı yolu için bir bekleme süresi tanımlayın.'
    if (
      outs.length !== 1 + review.size ||
      [...review].some((id) => {
        const edge = outs.find((e) => e.id === id)
        return !edge || !graph.nodes.some((n) => n.id === edge.targetNodeId && n.type === 'approval')
      })
    )
      return 'Başarı için bir çıkış bırakın. Sorunları incelemek için ayrı onay adımları bağlayın.'
    return
  }
  if (outs.length !== 1) return 'Süreç işlemi için tek çıkış bağlayın.'
}

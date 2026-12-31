import { checkFiles } from './formFiles.ts'
import { privateCapture } from '../src/domain/capture.ts'
import { alignDraft, pasteStep, rememberEdit, restoreEdit } from './draftEdits.ts'
import { closeMail, pendingMail } from './incoming.ts'
import { prepareValues, requestFor } from './formAccess.ts'
import { visibleFields, canEdit } from '../src/domain/formAccess.ts'
import { insertSubprocess } from '../src/domain/subprocess.ts'
import { digest } from './auth.ts'
import { randomUUID } from 'node:crypto'
import { checkGrid, columnTypes, gridLimit, rowsOf } from '../src/domain/grid.ts'
import { linkAutomation } from './processes.ts'
import { linkLookups } from './lookup.ts'
import { plan } from './mutation.ts'
import { permitted, hasRole, inAudience, canStartProcess } from '../src/domain/access.ts'
import { checkResubmission, updateRequest } from './requests.ts'
import type { LookupOption } from '../src/domain/lookup.ts'
import { fillForms } from '../src/domain/lookup.ts'
import { widgets } from '../src/domain/widgets.ts'
import { FIELD_TYPES, fieldVisible } from '../src/domain/fields.ts'
import { createProcess, findWorkflow, manageWorkflow } from './workflows.ts'
import { z } from 'zod'
import type { DatabaseSync } from 'node:sqlite'
import { createWorkflowService } from '../src/domain/service.ts'
import { lastExecutionEventId, formFieldsOf, listPendingApprovals, restartAfterCorrection } from '../src/domain/engine.ts'
import type { AppState, Persona } from '../src/domain/types.ts'
import { Problem, readWorkspace, transaction, writeWorkspace } from './database.ts'

const id = z.string().min(1).max(128)
const position = z.object({ x: z.number(), y: z.number() })
const label = z.string().max(200)
const key = id.refine(value => !(value.trim() in Object.prototype) && value.trim() !== 'prototype')
const fieldCondition = z.object({key, operator:z.enum(['eq','neq','gt','gte','lt','lte']).optional(),value:label})
const access = {
  viewRoles:z.array(id).min(1).max(64).optional(),
  editRoles:z.array(id).max(64).optional(),
}
const captionEn=z.string().trim().max(48).optional()
const field = z.object({
  labelEn:label.trim().optional(), helpEn:z.string().trim().max(300).optional(), placeholderEn:label.trim().optional(),
  ...access,
  events:z.array(z.object({
    when:z.enum(['open','change','button','submit']),
    action:z.enum(['message','clear','load','block']),
    condition:fieldCondition.optional(),source:key.optional(),message:label.optional(),caption:label.optional(),captionEn,
  })).max(8).optional(),
  tools:z.object({
    add:z.boolean().optional(),copy:z.boolean().optional(),delete:z.boolean().optional(),
    import:z.boolean().optional(),export:z.boolean().optional(),
  }).optional(),
  key:key.refine(k=>!['_requestId','_ownerId'].includes(k.trim())), label, required: z.boolean(), type: z.enum(FIELD_TYPES),
  grid: z.array(z.object({
    children:z.array(z.strictObject({
      key, labelEn:label.trim().optional(), label:label.trim().min(1), type:z.enum(['text','number','date','checkbox','select','formula']),
      width:z.enum(['compact','normal','wide']).optional(), required:z.boolean().optional(),
      sum:z.boolean().optional(), choices:z.array(label).max(100).optional(), formula:z.string().max(160).optional(),
    })).min(1).max(20).optional(),
    ...access,
    width:z.enum(['compact','normal','wide']).optional(),
    check:z.object({
      operator:z.enum(['gt','gte','lt','lte']),other:key.optional(),limit:label.optional(),
      effect:z.enum(['warn','block','require']),reason:key.optional(),message:label,
    }).optional(),
    key, labelEn:label.trim().optional(), label:label.trim().min(1), type:z.enum(columnTypes), required:z.boolean().optional(), review:z.boolean().optional(),
    rowFilter:z.object({key,column:id}).optional(),
    sum:z.boolean().optional(), choices:z.array(label).max(100).optional(), formula:z.string().max(160).optional(), bind:id.optional(),
  })).min(1).max(20).optional(),
  tab: z.string().trim().max(60).optional(), fill:z.object({ from:key, column:id }).optional(),
  mask:z.string().min(1).max(48).optional(), dateFrom:key.optional(),
  tabletSpan:z.int().min(3).max(12).optional(), phoneSpan:z.union([z.literal(6), z.literal(12)]).optional(),
  framed:z.boolean().optional(), widget:z.enum(widgets).optional(),
  span:z.int().min(3).max(12).optional(), newRow:z.boolean().optional(),
  help:z.string().trim().max(300).optional(), placeholder:label.optional(), requiredIf:fieldCondition.optional(),
  section:label.optional(), half:z.boolean().optional(), money:z.boolean().optional(),
  requiredAbove: z.object({ key, threshold: z.number().nonnegative() }).optional(),
  visibleIf:fieldCondition.optional(), reviewIf:fieldCondition.optional(),
  choices: z.array(z.string().max(160)).max(100).optional(), lookupId: id.optional(),
  computed: z.discriminatedUnion('op', [
    z.object({ op:z.literal('formula'), expression:z.string().trim().min(1).max(160) }),
    z.object({ op: z.literal('multiply'), operands: z.tuple([key, key]) }),
    z.object({ op: z.literal('sumLines'), operands: z.tuple([key]), column:key.optional() }),
  ]).optional(),
})
const scalar = z.union([z.string().max(4096), z.number()])
const formValue = z.union([z.string().max(gridLimit),z.number()])
const predicate = z.object({ field: key, operator: z.enum(['eq','neq','gt','gte','lt','lte','contains']), value: scalar })
const graph = { workflowId: id }
const node = { ...graph, nodeId: id }
const config = { ...node, label }
const dataType=z.enum(['text','number','date','boolean','table'])
const code=z.string().trim().min(1).max(48)
const automation=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('http'), operation:z.literal('purchaseOrder').optional(), endpoint:code, fields:z.array(key).max(40),error:id.optional()}),
  z.object({kind:z.literal('fork'),
    review:z.object({rejected:id.optional(),cancelled:id.optional(),failed:id.optional(),timeout:id.optional()}).optional(),
    timeout:z.int().min(1).max(8760).optional(),branches:z.array(z.object({
    workflowId:id,name:code,wait:z.boolean(),bindings:z.array(z.object({source:id.max(256),target:key})).max(100),
  })).min(1).max(12)}),
  z.object({kind:z.literal('set'),name:code,dataType,source:id.max(256)}),
  z.object({kind:z.literal('read'),name:code,dataType,lookupId:id,column:id,empty:id.optional(),error:id.optional()}),
  z.object({kind:z.literal('route'),source:id.max(256),routes:z.array(z.object({edgeId:id,value:label.trim()})).max(32)}),
])
const decision = { edits: z.record(key, formValue).optional(), executionId: id, comment: z.string().max(2000).optional() }
export const command = z.discriminatedUnion('action', [
  z.object({ action:z.literal('printLayout'),...graph,layout:z.strictObject({
    title:z.string().trim().min(1).max(100),
    blocks:z.array(z.strictObject({
      kind:z.enum(['heading','text','field','line','meta']),value:z.string().max(600),half:z.boolean()
    })).min(1).max(60)
  }) }),
  z.object({ action:z.literal('audience'),...graph,folder:z.string().trim().max(80).optional(),roles:z.array(id).max(32),
    branch:z.string().trim().max(80),department:z.string().trim().max(80) }),
  z.object({ action: z.literal('createProcess'), name: z.string().trim().min(1).max(80),
    template: z.enum(['general', 'maintenance', 'leave', 'support', 'expense', 'order', 'blank']), description: z.string().trim().max(300).optional() }),
  z.object({ action: z.enum(['copy','version','publish','archive']), ...graph, name: z.string().trim().min(1).max(80).optional() }),
  z.object({ action: z.literal('delegate'), requestId: id, login: z.string().trim().toLowerCase().max(96) }),
  z.object({ action: z.literal('attach'), requestId: id, name: z.string().max(140).regex(/^[\p{L}\p{N} _()-]+\.(pdf|png)$/iu), content: z.base64().max(1398104) }),
  z.object({ action: z.literal('claim'), requestId: id }),
  z.object({ action: z.literal('cancel'), requestId: id }),
  z.object({ action: z.literal('comment'), requestId: id, comment: z.string().trim().min(1).max(2000) }),
  z.object({ action: z.literal('submitRequest'), submissionId:z.uuidv4().optional(), mailId:z.uuidv4().optional(), correctionId:id.optional(), sourceId: id.optional(), ...graph, formData: z.record(key, formValue) }),
  z.object({ action: z.literal('approve'),code:code.optional(),...decision }),
  z.object({ action:z.enum(['reject','returnForCorrection']), ...decision }),
  z.object({ action:z.enum(['alignDraft','undoDraft','redoDraft']), ...graph }),
  z.object({ action:z.literal('pasteStep'), ...node }),
  z.object({ action:z.literal('insertSubprocess'), ...graph, edgeId:id, sourceId:id }),
  z.object({ action: z.literal('addWorkflowNode'), ...graph, position, edgeId:id.optional(),
    type: z.enum(['start', 'end', 'form', 'approval', 'condition','sql','timer','notify','automation']) }),
  z.object({ action: z.literal('moveWorkflowNode'), ...node, position }),
  z.object({ action: z.literal('removeWorkflowNode'), ...node }),
  z.object({ action: z.literal('addWorkflowEdge'), ...graph,
    sourceNodeId: id, targetNodeId: id, label: label.optional() }),
  z.object({ action: z.literal('retargetWorkflowEdge'), ...graph, edgeId: id, targetNodeId: id }),
  z.object({ action: z.literal('removeWorkflowEdge'), ...graph, edgeId: id }),
  z.object({ action: z.literal('configureWorkflowNode'), config: z.discriminatedUnion('type', [
    z.object({ ...config, type: z.enum(['start', 'end']) }),
    z.object({ ...config, type:z.literal('automation'),config:automation }),
    z.object({ ...config, type: z.literal('approval'), role: id,
      approveEn:captionEn,rejectEn:captionEn,returnEn:captionEn,
      actions:z.array(z.object({code,label:code,labelEn:captionEn,requiredRole:id.optional(),reason:z.boolean(),required:z.array(key).max(100)})).max(10).optional(),
      routing:z.enum(['department','branch']).optional(), quorum:z.int().min(2).max(11).optional(),
      firstResponse:z.boolean().optional(), returnLabel:z.string().max(48).optional(),
      approveLabel: z.string().max(48).optional(), rejectLabel: z.string().max(48).optional(),
      editable: z.array(key).max(100).optional(), supervisor: z.boolean().optional(),
      parallel: z.array(id).max(10).optional(), reminder:z.int().min(0).max(525599).optional(), deadline: z.int().min(1).max(8760).optional() }),
    z.object({ ...config, type: z.literal('timer'), minutes:z.int().min(1).max(525600) }),
    z.object({ ...config, type: z.literal('notify'), message:z.string().trim().min(1).max(500) }),
    z.object({ ...config, type: z.literal('sql'), connection:id, each:key.optional(), statement:z.string().trim().min(1).max(4000) }),
    z.object({ ...config, type: z.literal('form'), fields: z.array(field).max(100) }),
    z.object({ ...config, type: z.literal('condition'),
      rule: predicate, group: z.object({ mode: z.enum(['all', 'any']), rules: z.array(predicate).min(1).max(9) }).optional(),
      branches: z.array(z.object({ edgeId: id, label })).max(10) }),
  ]) }),
])
const envelope = z.object({ revision: z.int().nonnegative(), userId: id, lastEventId: id.optional(), command })

// A guarded task action or a unique new form may proceed past unrelated
// writes. This check runs under BEGIN IMMEDIATE and never replaces
// authorization, assignment checks, or the normal command validation.
function versionMatches(input:z.infer<typeof envelope>, revision:number, state:AppState) {
  if(input.revision>revision)return false
  const c=input.command
  if(c.action==='submitRequest' && c.submissionId) {
    return !c.correctionId && !c.sourceId && !input.lastEventId
  }
  if(!input.lastEventId)return input.revision===revision
  const executionId='executionId' in c ? c.executionId :
    'requestId' in c ? state.executions.find(e=>e.requestId===c.requestId)?.id : undefined
  if(!executionId)return false
  return lastExecutionEventId(state,executionId)===input.lastEventId
}

export function visibleState(state: AppState, actor: Persona): AppState {
  const pending = listPendingApprovals(state, actor.role, actor.id, actor.roles)
  const allowed = new Set(pending.map(item => item.executionId))
  for (const event of state.historyEvents) {
    if (event.actorId === actor.id && ['submitted','approved','rejected','returned'].includes(event.type)) allowed.add(event.executionId)
  }
  const canSeeTargets = permitted(actor, 'write') && permitted(actor, 'sources') && permitted(actor, 'design')
  const redact = <T extends import('../src/domain/types.ts').WorkflowSnapshot>(graph: T): T => ({
    ...graph,
    nodes: graph.nodes.map((n) => {
      if (n.type === 'sql' && !permitted(actor, 'write')) return { ...n, config: { connection: '', statement: '' } }
      if (n.type === 'automation' && n.config.kind === 'http' && !canSeeTargets)
        return { ...n, config: { ...n.config, endpoint: 'service', fields: [] } }
      return n
    }),
  })
  const requests = new Map<string, (typeof state.requests)[number]>()
  const records = new Map(state.requests.map(r=>[r.id,r]))
  const visibleKeys = new Map<string, Set<string>>()
  const executions = state.executions.filter(e => allowed.has(e.id)).map(e=>{
    const snapshot = redact(e.workflowSnapshot)
    const safe={...e}
    delete safe.variables
    if (safe.coverage && !permitted(actor, 'accounts')) {
      if (safe.coverage.ends <= Date.now()) safe.delegateId = safe.coverage.person
      delete safe.coverage
    }
    if(safe.parent && !allowed.has(safe.parent.executionId))delete safe.parent
    const request = records.get(e.requestId)
    const fields = formFieldsOf(snapshot)
    if (!fields.some(f=>f.viewRoles || f.editRoles || f.grid?.some(c=>c.viewRoles || c.editRoles))) {
      if (request) requests.set(request.id,request)
      return {...safe,workflowSnapshot:snapshot}
    }
    const shown = visibleFields(fields,actor)
    const byKey = new Map(shown.map(f=>[f.key,f]))
    visibleKeys.set(e.id,new Set(byKey.keys()))
    if (request) requests.set(request.id,requestFor(request,fields,shown))
    const nodes = snapshot.nodes.map(n=>{
      if (n.type==='form') return {...n,config:{fields:n.config.fields.flatMap(f=>byKey.get(f.key)??[])}}
      if (n.type==='approval') return {...n,config:{...n.config,editable:n.config.editable?.filter(key=>{
        const f=byKey.get(key)
        return f && canEdit(f,actor)
      })}}
      return n
    })
    return {...safe,workflowSnapshot:{...snapshot,nodes}}
  })
  const included = new Set(executions.map(e=>e.workflowId))
  return {
    ...state,
    workflows: permitted(actor, 'design') ? state.workflows.map(redact)
      : state.workflows.filter(w => canStartProcess(actor, w) || included.has(w.id)).map(redact),
    roles: state.roles.filter(r => r.name !== 'Requester'),
    personas: [actor], executions,
    requests: state.requests.flatMap(r => requests.get(r.id)??[]),
    historyEvents: state.historyEvents.filter(e => allowed.has(e.executionId)).map(e=>{
      const keys=visibleKeys.get(e.executionId)
      if(!keys || !Array.isArray(e.data?.changed)) return e
      return {...e,data:{...e.data,changed:e.data.changed.filter(k=>keys.has(k))}}
    }),
  }
}

function requireAccess(allowed: boolean) {
  if (!allowed) throw new Problem(403, 'Bu işlem için yetkiniz yok.')
}

type Options = Map<string, LookupOption[]>

function execute(db: DatabaseSync, state: AppState, actor: Persona, input: z.infer<typeof command>, options: Options, scheduled=false) {
  const service = createWorkflowService(null, state)
  const action = input.action
  let result
  let target
  if ('requestId' in input) return updateRequest(db, state, actor, input)
  if (input.action === 'submitRequest') {
    requireAccess(hasRole(actor, 'Requester'))
    if (input.mailId) {
      requireAccess(input.mailId === input.submissionId && !input.correctionId && !input.sourceId)
      const mail = pendingMail(db,actor,input.mailId)[0]
      requireAccess(mail.workflow === input.workflowId)
    }
    const correction=state.requests.find(r=>r.id===input.correctionId && r.workflowId===input.workflowId && r.ownerId===actor.id)
    const execution=state.executions.find(e=>e.requestId===correction?.id && e.returned && e.status==='running')
    const workflow = state.workflows.find(w => w.id === input.workflowId)
    if (!workflow) throw new Problem(403, 'Bu işlem için yetkiniz yok.')
    if (input.correctionId) {
      // Corrections use their original version even after a new one is published.
      requireAccess(!!execution && !input.sourceId && inAudience(actor, workflow))
    } else {
      requireAccess(canStartProcess(actor, workflow))
    }
    if (input.sourceId) checkResubmission(state, actor, input.sourceId, workflow)
    const fields = formFieldsOf(workflow)
    prepareValues(workflow,actor,input.formData,correction?.formData)
    checkFiles(db,actor,workflow,input.formData,correction?.formData)
    const derived = fillForms(fields, input.formData, Object.fromEntries(options))
    for(const field of fields){
      if(field.type!=='grid' || field.tools?.add!==false || !fieldVisible(field,input.formData))continue
      const key=field.grid?.find(c=>c.type==='lookup')
      const ids=rowsOf(String(input.formData[field.key]??'')).map(row=>key && row[key.key])
      const allowed=options.get(field.lookupId??'')??[]
      if(!key || key.rowFilter || new Set(ids).size!==ids.length || ids.some(v=>!v || !allowed.some(o=>o.value===v)) ||
         (field.tools.delete===false && ids.length!==allowed.length)) {
        throw new Problem(422,field.label+' için SQL listesindeki satırları kullanın.')
      }
    }
    for (const field of fields) {
      if (field.type==='grid' && fieldVisible(field,input.formData) && input.formData[field.key]) {
        input.formData[field.key]=checkGrid(field.grid??[],String(input.formData[field.key]), options.get(field.lookupId??'')??[])
      }
      if (!field.fill) continue
      const supplied = input.formData[field.key]
      if (supplied !== undefined && String(supplied).trim() !== String(derived[field.key] ?? '')) {
        throw new Problem(422, field.label + ' kaynaktaki değerle eşleşmiyor. Seçenekleri yenileyin.')
      }
      input.formData[field.key] = derived[field.key] ?? ''
    }
    const labels: Record<string, string> = {}
    for (const field of formFieldsOf(workflow)) {
      if (field.type !== 'lookup' || !fieldVisible(field, input.formData)) continue
      const value = String(input.formData[field.key] ?? '').trim()
      if (!value && !field.required) continue
      const match = options.get(field.lookupId ?? '')?.find(o => o.value === value)
      if (!match) throw new Problem(422, 'Seçilen kayıt artık geçerli değil. Formu yeniden açın.')
      labels[field.key] = match.label
    }
    if (correction && execution) {
      restartAfterCorrection(state,execution,correction,actor,input.formData)
      correction.lookupLabels=labels
      const title=formFieldsOf(workflow).find(f=>f.type==='text' && !privateCapture(f) && correction.formData[f.key])
      correction.title=title?String(correction.formData[title.key]):workflow.name
      return {state,result:correction,target:correction.id,action:'corrected'}
    }
    if (!input.sourceId && !scheduled) db.prepare('DELETE FROM drafts WHERE user_id=? AND workflow=?').run(actor.id, workflow.id)
    result = service.submitRequest({ ...input, actor })
    const created = result
    result.lookupLabels = labels
    const titleField = formFieldsOf(workflow).find(f => f.type === 'text' && !privateCapture(f) && created.formData[f.key])
    result.title = titleField ? String(result.formData[titleField.key]) : workflow.name
    result.ownerId = actor.id
    result.sourceId = input.sourceId
    target = result.id
  } else if ('executionId' in input) {
    requireAccess(listPendingApprovals(state, actor.role, actor.id, actor.roles).some(p => p.executionId === input.executionId))
    if (input.action==='returnForCorrection') {
      const execution=state.executions.find(e=>e.id===input.executionId)!
      const node=execution.workflowSnapshot.nodes.find(n=>n.id===execution.currentNodeId)
      const history=state.historyEvents.filter(e=>e.executionId===execution.id)
      requireAccess(node?.type==='approval' && !!node.config.returnLabel)
      if (!input.comment?.trim()) throw new Problem(422,'İade gerekçesi zorunludur.')
      if (state.executions.some(child=>child.parent?.executionId===execution.id)) throw new Problem(422,'Bağlı iş başlatıldıktan sonra başvuru iade edilemez.')
      if(db.prepare('SELECT 1 FROM deliveries WHERE execution=?').get(execution.id))throw new Problem(422,'HTTP işlemi başlatılmış talep iade edilemez.')
      if (history.some(h=>h.type==='sql-written')) throw new Problem(422,'SQL işlemi yapılmış başvuru iade edilemez.')
      execution.returned=true
      execution.updatedAt=new Date().toISOString()
      state.historyEvents.push({id:randomUUID(),executionId:execution.id,nodeId:node?.id,type:'returned',actorId:actor.id,
        actor:actor.name,seq:history.length+1,at:execution.updatedAt,data:{comment:input.comment.trim()}})
      return {state,result:undefined,target:execution.id,action}
    }
    if(input.action==='approve' && input.edits) {
      const exec=state.executions.find(e=>e.id===input.executionId)!
      const record=state.requests.find(r=>r.id===exec.requestId)!
      prepareValues(exec.workflowSnapshot,actor,input.edits,record.formData,true)
      checkFiles(db,actor,exec.workflowSnapshot,input.edits,record.formData)
    }
    result = service[input.action]({ ...input, actor })
    target = result.id
  } else {
    requireAccess(permitted(actor, 'design'))
    if (input.action === 'publish' || input.action === 'archive') requireAccess(permitted(actor, 'publish'))
    if (input.action === 'createProcess') {
      const result = createProcess(state, input)
      return { state, result, target: result.id, action }
    }
    target = 'config' in input ? input.config.workflowId : input.workflowId
    const workflow = findWorkflow(state, target)
    if (workflow.nodes.some(n=>n.type==='automation' && n.config.kind==='read') ||
        (input.action==='configureWorkflowNode' && input.config.type==='automation' && input.config.config.kind==='read'))
      requireAccess(permitted(actor,'sources'))
    if (workflow.nodes.some(n=>n.type==='sql'||(n.type==='automation'&&n.config.kind==='http')) ||
        (input.action==='configureWorkflowNode' && input.config.type==='automation' && input.config.config.kind==='http') ||
        (input.action==='addWorkflowNode' && input.type==='sql') ||
        (input.action==='configureWorkflowNode' && input.config.type==='sql')) requireAccess(permitted(actor,'write') && permitted(actor,'sources'))
    if (input.action === 'configureWorkflowNode' && input.config.type==='sql') plan(input.config, workflow)
    if(input.action==='printLayout'||input.action==='publish'){
      const layout=input.action==='printLayout'?input.layout:workflow.printLayout
      const keys=new Set(formFieldsOf(workflow).map(f=>f.key))
      if(layout?.blocks.some(b=>b.kind==='field'&&!keys.has(b.value)))
        throw new Problem(422,'Belge tasarımından silinen alanları kaldırın.')
      if(layout?.blocks.some(b=>(b.kind==='heading'||b.kind==='text')&&!b.value.trim()))
        throw new Problem(422,'Belge başlığı ve metinleri boş bırakılamaz.')
    }
    if (input.action === 'publish') {
      for (const n of workflow.nodes) if (n.type==='sql' || n.type==='timer' || n.type==='notify' || n.type==='automation') {
        if(n.type==='sql') plan(n.config,workflow)
        const stack = [n.id]
        const seen = new Set<string>()
        while (stack.length) {
          const current = stack.pop()!
          if (seen.has(current)) continue
          seen.add(current)
          for (const edge of workflow.edges.filter(e=>e.sourceNodeId===current)) {
            if (edge.targetNodeId===n.id) throw new Problem(422,n.label+' düğümü bir döngüye bağlanamaz.')
            stack.push(edge.targetNodeId)
          }
        }
      }
      linkLookups(db,workflow)
      linkAutomation(db,state,workflow)
    }
    switch (input.action) {
      case 'copy': case 'version': case 'archive': case 'publish': {
        const result = manageWorkflow(state, workflow, input.action, input.name)
        return { state, result, target: result.id, action }
      }
    }
    requireAccess(workflow.lifecycle === 'draft')
    if (input.action==='printLayout'){
      workflow.printLayout=input.layout
      return {state,result:workflow,target,action}
    }
    if (input.action==='undoDraft' || input.action==='redoDraft'){
      state.workflows[state.workflows.indexOf(workflow)]=restoreEdit(db,actor,workflow,input.action==='redoDraft')
      return {state,result:undefined,target,action}
    }
    if(input.action==='alignDraft' || input.action==='pasteStep'){
      if(input.action==='alignDraft')alignDraft(workflow)
      const id=input.action==='pasteStep'?pasteStep(workflow,input.nodeId):workflow.id
      return {state,result:{id},target,action}
    }
    if (input.action==='insertSubprocess') {
      const source = findWorkflow(state, input.sourceId)
      const next = insertSubprocess(workflow, input.edgeId, source, randomUUID)
      const count = next.nodes.length - workflow.nodes.length
      Object.assign(workflow, next)
      return { state, result:{id:target,count}, target, action }
    }
    if (input.action==='audience') {
      const {roles,branch,department}=input
      if (roles.some(name=>!state.roles.some(r=>r.name===name && name!=='Requester'))) throw new Problem(422,'Rol bulunamadı.')
      workflow.audience={roles,branch,department}
      workflow.folder=input.folder||undefined
      return {state,result:workflow,target,action}
    }
    switch (input.action) {
      case 'configureWorkflowNode': result = service.configureWorkflowNode(input.config); break
      case 'moveWorkflowNode': result = service.moveWorkflowNode(input); break
      case 'removeWorkflowNode': service.removeWorkflowNode(input); break
      case 'addWorkflowNode': result = service.addWorkflowNode(input); break
      case 'addWorkflowEdge': result = service.addWorkflowEdge(input); break
      case 'retargetWorkflowEdge': result = service.retargetWorkflowEdge(input); break
      case 'removeWorkflowEdge': service.removeWorkflowEdge(input); break
    }
  }
  const next = service.getState()
  for (const event of next.historyEvents.slice(state.historyEvents.length)) {
    if (event.type === 'submitted' || event.type === 'approved' || event.type === 'rejected') {
      event.actorId = actor.id
    }
  }
  return { state: next, result, action, target }
}

function checkSubmission(db:DatabaseSync,actor:Persona,c:z.infer<typeof command>){
  if(c.action!=='submitRequest' || !c.submissionId)return
  requireAccess(hasRole(actor,'Requester'))
  const key=c.submissionId
  const fingerprint=digest(JSON.stringify([c.workflowId,Object.keys(c.formData).sort().map(k=>[k,c.formData[k]])]))
  const existing=db.prepare('SELECT fingerprint,request_id FROM submissions WHERE user_id=? AND key=?').get(actor.id,key)
  if(existing && existing.fingerprint!==fingerprint) {
    throw new Problem(409,'Bu form daha önce kaydedildi. Yeni bir talep için yeni form açın.')
  }
  return {key,fingerprint,requestId:existing?String(existing.request_id):undefined}
}

function repeatSubmission(revision:number,state:AppState,actor:Persona,requestId:string){
  const result=state.requests.find(r=>r.id===requestId && r.ownerId===actor.id)
  if(!result)throw new Problem(409,'Önceki başvuru bulunamadı. Talep listenizi kontrol edin.')
  return {revision,state,result,replayed:true,drive:undefined}
}

// Resolve retries before contacting any external data source. The transaction
// also checks for a receipt because two first attempts can overlap SQL reads.
export function findReplay(db:DatabaseSync,actor:Persona,body:unknown,view:()=>{revision:number;state:AppState}){
  const parsed=envelope.safeParse(body)
  if(!parsed.success)return
  const input=parsed.data
  requireAccess(input.userId===actor.id)
  const previous=checkSubmission(db,actor,input.command)
  if(!previous?.requestId)return
  const {revision,state}=view()
  if(!versionMatches(input,revision,state))throw new Problem(409,'Başvuru bilgilerini kontrol edin.')
  return repeatSubmission(revision,state,actor,previous.requestId)
}

export function validateScheduled(db:DatabaseSync,state:AppState,actor:Persona,workflowId:string,formData:unknown, options:Options) {
 const input=command.safeParse({action:'submitRequest',workflowId,formData})
 if(!input.success)throw new Problem(400,'Geçersiz form değerleri.')
 try{execute(db,state,actor,input.data,options,true)}catch(e){
  if(e instanceof Problem)throw e
  throw new Problem(422,'Form değerlerini kontrol edin.')
 }
}

export function dispatch(db: DatabaseSync, actor: Persona, body: unknown, options: Options = new Map(), scheduled?: (id:string)=>void) {
  const parsed = envelope.safeParse(body)
  if (!parsed.success) throw new Problem(400, 'Geçersiz işlem veya alan değeri.')
  const input = parsed.data
  requireAccess(input.userId === actor.id)
  return transaction(db, () => {
    const { revision, state } = readWorkspace(db)
    if (!versionMatches(input,revision,state)) {
      throw new Problem(409, 'Veriler değişti. Güncel durumu kontrol edip tekrar deneyin.')
    }
    const submission=checkSubmission(db,actor,input.command)
    if(submission?.requestId)return repeatSubmission(revision,visibleState(state,actor),actor,submission.requestId)
    const c=input.command
    const graphId='config' in c ? c.config.workflowId : 'workflowId' in c && c.action!=='submitRequest' ? c.workflowId : undefined
    const original=graphId && state.workflows.find(w=>w.id===graphId)
    const before=original && original.lifecycle==='draft' ? JSON.stringify(original) : undefined
    let change
    try {
      change = execute(db, state, actor, input.command, options,!!scheduled)
      if(scheduled)scheduled(String(change.target))
    } catch (error) {
      if (error instanceof Problem) throw error
      throw new Problem(422, error instanceof Error ? error.message : 'İşlem geçersiz.')
    }
    if(before && graphId && c.action!=='undoDraft' && c.action!=='redoDraft'){
      rememberEdit(db,actor,revision+1,before,findWorkflow(change.state,graphId))
    }
    if(c.action==='submitRequest' && c.mailId) closeMail(db,actor,c.mailId,change.target)
    if(submission){
      db.prepare('INSERT INTO submissions VALUES (?,?,?,?)').run(actor.id,submission.key,submission.fingerprint,change.target)
    }
    writeWorkspace(db, actor, change.action, change.target, revision + 1, change.state)
    const view = visibleState(change.state,actor)
    const decision = input.command.action==='approve' || input.command.action==='reject'
    const result = decision
      ? view.executions.find(e=>e.id===change.target)
      : input.command.action==='submitRequest' || 'requestId' in input.command
        ? view.requests.find(r=>r.id===change.target) : change.result
    // Decide from the committed graph. Reviewers may not see the parent.
    // Ordinary completions and independent children need no worker reload.
    const changed = decision ? change.state.executions.find(e=>e.id===change.target)
      : input.command.action==='submitRequest' || input.command.action==='cancel'
        ? change.state.executions.find(e=>e.requestId===change.target) : undefined
    const advance = changed?.status==='running'
      ? changed.workflowSnapshot.nodes.some(n=>n.id===changed.currentNodeId && (n.type==='sql' || n.type==='automation'))
      : changed?.parent?.wait
    const drive = changed && advance ? {id:changed.id, requestId:changed.requestId} : undefined
    return { revision: revision + 1, state: view, result, replayed:false, drive }
  })
}

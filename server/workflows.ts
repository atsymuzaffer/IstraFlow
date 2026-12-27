import { orderColumns } from '../src/domain/grid.ts'
import { randomUUID } from 'node:crypto'
import { validateWorkflow } from '../src/domain/engine.ts'
import type { AppState, Workflow } from '../src/domain/types.ts'
import { Problem } from './database.ts'

export function isActive(workflow: Workflow) {
  return !workflow.lifecycle || workflow.lifecycle === 'active'
}

export function findWorkflow(state: AppState, id: string) {
  const workflow = state.workflows.find(w => w.id === id)
  if (!workflow) throw new Problem(404, 'Akış bulunamadı.')
  return workflow
}

export function manageWorkflow(state: AppState, workflow: Workflow,
  operation: 'copy' | 'version' | 'publish' | 'archive', name?: string) {
  const family = workflow.familyId ?? workflow.id
  const related = state.workflows.filter(w => (w.familyId ?? w.id) === family)
  if (operation === 'copy' || operation === 'version') {
    const copy = operation === 'copy'
    if (copy && !name) throw new Problem(400, 'Akış adı girin.')
    if (copy && state.workflows.some(w => w.name.toLocaleLowerCase('tr') === name?.toLocaleLowerCase('tr'))) {
      throw new Problem(422, 'Bu akış adı kullanılıyor.')
    }
    if (!copy && related.some(w => w.lifecycle === 'draft')) {
      throw new Problem(422, 'Bu akışın açık bir taslağı var.')
    }
    const id = randomUUID()
    const draft: Workflow = {
      ...structuredClone(workflow), id, name: copy ? name! : workflow.name,
      createdAt: new Date().toISOString(), familyId: copy ? id : family, lifecycle: 'draft',
      version: copy ? 1 : Math.max(...related.map(w => w.version ?? 1)) + 1,
    }
    state.workflows.push(draft)
    return draft
  }
  if (operation === 'archive') {
    workflow.lifecycle = 'archived'
    return workflow
  }
  if (workflow.lifecycle !== 'draft') throw new Problem(422, 'Yalnızca taslaklar yayımlanabilir.')
  const issues = validateWorkflow(workflow, state.roles.filter(r => r.name !== 'Requester'))
  const blocker = issues.find(issue => issue.severity === 'error')
  if (blocker) throw new Problem(422, blocker.message)
  for (const previous of related) {
    if (isActive(previous)) previous.lifecycle = 'archived'
  }
  workflow.lifecycle = 'active'
  return workflow
}

export function createProcess(state: AppState, input: {
  name: string
  description?: string
  template: 'general' | 'maintenance' | 'leave' | 'support' | 'expense' | 'order' | 'blank'
}) {
  const { name, description, template } = input
  if (state.workflows.some(w => w.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))) {
    throw new Problem(422, 'Bu akış adı kullanılıyor.')
  }
  const id = randomUUID()
  const fields: import('../src/domain/types.ts').FormField[] = [
    { key: 'subject', label: 'Konu', type: 'text', required: true },
  ]
  if (template === 'maintenance') fields.push(
    {key:'machine',label:'Makine',type:'select',choices:['Hidrolik pres','CNC tezgâhı'],required:true,
      events:[{when:'open',action:'message',message:'Örnek formda stok elle girilir. Canlı veri için bir SQL listesi bağlayın.'}]},
    {key:'parts',label:'Malzeme ihtiyacı',required:true,type:'grid',
      events:[{when:'change',source:'machine',action:'clear'}],
      grid:[
        {key:'part',label:'Malzeme',type:'text',required:true,width:'wide'},
        {key:'stock',label:'Stok',type:'number',required:true,width:'compact'},
        {key:'needed',label:'İstenen',type:'number',required:true,width:'compact',
          check:{operator:'gt',other:'stock',effect:'require',reason:'reason',message:'Stok yetersiz.'}},
        {key:'reason',label:'Gerekçe',type:'text',width:'wide'},
        {key:'cost',label:'Birim maliyet',type:'number',viewRoles:['Manager'],editRoles:['Manager'],review:true},
        {key:'amount',label:'Tutar',type:'formula',formula:'needed * cost',sum:true},
      ]},
  )
  if (template === 'leave') fields.push(
    { key: 'startDate', label: 'Başlangıç tarihi', type: 'date', required: true },
    { key: 'days', label: 'İzin süresi (gün)', type: 'number', required: true },
  )
  if (template === 'support') fields.push(
    { key: 'priority', label: 'Öncelik', type: 'select', choices: ['Normal', 'Yüksek', 'Acil'], required: true },
    { key: 'email', label: 'İletişim adresi', type: 'email', required: true },
  )
  if (template === 'order') fields.push(
    {key:'items',label:'Sipariş kalemleri',type:'grid',required:true,grid:orderColumns()},
    {key:'total',label:'Genel toplam',type:'number',money:true,required:true,computed:{op:'sumLines',operands:['items'],column:'amount'}},
  )
  if (template === 'expense') fields.push(
    { key: 'items', label: 'Harcama kalemleri', type: 'lines', required: true },
    { key: 'total', label: 'Genel toplam', type: 'number', required: true, money: true,
      computed: { op: 'sumLines', operands: ['items'] } },
    { key: 'reason', label: 'Harcama gerekçesi', type: 'textarea', required: false,
      requiredAbove: { key: 'total', threshold: 10000 } },
  )
  if (template !== 'expense') fields.push({ key: 'description', label: 'Açıklama', type: 'textarea', required: false })
  const draft: Workflow = {
    folder:template==='maintenance'?'Bakım':undefined,
    id, name, description, lifecycle: 'draft', version: 1, familyId: id, createdAt: new Date().toISOString(),
    nodes: template === 'blank' ? [] : [
      { id: 'start', type: 'start', position: { x: 20, y: 122 }, label: 'Başlangıç' },
      { id: 'form', type: 'form', position: { x: 200, y: 100 }, label: name, config: { fields } },
      { id: 'approval', type: 'approval', position: { x: 500, y: 100 }, label: 'İnceleme', config: { role: 'Manager',editable:template==='maintenance'?['parts']:undefined } },
      { id: 'end', type: 'end', position: { x: 800, y: 122 }, label: 'Bitiş' },
    ],
    edges: template === 'blank' ? [] : [
      { id: 'entry', sourceNodeId: 'start', targetNodeId: 'form' },
      { id: 'review', sourceNodeId: 'form', targetNodeId: 'approval' },
      { id: 'finish', sourceNodeId: 'approval', targetNodeId: 'end' },
    ],
  }
  state.workflows.push(draft)
  return draft
}

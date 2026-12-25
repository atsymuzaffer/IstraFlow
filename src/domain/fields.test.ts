import { describe, it, expect } from 'vitest'
import { normalizeFormData, validateFormValues } from './engine.ts'
import { cents, inputIssue } from './fields.ts'
import type { FormField, Workflow } from './types.ts'

describe('team controls',()=>{
  it('validates exact cents, complete lines and multiple selections on the server',()=>{
    const line={name:'Kablo',units:'3',price:'19,90'}
    const field:FormField={type:'lines',label:'Expenses',key:'items',required:true}
    expect(cents(line)).toBe(5970)
    expect(inputIssue(field,JSON.stringify([line]))).toBeUndefined()
    for (const text of ['[]','{}','null','bogus',JSON.stringify([{...line,amount:1}]),JSON.stringify([{...line,units:'0'}])]) {
      expect(inputIssue(field,text)).toBeTruthy()
    }
    const multi:FormField={...field,type:'multi',choices:['IT','HR']}
    expect(inputIssue(multi,'["IT","HR"]')).toBeUndefined()
    expect(inputIssue(multi,'["IT","IT"]')).toBeTruthy()
    expect(inputIssue(multi,'["fake"]')).toBeTruthy()
  })
  it('omits inactive input and enforces conditional requirements when visible',()=>{
    const fields:FormField[]=[
      {type:'checkbox',key:'extra',label:'Other',required:false},
      {type:'text',key:'note',label:'Reason',required:true,visibleIf:{key:'extra',value:'yes'}},
    ]
    const workflow:Workflow={id:'wf',name:'Form',createdAt:'',edges:[],
      nodes:[{type:'form',id:'f',position:{x:1,y:1},config:{fields}}]}
    expect(validateFormValues(fields,{})).toEqual({})
    expect(normalizeFormData(workflow,{note:'hidden'})).toEqual({})
    expect(()=>normalizeFormData(workflow,{extra:'yes'})).toThrow()
    expect(normalizeFormData(workflow,{extra:'yes',note:'update'}).note).toBe('update')
  })
})

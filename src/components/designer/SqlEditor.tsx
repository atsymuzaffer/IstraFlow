import { useEffect, useState } from 'react'
import { api } from '../../domain/client'
import { formFieldsOf } from '../../domain/engine'
import type { DataConnection, Column } from '../../domain/lookup'
import type { Workflow } from '../../domain/types'
import { parseMutation, type Mutation } from '../../domain/mutation'
import { inputClass, textareaClass } from '../ui/controls'
import { Button } from '../ui/Button'

type Draft = Mutation & {type:'sql';label:string}
export function SqlEditor({draft, update, workflow}:{draft:Draft;update:(d:Draft)=>void;workflow:Workflow}) {
  const [sources,setSources]=useState<DataConnection[]>([])
  const [error,fail]=useState('')
  const [table,choose]=useState('')
  const [schema,setSchema]=useState<Column[]>([])
  const source=sources.find(s=>s.id===draft.connection)
  const target=table || source?.writable[0]
  useEffect(()=>{api('studio/sources').then(data=>setSources(data.connections.filter((s:DataConnection)=>s.writable.length))).catch(e=>fail(e.message))},[])
  useEffect(()=>{
    let active=true
    if (target) api('studio/columns?'+new URLSearchParams({connection:draft.connection,table:target})).then(data=>{if(active)setSchema(data)}).catch(e=>fail(e.message))
    return ()=>{active=false}
  },[draft.connection,target])
  const keys=['_requestId',...formFieldsOf(workflow).map(f=>f.key)]
  function hint() {
    if (!draft.statement) return 'Bir işlem şablonu seçin veya SQL yazın.'
    try {
      const q=parseMutation(draft.statement)
      const unknown=[...q.bindings,...q.where].find(b=>!keys.includes(b.key))
      if (unknown) return 'Bilinmeyen değişken @'+unknown.key
      return q.operation+' / '+q.table+' / Tek kayıt'
    } catch(e) {return (e as Error).message}
  }
  const name='['+target+']'
  const key='['+(schema[0]?.name??'Id')+']'
  const value='['+(schema[1]?.name??'Ad')+']'
  const param='@'+(keys[1]??'subject')
  const templates=[
    'INSERT INTO '+name+' ('+key+', '+value+') VALUES (@_requestId, '+param+')',
    'UPDATE '+name+' SET '+value+' = '+param+' WHERE '+key+' = @_requestId',
    'DELETE FROM '+name+' WHERE '+key+' = @_requestId',
  ]
  return <div className="grid gap-3 text-xs text-(--fg-2)">
    <label>Yazma bağlantısı<select className={inputClass()} value={draft.connection} onChange={e=>{choose('');update({...draft,connection:e.target.value})}}>
      <option value="">Bağlantı seçin</option>{sources.map(s=><option key={s.id}>{s.id}</option>)}
    </select></label>
    {!sources.length && <p>Sunucuda yazmaya açık tablo tanımlanmalı.</p>}
    {source && <><label>Şablon tablosu<select className={inputClass()} value={target} onChange={e=>choose(e.target.value)}>
      {source.writable.map(t=><option key={t}>{t}</option>)}</select></label>
      <p>{schema.map(c=>c.name+' ('+c.type+')').join(', ')}</p>
      <div className="flex flex-wrap gap-1">{templates.map(s=><Button size="sm" key={s} onClick={()=>update({...draft,statement:s})}>{s.split(' ')[0]}</Button>)}</div>
    </>}
    <label>SQL değiştirici<textarea className={textareaClass()+' min-h-32'} value={draft.statement} maxLength={4000} onChange={e=>update({...draft,statement:e.target.value})}/></label>
    <p>{hint()}</p>
    <div className="flex flex-wrap gap-1">{keys.map(k=><Button key={k} size="sm" onClick={()=>update({...draft,statement:draft.statement+'@'+k})}>@{k}</Button>)}</div>
    <p>Değerler son kaydedilen formdan alınır. Tam bir satır etkilenmezse işlem geri alınır. DELETE seçilen kaydı siler.</p>
    {error && <p role="alert">{error}</p>}
  </div>
}

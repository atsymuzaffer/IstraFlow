import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { digest, signIn } from './auth.ts'
import { dispatch } from './commands.ts'
import { createApp } from './api.ts'
import { openDatabase, readWorkspace } from './database.ts'
import { applyMutation, compileWrite, runWrites } from './mutation.ts'
import { parseMutation } from '../src/domain/mutation.ts'
import type { Workflow, AppState, Request, Execution } from '../src/domain/types.ts'
import { tickTimers } from './timers.ts'
import { noticesFor, type Notice } from '../src/domain/notifications.ts'
import { buildQuery } from './lookup.ts'

async function fixture(t:TestContext) {
  const db=openDatabase(':memory:')
  const server=createApp(db).listen(0,'127.0.0.1')
  t.after(()=>{server.close();db.close()})
  await once(server,'listening')
  const address=server.address()
  assert.ok(address && typeof address==='object')
  for (const role of ['Admin','Requester','Manager','Designer','Finance Manager']) {
    db.prepare("INSERT INTO users VALUES (?,?,?,?, '', x'00')").run(role,role.toLowerCase(),role,role)
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(role),role,Date.now()+90000)
  }
  const base='http://127.0.0.1:'+address.port+'/api/'
  function call(token:string,route:string,body?:unknown) {
    return fetch(base+route,{method:body?'POST':'GET',
      headers:{cookie:'istra='+token,'Content-Type':'application/json','X-Istra':'1'},body:JSON.stringify(body)})
  }
  const command=(userId:string,c:object)=>call(userId,'commands',{userId,revision:readWorkspace(db).revision,command:c})
  return {db,call,command}
}

test('account activation, multi-role access, revocation and self protection',async t=>{
  const {db,call}=await fixture(t)
  assert.equal((await call('Designer','staff')).status,403)
  const profile={revision:0,name:'Ece',login:'ece',manager:'Manager',branch:'İzmir',department:'BT',title:'Uzman',
    roles:['Requester','Manager'],permissions:[],active:true,reset:false}
  assert.equal((await call('Admin','staff',{...profile,login:'',role:'Unused'})).status,400)
  const created=await call('Admin','staff',profile)
  assert.equal(created.status,200)
  const {code}=await created.json() as {code:string}
  const initial=await signIn(db,{login:'ece',password:code})
  assert.equal((await call(initial,'state')).status,428)
  assert.equal((await call(initial,'activate',{password:'Independent password'})).status,204)
  assert.equal((await call(initial,'state')).status,401)
  await assert.rejects(signIn(db,{login:'ece',password:code}))
  const session=await signIn(db,{login:'ece',password:'Independent password'})
  const user=(await (await call(session,'state')).json() as {state:AppState}).state.personas[0]
  assert.deepEqual(user.roles,profile.roles)
  assert.equal((await call('Admin','staff',{...profile,revision:1,id:'Admin',active:false})).status,422)
  assert.equal((await call('Admin','staff',{...profile,revision:1,id:user.id,active:false})).status,200)
  assert.equal((await call(session,'state')).status,401)
  await assert.rejects(signIn(db,{login:'ece',password:'Independent password'}))
})

test('SQL grammar, SQL Server dialect and binding',()=>{
  for (const invalid of ['DELETE FROM Records','UPDATE Records SET Name=@subject',
    'DELETE FROM Records WHERE Id=@subject; DELETE FROM Records','SELECT * FROM Records',
    'INSERT INTO Records (Id) VALUES (1)','UPDATE Records SET Name=@subject WHERE Id=@subject OR Id=@subject']) {
    assert.throws(()=>parseMutation(invalid))
  }
  const q=parseMutation('update [Records] set Name=@subject where Id=@_requestId;')
  const result=compileWrite(q,['Name','Id'],{subject:"D'Art",_requestId:'id'},'biz')
  assert.deepEqual(result,{sql:'UPDATE [biz].[Records] SET [Name] = @p0 WHERE [Id] = @p1',values:["D'Art",'id']})
  const read=buildQuery({name:'lookup',connection:'demo',table:'Records',valueColumn:'Id',labelColumn:'Name',limit:10,
    filters:[{column:'Name',operator:'contains',value:"D'Art"}],descending:false},[{name:'Id',type:'int'},{name:'Name',type:'text'}],
    {name:'A',id:'1',role:'Requester'},'biz')
  assert.match(read.sql,/TOP \(10\).*CHARINDEX\(@p0/)
  assert.deepEqual(read.values,["D'Art"])
})

test('a published workflow writes the final validated form once and does not disclose SQL',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'company-'))
  const path=join(folder,'external.sqlite')
  const external=new DatabaseSync(path)
  const old=process.env.ISTRA_SQL_CONFIG
  process.env.ISTRA_SQL_CONFIG=join(folder,'connections.json')
  writeFileSync(process.env.ISTRA_SQL_CONFIG,JSON.stringify([{id:'ERP',driver:'sqlite',path,tables:['Records','Cities'],writable:['Records']}]))
  t.after(()=>{
    external.close()
    if (old) process.env.ISTRA_SQL_CONFIG=old
    else delete process.env.ISTRA_SQL_CONFIG
    rmSync(folder,{recursive:true})
  })
  external.exec("CREATE TABLE Records (Id TEXT, Name TEXT); CREATE TABLE Cities (Id TEXT, Name TEXT); INSERT INTO Cities VALUES ('35','İzmir'); CREATE TABLE Hidden (Id TEXT)")
  const {db,command,call}=await fixture(t)
  for (const role of ['Designer','Manager','Requester']) {
    assert.equal((await call(role,'studio/sources')).status,403)
    assert.equal((await command(role,{action:'createProcess',template:'general',name:'A'})).status,403)
  }
  assert.equal((await call('Admin','studio/columns?connection=ERP&table=Hidden')).status,422)
  const lookup=await (await call('Admin','studio/sources',{name:'City',connection:'ERP',table:'Cities',valueColumn:'Id',labelColumn:'Name',limit:50,filters:[],descending:false})).json() as {id:string}
  async function design(c:object) {
    const response=await command('Admin',c)
    const data=await response.json() as {error?:string;result:Workflow}
    assert.equal(response.status,200,JSON.stringify(data.error))
    return data.result
  }
  const workflow:Workflow=await design({action:'createProcess',template:'general',name:'Help'})
  const workflowId=workflow.id
  const configure=(config:object)=>design({action:'configureWorkflowNode',config:{workflowId,...config}})
  await configure({type:'form',nodeId:'form',label:'Form',fields:[
    {type:'text',key:'subject',label:'Başlık',required:true},
    {type:'lookup',key:'city',lookupId:lookup.id,label:'İl',required:true},
  ]})
  await configure({type:'approval',nodeId:'approval',label:'Review',role:'Manager',approveLabel:'Teslim et',rejectLabel:'Uygun değil',editable:['subject']})
  const node=await design({action:'addWorkflowNode',type:'sql',position:{x:700,y:100},workflowId})
  const statement='INSERT INTO Records (Id,Name) VALUES (@_requestId,@subject)'
  const check = (actor:string, sql:string) => call(actor,'studio/validate-write',{workflowId,statement:sql,connection:'ERP'})
  assert.equal((await check('Requester',statement)).status,403)
  assert.equal((await check('Admin',statement)).status,200)
  assert.equal((await check('Admin','UPDATE Records SET Missing=@subject WHERE Id=@_ownerId')).status,422)
  assert.equal((await check('Admin','DELETE FROM Records WHERE Id=@missing')).status,422)
  assert.equal((await check('Admin','DELETE FROM Records')).status,422)
  assert.equal((await check('Admin','DELETE FROM Cities WHERE Id=@_requestId')).status,403)
  assert.equal(external.prepare('SELECT COUNT(*) AS n FROM Records').get()?.n,0)
  await configure({type:'sql',nodeId:node.id,label:'Sync',connection:'ERP',statement})
  await design({action:'removeWorkflowEdge',workflowId,edgeId:'finish'})
  for (const [sourceNodeId,targetNodeId] of [['approval',node.id],[node.id,'end']]) {
    await design({action:'addWorkflowEdge',workflowId,sourceNodeId,targetNodeId})
  }
  await design({action:'publish',workflowId})
  const usage=(table:string,actor='Admin')=>call(actor,'studio/usage',{connection:'ERP',table})
  assert.equal((await usage('Records','Manager')).status,403)
  assert.equal((await usage('Hidden')).status,422)
  const records=await (await usage('Records')).json() as {uses:object[]}
  assert.deepEqual(records.uses,[{kind:'write',label:'Help v1 · Sync',missing:[],blocked:false}])
  assert.ok(!JSON.stringify(records).includes(statement))
  db.prepare("INSERT INTO staff VALUES ('Admin',1,0,?)").run(JSON.stringify({permissions:['sources']}))
  const restricted=await (await usage('Records')).json() as {uses:object[];writes:boolean}
  assert.equal(restricted.writes,false)
  assert.deepEqual(restricted.uses,[])
  external.exec('ALTER TABLE Cities RENAME COLUMN Name TO Caption')
  const cities=await (await usage('Cities')).json() as {uses:object[]}
  assert.deepEqual(cities.uses,[{kind:'lookup',label:'City',missing:['Name'],blocked:false}])
  assert.ok(!JSON.stringify(cities).includes('İzmir'))
  external.exec('ALTER TABLE Cities RENAME COLUMN Caption TO Name')
  db.exec("DELETE FROM staff WHERE user_id='Admin'")
  assert.equal(external.prepare('SELECT COUNT(*) AS n FROM Records').get()?.n,0)
  assert.equal((await call('Requester','options/'+workflowId)).status,200)
  const submissionId=crypto.randomUUID()
  const submit=(city:string)=>command('Requester',{action:'submitRequest',workflowId,submissionId,formData:{subject:'initial',city}})
  assert.equal((await submit('06')).status,422)
  const submitted=await (await submit('35')).json() as {state:AppState;result:Request}
  assert.equal(submitted.result.lookupLabels?.city,'İzmir')
  assert.ok(!JSON.stringify(submitted).includes(statement))
  const executionId=submitted.state.executions[0].id
  assert.equal((await command('Manager',{action:'reject',executionId,comment:' '})).status,422)
  assert.equal((await command('Manager',{action:'approve',executionId,edits:{city:'06'}})).status,422)
  const subject="Ece'nin kaydı; --"
  const approve={action:'approve',executionId,edits:{subject}}
  const response=await command('Manager',approve)
  const outcome=await response.json() as {error?:string; result:Execution}
  assert.equal(outcome.result.status,'approved',JSON.stringify(outcome.error))
  assert.ok(!JSON.stringify(outcome).includes(statement))
  assert.equal((await command('Manager',approve)).status,403)
  const revisionAfterWrite=readWorkspace(db).revision
  const config=process.env.ISTRA_SQL_CONFIG
  process.env.ISTRA_SQL_CONFIG=join(folder,'unavailable.json')
  try{
    const repeated=await submit('35')
    assert.equal(repeated.status,200)
    const replay=await repeated.json() as {replayed:boolean;result:Request}
    assert.equal(replay.replayed,true)
    assert.equal(replay.result.id,submitted.result.id)
    assert.equal(replay.result.status,'approved')
    assert.equal(readWorkspace(db).revision,revisionAfterWrite)
  }finally{
    process.env.ISTRA_SQL_CONFIG=config
  }
  await runWrites(db,{id:'Manager',role:'Manager',name:'Manager'},executionId)
  assert.deepEqual(external.prepare('SELECT * FROM Records').all().map(r=>({...r})),[{Id:submitted.result.id,Name:subject}])
  const run=(statement:string)=>applyMutation({connection:'ERP',statement},workflow,{subject:'new'},submitted.result.id)
  await run('UPDATE Records SET Name=@subject WHERE Id=@_requestId')
  assert.equal(external.prepare('SELECT Name FROM Records').get()?.Name,'new')
  await assert.rejects(run('DELETE FROM Cities WHERE Id=@_requestId'))
  external.exec("INSERT INTO Records VALUES ('other','new')")
  await assert.rejects(run('DELETE FROM Records WHERE Name=@subject'))
  assert.equal(external.prepare('SELECT COUNT(*) AS n FROM Records').get()?.n,2)
  await run('DELETE FROM Records WHERE Id=@_requestId')
  assert.equal(external.prepare('SELECT COUNT(*) AS n FROM Records').get()?.n,1)
})

test('parallel approvals require distinct actors, corrections restart checks on the same record',async t=>{
  const {db,command}=await fixture(t)
  db.prepare("INSERT INTO staff VALUES ('Requester',1,0,?)").run(JSON.stringify({manager:'Manager'}))
  const run=async (actor:string,c:object,expected=200)=>{
    const response=await command(actor,c)
    const data=await response.json() as {error?:string;state:AppState;result:{id:string}}
    assert.equal(response.status,expected,data.error)
    return data
  }
  const workflowId=(await run('Admin',{action:'createProcess',name:'İzin',template:'leave'})).result.id
  const configure=(config:object)=>run('Admin',{action:'configureWorkflowNode',config:{workflowId,type:'approval',label:'İnceleme',role:'Manager',...config}})
  await configure({nodeId:'approval',supervisor:true,deadline:2,returnLabel:'Düzelt'})
  const nodeId=(await run('Admin',{action:'addWorkflowNode',type:'approval',workflowId,position:{x:700,y:100}})).result.id
  await configure({nodeId,parallel:['Finance Manager']})
  await run('Admin',{action:'removeWorkflowEdge',workflowId,edgeId:'finish'})
  for (const [sourceNodeId,targetNodeId] of [['approval',nodeId],[nodeId,'end']]) {
    await run('Admin',{action:'addWorkflowEdge',workflowId,sourceNodeId,targetNodeId})
  }
  await run('Admin',{action:'publish',workflowId})
  const submit={action:'submitRequest',workflowId,formData:{subject:'Yıllık izin',days:1,startDate:'2027-02-02'}}
  const initial=await run('Requester',submit)
  const executionId=initial.state.executions[0].id
  assert.equal(initial.state.executions[0].delegateId,'Manager')
  const ask={action:'returnForCorrection',executionId}
  await run('Manager',ask,422)
  await run('Manager',{...ask,comment:'Gün sayısı yanlış'})
  const approve={action:'approve',executionId}
  await run('Manager',approve,403)
  const correction={...submit,formData:{...submit.formData,days:2},correctionId:initial.result.id}
  await run('Requester',correction)
  await run('Requester',correction,403)
  await run('Manager',approve)
  await run('Manager',approve)
  assert.equal(readWorkspace(db).state.requests[0].status,'in-progress')
  await run('Manager',approve,403)
  await run('Finance Manager',approve)
  const {state}=readWorkspace(db)
  assert.equal(state.requests.length,1)
  assert.equal(state.requests[0].formData.days,2)
  assert.equal(state.requests[0].status,'approved')
  assert.deepEqual(state.historyEvents.filter(h=>h.type==='corrected'||h.type==='returned').map(h=>h.type),['returned','corrected'])
})

test('backup and restore preserve history and revoke sessions without overwriting files',async t=>{
  const {snapshot}=await import('./backup.ts')
  const folder=mkdtempSync(join(tmpdir(),'restore-'))
  t.after(()=>rmSync(folder,{recursive:true}))
  const src=join(folder,'original.db')
  const file=join(folder,'copy.db')
  const restored=join(folder,'restore.db')
  const db=openDatabase(src)
  db.exec("INSERT INTO users VALUES ('admin','admin','Admin','Admin','',x'00'); INSERT INTO sessions VALUES ('token','admin',123456)")
  db.exec("INSERT INTO users VALUES ('owner','owner','Owner','Requester','',x'00')")
  const owner={id:'owner',name:'Owner',role:'Requester'}
  const submitted=dispatch(db,owner,{userId:'owner',revision:0,command:{
    action:'submitRequest',workflowId:'wf-purchase-approval',formData:{product:'Kablo',quantity:1,unitPrice:5}
  }})
  dispatch(db,owner,{userId:'owner', revision:1,command:{
    action:'attach',requestId:submitted.state.requests[0].id,name:'invoice.pdf',content:Buffer.from('%PDF-1.4').toString('base64')
  }})
  const original=readWorkspace(db)
  db.close()
  const counts=await snapshot(src,file)
  assert.equal(counts.accounts,2)
  assert.equal(counts.requests,1)
  assert.equal(counts.revision,2)
  await assert.rejects(snapshot(src,file),{code:'EEXIST'})
  assert.deepEqual(await snapshot(file,restored),counts)
  const copy=openDatabase(restored)
  assert.deepEqual(readWorkspace(copy),original)
  assert.equal(copy.prepare('SELECT name FROM files').get()?.name,'invoice.pdf')
  assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM audit').get()?.n,2)
  assert.equal(copy.prepare('SELECT * FROM sessions').get(),undefined)
  copy.close()
})

test('review access exposes the assigned process without granting portal start rights', async t => {
  const { call, command } = await fixture(t)
  const managerView = async () => {
    const { state } = await (await call('Manager', 'state')).json() as { state: AppState }
    return state.workflows.map(w => w.id)
  }
  assert.deepEqual(await managerView(), [])
  const workflowId = 'wf-purchase-approval'
  const submit = { action: 'submitRequest', workflowId, formData: { product: 'Pen', quantity: 1, unitPrice: 5 } }
  assert.equal((await command('Requester', submit)).status, 200)
  assert.deepEqual(await managerView(), [workflowId])
  assert.equal((await call('Manager', 'catalog')).status, 403)
  assert.equal((await call('Manager', 'options/' + workflowId)).status, 403)
  assert.equal((await command('Manager', submit)).status, 403)
})

test('published audience rules protect the catalog, drafts, lists and submissions', async t => {
  const { db, call, command } = await fixture(t)
  const create = await command('Admin', { action:'createProcess', template:'general', name:'İzmir BT' })
  const workflowId = (await create.json() as { result: Workflow }).result.id
  const rule = { action:'audience', workflowId, roles:['Manager'], branch:'İzmir', department:'BT' }
  assert.equal((await command('Requester',rule)).status,403)
  assert.equal((await command('Admin',rule)).status,200)
  assert.equal((await command('Admin',{action:'publish', workflowId})).status,200)
  assert.equal((await command('Admin',rule)).status,403)
  const access = async () => {
    const { state } = await (await call('Requester','state')).json() as { state:AppState }
    return state.workflows.some(w=>w.id===workflowId)
  }
  const submit = { action:'submitRequest', workflowId, formData:{subject:'Dosya'} }
  for (const profile of [{}, {branch:'İzmir', department:'BT'}, {branch:'İzmir',roles:['Manager']},
    {branch:'Ankara', department:'BT',roles:['Manager']}]) {
    db.prepare("INSERT OR REPLACE INTO staff VALUES ('Requester',1,0,?)").run(JSON.stringify(profile))
    assert.equal(await access(), false)
    assert.equal((await call('Requester','options/'+workflowId)).status,403)
    assert.equal((await call('Requester','drafts/'+workflowId,{values:{}})).status,403)
    assert.equal((await command('Requester',submit)).status,403)
  }
  db.prepare("UPDATE staff SET profile=? WHERE user_id='Requester'").run(JSON.stringify(rule))
  assert.equal(await access(),true)
  assert.equal((await command('Requester',submit)).status,200)
})

test('report and CSV export are independently authorized, aggregate only and spreadsheet safe', async t => {
  const { db, call, command } = await fixture(t)
  assert.equal((await call('Requester','reports')).status,403)
  assert.equal((await call('Manager','reports.csv')).status,403)
  const created=await command('Admin',{action:'createProcess',template:'general',name:'=1+1'})
  const workflowId=(await created.json() as {result:Workflow}).result.id
  await command('Admin',{action:'publish',workflowId})
  await command('Requester',{action:'submitRequest',workflowId,formData:{subject:'Confidential'}})
  db.prepare("INSERT INTO staff VALUES ('Admin',1,0,?)").run(JSON.stringify({permissions:['reports']}))
  const report=await call('Admin','reports')
  assert.equal(report.status,200)
  const results=await report.json() as {groups:{name:string;open:number}[];performance:{days:{started:number}[];roles:object[]}}
  assert.equal(results.performance.days.length,7)
  assert.equal(results.performance.days.reduce((n,d)=>n+d.started,0),1)
  assert.deepEqual(results.performance.roles,[{role:'Manager',waiting:1,late:0}])
  assert.equal(results.groups.find(w=>w.name==='=1+1')?.open,1)
  assert.ok(!JSON.stringify(results).includes('Confidential'))
  assert.equal((await call('Admin','reports.csv')).status,403)
  db.prepare("UPDATE staff SET profile=? WHERE user_id='Admin'").run(JSON.stringify({permissions:['export','reports']}))
  const file=await call('Admin','reports.csv')
  assert.equal(file.status,200)
  assert.match(await file.text(),/"'=1\+1"/)
})

test('related tables, cascading lists and session restrictions hold through submission', async t => {
  const { db, call, command } = await fixture(t)
  const base = {
    connection: 'IstraFlow', table: 'Cihazlar', valueColumn: 'Kod', labelColumn: 'Ad',
    limit: 10, descending: false, name: 'Cihaz', filters: [],
  }
  const relation = { local: 'Birim', table: 'Departmanlar', foreign: 'Kod' }
  const preview = (join: object) => call('Admin', 'studio/preview', { ...base, join })
  const joined = await (await preview(relation)).json() as { value: string; label: string }[]
  assert.equal(joined.find(o => o.value === 'PC1')?.label, 'Bilgi Teknolojileri')
  assert.equal((await preview({ ...relation, table: 'Private' })).status, 422)
  assert.equal((await preview({ ...relation, foreign: 'Missing' })).status, 422)
  const list = { ...base, filters: [{ column: 'Birim', operator: 'selection' as const, value: 'unit' }] }
  const query = buildQuery({ ...list, join: relation }, ['Kod','Birim'].map(name=>({name,type:'text'})),
    { id: 'Requester', name: 'User', role: 'Requester' }, 'biz',
    ['Kod','Ad'].map(name=>({name,type:'text'})), { unit: 'IT' })
  assert.ok(query.sql.includes('INNER JOIN [biz].[Departmanlar] AS j ON b.[Birim] = j.[Kod]'))
  assert.ok(query.sql.includes('b.[Birim] = @p0'))
  assert.deepEqual(query.values, ['IT'])
  const save = async (def: object) => {
    const response = await call('Admin', 'studio/sources', def)
    assert.equal(response.status, 201)
    return (await response.json() as { id: string }).id
  }
  const child = await save(list)
  const personal = await save({ ...base, name: 'Birimim', filters: [{ column: 'Birim', operator: 'department', value: 'HR' }] })
  const result = await command('Admin', {action:'createProcess',name:'Device',template:'general'})
  const workflowId = (await result.json() as {result:Workflow}).result.id
  const parent = { type:'select',key:'unit',label:'Birim',required:true,choices:['IT','HR'] }
  const field = { type:'lookup',key:'device',label:'Cihaz',required:true,lookupId:child }
  const mine = { ...field,key:'personal',label:'Birimim',required:false,lookupId:personal }
  const configure = (fields:object[]) => command('Admin', {action:'configureWorkflowNode',
    config:{workflowId,type:'form',nodeId:'form',label:'Form',fields}})
  const publish = () => command('Admin',{action:'publish',workflowId})
  assert.equal((await configure([field,parent])).status, 200)
  assert.equal((await publish()).status, 422)
  assert.equal((await configure([parent,field,mine])).status, 200)
  assert.equal((await publish()).status, 200)
  const options = async (unit: string) => (await call('Requester','options/'+workflowId,
    { values:{unit,department:'HR'} })).json() as Promise<Record<string,{ value:string }[]>>
  const initial = await options('FN')
  assert.deepEqual(initial[child], [])
  assert.deepEqual(initial[personal], [])
  db.prepare("INSERT INTO staff VALUES ('Requester',1,0,?)").run(JSON.stringify({ department:'IT' }))
  const hr = await options('HR')
  assert.deepEqual(hr[child].map(o=>o.value), ['PC2'])
  assert.deepEqual(hr[personal].map(o=>o.value), ['PC1'])
  const submit = (device:string) => command('Requester',{action:'submitRequest',workflowId,formData:{unit:'IT',device}})
  assert.equal((await submit('PC2')).status, 422)
  assert.equal((await submit('PC1')).status, 200)
})

test('a queue claim is exclusive, rejects self-assignment and preserves the deadline', async t => {
  const {db, call, command} = await fixture(t)
  db.prepare("INSERT INTO users VALUES ('Peer','peer','Peer','Manager','',x'00')").run()
  db.prepare("INSERT INTO sessions VALUES (?, 'Peer', ?)").run(digest('Peer'),Date.now()+90000)
  const workflowId = readWorkspace(db).state.workflows[0].id
  const result = await command('Requester',{action:'submitRequest',workflowId,formData:{product:'Desk',quantity:1,unitPrice:1}})
  assert.equal(result.status,200)
  const before = readWorkspace(db).state.executions[0]
  const claim = {action:'claim',requestId:before.requestId}
  assert.equal((await command('Requester',claim)).status,403)
  assert.equal((await command('Manager',claim)).status,200)
  const after = readWorkspace(db).state
  assert.equal(after.executions[0].updatedAt,before.updatedAt)
  assert.equal(after.executions[0].delegateId,'Manager')
  assert.equal(after.historyEvents.at(-1)?.type,'claimed')
  const profile = await (await call('Admin','staff')).json() as { assignments:object[] }
  assert.deepEqual(profile.assignments,[{personId:'Manager',role:'Manager',count:1}])
  assert.equal((await command('Peer',claim)).status,403)
  assert.equal((await command('Peer',{action:'approve',executionId:before.id})).status,403)
  assert.equal((await command('Manager',claim)).status,422)
  assert.equal((await (await call('Peer','state')).json() as {state:AppState}).state.requests.length,0)
  assert.equal((await command('Manager',{action:'approve',executionId:before.id})).status,200)
})

test('catalog pins follow the family, drafts stay on the original version and access is rechecked', async t => {
  const {db, call, command} = await fixture(t)
  const id=readWorkspace(db).state.workflows[0].id
  const catalog=async (user='Requester') => (await call(user,'catalog')).json() as Promise<{pinned:string[],drafts:Record<string,string>}>
  assert.equal((await call('Manager','catalog/'+id,{pinned:true})).status,403)
  assert.equal((await call('Requester','catalog/'+id,{pinned:true})).status,204)
  assert.equal((await call('Requester','drafts/'+id,{values:{product:'Paper'}})).status,204)
  assert.deepEqual((await catalog()).pinned,[id])
  assert.ok((await catalog()).drafts[id])
  db.prepare("INSERT INTO staff VALUES ('Manager',1,0,?)").run(JSON.stringify({roles:['Requester']}))
  assert.deepEqual(await catalog('Manager'),{pinned:[],drafts:{}})
  const next = await command('Admin',{action:'version',workflowId:id})
  const workflowId = (await next.json() as {result:Workflow}).result.id
  assert.equal((await call('Requester','catalog/'+workflowId,{pinned:true})).status,403)
  assert.equal((await command('Admin',{action:'audience',workflowId,roles:[],department:'IT',branch:''})).status,200)
  assert.equal((await command('Admin',{action:'publish',workflowId})).status,200)
  assert.deepEqual(await catalog(),{pinned:[],drafts:{}})
  assert.equal((await call('Requester','catalog/'+workflowId,{pinned:true})).status,403)
  db.prepare("INSERT INTO staff VALUES ('Requester',1,0,?)").run(JSON.stringify({department:'IT'}))
  assert.deepEqual(await catalog(),{pinned:[workflowId],drafts:{}})
  assert.equal((await call('Requester','catalog/'+workflowId,{pinned:false})).status,204)
  assert.deepEqual(await catalog(),{pinned:[],drafts:{}})
})

test('expense totals and conditional requirements are recomputed on submission and approval', async t => {
  const { db, command } = await fixture(t)
  const draft = await command('Admin',{action:'createProcess',template:'expense',name:'Expenses'})
  const workflowId = (await draft.json() as { result: Workflow }).result.id
  const configure = await command('Admin',{action:'configureWorkflowNode',config:{
    workflowId, type:'approval', nodeId:'approval', role:'Manager', label:'Check', editable:['items','reason'],
  }})
  assert.equal(configure.status,200)
  assert.equal((await command('Admin',{action:'publish',workflowId})).status,200)
  const rows = (price:string) => JSON.stringify([{ name:'Hotel', units:'2', price },{ name:'Fee', units:'1', price:'0.10' }])
  const submit = (items:string, extra={}) => command('Requester',{action:'submitRequest',workflowId,
    formData:{subject:'Travel',items,...extra}})
  assert.equal((await submit(rows('5000'))).status,422)
  assert.equal((await submit(rows('5000'),{total:1,reason:'A'})).status,422)
  assert.equal((await submit(rows('4999,95'))).status,200)
  const {state} = readWorkspace(db)
  assert.equal(state.requests[0].formData.total,10000)
  const approve = (edits:object) => command('Manager',{action:'approve',executionId:state.executions[0].id,edits})
  assert.equal((await approve({items:rows('5000')})).status,422)
  assert.equal((await approve({items:rows('5000'),reason:'Extra fee'})).status,200)
  assert.equal(readWorkspace(db).state.requests[0].formData.total,10000.1)
})

test('account changes transfer personal work without disclosing the request to an account operator', async t => {
  const {db, call, command} = await fixture(t)
  db.prepare("INSERT INTO staff VALUES ('Admin',1,0,?)").run(JSON.stringify({permissions:['accounts']}))
  const workflowId=readWorkspace(db).state.workflows[0].id
  await command('Requester',{action:'submitRequest',workflowId,formData:{product:'Confidential',quantity:1,unitPrice:10}})
  const id=readWorkspace(db).state.requests[0].id
  assert.equal((await command('Manager',{action:'claim',requestId:id})).status,200)
  const directory=await (await call('Admin','staff')).text()
  assert.ok(!directory.includes(id) && !directory.includes('Confidential'))
  const {revision,staff}=JSON.parse(directory)
  const update={revision,...staff.find((p: {id:string})=>p.id==='Manager'),active:false,reset:false}
  assert.equal((await call('Admin','staff',update)).status,422)
  assert.equal(readWorkspace(db).state.executions[0].delegateId,'Manager')
  db.prepare("INSERT INTO users VALUES ('Backup','backup','Backup','Manager','',x'00')").run()
  assert.equal((await call('Admin','staff',{...update,successor:'Requester'})).status,422)
  assert.equal((await call('Admin','staff',{...update,successor:'Backup'})).status,200)
  const {state}=readWorkspace(db)
  assert.equal(state.executions[0].delegateId,'Backup')
  assert.equal(state.historyEvents.at(-1)?.data?.recipient,'Backup')
  assert.equal((await call('Manager','state')).status,401)
})

test('upgrading an isolated schema v4 keeps requests, audit and drafts and opens twice', t => {
  const folder = mkdtempSync(join(tmpdir(), 'istra-upgrade-'))
  t.after(() => rmSync(folder, { recursive:true }))
  const path = join(folder, 'test.sqlite')
  const previous = openDatabase(path)
  const actor = { id:'user',name:'User',role:'Requester' }
  previous.prepare("INSERT INTO users VALUES ('user','user','User','Requester','',x'00')").run()
  const workflowId = readWorkspace(previous).state.workflows[0].id
  dispatch(previous, actor, { revision:0, userId:actor.id, command:{
    action:'submitRequest', workflowId, formData:{product:'Test',quantity:1,unitPrice:1},
  } })
  previous.prepare("INSERT INTO drafts VALUES ('user',?,'{}','test')").run(workflowId)
  // Only the fresh test fixture is rolled back to the pre-pins schema.
  previous.exec('DROP TABLE mail_deliveries; DROP TABLE write_reviews; DROP TABLE submissions; DROP TABLE read_notices; DROP TABLE pins; PRAGMA user_version=4')
  const before = readWorkspace(previous)
  previous.close()
  for (let round = 0; round < 2; round++) {
    const reopened = openDatabase(path)
    try {
      assert.equal(reopened.prepare('PRAGMA user_version').get()?.user_version, 12)
      assert.deepEqual(readWorkspace(reopened), before)
      for (const table of ['audit','users','drafts']) {
        assert.equal(reopened.prepare('SELECT count(*) AS n FROM ' + table).get()?.n, 1)
      }
      assert.equal(reopened.prepare('SELECT count(*) AS n FROM pins').get()?.n, 0)
    } finally { reopened.close() }
  }
})

test('mapped columns are scoped to the form and verified from the selected SQL row', async t => {
  const {call,command}=await fixture(t)
  const source={name:'Price list',connection:'IstraFlow',table:'Stoklar',labelColumn:'Ad',
    valueColumn:'Kod',extra:['Fiyat','Birim','Grup'],limit:10,filters:[],descending:false}
  assert.equal((await call('Admin','studio/preview',{...source,extra:['Missing']})).status,422)
  const lookupId=(await (await call('Admin','studio/sources',source)).json() as {id:string}).id
  const workflowId=(await (await command('Admin',{action:'createProcess',name:'Quote',template:'general'})).json() as {result:Workflow}).result.id
  const fields=[
    {key:'stock',label:'Stock',type:'lookup',lookupId,required:true},
    {key:'product',label:'Product',type:'text',fill:{from:'stock',column:'$label'},required:true},
    {key:'price',label:'Price',type:'number',fill:{from:'stock',column:'Fiyat'},tab:'Costs',required:true},
    {key:'unit',label:'Unit',type:'text',fill:{from:'stock',column:'Birim'},required:true},
  ]
  const configure=(fields:object[])=>command('Admin',{action:'configureWorkflowNode',
    config:{workflowId,nodeId:'form',type:'form',label:'Form',fields}})
  const publish=()=>command('Admin',{action:'publish',workflowId})
  assert.equal((await configure([...fields,{...fields[1],key:'secret',fill:{from:'stock',column:'Private'}}])).status,200)
  assert.equal((await publish()).status,422)
  assert.equal((await configure(fields)).status,200)
  assert.equal((await publish()).status,200)
  const options=await (await call('Requester','options/'+workflowId)).json() as Record<string,{value:string,extra:object}[]>
  assert.deepEqual(options[lookupId].find(o=>o.value==='STK003')?.extra,{Fiyat:'42.5',Birim:'Metre'})
  const submit=(extra:object)=>command('Requester',{action:'submitRequest',workflowId,formData:{stock:'STK003',...extra}})
  assert.equal((await submit({price:'0'})).status,422)
  assert.equal((await submit({product:'Other'})).status,422)
  assert.equal((await submit({stock:'UNKNOWN'})).status,422)
  const saved=await (await submit({})).json() as {result:Request}
  assert.deepEqual(saved.result.formData,{stock:'STK003',product:'Ağ kablosu',price:42.5,unit:'Metre'})
})

test('grid orders verify selected products, calculate totals and limit edits to permitted cells',async t=>{
  const {db,call,command}=await fixture(t)
  const source={name:'Catalog',connection:'IstraFlow',table:'Stoklar',labelColumn:'Ad',
    valueColumn:'Kod',extra:['Fiyat','Grup'],limit:10,filters:[],descending:false}
  const lookupId=(await (await call('Admin','studio/sources',source)).json() as {id:string}).id
  const draft=await command('Admin',{action:'createProcess',template:'order',name:'Order'})
  const wf=(await draft.json() as {result:Workflow}).result
  const workflowId=wf.id
  const fields=wf.nodes.find(n=>n.type==='form')!.config.fields
  const items=fields[1]
  items.lookupId=lookupId
  items.grid![0].type='lookup'
  items.grid![2].bind='Fiyat'
  const configure=(config:object)=>command('Admin',{action:'configureWorkflowNode',config:{workflowId,label:'Stage',...config}})
  assert.equal((await configure({nodeId:'form',type:'form',fields})).status,200)
  assert.equal((await configure({nodeId:'approval',type:'approval',role:'Manager',editable:['items']})).status,200)
  assert.equal((await command('Admin',{action:'publish',workflowId})).status,200)
  const row={product:'STK003',units:'2'}
  const submit=(extra:object)=>command('Requester',{action:'submitRequest',workflowId,formData:{subject:'Order',items:JSON.stringify([{...row,...extra}])}})
  for(const change of [{product:'not available'},{price:'1'},{amount:'1'},{bogus:'hidden'}])assert.equal((await submit(change)).status,422)
  assert.equal((await submit({})).status,200)
  const {state}=readWorkspace(db)
  const values=state.requests[0].formData
  assert.equal(values.total,85)
  const change=(extra:object)=>command('Manager',{action:'approve',executionId:state.executions[0].id,
    edits:{items:JSON.stringify([{...row,price:'42.5',...extra}])}})
  assert.equal((await change({price:'0'})).status,422)
  assert.equal((await change({product:'STK002'})).status,422)
  assert.equal((await change({units:'4'})).status,200)
  assert.equal(readWorkspace(db).state.requests[0].formData.total,170)
})

test('table writes bind final computed amounts and roll back the entire set on a partial failure',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'grid-'))
  const path=join(folder,'external.sqlite')
  const external=new DatabaseSync(path)
  const previous=process.env.ISTRA_SQL_CONFIG
  process.env.ISTRA_SQL_CONFIG=join(folder,'connections.json')
  writeFileSync(process.env.ISTRA_SQL_CONFIG,JSON.stringify([{id:'ERP',driver:'sqlite',path,tables:['OrderLines'],writable:['OrderLines']}]))
  t.after(()=>{
    external.close()
    if(previous)process.env.ISTRA_SQL_CONFIG=previous
    else delete process.env.ISTRA_SQL_CONFIG
    rmSync(folder,{recursive:true})
  })
  external.exec('CREATE TABLE OrderLines(RequestId TEXT, Seq INTEGER, Item TEXT, Qty NUMERIC, Amount NUMERIC, Owner TEXT, PRIMARY KEY(RequestId,Seq))')
  const {db,command,call}=await fixture(t)
  const draft=await command('Admin',{action:'createProcess',name:'Order',template:'order'})
  const workflow=(await draft.json() as { result: Workflow }).result
  const rows=[{product:"A's",units:'2',price:'1,75'},{product:'B',units:'3',price:'5',discount:'2'}]
  const insert='INSERT INTO OrderLines (RequestId,Seq,Item,Qty,Amount,Owner) VALUES (@_requestId,@_rowNumber,@_row_product,@_row_units,@_row_amount,@_ownerId)'
  const where=' WHERE RequestId=@_requestId AND Seq=@_rowNumber'
  const run=(statement:string,items=rows)=>applyMutation({connection:'ERP',statement,each:'items'},workflow,{items:JSON.stringify(items)},'r','Requester')
  const inspect=(statement:string)=>call('Admin','studio/validate-write',{workflowId:workflow.id,connection:'ERP',statement,each:'items'})
  const records=()=>external.prepare('SELECT * FROM OrderLines ORDER BY Seq').all().map(o=>({...o}))
  assert.equal((await inspect(insert)).status,200)
  assert.equal((await inspect('DELETE FROM OrderLines WHERE Seq=@_rowNumber')).status,422)
  assert.equal((await inspect('DELETE FROM OrderLines WHERE Owner=@_ownerId')).status,422)
  const ms=compileWrite(parseMutation(insert),['RequestId','Seq','Item','Qty','Amount','Owner'],{},'dbo',6)
  assert.match(ms.sql,/VALUES \(@p6, @p7, @p8, @p9, @p10, @p11\)/)
  assert.deepEqual(records(),[])
  await assert.rejects(run(insert,[]))
  external.exec("INSERT INTO OrderLines (RequestId,Seq) VALUES ('r',2)")
  await assert.rejects(run(insert))
  assert.deepEqual(records().map(r=>r.Seq),[2])
  external.exec('DELETE FROM OrderLines')
  assert.equal(await run(insert),'INSERT')
  assert.deepEqual(records(),[
    {RequestId:'r',Seq:1,Item:"A's",Qty:2,Amount:3.5,Owner:'Requester'},
    {RequestId:'r',Seq:2,Item:'B',Qty:3,Amount:13,Owner:'Requester'},
  ])
  await assert.rejects(run('UPDATE OrderLines SET Amount=@_row_amount WHERE RequestId=@_requestId AND Item=@_row_product',[rows[0],rows[0]]),/Repeated/)
  await run('UPDATE OrderLines SET Amount=@_row_amount'+where,[{...rows[0],units:'3'},rows[1]])
  assert.equal(records()[0].Amount,5.25)
  await assert.rejects(run('DELETE FROM OrderLines'+where,[...rows,rows[1]]),/Expected one row/)
  assert.equal(records().length,2)
  await run('DELETE FROM OrderLines'+where)
  assert.deepEqual(records(),[])

  // Exercise the full HTTP approval -> wait -> row write -> completion path.
  const workflowId=workflow.id
  async function design(c:object){
    const response=await command('Admin',{workflowId,...c})
    const data=await response.json() as {error?:string;result?:{id:string}}
    assert.equal(response.status,200,data.error)
    return data.result?.id
  }
  const timer=await design({action:'addWorkflowNode',type:'timer',position:{x:640,y:0}})
  const sql=await design({action:'addWorkflowNode',type:'sql',position:{x:800,y:0}})
  const configure=(config:object)=>design({action:'configureWorkflowNode',config:{workflowId,label:'Stage',...config}})
  await configure({nodeId:sql,type:'sql',connection:'ERP',each:'items',statement:insert})
  await configure({nodeId:'approval',type:'approval',role:'Manager',editable:['items']})
  await design({action:'removeWorkflowEdge',edgeId:'finish'})
  for(const [sourceNodeId,targetNodeId] of [['approval',timer],[timer,sql],[sql,'end']]){
    await design({action:'addWorkflowEdge',sourceNodeId,targetNodeId})
  }
  await design({action:'publish'})
  const submit=await command('Requester',{action:'submitRequest',workflowId,formData:{subject:'Order',items:JSON.stringify(rows)}})
  assert.equal(submit.status,200)
  const executionId=readWorkspace(db).state.executions[0].id
  const edits={items:JSON.stringify([{...rows[0],units:'3'},rows[1]])}
  assert.equal((await command('Manager',{action:'approve',executionId,edits})).status,200)
  const parked=readWorkspace(db).state.executions[0]
  assert.equal(parked.currentNodeId,timer)
  assert.deepEqual(records(),[])
  const due=Date.parse(parked.updatedAt)+3600000
  await Promise.all([tickTimers(db,due),tickTimers(db,due)])
  assert.deepEqual(records().map(r=>r.Amount),[5.25,13])
  assert.equal(readWorkspace(db).state.requests[0].status,'approved')
  assert.equal(db.prepare("SELECT count(*) AS n FROM writes WHERE status='INSERT'").get()?.n,1)
  assert.equal(db.prepare("SELECT actor FROM audit WHERE action='INSERT'").get()?.actor,null)
})

test('timers survive restart, advance once, skip cancelled requests and issue scoped notices',async t=>{
  const {db,call,command}=await fixture(t)
  const run=async (actor:string,c:object)=>{
    const response=await command(actor,c)
    const data=await response.json() as {error?:string;result:{id:string}}
    assert.equal(response.status,200,data.error)
    return data.result?.id
  }
  const workflowId=await run('Admin',{action:'createProcess',name:'Service',template:'general'})
  const add=(type:string)=>run('Admin',{action:'addWorkflowNode',workflowId,type,position:{x:800,y:20}})
  const timer=await add('timer')
  const notify=await add('notify')
  const configure=(config:object)=>run('Admin',{action:'configureWorkflowNode',config:{workflowId,...config}})
  await configure({nodeId:timer,type:'timer',label:'Wait',minutes:10})
  await configure({nodeId:notify,type:'notify',label:'Update',message:'Ready for review'})
  await configure({nodeId:'approval',type:'approval',role:'Manager',label:'Review',deadline:2,reminder:20})
  await run('Admin',{action:'removeWorkflowEdge',workflowId,edgeId:'review'})
  for(const [sourceNodeId,targetNodeId] of [['form',timer],[timer,notify],[notify,'approval']]){
    await run('Admin',{action:'addWorkflowEdge',workflowId,sourceNodeId,targetNodeId})
  }
  await run('Admin',{action:'publish',workflowId})
  const submit={action:'submitRequest',workflowId,formData:{subject:'Monitor'}}
  const cancelled=await run('Requester',submit)
  await run('Requester',{action:'cancel',requestId:cancelled})
  const requestId=await run('Requester',submit)
  const before=readWorkspace(db)
  const execution=before.state.executions.find(e=>e.requestId===requestId)!
  assert.equal(execution.currentNodeId,timer)
  const due=Date.parse(execution.updatedAt)+600000
  const get=async (role:string,body?:object)=>{
    const response=await call(role,body?'notifications/read':'notifications',body)
    assert.equal(response.status,200)
    return (await response.json() as {items:Notice[]}).items
  }
  await tickTimers(db,due-1)
  assert.equal(readWorkspace(db).revision,before.revision)
  assert.deepEqual(await get('Manager'),[])
  assert.deepEqual(await get('Requester'),[])
  const folder=mkdtempSync(join(tmpdir(),'timer-'))
  t.after(()=>rmSync(folder,{recursive:true}))
  const path=join(folder,'restart.sqlite')
  db.prepare('VACUUM INTO ?').run(path)
  const reopened=openDatabase(path)
  try{
    await tickTimers(reopened,due)
    const resumed=readWorkspace(reopened)
    assert.equal(resumed.state.executions.at(-1)?.currentNodeId,'approval')
    assert.equal(resumed.state.historyEvents.filter(h=>h.type==='timer-fired').length,1)
  }finally{reopened.close()}
  await Promise.all([tickTimers(db,due),tickTimers(db,due)])
  const after=readWorkspace(db)
  assert.equal(after.revision,before.revision+1)
  assert.equal(after.state.historyEvents.filter(h=>h.type==='timer-fired').length,1)
  assert.equal(after.state.executions[0].status,'cancelled')
  assert.equal(db.prepare("SELECT actor FROM audit WHERE action='timer'").get()?.actor,null)
  const updates=await get('Requester')
  assert.deepEqual(updates.map(n=>n.message),['Ready for review'])
  assert.deepEqual(await get('Designer'),[])
  assert.deepEqual(await get('Designer',{userId:'Designer',ids:[updates[0].id]}),[])
  assert.equal((await call('Designer','notifications/read',{userId:'Requester',ids:[updates[0].id]})).status,400)
  assert.equal(db.prepare('SELECT count(*) AS n FROM read_notices').get()?.n,0)
  const [task]=await get('Manager')
  assert.equal(task.kind,'assigned')
  assert.equal(task.requestId,requestId)
  await get('Manager',{userId:'Manager',ids:[task.id]})
  assert.equal((await get('Manager'))[0].read,true)
  assert.equal((await get('Requester'))[0].read,false)
  assert.equal(readWorkspace(db).revision,after.revision)
  const now=Date.parse(after.state.executions.at(-1)!.updatedAt)
  const at=(minutes:number)=>noticesFor(after.state,{id:'Manager',name:'M',role:'Manager'},now+minutes*60000)[0]
  assert.equal(at(99).kind,'assigned')
  assert.equal(at(100).kind,'soon')
  assert.equal(at(120).kind,'late')
  assert.equal(new Set([at(99).id,at(100).id,at(120).id]).size,3)
  await run('Manager',{action:'approve',executionId:execution.id})
  assert.deepEqual(await get('Manager'),[])
  assert.equal((await get('Requester'))[0].message,'Talebiniz onaylandı')
})

test('a changed request rejects stale actions even when the workspace revision is current',async t=>{
  const {db,command,call}=await fixture(t)
  const workflowId=readWorkspace(db).state.workflows[0].id
  const submit={action:'submitRequest',workflowId,formData:{product:'Desk',quantity:1,unitPrice:1}}
  for(let i=0;i<2;i++)assert.equal((await command('Requester',submit)).status,200)
  const {state,revision}=readWorkspace(db)
  const [a,b]=state.executions
  const event=(e:Execution)=>state.historyEvents.findLast(h=>h.executionId===e.id)!.id
  const decide=(e:Execution,version:number,lastEventId?:string,actor='Manager')=>call(actor,'commands',{
    userId:actor,revision:version,lastEventId,command:{action:'approve',executionId:e.id},
  })
  assert.equal((await command('Requester',{action:'comment',requestId:a.requestId,comment:'Please review'})).status,200)
  assert.equal((await decide(a,revision,event(a))).status,409)
  assert.equal((await decide(a,revision+1,event(a))).status,409)
  assert.equal((await decide(b,revision)).status,409)
  assert.equal((await decide(b,revision,event(a))).status,409)
  assert.equal((await decide(b,revision+5,event(b))).status,409)
  assert.equal((await decide(b,revision,event(b),'Requester')).status,403)
  assert.equal((await call('Admin','commands',{userId:'Admin',revision,lastEventId:event(b),
    command:{action:'createProcess',template:'general',name:'Other'}})).status,409)
  const results=await Promise.all([decide(b,revision,event(b)),decide(b,revision,event(b))])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
  const after=readWorkspace(db)
  assert.equal(after.revision,revision+2)
  assert.equal(after.state.historyEvents.filter(h=>h.type==='approved').length,1)
  assert.equal(after.state.requests[0].status,'in-progress')
  assert.equal(after.state.requests[1].status,'approved')
})

test('conditional polling respects session, profile, assignment expiry and changes on another task',async t=>{
  const {db,command,call}=await fixture(t)
  const now=Date.now()
  t.mock.timers.enable({apis:['Date'],now})
  db.exec("INSERT INTO users VALUES ('Peer','peer','Peer','Manager','',x'00')")
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest('Peer'),'Peer',now+90000)
  const workflowId=readWorkspace(db).state.workflows[0].id
  await command('Requester',{action:'submitRequest',workflowId,formData:{product:'A',quantity:1,unitPrice:1}})
  const requestId=readWorkspace(db).state.requests[0].id
  await command('Manager',{action:'claim',requestId})
  const state=readWorkspace(db).state
  state.executions[0].updatedAt=new Date(now-86400000+5000).toISOString()
  db.prepare('UPDATE workspace SET state=?').run(JSON.stringify(state))
  const poll=async (id:string,watch='')=>{
    const r=await call(id,'state?watch='+encodeURIComponent(watch))
    assert.equal(r.status,200)
    return await r.json() as {userId:string;revision:number;watch:string;state?:AppState}
  }
  const peer=await poll('Peer')
  assert.equal(peer.state?.requests.length,0)
  assert.ok(peer.watch)
  const stable=await poll('Peer',peer.watch)
  assert.equal(stable.userId,'Peer')
  assert.ok(!Object.hasOwn(stable,'state'))
  assert.equal((await poll('Manager',peer.watch)).state?.requests.length,1)
  t.mock.timers.tick(5000)
  const expired=await poll('Peer',peer.watch)
  assert.equal(expired.revision,peer.revision)
  assert.equal(expired.state?.requests[0].id,requestId)
  assert.notEqual(expired.watch,peer.watch)
  db.prepare("INSERT INTO staff VALUES ('Peer',1,0,?)").run(JSON.stringify({department:'HR'}))
  const changed=await poll('Peer',expired.watch)
  assert.equal(changed.state?.personas[0].department,'HR')
  await command('Requester',{action:'submitRequest',workflowId,formData:{product:'B',quantity:1,unitPrice:1}})
  const next=await poll('Peer',changed.watch)
  assert.equal(next.state?.requests.length,2)
  db.exec("UPDATE staff SET active=0 WHERE user_id='Peer'")
  assert.equal((await call('Peer','state?watch='+next.watch)).status,401)
})

test('parallel forms and lost responses preserve distinct submissions and never duplicate a request',async t=>{
  const {db,call}=await fixture(t)
  const workflowId=readWorkspace(db).state.workflows[0].id
  db.exec("INSERT INTO users VALUES ('Other','other','Other','Requester','',x'00')")
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest('Other'),'Other',Date.now()+90000)
  const formData={product:'Device',quantity:1,unitPrice:2}
  const submit=(submissionId:string,extra:object={},userId='Requester')=>call(userId,'commands',{userId,revision:0,
    command:{action:'submitRequest',workflowId,formData,submissionId,...extra}})
  const one=crypto.randomUUID(),two=crypto.randomUUID()
  assert.equal((await submit(one,{formData:{}})).status,422)
  const responses=await Promise.all([submit(one),submit(one),submit(two)])
  const results=await Promise.all(responses.map(async r=>{
    assert.equal(r.status,200)
    return await r.json() as {replayed:boolean;result:Request}
  }))
  assert.equal(results[0].result.id,results[1].result.id)
  assert.notEqual(results[0].result.id,results[2].result.id)
  assert.equal(results.filter(r=>r.replayed).length,1)
  const retry=await submit(one,{formData:{unitPrice:2,product:'Device',quantity:1}})
  assert.equal(retry.status,200)
  assert.equal((await retry.json() as {replayed:boolean}).replayed,true)
  assert.equal((await submit(one,{formData:{...formData,quantity:3}})).status,409)
  assert.equal((await submit(one,{sourceId:results[0].result.id})).status,409)
  assert.equal((await submit(one,{},'Manager')).status,403)
  const peer=await submit(one,{},'Other')
  assert.equal(peer.status,200)
  const data=await peer.json() as {state:AppState;result:Request}
  assert.equal(data.state.requests.length,1)
  assert.equal(data.result.ownerId,'Other')
  assert.ok(!JSON.stringify(data).includes(one))
  const stored=readWorkspace(db)
  assert.equal(stored.state.requests.length,3)
  assert.equal(stored.revision,3)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audit').get()?.n,3)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM submissions').get()?.n,3)
})

test('row filters scope fresh SQL values per parent and cannot be bypassed at submission',async t=>{
  const {command,call}=await fixture(t)
  const lookup=await (await call('Admin','studio/sources',{connection:'IstraFlow',table:'Stoklar',name:'Stock',valueColumn:'Kod',labelColumn:'Ad',extra:['Fiyat','Grup'],filters:[],descending:false,limit:10})).json() as {id:string}
  const created=await (await command('Admin',{action:'createProcess',name:'Scoped stock',template:'order'})).json() as {result:Workflow}
  const workflowId=created.result.id
  const form=created.result.nodes.find(n=>n.type==='form')!
  const fields=form.config.fields
  const items=fields.find(f=>f.key==='items')!
  items.lookupId=lookup.id
  const grid=items.grid!
  grid[0]={...grid[0],type:'lookup',rowFilter:{key:'group',column:'Grup'}}
  grid[2].bind='Fiyat'
  grid.unshift({key:'group',label:'Category',type:'select',required:true,choices:['Ağ','Donanım']})
  const configure=()=>command('Admin',{action:'configureWorkflowNode',config:{nodeId:form.id,workflowId,type:'form',label:'Items',fields}})
  grid[0].review=true
  assert.equal((await configure()).status,422)
  grid[0].review=false
  assert.equal((await configure()).status,200)
  assert.equal((await command('Admin',{action:'publish',workflowId})).status,200)
  const row={group:'Ağ',product:'STK003',units:'2'}
  const rows=[row,{group:'Donanım',product:'STK001',units:'1'}]
  const query=async (rows:object[])=>call('Requester','options/'+workflowId,{values:{items:JSON.stringify(rows)}})
  assert.equal((await query([{group:'invalid'}])).status,422)
  const list=await (await query([...rows,row])).json() as Record<string,{rowValue:string;value:string}[]>
  assert.equal(list[lookup.id].length,3)
  assert.deepEqual(list[lookup.id].filter(o=>o.rowValue==='Ağ').map(o=>o.value),['STK003'])
  const submit=(first:object)=>command('Requester',{action:'submitRequest',workflowId,formData:{subject:'Order',items:JSON.stringify([first,rows[1]])}})
  assert.equal((await submit({...row,product:'STK001'})).status,422)
  assert.equal((await submit({...row,price:'7'})).status,422)
  const result=await submit(row)
  assert.equal(result.status,200)
  assert.equal((await result.json() as {result:Request}).result.formData.total,5085)
})

test('form rules compare numeric inputs and enforce incoming review permissions independent of edit order',async t=>{
  const {db,command}=await fixture(t)
  const workflowId=(await (await command('Admin',{action:'createProcess',template:'general',name:'Policy'})).json() as {result:Workflow}).result.id
  const configure=(config:object)=>command('Admin',{action:'configureWorkflowNode',config:{workflowId,label:'Policy',...config}})
  const fields=[
    {key:'method',type:'radio',label:'Method',required:true,choices:['Cash','Card']},
    {key:'amount',type:'number',label:'Amount',required:true},
    {key:'site',type:'url',label:'Site',required:true,visibleIf:{key:'amount',operator:'gte',value:'100'}},
    {key:'code',type:'text',label:'Code',required:false,reviewIf:{key:'method',operator:'eq',value:'Card'}}
  ]
  assert.equal((await configure({type:'form',nodeId:'form',fields})).status,200)
  assert.equal((await configure({type:'approval',nodeId:'approval',role:'Manager',editable:['code','method','amount']})).status,200)
  assert.equal((await command('Admin',{action:'publish',workflowId})).status,200)
  const submit=(method:string,amount:number,site='')=>command('Requester',{action:'submitRequest',workflowId,formData:{method,amount,site}})
  assert.equal((await submit('Cash',100,'file:///local')).status,422)
  assert.equal((await submit('Other',10)).status,422)
  assert.equal((await submit('Cash',99,'bad')).status,200)
  const approve=(edits:object)=>command('Manager',{action:'approve',executionId:readWorkspace(db).state.executions.at(-1)!.id,edits})
  assert.equal((await approve({method:'Card',code:'denied'})).status,422)
  assert.equal((await submit('Card',100,'https://example.org/')).status,200)
  assert.equal((await approve({amount:20})).status,422)
  assert.equal((await approve({code:'allowed'})).status,200)
  assert.equal(readWorkspace(db).state.requests.at(-1)?.formData.code,'allowed')
})

test('routing balances eligible branch members once, then falls back to the role pool',async t=>{
  const {db,command}=await fixture(t)
  const member=(id:string,branch:string,active=1,reset=0)=>{
    db.prepare('INSERT INTO staff VALUES (?,?,?,?)').run(id,active,reset,JSON.stringify({branch,roles:['Manager']}))
  }
  member('Requester','Bursa')
  member('Manager','Bursa')
  member('Finance Manager','Bursa')
  db.prepare("INSERT INTO users VALUES ('Inactive','disabled','Inactive','Manager','',x'00')").run()
  member('Inactive','Bursa',0)
  member('Designer','Bursa',1,1)
  const create=await command('Admin',{action:'createProcess',name:'Şube',template:'general'})
  const workflowId=(await create.json() as {result:Workflow}).result.id
  const config={type:'approval',label:'Şube',nodeId:'approval',workflowId,role:'Manager',routing:'branch'}
  assert.equal((await command('Admin',{action:'configureWorkflowNode',config})).status,200)
  assert.equal((await command('Admin',{action:'publish',workflowId})).status,200)
  const submit=async()=>{
    const response=await command('Requester',{action:'submitRequest',workflowId,formData:{subject:'Test'}})
    assert.equal(response.status,200)
    return readWorkspace(db).state.executions.at(-1)!
  }
  const first=await submit()
  assert.equal(first.delegateId,'Finance Manager')
  assert.equal((await command('Manager',{action:'approve',executionId:first.id})).status,403)
  assert.equal((await submit()).delegateId,'Manager')
  db.exec(`UPDATE staff SET profile='{"branch":"İzmir"}' WHERE user_id='Requester'`)
  assert.equal((await submit()).delegateId,undefined)
  const {state}=readWorkspace(db)
  assert.equal(state.executions[0].delegateId,first.delegateId)
  assert.equal(state.historyEvents.at(-1)?.data?.assignmentChecked,true)
})

test('a pinned subprocess keeps its vote threshold and does not grant source field rights',async t=>{
  const {db,command,call}=await fixture(t)
  assert.equal((await call('Admin','staff',{revision:0,role:'Hukuk'})).status,200)
  const create=async (name:string)=>{
    const response=await command('Admin',{action:'createProcess',name,template:'general'})
    return (await response.json() as {result:Workflow}).result.id
  }
  const sourceId=await create('İnceleme')
  const workflowId=await create('Başvuru')
  const insert={action:'insertSubprocess',sourceId,workflowId,edgeId:'review'}
  assert.equal((await command('Admin',insert)).status,422)
  const configure=async(id:string,extra:object)=>{
    const config={type:'approval',label:'Karar',nodeId:'approval',workflowId:id,role:'Manager',...extra}
    assert.equal((await command('Admin',{action:'configureWorkflowNode',config})).status,200)
  }
  const publish=async(id:string,expected=200)=>assert.equal((await command('Admin',{action:'publish',workflowId:id})).status,expected)
  await configure(sourceId,{editable:['subject']})
  await publish(sourceId)
  assert.equal((await command('Requester',insert)).status,403)
  assert.equal((await command('Admin',{...insert,edgeId:'entry'})).status,422)
  assert.equal((await command('Admin',insert)).status,200)
  const copied=readWorkspace(db).state.workflows.at(-1)!.nodes.at(-1)!
  assert.ok(copied.type==='approval')
  assert.match(copied.label!,/İnceleme v1/)
  assert.equal(copied.config.editable,undefined)
  assert.equal((await command('Admin',{action:'archive',workflowId:sourceId})).status,200)
  const parallel=['Finance Manager','Hukuk']
  await configure(workflowId,{parallel,quorum:4})
  await publish(workflowId,422)
  await configure(workflowId,{parallel,quorum:2})
  await publish(workflowId)
  assert.equal((await command('Admin',insert)).status,403)
  const submit=async()=>{
    const response=await command('Requester',{action:'submitRequest',workflowId,formData:{subject:'Test'}})
    assert.equal(response.status,200)
    const execution=readWorkspace(db).state.executions.at(-1)!
    assert.equal(execution.currentNodeId,copied.id)
    return {action:'approve',executionId:execution.id}
  }
  const approve=await submit()
  assert.equal((await command('Manager',{...approve,edits:{subject:'No'}})).status,422)
  assert.equal((await command('Manager',approve)).status,200)
  assert.equal((await command('Manager',approve)).status,200)
  assert.equal((await command('Manager',approve)).status,403)
  assert.equal(readWorkspace(db).state.executions.at(-1)?.votes?.length,1)
  assert.equal((await command('Finance Manager',approve)).status,200)
  assert.equal(readWorkspace(db).state.requests.at(-1)?.status,'approved')
  const next=await submit()
  await command('Manager',next)
  await command('Manager',next)
  assert.equal((await command('Finance Manager',{...next,action:'reject',comment:'Kontrol eksik'})).status,200)
  assert.equal(readWorkspace(db).state.requests.at(-1)?.status,'rejected')
})

test('scheduled mail batches only fresh authorized notices and holds uncertain deliveries for review',async t=>{
  const {deliverMail}=await import('./mail.ts')
  const {db,command,call}=await fixture(t)
  const workflowId=readWorkspace(db).state.workflows[0].id
  const submit=async()=>assert.equal((await command('Requester',{action:'submitRequest',workflowId,
    formData:{product:'Private order',quantity:1,unitPrice:5}})).status,200)
  await submit()
  const list=await call('Manager','notifications')
  const [old]=(await list.json() as {items:Notice[]}).items
  assert.equal((await call('Manager','notifications/read',{userId:'Manager',ids:[old.id]})).status,200)
  await submit()
  await submit()
  db.prepare("INSERT INTO staff VALUES ('Designer',0,0,?)").run(JSON.stringify({roles:['Manager']}))
  db.prepare("INSERT INTO staff VALUES ('Admin',1,1,?)").run(JSON.stringify({roles:['Manager']}))
  const config={since:new Date(0).toISOString(),portal:'https://portal.example.org/',
    recipients:['Admin','Designer','Requester','Manager'].map(userId=>({userId,email:userId+'@example.org'}))}
  const sent:{to:string;text:string}[]=[]
  const send=async (msg:{to:string;text:string})=>{sent.push(msg)}
  const revision=readWorkspace(db).revision
  await deliverMail(db,{...config,since:'2099-01-01T00:00:00Z'},send)
  assert.equal(sent.length,0)
  await Promise.all([deliverMail(db,config,send),deliverMail(db,config,send)])
  assert.equal(sent.length,1)
  assert.equal(sent[0].to,'Manager@example.org')
  assert.match(sent[0].text,/Yeni görev: 2/)
  assert.doesNotMatch(sent[0].text,/Private order|Requester/)
  assert.equal(readWorkspace(db).revision,revision)
  assert.equal(db.prepare("SELECT count(*) n FROM mail_deliveries WHERE status='accepted'").get()?.n,2)
  await submit()
  assert.deepEqual(await deliverMail(db,config,async()=>{throw new Error('timeout')}),{accepted:0,check:1})
  db.exec("UPDATE staff SET reset=0,profile='{}' WHERE user_id='Admin'")
  const totals=await (await call('Admin','reports')).json() as {mail:object}
  assert.deepEqual(totals.mail,{accepted:1,review:1,sending:0})
  const folder=mkdtempSync(join(tmpdir(),'mail-'))
  t.after(()=>rmSync(folder,{recursive:true}))
  const file=join(folder,'reopened.db')
  db.prepare('VACUUM INTO ?').run(file)
  const copy=openDatabase(file)
  t.after(()=>copy.close())
  assert.deepEqual(await deliverMail(copy,config,send),{accepted:0,check:0})
  assert.equal(copy.prepare("SELECT count(*) n FROM mail_deliveries WHERE status='check'").get()?.n,1)
  assert.equal(sent.length,1)
})

test('schema 8 upgrades preserve read receipts and add an empty mail journal',t=>{
  const folder=mkdtempSync(join(tmpdir(),'mail-schema-'))
  t.after(()=>rmSync(folder,{recursive:true}))
  const file=join(folder,'mail.db')
  const old=openDatabase(file)
  old.exec(`DROP TABLE mail_deliveries; PRAGMA user_version=8;
    INSERT INTO users VALUES ('user','test','Name','Manager','',x'00');
    INSERT INTO read_notices VALUES ('user','last')`)
  old.close()
  const next=openDatabase(file)
  t.after(()=>next.close())
  assert.equal(next.prepare('PRAGMA user_version').get()?.user_version,12)
  assert.equal(next.prepare('SELECT notice FROM read_notices').get()?.notice,'last')
  assert.equal(next.prepare('SELECT count(*) n FROM mail_deliveries').get()?.n,0)
})

test('form widths, sections and conditional requirements survive publishing and constrain approval edits', async t => {
  const {command,db}=await fixture(t)
  const draft=await command('Admin',{action:'createProcess',name:'Bakım',template:'general'})
  const workflowId=(await draft.json() as {result:Workflow}).result.id
  const configure=(config:object)=>command('Admin',{action:'configureWorkflowNode',config:{workflowId,...config}})
  const save=(fields:object[])=>configure({type:'form',label:'Bakım',nodeId:'form',fields})
  const subject={type:'text',key:'subject',label:'Konu',required:true,span:8,half:true,section:'Bilgiler'}
  const priority={type:'select',key:'priority',label:'Öncelik',required:true,span:4,section:'Bilgiler',choices:['Normal','Acil']}
  const reason={type:'textarea',key:'reason',label:'Gerekçe',required:false,half:true,newRow:true,
    placeholder:' Sorunu yazın ',help:' Arızayı anlatın ',requiredIf:{key:'priority',value:'Acil'}}
  for (const span of [2,4.5,13]) assert.equal((await save([{...subject,span}])).status,400)
  assert.equal((await save([subject,priority,{...reason,requiredIf:{key:'reason',value:'Acil'}}])).status,422)
  assert.equal((await save([subject,priority,{...reason,required:true}])).status,422)
  assert.equal((await save([subject,priority,reason])).status,200)
  assert.equal((await configure({type:'approval',nodeId:'approval',label:'Onay',role:'Manager',editable:['priority','reason']})).status,200)
  assert.equal((await command('Admin',{action:'publish',workflowId})).status,200)
  const submit=(priority:string)=>command('Requester',{action:'submitRequest',workflowId,formData:{subject:'Motor',priority}})
  assert.equal((await submit('Acil')).status,422)
  assert.equal(readWorkspace(db).state.requests.length,0)
  assert.equal((await submit('Normal')).status,200)
  const execution=readWorkspace(db).state.executions[0]
  const form=execution.workflowSnapshot.nodes.find(n=>n.type==='form')
  assert.ok(form?.type==='form')
  const fields=form.config.fields
  assert.equal(fields[0].span,8)
  assert.equal(fields[0].half,undefined)
  assert.equal(fields[1].section,'Bilgiler')
  assert.equal(fields[2].half,true)
  assert.equal(fields[2].newRow,true)
  assert.equal(fields[2].placeholder,'Sorunu yazın')
  assert.equal(fields[2].help,'Arızayı anlatın')
  assert.deepEqual(fields[2].requiredIf,reason.requiredIf)
  const approve=(edits:object)=>command('Manager',{action:'approve',executionId:execution.id,edits})
  assert.equal((await approve({priority:'Acil'})).status,422)
  assert.equal((await approve({priority:'Acil',reason:'Hat durdu'})).status,200)
})

test('linked dates and digit masks reject malformed submissions and retain leading zeroes',async t=>{
  const {command,db}=await fixture(t)
  const created=await command('Admin',{action:'createProcess',name:'Maintenance',template:'general'})
  const workflowId=(await created.json() as {result:Workflow}).result.id
  const save=(fields:object[])=>command('Admin',{action:'configureWorkflowNode',config:{type:'form',label:'Plan',nodeId:'form',workflowId,fields}})
  const start={type:'date',key:'startDate',label:'Start',required:false}
  const end={...start,key:'endDate',label:'End',dateFrom:'startDate'}
  const code={type:'text',key:'code',label:'Code',required:true,mask:'####-####'}
  assert.equal((await save([end,start])).status,422)
  assert.equal((await save([{...code,mask:'[0-9]+'}])).status,422)
  assert.equal((await save([start,end,code])).status,200)
  assert.equal((await command('Admin',{action:'publish',workflowId})).status,200)
  const submit=(formData:object)=>command('Requester',{action:'submitRequest',workflowId,formData:{code:'0012-0345',...formData}})
  const startDate='2027-03-01'
  for(const data of [{startDate},{endDate:startDate},{startDate,endDate:'2027-02-28'},{code:'00120345'},{code:'0012-03456'}]){
    assert.equal((await submit(data)).status,422)
  }
  assert.equal((await submit({startDate,endDate:startDate})).status,200)
  assert.equal(readWorkspace(db).state.requests[0].formData.code,'0012-0345')
})

test('responsive editors are typed and enforce rating and range limits before storage', async (t) => {
  const { command, db } = await fixture(t)
  const draft = await command('Admin', { action: 'createProcess', name: 'Feedback', template: 'general' })
  const workflowId = ((await draft.json()) as { result: Workflow }).result.id
  const save = (fields: object[]) =>
    command('Admin', {
      action: 'configureWorkflowNode',
      config: { type: 'form', label: 'Details', workflowId, nodeId: 'form', fields },
    })
  const score = {
    type: 'number',
    required: true,
    label: 'Score',
    key: 'score',
    widget: 'rating',
    tabletSpan: 6,
    phoneSpan: 12,
    framed: true,
  }
  const progress = { ...score, key: 'progress', label: 'Progress', widget: 'range' }
  for (const invalid of [{ tabletSpan: 13 }, { phoneSpan: 1 }, { widget: 'unknown' }]) {
    assert.equal((await save([{ ...score, ...invalid }])).status, 400)
  }
  assert.equal((await save([{ ...score, type: 'text' }])).status, 422)
  assert.equal((await save([score, progress])).status, 200)
  assert.equal((await command('Admin', { action: 'publish', workflowId })).status, 200)
  const submit = (score: number, progress: number) =>
    command('Requester', {
      action: 'submitRequest',
      workflowId,
      formData: { score, progress },
    })
  for (const [score, progress] of [
    [0, 30],
    [1.5, 100],
    [6, 0],
    [1, 101],
    [2, 53.5],
  ]) {
    assert.equal((await submit(score, progress)).status, 422)
  }
  assert.equal(readWorkspace(db).state.requests.length, 0)
  assert.equal((await submit(5, 0)).status, 200)
  const form = readWorkspace(db).state.executions[0].workflowSnapshot.nodes.find((n) => n.type === 'form')
  assert.ok(form?.type === 'form')
  assert.deepEqual(form.config.fields[0], score)
})

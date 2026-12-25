import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { digest, signIn } from './auth.ts'
import { createApp } from './api.ts'
import { openDatabase, readWorkspace } from './database.ts'
import { applyMutation, compileWrite, runWrites } from './mutation.ts'
import { parseMutation } from '../src/domain/mutation.ts'
import type { Workflow, AppState, Request, Execution } from '../src/domain/types.ts'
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
  await configure({type:'sql',nodeId:node.id,label:'Sync',connection:'ERP',statement})
  await design({action:'removeWorkflowEdge',workflowId,edgeId:'finish'})
  for (const [sourceNodeId,targetNodeId] of [['approval',node.id],[node.id,'end']]) {
    await design({action:'addWorkflowEdge',workflowId,sourceNodeId,targetNodeId})
  }
  await design({action:'publish',workflowId})
  assert.equal((await call('Requester','options/'+workflowId)).status,200)
  const submit=(city:string)=>command('Requester',{action:'submitRequest',workflowId,formData:{subject:'initial',city}})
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

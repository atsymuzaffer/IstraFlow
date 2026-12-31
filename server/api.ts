import { exportPackage, loadPackage } from './packages.ts'
import { mailbox, receive, pendingMail, closeMail } from './incoming.ts'
import {fromEnvironment,installEntra,cookieValue} from './entra.ts'
import {uploadFile, readFileFor} from './formFiles.ts'
import { board,saveBoard,runInput,runReport } from './boards.ts'
import {leaveList,changeLeave} from './coverage.ts'
import {changeSchedule,mySchedules} from './schedules.ts'
import { publicEndpoints } from './delivery.ts'
import { formFieldsOf } from '../src/domain/engine.ts'
import { visibleFields, projectValues } from '../src/domain/formAccess.ts'
import { tableUsage } from './usage.ts'
import { inspectReviewedTarget, reviewWrite, writeJournal } from './writeReviews.ts'
import { workspaceView, currentView } from './workspaceView.ts'
import { notifications } from './notifications.ts'
import { report, csvReport } from './reports.ts'
import { z } from 'zod'
import { driveProcesses } from './processes.ts'
import { inspectWrite } from './mutation.ts'
import { permitted, hasRole, inAudience, isActive, canStartProcess } from '../src/domain/access.ts'
import { activate, auditLog, directory, updateStaff } from './staff.ts'
import express from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { currentUser, digest, lifetime, signIn } from './auth.ts'
import { dispatch, findReplay, visibleState } from './commands.ts'
import { columns, connections, formOptions, listLookups, parseLookup, queryLookup, saveLookup } from './lookup.ts'
import { findWorkflow } from './workflows.ts'
import { Problem, readWorkspace } from './database.ts'

export function createApp(db: DatabaseSync, entra=fromEnvironment()) {
  const app = express()
  app.disable('x-powered-by')
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      'Cache-Control': 'no-store',
    })
    next()
  })
  app.use('/api', (req, _res, next) => {
    // Only same-origin script can set this header without a CORS preflight.
    if (req.method !== 'GET' && (req.get('X-Istra') !== '1' || !req.is('application/json'))) {
      throw new Problem(403, 'Geçersiz istek.')
    }
    next()
  })
  app.use(['/api/files','/api/form-files'], (req, _res, next) => {
    currentUser(db, token(req))
    next()
  }, express.json({ limit: '1400kb', inflate: false }))
  app.use('/api', express.json({ limit: '256kb', inflate: false }))

  const secure = process.env.ISTRA_SECURE === '1'
  const cookie = secure ? '__Host-istra' : 'istra'
  const options = { httpOnly: true, sameSite: 'strict' as const, secure, path: '/' }
  function token(req: express.Request) {
    const value=cookieValue(req.headers.cookie,cookie)
    if(value.startsWith('sso.') && (!entra || !value.startsWith(entra.sessionPrefix))) return ''
    return value
  }
  installEntra(app,db,entra,secure,cookie)
  app.get('/api/packages/:id',(req,res)=>res.json(exportPackage(db,currentUser(db,token(req)),req.params.id)))
  app.post('/api/packages/preview',(req,res)=>res.json(loadPackage(db,currentUser(db,token(req)),req.body,false)))
  app.post('/api/packages/import',(req,res)=>res.json(loadPackage(db,currentUser(db,token(req)),req.body,true)))
  const inbox = mailbox()
  app.post('/api/mail/incoming', (req,res) => {
    receive(db,inbox,req.get('Authorization'),req.body)
    res.sendStatus(204)
  })
  app.get('/api/mail', (req,res) => res.json(pendingMail(db,currentUser(db,token(req)))))
  app.get('/api/mail/:id', (req,res) => res.json(pendingMail(db,currentUser(db,token(req)),req.params.id)[0]))
  app.post('/api/mail/:id/discard', (req,res) => {
    const actor=currentUser(db,token(req))
    pendingMail(db,actor,req.params.id)
    closeMail(db,actor,req.params.id)
    res.sendStatus(204)
  })

  // Bound password derivation work even when many requests arrive concurrently.
  let running = 0
  const attempts = new Map<string, number[]>()
  app.post('/api/login', async (req, res) => {
    const now = Date.now()
    const ip = req.ip ?? ''
    const recent = (attempts.get(ip) ?? []).filter(t => now - t < 60_000)
    if (running >= 4 || recent.length >= 20) throw new Problem(429, 'Bir dakika sonra tekrar deneyin.')
    attempts.set(ip, [...recent, now])
    running++
    try {
      const session = await signIn(db, req.body, entra?.users)
      db.prepare('DELETE FROM sessions WHERE digest=?').run(digest(token(req)))
      res.cookie(cookie, session, { ...options, maxAge: lifetime }).sendStatus(204)
    } finally {
      running--
    }
  })
  app.post('/api/logout', (req, res) => {
    db.prepare('DELETE FROM sessions WHERE digest=?').run(digest(token(req)))
    res.clearCookie(cookie, options).sendStatus(204)
  })
  app.get('/api/leave',(req,res)=>res.json(leaveList(db,currentUser(db,token(req)))))
  app.post('/api/leave',(req,res)=>res.json(changeLeave(db,currentUser(db,token(req)),req.body)))
  app.get('/api/staff', (req,res) => res.json(directory(db,currentUser(db, token(req)))))
  app.post('/api/staff', async (req,res) => res.json(await updateStaff(db, () => currentUser(db, token(req)), req.body)))
  app.post('/api/activate', async (req,res) => {
    await activate(db, () => currentUser(db, token(req), true), req.body)
    res.clearCookie(cookie, options).sendStatus(204)
  })
  app.get('/api/board',(req,res)=>res.json(board(db,currentUser(db,token(req)))))
  app.post('/api/board',(req,res)=>res.json(saveBoard(db,currentUser(db,token(req)),req.body)))
  app.post('/api/board/run',async(req,res)=>{
    const actor=currentUser(db,token(req))
    const input=runInput.safeParse(req.body)
    if(!input.success)throw new Problem(400,'Geçersiz rapor.')
    const {spec,format}=input.data
    if(format!=='json'&&!permitted(actor,'export'))throw new Problem(403,'Rapor indirme yetkiniz yok.')
    const table=await runReport(db,actor,spec)
    function recheck(){
      if(JSON.stringify(currentUser(db,token(req)))!==JSON.stringify(actor))throw new Problem(403,'Oturum değişti.')
    }
    recheck()
    if(format==='json')return res.json(table)
    const {excel,pdf}=await import('./boardExport.ts')
    const bytes=format==='pdf'?await pdf(spec.title,table):excel(table)
    recheck()
    res.attachment('IstraFlow.'+format).send(bytes)
  })
  app.get('/api/reports', (req,res)=>res.json(report(db,currentUser(db,token(req)))))
  app.get('/api/reports/writes', (req, res) => {
    res.json(writeJournal(db, currentUser(db, token(req)), req.query))
  })
  app.post('/api/reports/writes/inspect', async (req, res) => {
    res.json(await inspectReviewedTarget(db, () => currentUser(db, token(req)), req.body))
  })
  app.post('/api/reports/writes', (req, res) => {
    res.json(reviewWrite(db, () => currentUser(db, token(req)), req.body))
  })
  app.get('/api/reports.csv', (req,res)=>res.attachment('IstraFlow.csv').type('text/csv').send(csvReport(db,currentUser(db,token(req)))))
  app.get('/api/audit', (req,res) => {
    if (!permitted(currentUser(db,token(req)), 'audit')) throw new Problem(403, 'Yetkiniz yok.')
    res.json(auditLog(db))
  })
  app.get('/api/notifications', (req,res) => res.json(notifications(db,currentUser(db,token(req)))))
  app.post('/api/notifications/read',(req,res) => {
    const actor=currentUser(db,token(req))
    const parsed=z.object({userId:z.string(),ids:z.array(z.string().max(256)).max(100)}).safeParse(req.body)
    if(!parsed.success || parsed.data.userId!==actor.id) throw new Problem(400,'Bildirim seçimini kontrol edin.')
    res.json(notifications(db,actor,parsed.data.ids))
  })
  app.get('/api/state', (req, res) => {
    const actor = currentUser(db, token(req))
    res.json(workspaceView(db,actor,req.query.watch))
  })
  app.post('/api/form-files',(req,res)=>res.json(uploadFile(db,currentUser(db,token(req)),req.body)))
  app.get('/api/form-files/:id',(req,res)=>{
    const actor=currentUser(db,token(req))
    const file=readFileFor(db,actor,req.params.id,()=>visibleState(readWorkspace(db).state,actor))
    if(req.query.info==='1')return res.json({name:file.name,type:file.type})
    res.attachment(file.name).type(file.type).send(file.bytes)
  })
  app.get('/api/files/:id', (req, res) => {
    const actor = currentUser(db, token(req))
    const state = visibleState(readWorkspace(db).state, actor)
    if (!state.historyEvents.some(e => e.type === 'attached' && e.data?.fileId === req.params.id)) {
      throw new Problem(404, 'Dosya bulunamadı.')
    }
    const file = db.prepare('SELECT name,content FROM files WHERE id=?').get(req.params.id)
    if (!file) throw new Problem(404, 'Dosya bulunamadı.')
    res.attachment(String(file.name)).type('application/octet-stream').send(Buffer.from(file.content as Uint8Array))
  })
  app.post('/api/files', (req, res) => {
    if (req.body?.command?.action !== 'attach') throw new Problem(400, 'Dosya bekleniyor.')
    res.json(dispatch(db, currentUser(db, token(req)), req.body))
  })
  function admin(req: express.Request) {
    const actor = currentUser(db, token(req))
    if (!permitted(actor, 'sources')) throw new Problem(403, 'Bu işlem için yetkiniz yok.')
    return actor
  }
  app.get('/api/studio/endpoints',(req,res)=>{
    writeDesigner(req)
    res.json(publicEndpoints())
  })
  app.get('/api/studio/sources', (req, res) => {
    admin(req)
    res.json({ connections: connections(), lookups: listLookups(db) })
  })
  app.get('/api/studio/columns', async (req, res) => {
    admin(req)
    const { connection, table } = req.query
    if (typeof connection !== 'string' || typeof table !== 'string') throw new Problem(400, 'Tablo seçin.')
    res.json(await columns(connection, table))
  })
  app.post('/api/studio/usage', async (req, res) => {
    const viewer = admin(req)
    const input = z.strictObject({
      connection:z.string().min(1).max(128),table:z.string().min(1).max(128),
    }).safeParse(req.body)
    if (!input.success) throw new Problem(400,'Bağlantı ve tablo seçin.')
    const {connection,table} = input.data
    const schema = await columns(connection,table)
    const names = schema.map(c=>c.name)
    const actor = admin(req)
    const source = connections().find(c=>c.id===connection && c.tables.includes(table))
    if (!source || viewer.id!==actor.id) throw new Problem(403,'Bu işlem için yetkiniz yok.')
    res.json({...tableUsage(db,actor,connection,table,names,source.writable.includes(table)),schema})
  })
  function writeDesigner(req:express.Request) {
    const actor = admin(req)
    if (!permitted(actor,'write') || !permitted(actor,'design')) throw new Problem(403,'SQL yazma yetkiniz yok.')
  }
  app.post('/api/studio/validate-write',async (req,res)=>{
    writeDesigner(req)
    const parsed=z.object({
      workflowId:z.string().min(1).max(128),
      connection:z.string().min(1).max(128),
      each:z.string().min(1).max(128).optional(),
      statement:z.string().min(1).max(4000),
    }).safeParse(req.body)
    if (!parsed.success) throw new Problem(400,'Bağlantı ve SQL komutunu kontrol edin.')
    const graph=findWorkflow(readWorkspace(db).state,parsed.data.workflowId)
    const result=await inspectWrite(parsed.data,graph)
    writeDesigner(req)
    res.json(result)
  })
  app.post('/api/studio/preview', async (req, res) => {
    const actor = admin(req)
    res.json(await queryLookup(parseLookup(req.body), actor))
  })
  app.post('/api/studio/sources', async (req, res) => {
    const actor = admin(req)
    const definition = parseLookup(req.body)
    await queryLookup(definition, actor)
    res.status(201).json(saveLookup(db, admin(req), definition))
  })

  async function loadOptions(req: express.Request, id: string, input:unknown={}, clientView=true) {
    const actor = currentUser(db, token(req))
    if (!hasRole(actor, 'Requester')) throw new Problem(403, 'Bu işlem için yetkiniz yok.')
    const {state}=readWorkspace(db)
    const workflow = findWorkflow(state,id)
    if (!inAudience(actor,workflow)) throw new Problem(403,'Bu süreç için yetkiniz yok.')
    const correction=state.requests.some(r=>r.ownerId===actor.id && r.workflowId===id &&
      state.executions.some(e=>e.requestId===r.id && e.returned && e.status==='running'))
    if (!isActive(workflow) && !correction) throw new Problem(409, 'Bu sürüm artık yayında değil. Güncel sürümle yeni bir talep başlatın.')
    const result=await formOptions(db,actor,workflow, input && typeof input==='object' ? input as Record<string,unknown> : {},clientView)
    if (JSON.stringify(currentUser(db,token(req)))!==JSON.stringify(actor)) throw new Problem(403,'Oturum değişti.')
    return result
  }
  app.get('/api/schedules',(req,res)=>res.json(mySchedules(db,currentUser(db,token(req)))))
  app.post('/api/schedules',async(req,res)=>{
    await changeSchedule(db,()=>currentUser(db,token(req)),req.body)
    res.json({saved:true})
  })
  app.get('/api/catalog', (req, res) => {
    const actor = currentUser(db, token(req))
    if (!hasRole(actor, 'Requester')) throw new Problem(403, 'Yetkiniz yok.')
    const available = readWorkspace(db).state.workflows.filter(w => canStartProcess(actor, w))
    const families = new Set(db.prepare('SELECT family FROM pins WHERE user_id=?').all(actor.id).map(r => r.family))
    const draftTimes = new Map(db.prepare('SELECT workflow,updated FROM drafts WHERE user_id=?').all(actor.id)
      .map(r => [r.workflow, r.updated]))
    res.json({
      pinned: available.filter(w => families.has(w.familyId ?? w.id)).map(w => w.id),
      drafts: Object.fromEntries(available.filter(w => draftTimes.has(w.id)).map(w => [w.id, draftTimes.get(w.id)])),
    })
  })
  app.post('/api/catalog/:id', (req, res) => {
    const actor = currentUser(db, token(req))
    const workflow = findWorkflow(readWorkspace(db).state, req.params.id)
    if (!canStartProcess(actor, workflow)) {
      throw new Problem(403, 'Yetkiniz yok.')
    }
    if (typeof req.body?.pinned !== 'boolean') throw new Problem(400, 'Geçersiz seçim.')
    const statement = req.body.pinned ? 'INSERT OR IGNORE INTO pins VALUES (?,?)'
      : 'DELETE FROM pins WHERE user_id=? AND family=?'
    db.prepare(statement).run(actor.id, workflow.familyId ?? workflow.id)
    res.sendStatus(204)
  })
  app.route('/api/drafts/:id').get((req,res)=>{
    const actor=currentUser(db,token(req))
    if (!hasRole(actor,'Requester') || !inAudience(actor,findWorkflow(readWorkspace(db).state,req.params.id))) throw new Problem(403,'Yetkiniz yok.')
    const row=db.prepare('SELECT content FROM drafts WHERE user_id=? AND workflow=?').get(actor.id,req.params.id)
    const fields=visibleFields(formFieldsOf(findWorkflow(readWorkspace(db).state,req.params.id)),actor)
    res.json({values:row ? projectValues(fields,JSON.parse(String(row.content))) : null})
  }).post((req,res)=>{
    const actor=currentUser(db,token(req))
    const workflow=findWorkflow(readWorkspace(db).state,req.params.id)
    if (!canStartProcess(actor, workflow)) throw new Problem(403,'Yetkiniz yok.')
    const values=req.body?.values
    if (!values || Array.isArray(values) || typeof values!=='object' || !Object.values(values).every(v=>typeof v==='string')) throw new Problem(400,'Formu kontrol edin.')
    db.prepare('INSERT OR REPLACE INTO drafts VALUES (?,?,?,?)').run(actor.id,req.params.id,JSON.stringify(projectValues(visibleFields(formFieldsOf(workflow),actor),values)),new Date().toISOString())
    res.sendStatus(204)
  })
  app.post('/api/options/:id', async (req,res)=>{
    res.json(Object.fromEntries(await loadOptions(req,req.params.id,req.body?.values)))
  })
  app.get('/api/options/:id', async (req, res) => {
    res.json(Object.fromEntries(await loadOptions(req, req.params.id)))
  })
  app.post('/api/commands', async (req, res) => {
    const command = req.body?.command
    if (command?.action==='publish' && typeof command.workflowId==='string') {
      const actor=currentUser(db,token(req))
      if (!permitted(actor,'publish') || !permitted(actor,'design')) throw new Problem(403,'Yayın yetkiniz yok.')
      const graph=findWorkflow(readWorkspace(db).state,command.workflowId)
      for (const node of graph.nodes) {
        if (node.type!=='sql') continue
        writeDesigner(req)
        await inspectWrite(node.config,graph)
      }
    }
    if(command?.action==='submitRequest' && command.submissionId){
      const actor=currentUser(db,token(req))
      const prior=findReplay(db,actor,req.body,()=>currentView(db,actor))
      if(prior)return res.json(prior)
    }
    const values = command?.action === 'submitRequest' && typeof command.workflowId === 'string'
      ? await loadOptions(req, command.workflowId, command.formData, false) : undefined
    // Recheck session and workspace revision after all external I/O.
    const actor=currentUser(db,token(req))
    const {drive,...outcome}=dispatch(db, actor, req.body, values)
    if (drive) {
      await driveProcesses(db,actor,drive.id)
      const updated=readWorkspace(db)
      const view=visibleState(updated.state,currentUser(db,token(req)))
      const requestCommand=command.action==='submitRequest' || command.action==='cancel'
      return res.json({revision:updated.revision,state:view,result:requestCommand
        ? view.requests.find(r=>r.id===drive.requestId) : view.executions.find(e=>e.id===drive.id)})
    }
    res.json(outcome)
  })
  app.use(express.static('dist-team'))
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (res.headersSent) return _next(err)
    if (err instanceof Problem) return res.status(err.status).json({ error: err.message })
    if (err instanceof Error && 'status' in err && Number(err.status) < 500) {
      return res.status(Number(err.status)).json({ error: 'İstek gövdesi geçersiz.' })
    }
    console.error('Workspace operation failed', err instanceof Error ? err.name : 'unknown')
    res.status(500).json({ error: 'Sunucu işlemi tamamlayamadı.' })
  })
  return app
}

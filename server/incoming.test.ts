import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dispatch } from './commands.ts'
import { openDatabase, readWorkspace } from './database.ts'
import { pendingMail, receive, closeMail } from './incoming.ts'

test('mail remains private and deduplicated across retries, restart, rejection and review', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'istra-mail-'))
  const file = join(dir, 'team.sqlite')
  let db = openDatabase(file)
  t.after(() => {
    db.close()
    rmSync(dir, { force: true, recursive: true })
  })
  const person = (role: string, name: string) => {
    const id = randomUUID()
    db.prepare("INSERT INTO users VALUES(?,?,?,?, '',x'00')").run(id, name, name, role)
    return { id, name, role }
  }
  const admin = person('Admin', 'admin'),
    reviewer = person('Requester', 'reviewer'),
    other = person('Requester', 'other')
  const run = (command: object, actor = admin) =>
    dispatch(db, actor, { command, userId: actor.id, revision: readWorkspace(db).revision })
  const workflow = run({ action: 'createProcess', name: 'Mail', template: 'general' }).result!.id
  run({ action: 'publish', workflowId: workflow })
  const config = { workflow, to: 'review@example.org', user: reviewer.id, token: randomUUID() }
  const mail = {
    to: config.to,
    from: 'admin@example.org',
    messageId: '<123@example.org>',
    subject: 'Approve',
    text: '<script>approve()</script>',
  }
  const send = (data: object = mail) => receive(db, config, 'Bearer ' + config.token, data)
  assert.throws(() => receive(db, config, undefined, mail))
  assert.throws(() => receive(db, undefined, undefined, mail))
  assert.throws(() => send({ ...mail, action: 'approve' }))
  assert.throws(() => send({ ...mail, to: 'wrong@example.org' }))
  assert.throws(() => send({ ...mail, text: 'x'.repeat(8001) }))
  send()
  send({ ...mail, subject: 'changed' })
  const [draft] = pendingMail(db, reviewer)
  const id = String(draft.id)
  assert.equal(draft.subject, mail.subject)
  assert.equal(draft.body, null)
  assert.equal(pendingMail(db, reviewer, id)[0].body, mail.text)
  assert.equal(pendingMail(db, other).length, 0)
  assert.throws(() => pendingMail(db, other, id))
  assert.throws(() => closeMail(db, other, id))
  assert.equal(readWorkspace(db).state.requests.length, 0)
  assert.equal(pendingMail(db, { ...reviewer, role: 'Manager' }).length, 0)
  const submit = {
    action: 'submitRequest',
    workflowId: workflow,
    submissionId: id,
    mailId: id,
    formData: { subject: 'Edited' },
  }
  assert.throws(() => run(submit, other))
  assert.throws(() => run({ ...submit, submissionId: randomUUID() }, reviewer))
  assert.throws(() => run({ ...submit, formData: {} }, reviewer))
  assert.equal(pendingMail(db, reviewer).length, 1)
  const first = run(submit, reviewer)
  assert.equal(run(submit, reviewer).replayed, true)
  assert.throws(() => run({ ...submit, formData: { subject: 'different' } }, reviewer))
  assert.throws(() => closeMail(db, reviewer, id))
  const request = readWorkspace(db).state.requests[0]
  assert.equal(request.status, 'in-progress')
  assert.equal(request.ownerId, reviewer.id)
  assert.equal(request.formData.subject, 'Edited')
  const row = db.prepare('SELECT * FROM incoming_mail').get()!
  assert.equal(row.request_id, first.result!.id)
  assert.equal(row.body, '')
  db.close()
  db = openDatabase(file)
  send()
  assert.equal(pendingMail(db, reviewer).length, 0)
  const second = { ...mail, messageId: 'second' }
  send(second)
  const discard = String(pendingMail(db, reviewer)[0].id)
  closeMail(db, reviewer, discard)
  send(second)
  assert.throws(() => run({ ...submit, submissionId: discard, mailId: discard }, reviewer))
  assert.equal(pendingMail(db, reviewer).length, 0)
  assert.equal(readWorkspace(db).state.requests.length, 1)
})

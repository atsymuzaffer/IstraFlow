// Simulate a mailbox relay and two independent signed-in browser sessions.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { launchSystemBrowser } from './browser.mjs'
import { createApp } from '../server/api.ts'
import { createUser } from '../server/auth.ts'
import { dispatch } from '../server/commands.ts'
import { openDatabase, readWorkspace } from '../server/database.ts'

delete process.env.ISTRA_SQL_CONFIG
delete process.env.ISTRA_ENTRA_CONFIG
delete process.env.ISTRA_ENTRA_SECRET
const db = openDatabase(':memory:')
const password = randomUUID()
for (const [login, role] of [
  ['review', 'Requester'],
  ['admin', 'Admin'],
]) {
  await createUser(db, { login, role, name: login, password })
}
const user = (login) => db.prepare('SELECT id,name,role FROM users WHERE login=?').get(login)
const admin = user('admin')
const run = (command) =>
  dispatch(db, admin, { userId: admin.id, revision: readWorkspace(db).revision, command })
const workflowId = run({ action: 'createProcess', name: 'Mail review', template: 'general' }).result.id
run({ action: 'publish', workflowId })
const token = randomUUID()
const to = 'review@example.org'
Object.assign(process.env, {
  ISTRA_INBOX_ADDRESS: to,
  ISTRA_INBOX_TOKEN: token,
  ISTRA_INBOX_USER: user('review').id,
  ISTRA_INBOX_WORKFLOW: workflowId,
})
const browser = await launchSystemBrowser()
if (!browser) throw Error('Set CHROMIUM_PATH or install Chromium')
const server = createApp(db).listen(0, '127.0.0.1')
try {
  await once(server, 'listening')
  const root = 'http://127.0.0.1:' + server.address().port
  const subject = 'Bakım isteği'
  const text = '<b>Test</b>'
  const deliver = (secret = token) =>
    fetch(root + '/api/mail/incoming', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json', 'X-Istra': '1' },
      body: JSON.stringify({ to, from: 'sender@example.org', subject, text, messageId: '<abc@example.org>' }),
    })
  assert.equal((await deliver('wrong')).status, 401)
  assert.equal((await fetch(root + '/api/mail')).status, 401)
  for (const response of await Promise.all([deliver(), deliver()])) assert.equal(response.status, 204)
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  async function review(width) {
    const page = await browser.newPage({ viewport: { width, height: 840 } })
    page.setDefaultTimeout(20000)
    await page.goto(root)
    await page.getByLabel('Kullanıcı adı').fill('review')
    await page.getByLabel('Parola').fill(password)
    await button(page, 'Giriş yap').click()
    await button(page, 'İletiyi incele').waitFor()
    assert.equal(await button(page, 'İletiyi incele').count(), 1)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.ISTRA_SHOTS)
      await page.screenshot({ path: process.env.ISTRA_SHOTS + '/mail-' + width + '.png' })
    await button(page, 'İletiyi incele').click()
    await page.getByText(/Doğrulanmamış gönderen/).waitFor()
    assert.equal(await page.locator('#field-description').inputValue(), text)
    assert.equal(await page.locator('#field-subject').inputValue(), subject)
    await page.locator('#field-subject').fill('Reviewed')
    assert.equal(await page.getByLabel('Zamanlayarak başlat').count(), 0)
    return page
  }
  const pages = [await review(390), await review(1280)]
  assert.equal(readWorkspace(db).state.requests.length, 0)
  await Promise.all(
    pages.map(async (page) => {
      const response = page.waitForResponse((r) => r.url().endsWith('/commands'))
      await button(page, 'Talebi Oluştur').click()
      assert.equal((await response).status(), 200)
    }),
  )
  const { requests } = readWorkspace(db).state
  assert.equal(requests.length, 1)
  assert.equal(requests[0].formData.subject, 'Reviewed')
  assert.equal(requests[0].status, 'in-progress')
  assert.equal((await deliver()).status, 204)
  assert.equal(db.prepare('SELECT count(*) n FROM incoming_mail WHERE closed IS NULL').get().n, 0)
  console.log('Incoming mail, mobile review and concurrent submission passed')
} finally {
  await browser.close()
  server.close()
  db.close()
}

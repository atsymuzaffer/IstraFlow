import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { launchSystemBrowser } from './browser.mjs'
import { createApp } from '../server/api.ts'
import { createUser } from '../server/auth.ts'
import { openDatabase, readWorkspace } from '../server/database.ts'

delete process.env.ISTRA_SQL_CONFIG
const db = openDatabase(':memory:')
const password = randomUUID()
await createUser(db, { login: 'designer', name: 'Designer', password, role: 'Admin' })
const browser = await launchSystemBrowser()
if (!browser) throw Error('Set CHROMIUM_PATH or install Chromium')
const server = createApp(db).listen(0, '127.0.0.1')
try {
  await once(server, 'listening')
  const page = await browser.newPage({ viewport: { width: 1360, height: 840 } })
  page.setDefaultTimeout(20000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.getByLabel('Kullanıcı adı').fill('designer')
  await page.getByLabel('Parola').fill(password)
  await button('Giriş yap').click()
  await button('Süreç paketi').click()
  const download = page.waitForEvent('download')
  await button('Paketi indir').click()
  const file = await download
  await page.getByLabel('Paket yükle').setInputFiles(await file.path())
  await page.getByLabel('Yeni süreç adı').fill('Aktarım denemesi')
  const save = button('Taslak olarak içe aktar')
  assert.ok(await save.isDisabled())
  for (const role of ['Manager', 'Finance Manager']) {
    await page.getByRole('combobox', { name: 'Rol / ' + role, exact: true }).selectOption(role)
  }
  if (process.env.ISTRA_SHOTS) await page.screenshot({ path: process.env.ISTRA_SHOTS + '/packages.png' })
  await save.click()
  await button('Yayımla').waitFor()
  const flows = readWorkspace(db).state.workflows
  assert.equal(flows.length, 2)
  assert.equal(flows[1].name, 'Aktarım denemesi')
  assert.equal(flows[1].lifecycle, 'draft')
  assert.equal(await page.getByLabel('Akış ve sürüm').inputValue(), flows[1].id)
  console.log('Process package download, local mapping and draft import passed')
} finally {
  await browser.close()
  server.close()
  db.close()
}

// Run against the actual team build and a throwaway, same-origin HTTP server.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { launchSystemBrowser } from './browser.mjs'
import { createApp } from '../server/api.ts'
import { createUser } from '../server/auth.ts'
import { openDatabase, readWorkspace } from '../server/database.ts'

const browser = await launchSystemBrowser()
if (!browser) throw new Error('Set CHROMIUM_PATH or install Chrome or Edge')
const db = openDatabase(':memory:')
const server = createApp(db).listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
const errors = []
const button = (page, name) => page.getByRole('button', { name, exact: true }).first()
async function capture(page, name) {
  if (process.env.ISTRA_SHOTS) {
    await page.screenshot({ path: process.env.ISTRA_SHOTS + '/' + name + '.png' })
  }
}
async function login(login, role) {
  const password = randomUUID()
  await createUser(db, { login, name: login, password, role })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(15000)
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(base)
  await page.getByLabel('Kullanıcı adı').waitFor()
  if (role === 'Requester') await capture(page, 'login')
  await page.getByLabel('Kullanıcı adı').fill(login)
  await page.getByLabel('Parola').fill(password)
  await button(page, 'Giriş yap').click()
  await button(page, 'Çıkış yap').waitFor()
  assert.equal(await page.getByText('Demo personaları').count(), 0)
  return page
}

try {
  const owner = await login('deniz', 'Requester')
  assert.equal(await button(owner, 'Akış Tasarımı').count(), 0)
  await button(owner, 'Yeni Talep').click()
  await button(owner, 'Devam et').click()
  await owner.locator('#field-product').fill('Monitör')
  await owner.locator('#field-quantity').fill('2')
  await owner.locator('#field-unitPrice').fill('1300')
  await button(owner, 'Talebi Oluştur').click()
  await button(owner, 'Talep listesine dön').click()
  await capture(owner, 'requests')
  assert.equal(await owner.evaluate(() => localStorage.getItem('istraflow:state:v1')), null)
  await owner.getByLabel('Yorum', { exact: true }).fill('Öncelikli')
  await button(owner, 'Yorum ekle').click()
  await owner.getByText('Yorum eklendi').waitFor()
  await owner.locator('input[type=file]').setInputFiles({ name: 'fatura.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') })
  await owner.getByRole('link', { name: 'fatura.pdf' }).waitFor()
  owner.once('dialog', dialog => dialog.accept())
  await button(owner, 'Geri çek').click()
  await button(owner, 'Düzenle ve yeniden gönder').click()
  assert.equal(await owner.locator('#field-product').inputValue(), 'Monitör')
  await owner.locator('#field-quantity').fill('3')
  await button(owner, 'Talebi Oluştur').click()
  await button(owner, 'Talep listesine dön').click()
  await owner.getByText(/Önceki talep/).waitFor()
  const manager = await login('can', 'Manager')
  await button(manager, 'Onayla').waitFor()
  await capture(manager, 'inbox')
  await button(manager, 'Onayla').click()
  await manager.getByText(/Onay kaydedildi/).waitFor()
  await owner.bringToFront()
  await owner.evaluate(() => window.dispatchEvent(new Event('focus')))
  await owner.getByText('Talebiniz sonuçlandı.').waitFor()
  await button(owner, 'Güncelle').click()
  await owner.getByRole('list').getByText('Talep tüm onay adımlarını tamamladı.').waitFor()
  assert.equal(readWorkspace(db).state.requests.find(r => r.sourceId)?.status, 'approved')
  await button(owner, 'Genel bakış').click()
  await owner.getByText('İşlem geçmişi').waitFor()
  await capture(owner, 'overview')
  await owner.getByLabel('Geçmişte ara').fill('öncelikli')
  const found = owner.getByRole('button', { name: /Monitör/ })
  assert.equal(await found.count(), 1)
  await found.click()
  await owner.getByText('Yorum eklendi').waitFor()
  await owner.setViewportSize({ width: 390, height: 844 })
  await capture(owner, 'mobile')
  assert.ok(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await button(owner, 'Çıkış yap').click()
  await owner.getByLabel('Kullanıcı adı').waitFor()
  const designer = await login('eda', 'Designer')
  await designer.locator('.react-flow__node').first().waitFor()
  await designer.waitForTimeout(350)
  await capture(designer, 'designer')
  await button(designer, 'Yeni sürüm').click()
  await button(designer, 'Yayımla').waitFor()
  await designer.waitForTimeout(500)
  assert.equal(await designer.locator('header').count(), 1)
  await capture(designer, 'draft')
  await button(designer, 'Yayımla').click()
  await button(designer, 'Yeni sürüm').waitFor()
  assert.equal(readWorkspace(db).state.workflows[1].lifecycle, 'active')
  assert.deepEqual(errors, [])
  console.log('Team browser checks passed')
} finally {
  await browser.close()
  server.close()
  db.close()
}

// Exercise the real designer, review buttons and linked requests in an isolated workspace.
import { checkDesignerTools } from './check-designer-tools.mjs'
import { checkPortal } from './check-portal.mjs'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { launchSystemBrowser } from './browser.mjs'
import { createApp } from '../server/api.ts'
import { createUser } from '../server/auth.ts'
import { openDatabase, readWorkspace } from '../server/database.ts'

delete process.env.ISTRA_SQL_CONFIG
const browser = await launchSystemBrowser()
if (!browser) throw new Error('Set CHROMIUM_PATH or install Chrome or Edge')
const db = openDatabase(':memory:')
const server = createApp(db).listen(0, '127.0.0.1')
await once(server, 'listening')
const errors = []
const button = (page, name) => page.getByRole('button', { name, exact: true }).first()
const state = () => readWorkspace(db).state
async function capture(page, name) {
  if (process.env.ISTRA_SHOTS) await page.screenshot({ path: process.env.ISTRA_SHOTS + '/' + name + '.png' })
}
async function login(login, role, profile) {
  const password = randomUUID()
  await createUser(db, { login, name: login, role, password })
  if (profile) {
    db.prepare('INSERT INTO staff SELECT id,1,0,? FROM users WHERE login=?').run(
      JSON.stringify(profile),
      login,
    )
  }
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(10000)
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.getByLabel('Kullanıcı adı').fill(login)
  await page.getByLabel('Parola').fill(password)
  await button(page, 'Giriş yap').click()
  await button(page, 'Çıkış yap').waitFor()
  return page
}
async function commit(page, label, action) {
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/commands') && r.request().postDataJSON().command.action === action,
  )
  await button(page, label).click()
  const result = await response
  assert.equal(result.status(), 200, (await result.json()).error)
}
try {
  const designer = await login('eda', 'Admin')
  async function draft(name) {
    await button(designer, 'Yeni süreç').click()
    await designer.getByLabel('Süreç şablonu').selectOption('general')
    await designer.getByLabel('Yeni akış adı').fill(name)
    await commit(designer, 'Taslak oluştur', 'createProcess')
    await button(designer, 'Yayımla').waitFor()
    return state().workflows.at(-1).id
  }
  const targets = []
  for (const name of ['Depo kontrolü', 'Fabrika planlama']) {
    targets.push(await draft(name))
    await button(designer, 'Başlatma yetkisi').click()
    await designer.getByLabel('Katalog klasörü').fill('Üretim / Lojistik')
    await commit(designer, 'Yetkiyi kaydet', 'audience')
    await commit(designer, 'Yayımla', 'publish')
    await button(designer, 'Yeni sürüm').waitFor()
  }
  await draft('Satın alma koordinasyonu')
  await designer.locator('.react-flow__node[data-id="form"]').click()
  await button(designer, 'Form tasarla').click()
  await designer.locator('.form-cell[data-field="subject"] button[draggable]').click()
  await designer.getByText('İngilizce metinler', { exact: true }).click()
  await designer.getByLabel('İngilizce etiket').fill('Purchase subject')
  await designer.getByLabel('İngilizce yardım').fill('Describe the part')
  await designer.getByLabel('İngilizce yer tutucu').fill('Part name')
  await capture(designer, 'caption-designer')
  await button(designer, 'Formu dene').click()
  await designer.getByLabel('İngilizce önizleme').check()
  await designer.getByLabel(/Purchase subject/).waitFor()
  await button(designer, 'Düzenle').click()
  await button(designer, 'Daralt').click()
  await commit(designer, 'Uygula', 'configureWorkflowNode')
  await button(designer, 'Yapılandırma panelini kapat').click()
  await designer.locator('.react-flow__node[data-id="approval"]').click()
  await button(designer, 'Özel işlem ekle').click()
  await designer.getByLabel('Düğme adı').fill('Üretime aktar')
  await designer.getByLabel('İngilizce işlem adı').fill('Send to production')
  await designer.getByText('İngilizce karar adları', { exact: true }).click()
  await designer.getByLabel('İngilizce kabul').fill('Accept purchase')
  await designer.getByLabel('İngilizce ret').fill('Decline purchase')
  await designer.getByLabel('Gerekçe zorunlu').check()
  await capture(designer, 'named-action')
  await commit(designer, 'Uygula', 'configureWorkflowNode')
  await button(designer, 'Yapılandırma panelini kapat').click()
  await button(designer, 'Araya adım ekle').click()
  const picker = designer.getByRole('region', { name: 'Araya adım ekle' })
  await picker.getByRole('combobox').selectOption('finish')
  await button(picker, 'Süreç işlemi').click()
  await designer.getByLabel('Düğüm adı').fill('Depo ve fabrika')
  const mode = designer.getByLabel('İşlem türü')
  await mode.selectOption('read')
  await designer.getByLabel('Okunacak sonuç').selectOption('$count')
  await mode.selectOption('route')
  await designer.getByLabel('Karar kaynağı').selectOption('action:approval')
  await mode.selectOption('set')
  await designer.getByLabel('Değişken adı').fill('parca')
  await mode.selectOption('fork')
  for (const id of targets) {
    await button(designer, 'Kol ekle').click()
    await designer.getByRole('combobox', { name: 'Bağlı süreç' }).last().selectOption(id)
  }
  await designer.getByLabel('En uzun bekleme (saat)').fill('24')
  await designer.getByLabel('Düğüm adı').scrollIntoViewIfNeeded()
  await commit(designer, 'Uygula', 'configureWorkflowNode')
  await designer.getByText('2 bağlı iş').first().waitFor()
  await capture(designer, 'linked-designer')
  const before = readWorkspace(db).revision
  await button(designer, 'Akışı dene').click()
  const preview = designer.getByRole('dialog')
  await preview.locator('#field-subject').fill('Prova')
  await preview.getByLabel(/Örnek karar/).selectOption('islem_1')
  await button(preview, 'Rotayı göster').click()
  await preview.getByText('Depo kontrolü / Zorunlu').waitFor()
  await preview.getByText('Seçilen işlem — Üretime aktar').waitFor()
  await capture(designer, 'linked-preview')
  await button(preview, 'Denemeyi kapat').click()
  assert.equal(readWorkspace(db).revision, before)
  await commit(designer, 'Yayımla', 'publish')
  const owner = await login('deniz', 'Requester')
  await button(owner, 'Satın alma koordinasyonu').click()
  await owner.getByLabel(/Konu/).first().waitFor()
  const switchLanguage = (page, lang) => page.goto(new URL('/?lang=' + lang, page.url()).href)
  await switchLanguage(owner, 'en')
  await button(owner, 'Satın alma koordinasyonu').click()
  await owner.getByLabel(/Purchase subject/).waitFor()
  await owner.getByText('Describe the part', { exact: true }).waitFor()
  assert.equal(await owner.locator('#field-subject').getAttribute('placeholder'), 'Part name')
  await owner.locator('#field-subject').fill('Konveyör rulmanı')
  await capture(owner, 'caption-form')
  await commit(owner, 'Create request', 'submitRequest')
  await button(owner, 'Back to requests').click()
  await owner.getByText('Purchase subject', { exact: true }).waitFor()
  const manager = await login('efe', 'Manager')
  await button(manager, 'İşleme al').click()
  await button(manager, 'Üretime aktar').click()
  await manager.getByText('Bu işlem için gerekçe zorunludur.').waitFor()
  await capture(manager, 'custom-decision')
  await switchLanguage(manager, 'en')
  await button(manager, 'Open task').click()
  await manager.getByText('Purchase subject', { exact: true }).waitFor()
  await button(manager, 'Accept purchase').waitFor()
  await button(manager, 'Decline purchase').waitFor()
  await manager.locator('#decision-comment').fill('Montaj öncesi kontrol')
  await button(manager,'Preview document').click()
  const sheet = manager.getByRole('dialog').locator('.document-sheet')
  await sheet.getByText('Purchase subject',{exact:true}).waitFor()
  await sheet.getByText('Konveyör rulmanı',{exact:true}).waitFor()
  await button(manager,'Close').click()
  await capture(manager, 'caption-approval')
  await commit(manager, 'Send to production', 'approve')
  assert.equal(state().historyEvents.find((e) => e.type === 'approved').data.code, 'islem_1')
  await switchLanguage(manager, 'tr')
  await switchLanguage(owner, 'tr')
  await button(owner, 'Talepler').click()
  await owner.getByText('Konveyör rulmanı', { exact: true }).first().click()
  assert.equal(state().executions.length, 3)
  assert.equal(state().historyEvents.find((e) => e.type === 'approved').data.actionLabel, 'Üretime aktar')
  await owner.bringToFront()
  await button(owner, 'Yenile').click()
  const links = owner.getByRole('region', { name: 'Akış yolu' })
  await links.getByText(/0 \/ 2 onaylandı/).waitFor()
  await owner.getByText('Bekleme bitişi', { exact: true }).waitFor()
  await owner.getByText('Depo ve fabrika işlemi başladı', { exact: true }).waitFor()
  assert.equal(await owner.getByText('Bitiş düğümüne ulaşıldı').count(), 0)
  await links.scrollIntoViewIfNeeded()
  await capture(owner, 'linked-requests')
  await links.getByRole('button', { name: /Depo kontrolü/ }).click()
  await links.getByText(/Ana süreç/).waitFor()
  await links.getByRole('button', { name: /Ana süreç/ }).click()
  await links.getByText(/0 \/ 2 onaylandı/).waitFor()
  await owner.setViewportSize({ width: 390, height: 844 })
  await links.scrollIntoViewIfNeeded()
  assert.ok(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await capture(owner, 'linked-mobile')
  for (let i = 0; i < 2; i++) {
    await manager.reload()
    await button(manager, 'İşleme al').click()
    await commit(manager, 'Onayla', 'approve')
    assert.equal(state().requests[0].status, i ? 'approved' : 'in-progress')
  }
  await checkPortal({ designer, owner, manager, draft, button, login, commit, state, capture })
  await checkDesignerTools({ designer, owner, draft, button, commit, state, capture })
  assert.deepEqual(errors, [])
  console.log(
    'Connected processes passed: design, publish, custom action, two child approvals, navigation and mobile layout.',
  )
} finally {
  await browser.close()
  server.close()
  db.close()
}

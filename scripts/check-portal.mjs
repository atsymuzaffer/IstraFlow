// Test the same published process with different real team sessions.
import assert from 'node:assert/strict'

export async function checkPortal({
  designer,
  owner,
  manager,
  draft,
  button,
  login,
  commit,
  state,
  capture,
}) {
  const menu = (page) => page.getByRole('navigation', { name: 'Süreçler', exact: true })
  const start = (page, name) => button(menu(page), 'Süreç başlat — ' + name)
  const restricted = 'Servis talebi'
  await designer.bringToFront()
  await designer.reload()
  await draft(restricted)
  await button(designer, 'Başlatma yetkisi').click()
  await designer.getByLabel('Katalog klasörü').fill('Bilgi Teknolojileri / Servisler')
  await designer.getByLabel('Şube', { exact: true }).fill('İzmir')
  await designer.getByLabel('Departman', { exact: true }).fill('BT')
  await designer.getByRole('checkbox', { name: 'Yönetici', exact: true }).check()
  await capture(designer, 'portal-management')
  await commit(designer, 'Yetkiyi kaydet', 'audience')
  await commit(designer, 'Yayımla', 'publish')
  await button(designer, 'Yeni sürüm').waitFor()
  assert.equal(await button(designer, 'İş merkezim').count(), 0)
  await button(designer, 'Kullanıcı portalı').click()
  await button(designer, 'İş merkezim').waitFor()
  assert.equal(await button(designer, 'Akış Tasarımı').count(), 0)
  assert.equal(await menu(designer).count(), 0)
  await button(designer, 'Yönetim alanı').click()
  await button(designer, 'Akış Tasarımı').waitFor()
  await designer.goBack()
  await button(designer, 'İş merkezim').waitFor()
  await designer.goForward()
  await button(designer, 'Akış Tasarımı').waitFor()
  const limited = await login('idil', 'Admin', { permissions: ['accounts'] })
  await limited.getByText('Şirket dizini', { exact: false }).waitFor()
  assert.equal(await button(limited, 'Akış Tasarımı').count(), 0)
  await button(limited, 'Kullanıcı portalı').click()
  await button(limited, 'Yönetim alanı').click()
  await limited.getByText('Şirket dizini', { exact: false }).waitFor()

  assert.equal(await menu(manager).count(), 0)
  await owner.setViewportSize({ width: 1440, height: 900 })
  await owner.reload()
  await menu(owner).waitFor()
  assert.equal(await button(owner, 'Yönetim alanı').count(), 0)
  assert.equal(await owner.getByText(restricted).count(), 0)
  assert.equal(await menu(owner).getByText('Bilgi Teknolojileri').count(), 0)
  const user = await login('selin', 'Manager', {
    roles: ['Manager', 'Requester'],
    branch: 'İzmir',
    department: 'BT',
  })
  const leaf = start(user, restricted)
  await leaf.waitFor()
  await button(user, 'Onaylar').waitFor()
  await capture(user, 'portal')
  const folder = menu(user).getByRole('button', { name: /Bilgi Teknolojileri/ })
  await folder.click()
  assert.equal(await leaf.count(), 0)
  const search = user.getByLabel('Menüde süreç ara')
  await search.fill('satış')
  await menu(user).getByText('Eşleşen süreç yok.').waitFor()
  await search.fill('SERVİSLER')
  await leaf.waitFor()
  assert.equal(await start(user, 'Depo kontrolü').count(), 0)
  await search.clear()
  assert.equal(await leaf.count(), 0)
  await folder.click()
  await button(user, 'Talepler').click()
  const total = state().requests.length
  await leaf.click()
  await user.getByRole('heading', { name: restricted }).waitFor()
  assert.equal(await leaf.getAttribute('aria-current'), 'page')
  assert.equal(await user.evaluate(() => document.activeElement.textContent), restricted)
  const field = user.locator('#field-subject')
  await field.fill('Servis kaydı')
  await capture(user, 'portal-form')
  user.once('dialog', (dialog) => dialog.dismiss())
  await start(user, 'Depo kontrolü').click()
  assert.equal(await field.inputValue(), 'Servis kaydı')
  user.once('dialog', (dialog) => dialog.accept())
  await start(user, 'Depo kontrolü').click()
  await user.getByRole('heading', { name: 'Depo kontrolü' }).waitFor()
  assert.equal(await field.inputValue(), '')
  await button(user, 'Talepler').click()
  await button(user, 'Yeni Talep').first().waitFor()
  assert.equal(state().requests.length, total)

  for (const width of [1100, 390]) {
    await user.setViewportSize({ width, height: 844 })
    const drawer = user.getByRole('dialog', { name: 'Süreçler' })
    await button(user, 'Süreçler').click()
    await drawer.waitFor()
    await user.keyboard.press('Escape')
    await drawer.waitFor({ state: 'hidden' })
    await button(user, 'Süreçler').click()
    await leaf.waitFor()
    assert.ok(await user.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (width === 390) await capture(user, 'portal-mobile')
    await leaf.click()
    await drawer.waitFor({ state: 'hidden' })
    await field.waitFor()
    assert.ok(await user.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await field.fill('Yeni cihaz kurulumu')
  await commit(user, 'Talebi Oluştur', 'submitRequest')
  await button(user, 'Talep listesine dön').click()
  await user.getByRole('heading', { name: 'Yeni cihaz kurulumu', exact: true }).waitFor()
  assert.equal(state().requests.length, total + 1)
  assert.equal(state().requests.at(-1).workflowId, state().workflows.at(-1).id)
  // A version visible in personal history must no longer be launchable after archival.
  await user.setViewportSize({ width: 1440, height: 900 })
  await leaf.click()
  await field.waitFor()
  await designer.reload()
  await designer.getByLabel('Akış ve sürüm').selectOption(state().workflows.at(-1).id)
  designer.once('dialog', (dialog) => dialog.accept())
  await commit(designer, 'Arşivle', 'archive')
  await button(user, 'Yenile').click()
  await user.getByText(/Bu sürüm artık yayında değil/).waitFor()
  assert.equal(await leaf.count(), 0)
  assert.equal(await button(user, 'Talebi Oluştur').count(), 0)
  await button(user, 'Talep listesine dön').click()
  await user.getByRole('heading', { name: 'Yeni cihaz kurulumu', exact: true }).waitFor()
  console.log(
    'Portal checks passed for management, requester roles, search, desktop, tablet, phone and archival.',
  )
}

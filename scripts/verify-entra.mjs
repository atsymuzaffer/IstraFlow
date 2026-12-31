// Exercise the login UI without contacting Microsoft.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { launchSystemBrowser } from './browser.mjs'
import { createUser } from '../server/auth.ts'
import { createApp } from '../server/api.ts'
import { configureEntra } from '../server/entra.ts'
import { openDatabase } from '../server/database.ts'

delete process.env.ISTRA_SQL_CONFIG
process.env.ISTRA_SECURE = '1'
const db = openDatabase(':memory:')
await createUser(db, { login: 'test', name: 'Test', role: 'Requester', password: randomUUID() })
const userId = db.prepare('SELECT id FROM users').get().id
const config = configureEntra(
  {
    origin: 'https://team.example.org',
    tenantId: randomUUID(),
    clientId: randomUUID(),
    mappings: [{ userId, objectId: randomUUID(), groups: [randomUUID()] }],
  },
  'test-secret',
)
const browser = await launchSystemBrowser()
if (!browser) throw Error('Set CHROMIUM_PATH or install Chrome or Edge')
const server = createApp(db, config).listen(0, '127.0.0.1')
try {
  await once(server, 'listening')
  const root = 'http://127.0.0.1:' + server.address().port
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } })
  page.setDefaultTimeout(25000)
  const provider = 'https://login.microsoftonline.com/**'
  await page.route(provider, (route) => route.fulfill({ contentType: 'text/html', body: 'Test provider' }))
  await page.goto(root)
  const microsoft = page.getByRole('button', { name: 'Microsoft ile giriş yap' })
  await microsoft.waitFor()
  if (process.env.ISTRA_SHOTS) await page.screenshot({ path: process.env.ISTRA_SHOTS + '/entra.png' })
  await microsoft.click()
  await page.waitForURL(provider)
  const url = new URL(page.url())
  assert.equal(url.searchParams.get('redirect_uri'), 'https://team.example.org/api/entra/callback')
  await page.goto(root + '/api/entra/callback?error=access_denied&state=' + url.searchParams.get('state'))
  assert.match(await page.getByRole('alert').innerText(), /Microsoft/)
  assert.equal(page.url(), root + '/?lang=tr')
  await page.getByRole('link', { name: /English/ }).click()
  await page.getByRole('button', { name: 'Sign in with Microsoft' }).waitFor()
  console.log('Entra login UI, cancellation and language switch passed')
} finally {
  await browser.close()
  server.close()
  db.close()
}

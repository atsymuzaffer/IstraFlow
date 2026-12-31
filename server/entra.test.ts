import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomUUID, sign, createHash } from 'node:crypto'
import { once } from 'node:events'
import { openDatabase } from './database.ts'
import { configureEntra } from './entra.ts'
import { createApp } from './api.ts'
import { createUser, currentUser, signIn } from './auth.ts'

const tenantId = randomUUID(),
  clientId = randomUUID(),
  objectId = randomUUID(),
  group = randomUUID()
const origin = 'https://team.example.org'
const settings = { tenantId, clientId, origin }
const json = (data: unknown) => Buffer.from(JSON.stringify(data)).toString('base64url')

test('single-tenant configuration requires HTTPS, immutable IDs and unique mappings', () => {
  const row = { userId: randomUUID(), objectId, groups: [group] }
  for (const mappings of [
    [],
    [row, row],
    [row, { ...row, userId: randomUUID() }],
    [row, { ...row, objectId: randomUUID() }],
    [{ ...row, groups: [] }],
    [{ ...row, userId: 'alice' }],
  ])
    assert.throws(() => configureEntra({ ...settings, mappings }, 'fixture'))
  for (const invalid of [
    { origin: 'http://team.example.org' },
    { origin: origin + '/path' },
    { tenantId: 'common' },
  ])
    assert.throws(() => configureEntra({ ...settings, mappings: [row], ...invalid }, 'fixture'))
})

test('Entra exchanges browser-bound codes, enforces membership and retains only local privileges', async (t) => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const user = { login: 'alice', name: 'Alice', password: randomUUID(), role: 'Requester' }
  await createUser(db, user)
  const userId = String(db.prepare('SELECT id FROM users').get()!.id)
  const previous = await signIn(db, { login: user.login, password: user.password })
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const jwk = { ...keys.publicKey.export({ format: 'jwk' }), kid: 'test', use: 'sig', alg: 'RS256' }
  const base = 'https://login.microsoftonline.com/' + tenantId
  let challenge = '',
    nonce = '',
    claims: Record<string, unknown> = {},
    exchanges = 0
  let badSignature = false
  const config = configureEntra(
    { ...settings, mappings: [{ userId, objectId, groups: [group] }] },
    'test-secret',
    async (url, options) => {
      if (String(url) === base + '/discovery/v2.0/keys') return Response.json({ keys: [jwk] })
      assert.equal(String(url), base + '/oauth2/v2.0/token')
      const params = new URLSearchParams(String(options.body))
      assert.equal(params.get('client_secret'), 'test-secret')
      assert.equal(params.get('redirect_uri'), origin + '/api/entra/callback')
      assert.equal(createHash('sha256').update(params.get('code_verifier')!).digest('base64url'), challenge)
      exchanges++
      const now = Math.floor(Date.now() / 1000)
      const signingInput =
        json({ alg: 'RS256', kid: 'test' }) +
        '.' +
        json({
          iss: base + '/v2.0',
          sub: 'subject',
          aud: clientId,
          tid: tenantId,
          oid: objectId,
          groups: [group],
          roles: ['Admin'],
          nonce,
          iat: now,
          exp: now + 300,
          ...claims,
        })
      const signature = sign('sha256', Buffer.from(signingInput), keys.privateKey)
      if (badSignature) signature[0] ^= 1
      return Response.json({
        access_token: 'unused',
        token_type: 'Bearer',
        id_token: signingInput + '.' + signature.toString('base64url'),
      })
    },
  )
  const secure = process.env.ISTRA_SECURE
  process.env.ISTRA_SECURE = '1'
  const missing = configureEntra(
    { ...settings, mappings: [{ userId: randomUUID(), objectId, groups: [group] }] },
    'fixture',
  )
  assert.throws(() => createApp(db, missing), /Unknown local account/)
  const server = createApp(db, config).listen(0, '127.0.0.1')
  if (secure === undefined) delete process.env.ISTRA_SECURE
  else process.env.ISTRA_SECURE = secure
  t.after(() => {
    server.close()
  })
  await once(server, 'listening')
  const root = 'http://127.0.0.1:' + (server.address() as { port: number }).port
  const post = (path: string, body: object) =>
    fetch(root + '/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Istra': '1' },
      body: JSON.stringify(body),
    })
  assert.throws(() => currentUser(db, previous))
  assert.equal((await post('login', { login: user.login, password: user.password })).status, 401)
  assert.deepEqual(await (await fetch(root + '/api/entra')).json(), { enabled: true })
  async function start() {
    const response = await post('entra/start', { lang: 'en' })
    const cookie = response.headers.get('set-cookie')!
    assert.match(cookie, /HttpOnly; Secure; SameSite=Lax/)
    const url = new URL(((await response.json()) as { url: string }).url)
    assert.equal(url.origin + url.pathname, base + '/oauth2/v2.0/authorize')
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
    assert.ok(!url.href.includes('test-secret'))
    challenge = url.searchParams.get('code_challenge')!
    nonce = url.searchParams.get('nonce')!
    const state = url.searchParams.get('state')
    return (valid = true, bound = true) =>
      fetch(root + '/api/entra/callback?code=fixture&state=' + (valid ? state : 'bad'), {
        redirect: 'manual',
        headers: { Cookie: bound ? cookie.split(';')[0] : '' },
      })
  }
  const finish = await start()
  assert.match((await finish(true, false)).headers.get('location')!, /failed/)
  const success = await finish()
  assert.equal(success.headers.get('location'), '/?lang=en&sso=ok')
  const session = success.headers.getSetCookie().find((v) => v.startsWith('__Host-istra='))!
  assert.match(session, /Max-Age=3600/)
  const token = session.split(';')[0].split('=')[1]
  assert.equal(currentUser(db, token).role, 'Requester')
  const state = () => fetch(root + '/api/state', { headers: { Cookie: session.split(';')[0] } })
  assert.equal((await state()).status, 200)
  assert.match((await finish()).headers.get('location')!, /failed/)
  assert.match((await (await start())(false)).headers.get('location')!, /failed/)
  assert.equal(exchanges, 1)
  const denied = async () => {
    const r = await (await start())()
    assert.match(r.headers.get('location')!, /failed/)
    assert.ok(!r.headers.getSetCookie().some((c) => c.startsWith('__Host-istra=')))
  }
  for (claims of [
    { groups: [] },
    { groups: [randomUUID()] },
    { groups: undefined },
    { tid: randomUUID() },
    { oid: randomUUID() },
    { nonce: 'other' },
    { aud: randomUUID() },
    { iss: 'https://wrong.example.org' },
    { exp: 1 },
  ])
    await denied()
  claims = {}
  badSignature = true
  await denied()
  badSignature = false
  db.prepare("INSERT INTO staff VALUES (?,0,0,'{}')").run(userId)
  assert.throws(() => currentUser(db, token))
  assert.equal((await state()).status, 401)
  await denied()
})

import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import type { Express } from 'express'
import * as oidc from 'openid-client'
import { z } from 'zod'
import { digest, issueSession } from './auth.ts'
import { Problem } from './database.ts'

const guid = z.guid().toLowerCase()
const settings = z.strictObject({
  tenantId: guid,
  clientId: guid,
  origin: z.string().refine((v) => {
    try {
      const url = new URL(v)
      return url.protocol === 'https:' && url.origin === v
    } catch {
      return false
    }
  }),
  mappings: z
    .array(
      z.strictObject({
        userId: z.uuid().toLowerCase(),
        objectId: guid,
        groups: z.array(guid).min(1).max(200),
      }),
    )
    .min(1),
})
const identity = z.object({ tid: guid, oid: guid, groups: z.array(guid).min(1).max(200) })
const callback = '/api/entra/callback'
const binding = '__Host-istra-oidc'
const ttl = 5 * 60 * 1000
const sessionDuration = 60 * 60 * 1000
const random = () => randomBytes(32).toString('base64url')
type Attempt = {
  state: string
  nonce: string
  verifier: string
  expires: number
  en: boolean
  previous: string
}

export function fromEnvironment() {
  const path = process.env.ISTRA_ENTRA_CONFIG
  const secret = process.env.ISTRA_ENTRA_SECRET
  if (!path && !secret) return
  if (!path || !secret || process.env.ISTRA_SECURE !== '1')
    throw Error('Entra sign-in requires a config file, client secret and ISTRA_SECURE=1')
  try {
    return configureEntra(JSON.parse(readFileSync(path, 'utf8')), secret)
  } catch {
    throw Error('Invalid Entra sign-in configuration')
  }
}

export function configureEntra(raw: unknown, secret: string, transport?: oidc.CustomFetch) {
  const { tenantId, clientId, origin, mappings } = settings.parse(raw)
  const users = new Set(mappings.map((m) => m.userId))
  const objects = new Map(mappings.map((m) => [m.objectId, m]))
  if (!secret.trim() || users.size !== mappings.length || objects.size !== mappings.length)
    throw Error('Invalid Entra mapping')
  const base = 'https://login.microsoftonline.com/' + tenantId
  const client = new oidc.Configuration(
    {
      issuer: base + '/v2.0',
      authorization_endpoint: base + '/oauth2/v2.0/authorize',
      token_endpoint: base + '/oauth2/v2.0/token',
      jwks_uri: base + '/discovery/v2.0/keys',
    },
    clientId,
    { client_secret: secret, id_token_signed_response_alg: 'RS256' },
  )
  client.timeout = 10
  if (transport) client[oidc.customFetch] = transport
  oidc.enableNonRepudiationChecks(client)
  return { users, objects, tenantId, origin, client, sessionPrefix: 'sso.' + random() + '.' }
}

export function installEntra(
  app: Express,
  db: DatabaseSync,
  config: ReturnType<typeof fromEnvironment>,
  secure: boolean,
  sessionName: string,
) {
  app.get('/api/entra', (_req, res) => res.json({ enabled: !!config }))
  if (!config) return
  if (!secure) throw Error('Entra requires secure cookies')
  const { users, objects, client, tenantId, origin } = config
  const redirect = origin + callback
  const pending = new Map<string, Attempt>()
  const options = { secure: true, httpOnly: true, path: '/', sameSite: 'lax' as const }
  const known = db.prepare('SELECT 1 FROM users WHERE id=?')
  for (const id of users) if (!known.get(id)) throw Error('Unknown local account in Entra mapping')
  // Invalidate pre-existing password sessions when enabling a mapping.
  const clear = db.prepare('DELETE FROM sessions WHERE user_id=?')
  for (const id of users) clear.run(id)
  app.post('/api/entra/start', async (req, res) => {
    const now = Date.now()
    for (const [key, a] of pending) if (a.expires <= now) pending.delete(key)
    if (pending.size >= 500) throw new Problem(429, 'Lütfen daha sonra tekrar deneyin.')
    const key = random()
    const attempt = {
      state: oidc.randomState(),
      nonce: oidc.randomNonce(),
      verifier: oidc.randomPKCECodeVerifier(),
      expires: now + ttl,
      en: req.body?.lang === 'en',
      previous: digest(cookieValue(req.headers.cookie, sessionName)),
    }
    pending.set(key, attempt)
    const url = oidc.buildAuthorizationUrl(client, {
      redirect_uri: redirect,
      scope: 'openid profile',
      response_type: 'code',
      response_mode: 'query',
      state: attempt.state,
      nonce: attempt.nonce,
      code_challenge_method: 'S256',
      code_challenge: await oidc.calculatePKCECodeChallenge(attempt.verifier),
    })
    res.cookie(binding, key, { ...options, maxAge: ttl }).json({ url: url.href })
  })
  app.get(callback, async (req, res) => {
    res.set('Referrer-Policy', 'no-referrer')
    const key = cookieValue(req.headers.cookie, binding)
    const attempt = pending.get(key)
    pending.delete(key)
    res.clearCookie(binding, options)
    const home = attempt?.en ? '/?lang=en' : '/?lang=tr'
    try {
      if (!attempt || attempt.expires <= Date.now()) throw Error()
      const url = new URL(redirect)
      url.search = new URL(req.originalUrl, origin).search
      const tokens = await oidc.authorizationCodeGrant(client, url, {
        pkceCodeVerifier: attempt.verifier,
        expectedState: attempt.state,
        expectedNonce: attempt.nonce,
        idTokenExpected: true,
      })
      const claims = identity.parse(tokens.claims())
      const mapping = objects.get(claims.oid)
      if (claims.tid !== tenantId || !mapping || !mapping.groups.some((g) => claims.groups.includes(g)))
        throw Error()
      const active = db
        .prepare(
          'SELECT 1 FROM users LEFT JOIN staff ON users.id=staff.user_id WHERE id=? AND coalesce(active,1)=1',
        )
        .get(mapping.userId)
      if (!active) throw Error()
      const token = issueSession(db, mapping.userId, sessionDuration, config.sessionPrefix)
      db.prepare('DELETE FROM sessions WHERE digest=?').run(attempt.previous)
      res.cookie(sessionName, token, { ...options, sameSite: 'strict', maxAge: sessionDuration })
      res.redirect(303, home + '&sso=ok')
    } catch {
      res.redirect(303, home + '&sso=failed')
    }
  })
}

export function cookieValue(header: string | undefined, name: string) {
  return (
    (header ?? '')
      .split(/;\s*/)
      .find((c) => c.startsWith(name + '='))
      ?.slice(name.length + 1) ?? ''
  )
}

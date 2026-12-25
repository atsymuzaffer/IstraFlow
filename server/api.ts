import express from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { currentUser, digest, lifetime, signIn } from './auth.ts'
import { dispatch, visibleState } from './commands.ts'
import { Problem, readWorkspace } from './database.ts'

export function createApp(db: DatabaseSync) {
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
  }, express.json({ limit: '64kb', inflate: false }))

  const secure = process.env.ISTRA_SECURE === '1'
  const cookie = secure ? '__Host-istra' : 'istra'
  const options = { httpOnly: true, sameSite: 'strict' as const, secure, path: '/' }
  function token(req: express.Request) {
    return (req.headers.cookie ?? '').split(/;\s*/).find(c => c.startsWith(cookie + '='))?.slice(cookie.length + 1) ?? ''
  }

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
      const session = await signIn(db, req.body)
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
  app.get('/api/state', (req, res) => {
    const actor = currentUser(db, token(req))
    const { state, revision } = readWorkspace(db)
    res.json({ revision, state: visibleState(state, actor) })
  })
  app.post('/api/commands', (req, res) => {
    res.json(dispatch(db, currentUser(db, token(req)), req.body))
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

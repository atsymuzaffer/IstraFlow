import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { api, refresh, workflowService } from '../../domain/client'
import { useUiStore } from '../../state/uiStore'
import { LogoLockup } from '../brand/Logo'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

export function TeamGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'login' | 'ready'>('loading')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const channel = new BroadcastChannel('istra-session')
    channel.onmessage = () => location.reload()
    refresh().then(ok => {
      if (!active) return
      if (!ok) return setStatus('login')
      const role = workflowService.getState().personas[0].role
      useUiStore.getState().restoreNavigation(
        role === 'Designer' ? 'designer' : role === 'Requester' ? 'requests' : 'inbox', null, null,
      )
      setStatus('ready')
    }).catch(() => {
      if (!active) return
      setStatus('login')
      setError('Sunucuya bağlanılamadı. Bağlantınızı kontrol edin.')
    })
    return () => { active = false; channel.close() }
  }, [])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('login', Object.fromEntries(new FormData(event.currentTarget)))
      new BroadcastChannel('istra-session').postMessage('login')
      location.reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Giriş yapılamadı.')
      setBusy(false)
    }
  }

  if (status === 'ready') return children
  if (status === 'loading') return <p role="status" className="p-6">Oturum kontrol ediliyor…</p>
  return (
    <main className="flex min-h-dvh items-center justify-center bg-(--bg) p-4">
      <form onSubmit={login} className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-(--border) bg-(--bg-sidebar) p-6">
        <LogoLockup />
        <h1 className="text-xl font-semibold">Ekibinize giriş yapın</h1>
        <label className="flex flex-col gap-1.5 text-xs text-(--fg-2)">
          Kullanıcı adı
          <input className={inputClass()} required name="login" autoComplete="username" />
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-(--fg-2)">
          Parola
          <input className={inputClass()} required name="password" type="password" autoComplete="current-password" />
        </label>
        {error && <p role="alert" className="text-xs text-(--rejected)">{error}</p>}
        <Button type="submit" variant="primary" size="lg" disabled={busy}>
          {busy ? 'Giriş yapılıyor…' : 'Giriş yap'}
        </Button>
      </form>
    </main>
  )
}

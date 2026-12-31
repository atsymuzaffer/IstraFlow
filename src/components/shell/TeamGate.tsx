import { english, t } from '../../lib/i18n'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { api, refresh, workflowService } from '../../domain/client'
import { managementHome } from '../../lib/navigation'
import { useUiStore } from '../../state/uiStore'
import { LogoLockup } from '../brand/Logo'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

export function TeamGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'activate' | 'loading' | 'login' | 'ready'>('loading')
  const [error, setError] = useState(() =>
    new URL(location.href).searchParams.get('sso') === 'failed'
      ? t('Microsoft ile giriş tamamlanamadı. Hesap ve grup erişiminizi kontrol edin.')
      : '',
  )
  const [entra,enableEntra]=useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const channel = new BroadcastChannel('istra-session')
    channel.onmessage = () => location.reload()
    const url=new URL(location.href)
    const sso=url.searchParams.get('sso')
    if(sso){
      url.searchParams.delete('sso')
      history.replaceState(history.state,'',url)
      if(sso==='ok')channel.postMessage('login')
    }
    api('entra').then(data=>{if(active)enableEntra(!!data?.enabled)}).catch(()=>{})
    refresh().then(ok => {
      if (!active) return
      if (!ok) return setStatus('login')
      const actor = workflowService.getState().personas[0]
      useUiStore.getState().restoreNavigation(managementHome(actor) ?? 'home', null, null)
      setStatus('ready')
    }).catch(cause => {
      if (active && cause.message === 'activation') return setStatus('activate')
      if (!active) return
      setStatus('login')
      setError(t('Sunucuya bağlanılamadı. Bağlantınızı kontrol edin.'))
    })
    return () => { active = false; channel.close() }
  }, [])

  async function microsoft(){
    setBusy(true)
    setError('')
    try{
      const {url}=await api('entra/start',{lang:english?'en':'tr'})
      location.assign(url)
    }catch{
      setError(t('Giriş yapılamadı.'))
      setBusy(false)
    }
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api(status === 'activate' ? 'activate' : 'login', Object.fromEntries(new FormData(event.currentTarget)))
      new BroadcastChannel('istra-session').postMessage('login')
      location.reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Giriş yapılamadı.'))
      setBusy(false)
    }
  }

  if (status === 'ready') return children
  if (status === 'loading') return <p role="status" className="p-6">{t('Oturum kontrol ediliyor…')}</p>
  return (
    <main className="flex min-h-dvh items-center justify-center bg-(--bg) p-4">
      <form onSubmit={login} className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-(--border) bg-(--bg-sidebar) p-6">
        <div className="flex items-center justify-between gap-3">
          <LogoLockup />
          <a className="rounded-md px-2 py-2 text-xs text-(--fg-2) hover:bg-(--surface)"
            href={english ? '?lang=tr' : '?lang=en'} lang={english ? 'tr' : 'en'}>
            {english ? 'Türkçe' : 'English (preview)'}
          </a>
        </div>
        <h1 className="text-xl font-semibold">{status === 'activate' ? 'Yeni parola belirleyin' : t('Ekibinize giriş yapın')}</h1>
        {status==='login' && entra && <Button size="lg" disabled={busy} onClick={microsoft}>{t('Microsoft ile giriş yap')}</Button>}
        {status !== 'activate' && <>
        <label className="flex flex-col gap-1.5 text-xs text-(--fg-2)">
          {t('Kullanıcı adı')}
          <input className={inputClass()} required name="login" autoComplete="username" />
        </label></>}
        <label className="flex flex-col gap-1.5 text-xs text-(--fg-2)">
          {t('Parola')}
          <input className={inputClass()} required name="password" type="password" minLength={12} autoComplete={status === 'activate' ? 'new-password' : 'current-password'} />
        </label>
        {error && <p role="alert" className="text-xs text-(--rejected)">{error}</p>}
        <Button type="submit" variant="primary" size="lg" disabled={busy}>
          {status === 'activate' ? 'Kaydet ve girişe dön' : busy ? t('Giriş yapılıyor…') : t('Giriş yap')}
        </Button>
      </form>
    </main>
  )
}

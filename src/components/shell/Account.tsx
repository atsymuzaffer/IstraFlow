import { t } from '../../lib/i18n'
import { useState } from 'react'
import { LogOut, RefreshCw } from 'lucide-react'
import { api, refresh } from '../../domain/client'
import { useSelectedPersona } from '../../state/useSelectedPersona'
import { roleLabel } from '../../lib/trLabels'
import { Button } from '../ui/Button'
import { Toast } from '../ui/Toast'

export function Account() {
  const { persona } = useSelectedPersona()
  const [error, setError] = useState('')
  async function run(logout: boolean) {
    setError('')
    try {
      if (!logout) return await refresh()
      await api('logout', {})
      new BroadcastChannel('istra-session').postMessage('logout')
      location.reload()
    } catch {
      setError(logout ? t('Çıkış yapılamadı. Tekrar deneyin.') : t('Veriler alınamadı. Tekrar deneyin.'))
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-center gap-1">
      <div className="w-full px-2 pb-2 max-[1279px]:hidden">
        <p className="truncate font-medium">{persona?.name}</p>
        <p className="text-xs text-(--fg-2)">{roleLabel(persona?.role ?? '')}</p>
      </div>
      <Button variant="ghost" aria-label={t('Yenile')} title={t('Yenile')} onClick={() => run(false)}>
        <RefreshCw size={16} aria-hidden /> <span className="max-[1279px]:hidden">{t('Yenile')}</span>
      </Button>
      <Button variant="ghost" aria-label={t('Çıkış yap')} title={t('Çıkış yap')} onClick={() => run(true)}>
        <LogOut size={16} aria-hidden /> <span className="max-[1279px]:hidden">{t('Çıkış')}</span>
      </Button>
      {error && <Toast kind="error" message={error} />}
    </div>
  )
}

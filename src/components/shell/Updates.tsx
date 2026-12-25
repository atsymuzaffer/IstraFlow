import { t } from '../../lib/i18n'
import { useEffect, useState } from 'react'
import { Bell } from 'lucide-react'
import { api, refresh } from '../../domain/client'
import { useDomainState } from '../../state/useDomainState'
import { changes } from '../../lib/activity'
import { Button } from '../ui/Button'

export function Updates() {
  const state = useDomainState()
  const [notice, setNotice] = useState<{ source: typeof state; message: string }>()
  useEffect(() => {
    let active = true
    let checking = false
    async function check() {
      if (document.hidden || checking) return
      checking = true
      try {
        const data = await api('state')
        if (!active || !data) return
        if (data.state.personas[0].id !== state.personas[0].id) return location.reload()
        setNotice({ source: state, message: changes(state, data.state) })
      } catch {
        if (active) setNotice({ source: state, message: t('Bağlantı kesildi. Tekrar deneyin.') })
      } finally {
        checking = false
      }
    }
    const timer = setInterval(check, 15000)
    window.addEventListener('focus', check)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [state])

  if (!notice?.message || notice.source !== state) return null
  return (
    <div role="status" className="flex items-center gap-2 border-b border-(--border) bg-(--surface) px-4 py-2">
      <Bell size={16} aria-hidden />
      <span className="flex-1">{notice.message}</span>
      <Button onClick={() => refresh().catch(() => setNotice({ source: state, message: t('Veriler alınamadı.') }))}>
        {t('Güncelle')}
      </Button>
    </div>
  )
}

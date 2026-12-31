import { t } from '../../lib/i18n'
import { Paperclip } from 'lucide-react'
import { useRef, useState } from 'react'
import { sendCommand } from '../../domain/client'
import type { Request } from '../../domain/types'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

export function RequestActions({ request, owner, assigned, retry, returned, canCancel }: {
  request: Request
  canCancel: boolean
  owner: boolean
  assigned: boolean
  returned?:boolean
  retry?: () => void
}) {
  const file = useRef<HTMLInputElement>(null)
  const [login, setLogin] = useState('')
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function run(action: 'comment' | 'cancel' | 'attach' | 'delegate', attachment?: File) {
    if (action === 'cancel' && !window.confirm(t('Talebi geri çekmek istiyor musunuz? Onay süreci sona erecek.'))) return
    setBusy(true)
    setError('')
    try {
      if (attachment) {
        if (attachment.size > 1048576) throw new Error(t('Dosya boyutu 1 MB sınırını aşıyor.'))
        const bytes = new Uint8Array(await attachment.arrayBuffer())
        let binary = ''
        for (let i = 0; i < bytes.length; i += 8192) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
        }
        await sendCommand({ action, requestId: request.id, name: attachment.name, content: btoa(binary) })
      } else {
        await sendCommand({ action, requestId: request.id, comment, login })
        if (action === 'comment') setComment('')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Talep güncellenemedi.'))
    } finally {
      setBusy(false)
    }
  }
  if (request.status !== 'in-progress' && !retry) return null
  if (!owner && !assigned) return null
  return (
    <div className="mx-auto flex max-w-[880px] flex-wrap gap-2 px-7 pt-4 max-[720px]:px-4">
      {retry ? (
        <Button onClick={retry}>{returned?'Düzeltmeyi aç':t('Düzenle ve yeniden gönder')}</Button>
      ) : (
        <>
          <form className="flex min-w-0 grow basis-64 gap-2" onSubmit={e => { e.preventDefault(); run('comment') }}>
            <input aria-label={t('Yorum')} className={inputClass() + ' min-w-0'} maxLength={2000}
              value={comment} onChange={e => setComment(e.target.value)} placeholder={t('Yorum yazın')} />
            <Button type="submit" disabled={busy || !comment.trim()}>{t('Yorum ekle')}</Button>
          </form>
          {assigned && (
            <form className="flex min-w-0 grow basis-64 gap-2" onSubmit={e => {
              e.preventDefault()
              if (window.confirm(t('Bu onay aynı roldeki kullanıcıya devredilsin mi?'))) run('delegate')
            }}>
              <input aria-label={t('Devralacak kullanıcı adı')} className={inputClass() + ' min-w-0'}
                value={login} onChange={e => setLogin(e.target.value)} placeholder={t('Devralacak kullanıcı adı')} />
              <Button type="submit" disabled={busy || !login.trim()}>{t('Devret')}</Button>
            </form>
          )}
          {owner && (
            <>
              <input hidden ref={file} type="file" accept=".pdf,.png" onChange={e => {
                const chosen = e.target.files?.[0]
                if (chosen) run('attach', chosen)
                e.target.value = ''
              }} />
              <Button onClick={() => file.current?.click()} disabled={busy} title={t('PDF veya PNG, en fazla 1 MB')}>
                <Paperclip size={14} aria-hidden />{t('Dosya ekle')}
              </Button>
            </>
          )}
          {owner && canCancel && (
            <Button variant="danger" disabled={busy} onClick={() => run('cancel')}>{t('Geri çek')}</Button>
          )}
        </>
      )}
      {error && <p role="alert" className="basis-full text-xs text-(--rejected)">{error}</p>}
    </div>
  )
}

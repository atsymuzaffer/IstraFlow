import { useState } from 'react'
import { sendCommand } from '../../domain/client'
import type { Request } from '../../domain/types'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

export function RequestActions({ request, owner, assigned, retry }: {
  request: Request
  owner: boolean
  assigned: boolean
  retry?: () => void
}) {
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function run(action: 'comment' | 'cancel') {
    if (action === 'cancel' && !window.confirm('Talebi geri çekmek istiyor musunuz? Onay süreci sona erecek.')) return
    setBusy(true)
    setError('')
    try {
      await sendCommand({ action, requestId: request.id, comment })
      setComment('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Talep güncellenemedi.')
    } finally {
      setBusy(false)
    }
  }
  if (request.status !== 'in-progress' && !retry) return null
  if (!owner && !assigned) return null
  return (
    <div className="mx-auto flex max-w-[880px] flex-wrap gap-2 px-7 pt-4 max-[720px]:px-4">
      {retry ? (
        <Button onClick={retry}>Düzenle ve yeniden gönder</Button>
      ) : (
        <>
          <form className="flex min-w-0 flex-1 gap-2" onSubmit={e => { e.preventDefault(); run('comment') }}>
            <input aria-label="Yorum" className={inputClass() + ' min-w-0'} maxLength={2000}
              value={comment} onChange={e => setComment(e.target.value)} placeholder="Yorum yazın" />
            <Button type="submit" disabled={busy || !comment.trim()}>Yorum ekle</Button>
          </form>
          {owner && (
            <Button variant="danger" disabled={busy} onClick={() => run('cancel')}>Geri çek</Button>
          )}
        </>
      )}
      {error && <p role="alert" className="basis-full text-xs text-(--rejected)">{error}</p>}
    </div>
  )
}

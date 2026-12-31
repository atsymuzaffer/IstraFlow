import { useEffect, useState } from 'react'
import { api } from '../../domain/client'
import { useUiStore } from '../../state/uiStore'
import { t } from '../../lib/i18n'
import { Button } from '../ui/Button'

type MailDraft = { id: string; workflow: string; sender: string; subject: string; received: number }
export function MailQueue() {
  const start = useUiStore((s) => s.startProcess)
  const [rows, setRows] = useState<MailDraft[]>([])
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [discard, confirm] = useState('')
  const [revision, reload] = useState(0)
  useEffect(() => {
    let active = true
    const refresh = () => reload((n) => n + 1)
    const timer = setTimeout(refresh, 60000)
    window.addEventListener('focus', refresh)
    api('mail')
      .then((data) => {
        if (active && data) {
          setRows(data)
          fail('')
        }
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [revision])
  async function review(id: string, remove = false) {
    wait(true)
    try {
      if (remove) {
        await api('mail/' + id + '/discard', {})
        confirm('')
        reload((n) => n + 1)
      } else {
        const draft = await api('mail/' + id)
        if (draft)
          start(
            draft.workflow,
            { subject: draft.subject, description: draft.body },
            { id, sender: draft.sender },
          )
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  if (!rows.length && !error) return null
  return (
    <section
      className="rounded-lg border border-(--border) bg-(--bg-sidebar) p-4 space-y-3"
      aria-label={t('E-posta taslakları')}
    >
      <h3 className="font-semibold">{t('E-posta taslakları')}</h3>
      {error && <p role="alert">{error}</p>}
      {rows.map((r) => (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-(--border) p-3" key={r.id}>
          <div className="min-w-0 grow basis-64">
            <p className="truncate text-sm">
              <bdi>{r.subject}</bdi>
            </p>
            <p className="break-words text-xs text-(--fg-2)">
              <bdi>{r.sender}</bdi> / {new Date(r.received).toLocaleString(document.documentElement.lang)}
            </p>
          </div>
          {discard === r.id ? (
            <>
              <Button disabled={busy} onClick={() => confirm('')}>
                {t('Vazgeç')}
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => review(r.id, true)}>
                {t('Taslağı sil')}
              </Button>
            </>
          ) : (
            <>
              <Button disabled={busy} onClick={() => review(r.id)}>
                {t('İletiyi incele')}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => confirm(r.id)}>
                {t('Kaldır')}
              </Button>
            </>
          )}
        </div>
      ))}
    </section>
  )
}

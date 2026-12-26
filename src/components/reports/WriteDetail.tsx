import { useState, type FormEvent } from 'react'
import { ArrowLeft, ClipboardCheck, History, Search } from 'lucide-react'
import type { JournalEntry, ReviewDecision } from '../../domain/writeReviews'
import { api } from '../../domain/client'
import { WriteStatusBadge } from './WriteStatusBadge'
import { Button } from '../ui/Button'
import { inputClass, textareaClass } from '../ui/controls'

const decisions: Record<ReviewDecision, string> = {
  note: 'İnceleme notu',
  applied: 'Hedefte uygulandı',
  absent: 'Hedefte uygulanmadı',
  reopen: 'İnceleme yeniden açıldı',
}

interface Props {
  entry: JournalEntry
  userId: string
  onSaved: (decision: ReviewDecision) => void
  onBack: () => void
}

export function WriteDetail({ entry, userId, onSaved, onBack }: Props) {
  const { execution, node, request, started, status, latest, category, reviews } = entry
  const [decision, choose] = useState<ReviewDecision>(category === 'reviewed' ? 'reopen' : 'note')
  const [note, edit] = useState('')
  const [verified, verify] = useState(false)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const [checking, setChecking] = useState(false)
  const [inspection, setInspection] = useState<{ count: number; more: boolean; checkedAt: string }>()
  const [checkError, setCheckError] = useState('')
  const reference = { userId, execution, node, request, started, status, latest }
  async function inspect() {
    if (!entry.canInspect || checking || busy) return
    setChecking(true)
    setCheckError('')
    setInspection(undefined)
    verify(false)
    try {
      const result = await api('reports/writes/inspect', reference)
      if (result) setInspection(result)
    } catch (e) {
      setCheckError((e as Error).message)
    } finally {
      setChecking(false)
    }
  }
  const closing = decision === 'applied' || decision === 'absent'
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || checking || category === 'completed') return
    if (!note.trim()) return fail('İnceleme notu zorunludur.')
    if (closing && !verified) return fail('Önce hedef sistemdeki sonucu kontrol edin.')
    wait(true)
    fail('')
    try {
      const result = await api('reports/writes', {
        ...reference,
        decision,
        note: note.trim(),
        verified,
      })
      if (result) onSaved(decision)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }

  async function copyId() {
    try {
      await navigator.clipboard.writeText(request)
      setCopied(true)
      setCopyError(false)
    } catch {
      setCopyError(true)
    }
  }

  return (
    <section
      aria-label="SQL işlem ayrıntısı"
      className="min-w-0 space-y-4 rounded-lg border border-(--border) bg-(--bg-sidebar) p-4"
    >
      <Button variant="ghost" onClick={onBack} className="lg:hidden">
        <ArrowLeft size={14} aria-hidden />
        Listeye dön
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
        <WriteStatusBadge entry={entry} />
        <time dateTime={started} className="text-xs text-(--fg-2)">
          {new Date(started).toLocaleString('tr')}
        </time>
      </div>
      <div>
        <h2 className="break-words text-base font-semibold">{entry.label}</h2>
        <p className="break-words text-xs text-(--fg-2)">
          {entry.workflow} / v{entry.version}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-xs">
        {[
          ['Bağlantı', entry.connection],
          ['Hedef tablo', entry.table],
          ['İşlem', entry.operation],
          ['Çalışma biçimi', entry.each ? 'Her satır için' : 'Form için tek işlem'],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="mb-1 text-(--fg-2)">{label}</dt>
            <dd className="break-words font-medium">{value || 'Bilinmiyor'}</dd>
          </div>
        ))}
        <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-(--border) pt-3">
          <div className="min-w-0">
            <dt className="mb-1 text-(--fg-2)">Talep numarası</dt>
            <dd className="select-all break-all font-medium">{request}</dd>
          </div>
          <Button onClick={copyId}>
            <ClipboardCheck size={14} aria-hidden />
            {copied ? 'Kopyalandı' : 'Numarayı kopyala'}
          </Button>
        </div>
      </dl>
      {copyError && (
        <p role="alert" className="text-xs text-(--fg-2)">
          Numarayı seçip elle kopyalayın.
        </p>
      )}

      {entry.canInspect && (
        <div className="space-y-2 rounded-md border border-(--border) bg-(--surface) p-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={checking || busy} onClick={inspect}>
              <Search size={14} aria-hidden />
              {checking ? 'Kontrol ediliyor…' : 'Hedefte ara'}
            </Button>
            <span role="status" className="text-xs tabular-nums">
              {inspection ? (
                <>
                  {inspection.count}
                  {inspection.more ? '+' : ''} eşleşen satır /{' '}
                  {new Date(inspection.checkedAt).toLocaleTimeString('tr')}
                </>
              ) : (
                'Talep numarasıyla salt okunur kontrol'
              )}
            </span>
          </div>
          {checkError && (
            <p role="alert" className="text-xs text-(--rejected)">
              {checkError}
            </p>
          )}
          {inspection && (
            <p className="max-w-prose text-xs leading-5 text-(--fg-2)">
              Bu sayı aynı talep numarasını taşıyan mevcut satırları gösterir. İşlemin sonucunu ayrıca
              doğrulayın.
            </p>
          )}
        </div>
      )}
      {category !== 'completed' && (
        <form onSubmit={submit} className="border-t border-(--border) pt-4">
          <fieldset disabled={busy || checking} className="min-w-0 space-y-3">
            <legend className="mb-2 font-semibold">
              {category === 'reviewed' ? 'İncelemeyi yeniden aç' : 'İşlemi incele'}
            </legend>
            <p className="max-w-prose text-xs leading-5 text-(--fg-2)">
              {status === 'check'
                ? 'SQL sonucu doğrulanamadı. Hedef sistemde talep numarasını ve ilgili tüm satırları kontrol edin.'
                : status === 'pending'
                  ? 'İşlem hâlâ sürüyor olabilir. Sonuç gelene kadar yalnızca not ekleyebilirsiniz.'
                  : 'Akış SQL adımında bekliyor. Yazma kaydı henüz oluşmadı. Yalnızca not ekleyebilirsiniz.'}{' '}
              İnceleme kaydı SQL’i tekrar çalıştırmaz ve akışın durumunu değiştirmez.
            </p>
            {category === 'open' && status === 'check' && (
              <label className="block text-xs text-(--fg-2)">
                İnceleme sonucu
                <select
                  className={inputClass() + ' mt-1'}
                  value={decision}
                  onChange={(e) => {
                    choose(e.target.value as ReviewDecision)
                    verify(false)
                    fail('')
                  }}
                >
                  <option value="note">Not ekle ve açık tut</option>
                  <option value="applied">Hedefte uygulandı</option>
                  <option value="absent">Hedefte uygulanmadı</option>
                </select>
              </label>
            )}
            <label className="block text-xs text-(--fg-2)">
              İnceleme notu
              <textarea
                aria-required="true"
                maxLength={1000}
                value={note}
                className={textareaClass() + ' mt-1'}
                placeholder="Kontrolü veya takip numarasını yazın. Kişisel veri ve parola eklemeyin."
                onChange={(event) => {
                  edit(event.target.value)
                  fail('')
                }}
              />
            </label>
            {closing && (
              <label className="flex items-start gap-2 text-xs leading-5">
                <input
                  type="checkbox"
                  className="mt-1 accent-(--accent)"
                  checked={verified}
                  onChange={(e) => {
                    verify(e.target.checked)
                    fail('')
                  }}
                />
                Sonucu hedef sistemde kontrol ettim.
              </label>
            )}
            {error && (
              <p role="alert" className="text-xs text-(--rejected)">
                {error}
              </p>
            )}
            <Button type="submit" variant="primary" disabled={busy}>
              {busy
                ? 'Kaydediliyor…'
                : closing
                  ? 'İncelemeyi kapat'
                  : decision === 'reopen'
                    ? 'Yeniden aç'
                    : 'Notu kaydet'}
            </Button>
          </fieldset>
        </form>
      )}
      {reviews.length > 0 && (
        <div className="space-y-3 border-t border-(--border) pt-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <History size={14} aria-hidden />
            İnceleme geçmişi
          </h3>
          {reviews.map((review) => (
            <div key={review.revision} className="border-l border-(--border) pl-3 text-xs leading-5">
              <p className="break-words font-medium">
                {decisions[review.decision]} / {review.reviewer}
              </p>
              <time className="text-(--fg-2)" dateTime={review.at}>
                {new Date(review.at).toLocaleString('tr')}
              </time>
              <p className="whitespace-pre-wrap break-words">{review.note}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

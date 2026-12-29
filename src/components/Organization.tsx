import { useEffect, useState } from 'react'
import { Network, Users, CalendarDays, Table2 } from 'lucide-react'
import type { Directory, Staff, Permission } from '../domain/access'
import { hasRole, permissions, permitted } from '../domain/access'
import { api, refresh } from '../domain/client'
import { roleLabel } from '../lib/trLabels'
import { useSelectedPersona } from '../state/useSelectedPersona'
import { Button } from './ui/Button'
import { inputClass } from './ui/controls'

const tabs = [
  ['Dizin', Users],
  ['Organizasyon şeması', Network],
  ['Yetki matrisi', Table2],
  ['İzin ve vekâlet', CalendarDays],
] as const
export function OrganizationTabs({ tab, choose }: { tab: number; choose: (tab: number) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Çalışan yönetimi">
      {tabs.map(([t, Icon], i) => (
        <Button
          key={t}
          aria-pressed={i === tab}
          variant={tab === i ? 'secondary' : 'ghost'}
          onClick={() => choose(i)}
        >
          <Icon size={14} />
          {t}
        </Button>
      ))}
    </div>
  )
}

type Props = {
  list: Directory
  edit: (p: Staff) => void
  reload: () => void
  labels: Record<Permission, string>
}

function Chart({ people, edit }: { people: Staff[]; edit: Props['edit'] }) {
  const active = people.filter((p) => p.active)
  const [filter, search] = useState('')
  const byId = new Map(active.map((p) => [p.id, p]))
  const children = new Map<string, Staff[]>()
  const shown = new Set<string>()
  for (const p of active) {
    const id = byId.has(p.manager) ? p.manager : ''
    children.set(id, [...(children.get(id) ?? []), p])
    if (
      ![p.name, p.title, p.department, p.branch]
        .join(' ')
        .toLocaleLowerCase('tr')
        .includes(filter.trim().toLocaleLowerCase('tr'))
    )
      continue
    let parent: Staff | undefined = p
    while (parent && !shown.has(parent.id)) {
      shown.add(parent.id)
      parent = byId.get(parent.manager)
    }
  }
  function rows(id: string) {
    return (children.get(id) ?? [])
      .filter((p) => shown.has(p.id))
      .map((p) => {
        const team = children.get(p.id)
        const title = (
          <span className="break-words">
            <strong>{p.name}</strong>{' '}
            <span className="text-xs text-(--fg-2)">
              {[p.title, p.department, p.branch].filter(Boolean).join(' / ')}
            </span>
          </span>
        )
        const button = (
          <Button size="sm" onClick={() => edit(p)} aria-label={p.name + ' hesabını aç'}>
            Hesabı aç
          </Button>
        )
        return (
          <li key={p.id} className="space-y-2 rounded-md border-l-2 border-(--border) pl-3">
            {team?.length ? (
              <details open key={filter}>
                <summary className="cursor-pointer py-2">
                  {title} <span className="text-xs text-(--fg-2)">({team.length} kişi)</span>
                </summary>
                {button}
                <ul className="ml-2 mt-3 space-y-3">{rows(p.id)}</ul>
              </details>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                {title}
                {button}
              </div>
            )}
          </li>
        )
      })
  }
  return (
    <div className="space-y-4">
      <input
        className={inputClass() + ' max-w-sm'}
        type="search"
        aria-label="Şemada ara"
        placeholder="Ad, unvan, departman veya şube"
        value={filter}
        onChange={(e) => search(e.target.value)}
      />
      <p className="text-xs text-(--fg-2)">
        Etkin çalışanlar ve doğrudan bağlı oldukları amirler gösterilir. Bağlantıyı değiştirmek için hesabı
        açın.
      </p>
      <ul className="space-y-4 overflow-auto">{rows('')}</ul>
      {!shown.size && <p>Eşleşen çalışan yok.</p>}
    </div>
  )
}

function Matrix({ list, labels, edit, reload }: Props) {
  const { persona } = useSelectedPersona()
  const [draft, change] = useState<Staff>()
  const [busy, wait] = useState(false)
  const [notice, show] = useState('')
  const [query, search] = useState('')
  const full = permissions.every((p) => permitted(persona, p))
  const roles = list.roles.filter((r) => r !== 'Admin')
  const visible = list.staff.filter((p) =>
    (p.name + ' ' + p.department + ' ' + p.login)
      .toLocaleLowerCase('tr')
      .includes(query.toLocaleLowerCase('tr')),
  )
  async function save() {
    if (!draft || busy) return
    wait(true)
    show('')
    try {
      await api('staff', {
        ...draft,
        permissions: draft.permissions ?? [],
        revision: list.revision,
        reset: false,
      })
      change(undefined)
      show('Yetkiler kaydedildi.')
      reload()
      await refresh()
    } catch (e) {
      show((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="space-y-3">
      <input
        className={inputClass() + ' max-w-sm'}
        type="search"
        value={query}
        aria-label="Matriste ara"
        placeholder="Ad, kullanıcı veya departman"
        onChange={(e) => search(e.target.value)}
      />
      <p className="text-xs text-(--fg-2)">
        Her seferinde bir satırı düzenleyin. Yönetici statüsü ve bekleyen işlerin devri hesap ekranından
        değiştirilir.
      </p>
      <div className="overflow-auto rounded-lg border border-(--border)">
        <table className="w-full whitespace-nowrap text-center text-xs">
          <thead className="bg-(--surface) text-balance whitespace-normal">
            <tr>
              <th className="p-3 text-left">Çalışan</th>
              {roles.map((r) => (
                <th key={r} className="p-2">
                  {roleLabel(r)}
                </th>
              ))}
              {permissions.map((p) => (
                <th key={p} className="p-2">
                  {labels[p]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((person) => {
              const p = draft?.id === person.id ? draft : person
              const locked =
                busy ||
                !p.active ||
                p.id === persona?.id ||
                !!(draft && draft.id !== p.id) ||
                (p.role === 'Admin' && !full)
              const held = p.roles ?? [p.role]
              const rights = p.permissions ?? []
              return (
                <tr key={p.id} className="border-t border-(--border)">
                  <th className="sticky left-0 bg-(--bg-sidebar) p-2 text-left">
                    <button
                      type="button"
                      disabled={!!draft}
                      className="min-h-8 underline"
                      onClick={() => edit(person)}
                    >
                      {p.name}
                    </button>{' '}
                    {p.role === 'Admin' ? ' / Admin' : ''}
                    {p.active ? '' : ' / Pasif'}
                  </th>
                  {roles.map((r) => (
                    <td key={r}>
                      <input
                        aria-label={p.name + ' / ' + roleLabel(r)}
                        disabled={locked}
                        type="checkbox"
                        checked={held.includes(r)}
                        onChange={(e) =>
                          change({
                            ...p,
                            roles: e.target.checked ? [...held, r] : held.filter((v) => v !== r),
                          })
                        }
                      />
                    </td>
                  ))}
                  {permissions.map((r) => (
                    <td key={r}>
                      {p.role === 'Admin' ? (
                        <input
                          aria-label={p.name + ' / ' + labels[r]}
                          disabled={locked}
                          type="checkbox"
                          checked={rights.includes(r)}
                          onChange={(e) =>
                            change({
                              ...p,
                              permissions: e.target.checked ? [...rights, r] : rights.filter((v) => v !== r),
                            })
                          }
                        />
                      ) : (
                        '—'
                      )}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!visible.length && <p>Eşleşen hesap yok.</p>}
      {draft && (
        <div className="flex flex-wrap items-center gap-2">
          <span>{draft.name} / Kaydedince açık oturumları kapanır.</span>
          <Button onClick={() => change(undefined)} disabled={busy}>
            Vazgeç
          </Button>
          <Button variant="primary" onClick={save} disabled={busy || !draft.roles?.length}>
            Yetkileri kaydet
          </Button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  )
}

interface Leave {
  id: string
  person: string
  substitute: string
  starts: number
  ends: number
  cancelled: number
}
function LeaveEditor({ list, reload }: Props) {
  const [now, clock] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => clock(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [])
  const [plans, set] = useState<Leave[]>([])
  const [person, pick] = useState('')
  const [substitute, cover] = useState('')
  const [start, from] = useState('')
  const [end, to] = useState('')
  const [message, notify] = useState('')
  const [busy, wait] = useState(false)
  const active = list.staff.filter((p) => p.active)
  const staff = active.find((p) => p.id === person)
  const options = active.filter(
    (other) =>
      staff &&
      other.id !== person &&
      list.roles.some(
        (role) => !['Admin', 'Requester'].includes(role) && hasRole(staff, role) && hasRole(other, role),
      ),
  )
  const name = (id: string) => list.staff.find((p) => p.id === id)?.name ?? 'Pasif hesap'
  useEffect(() => {
    api('leave')
      .then(set)
      .catch((e) => notify(e.message))
  }, [list.revision])
  async function save(cancel?: string) {
    if (cancel && !window.confirm('Plan iptal edilip açık görevler geri verilsin mi?')) return
    wait(true)
    try {
      const data = cancel
        ? { cancel }
        : {
            person,
            substitute,
            starts: Date.parse(start + 'T00:00:00+03:00'),
            ends: Date.parse(end + 'T00:00:00+03:00') + 86400000,
          }
      set(await api('leave', { ...data, revision: list.revision }))
      notify(cancel ? 'İzin planı iptal edildi.' : 'İzin planı kaydedildi.')
      reload()
      await refresh()
    } catch (e) {
      notify((e as Error).message)
      reload()
    } finally {
      wait(false)
    }
  }
  const day = (n: number) => new Date(n).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' })
  return (
    <div className="space-y-4">
      <p className="text-xs leading-5 text-(--fg-2)">
        Türkiye saatiyle son gün dahil. Yalnızca ortak onay rollerindeki kişisel işler aktarılır. Rol
        kuyrukları ve paralel kararlar korunur. İzin bitince sonuçlanmamış işler geri döner.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">
          İzinli çalışan
          <select
            className={inputClass()}
            value={person}
            onChange={(e) => {
              pick(e.target.value)
              cover('')
            }}
          >
            <option value="">Seçin</option>
            {active.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          Vekil
          <select className={inputClass()} value={substitute} onChange={(e) => cover(e.target.value)}>
            <option value="">{person && !options.length ? 'Ortak onay rolü bulunamadı' : 'Seçin'}</option>
            {options.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          İlk gün
          <input type="date" className={inputClass()} value={start} onChange={(e) => from(e.target.value)} />
        </label>
        <label className="grid gap-1">
          Son gün
          <input
            type="date"
            className={inputClass()}
            min={start}
            value={end}
            onChange={(e) => to(e.target.value)}
          />
        </label>
      </div>
      <Button
        disabled={busy || !person || !substitute || !start || !end || start > end}
        variant="primary"
        onClick={() => save()}
      >
        İzin planı ekle
      </Button>
      {message && <p role="status">{message}</p>}
      {plans.map((p) => (
        <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md bg-(--surface) p-3">
          <div className="mr-auto">
            <strong>{name(p.person)}</strong> / Vekil {name(p.substitute)}
            <p className="text-xs text-(--fg-2)">
              {day(p.starts)} – {day(p.ends - 1)}
            </p>
          </div>
          {p.cancelled ? (
            'İptal edildi'
          ) : p.ends <= now ? (
            'Bitti'
          ) : (
            <>
              <span>{p.starts > now ? 'Planlandı' : 'Etkin'}</span>
              <Button size="sm" onClick={() => save(p.id)} disabled={busy}>
                İptal et
              </Button>
            </>
          )}
        </div>
      ))}
    </div>
  )
}

export function Organization({ tab, ...props }: Props & { tab: number }) {
  return (
    <section className="rounded-lg border border-(--border) bg-(--bg-sidebar) p-4">
      <h2 className="mb-4 font-semibold">{tabs[tab][0]}</h2>
      {tab === 1 ? (
        <Chart people={props.list.staff} edit={props.edit} />
      ) : tab === 2 ? (
        <Matrix {...props} />
      ) : (
        <LeaveEditor {...props} />
      )}
    </section>
  )
}

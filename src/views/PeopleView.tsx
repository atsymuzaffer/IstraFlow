import { useEffect, useState } from 'react'
import { UserPlus, Users } from 'lucide-react'
import { api, refresh } from '../domain/client'
import { permissions, type Directory, type Staff } from '../domain/access'
import { Button } from '../components/ui/Button'
import { inputClass } from '../components/ui/controls'
import { ViewHeader } from '../components/shell/ViewHeader'
import { roleLabel } from '../lib/trLabels'
import { useSelectedPersona } from '../state/useSelectedPersona'

const labels = { reports:'Şirket raporları',export:'Rapor indirme', accounts: 'Hesap yönetimi', design: 'Tasarım', publish: 'Yayın', sources: 'Veri kaynakları', write: 'SQL yazma', audit: 'Denetim' }
const blank = { id: '', name: '', login: '', branch: '', department: '', title: '', manager: '', active: true, role: 'Requester', roles: ['Requester'], permissions: [] }
const fields = { login: 'Kullanıcı adı', name: 'Ad soyad', branch: 'Şube', department: 'Departman', title: 'Unvan' } as const
const label = 'grid gap-1 text-xs text-(--fg-2)'
const panel = 'rounded-lg border border-(--border) bg-(--bg-sidebar) p-4'
export function PeopleView() {
  const { persona } = useSelectedPersona()
  const [list, setList] = useState<Directory>()
  const [person, setPerson] = useState<Staff>(blank)
  const [query, search] = useState('')
  const [message, notify] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [reset, setReset] = useState(false)
  const [successor, handover] = useState('')
  const [role, setRole] = useState('')
  const [reload, load] = useState(0)
  useEffect(() => {
    let active = true
    api('staff').then(data => { if (active) setList(data) }).catch(e => fail(e.message))
    return () => { active = false }
  }, [reload])
  function edit(p: Staff) { setPerson(p); setReset(false); handover(''); notify(''); fail('') }
  async function save(newRole: boolean) {
    if (!list || busy) return
    wait(true)
    fail('')
    notify('')
    try {
      const data = await api('staff', { revision: list.revision, ...(newRole ? { role } : { ...person, reset, successor }) })
      edit(blank)
      setRole('')
      notify(data.code ? 'Tek kullanımlık giriş kodu (güvenle iletin)   ' + data.code : 'Değişiklik kaydedildi.')
      load(n => n + 1)
      await refresh()
    } catch (err) { fail((err as Error).message) } finally { wait(false) }
  }
  const roles = person.roles ?? []
  const visible = list?.staff.filter(p => [p.login,p.name,p.branch,p.department,p.title].join(' ').toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr')))
  return <>
    <ViewHeader title="Kullanıcılar" actions={<Button variant="primary" onClick={() => edit(blank)}><UserPlus size={16}/>Kullanıcı ekle</Button>} />
    <div className="min-h-0 flex-1 overflow-auto p-4">
      <div className="mx-auto max-w-6xl space-y-4">
        {message && <div role="status" className={panel + ' break-words select-all'}>{message}</div>}
        {error && <div role="alert" className="text-(--rejected)">{error} <Button onClick={() => load(n => n+1)}>Listeyi yenile</Button></div>}
        {!list ? <p>Liste yükleniyor…</p> : <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="flex items-center gap-2"><Users size={16}/><h2 className="font-semibold">Şirket dizini ({list.staff.length})</h2></div>
            <input className={inputClass()} aria-label="Çalışan ara" placeholder="Ad, departman veya şube ara" value={query} onChange={e => search(e.target.value)}/>
            <div className="max-h-96 overflow-auto rounded-lg border border-(--border)">
              {visible?.map(p => <button key={p.id} onClick={() => edit(p)} aria-pressed={p.id === person.id}
                className="flex w-full flex-wrap items-center justify-between gap-2 border-b border-(--border) px-4 py-3 text-left hover:bg-(--surface) aria-pressed:bg-(--surface)">
                <span className="min-w-0 break-words"><b>{p.name}</b><span className="block text-xs text-(--fg-2)">{[p.login,p.department,p.branch].filter(Boolean).join(' / ')}</span></span>
                <span className="text-xs text-(--fg-2)">{p.active ? p.roles?.map(roleLabel).join(', ') : 'Pasif'}</span>
              </button>)}
              {!visible?.length && <p className="p-4">Eşleşen kullanıcı yok.</p>}
            </div>
            <form className="flex items-end gap-2" onSubmit={e => {e.preventDefault(); save(true)}}>
              <label className={label+' flex-1'}>Yeni onay rolü<input required maxLength={80} className={inputClass()} placeholder="Örn. Depo sorumlusu" value={role} onChange={e => setRole(e.target.value)}/></label>
              <Button type="submit" disabled={busy}>Rol ekle</Button>
            </form>
          </div>
          <form className={panel+' space-y-4'} onSubmit={e => {e.preventDefault(); save(false)}}>
            <h2 className="font-semibold">{person.id ? 'Kullanıcı bilgileri' : 'Yeni kullanıcı'}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {(Object.keys(fields) as (keyof typeof fields)[]).map(k => <label className={label} key={k}>{fields[k]}
                <input className={inputClass()} required={k==='name'||k==='login'} maxLength={80} value={person[k]} onChange={e => setPerson({...person,[k]:e.target.value})}/></label>)}
              <label className={label}>Bağlı olduğu amir<select className={inputClass()} value={person.manager} onChange={e => setPerson({...person, manager:e.target.value})}>
                <option value="">Atanmadı</option>{list.staff.filter(p => p.active && p.id !== person.id).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            </div>
            <fieldset className="grid grid-cols-2 gap-2"><legend className="mb-2 font-medium">Roller</legend>
              {list.roles.map(r => <label key={r}><input type="checkbox" checked={roles.includes(r)}
                onChange={e => setPerson({...person,roles:e.target.checked ? [...roles,r] : roles.filter(v => v!==r)})}/> {roleLabel(r)}</label>)}
            </fieldset>
            {roles.includes('Admin') && <fieldset className="grid grid-cols-2 gap-2"><legend className="mb-2 font-medium">Yönetim yetkileri</legend>
              {permissions.map(p => <label key={p}><input type="checkbox" checked={person.permissions?.includes(p) ?? false} onChange={e => setPerson({...person,permissions:e.target.checked ? [...person.permissions??[],p] : person.permissions?.filter(v => v!==p)})}/> {labels[p]}</label>)}
            </fieldset>}
            {person.id && <div className="grid gap-2">
              <label><input type="checkbox" checked={person.active} onChange={e => setPerson({...person,active:e.target.checked})}/> Hesap aktif</label>
              <label><input type="checkbox" checked={reset} onChange={e => setReset(e.target.checked)}/> Parolayı sıfırla</label>
              <label className={label}>Kaldırılan rollerde kişiye devredilmiş işler<select value={successor} className={inputClass()} onChange={e => handover(e.target.value)}>
                <option value="">İlgili rolün kuyruğuna aktar</option>{list.staff.filter(p => p.active && p.id!==person.id).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            </div>}
            {persona?.id === person.id ? <p>Kendi hesabınız salt okunur.</p> : <Button type="submit" disabled={busy || !roles.length} variant="primary">{person.id ? 'Değişiklikleri kaydet' : 'Hesap oluştur'}</Button>}
          </form>
        </div>}
      </div>
    </div>
  </>
}

export function AuditView() {
  const [rows,setRows] = useState<Directory['audit']>([])
  const [error,fail] = useState('')
  const [query,search] = useState('')
  useEffect(() => { api('audit').then(setRows).catch(e => fail(e.message)) },[])
  return <><ViewHeader title="Denetim kayıtları"/>
    <div className="space-y-3 overflow-auto p-5">
      <input className={inputClass()} placeholder="Son 200 işlemde ara" aria-label="Denetim kaydı ara" value={query} onChange={e=>search(e.target.value)}/>
      {error && <p role="alert">{error}</p>}
      {rows.filter(r=>[r.name,r.action,r.target].join(' ').toLowerCase().includes(query.toLowerCase())).map(r=><div key={r.revision} className="grid gap-2 border-b border-(--border) pb-3 sm:grid-cols-4"><span>{new Date(r.at).toLocaleString('tr')}</span><b>{r.name}</b><span>{r.action}</span><span className="break-all text-(--fg-2)">{r.target}</span></div>)}
    </div></>
}

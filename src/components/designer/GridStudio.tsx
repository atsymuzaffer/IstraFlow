import { EnglishInput } from './EnglishInput'
import { useState } from 'react'
import { Plus, ArrowUp, ArrowDown, Trash2 } from 'lucide-react'
import { columnTypes, numeric, locked, type GridColumn } from '../../domain/grid'
import { AccessEditor } from './FormBehavior'
import type { FormField, Role } from '../../domain/types'
import type { SavedLookup } from '../../domain/lookup'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

const labels = {
  text: 'Metin',
  number: 'Sayı',
  checkbox: 'Onay',
  date: 'Tarih',
  lookup: 'SQL listesi',
  select: 'Seçim',
  formula: 'Formül',
  detail: 'Alt tablo',
}
const label = 'grid gap-1 text-xs text-(--fg-2)'
export function GridStudio({
  nested = false,
  field,
  roles,
  sources,
  patch,
}: {
  nested?: boolean
  roles:Role[]
  field: FormField
  sources: SavedLookup[]
  patch: (update: Partial<FormField>) => void
}) {
  const cols = field.grid ?? []
  const [position, set] = useState(0)
  const i = Math.min(position, cols.length - 1)
  const col = cols[i]
  const source = sources.find((s) => s.id === field.lookupId)
  function save(grid: GridColumn[], lookupId = field.lookupId) {
    patch({ grid, lookupId: grid.some((c) => c.type === 'lookup') ? lookupId : undefined })
  }
  function change(update: Partial<GridColumn>) {
    save(cols.map((c, j) => (i === j ? { ...c, ...update } : c)))
  }
  function move(dir: number) {
    const next = [...cols]
    next.splice(i, 1)
    next.splice(i + dir, 0, col)
    save(next)
    set(i + dir)
  }
  function add() {
    let n = cols.length + 1
    while (cols.some((c) => c.key === 'col' + n)) n++
    save([...cols, { key: 'col' + n, type: 'text', label: 'Sütun ' + n }])
    set(cols.length)
  }
  return (
    <section className="grid min-w-0 gap-3 border-t border-(--border) pt-3">
      <div className="flex items-center justify-between">
        <b>{nested?'Alt tablo sütunları':'Sütunlar'}</b>
        <Button size="sm" disabled={cols.length >= 20} onClick={add}>
          <Plus size={14} />
          Sütun ekle
        </Button>
      </div>
      {!nested && <details className="space-y-2 rounded-lg border border-(--border) p-3">
        <summary className="cursor-pointer font-medium">Tablo araçları</summary>
        {([['add','Satır ekle'],['copy','Satır kopyala'],['delete','Satır sil'],['import','Excel yükle'],['export','Excel indir']] as const).map(([key,text])=>
          <label key={key} className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={field.tools?.[key]!==false}
              onChange={e=>patch({tools:{...field.tools,[key]:e.target.checked}})}/>{text}
          </label>)}
        <p className="text-xs text-(--fg-2)">Satır ekleme ve silme kapalıysa yalnız SQL listesindeki satırlar kullanılabilir. Veri koruması için ayrıca alan izinlerini ayarlayın.</p>
      </details>}
      {col && (
        <>
          <select
            aria-label={nested?'Alt sütun seç':'Sütun seç'}
            className={inputClass()}
            value={i}
            onChange={(e) => set(Number(e.target.value))}
          >
            {cols.map((c, j) => (
              <option key={j} value={j}>
                {j + 1}. {c.label} / {c.key}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <Button size="sm" aria-label="Sütunu sola taşı" disabled={!i} onClick={() => move(-1)}>
              <ArrowUp size={14} />
            </Button>
            <Button
              size="sm"
              aria-label="Sütunu sağa taşı"
              disabled={i === cols.length - 1}
              onClick={() => move(1)}
            >
              <ArrowDown size={14} />
            </Button>
            <Button
              size="sm"
              aria-label="Sütunu sil"
              disabled={cols.length === 1}
              onClick={() => save(cols.filter((_, j) => j !== i))}
            >
              <Trash2 size={14} />
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>
              Başlık
              <input
                className={inputClass()}
                value={col.label}
                maxLength={80}
                onChange={(e) => change({ label: e.target.value })}
              />
            </label>
            <label className={label}>
              Sütun anahtarı
              <input
                className={inputClass()}
                maxLength={40}
                value={col.key}
                onChange={(e) => change({ key: e.target.value })}
              />
            </label>
          </div>
          <EnglishInput label={nested?'İngilizce alt sütun':'İngilizce sütun'} max={200} fallback={col.label} value={col.labelEn} change={labelEn=>change({labelEn})}/>
          <label className={label}>
            Sütun türü
            <select
              className={inputClass()}
              value={col.type}
              onChange={(e) => {
                const type = e.target.value as GridColumn['type']
                change({
                  type,
                  children: undefined,
                  check: undefined,
                  formula: undefined,
                  choices: undefined,
                  bind: undefined,
                  rowFilter: undefined,
                  review: nested ? undefined : false,
                  sum: type === 'formula',
                  required: type === 'lookup' || type === 'formula' ? true : col.required,
                })
              }}
            >
              {columnTypes.filter(t=>!nested || (t!=='lookup'&&t!=='detail')).map((type) => (
                <option
                  key={type}
                  value={type}
                  disabled={type === 'lookup' && cols.some((c, j) => c.type === 'lookup' && j !== i)}
                >
                  {labels[type]}
                </option>
              ))}
            </select>
          </label>
          {col.type === 'detail' && !nested && (
            <fieldset className="min-w-0 space-y-2 rounded-lg border border-(--border) p-3">
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={!!col.children} onChange={e=>change({children:e.target.checked?[
                  {type:'text',key:'part',label:'Parça',required:true},
                  {type:'number',key:'count',label:'Adet',sum:true,required:true}
                ]:undefined})}/> Özel alt tablo
              </label>
              <p className="text-xs text-(--fg-2)">Alt satırlar bu sütunun görüntüleme ve düzenleme izinlerini kullanır.</p>
              {col.children && <GridStudio nested key={i} roles={roles} sources={[]}
                field={{type:'grid', key:col.key,label:col.label,required:false,grid:col.children}}
                patch={v=>change({children:v.grid})}/>}
            </fieldset>
          )}
          {col.type === 'lookup' && (
            <label className={label}>
              Tablo veri kaynağı
              <select
                className={inputClass()}
                value={field.lookupId ?? ''}
                onChange={(e) =>
                  patch({
                    lookupId: e.target.value || undefined,
                    grid: cols.map((c) => ({ ...c, rowFilter: undefined })),
                  })
                }
              >
                <option value="">Liste seçin</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {col.type === 'lookup' && source && (
            <>
              <label className={label}>
                Satır filtresi
                <select
                  className={inputClass()}
                  value={col.rowFilter?.key ?? ''}
                  onChange={(e) =>
                    change({
                      rowFilter: e.target.value
                        ? { key: e.target.value, column: source.extra?.[0] ?? '' }
                        : undefined,
                    })
                  }
                >
                  <option value="">Tüm satırlarda aynı liste</option>
                  {cols
                    .slice(0, i)
                    .filter((c) => c.type === 'select' && c.required && !c.review)
                    .map((c) => (
                      <option value={c.key} key={c.key}>
                        {c.label}
                      </option>
                    ))}
                </select>
              </label>
              {col.rowFilter ? (
                <label className={label}>
                  SQL filtre sütunu
                  <select
                    className={inputClass()}
                    value={col.rowFilter.column}
                    onChange={(e) =>
                      change({ rowFilter: { key: col.rowFilter!.key, column: e.target.value } })
                    }
                  >
                    <option value="">Ek sütun seçin</option>
                    {source.extra?.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="text-xs text-(--fg-2)">
                  Filtre için önce zorunlu ve onayda kilitli bir seçim sütunu ekleyin.
                </p>
              )}
            </>
          )}
          {col.type === 'select' && (
            <label className={label}>
              Seçenekler (virgülle ayırın)
              <input
                className={inputClass()}
                value={col.choices?.join(',') ?? ''}
                onChange={(e) => change({ choices: e.target.value.split(',').map((v) => v.trim()) })}
              />
            </label>
          )}
          {col.type === 'formula' && (
            <label className={label}>
              Satır formülü
              <input
                className={inputClass()}
                maxLength={160}
                value={col.formula ?? ''}
                onChange={(e) => change({ formula: e.target.value })}
              />
              Önceki sayısal sütunlar —{' '}
              {cols
                .slice(0, i)
                .filter(numeric)
                .map((c) => c.key)
                .join(', ') || 'Yok'}
            </label>
          )}
          {['text', 'number'].includes(col.type) && (source || col.bind) && (
            <label className={label}>
              SQL’den getir
              <select
                className={inputClass()}
                value={col.bind ?? ''}
                onChange={(e) => change({ bind: e.target.value || undefined, review: false })}
              >
                <option value="">Elle giriş</option>
                <option value="$label">Görünen metin</option>
                <option value="$value">Kayıt kodu</option>
                {source?.extra?.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          )}
          <label className={label}>Sütun genişliği
            <select className={inputClass()} value={col.width??'normal'} onChange={e=>change({width:e.target.value as GridColumn['width']})}>
              <option value="compact">Dar</option><option value="normal">Normal</option><option value="wide">Geniş</option>
            </select>
          </label>
          {!nested && <AccessEditor item={col} patch={change} roles={roles} column/>}
          {!nested && numeric(col) && <GridRule column={col} columns={cols} change={change}/>}
          {numeric(col) && (
            <label>
              <input
                type="checkbox"
                checked={!!col.sum}
                onChange={(e) => change({ sum: e.target.checked })}
              />{' '}
              Alt toplam göster
            </label>
          )}
          {col.type !== 'formula' && (
            <label>
              <input
                type="checkbox"
                checked={!!col.required}
                onChange={(e) => change({ required: e.target.checked })}
              />{' '}
              Hücre zorunlu
            </label>
          )}
          {!nested && !locked(col) && col.type !== 'lookup' && (
            <label>
              <input
                type="checkbox"
                checked={!!col.review}
                onChange={(e) => change({ review: e.target.checked })}
              />{' '}
              Onayda düzenlenebilir
            </label>
          )}
          <p className="text-xs text-(--fg-2)">
            Onay düğümünde tabloya da düzenleme izni verin. Hesap ve SQL sütunları salt okunur.
          </p>
        </>
      )}
    </section>
  )
}

function GridRule({column,columns,change}:{column:GridColumn;columns:GridColumn[];change:(delta:Partial<GridColumn>)=>void}){
  const rule=column.check
  return <div className="grid gap-2 rounded-lg border border-(--border) p-3 text-xs">
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={!!rule} onChange={e=>change({check:e.target.checked?{
        operator:'gt',limit:'0',effect:'warn',message:'Değeri kontrol edin.'
      }:undefined})}/> Hücre kuralı
    </label>
    {rule && <>
      <select className={inputClass()} aria-label="Hücre karşılaştırması" value={rule.operator}
        onChange={e=>change({check:{...rule,operator:e.target.value as typeof rule.operator}})}>
        <option value="gt">Büyükse</option><option value="gte">Büyük veya eşitse</option>
        <option value="lt">Küçükse</option><option value="lte">Küçük veya eşitse</option>
      </select>
      <select className={inputClass()} aria-label="Karşılaştırma sütunu" value={rule.other??''}
        onChange={e=>change({check:{...rule,other:e.target.value||undefined}})}>
        <option value="">Sabit sayı</option>
        {columns.filter(c=>c!==column && numeric(c)).map(c=><option value={c.key} key={c.key}>{c.label}</option>)}
      </select>
      {!rule.other && <input className={inputClass()} aria-label="Hücre sınırı" value={rule.limit??''}
        onChange={e=>change({check:{...rule,limit:e.target.value}})}/>}
      <select className={inputClass()} aria-label="Hücre işlemi" value={rule.effect}
        onChange={e=>change({check:{...rule,effect:e.target.value as typeof rule.effect,reason:undefined}})}>
        <option value="warn">Satırı vurgula</option><option value="block">Gönderimi durdur</option>
        <option value="require">Gerekçe iste</option>
      </select>
      {rule.effect==='require' && <select className={inputClass()} aria-label="Gerekçe sütunu" value={rule.reason??''}
        onChange={e=>change({check:{...rule,reason:e.target.value||undefined}})}>
        <option value="">Metin sütunu seçin</option>
        {columns.filter(c=>c.type==='text'&&!c.bind).map(c=><option key={c.key} value={c.key}>{c.label}</option>)}
      </select>}
      <label className={label}>Satır uyarısı
        <input className={inputClass()} maxLength={200} value={rule.message}
          onChange={e=>change({check:{...rule,message:e.target.value}})}/>
      </label>
    </>}
  </div>
}

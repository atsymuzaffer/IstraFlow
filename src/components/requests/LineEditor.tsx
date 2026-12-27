import { Plus, Trash2 } from 'lucide-react'
import { cents, readLines, type Line } from '../../domain/fields'
import { formatTryDetail } from '../../lib/format'
import { inputClass } from '../ui/controls'
import { Button } from '../ui/Button'

export function LineEditor({ value, onChange }: {value:string;onChange:(text:string)=>void}) {
  const rows=readLines(value)
  const save=(next:Line[])=>onChange(next.length ? JSON.stringify(next) : '')
  const change=(index:number,patch:Partial<Line>)=>save(rows.map((r,i)=>index===i?{...r,...patch}:r))
  const total=rows.reduce((sum,r)=>sum+(cents(r)??0),0)
  return <div className="@container space-y-2 rounded-md border border-(--border) p-3">
    {rows.map((r,i)=><div key={i} className="grid grid-cols-1 items-end gap-2 text-xs text-(--fg-2) @xs:grid-cols-2 @lg:grid-cols-[2fr_1fr_1fr_auto]">
      <label>Kalem {i+1}<input className={inputClass()} maxLength={60} value={r.name} onChange={e=>change(i,{name:e.target.value})}/></label>
      <label>Adet<input className={inputClass()} inputMode="numeric" maxLength={5} value={r.units} onChange={e=>change(i,{units:e.target.value})}/></label>
      <label>Birim fiyat<input className={inputClass()} inputMode="decimal" maxLength={10} value={r.price} onChange={e=>change(i,{price:e.target.value})}/></label>
      <div className="flex flex-wrap items-center gap-2 tabular-nums">{cents(r)===null?'—':formatTryDetail(cents(r)!/100)}
        <Button variant="ghost" aria-label={String(i+1)+'. satırı kaldır'} onClick={()=>save(rows.filter((_,j)=>j!==i))}><Trash2 size={14}/></Button>
      </div>
    </div>)}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Button size="sm" disabled={rows.length>=30} onClick={()=>save([...rows,{name:'',units:'1',price:''}])}><Plus size={14}/>Satır ekle</Button>
      <b className="tabular-nums">Toplam {formatTryDetail(total/100)}</b>
    </div>
  </div>
}

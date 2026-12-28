import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, FilePlus2, Folder, FolderOpen, FolderTree, X } from 'lucide-react'
import type { Persona, Workflow } from '../../domain/types'
import { t } from '../../lib/i18n'
import { processCatalog, processFolders, type ProcessFolder } from '../../lib/processCatalog'
import { useUiStore } from '../../state/uiStore'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

interface BranchProps {
  folder: ProcessFolder
  depth: number
  collapsed: Set<string>
  toggle: (path: string) => void
  searching: boolean
  launch?: string
  start: (id: string) => void
}

function Branch({ folder, depth, ...controls }: BranchProps) {
  const { collapsed, toggle, searching, launch, start } = controls
  const open = searching || !collapsed.has(folder.path)
  const Arrow = open ? ChevronDown : ChevronRight
  const Icon = open ? FolderOpen : Folder
  return (
    <li>
      <button
        type="button"
        title={folder.path}
        aria-expanded={open}
        aria-disabled={searching}
        onClick={() => !searching && toggle(folder.path)}
        className="flex min-h-8 w-full items-center gap-1.5 rounded-md px-1.5 text-left text-xs font-medium text-(--fg-2) hover:bg-(--surface) hover:text-(--fg-1)"
      >
        <Arrow size={14} className="shrink-0" aria-hidden />
        <Icon size={16} strokeWidth={1.5} className="shrink-0" aria-hidden />
        <span className="flex-1 truncate">{folder.name}</span>
        <span className="text-[11px] tabular-nums">{folder.count}</span>
      </button>
      {open && (
        <ul className={depth < 3 ? 'ml-3 border-l border-(--border) pl-1' : undefined}>
          {[...folder.children.values()].map((child) => (
            <Branch key={child.name} folder={child} depth={depth + 1} {...controls} />
          ))}
          {folder.processes.map((process) => (
            <li key={process.id}>
              <button
                type="button"
                title={process.name}
                aria-label={t('Süreç başlat') + ' — ' + process.name}
                aria-current={launch === process.id ? 'page' : undefined}
                onClick={() => start(process.id)}
                className="flex min-h-8 w-full items-center gap-2 rounded-md border-l-2 border-transparent px-2 py-1.5 text-left text-[13px] text-(--fg-2) hover:bg-(--surface) hover:text-(--fg-1) aria-[current=page]:border-(--accent) aria-[current=page]:bg-(--surface) aria-[current=page]:text-(--fg-1)"
              >
                <FilePlus2 size={14} strokeWidth={1.5} className="shrink-0" aria-hidden />
                <span className="truncate max-[1279px]:whitespace-normal max-[1279px]:break-words">
                  {process.name}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

export function ProcessMenu({ actor, workflows }: { actor: Persona; workflows: Workflow[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 1279px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1279px)')
    const update = () => setCompact(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const [query, search] = useState('')
  const [collapsed, setCollapsed] = useState(new Set<string>())
  function toggle(path: string) {
    setCollapsed((previous) => {
      const next = new Set(previous)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }
  const launch = useUiStore((s) => s.launch?.id)
  const startProcess = useUiStore((s) => s.startProcess)
  const catalog = useMemo(() => processCatalog(workflows, actor, query), [workflows, actor, query])
  const folders = useMemo(() => processFolders(catalog), [catalog])
  const searching = !!query.trim()
  function start(id: string) {
    if (startProcess(id)) dialog.current?.close()
  }
  const tree = (
    <nav aria-label={t('Süreçler')} className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2 px-1.5">
        <h2 className="text-[13px] font-semibold">{t('Süreçler')}</h2>
        <span className="text-xs text-(--fg-2) tabular-nums">{catalog.length}</span>
        {compact && (
          <Button
            variant="ghost"
            className="ml-auto"
            aria-label={t('Menüyü kapat')}
            onClick={() => dialog.current?.close()}
          >
            <X size={16} aria-hidden />
          </Button>
        )}
      </div>
      <input
        type="search"
        aria-label={t('Menüde süreç ara')}
        placeholder={t('Süreç ara')}
        value={query}
        onChange={(e) => search(e.target.value)}
        className={inputClass() + ' shrink-0'}
      />
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-1">
        {folders.map((folder) => (
          <Branch
            key={folder.name}
            folder={folder}
            depth={0}
            collapsed={collapsed}
            toggle={toggle}
            searching={searching}
            launch={launch}
            start={start}
          />
        ))}
        {!catalog.length && (
          <li className="px-2 py-3 text-xs text-(--fg-2)" role="status">
            {searching ? t('Eşleşen süreç yok.') : t('Başlatabileceğiniz süreç yok.')}
          </li>
        )}
      </ul>
    </nav>
  )
  if (!compact)
    return (
      <div className="mt-3 flex min-h-40 flex-1 flex-col border-t border-(--border) pt-3 pb-2">{tree}</div>
    )
  return (
    <>
      <button
        type="button"
        title={t('Süreçler')}
        aria-label={t('Süreçler')}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="mt-1 flex min-h-9 shrink-0 flex-col items-center justify-center gap-1 rounded-md text-(--fg-2) hover:bg-(--surface) hover:text-(--fg-1) max-[1023px]:order-first max-[1023px]:mt-0 max-[1023px]:h-11 max-[1023px]:px-2"
      >
        <FolderTree
          size={16}
          strokeWidth={1.5}
          className={launch ? 'text-(--accent)' : undefined}
          aria-hidden
        />
        <span className="hidden text-[11px] max-[1023px]:block">{t('Süreçler')}</span>
      </button>
      <dialog
        ref={dialog}
        aria-label={t('Süreçler')}
        className="m-auto h-[min(640px,90dvh)] w-[min(380px,94vw)] flex-col rounded-xl border border-(--border) bg-(--bg-sidebar) p-3 text-(--fg-1) open:flex backdrop:bg-black/60"
      >
        {tree}
      </dialog>
    </>
  )
}

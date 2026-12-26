import { t } from '../../lib/i18n'
import { ChartColumn, Users, House, Database, History, ChartNoAxesColumn, ClipboardList, Inbox, Workflow } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { LogoLockup } from '../brand/Logo'
import { PersonaSwitcher } from './PersonaSwitcher'
import { useUiStore, type ViewId } from '../../state/uiStore'
import { useDomainState } from '../../state/useDomainState'
import { useSelectedPersona } from '../../state/useSelectedPersona'
import { Account } from './Account'
import { canNavigate } from '../../lib/navigation'
import { team, workflowService } from '../../domain/client'

const NAV_ITEMS: { id: ViewId; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: t('İş merkezim'), icon: House },
  { id: 'overview', label: t('Genel bakış'), icon: ChartNoAxesColumn },
  { id: 'designer', label: t('Akış Tasarımı'), icon: Workflow },
  { id: 'people', label: 'Kullanıcılar', icon: Users },
  { id: 'sources', label: 'Veri kaynakları', icon: Database },
  { id:'reports',label:'Şirket raporları',icon:ChartColumn },
  { id: 'audit', label: 'Denetim kayıtları', icon: History },
  { id: 'requests', label: t('Talepler'), icon: ClipboardList },
  { id: 'inbox', label: t('Onaylar'), icon: Inbox },
]

/**
 * 232px sidebar (DESIGN.md §9): logo lockup, icon+label nav with active
 * state, persona switcher pinned to the bottom under a micro label.
 * Collapses to a 56px icon rail below 1280px.
 */
export function Sidebar() {
  const view = useUiStore((s) => s.view)
  const setView = useUiStore((s) => s.setView)
  useDomainState()
  const { persona } = useSelectedPersona()
  const pendingApprovalCount = persona
    ? workflowService.listPendingApprovals(persona.role, persona.id).length
    : 0

  return (
    <aside className="flex h-full w-[232px] flex-none flex-col border-r border-(--border) bg-(--bg-sidebar) px-3 py-3 max-[1279px]:w-14 max-[1023px]:order-2 max-[1023px]:h-16 max-[1023px]:w-full max-[1023px]:flex-row max-[1023px]:items-center max-[1023px]:border-r-0 max-[1023px]:border-t max-[1023px]:px-2 max-[1023px]:py-2">
      <div className="px-2 pt-0.5 pb-4 max-[1279px]:flex max-[1279px]:justify-center max-[1279px]:px-0 max-[1023px]:flex-none max-[1023px]:pt-0 max-[1023px]:pb-0 max-[639px]:hidden">
        <LogoLockup />
      </div>

      {team && <p className="mb-2 px-2.5 text-xs text-(--fg-2) max-[1279px]:hidden">{persona?.role === 'Admin' ? 'Yönetim alanı' : t('Kullanıcı portalı')}</p>}
      <nav
        aria-label={t('Ana gezinme')}
        className="flex flex-col gap-0.5 max-[1023px]:flex-1 max-[1023px]:flex-row max-[1023px]:justify-start max-[1023px]:overflow-x-auto max-[1023px]:gap-1"
      >
        {NAV_ITEMS.filter(item => canNavigate(item.id, persona)).map(({ id, label, icon: Icon }) => {
          const active = view === id
          const showPendingBadge = id === 'inbox' && pendingApprovalCount > 0
          return (
            <button
              key={id}
              type="button"
              aria-label={label} title={label}
              aria-current={active ? 'page' : undefined}
              aria-describedby={showPendingBadge ? 'inbox-pending-count' : undefined}
              onClick={() => setView(id)}
              className={`relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] font-medium transition-colors max-[1279px]:justify-center max-[1279px]:px-0 max-[1023px]:h-11 max-[1023px]:w-10 max-[1023px]:flex-none ${
                active
                  ? 'bg-(--surface) text-(--fg-1)'
                  : 'text-(--fg-2) hover:bg-(--surface) hover:text-(--fg-1)'
              }`}
            >
              <Icon
                size={16}
                strokeWidth={1.5}
                aria-hidden="true"
                className={active ? 'text-(--accent)' : undefined}
              />
              <span className="flex-1 max-[1279px]:hidden">{label}</span>
              {showPendingBadge && (
                <>
                  <span id="inbox-pending-count" className="sr-only">
                    {pendingApprovalCount} bekleyen onay
                  </span>
                  <span
                    aria-hidden="true"
                    className="rounded-sm bg-[color-mix(in_srgb,var(--pending)_12%,transparent)] px-1.5 py-0.5 text-[11px] leading-3 font-medium text-(--pending) tabular-nums max-[1279px]:absolute max-[1279px]:-top-1 max-[1279px]:-right-1"
                  >
                    {pendingApprovalCount}
                  </span>
                </>
              )}
            </button>
          )
        })}
      </nav>

      <div className="mt-auto max-[1023px]:mt-0 max-[1023px]:flex-none">
        {team ? <Account /> : <>
        <p className="px-2.5 pb-1.5 text-[11px] font-medium text-(--fg-2) max-[1279px]:hidden">
          Demo personaları
        </p>
        <PersonaSwitcher />
        </>}
      </div>
    </aside>
  )
}

import { ReportsView } from './views/ReportsView'
import { SourcesView } from './views/SourcesView'
import { PeopleView, AuditView } from './views/PeopleView'
import { WorkCenter } from './views/WorkCenter'
import { OverviewView } from './views/OverviewView'
import { team } from './domain/client'
import { Updates } from './components/shell/Updates'
import { AlertTriangle } from 'lucide-react'
import { Sidebar } from './components/shell/Sidebar'
import { DesignerView } from './views/DesignerView'
import { RequestsView } from './views/RequestsView'
import { InboxView } from './views/InboxView'
import { useUiStore } from './state/uiStore'
import { useViewHistory } from './state/useViewHistory'
import { usePersistenceDegraded } from './state/useDomainState'

import { canNavigate } from './lib/navigation'
import { useSelectedPersona } from './state/useSelectedPersona'

export default function App() {
  const requested = useUiStore((s) => s.view)
  const { persona } = useSelectedPersona()
  const view = canNavigate(requested, persona) ? requested
    : team ? 'home' : 'designer'
  const persistenceDegraded = usePersistenceDegraded()
  useViewHistory()

  return (
    <div className="flex h-dvh bg-(--bg) text-(--fg-1) max-[1023px]:flex-col">
      <Sidebar view={view} />
      <main className="flex min-w-0 flex-1 flex-col max-[1023px]:order-1">
        {team && <Updates />}
        {view === 'reports' && <ReportsView />}
        {view === 'sources' && <SourcesView />}
        {view === 'people' && <PeopleView />}
        {view === 'audit' && <AuditView />}
        {view === 'home' && <WorkCenter />}
        {view === 'overview' && <OverviewView />}
        {persistenceDegraded && (
          <div role="alert" className="persistence-alert">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>
              Tarayıcı depolamasına yazılamıyor; bu oturumdaki değişiklikler sayfa
              yenilendiğinde kaybolabilir.
            </span>
          </div>
        )}
        {view === 'designer' && <DesignerView />}
        {view === 'requests' && <RequestsView />}
        {view === 'inbox' && <InboxView />}
      </main>
    </div>
  )
}

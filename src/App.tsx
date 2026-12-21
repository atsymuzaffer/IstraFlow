import { AlertTriangle } from 'lucide-react'
import { Sidebar } from './components/shell/Sidebar'
import { DesignerView } from './views/DesignerView'
import { RequestsView } from './views/RequestsView'
import { InboxView } from './views/InboxView'
import { useUiStore } from './state/uiStore'
import { useViewHistory } from './state/useViewHistory'
import { usePersistenceDegraded } from './state/useDomainState'

export default function App() {
  const view = useUiStore((s) => s.view)
  const persistenceDegraded = usePersistenceDegraded()
  useViewHistory()

  return (
    <div className="flex h-dvh bg-(--bg) text-(--fg-1) max-[1023px]:flex-col">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col max-[1023px]:order-1">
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

import { useState } from 'react'
import type { ReferenceDescription } from 'opcua-client'
import ConnectionDialog from './components/ConnectionDialog'
import { eventManager } from './services/event_manager'
import { useUaStore } from './stores/useUaStore'
import BrowserPage from './views/BrowserPage'
import Events from './views/Events'
import Subscriptions from './views/Subscriptions'

type ViewName = 'browser' | 'subscriptions' | 'events'

function App() {
  const { client, connected, disconnect, endpointUrl } = useUaStore()
  const [activeView, setActiveView] = useState<ViewName>('browser')
  const [showConnectDialog, setShowConnectDialog] = useState(false)

  const handleConnectionButton = async () => {
    if (connected) {
      await disconnect()
      return
    }

    setShowConnectDialog(true)
  }

  const handleSubscribeEvents = async (node: ReferenceDescription) => {
    setActiveView('events')
    if (client === null) return

    await eventManager.listen(client, {
      nodeId: node.NodeId.toString(),
      displayName:
        node.DisplayName?.Text ?? node.BrowseName?.Name ?? node.NodeId.toString(),
    })
  }

  return (
    <div className="d-flex flex-column h-100">
      <header className="app-header d-flex align-items-center gap-4 px-3 border-bottom">
        <div className="app-brand d-flex align-items-center gap-2 flex-shrink-0">
          <img
            src="https://realtimelogic.com/GZ/images/icons/RealTimeLogicInv.svg"
            alt="RealTimeLogic"
            height="36"
          />
          <h5
            className="app-title m-0 ms-2"
            style={{
              fontFamily: '"Libre Baskerville", serif',
              fontWeight: 500,
            }}
          >
            OPCUA Browser
          </h5>
        </div>

        <nav
          className="app-tabs nav nav-tabs align-self-stretch"
          aria-label="OPC UA views"
        >
          <button
            type="button"
            className={`nav-link ${activeView === 'browser' ? 'active' : ''}`}
            aria-current={activeView === 'browser' ? 'page' : undefined}
            onClick={() => setActiveView('browser')}
          >
            Browse
          </button>
          <button
            type="button"
            className={`nav-link ${activeView === 'subscriptions' ? 'active' : ''}`}
            aria-current={activeView === 'subscriptions' ? 'page' : undefined}
            onClick={() => setActiveView('subscriptions')}
          >
            Subscriptions
          </button>
          <button
            type="button"
            className={`nav-link ${activeView === 'events' ? 'active' : ''}`}
            aria-current={activeView === 'events' ? 'page' : undefined}
            onClick={() => setActiveView('events')}
          >
            Events
          </button>
        </nav>

        <div className="d-flex align-items-center gap-3 ms-auto">
          <div className="connection-status d-flex align-items-center rounded-pill px-3 py-1">
            <div
              className={`status-dot rounded-circle me-2 ${connected ? 'status-dot-connected' : 'status-dot-disconnected'}`}
            />
            <span className="connection-status-label">
              {connected ? endpointUrl || 'Connected' : 'Disconnected'}
            </span>
          </div>

          <button
            type="button"
            className="btn btn-outline-primary d-flex align-items-center"
            onClick={handleConnectionButton}
          >
            {connected ? 'Disconnect' : 'Connect'}
          </button>
        </div>
      </header>

      <main className="flex-grow-1 overflow-hidden">
        <div
          className={`app-view ${activeView === 'browser' ? 'd-flex' : 'd-none'}`}
        >
          <BrowserPage onSubscribeEvents={handleSubscribeEvents} />
        </div>
        <div
          className={`app-view ${activeView === 'subscriptions' ? 'd-flex' : 'd-none'}`}
        >
          <Subscriptions />
        </div>
        <div
          className={`app-view ${activeView === 'events' ? 'd-flex' : 'd-none'}`}
        >
          <Events />
        </div>
      </main>

      {showConnectDialog && (
        <ConnectionDialog onClose={() => setShowConnectDialog(false)} />
      )}
    </div>
  )
}

export default App

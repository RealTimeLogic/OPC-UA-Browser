import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { NodeIDs, type UaClient } from 'opcua-client'
import EventSourceModal from '../components/EventSourceModal'
import {
  eventManager,
  type EventSourceTarget,
  type EventRow,
  type EventManagerSnapshot,
} from '../services/event_manager'
import {
  publishManager,
  type PublishManagerSnapshot,
} from '../services/publish_manager'
import { useUaStore } from '../stores/useUaStore'
import { formatEventValue } from '../utils/events'

function eventTime(event: EventRow): string {
  return (event.time ?? event.receiveTime ?? event.arrivedAt).toLocaleString()
}

function severityClass(severity: number | null): string {
  if (severity === null) return 'text-bg-secondary'
  if (severity >= 700) return 'text-bg-danger'
  if (severity >= 400) return 'text-bg-warning'
  return 'text-bg-secondary'
}

export type EventsStore = Readonly<{
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => EventManagerSnapshot
  listen: (client: UaClient, target: EventSourceTarget) => Promise<void>
  clear: () => void
  select: (rowId: number | null) => void
  stop: (client: UaClient, nodeId: string) => Promise<void>
}>

export type PublishStateStore = Readonly<{
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => PublishManagerSnapshot
}>

type EventsProps = {
  eventsStore?: EventsStore
  publishStore?: PublishStateStore
}

export default function Events({
  eventsStore = eventManager,
  publishStore = publishManager,
}: EventsProps = {}) {
  const { client, connected } = useUaStore()
  const [showEventSourceModal, setShowEventSourceModal] = useState(false)
  const snapshot = useSyncExternalStore(
    eventsStore.subscribe,
    eventsStore.getSnapshot,
    eventsStore.getSnapshot,
  )
  const publish = useSyncExternalStore(
    publishStore.subscribe,
    publishStore.getSnapshot,
    publishStore.getSnapshot,
  )
  const selectedEvent = snapshot.events.find(
    (event) => event.rowId === snapshot.selectedRowId,
  )
  const sourceErrors = snapshot.sources.filter(
    (source) => source.status === 'error' && source.error !== null,
  )
  const serverSource = snapshot.sources.find(
    (source) => source.nodeId === NodeIDs.Server,
  )
  const canRetryServer = serverSource?.status === 'error' &&
    serverSource.monitoredItemId === null
  const listenAllDisabled = !connected || client === null ||
    (serverSource !== undefined && !canRetryServer)
  const listenAllLabel = serverSource?.status === 'starting'
    ? 'Starting all events…'
    : serverSource?.status === 'listening'
      ? 'Listening to all events'
      : serverSource?.status === 'stopping'
        ? 'Stopping all events…'
        : canRetryServer
          ? 'Retry all server events'
          : 'Listen to all server events'
  const unavailableNodeIds = useMemo(() => new Set(
    snapshot.sources
      .filter((source) => source.status !== 'error' || source.monitoredItemId !== null)
      .map((source) => source.nodeId),
  ), [snapshot.sources])

  useEffect(() => {
    if (!connected) setShowEventSourceModal(false)
  }, [connected])

  return (
    <div className="events-view d-flex flex-column flex-grow-1 overflow-hidden p-4">
      <div className="d-flex justify-content-between align-items-start gap-3 mb-3">
        <div>
          <h2 className="h4 text-white mb-1">Events</h2>
          <p className="text-muted mb-0">
            Select a source from the server&apos;s event hierarchy or listen to
            all server events.
          </p>
        </div>
        <div className="d-flex align-items-center gap-2">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!connected || client === null}
            onClick={() => setShowEventSourceModal(true)}
          >
            Select event source
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-primary"
            disabled={listenAllDisabled}
            onClick={() => {
              if (client !== null) {
                void eventsStore.listen(client, {
                  nodeId: NodeIDs.Server,
                  displayName: 'Server',
                })
              }
            }}
          >
            {listenAllLabel}
          </button>
          <span
            className={`badge ${publish.active ? 'text-bg-success' : 'text-bg-secondary'}`}
          >
            {publish.active ? 'Publish active' : 'Publish idle'}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            disabled={snapshot.events.length === 0}
            onClick={() => eventsStore.clear()}
          >
            Clear events
          </button>
        </div>
      </div>

      {!connected && (
        <div className="alert alert-secondary" role="status">
          Connect to an OPC UA server to listen for events.
        </div>
      )}
      {publish.error !== null && (
        <div className="alert alert-danger" role="alert">
          Publish failed: {publish.error}
        </div>
      )}
      {sourceErrors.length > 0 && (
        <div className="alert alert-danger" role="alert">
          {sourceErrors.map((source) => (
            <div key={source.nodeId}>
              {source.displayName}: {source.error}
            </div>
          ))}
        </div>
      )}

      <section className="event-sources d-flex flex-wrap align-items-center gap-2 mb-3">
        <span className="small text-muted">Listening sources:</span>
        {snapshot.sources.length === 0 ? (
          <span className="small text-muted">None</span>
        ) : (
          snapshot.sources.map((source) => (
            <span
              key={source.nodeId}
              className="event-source badge rounded-pill text-bg-dark border"
              title={source.error ?? source.nodeId}
            >
              {source.displayName}{' '}
              <span className="text-muted">({source.status})</span>
              <button
                type="button"
                className="event-source-stop btn btn-sm border-0 p-0 ms-2 text-reset"
                aria-label={`Stop listening to ${source.displayName}`}
                disabled={
                  client === null ||
                  source.status === 'starting' ||
                  source.status === 'stopping'
                }
                onClick={() => {
                  if (client !== null) void eventsStore.stop(client, source.nodeId)
                }}
              >
                ×
              </button>
            </span>
          ))
        )}
        {snapshot.droppedEvents > 0 && (
          <span className="small text-warning">
            {snapshot.droppedEvents} older events discarded
          </span>
        )}
      </section>

      <div className="event-workspace d-flex flex-grow-1 gap-3 overflow-hidden">
        <section className="subscription-panel d-flex flex-column flex-grow-1 rounded overflow-hidden">
          <div className="d-flex justify-content-between align-items-center p-3 border-bottom">
            <h3 className="h6 text-white mb-0">Live events</h3>
            <span className="text-muted small">
              {snapshot.events.length} retained
            </span>
          </div>
          <div className="table-responsive flex-grow-1 overflow-auto">
            <table className="table table-dark table-hover align-middle mb-0">
              <thead className="sticky-top">
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Severity</th>
                  <th scope="col">Source</th>
                  <th scope="col">Event type</th>
                  <th scope="col">Message</th>
                  <th scope="col">Notifier</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.events.length === 0 ? (
                  <tr>
                    <td className="text-center text-muted py-5" colSpan={6}>
                      {snapshot.sources.length === 0
                        ? 'No event sources selected.'
                        : 'Listening for events…'}
                    </td>
                  </tr>
                ) : (
                  snapshot.events.map((event) => (
                    <tr
                      key={event.rowId}
                      className={
                        event.rowId === snapshot.selectedRowId
                          ? 'event-row-selected'
                          : undefined
                      }
                      tabIndex={0}
                      aria-selected={event.rowId === snapshot.selectedRowId}
                      onClick={() => eventsStore.select(event.rowId)}
                      onKeyDown={(keyEvent) => {
                        if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                          keyEvent.preventDefault()
                          eventsStore.select(event.rowId)
                        }
                      }}
                    >
                      <td className="text-nowrap">{eventTime(event)}</td>
                      <td>
                        <span className={`badge ${severityClass(event.severity)}`}>
                          {event.severity ?? '—'}
                        </span>
                      </td>
                      <td>{event.sourceName ?? event.sourceNode ?? '—'}</td>
                      <td className="font-monospace small">
                        {event.eventType ?? '—'}
                      </td>
                      <td>{event.message ?? '—'}</td>
                      <td title={event.notifierNodeId}>{event.notifierName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="event-details subscription-panel d-flex flex-column rounded overflow-hidden">
          <div className="p-3 border-bottom">
            <h3 className="h6 text-white mb-0">Event details</h3>
          </div>
          {selectedEvent === undefined ? (
            <div className="text-center text-muted p-4">
              Select an event to inspect its fields.
            </div>
          ) : (
            <div className="table-responsive overflow-auto">
              <table className="table table-sm table-dark table-bordered mb-0">
                <tbody>
                  <tr>
                    <th scope="row">Notifier</th>
                    <td>{selectedEvent.notifierNodeId}</td>
                  </tr>
                  <tr>
                    <th scope="row">Received locally</th>
                    <td>{selectedEvent.arrivedAt.toLocaleString()}</td>
                  </tr>
                  {selectedEvent.fields.map((field) => (
                    <tr key={field.key}>
                      <th scope="row">{field.label}</th>
                      <td className="text-break font-monospace small">
                        {formatEventValue(field.variant?.Value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {showEventSourceModal && client !== null && (
        <EventSourceModal
          client={client}
          unavailableNodeIds={unavailableNodeIds}
          onCancel={() => setShowEventSourceModal(false)}
          onSubscribe={(target) => eventsStore.listen(client, target)}
        />
      )}
    </div>
  )
}

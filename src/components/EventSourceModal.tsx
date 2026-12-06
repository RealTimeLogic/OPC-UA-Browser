import { useEffect, useRef, useState } from 'react'
import {
  AttributeIds,
  EventNotifierType,
  NodeClass,
  NodeIDs,
  StatusCode,
  VariantType,
  type UaClient,
} from 'opcua-client'
import { AddressSpaceTree } from '@realtimelogic/opcua-ui'
import type { EventSourceTarget } from '../services/event_manager'

type EventSupport = 'checking' | 'supported' | 'unsupported'

type EventSourceModalProps = Readonly<{
  client: UaClient
  unavailableNodeIds?: ReadonlySet<string>
  onCancel: () => void
  onSubscribe: (target: EventSourceTarget) => void | Promise<void>
}>

const SERVER_SOURCE: EventSourceTarget = {
  nodeId: NodeIDs.Server,
  displayName: 'Server',
}

function messageFromError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function supportsEventSubscription(response: Awaited<ReturnType<UaClient['read']>>): boolean {
  // read(nodeId) returns attributes starting with NodeId. EventNotifier is
  // therefore stored at its attribute id minus the first requested id.
  const resultIndex = AttributeIds.EventNotifier - AttributeIds.NodeId
  const eventNotifier = response.Results?.[resultIndex]
  return (
    eventNotifier?.Type === VariantType.Byte &&
    eventNotifier.IsArray !== true &&
    typeof eventNotifier.Value === 'number' &&
    (eventNotifier.StatusCode?.Code ?? StatusCode.Good) === StatusCode.Good &&
    (eventNotifier.Value & EventNotifierType.SubscribeToEvents) !== 0
  )
}

export default function EventSourceModal({
  client,
  unavailableNodeIds = new Set<string>(),
  onCancel,
  onSubscribe,
}: EventSourceModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const [selected, setSelected] = useState<EventSourceTarget>(SERVER_SOURCE)
  const [eventSupport, setEventSupport] = useState<EventSupport>('checking')
  const [capabilityError, setCapabilityError] = useState<string | null>(null)
  const [subscribing, setSubscribing] = useState(false)
  const [subscribeError, setSubscribeError] = useState<string | null>(null)

  useEffect(() => {
    closeButtonRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !subscribing) onCancel()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onCancel, subscribing])

  useEffect(() => {
    let active = true
    setEventSupport('checking')
    setCapabilityError(null)

    void client
      .read(selected.nodeId)
      .then((response) => {
        if (!active) return
        setEventSupport(supportsEventSubscription(response) ? 'supported' : 'unsupported')
      })
      .catch((error) => {
        if (!active) return
        setEventSupport('unsupported')
        setCapabilityError(messageFromError(error))
      })
    return () => {
      active = false
    }
  }, [client, selected.nodeId])

  async function handleSubscribe() {
    setSubscribing(true)
    setSubscribeError(null)
    try {
      await onSubscribe(selected)
      onCancel()
    } catch (error) {
      setSubscribeError(messageFromError(error))
      setSubscribing(false)
    }
  }

  const alreadyListening = unavailableNodeIds.has(selected.nodeId)
  const canSubscribe = eventSupport === 'supported' && !alreadyListening && !subscribing

  return (
    <div
      className="connection-backdrop modal d-block"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-source-modal-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !subscribing) onCancel()
      }}
    >
      <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
        <div className="modal-content bg-dark text-light border-secondary event-source-modal">
          <div className="modal-header border-secondary">
            <div>
              <h5 className="modal-title" id="event-source-modal-title">
                Select event source
              </h5>
              <div className="small text-muted mt-1">
                Browsing forward HasEventSource references, including subtypes.
              </div>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              className="btn-close btn-close-white"
              aria-label="Close"
              disabled={subscribing}
              onClick={onCancel}
            />
          </div>

          <div className="modal-body p-0 event-source-tree">
            <AddressSpaceTree
              client={client}
              root={{
                nodeId: NodeIDs.Server,
                displayName: SERVER_SOURCE.displayName,
                nodeClass: NodeClass.Object,
              }}
              nodeClassMask={NodeClass.Object}
              browseOptions={{
                referenceTypeId: NodeIDs.HasEventSource,
                includeSubtypes: true,
              }}
              selectedNodeId={selected.nodeId}
              ariaLabel="Event source hierarchy"
              showContextMenu={false}
              onSelect={(node) => {
                const nodeId = node.NodeId.toString()
                if (nodeId === selected.nodeId) return

                setEventSupport('checking')
                setCapabilityError(null)
                setSelected({
                  nodeId,
                  displayName:
                    node.DisplayName?.Text ??
                    node.BrowseName?.Name ??
                    node.NodeId.toString(),
                })
                setSubscribeError(null)
              }}
            />
          </div>

          <div className="modal-footer border-secondary justify-content-between">
            <div className="small me-auto">
              <div className="text-light">{selected.displayName}</div>
              <div className="font-monospace text-muted">{selected.nodeId}</div>
              {eventSupport === 'checking' && (
                <div className="text-muted">Checking EventNotifier…</div>
              )}
              {eventSupport === 'unsupported' && capabilityError === null && (
                <div className="text-warning">
                  This object does not support event subscriptions.
                </div>
              )}
              {capabilityError !== null && (
                <div className="text-danger" role="alert">
                  Could not read EventNotifier: {capabilityError}
                </div>
              )}
              {alreadyListening && (
                <div className="text-muted">Already listening to this source.</div>
              )}
              {subscribeError !== null && (
                <div className="text-danger" role="alert">
                  {subscribeError}
                </div>
              )}
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={subscribing}
              onClick={onCancel}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canSubscribe}
              onClick={() => void handleSubscribe()}
            >
              {subscribing ? 'Subscribing…' : 'Subscribe'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

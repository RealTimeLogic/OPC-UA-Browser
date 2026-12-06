import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  AttributeIds,
  type DataValue,
  MonitoringMode,
  StatusCode,
  TimestampsToReturn,
} from 'opcua-client'
import { publishManager } from '../services/publish_manager'
import { useUaStore } from '../stores/useUaStore'
import {
  dataChangeNotifications,
  formatDataValue,
  formatValue,
} from '../utils/subscriptions'

type SubscriptionRow = {
  id: number
  publishingInterval: number
  lifetimeCount: number
  maxKeepAliveCount: number
  maxNotificationsPerPublish: number
  priority: number
  publishingEnabled: boolean
}

type SubscriptionSettingsDraft = {
  publishingInterval: string
  lifetimeCount: string
  maxKeepAliveCount: string
  maxNotificationsPerPublish: string
  priority: string
  publishingEnabled: boolean
}

type MonitoredItemRow = {
  id: number
  subscriptionId: number
  clientHandle: number
  nodeId: string
  samplingInterval: number
  queueSize: number
  dataValue?: DataValue
}

const DEFAULT_PUBLISHING_INTERVAL = '250'
const DEFAULT_SAMPLING_INTERVAL = '250'
const DEFAULT_QUEUE_SIZE = '10'

type SubscriptionListItemProps = {
  subscription: SubscriptionRow
  selected: boolean
  expanded: boolean
  disabled: boolean
  operation: string | null
  onSelect: () => void
  onToggle: () => void
  onModify: (settings: SubscriptionSettingsDraft) => void
  onDelete: () => void
}

function subscriptionDraft(
  subscription: SubscriptionRow,
): SubscriptionSettingsDraft {
  return {
    publishingInterval: String(subscription.publishingInterval),
    lifetimeCount: String(subscription.lifetimeCount),
    maxKeepAliveCount: String(subscription.maxKeepAliveCount),
    maxNotificationsPerPublish: String(subscription.maxNotificationsPerPublish),
    priority: String(subscription.priority),
    publishingEnabled: subscription.publishingEnabled,
  }
}

function SubscriptionListItem({
  subscription,
  selected,
  expanded,
  disabled,
  operation,
  onSelect,
  onToggle,
  onModify,
  onDelete,
}: SubscriptionListItemProps) {
  const [draft, setDraft] = useState(() => subscriptionDraft(subscription))
  const detailsId = `subscription-${subscription.id}-details`

  useEffect(() => {
    setDraft(subscriptionDraft(subscription))
  }, [subscription])

  const updateDraft = (
    field: keyof SubscriptionSettingsDraft,
    value: string | boolean,
  ) => {
    setDraft((current) => ({ ...current, [field]: value }))
  }

  return (
    <article className={`subscription-list-item ${selected ? 'selected' : ''}`}>
      <div className="d-flex align-items-stretch">
        <button
          type="button"
          className="subscription-select flex-grow-1 d-flex justify-content-between align-items-center text-start"
          aria-pressed={selected}
          onClick={onSelect}
        >
          <span>
            <strong className="d-block">Subscription {subscription.id}</strong>
            <span className="small text-muted">
              {subscription.publishingInterval} ms
            </span>
          </span>
          <span
            className={`status-dot rounded-circle ${subscription.publishingEnabled ? 'status-dot-connected' : 'status-dot-disconnected'}`}
          />
        </button>
        <button
          type="button"
          className="subscription-expand"
          aria-label={`${expanded ? 'Collapse' : 'Expand'} subscription ${subscription.id}`}
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={onToggle}
        >
          <span aria-hidden="true">{expanded ? '−' : '+'}</span>
        </button>
      </div>

      {expanded && (
        <form
          id={detailsId}
          className="subscription-details p-3 border-top"
          onSubmit={(event) => {
            event.preventDefault()
            onModify(draft)
          }}
        >
          <div className="row g-2">
            <div className="col-6">
              <label
                className="form-label small"
                htmlFor={`publishing-${subscription.id}`}
              >
                Publishing (ms)
              </label>
              <input
                id={`publishing-${subscription.id}`}
                className="form-control form-control-sm"
                type="number"
                min="1"
                value={draft.publishingInterval}
                disabled={disabled}
                onChange={(event) =>
                  updateDraft('publishingInterval', event.target.value)
                }
              />
            </div>
            <div className="col-6">
              <label
                className="form-label small"
                htmlFor={`lifetime-${subscription.id}`}
              >
                Lifetime count
              </label>
              <input
                id={`lifetime-${subscription.id}`}
                className="form-control form-control-sm"
                type="number"
                min="1"
                value={draft.lifetimeCount}
                disabled={disabled}
                onChange={(event) =>
                  updateDraft('lifetimeCount', event.target.value)
                }
              />
            </div>
            <div className="col-6">
              <label
                className="form-label small"
                htmlFor={`keep-alive-${subscription.id}`}
              >
                Keep-alive count
              </label>
              <input
                id={`keep-alive-${subscription.id}`}
                className="form-control form-control-sm"
                type="number"
                min="1"
                value={draft.maxKeepAliveCount}
                disabled={disabled}
                onChange={(event) =>
                  updateDraft('maxKeepAliveCount', event.target.value)
                }
              />
            </div>
            <div className="col-6">
              <label
                className="form-label small"
                htmlFor={`notifications-${subscription.id}`}
              >
                Max notifications
              </label>
              <input
                id={`notifications-${subscription.id}`}
                className="form-control form-control-sm"
                type="number"
                min="0"
                value={draft.maxNotificationsPerPublish}
                disabled={disabled}
                onChange={(event) =>
                  updateDraft('maxNotificationsPerPublish', event.target.value)
                }
              />
            </div>
            <div className="col-6">
              <label
                className="form-label small"
                htmlFor={`priority-${subscription.id}`}
              >
                Priority
              </label>
              <input
                id={`priority-${subscription.id}`}
                className="form-control form-control-sm"
                type="number"
                min="0"
                max="255"
                value={draft.priority}
                disabled={disabled}
                onChange={(event) =>
                  updateDraft('priority', event.target.value)
                }
              />
            </div>
            <div className="col-6 d-flex align-items-end pb-1">
              <div className="form-check form-switch">
                <input
                  id={`publishing-enabled-${subscription.id}`}
                  className="form-check-input"
                  type="checkbox"
                  checked={draft.publishingEnabled}
                  disabled={disabled}
                  onChange={(event) =>
                    updateDraft('publishingEnabled', event.target.checked)
                  }
                />
                <label
                  className="form-check-label small"
                  htmlFor={`publishing-enabled-${subscription.id}`}
                >
                  Publishing
                </label>
              </div>
            </div>
          </div>

          <div className="d-flex gap-2 mt-3">
            <button
              className="btn btn-sm btn-primary flex-grow-1"
              type="submit"
              disabled={disabled}
            >
              {operation === `modify-subscription-${subscription.id}`
                ? 'Applying…'
                : 'Apply Changes'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-outline-danger"
              disabled={disabled}
              aria-label={`Delete subscription ${subscription.id}`}
              onClick={onDelete}
            >
              {operation === `delete-subscription-${subscription.id}`
                ? 'Deleting…'
                : 'Delete'}
            </button>
          </div>
        </form>
      )}
    </article>
  )
}

function messageFromError(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }

  return String(error)
}

function assertGoodStatus(
  status: { Code: number; toString(): string } | undefined,
  operation: string,
): void {
  if (status?.Code !== StatusCode.Good) {
    throw new Error(
      `${operation} failed: ${status?.toString() ?? 'missing status code'}`,
    )
  }
}

function timestamp(dataValue: DataValue | undefined): string {
  const value = dataValue?.SourceTimestamp ?? dataValue?.ServerTimestamp
  if (value === undefined) {
    return '—'
  }

  if (value instanceof Date) {
    return value.toLocaleString()
  }

  return formatValue(value)
}

function statusText(dataValue: DataValue | undefined): string {
  if (dataValue === undefined) {
    return '—'
  }

  return dataValue.StatusCode?.toString() ?? '0x0'
}

export default function Subscriptions() {
  const { client, connected } = useUaStore()
  const [subscriptions, setSubscriptions] = useState<SubscriptionRow[]>([])
  const [monitoredItems, setMonitoredItems] = useState<MonitoredItemRow[]>([])
  const [selectedSubscriptionId, setSelectedSubscriptionId] = useState<
    number | null
  >(null)
  const [expandedSubscriptionIds, setExpandedSubscriptionIds] = useState<
    Set<number>
  >(new Set())
  const [publishingInterval, setPublishingInterval] = useState(
    DEFAULT_PUBLISHING_INTERVAL,
  )
  const [nodeId, setNodeId] = useState('i=2258')
  const [samplingInterval, setSamplingInterval] = useState(
    DEFAULT_SAMPLING_INTERVAL,
  )
  const [queueSize, setQueueSize] = useState(DEFAULT_QUEUE_SIZE)
  const [operation, setOperation] = useState<string | null>(null)
  const [operationError, setOperationError] = useState<string | null>(null)
  const publishSnapshot = useSyncExternalStore(
    publishManager.subscribe,
    publishManager.getSnapshot,
    publishManager.getSnapshot,
  )

  const subscriptionsRef = useRef<SubscriptionRow[]>([])
  const monitoredItemsRef = useRef<MonitoredItemRow[]>([])
  const publishListenersRef = useRef(new Map<number, () => void>())
  const nextClientHandleRef = useRef(1)

  const replaceSubscriptions = useCallback((next: SubscriptionRow[]) => {
    subscriptionsRef.current = next
    setSubscriptions(next)
  }, [])

  const replaceMonitoredItems = useCallback((next: MonitoredItemRow[]) => {
    monitoredItemsRef.current = next
    setMonitoredItems(next)
  }, [])

  const addPublishListener = useCallback(
    (subscriptionId: number) => {
      const unsubscribe = publishManager.addListener(
        subscriptionId,
        (response) => {
          const changes = dataChangeNotifications(
            response.NotificationMessage.NotificationData,
          )
          if (changes.length === 0) {
            return
          }

          const valuesByHandle = new Map(
            changes.map((change) => [change.ClientHandle, change.Value]),
          )
          replaceMonitoredItems(
            monitoredItemsRef.current.map((item) => {
              if (item.subscriptionId !== response.SubscriptionId) {
                return item
              }

              const dataValue = valuesByHandle.get(item.clientHandle)
              return dataValue === undefined ? item : { ...item, dataValue }
            }),
          )
        },
      )
      publishListenersRef.current.set(subscriptionId, unsubscribe)
    },
    [replaceMonitoredItems],
  )

  const removePublishListener = useCallback((subscriptionId: number) => {
    publishListenersRef.current.get(subscriptionId)?.()
    publishListenersRef.current.delete(subscriptionId)
  }, [])

  useEffect(() => {
    for (const unsubscribe of publishListenersRef.current.values()) {
      unsubscribe()
    }
    publishListenersRef.current.clear()
    nextClientHandleRef.current = 1
    replaceSubscriptions([])
    replaceMonitoredItems([])
    setSelectedSubscriptionId(null)
    setExpandedSubscriptionIds(new Set())
    setOperation(null)
    setOperationError(null)
  }, [client, connected, replaceMonitoredItems, replaceSubscriptions])

  const createSubscription = async (event: FormEvent) => {
    event.preventDefault()
    if (client === null || !connected) {
      return
    }

    const requestedInterval = Number(publishingInterval)
    if (!Number.isFinite(requestedInterval) || requestedInterval <= 0) {
      setOperationError('Publishing interval must be greater than zero.')
      return
    }

    setOperation('create-subscription')
    setOperationError(null)
    try {
      const result = await client.createSubscription({
        RequestedPublishingInterval: requestedInterval,
        RequestedLifetimeCount: 60,
        RequestedMaxKeepAliveCount: 4,
        MaxNotificationsPerPublish: 100,
        PublishingEnabled: true,
        Priority: 0,
      })
      const row = {
        id: result.SubscriptionId,
        publishingInterval: result.RevisedPublishingInterval,
        lifetimeCount: result.RevisedLifetimeCount,
        maxKeepAliveCount: result.RevisedMaxKeepAliveCount,
        maxNotificationsPerPublish: 100,
        priority: 0,
        publishingEnabled: true,
      }
      const isFirstSubscription = subscriptionsRef.current.length === 0
      replaceSubscriptions([...subscriptionsRef.current, row])
      if (isFirstSubscription) {
        setSelectedSubscriptionId(result.SubscriptionId)
        setExpandedSubscriptionIds(new Set([result.SubscriptionId]))
      }
      addPublishListener(result.SubscriptionId)
      publishManager.trackSubscription(result.SubscriptionId)
    } catch (error) {
      setOperationError(messageFromError(error))
    } finally {
      setOperation(null)
    }
  }

  const deleteSubscription = async (subscriptionId: number) => {
    if (client === null) {
      return
    }

    setOperation(`delete-subscription-${subscriptionId}`)
    setOperationError(null)
    try {
      const result = await client.deleteSubscriptions({
        SubscriptionIds: [subscriptionId],
      })
      assertGoodStatus(result.Results[0], 'Delete subscription')
      removePublishListener(subscriptionId)
      publishManager.untrackSubscription(subscriptionId)
      const nextSubscriptions = subscriptionsRef.current.filter(
        (item) => item.id !== subscriptionId,
      )
      const nextMonitoredItems = monitoredItemsRef.current.filter(
        (item) => item.subscriptionId !== subscriptionId,
      )
      replaceSubscriptions(nextSubscriptions)
      replaceMonitoredItems(nextMonitoredItems)
      setExpandedSubscriptionIds((current) => {
        const next = new Set(current)
        next.delete(subscriptionId)
        return next
      })
      setSelectedSubscriptionId((current) => {
        if (current !== subscriptionId) {
          return current
        }

        return nextSubscriptions[0]?.id ?? null
      })
    } catch (error) {
      setOperationError(messageFromError(error))
    } finally {
      setOperation(null)
    }
  }

  const modifySubscription = async (
    subscriptionId: number,
    draft: SubscriptionSettingsDraft,
  ) => {
    if (client === null) {
      return
    }

    const publishingInterval = Number(draft.publishingInterval)
    const lifetimeCount = Number(draft.lifetimeCount)
    const maxKeepAliveCount = Number(draft.maxKeepAliveCount)
    const maxNotificationsPerPublish = Number(draft.maxNotificationsPerPublish)
    const priority = Number(draft.priority)
    if (!Number.isFinite(publishingInterval) || publishingInterval <= 0) {
      setOperationError('Publishing interval must be greater than zero.')
      return
    }
    if (!Number.isInteger(lifetimeCount) || lifetimeCount < 1) {
      setOperationError('Lifetime count must be a positive integer.')
      return
    }
    if (!Number.isInteger(maxKeepAliveCount) || maxKeepAliveCount < 1) {
      setOperationError('Keep-alive count must be a positive integer.')
      return
    }
    if (
      !Number.isInteger(maxNotificationsPerPublish) ||
      maxNotificationsPerPublish < 0
    ) {
      setOperationError('Max notifications must be zero or a positive integer.')
      return
    }
    if (!Number.isInteger(priority) || priority < 0 || priority > 255) {
      setOperationError('Priority must be an integer from 0 to 255.')
      return
    }

    const currentSubscription = subscriptionsRef.current.find(
      (subscription) => subscription.id === subscriptionId,
    )
    if (currentSubscription === undefined) {
      setOperationError('Subscription is no longer available.')
      return
    }

    setOperation(`modify-subscription-${subscriptionId}`)
    setOperationError(null)
    try {
      const result = await client.modifySubscription({
        SubscriptionId: subscriptionId,
        RequestedPublishingInterval: publishingInterval,
        RequestedLifetimeCount: lifetimeCount,
        RequestedMaxKeepAliveCount: maxKeepAliveCount,
        MaxNotificationsPerPublish: maxNotificationsPerPublish,
        Priority: priority,
      })
      if (draft.publishingEnabled !== currentSubscription.publishingEnabled) {
        const publishingResult = await client.setPublishingMode({
          PublishingEnabled: draft.publishingEnabled,
          SubscriptionIds: [subscriptionId],
        })
        assertGoodStatus(publishingResult.Results[0], 'Set publishing mode')
      }

      replaceSubscriptions(
        subscriptionsRef.current.map((subscription) => {
          if (subscription.id !== subscriptionId) {
            return subscription
          }

          return {
            ...subscription,
            publishingInterval: result.RevisedPublishingInterval,
            lifetimeCount: result.RevisedLifetimeCount,
            maxKeepAliveCount: result.RevisedMaxKeepAliveCount,
            maxNotificationsPerPublish,
            priority,
            publishingEnabled: draft.publishingEnabled,
          }
        }),
      )
    } catch (error) {
      setOperationError(messageFromError(error))
    } finally {
      setOperation(null)
    }
  }

  const createMonitoredItem = async (event: FormEvent) => {
    event.preventDefault()
    if (client === null || !connected) {
      return
    }

    const subscriptionId = selectedSubscriptionId
    const requestedSamplingInterval = Number(samplingInterval)
    const requestedQueueSize = Number(queueSize)
    if (
      subscriptionId === null ||
      !subscriptionsRef.current.some((item) => item.id === subscriptionId)
    ) {
      setOperationError('Select a subscription.')
      return
    }
    if (nodeId.trim() === '') {
      setOperationError('NodeId is required.')
      return
    }
    if (
      !Number.isFinite(requestedSamplingInterval) ||
      requestedSamplingInterval < 0
    ) {
      setOperationError('Sampling interval must be zero or greater.')
      return
    }
    if (!Number.isInteger(requestedQueueSize) || requestedQueueSize < 1) {
      setOperationError('Queue size must be a positive integer.')
      return
    }

    const clientHandle = nextClientHandleRef.current
    nextClientHandleRef.current += 1
    setOperation('create-monitored-item')
    setOperationError(null)
    try {
      const result = await client.createMonitoredItems({
        SubscriptionId: subscriptionId,
        TimestampsToReturn: TimestampsToReturn.Both,
        ItemsToCreate: [
          {
            ItemToMonitor: {
              NodeId: nodeId.trim(),
              AttributeId: AttributeIds.Value,
            },
            MonitoringMode: MonitoringMode.Reporting,
            RequestedParameters: {
              ClientHandle: clientHandle,
              SamplingInterval: requestedSamplingInterval,
              QueueSize: requestedQueueSize,
              DiscardOldest: true,
            },
          },
        ],
      })
      const createdItem = result.Results[0]
      assertGoodStatus(createdItem?.StatusCode, 'Create monitored item')
      if (createdItem === undefined) {
        throw new Error('Create monitored item returned no result.')
      }

      replaceMonitoredItems([
        ...monitoredItemsRef.current,
        {
          id: createdItem.MonitoredItemId,
          subscriptionId,
          clientHandle,
          nodeId: nodeId.trim(),
          samplingInterval: createdItem.RevisedSamplingInterval,
          queueSize: createdItem.RevisedQueueSize,
        },
      ])
    } catch (error) {
      setOperationError(messageFromError(error))
    } finally {
      setOperation(null)
    }
  }

  const deleteMonitoredItem = async (item: MonitoredItemRow) => {
    if (client === null) {
      return
    }

    setOperation(`delete-monitored-item-${item.clientHandle}`)
    setOperationError(null)
    try {
      const result = await client.deleteMonitoredItems({
        SubscriptionId: item.subscriptionId,
        MonitoredItemIds: [item.id],
      })
      assertGoodStatus(result.Results[0], 'Delete monitored item')
      replaceMonitoredItems(
        monitoredItemsRef.current.filter(
          (current) => current.clientHandle !== item.clientHandle,
        ),
      )
    } catch (error) {
      setOperationError(messageFromError(error))
    } finally {
      setOperation(null)
    }
  }

  const toggleSubscription = (subscriptionId: number) => {
    setSelectedSubscriptionId(subscriptionId)
    setExpandedSubscriptionIds((current) => {
      const next = new Set(current)
      if (next.has(subscriptionId)) {
        next.delete(subscriptionId)
      } else {
        next.add(subscriptionId)
      }
      return next
    })
  }

  const disabled = !connected || client === null || operation !== null
  const selectedMonitoredItems =
    selectedSubscriptionId === null
      ? []
      : monitoredItems.filter(
          (item) => item.subscriptionId === selectedSubscriptionId,
        )

  return (
    <div className="subscriptions-view d-flex flex-column flex-grow-1 overflow-hidden p-4">
      <div className="d-flex justify-content-between align-items-start gap-3 mb-3">
        <div>
          <h2 className="h4 text-white mb-1">Classic subscriptions</h2>
          <p className="text-muted mb-0">
            Select a subscription to manage its monitored items and observe
            changed values.
          </p>
        </div>
        <span
          className={`publish-state badge ${publishSnapshot.active ? 'text-bg-success' : 'text-bg-secondary'}`}
        >
          {publishSnapshot.active ? 'Publish active' : 'Publish idle'}
        </span>
      </div>

      {!connected && (
        <div className="alert alert-secondary" role="status">
          Connect to an OPC UA server to manage subscriptions.
        </div>
      )}
      {(operationError !== null || publishSnapshot.error !== null) && (
        <div className="alert alert-danger" role="alert">
          {operationError ?? `Publish failed: ${publishSnapshot.error}`}
        </div>
      )}

      <div className="subscription-workspace d-flex flex-grow-1 gap-3 overflow-hidden">
        <section className="subscription-panel subscriptions-panel d-flex flex-column rounded overflow-hidden">
          <div className="d-flex justify-content-between align-items-center p-3 border-bottom">
            <h3 className="h6 text-white mb-0">Subscriptions</h3>
            <span className="text-muted small">
              {subscriptions.length} total
            </span>
          </div>

          <form className="p-3 border-bottom" onSubmit={createSubscription}>
            <label className="form-label small" htmlFor="publishing-interval">
              Publishing interval (ms)
            </label>
            <div className="d-flex gap-2">
              <input
                id="publishing-interval"
                className="form-control form-control-sm"
                type="number"
                min="1"
                value={publishingInterval}
                disabled={disabled}
                onChange={(event) => setPublishingInterval(event.target.value)}
              />
              <button
                className="btn btn-sm btn-primary text-nowrap"
                type="submit"
                disabled={disabled}
              >
                {operation === 'create-subscription'
                  ? 'Creating…'
                  : 'Create Subscription'}
              </button>
            </div>
          </form>

          <div className="subscription-list flex-grow-1 overflow-auto p-2">
            {subscriptions.length === 0 ? (
              <div className="text-center text-muted py-5 px-3">
                No subscriptions created.
              </div>
            ) : (
              subscriptions.map((subscription) => (
                <SubscriptionListItem
                  key={subscription.id}
                  subscription={subscription}
                  selected={subscription.id === selectedSubscriptionId}
                  expanded={expandedSubscriptionIds.has(subscription.id)}
                  disabled={disabled}
                  operation={operation}
                  onSelect={() => setSelectedSubscriptionId(subscription.id)}
                  onToggle={() => toggleSubscription(subscription.id)}
                  onModify={(settings) => {
                    void modifySubscription(subscription.id, settings)
                  }}
                  onDelete={() => {
                    void deleteSubscription(subscription.id)
                  }}
                />
              ))
            )}
          </div>
        </section>

        <section className="subscription-panel monitored-items-panel d-flex flex-column flex-grow-1 rounded overflow-hidden">
          <div className="d-flex justify-content-between align-items-center p-3 border-bottom">
            <div>
              <h3 className="h6 text-white mb-0">Monitored items</h3>
              <span className="text-muted small">
                {selectedSubscriptionId === null
                  ? 'Select a subscription'
                  : `Subscription ${selectedSubscriptionId}`}
              </span>
            </div>
            <span className="text-muted small">
              {selectedMonitoredItems.length} monitored
            </span>
          </div>

          <form
            className="row g-2 p-3 border-bottom"
            onSubmit={createMonitoredItem}
          >
            <div className="col-12 col-lg-5">
              <label className="form-label small" htmlFor="monitored-node-id">
                NodeId
              </label>
              <input
                id="monitored-node-id"
                className="form-control form-control-sm font-monospace"
                value={nodeId}
                disabled={disabled || selectedSubscriptionId === null}
                onChange={(event) => setNodeId(event.target.value)}
              />
            </div>
            <div className="col-6 col-lg-2">
              <label className="form-label small" htmlFor="sampling-interval">
                Sampling (ms)
              </label>
              <input
                id="sampling-interval"
                className="form-control form-control-sm"
                type="number"
                min="0"
                value={samplingInterval}
                disabled={disabled || selectedSubscriptionId === null}
                onChange={(event) => setSamplingInterval(event.target.value)}
              />
            </div>
            <div className="col-6 col-lg-2">
              <label className="form-label small" htmlFor="queue-size">
                Queue
              </label>
              <input
                id="queue-size"
                className="form-control form-control-sm"
                type="number"
                min="1"
                value={queueSize}
                disabled={disabled || selectedSubscriptionId === null}
                onChange={(event) => setQueueSize(event.target.value)}
              />
            </div>
            <div className="col-12 col-lg-3 d-flex align-items-end">
              <button
                className="btn btn-sm btn-primary w-100"
                type="submit"
                disabled={disabled || selectedSubscriptionId === null}
              >
                {operation === 'create-monitored-item'
                  ? 'Adding…'
                  : 'Add Monitored Item'}
              </button>
            </div>
          </form>

          <div className="table-responsive flex-grow-1 overflow-auto">
            <table className="table table-dark table-hover align-middle mb-0">
              <thead className="sticky-top">
                <tr>
                  <th scope="col">NodeId</th>
                  <th scope="col">Value</th>
                  <th scope="col">Status</th>
                  <th scope="col">Source timestamp</th>
                  <th scope="col">Sampling</th>
                  <th scope="col">Queue</th>
                  <th scope="col" className="text-end">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {selectedSubscriptionId === null ? (
                  <tr>
                    <td className="text-center text-muted py-5" colSpan={7}>
                      Select a subscription to view its monitored items.
                    </td>
                  </tr>
                ) : selectedMonitoredItems.length === 0 ? (
                  <tr>
                    <td className="text-center text-muted py-5" colSpan={7}>
                      No monitored items added to this subscription.
                    </td>
                  </tr>
                ) : (
                  selectedMonitoredItems.map((item) => (
                    <tr key={item.clientHandle}>
                      <td className="font-monospace">{item.nodeId}</td>
                      <td
                        className="observed-value font-monospace"
                        title={formatDataValue(item.dataValue)}
                      >
                        {formatDataValue(item.dataValue)}
                      </td>
                      <td className="font-monospace small">
                        {statusText(item.dataValue)}
                      </td>
                      <td className="text-nowrap">
                        {timestamp(item.dataValue)}
                      </td>
                      <td>{item.samplingInterval} ms</td>
                      <td>{item.queueSize}</td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger"
                          disabled={disabled}
                          aria-label={`Delete monitored item ${item.nodeId}`}
                          onClick={() => {
                            void deleteMonitoredItem(item)
                          }}
                        >
                          {operation ===
                          `delete-monitored-item-${item.clientHandle}`
                            ? 'Deleting…'
                            : 'Delete'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}

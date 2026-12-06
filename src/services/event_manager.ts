import {
  AttributeIds,
  eventNotifications,
  MonitoringMode,
  newEventFilter,
  StatusCode,
  TimestampsToReturn,
  type PublishData,
  type UaClient,
} from 'opcua-client'
import {
  EVENT_SELECT_CLAUSES,
  parseEventFields,
  type EventFieldValue,
} from '../utils/events'
import { publishManager, type PublishManager } from './publish_manager'

const MAX_EVENTS = 1000
const EVENT_QUEUE_SIZE = 100

export type EventSourceTarget = Readonly<{
  nodeId: string
  displayName: string
}>

export type EventSourceStatus = 'starting' | 'listening' | 'stopping' | 'error'

export type EventSource = EventSourceTarget & Readonly<{
  status: EventSourceStatus
  subscriptionId: number | null
  monitoredItemId: number | null
  clientHandle: number | null
  error: string | null
}>

export type EventRow = Readonly<{
  rowId: number
  notifierNodeId: string
  notifierName: string
  eventId: Uint8Array | null
  eventIdHex: string | null
  eventType: string | null
  sourceNode: string | null
  sourceName: string | null
  time: Date | null
  receiveTime: Date | null
  message: string | null
  messageLocale: string | null
  severity: number | null
  fields: readonly EventFieldValue[]
  arrivedAt: Date
}>

export type EventManagerSnapshot = Readonly<{
  sources: readonly EventSource[]
  events: readonly EventRow[]
  selectedRowId: number | null
  droppedEvents: number
}>

type EventPublishManager = Pick<
  PublishManager,
  'trackSubscription' | 'untrackSubscription' | 'addListener'
>

type EventManagerOptions = Readonly<{
  maxEvents?: number
  now?: () => Date
}>

const EMPTY_SNAPSHOT: EventManagerSnapshot = Object.freeze({
  sources: [],
  events: [],
  selectedRowId: null,
  droppedEvents: 0,
})

function messageFromError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function displayName(target: EventSourceTarget): string {
  return target.displayName || target.nodeId
}

/** Owns the browser's event Subscription and its EventNotifier MonitoredItems. */
export class EventManager {
  private readonly publish: EventPublishManager
  private readonly maxEvents: number
  private readonly now: () => Date
  private readonly stateListeners = new Set<() => void>()
  private snapshot: EventManagerSnapshot = EMPTY_SNAPSHOT
  private client: UaClient | null = null
  private generation = 0
  private subscriptionId: number | null = null
  private subscriptionPromise: Promise<number> | null = null
  private removePublishListener: (() => void) | null = null
  private nextClientHandle = 1
  private nextRowId = 1

  constructor(
    publish: EventPublishManager = publishManager,
    options: EventManagerOptions = {},
  ) {
    this.publish = publish
    this.maxEvents = options.maxEvents ?? MAX_EVENTS
    if (!Number.isInteger(this.maxEvents) || this.maxEvents < 1) {
      throw new RangeError('maxEvents must be a positive integer')
    }
    this.now = options.now ?? (() => new Date())
  }

  subscribe = (listener: () => void): (() => void) => {
    this.stateListeners.add(listener)
    return () => this.stateListeners.delete(listener)
  }

  getSnapshot = (): EventManagerSnapshot => this.snapshot

  async listen(client: UaClient, target: EventSourceTarget): Promise<void> {
    if (this.client !== null && this.client !== client) {
      this.reset()
    }
    this.client = client

    const existing = this.snapshot.sources.find(
      (source) => source.nodeId === target.nodeId,
    )
    if (
      existing !== undefined &&
      (existing.status !== 'error' || existing.monitoredItemId !== null)
    ) {
      return
    }

    const source: EventSource = {
      nodeId: target.nodeId,
      displayName: displayName(target),
      status: 'starting',
      subscriptionId: null,
      monitoredItemId: null,
      clientHandle: null,
      error: null,
    }
    this.replaceSource(source)

    const generation = this.generation
    try {
      const subscriptionId = await this.ensureSubscription(client, generation)
      if (!this.isCurrent(client, generation)) return

      const clientHandle = this.nextClientHandle
      this.nextClientHandle += 1
      const response = await client.createMonitoredItems({
        SubscriptionId: subscriptionId,
        TimestampsToReturn: TimestampsToReturn.Neither,
        ItemsToCreate: [
          {
            ItemToMonitor: {
              NodeId: target.nodeId,
              AttributeId: AttributeIds.EventNotifier,
            },
            MonitoringMode: MonitoringMode.Reporting,
            RequestedParameters: {
              ClientHandle: clientHandle,
              SamplingInterval: 0,
              Filter: newEventFilter(EVENT_SELECT_CLAUSES),
              QueueSize: EVENT_QUEUE_SIZE,
              DiscardOldest: true,
            },
          },
        ],
      })
      const created = response.Results[0]
      if (created === undefined) {
        throw new Error('CreateMonitoredItems returned no result')
      }
      if (created.StatusCode.Code !== StatusCode.Good) {
        throw new Error(
          `Create event MonitoredItem failed: ${created.StatusCode.toString()}`,
        )
      }
      if (!this.isCurrent(client, generation)) {
        await client
          .deleteMonitoredItems({
            SubscriptionId: subscriptionId,
            MonitoredItemIds: [created.MonitoredItemId],
          })
          .catch(() => {})
        return
      }

      this.replaceSource({
        ...source,
        status: 'listening',
        subscriptionId,
        monitoredItemId: created.MonitoredItemId,
        clientHandle,
      })
    } catch (error) {
      if (!this.isCurrent(client, generation)) return

      const failedSource: EventSource = {
        ...source,
        status: 'error',
        error: messageFromError(error),
      }
      this.replaceSource(failedSource)
      if (!this.hasSubscriptionUsers()) {
        try {
          await this.deleteSubscription(client, generation)
        } catch (cleanupError) {
          if (!this.isCurrent(client, generation)) return
          this.replaceSource({
            ...failedSource,
            error: `${failedSource.error}; cleanup failed: ${messageFromError(cleanupError)}`,
          })
        }
      }
    }
  }

  async stop(client: UaClient, nodeId: string): Promise<void> {
    if (this.client !== client) return

    const source = this.snapshot.sources.find((item) => item.nodeId === nodeId)
    if (source === undefined) return
    if (source.status === 'starting' || source.status === 'stopping') return

    if (source.monitoredItemId === null || source.subscriptionId === null) {
      this.removeSource(nodeId)
      return
    }

    this.replaceSource({ ...source, status: 'stopping', error: null })
    const generation = this.generation
    try {
      const response = await client.deleteMonitoredItems({
        SubscriptionId: source.subscriptionId,
        MonitoredItemIds: [source.monitoredItemId],
      })
      const result = response.Results[0]
      if (result === undefined || result.Code !== StatusCode.Good) {
        throw new Error(
          `Delete event MonitoredItem failed: ${result?.toString() ?? 'missing status'}`,
        )
      }
    } catch (error) {
      if (!this.isCurrent(client, generation)) return
      this.replaceSource({
        ...source,
        status: 'error',
        error: messageFromError(error),
      })
      return
    }

    if (!this.isCurrent(client, generation)) return
    const hasOtherSubscriptionUsers = this.snapshot.sources.some(
      (item) => item.nodeId !== nodeId && item.status !== 'error',
    )
    if (hasOtherSubscriptionUsers) {
      this.removeSource(nodeId)
      return
    }

    try {
      await this.deleteSubscription(client, generation)
      if (!this.isCurrent(client, generation)) return
      this.removeSource(nodeId)
    } catch (error) {
      if (!this.isCurrent(client, generation)) return
      // The MonitoredItem is already gone, so keep only an actionable cleanup
      // error instead of restoring stale server identifiers.
      this.replaceSource({
        ...source,
        status: 'error',
        subscriptionId: null,
        monitoredItemId: null,
        clientHandle: null,
        error: messageFromError(error),
      })
    }
  }

  clear(): void {
    this.setSnapshot({
      ...this.snapshot,
      events: [],
      selectedRowId: null,
      droppedEvents: 0,
    })
  }

  select(rowId: number | null): void {
    this.setSnapshot({ ...this.snapshot, selectedRowId: rowId })
  }

  reset(): void {
    this.generation += 1
    this.removePublishListener?.()
    this.removePublishListener = null
    if (this.subscriptionId !== null) {
      this.publish.untrackSubscription(this.subscriptionId)
    }
    this.client = null
    this.subscriptionId = null
    this.subscriptionPromise = null
    this.nextClientHandle = 1
    this.nextRowId = 1
    this.setSnapshot(EMPTY_SNAPSHOT)
  }

  private async ensureSubscription(
    client: UaClient,
    generation: number,
  ): Promise<number> {
    if (this.subscriptionId !== null) return this.subscriptionId
    if (this.subscriptionPromise !== null) return await this.subscriptionPromise

    const promise = client
      .createSubscription({
        RequestedPublishingInterval: 100,
        RequestedLifetimeCount: 120,
        RequestedMaxKeepAliveCount: 10,
        MaxNotificationsPerPublish: 100,
        PublishingEnabled: true,
        Priority: 0,
      })
      .then(async (response) => {
        const subscriptionId = response.SubscriptionId
        if (!Number.isInteger(subscriptionId) || subscriptionId <= 0) {
          throw new Error('CreateSubscription returned an invalid SubscriptionId')
        }
        if (!this.isCurrent(client, generation)) {
          await client
            .deleteSubscriptions({ SubscriptionIds: [subscriptionId] })
            .catch(() => {})
          throw new Error('Event subscription belongs to an inactive Session')
        }

        this.subscriptionId = subscriptionId
        this.removePublishListener = this.publish.addListener(
          subscriptionId,
          (publishResponse) => this.ingest(publishResponse),
        )
        this.publish.trackSubscription(subscriptionId)
        return subscriptionId
      })

    this.subscriptionPromise = promise
    try {
      return await promise
    } finally {
      if (this.subscriptionPromise === promise) {
        this.subscriptionPromise = null
      }
    }
  }

  private ingest(response: PublishData): void {
    if (response.SubscriptionId !== this.subscriptionId) return

    const rows: EventRow[] = []
    for (const event of eventNotifications(
      response.NotificationMessage.NotificationData,
    )) {
      const source = this.snapshot.sources.find(
        (item) => item.clientHandle === event.ClientHandle,
      )
      if (source === undefined) continue

      const parsed = parseEventFields(event)
      rows.push({
        rowId: this.nextRowId,
        notifierNodeId: source.nodeId,
        notifierName: source.displayName,
        ...parsed,
        arrivedAt: this.now(),
      })
      this.nextRowId += 1
    }
    if (rows.length === 0) return

    const incoming = rows.reverse()
    const combined = [...incoming, ...this.snapshot.events]
    const overflow = Math.max(0, combined.length - this.maxEvents)
    const retained = overflow === 0
      ? combined
      : combined.slice(0, this.maxEvents)
    const selectedRowId = retained.some(
      (event) => event.rowId === this.snapshot.selectedRowId,
    )
      ? this.snapshot.selectedRowId
      : incoming[0]?.rowId ?? null
    this.setSnapshot({
      ...this.snapshot,
      events: retained,
      selectedRowId,
      droppedEvents: this.snapshot.droppedEvents + overflow,
    })
  }

  private async deleteSubscription(
    client: UaClient,
    generation: number,
  ): Promise<void> {
    const subscriptionId = this.subscriptionId
    if (subscriptionId === null) return

    this.removePublishListener?.()
    this.removePublishListener = null
    this.publish.untrackSubscription(subscriptionId)
    this.subscriptionId = null
    if (!this.isCurrent(client, generation)) return

    const response = await client.deleteSubscriptions({
      SubscriptionIds: [subscriptionId],
    })
    const result = response.Results[0]
    if (result === undefined || result.Code !== StatusCode.Good) {
      throw new Error(
        `Delete event Subscription failed: ${result?.toString() ?? 'missing status'}`,
      )
    }
  }

  private isCurrent(client: UaClient, generation: number): boolean {
    return this.client === client && this.generation === generation
  }

  private hasSubscriptionUsers(): boolean {
    return this.snapshot.sources.some(
      (source) => source.status !== 'error',
    )
  }

  private replaceSource(source: EventSource): void {
    const sources = this.snapshot.sources.filter(
      (item) => item.nodeId !== source.nodeId,
    )
    this.setSnapshot({ ...this.snapshot, sources: [...sources, source] })
  }

  private removeSource(nodeId: string): void {
    this.setSnapshot({
      ...this.snapshot,
      sources: this.snapshot.sources.filter((item) => item.nodeId !== nodeId),
    })
  }

  private setSnapshot(snapshot: EventManagerSnapshot): void {
    if (this.snapshot === snapshot) return
    this.snapshot = snapshot
    for (const listener of [...this.stateListeners]) listener()
  }
}

export const eventManager = new EventManager()

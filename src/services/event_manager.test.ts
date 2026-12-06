import { describe, expect, it, vi } from 'vitest'
import {
  ExtensionObject,
  LocalizedText,
  NodeId,
  NodeIDs,
  OpcuaError,
  StatusCode,
  Variant,
  VariantType,
  type PublishData,
  type UaClient,
} from 'opcua-client'
import { EventManager } from './event_manager'
import type { PublishListener } from './publish_manager'

class FakePublishManager {
  readonly trackSubscription = vi.fn<(subscriptionId: number) => void>()
  readonly untrackSubscription = vi.fn<(subscriptionId: number) => void>()
  private readonly listeners = new Map<number, Set<PublishListener>>()

  addListener(subscriptionId: number, listener: PublishListener): () => void {
    const listeners = this.listeners.get(subscriptionId) ?? new Set()
    listeners.add(listener)
    this.listeners.set(subscriptionId, listeners)
    return () => listeners.delete(listener)
  }

  emit(response: PublishData): void {
    for (const listener of this.listeners.get(response.SubscriptionId) ?? []) {
      listener(response)
    }
  }
}

function good(): OpcuaError {
  return new OpcuaError(StatusCode.Good)
}

function createdMonitoredItem(monitoredItemId: number) {
  return {
    Results: [
      {
        StatusCode: good(),
        MonitoredItemId: monitoredItemId,
        RevisedSamplingInterval: 0,
        RevisedQueueSize: 100,
        FilterResult: new ExtensionObject(NodeIDs.EventFilterResult, {}),
      },
    ],
    DiagnosticInfos: [],
  }
}

function fakeClient() {
  const createSubscription = vi.fn().mockResolvedValue({
    SubscriptionId: 10,
    RevisedPublishingInterval: 100,
    RevisedLifetimeCount: 120,
    RevisedMaxKeepAliveCount: 10,
  })
  let nextMonitoredItemId = 20
  const createMonitoredItems = vi.fn().mockImplementation(
    async () => createdMonitoredItem(nextMonitoredItemId++),
  )
  const deleteMonitoredItems = vi.fn().mockResolvedValue({
    Results: [good()],
    DiagnosticInfos: [],
  })
  const deleteSubscriptions = vi.fn().mockResolvedValue({
    Results: [good()],
    DiagnosticInfos: [],
  })

  return {
    client: {
      createSubscription,
      createMonitoredItems,
      deleteMonitoredItems,
      deleteSubscriptions,
    } as unknown as UaClient,
    createSubscription,
    createMonitoredItems,
    deleteMonitoredItems,
    deleteSubscriptions,
  }
}

function eventNotification(
  clientHandle: number,
  eventId: number,
  severity = 500,
): ExtensionObject {
  return new ExtensionObject(NodeIDs.EventNotificationList, {
    Events: [
      {
        ClientHandle: clientHandle,
        EventFields: [
          new Variant(Uint8Array.of(eventId), VariantType.ByteString),
          new Variant(new NodeId(NodeIDs.BaseEventType), VariantType.NodeId),
          new Variant(new NodeId(NodeIDs.Server), VariantType.NodeId),
          new Variant('Server', VariantType.String),
          new Variant(new Date('2026-09-04T10:00:00.000Z')),
          new Variant(new Date('2026-09-04T10:00:01.000Z')),
          new Variant(new LocalizedText(`Event ${eventId}`, 'en')),
          new Variant(severity, VariantType.UInt16),
        ],
      },
    ],
  })
}

function publishResponse(
  notificationData: ExtensionObject[],
): PublishData {
  return {
    SubscriptionId: 10,
    AvailableSequenceNumbers: [],
    MoreNotifications: false,
    NotificationMessage: {
      SequenceNumber: 1,
      PublishTime: 0,
      NotificationData: notificationData,
    },
    Results: [],
    DiagnosticInfos: [],
  }
}

describe('EventManager', () => {
  it('creates one Subscription and one MonitoredItem per unique notifier', async () => {
    const publish = new FakePublishManager()
    const { client, createSubscription, createMonitoredItems } = fakeClient()
    const runtime = new EventManager(publish)

    await runtime.listen(client, { nodeId: 'i=2253', displayName: 'Server' })
    await runtime.listen(client, { nodeId: 'i=2253', displayName: 'Server' })
    await runtime.listen(client, {
      nodeId: 'ns=2;i=1001',
      displayName: 'Machine',
    })

    expect(createSubscription).toHaveBeenCalledOnce()
    expect(createMonitoredItems).toHaveBeenCalledTimes(2)
    expect(publish.trackSubscription).toHaveBeenCalledWith(10)
    expect(runtime.getSnapshot().sources).toMatchObject([
      { nodeId: 'i=2253', status: 'listening', clientHandle: 1 },
      { nodeId: 'ns=2;i=1001', status: 'listening', clientHandle: 2 },
    ])

    const firstRequest = createMonitoredItems.mock.calls[0]?.[0]
    expect(firstRequest.ItemsToCreate[0].ItemToMonitor).toEqual({
      NodeId: 'i=2253',
      AttributeId: 12,
    })
    expect(
      firstRequest.ItemsToCreate[0].RequestedParameters.Filter.TypeId.toString(),
    ).toBe(NodeIDs.EventFilter)
  })

  it('maps event fields to their notifier and keeps newest events first', async () => {
    const publish = new FakePublishManager()
    const { client } = fakeClient()
    const runtime = new EventManager(publish, {
      maxEvents: 2,
      now: () => new Date('2026-09-04T10:00:02.000Z'),
    })
    await runtime.listen(client, { nodeId: 'i=2253', displayName: 'Server' })

    publish.emit(publishResponse([eventNotification(1, 1, 200)]))
    publish.emit(publishResponse([eventNotification(1, 2, 500)]))
    publish.emit(publishResponse([eventNotification(1, 3, 800)]))

    expect(runtime.getSnapshot().events).toMatchObject([
      {
        eventIdHex: '03',
        notifierNodeId: 'i=2253',
        sourceName: 'Server',
        message: 'Event 3',
        severity: 800,
      },
      { eventIdHex: '02', message: 'Event 2', severity: 500 },
    ])
    expect(runtime.getSnapshot().droppedEvents).toBe(1)
    expect(runtime.getSnapshot().selectedRowId).toBe(3)
  })

  it('deletes the shared Subscription after its last notifier stops', async () => {
    const publish = new FakePublishManager()
    const { client, deleteMonitoredItems, deleteSubscriptions } = fakeClient()
    const runtime = new EventManager(publish)
    await runtime.listen(client, { nodeId: 'i=2253', displayName: 'Server' })
    await runtime.listen(client, {
      nodeId: 'ns=2;i=1001',
      displayName: 'Machine',
    })

    await runtime.stop(client, 'i=2253')
    expect(deleteSubscriptions).not.toHaveBeenCalled()
    await runtime.stop(client, 'ns=2;i=1001')

    expect(deleteMonitoredItems).toHaveBeenCalledTimes(2)
    expect(deleteSubscriptions).toHaveBeenCalledWith({ SubscriptionIds: [10] })
    expect(publish.untrackSubscription).toHaveBeenCalledWith(10)
    expect(runtime.getSnapshot().sources).toEqual([])
  })

  it('keeps the shared Subscription while another notifier is starting', async () => {
    // Start one source, then pause creation of a second source's MonitoredItem.
    const publish = new FakePublishManager()
    const fixture = fakeClient()
    const runtime = new EventManager(publish)
    await runtime.listen(fixture.client, {
      nodeId: 'i=2253',
      displayName: 'Server',
    })
    let finishSecond!: (value: ReturnType<typeof createdMonitoredItem>) => void
    const secondResult = new Promise<ReturnType<typeof createdMonitoredItem>>(
      (resolve) => {
        finishSecond = resolve
      },
    )
    fixture.createMonitoredItems.mockImplementationOnce(
      async () => await secondResult,
    )
    const secondListen = runtime.listen(fixture.client, {
      nodeId: 'ns=2;i=1001',
      displayName: 'Machine',
    })
    await vi.waitFor(() => {
      expect(runtime.getSnapshot().sources[1]?.status).toBe('starting')
    })

    await runtime.stop(fixture.client, 'i=2253')

    // Removing the first source must not invalidate the in-flight second one.
    expect(fixture.deleteSubscriptions).not.toHaveBeenCalled()
    finishSecond(createdMonitoredItem(21))
    await secondListen
    expect(runtime.getSnapshot().sources).toMatchObject([
      { nodeId: 'ns=2;i=1001', status: 'listening' },
    ])
  })

  it('keeps the last source stopping until Subscription deletion completes', async () => {
    // Pause deletion of the shared Subscription after deleting its MonitoredItem.
    const publish = new FakePublishManager()
    const fixture = fakeClient()
    let finishDeletion!: (value: { Results: OpcuaError[]; DiagnosticInfos: [] }) => void
    const deletionResult = new Promise<{
      Results: OpcuaError[]
      DiagnosticInfos: []
    }>((resolve) => {
      finishDeletion = resolve
    })
    fixture.deleteSubscriptions.mockImplementationOnce(
      async () => await deletionResult,
    )
    const runtime = new EventManager(publish)
    await runtime.listen(fixture.client, {
      nodeId: 'i=2253',
      displayName: 'Server',
    })

    const stopping = runtime.stop(fixture.client, 'i=2253')
    await vi.waitFor(() => {
      expect(fixture.deleteSubscriptions).toHaveBeenCalledOnce()
    })

    // Do not report cleanup complete while the server still owns the Subscription.
    expect(runtime.getSnapshot().sources[0]?.status).toBe('stopping')
    await runtime.listen(fixture.client, {
      nodeId: 'i=2253',
      displayName: 'Server',
    })
    expect(fixture.createMonitoredItems).toHaveBeenCalledOnce()

    finishDeletion({ Results: [good()], DiagnosticInfos: [] })
    await stopping
    expect(runtime.getSnapshot().sources).toEqual([])
  })

  it('reports MonitoredItem creation failure and removes an unused Subscription', async () => {
    const publish = new FakePublishManager()
    const fixture = fakeClient()
    fixture.createMonitoredItems.mockResolvedValueOnce({
      Results: [
        {
          StatusCode: new OpcuaError(StatusCode.BadEventFilterInvalid),
          MonitoredItemId: 0,
          RevisedSamplingInterval: 0,
          RevisedQueueSize: 0,
          FilterResult: new ExtensionObject(NodeIDs.EventFilterResult, {}),
        },
      ],
      DiagnosticInfos: [],
    })
    const runtime = new EventManager(publish)

    await runtime.listen(fixture.client, {
      nodeId: 'i=2253',
      displayName: 'Server',
    })

    expect(runtime.getSnapshot().sources[0]).toMatchObject({
      status: 'error',
      error: expect.stringContaining('Create event MonitoredItem failed'),
    })
    expect(fixture.deleteSubscriptions).toHaveBeenCalledWith({
      SubscriptionIds: [10],
    })
    expect(publish.untrackSubscription).toHaveBeenCalledWith(10)
  })

  it('reports Subscription cleanup failure without restoring stale identifiers', async () => {
    // Create an event MonitoredItem, then make deletion of its Subscription fail.
    const publish = new FakePublishManager()
    const fixture = fakeClient()
    fixture.deleteSubscriptions.mockResolvedValueOnce({
      Results: [new OpcuaError(StatusCode.BadSubscriptionIdInvalid)],
      DiagnosticInfos: [],
    })
    const runtime = new EventManager(publish)
    await runtime.listen(fixture.client, {
      nodeId: 'i=2253',
      displayName: 'Server',
    })

    await runtime.stop(fixture.client, 'i=2253')

    // The UI can dismiss the error, but cannot retry a deleted MonitoredItem.
    expect(runtime.getSnapshot().sources[0]).toMatchObject({
      status: 'error',
      subscriptionId: null,
      monitoredItemId: null,
      clientHandle: null,
      error: expect.stringContaining('Delete event Subscription failed'),
    })
    expect(publish.untrackSubscription).toHaveBeenCalledWith(10)
  })

  it('rejects an invalid event retention limit', () => {
    // Retention must leave space for at least one incoming Event.
    expect(() => new EventManager(new FakePublishManager(), {
      maxEvents: 0,
    })).toThrow('maxEvents must be a positive integer')
  })
})

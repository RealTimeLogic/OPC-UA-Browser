import { describe, expect, it, vi } from 'vitest'
import {
  ExtensionObject,
  type PublishData,
  type PublishParams,
  type UaClient,
} from 'opcua-client'
import { PublishManager } from './publish_manager'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function publishResponse(
  subscriptionId: number,
  sequenceNumber: number,
  notificationData: ExtensionObject[] | null,
): PublishData {
  return {
    SubscriptionId: subscriptionId,
    AvailableSequenceNumbers: [],
    MoreNotifications: false,
    NotificationMessage: {
      SequenceNumber: sequenceNumber,
      PublishTime: 0,
      NotificationData: notificationData,
    },
    Results: [],
    DiagnosticInfos: [],
  }
}

function clientWithPublish(
  publish: (params: PublishParams) => Promise<PublishData>,
): UaClient {
  return { publish } as UaClient
}

describe('PublishManager', () => {
  it('runs one loop and routes responses by SubscriptionId', async () => {
    const first = deferred<PublishData>()
    const second = deferred<PublishData>()
    const publish = vi
      .fn<(params: PublishParams) => Promise<PublishData>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const runtime = new PublishManager()
    const listener1 = vi.fn()
    const listener2 = vi.fn()

    runtime.attach(clientWithPublish(publish))
    runtime.addListener(1, listener1)
    runtime.addListener(2, listener2)
    runtime.trackSubscription(1)
    runtime.trackSubscription(2)

    expect(publish).toHaveBeenCalledOnce()
    first.resolve(publishResponse(2, 1, []))
    await vi.waitFor(() => expect(publish).toHaveBeenCalledTimes(2))

    expect(listener1).not.toHaveBeenCalled()
    expect(listener2).toHaveBeenCalledOnce()
    runtime.detach()
    second.resolve(publishResponse(1, 1, []))
  })

  it('acknowledges a notification with the next Publish request', async () => {
    const blocked = deferred<PublishData>()
    const notification = new ExtensionObject('i=811', {})
    const publish = vi
      .fn<(params: PublishParams) => Promise<PublishData>>()
      .mockResolvedValueOnce(publishResponse(7, 42, [notification]))
      .mockReturnValueOnce(blocked.promise)
    const runtime = new PublishManager()

    runtime.attach(clientWithPublish(publish))
    runtime.trackSubscription(7)
    await vi.waitFor(() => expect(publish).toHaveBeenCalledTimes(2))

    expect(publish.mock.calls[0]?.[0].SubscriptionAcknowledgements).toEqual([])
    expect(publish.mock.calls[1]?.[0].SubscriptionAcknowledgements).toEqual([
      { SubscriptionId: 7, SequenceNumber: 42 },
    ])
    runtime.detach()
    blocked.resolve(publishResponse(7, 43, []))
  })

  it('does not acknowledge an empty keep-alive response', async () => {
    const blocked = deferred<PublishData>()
    const publish = vi
      .fn<(params: PublishParams) => Promise<PublishData>>()
      .mockResolvedValueOnce(publishResponse(3, 9, []))
      .mockReturnValueOnce(blocked.promise)
    const runtime = new PublishManager()

    runtime.attach(clientWithPublish(publish))
    runtime.trackSubscription(3)
    await vi.waitFor(() => expect(publish).toHaveBeenCalledTimes(2))

    expect(publish.mock.calls[1]?.[0].SubscriptionAcknowledgements).toEqual([])
    runtime.detach()
    blocked.resolve(publishResponse(3, 10, []))
  })

  it('reports an error, retries, and stops retrying after detach', async () => {
    const retry = deferred<void>()
    const blocked = deferred<PublishData>()
    const publish = vi
      .fn<(params: PublishParams) => Promise<PublishData>>()
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockReturnValueOnce(blocked.promise)
    const runtime = new PublishManager({ delay: () => retry.promise })
    const stateListener = vi.fn()
    runtime.subscribe(stateListener)

    runtime.attach(clientWithPublish(publish))
    runtime.trackSubscription(4)
    await vi.waitFor(() =>
      expect(runtime.getSnapshot().error).toBe('temporary failure'),
    )

    retry.resolve()
    await vi.waitFor(() => expect(publish).toHaveBeenCalledTimes(2))
    runtime.detach()
    blocked.resolve(publishResponse(4, 1, []))

    expect(runtime.getSnapshot()).toEqual({ active: false, error: null })
    expect(stateListener).toHaveBeenCalled()
  })
})

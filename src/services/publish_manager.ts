import type { PublishData, UaClient } from 'opcua-client'

const DEFAULT_PUBLISH_TIMEOUT = 5000
const DEFAULT_RETRY_DELAY = 1000

export type PublishListener = (response: PublishData) => void

export type PublishManagerSnapshot = Readonly<{
  active: boolean
  error: string | null
}>

type PublishManagerOptions = {
  publishTimeout?: number
  retryDelay?: number
  delay?: (milliseconds: number) => Promise<void>
}

const IDLE_SNAPSHOT: PublishManagerSnapshot = Object.freeze({
  active: false,
  error: null,
})

function messageFromError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

/** Owns the single Publish loop for the currently active OPC UA Session. */
export class PublishManager {
  private readonly publishTimeout: number
  private readonly retryDelay: number
  private readonly delay: (milliseconds: number) => Promise<void>
  private readonly subscriptions = new Set<number>()
  private readonly listeners = new Map<number, Set<PublishListener>>()
  private readonly stateListeners = new Set<() => void>()
  private client: UaClient | null = null
  private generation = 0
  private runningGeneration: number | null = null
  private snapshot = IDLE_SNAPSHOT

  constructor(options: PublishManagerOptions = {}) {
    this.publishTimeout = options.publishTimeout ?? DEFAULT_PUBLISH_TIMEOUT
    this.retryDelay = options.retryDelay ?? DEFAULT_RETRY_DELAY
    this.delay = options.delay ?? wait
  }

  attach(client: UaClient): void {
    if (this.client === client) {
      this.ensureLoop()
      return
    }

    // Replacing a live Session invalidates its SubscriptionIds and listeners.
    if (this.client !== null) {
      this.subscriptions.clear()
      this.listeners.clear()
    }

    this.generation += 1
    this.runningGeneration = null
    this.client = client
    this.setSnapshot(IDLE_SNAPSHOT)
    this.ensureLoop()
  }

  detach(): void {
    this.generation += 1
    this.runningGeneration = null
    this.client = null
    this.subscriptions.clear()
    this.listeners.clear()
    this.setSnapshot(IDLE_SNAPSHOT)
  }

  trackSubscription(subscriptionId: number): void {
    if (!Number.isInteger(subscriptionId) || subscriptionId <= 0) {
      throw new TypeError('SubscriptionId must be a positive integer')
    }

    this.subscriptions.add(subscriptionId)
    this.ensureLoop()
  }

  untrackSubscription(subscriptionId: number): void {
    this.subscriptions.delete(subscriptionId)
    this.listeners.delete(subscriptionId)
    if (this.subscriptions.size === 0) {
      this.setSnapshot(IDLE_SNAPSHOT)
    }
  }

  addListener(
    subscriptionId: number,
    listener: PublishListener,
  ): () => void {
    let subscriptionListeners = this.listeners.get(subscriptionId)
    if (subscriptionListeners === undefined) {
      subscriptionListeners = new Set()
      this.listeners.set(subscriptionId, subscriptionListeners)
    }
    subscriptionListeners.add(listener)

    return () => {
      subscriptionListeners.delete(listener)
      if (
        subscriptionListeners.size === 0 &&
        this.listeners.get(subscriptionId) === subscriptionListeners
      ) {
        this.listeners.delete(subscriptionId)
      }
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.stateListeners.add(listener)
    return () => this.stateListeners.delete(listener)
  }

  getSnapshot = (): PublishManagerSnapshot => this.snapshot

  private isCurrent(client: UaClient, generation: number): boolean {
    return (
      this.client === client &&
      this.generation === generation &&
      this.subscriptions.size > 0
    )
  }

  private ensureLoop(): void {
    const client = this.client
    const generation = this.generation
    if (
      client === null ||
      this.subscriptions.size === 0 ||
      this.runningGeneration === generation
    ) {
      return
    }

    this.runningGeneration = generation
    this.setSnapshot({ active: true, error: null })

    void this.runLoop(client, generation).finally(() => {
      if (this.runningGeneration !== generation) {
        return
      }

      this.runningGeneration = null
      this.setSnapshot(IDLE_SNAPSHOT)
    })
  }

  private async runLoop(client: UaClient, generation: number): Promise<void> {
    let acknowledgements: Array<{
      SubscriptionId: number
      SequenceNumber: number
    }> = []

    while (this.isCurrent(client, generation)) {
      try {
        const response = await client.publish({
          SubscriptionAcknowledgements: acknowledgements,
          TimeoutHint: this.publishTimeout,
        })
        if (!this.isCurrent(client, generation)) {
          break
        }

        acknowledgements = []
        const notificationData = response.NotificationMessage.NotificationData
        // A keep-alive has no notification data and must not be acknowledged.
        if (
          notificationData !== null &&
          notificationData.length > 0 &&
          response.NotificationMessage.SequenceNumber > 0
        ) {
          acknowledgements.push({
            SubscriptionId: response.SubscriptionId,
            SequenceNumber: response.NotificationMessage.SequenceNumber,
          })
        }

        this.setSnapshot({ active: true, error: null })
        const subscriptionListeners = this.listeners.get(
          response.SubscriptionId,
        )
        for (const listener of [...(subscriptionListeners ?? [])]) {
          try {
            listener(response)
          } catch (error) {
            console.error('OPC UA Publish listener failed:', error)
          }
        }
      } catch (error) {
        if (!this.isCurrent(client, generation)) {
          break
        }

        this.setSnapshot({
          active: true,
          error: messageFromError(error),
        })
        await this.delay(this.retryDelay)
      }
    }
  }

  private setSnapshot(snapshot: PublishManagerSnapshot): void {
    if (
      this.snapshot.active === snapshot.active &&
      this.snapshot.error === snapshot.error
    ) {
      return
    }

    this.snapshot = snapshot
    for (const listener of [...this.stateListeners]) {
      listener()
    }
  }
}

export const publishManager = new PublishManager()

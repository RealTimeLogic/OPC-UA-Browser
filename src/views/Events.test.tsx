/** @vitest-environment jsdom */

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AttributeIds,
  DataValue,
  NodeClass,
  NodeId,
  NodeIDs,
  Variant,
  VariantType,
  type UaClient,
} from 'opcua-client'
import type { EventManagerSnapshot } from '../services/event_manager'
import type { PublishManagerSnapshot } from '../services/publish_manager'
import { useUaStore } from '../stores/useUaStore'
import Events, { type EventsStore, type PublishStateStore } from './Events'

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true

function externalStore<T>(snapshot: T): {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => T
} {
  return {
    subscribe: () => () => {},
    getSnapshot: () => snapshot,
  }
}

describe('Events view', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    useUaStore.setState({
      client: null,
      connected: false,
      endpoints: [],
      error: null,
      endpointUrl: null,
    })
  })

  it('explains how to start event listening while disconnected', async () => {
    // Render the page without a Session or selected event source.
    const eventsStore = {
      ...externalStore<EventManagerSnapshot>({
        sources: [],
        events: [],
        selectedRowId: null,
        droppedEvents: 0,
      }),
      listen: vi.fn(),
      clear: vi.fn(),
      select: vi.fn(),
      stop: vi.fn(),
    } satisfies EventsStore
    const publishStore = externalStore<PublishManagerSnapshot>({
      active: false,
      error: null,
    }) satisfies PublishStateStore

    await act(async () => {
      root.render(
        <Events eventsStore={eventsStore} publishStore={publishStore} />,
      )
    })

    // The empty state explains that a connection is required and disables both
    // actions that require live event data.
    expect(container.textContent).toContain(
      'Connect to an OPC UA server to listen for events',
    )
    expect(container.textContent).toContain('No event sources selected.')
    expect(
      Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => button.textContent === 'Listen to all server events')
        ?.disabled,
    ).toBe(true)
    expect(
      container.querySelector<HTMLButtonElement>('button.btn-outline-secondary')
        ?.disabled,
    ).toBe(true)
  })

  it('listens to all events through the standard Server Object', async () => {
    // Render an empty Events page with an active Session.
    const client = {} as UaClient
    useUaStore.setState({ client, connected: true })
    const listen = vi.fn().mockResolvedValue(undefined)
    const eventsStore = {
      ...externalStore<EventManagerSnapshot>({
        sources: [],
        events: [],
        selectedRowId: null,
        droppedEvents: 0,
      }),
      listen,
      clear: vi.fn(),
      select: vi.fn(),
      stop: vi.fn(),
    } satisfies EventsStore
    const publishStore = externalStore<PublishManagerSnapshot>({
      active: false,
      error: null,
    }) satisfies PublishStateStore

    await act(async () => {
      root.render(
        <Events eventsStore={eventsStore} publishStore={publishStore} />,
      )
    })

    // Start one global event MonitoredItem on the standard Server Object.
    await act(async () => {
      Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => button.textContent === 'Listen to all server events')
        ?.click()
      await Promise.resolve()
    })

    expect(listen).toHaveBeenCalledWith(client, {
      nodeId: 'i=2253',
      displayName: 'Server',
    })
  })

  it('selects and subscribes to a source from the event hierarchy', async () => {
    // Expose one HasNotifier child beneath the standard Server Object.
    const attributes = new Array<DataValue>(27)
    attributes[AttributeIds.EventNotifier - AttributeIds.NodeId] = new DataValue(
      new Variant(1, VariantType.Byte),
    )
    const machine = {
      NodeId: new NodeId('ns=2;i=1001'),
      DisplayName: { Text: 'Machine', Locale: null },
      BrowseName: { Ns: 2, Name: 'Machine' },
      NodeClass: NodeClass.Object,
      TypeDefinition: new NodeId('i=58'),
      ReferenceTypeId: new NodeId(NodeIDs.HasNotifier),
      IsForward: true,
    }
    const browse = vi.fn().mockResolvedValue({
      Results: [{ References: [machine] }],
    })
    const read = vi.fn().mockResolvedValue({ Results: attributes })
    const client = { browse, read } as unknown as UaClient
    useUaStore.setState({ client, connected: true })
    const listen = vi.fn().mockResolvedValue(undefined)
    const eventsStore = {
      ...externalStore<EventManagerSnapshot>({
        sources: [],
        events: [],
        selectedRowId: null,
        droppedEvents: 0,
      }),
      listen,
      clear: vi.fn(),
      select: vi.fn(),
      stop: vi.fn(),
    } satisfies EventsStore
    const publishStore = externalStore<PublishManagerSnapshot>({
      active: false,
      error: null,
    }) satisfies PublishStateStore

    await act(async () => {
      root.render(
        <Events eventsStore={eventsStore} publishStore={publishStore} />,
      )
    })
    await act(async () => {
      Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => button.textContent === 'Select event source')
        ?.click()
      await Promise.resolve()
    })

    // HasEventSource with subtypes includes the HasNotifier child.
    expect(browse).toHaveBeenCalledWith(NodeIDs.Server, {
      nodeClassMask: NodeClass.Object,
      referenceTypeId: NodeIDs.HasEventSource,
      includeSubtypes: true,
    })
    expect(container.querySelector('[role="dialog"]')).not.toBeNull()
    expect(container.textContent).toContain('Machine')

    // Re-selecting the current Server node must preserve its completed
    // EventNotifier check instead of leaving the modal in a checking state.
    const serverRow = Array.from(
      container.querySelectorAll('[role="treeitem"] span'),
    ).find((label) => label.textContent === 'Server')?.parentElement
    const subscribeButton = Array.from(
      container.querySelectorAll<HTMLButtonElement>('.modal-footer button'),
    ).find((button) => button.textContent === 'Subscribe')
    expect(subscribeButton?.disabled).toBe(false)

    act(() => serverRow?.click())

    expect(container.textContent).not.toContain('Checking EventNotifier')
    expect(subscribeButton?.disabled).toBe(false)

    await act(async () => {
      Array.from(container.querySelectorAll('[role="treeitem"] span'))
        .find((label) => label.textContent === 'Machine')
        ?.parentElement?.click()
      await Promise.resolve()
    })
    await act(async () => {
      Array.from(container.querySelectorAll<HTMLButtonElement>('.modal-footer button'))
        .find((button) => button.textContent === 'Subscribe')
        ?.click()
      await Promise.resolve()
    })

    expect(read).toHaveBeenCalledWith('ns=2;i=1001')
    expect(listen).toHaveBeenCalledWith(client, {
      nodeId: 'ns=2;i=1001',
      displayName: 'Machine',
    })
    expect(container.querySelector('[role="dialog"]')).toBeNull()
  })

  it('shows live events, details, and source actions', async () => {
    // Supply one listening source and one selected, decoded Event row.
    const client = {} as UaClient
    useUaStore.setState({ client, connected: true })
    const clear = vi.fn()
    const select = vi.fn()
    const stop = vi.fn().mockResolvedValue(undefined)
    const eventsStore = {
      ...externalStore<EventManagerSnapshot>({
        sources: [
          {
            nodeId: 'i=2253',
            displayName: 'Server',
            status: 'listening',
            subscriptionId: 10,
            monitoredItemId: 20,
            clientHandle: 1,
            error: null,
          },
          {
            nodeId: 'ns=2;i=1001',
            displayName: 'Machine',
            status: 'error',
            subscriptionId: null,
            monitoredItemId: null,
            clientHandle: null,
            error: 'BadEventFilterInvalid',
          },
        ],
        events: [
          {
            rowId: 1,
            notifierNodeId: 'i=2253',
            notifierName: 'Server',
            eventId: Uint8Array.of(1, 2),
            eventIdHex: '0102',
            eventType: 'i=2075',
            sourceNode: 'i=2253',
            sourceName: 'Server',
            time: new Date('2026-09-04T10:00:00.000Z'),
            receiveTime: new Date('2026-09-04T10:00:01.000Z'),
            message: 'Session activated',
            messageLocale: 'en',
            severity: 1,
            fields: [
              {
                key: 'message',
                label: 'Message',
                variant: new Variant('Session activated', VariantType.String),
              },
            ],
            arrivedAt: new Date('2026-09-04T10:00:02.000Z'),
          },
        ],
        selectedRowId: 1,
        droppedEvents: 3,
      }),
      listen: vi.fn(),
      clear,
      select,
      stop,
    } satisfies EventsStore
    const publishStore = externalStore<PublishManagerSnapshot>({
      active: true,
      error: null,
    }) satisfies PublishStateStore

    await act(async () => {
      root.render(
        <Events eventsStore={eventsStore} publishStore={publishStore} />,
      )
    })

    // Verify the list, selected details, retention notice, and controls.
    expect(container.textContent).toContain('Publish active')
    expect(container.textContent).toContain('Session activated')
    expect(container.textContent).toContain('3 older events discarded')
    expect(container.textContent).toContain('i=2253')
    expect(container.textContent).toContain('Machine: BadEventFilterInvalid')

    act(() => {
      container
        .querySelector<HTMLButtonElement>('button.btn-outline-secondary')
        ?.click()
    })
    expect(clear).toHaveBeenCalledOnce()

    act(() => {
      container.querySelector<HTMLButtonElement>('.event-source-stop')?.click()
    })
    expect(stop).toHaveBeenCalledWith(client, 'i=2253')

    act(() => {
      container.querySelector<HTMLTableRowElement>('tbody tr[tabindex="0"]')
        ?.click()
    })
    expect(select).toHaveBeenCalledWith(1)
  })
})

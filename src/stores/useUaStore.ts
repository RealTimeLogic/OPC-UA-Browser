import { create } from 'zustand'
import type { EndpointDescription, UaClient } from 'opcua-client'
import { eventManager } from '../services/event_manager'
import { publishManager } from '../services/publish_manager'

interface UaState {
  client: UaClient | null
  connected: boolean
  endpoints: EndpointDescription[]
  error: string | null
  endpointUrl: string | null

  activateClient: (
    client: UaClient,
    endpoints: EndpointDescription[],
    endpointUrl: string,
  ) => void
  disconnect: () => Promise<void>
}

export const useUaStore = create<UaState>((set, get) => ({
  client: null,
  connected: false,
  endpoints: [],
  error: null,
  endpointUrl: null,

  activateClient: (client, endpoints, endpointUrl) => {
    eventManager.reset()
    publishManager.attach(client)
    set({
      client,
      connected: true,
      endpoints,
      endpointUrl,
      error: null,
    })
  },

  disconnect: async () => {
    const { client } = get()
    eventManager.reset()
    publishManager.detach()
    set({
      client: null,
      connected: false,
      endpoints: [],
      endpointUrl: null,
    })

    if (client) {
      try {
        await client.close()
      } catch (e) {
        console.warn('Error during disconnect:', e)
      }
    }
  },
}))

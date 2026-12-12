import {
  type ConnectOptions,
  MessageSecurityMode,
  SecurePolicyUri,
  connect,
  type UaClient,
  type EndpointDescription,
  type UacpClientSecurity
} from 'opcua-client'

type GatewayLocation = Pick<Location, 'host' | 'protocol' | 'pathname'>

export function getGatewayUrl (
  location: GatewayLocation = window.location,
  development: boolean = import.meta.env.DEV
): string {
  if (development) return 'ws://localhost:9500/ws/'
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const basePath = location.pathname.replace(/\/(?:index\.html)?$/, '')
  return `${protocol}//${location.host}${basePath}/ws/`
}

export type UaClientConnection = {
  endpoint?: EndpointDescription
  clientSecurity?: UacpClientSecurity
  gatewayUrl?: string
}

export function getConnectionOptions (
  endpointUrl: string,
  connection: UaClientConnection = {}
): ConnectOptions {
  const endpoint = connection.endpoint
  return {
    endpointUrl,
    gatewayUrl: connection.gatewayUrl ?? getGatewayUrl(),
    transportProfileUri: endpoint?.TransportProfileUri || undefined,
    securityPolicyUri: endpoint?.SecurityPolicyUri ?? SecurePolicyUri.None,
    securityMode: endpoint?.SecurityMode ?? MessageSecurityMode.None,
    serverCertificate: endpoint?.ServerCertificate,
    clientSecurity: connection.clientSecurity
  }
}

export async function createUaClient (
  endpointUrl: string,
  connection: UaClientConnection = {}
): Promise<UaClient> {
  return await connect(getConnectionOptions(endpointUrl, connection))
}

export function isSupportedEndpoint (endpoint: EndpointDescription): boolean {
  const policy = endpoint.SecurityPolicyUri
  const mode = endpoint.SecurityMode
  if (policy === SecurePolicyUri.None) return mode === MessageSecurityMode.None
  if (mode !== MessageSecurityMode.Sign && mode !== MessageSecurityMode.SignAndEncrypt) return false
  return policy === SecurePolicyUri.Basic256Sha256 ||
    policy === SecurePolicyUri.Aes128Sha256RsaOaep ||
    policy === SecurePolicyUri.Aes256Sha256RsaPss
}

import {
  type ConnectOptions,
  MessageSecurityMode,
  OpcuaError,
  SecurePolicyUri,
  StatusCode,
  connect,
  type UaClient,
  type EndpointDescription,
  type UacpClientSecurity
} from 'opcua-client'

type GatewayLocation = Pick<Location, 'host' | 'protocol'>

// OPC UA service errors can carry a status code with an empty Error.message.
export function getConnectionErrorMessage (error: unknown): string {
  if (error instanceof OpcuaError) {
    const status = StatusCode[error.Code] ?? 'OPC UA error'
    const code = `0x${error.Code.toString(16).padStart(8, '0')}`
    return `${status} (${code})${error.message ? ': ' + error.message : ''}`
  }
  return error instanceof Error && error.message ? error.message : String(error)
}

export function getGatewayUrl (
  location: GatewayLocation = window.location,
  development: boolean = import.meta.env.DEV
): string {
  if (development) return 'ws://localhost:9500/ws/'
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${location.host}/ws/`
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

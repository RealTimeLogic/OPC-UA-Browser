import { describe, expect, it } from 'vitest'
import {
  MessageSecurityMode,
  OpcuaError,
  SecurePolicyUri,
  StatusCode,
  type EndpointDescription
} from 'opcua-client'
import { getConnectionErrorMessage, getConnectionOptions, getGatewayUrl, isSupportedEndpoint } from '../ua_client'

describe('OPC UA connection errors', () => {
  it('shows rejected credentials even when the service error has no message', () => {
    const error = new OpcuaError(StatusCode.BadUserAccessDenied)
    expect(error.message).toBe('')
    expect(getConnectionErrorMessage(error)).toBe('BadUserAccessDenied (0x801f0000)')
  })

  it('preserves a service error explanation with its status', () => {
    const error = new OpcuaError(StatusCode.BadIdentityTokenInvalid, 'Username empty')
    expect(getConnectionErrorMessage(error)).toBe('BadIdentityTokenInvalid (0x80200000): Username empty')
  })

  it('preserves transport errors and non-Error failures', () => {
    expect(getConnectionErrorMessage(new Error('Connection refused'))).toBe('Connection refused')
    expect(getConnectionErrorMessage('Invalid endpoint')).toBe('Invalid endpoint')
  })
})

describe('OPC UA WebSocket gateway client', () => {
  it('uses the Mako gateway directly during development', () => {
    expect(getGatewayUrl({ protocol: 'http:', host: 'browser.example' }, true))
      .toBe('ws://localhost:9500/ws/')
  })

  it('uses the page host and matching WebSocket security in production', () => {
    expect(getGatewayUrl({ protocol: 'http:', host: 'browser.example:8080' }, false))
      .toBe('ws://browser.example:8080/ws/')
    expect(getGatewayUrl({ protocol: 'https:', host: 'browser.example' }, false))
      .toBe('wss://browser.example/ws/')
  })

  it('uses the exact input URL and explicit None/None for discovery', () => {
    const options = getConnectionOptions('opc.tcp://input.example:4841', {
      gatewayUrl: 'ws://gateway.example/ws/'
    })

    expect(options).toMatchObject({
      endpointUrl: 'opc.tcp://input.example:4841',
      gatewayUrl: 'ws://gateway.example/ws/',
      securityPolicyUri: SecurePolicyUri.None,
      securityMode: MessageSecurityMode.None
    })
  })

  it('uses selected security parameters without replacing the input URL', () => {
    const endpoint = {
      EndpointUrl: 'opc.tcp://advertised.example:4841',
      SecurityPolicyUri: SecurePolicyUri.Basic256Sha256,
      SecurityMode: MessageSecurityMode.SignAndEncrypt,
      ServerCertificate: Uint8Array.of(1, 2, 3),
      TransportProfileUri: 'http://opcfoundation.org/UA-Profile/Transport/uatcp-uasc-uabinary'
    } as EndpointDescription

    const options = getConnectionOptions('opc.tcp://input.example:4841', {
      endpoint,
      gatewayUrl: 'ws://gateway.example/ws/'
    })

    expect(options.endpointUrl).toBe('opc.tcp://input.example:4841')
    expect(options.securityPolicyUri).toBe(endpoint.SecurityPolicyUri)
    expect(options.securityMode).toBe(endpoint.SecurityMode)
    expect(options.serverCertificate).toBe(endpoint.ServerCertificate)
  })

  it('accepts only endpoints supported by the current UACP client', () => {
    const noneEndpoint = {
      SecurityPolicyUri: SecurePolicyUri.None,
      SecurityMode: MessageSecurityMode.None
    } as EndpointDescription
    const secureEndpoint = {
      SecurityPolicyUri: SecurePolicyUri.Basic256Sha256,
      SecurityMode: MessageSecurityMode.SignAndEncrypt
    } as EndpointDescription
    const unsupportedEndpoint = {
      SecurityPolicyUri: SecurePolicyUri.Basic128Rsa15,
      SecurityMode: MessageSecurityMode.SignAndEncrypt
    } as EndpointDescription

    expect(isSupportedEndpoint(noneEndpoint)).toBe(true)
    expect(isSupportedEndpoint(secureEndpoint)).toBe(true)
    expect(isSupportedEndpoint(unsupportedEndpoint)).toBe(false)
  })
})

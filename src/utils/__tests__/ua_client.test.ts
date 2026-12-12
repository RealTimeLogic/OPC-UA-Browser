import { describe, expect, it } from 'vitest'
import {
  MessageSecurityMode,
  SecurePolicyUri,
  type EndpointDescription
} from 'opcua-client'
import { getConnectionOptions, getGatewayUrl, isSupportedEndpoint } from '../ua_client'

describe('OPC UA WebSocket gateway client', () => {
  it('uses the Mako gateway directly during development', () => {
    expect(getGatewayUrl({ protocol: 'http:', host: 'browser.example', pathname: '/opcua/browser/' }, true))
      .toBe('ws://localhost:9500/ws/')
  })

  it('uses the page host and matching WebSocket security in production', () => {
    expect(getGatewayUrl({ protocol: 'http:', host: 'browser.example:8080', pathname: '/' }, false))
      .toBe('ws://browser.example:8080/ws/')
    expect(getGatewayUrl({ protocol: 'https:', host: 'browser.example', pathname: '/' }, false))
      .toBe('wss://browser.example/ws/')
  })

  it.each(['/opcua/browser/', '/opcua/browser', '/opcua/browser/index.html'])(
    'preserves the deployment path for %s',
    pathname => {
      expect(getGatewayUrl({ protocol: 'https:', host: 'rykovanov.com', pathname }, false))
        .toBe('wss://rykovanov.com/opcua/browser/ws/')
      expect(getGatewayUrl({ protocol: 'http:', host: 'browser.example:8080', pathname }, false))
        .toBe('ws://browser.example:8080/opcua/browser/ws/')
    }
  )

  it('uses the root gateway when the page is opened as index.html', () => {
    expect(getGatewayUrl({ protocol: 'https:', host: 'browser.example', pathname: '/index.html' }, false))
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

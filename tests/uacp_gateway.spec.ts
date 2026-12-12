import { test, expect } from '@playwright/test'
import { UserTokenType } from 'opcua-client'
const config = require('../test-config')

test('resolves the production gateway under the browser deployment path', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => (window as any).getGatewayUrl)

  const gatewayUrl = await page.evaluate(() => {
    window.history.replaceState(null, '', '/opcua/browser/?view=browse#objects')
    return (window as any).getGatewayUrl(undefined, false)
  })

  const expectedUrl = new URL('/opcua/browser/ws/', page.url())
  expectedUrl.protocol = 'ws:'
  expect(gatewayUrl).toBe(expectedUrl.href)
})

test('connects through the opcua+uacp WebSocket gateway', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => (window as any).createUaClient)

  const result = await page.evaluate(async ({
    serverUrl,
    anonymousTokenType
  }) => {
    const client = await (window as any).createUaClient(serverUrl)
    let sessionCreated = false

    try {
      const sessionData = await client.createSession('playwright-uacp-test', 3600000)
      sessionCreated = true
      const endpoint = sessionData.ServerEndpoints.find((item: any) =>
        item.SecurityPolicyUri.endsWith('#None') && item.SecurityMode === 1
      )
      const anonymousPolicy = endpoint?.UserIdentityTokens.find((item: any) =>
        item.TokenType === anonymousTokenType
      ) ?? {
        PolicyId: 'anonymous',
        TokenType: anonymousTokenType,
        IssuedTokenType: '',
        IssuerEndpointUrl: '',
        SecurityPolicyUri: ''
      }

      await client.activateSession(anonymousPolicy)
      const readData = await client.read('i=85')
      const displayName = readData?.Results?.[3]
      const statusCode = typeof displayName?.StatusCode === 'number'
        ? displayName.StatusCode
        : displayName?.StatusCode?.Code
      if (!displayName || (statusCode !== undefined && statusCode !== 0)) {
        throw new Error(`Failed to read DisplayName: ${JSON.stringify(displayName)}`)
      }

      await client.closeSession()
      sessionCreated = false
      await client.close()
      return { success: true, displayName: displayName.Value }
    } catch (error) {
      if (sessionCreated) {
        try {
          await client.closeSession()
        } catch {}
      }
      try {
        await client.close()
      } catch {}
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error)
      }
    }
  }, {
    serverUrl: config.opcuaServerUrl,
    anonymousTokenType: UserTokenType.Anonymous
  })

  expect(result.success, result.error).toBe(true)
  expect(result.displayName).toBeDefined()
})

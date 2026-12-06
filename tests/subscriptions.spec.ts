import { expect, type Page, test } from '@playwright/test'
import { UserTokenType } from 'opcua-client'
const config = require('../test-config')

// These workflows share one stateful OPC UA test server. Keep their service
// sequences isolated while other independent browser specifications run.
test.describe.configure({ mode: 'serial' })

async function connectToTestServer(page: Page): Promise<void> {
  await page.locator('header button', { hasText: 'Connect' }).click()
  await page
    .locator('.modal-body input[type="text"]')
    .fill(config.opcuaServerUrl)
  await page.locator('.modal-body button', { hasText: 'Connect' }).click()

  const endpointSelect = page.locator('.modal-body select').first()
  const connectionError = page.locator('.modal-body .alert-danger')
  await expect(endpointSelect.or(connectionError)).toBeVisible({
    timeout: 15000,
  })
  if (await connectionError.isVisible()) {
    throw new Error(await connectionError.innerText())
  }

  await endpointSelect.selectOption({
    label: `None, None, ${config.opcuaServerUrl}`,
  })
  await page.locator('.modal-body button', { hasText: 'Login' }).click()
  await expect(page.locator('.modal-title')).toBeHidden({ timeout: 15000 })
}

test('switches between browsing, subscriptions, and events views', async ({ page }) => {
  // Open the application on its default address-space view.
  await page.goto('/')

  await expect(page.getByRole('button', { name: 'Browse' })).toHaveAttribute(
    'aria-current',
    'page',
  )

  // Open the subscriptions view and verify its disconnected state.
  await page.getByRole('button', { name: 'Subscriptions' }).click()

  await expect(
    page.getByRole('heading', { name: 'Classic subscriptions' }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Subscriptions', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Monitored items' }),
  ).toBeVisible()
  await expect(
    page.getByText('Connect to an OPC UA server to manage subscriptions.'),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Create Subscription' }),
  ).toBeDisabled()

  // Open the events view and verify its disconnected guidance.
  await page.getByRole('button', { name: 'Events', exact: true }).click()

  await expect(
    page.getByRole('button', { name: 'Events', exact: true }),
  ).toHaveAttribute('aria-current', 'page')
  await expect(
    page.getByRole('heading', { name: 'Events', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText('Connect to an OPC UA server to listen for events.'),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Listen to all server events' }),
  ).toBeDisabled()

  // Return to the address-space view through the shared header.
  await page.getByRole('button', { name: 'Browse' }).click()

  await expect(page.getByRole('button', { name: 'Browse' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(
    page.getByRole('heading', { name: 'Classic subscriptions' }),
  ).toBeHidden()
  await expect(
    page.getByRole('heading', { name: 'Events', exact: true }),
  ).toBeHidden()
})

test('subscribes to all Server events from the Events page', async ({
  page,
}) => {
  // Connect and expand Objects so the standard Server EventNotifier is visible.
  await page.goto('/')
  await connectToTestServer(page)
  const tree = page.getByRole('tree', { name: 'OPC UA address space' })
  await tree.getByRole('button', { name: 'Expand Objects' }).click()
  const server = tree.getByText('Server', { exact: true })
  await expect(server).toBeVisible()

  // The EventNotifier attribute enables the context-menu subscription action.
  await server.click({ button: 'right' })
  const subscribe = page.getByRole('menuitem', {
    name: 'Subscribe to events',
  })
  await expect(subscribe).toBeVisible()
  await page.keyboard.press('Escape')

  // Select the Server Object from its HasEventSource hierarchy and subscribe.
  await page.getByRole('button', { name: 'Events', exact: true }).click()
  await page.getByRole('button', { name: 'Select event source' }).click()
  const sourceDialog = page.getByRole('dialog', {
    name: 'Select event source',
  })
  await expect(sourceDialog).toBeVisible()
  await expect(
    sourceDialog
      .getByRole('tree', { name: 'Event source hierarchy' })
      .getByText('Server', { exact: true }),
  ).toBeVisible()
  await sourceDialog
    .getByRole('button', { name: 'Subscribe', exact: true })
    .click()
  await expect(sourceDialog).toBeHidden()

  await expect(
    page.getByRole('button', { name: 'Events', exact: true }),
  ).toHaveAttribute('aria-current', 'page')
  const eventsView = page.locator('.events-view')
  await expect(eventsView.getByText('Server (listening)')).toBeVisible()
  await expect(eventsView.getByText('Publish active')).toBeVisible()

  // Activate another Session after listening starts; the test server emits an
  // AuditActivateSessionEventType Event for this service operation.
  const activationError = await page.evaluate(async ({
    anonymousTokenType,
    serverUrl,
  }) => {
    const createUaClient = (
      window as typeof window & {
        createUaClient: (url: string) => Promise<any>
      }
    ).createUaClient
    const client = await createUaClient(serverUrl)
    let sessionCreated = false
    try {
      const session = await client.createSession(
        'playwright-event-source',
        3600000,
      )
      sessionCreated = true
      const endpoint = session.ServerEndpoints.find(
        (item: any) =>
          item.SecurityPolicyUri.endsWith('#None') && item.SecurityMode === 1,
      )
      const anonymousPolicy = endpoint?.UserIdentityTokens.find(
        (item: any) => item.TokenType === anonymousTokenType,
      ) ?? {
        PolicyId: 'anonymous',
        TokenType: anonymousTokenType,
        IssuedTokenType: '',
        IssuerEndpointUrl: '',
        SecurityPolicyUri: '',
      }
      await client.activateSession(anonymousPolicy)
      await client.closeSession()
      sessionCreated = false
      await client.close()
      return null
    } catch (error) {
      if (sessionCreated) {
        try {
          await client.closeSession()
        } catch {}
      }
      try {
        await client.close()
      } catch {}
      return error instanceof Error ? error.message : String(error)
    }
  }, {
    anonymousTokenType: UserTokenType.Anonymous,
    serverUrl: config.opcuaServerUrl,
  })
  expect(activationError).toBeNull()

  // The Event is decoded into a row and remains available for inspection.
  const eventRow = eventsView.locator('tbody tr', {
    hasText: 'Session activated',
  }).first()
  await expect(eventRow).toBeVisible({ timeout: 15000 })
  await expect(eventRow).toContainText('i=2075')
  await eventRow.click()
  await expect(
    eventsView.getByRole('heading', { name: 'Event details' }),
  ).toBeVisible()

  // Stop listening so the shared test server has no pending event Publish when
  // this serial workflow gives way to the data-change subscription workflow.
  await eventsView
    .getByRole('button', { name: 'Stop listening to Server' })
    .click()
  await expect(eventsView.getByText('None', { exact: true })).toBeVisible({
    timeout: 15000,
  })
  await expect(eventsView.getByText('Publish idle')).toBeVisible()
})

test('creates a subscription and observes the server current time', async ({
  page,
}) => {
  // Connect a session to the local OPC UA server used by the browser test harness.
  await page.goto('/')
  await connectToTestServer(page)

  // Create one classic subscription from the subscriptions view.
  await page.getByRole('button', { name: 'Subscriptions' }).click()
  await page.getByRole('button', { name: 'Create Subscription' }).click()

  await expect(page.getByText('1 total')).toBeVisible()
  await expect(
    page.locator('.subscriptions-view').getByText('Publish active'),
  ).toBeVisible()
  await expect(page.locator('.subscription-list-item.selected')).toContainText(
    'Subscription',
  )

  // Collapse and reopen the selected subscription, then modify its parameters.
  await page.getByRole('button', { name: /^Collapse subscription / }).click()
  await expect(page.getByRole('button', { name: 'Apply Changes' })).toBeHidden()
  await page.getByRole('button', { name: /^Expand subscription / }).click()
  await page.getByLabel('Publishing (ms)').fill('300')
  await page.getByRole('button', { name: 'Apply Changes' }).click()

  await expect(page.locator('.subscription-list-item.selected')).toContainText(
    '300 ms',
  )

  // Monitor ServerStatus.CurrentTime by its namespace-zero NodeId.
  await page.getByRole('button', { name: 'Add Monitored Item' }).click()

  const observedValue = page.locator('.observed-value')
  await expect(page.getByText('1 monitored')).toBeVisible()
  await expect(observedValue).not.toHaveText('Waiting for data', {
    timeout: 15000,
  })

  // Delete the monitored item and its owning subscription.
  await page
    .getByRole('button', { name: 'Delete monitored item i=2258' })
    .click()

  await expect(page.getByText('0 monitored')).toBeVisible()

  await page.getByRole('button', { name: /^Delete subscription / }).click()

  await expect(page.getByText('0 total')).toBeVisible()
})

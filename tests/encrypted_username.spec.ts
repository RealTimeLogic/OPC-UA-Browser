import { test, expect } from '@playwright/test'
const config = require('../test-config')

// Both endpoints must use the demo's explicit encrypted username-token policy.
for (const policy of ['None, None', 'Basic256Sha256, SignAndEncrypt']) {
  test(`username login rejects a bad password and recovers on ${policy}`, async ({ page }) => {
    await page.goto('/')
    await page.locator('header').getByRole('button', { name: 'Connect', exact: true }).click()
    await page.locator('.modal-body input[type="text"]').fill(config.opcuaServerUrl)
    await page.locator('.modal-body').getByRole('button', { name: 'Connect', exact: true }).click()

    const endpointSelect = page.locator('.modal-body select').first()
    await expect(endpointSelect).toBeVisible({ timeout: 15000 })
    await endpointSelect.selectOption({ label: `${policy}, ${config.opcuaServerUrl}` })
    await page.locator('.modal-body select').nth(1).selectOption('Username')
    await page.locator('.modal-body input[type="text"]').nth(1).fill('admin')
    await page.locator('.modal-body input[type="password"]').fill('incorrect-password')
    await page.locator('.modal-body').getByRole('button', { name: 'Login', exact: true }).click()
    await expect(page.locator('.modal-body .alert-danger')).toHaveText(
      'BadUserAccessDenied (0x801f0000)', { timeout: 15000 },
    )
    await expect(page.locator('header').getByRole('button', { name: 'Disconnect', exact: true })).toBeHidden()

    // Retry in the same dialog, then read a value through the real gateway.
    await page.locator('.modal-body input[type="password"]').fill('12345')
    await page.locator('.modal-body').getByRole('button', { name: 'Login', exact: true }).click()
    await expect(page.locator('.modal-title')).toBeHidden({ timeout: 15000 })
    const tree = page.getByRole('tree', { name: 'OPC UA address space' })
    await tree.getByRole('button', { name: 'Expand Objects' }).click()
    await tree.getByRole('button', { name: 'Expand Variables' }).click()
    await tree.getByText('Double', { exact: true }).click()
    await expect(page.getByText('1000000.000001', { exact: true })).toBeVisible()
    await page.locator('header').getByRole('button', { name: 'Disconnect', exact: true }).click()
    await expect(page.locator('header').getByRole('button', { name: 'Connect', exact: true })).toBeVisible()
  })
}

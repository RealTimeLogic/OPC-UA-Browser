import { test, expect } from '@playwright/test';
const config = require('../test-config');

test('connection dialog flow', async ({ page }) => {
  // 1. Navigate to home page
  await page.goto('/');

  // 2. Click the Connect button in the header to open the dialog
  const headerConnectBtn = page.locator('header button', { hasText: 'Connect' });
  await expect(headerConnectBtn).toBeVisible();
  await headerConnectBtn.click();

  // 3. Verify Connection parameters dialog is visible
  const modalTitle = page.locator('.modal-title');
  await expect(modalTitle).toHaveText('Connection parameters');

  // 4. Fill in the Server URL from config
  const serverUrlInput = page.locator('.modal-body input[type="text"]');
  await expect(serverUrlInput).toBeVisible();
  await serverUrlInput.fill(config.opcuaServerUrl);

  // 5. Click the Connect button inside the dialog
  const dialogConnectBtn = page.locator('.modal-body button', { hasText: 'Connect' });
  await dialogConnectBtn.click();

  // 6. Verify transition to step 2: the Endpoint URL field should become visible
  const endpointLabel = page.locator('.modal-body label', { hasText: 'Endpoint / Security Policy' });
  const connectionError = page.locator('.modal-body .alert-danger');

  // Report the connection error instead of timing out waiting for the next step.
  await expect(endpointLabel.or(connectionError)).toBeVisible({ timeout: 15000 });
  if (await connectionError.isVisible()) {
    throw new Error(await connectionError.innerText());
  }

  // 7. Verify the dropdown displays the endpoint options
  const endpointSelect = page.locator('.modal-body select').first();
  const loginBtn = page.locator('.modal-body button', { hasText: 'Login' });
  await expect(endpointSelect).toBeVisible();
  await expect(loginBtn).toBeDisabled();
  await endpointSelect.selectOption({ label: `None, None, ${config.opcuaServerUrl}` });
  await expect(loginBtn).toBeEnabled();

  // 8. Capture console logs during login
  const consoleErrors: string[] = [];
  page.on('console', msg => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      consoleErrors.push(`[Console ${msg.type()}] ${msg.text()}`);
    }
  });

  // 9. Click the Login button
  await expect(loginBtn).toBeVisible();
  await loginBtn.click();

  // 10. Wait for either the dialog to close or an error banner to appear
  const errorBanner = page.locator('.modal-body .alert-danger');
  
  // Wait up to 5 seconds for dialog close or error banner
  await Promise.race([
    page.waitForSelector('.modal-title', { state: 'detached', timeout: 5000 }),
    page.waitForSelector('.modal-body .alert-danger', { state: 'visible', timeout: 5000 })
  ]).catch(() => {});

  if (await errorBanner.isVisible()) {
    const errorText = await errorBanner.innerText();
    console.error('Login Failed with error banner:', errorText);
    console.log('Captured Console logs during login:\n', consoleErrors.join('\n'));
    expect(errorText).toBeNull(); // Force failure with the error text
  }
});

test('secure connection uses the browser application certificate', async ({ page }) => {
  await page.goto('/');
  await page.locator('header button', { hasText: 'Connect' }).click();
  await page.locator('.modal-body input[type="text"]').fill(config.opcuaServerUrl);
  await page.locator('.modal-body button', { hasText: 'Connect' }).click();

  const endpointSelect = page.locator('.modal-body select').first();
  const connectionError = page.locator('.modal-body .alert-danger');
  await expect(endpointSelect.or(connectionError)).toBeVisible({ timeout: 15000 });
  if (await connectionError.isVisible()) throw new Error(await connectionError.innerText());

  await endpointSelect.selectOption({
    label: `Basic256Sha256, SignAndEncrypt, ${config.opcuaServerUrl}`
  });
  await expect(page.getByText('Application Certificate')).toBeVisible();
  await expect(page.locator('.modal-body input[type="file"]')).toHaveCount(0);

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download certificate' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('opcua-browser-client.der');

  const storedIdentity = await page.evaluate(() => localStorage.getItem('opcua.client.identity.v1'));
  expect(storedIdentity).not.toBeNull();

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Regenerate' }).click();
  await expect(page.getByText(/^New certificate generated:/)).toBeVisible();
  const regeneratedIdentity = await page.evaluate(() => localStorage.getItem('opcua.client.identity.v1'));
  expect(regeneratedIdentity).not.toBe(storedIdentity);

  await page.locator('.modal-body button', { hasText: 'Login' }).click();
  await expect(page.locator('.modal-title')).toBeHidden({ timeout: 15000 });
});

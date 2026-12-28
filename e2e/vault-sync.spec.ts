import { expect, test, openDashboard } from './fixtures/extension';
import {
  buildSyncVaultForTargetBytes,
  buildSyncVaultPayload,
  cardForTitleInPanel,
  clickSettingsSwitch,
  createTabPage,
  expandSettingsSection,
  getDownload,
  getSyncVaultStats,
  hoverCardAction,
  hoverCardActionInPanel,
  makeRandomVaultTabs,
  makeVaultTab,
  openSettings,
  openTransferDialog,
  readLocalStorage,
  readSyncSettings,
  readSyncStorage,
  rightClickCardAction,
  routeHtmlPage,
  saveLiveTabToVault,
  seedLocalVault,
  seedSyncVault,
  selectSettingsTab,
  waitForTab,
  waitForTitle,
} from './helpers';

test.describe('Vault sync, quota, and frozen state', () => {
  test('70 small vault save uses sync storage', async ({ serviceWorker, context, extensionId }) => {
    const dashboard = await openDashboard(context, extensionId);
    try {
      await createTabPage(context, 'E2E Sync Small');
      await waitForTitle(dashboard, 'E2E Sync Small');
      await saveLiveTabToVault(dashboard, 'E2E Sync Small');

      await expect.poll(async () => {
        const meta = await readSyncStorage<{ version?: number }>(serviceWorker, 'vault_meta');
        return meta?.version ?? null;
      }, { timeout: 12_000 }).toBe(3);

      const meta = await readSyncStorage<{ chunkCount?: number; chunkKeys?: string[] }>(serviceWorker, 'vault_meta');
      expect(meta?.chunkCount).toBeGreaterThan(0);
      expect(meta?.chunkKeys).toHaveLength(meta?.chunkCount ?? -1);

      const stats = await getSyncVaultStats(serviceWorker);
      expect(stats.syncEnabled).toBe(true);
      expect(stats.vaultBytes).toBeGreaterThan(0);
      expect(stats.percent).toBeLessThan(80);

      const local = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
      expect(local?.some((item) => item.title === 'E2E Sync Small')).toBe(true);
      await expect(dashboard.getByText(/Vault too large for sync/)).toHaveCount(0);
      await expect(dashboard.getByText(/Vault sync storage/)).toHaveCount(0);

      await dashboard.reload();
      await expect(dashboard.getByText('E2E Sync Small', { exact: true })).toHaveCount(2, { timeout: 10_000 });
    } finally {
      await dashboard.close();
    }
  });

  test('71 compressed sync vault stays in sync storage', async ({ serviceWorker, context, extensionId }) => {
    const tabs = Array.from({ length: 160 }, (_, index) => makeVaultTab(
      `vault-compress-${index}`,
      `Compressed Tab ${index}`,
      `https://same-domain.test/page/${index}/${'segment-'.repeat(6)}`
    ));
    await seedLocalVault(serviceWorker, tabs, { vaultSyncEnabled: true });
    const dashboard = await openDashboard(context, extensionId);
    try {
      await waitForTitle(dashboard, 'Compressed Tab 0');
      await createTabPage(context, 'E2E Compressed Save');
      await waitForTitle(dashboard, 'E2E Compressed Save');
      await saveLiveTabToVault(dashboard, 'E2E Compressed Save');

      await expect.poll(async () => {
        const meta = await readSyncStorage<{ domainDedup?: boolean; minified?: boolean }>(serviceWorker, 'vault_meta');
        return Boolean(meta?.domainDedup && meta?.minified);
      }, { timeout: 12_000 }).toBe(true);

      const meta = await readSyncStorage<{ compressed?: boolean; minified?: boolean; domainDedup?: boolean }>(
        serviceWorker,
        'vault_meta'
      );
      expect(meta?.compressed).toBe(true);

      const local = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
      expect(local?.some((item) => item.title === 'E2E Compressed Save')).toBe(true);
      const settings = await readSyncSettings(serviceWorker);
      expect(settings.vaultSyncEnabled).not.toBe(false);
      const stats = await getSyncVaultStats(serviceWorker);
      expect(stats.syncEnabled).toBe(true);
      await expect(dashboard.getByText(/Sync disabled - using local storage/)).toHaveCount(0);
    } finally {
      await dashboard.close();
    }
  });

  test('72 oversized vault falls back to local storage with a banner', async ({ serviceWorker, context, extensionId }) => {
    let fallbackTabs = makeRandomVaultTabs(1000, 160);
    let payload = buildSyncVaultPayload(fallbackTabs);
    while (payload.bytes < 160_000 && fallbackTabs.length < 3000) {
      fallbackTabs = makeRandomVaultTabs(fallbackTabs.length + 300, 160);
      payload = buildSyncVaultPayload(fallbackTabs);
    }
    expect(payload.bytes).toBeGreaterThan(150_000);

    await seedLocalVault(serviceWorker, fallbackTabs, { vaultSyncEnabled: true });
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText(/^Quota Tab 0 /).first()).toBeVisible({ timeout: 15_000 });
      await createTabPage(context, 'E2E Too Large');
      await waitForTitle(dashboard, 'E2E Too Large');
      await saveLiveTabToVault(dashboard, 'E2E Too Large');

      await expect(dashboard.getByText(/Vault too large for sync\. Using local storage\./)).toBeVisible({ timeout: 15_000 });
      await expect.poll(async () => {
        const settings = await readSyncSettings(serviceWorker);
        return settings.vaultSyncEnabled;
      }, { timeout: 12_000 }).toBe(false);

      expect(await readSyncStorage(serviceWorker, 'vault_meta')).toBeUndefined();
      await expect.poll(async () => {
        const local = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
        return local?.some((item) => item.title === 'E2E Too Large') ?? false;
      }).toBe(true);
    } finally {
      await dashboard.close();
    }
  });

  test('73 warning quota banner shows computed percentage and warning styling', async ({ serviceWorker, context, extensionId }) => {
    const payload = buildSyncVaultForTargetBytes(86_000);
    await seedSyncVault(serviceWorker, payload);
    const stats = await getSyncVaultStats(serviceWorker);
    expect(stats.percent).toBeGreaterThanOrEqual(80);
    expect(stats.percent).toBeLessThan(90);

    const dashboard = await openDashboard(context, extensionId);
    try {
      const text = `Vault sync storage: ${stats.percent}% used`;
      const banner = dashboard.getByText(text, { exact: true });
      await expect(banner).toBeVisible({ timeout: 12_000 });
      const bannerClass = await banner.evaluate((el) => el.parentElement?.parentElement?.className ?? '');
      expect(bannerClass).toContain('bg-yellow-500/20');
    } finally {
      await dashboard.close();
    }
  });

  test('74 critical quota banner shows computed percentage and critical styling', async ({ serviceWorker, context, extensionId }) => {
    const payload = buildSyncVaultForTargetBytes(93_000);
    await seedSyncVault(serviceWorker, payload);
    const stats = await getSyncVaultStats(serviceWorker);
    expect(stats.percent).toBeGreaterThanOrEqual(90);

    const dashboard = await openDashboard(context, extensionId);
    try {
      const text = `Vault sync storage critical: ${stats.percent}% used`;
      const banner = dashboard.getByText(text, { exact: true });
      await expect(banner).toBeVisible({ timeout: 12_000 });
      const bannerClass = await banner.evaluate((el) => el.parentElement?.parentElement?.className ?? '');
      expect(bannerClass).toContain('bg-gx-red/20');
    } finally {
      await dashboard.close();
    }
  });

  test('75 sync toggle persists off and on across reloads', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultTab('vault-toggle-1', 'E2E Sync Toggle Item', 'https://sync-toggle.test/'),
    ], { vaultSyncEnabled: false });
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText('E2E Sync Toggle Item', { exact: true })).toBeVisible();
      await openSettings(dashboard);
      await selectSettingsTab(dashboard, 'Vault');
      await expandSettingsSection(dashboard, 'Cloud Sync');

      const syncSwitch = dashboard.getByRole('switch', { name: 'Sync Vault Across Devices', exact: true });
      await expect(syncSwitch).toHaveAttribute('aria-checked', 'false');

      await syncSwitch.click();
      await expect(syncSwitch).toHaveAttribute('aria-checked', 'true');
      await expect.poll(async () => (await readSyncSettings(serviceWorker)).vaultSyncEnabled, { timeout: 12_000 }).toBe(true);

      await dashboard.reload();
      await expect(dashboard.getByText('E2E Sync Toggle Item', { exact: true })).toBeVisible();
      await openSettings(dashboard);
      await selectSettingsTab(dashboard, 'Vault');
      await expandSettingsSection(dashboard, 'Cloud Sync');
      await expect(dashboard.getByRole('switch', { name: 'Sync Vault Across Devices', exact: true })).toHaveAttribute('aria-checked', 'true');

      await dashboard.getByRole('switch', { name: 'Sync Vault Across Devices', exact: true }).click();
      await expect.poll(async () => (await readSyncSettings(serviceWorker)).vaultSyncEnabled, { timeout: 12_000 }).toBe(false);
      await expect.poll(async () => await readSyncStorage(serviceWorker, 'vault_meta'), { timeout: 12_000 }).toBeUndefined();

      await dashboard.reload();
      await expect(dashboard.getByText('E2E Sync Toggle Item', { exact: true })).toBeVisible();
      await openSettings(dashboard);
      await selectSettingsTab(dashboard, 'Vault');
      await expandSettingsSection(dashboard, 'Cloud Sync');
      await expect(dashboard.getByRole('switch', { name: 'Sync Vault Across Devices', exact: true })).toHaveAttribute('aria-checked', 'false');
    } finally {
      await dashboard.close();
    }
  });

  test('76 transfer export/import file round trip preserves frozen vault tab URL', async ({ serviceWorker, context, extensionId }) => {
    const url = 'https://frozen-transfer.test/';
    await routeHtmlPage(context, url, 'Frozen Transfer Page');
    await seedLocalVault(serviceWorker, [
      makeVaultTab('vault-frozen-transfer', 'E2E Frozen Transfer', url, { wasFrozen: true }),
    ], { restoreFrozenState: true, showFrozenIndicators: true, vaultSyncEnabled: false });
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText('E2E Frozen Transfer', { exact: true })).toBeVisible();
      await openTransferDialog(dashboard);
      await dashboard.getByRole('button', { name: /^Vault \d/ }).click();
      const download = await getDownload(dashboard, async () => {
        await dashboard.getByRole('button', { name: /Download file/ }).click();
      });
      expect(download.filename).toMatch(/^vault-\d{4}-\d{2}-\d{2}\.tabmanager\.json$/);
      expect(download.path).not.toBeNull();
      const parsed = JSON.parse(download.content) as {
        vault?: { items?: Array<{ title?: string; url?: string; discarded?: boolean }> };
      };
      expect(parsed.vault?.items?.[0]).toMatchObject({
        title: 'E2E Frozen Transfer',
        url,
        discarded: true,
      });

      await dashboard.getByRole('tab', { name: 'Import' }).click();
      await dashboard.getByLabel('Choose a Tab Manager export file').setInputFiles(download.path ?? '');
      await expect(dashboard.getByRole('radio', { name: /Add to current window/ })).toBeVisible({ timeout: 10_000 });
      await dashboard.locator('input[name="transfer-import-destination"][value="current-window"]').check();
      await dashboard.getByRole('button', { name: 'Add to current window' }).click();
      await expect(dashboard.getByText('Import complete')).toBeVisible({ timeout: 10_000 });

      const importedTab = await waitForTab(serviceWorker, (tab) => tab.url === url, 'imported frozen tab not found');
      await expect.poll(async () => {
        const tabs = await serviceWorker.evaluate(async () => chrome.tabs.query({}));
        return tabs.find((tab) => tab.id === importedTab.id)?.discarded ?? false;
      }, { timeout: 15_000 }).toBe(true);
      const tabs = await serviceWorker.evaluate(async () => chrome.tabs.query({}));
      const current = tabs.find((tab) => tab.id === importedTab.id);
      expect(current?.url).toBe(url);
      expect(current?.url).not.toBe('about:blank');
    } finally {
      await dashboard.close();
    }
  });

  test('77 freezing a live tab and restoring its vault copy keeps the URL and frozen state', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [], {
      restoreFrozenState: true,
      showFrozenIndicators: true,
      vaultSyncEnabled: false,
    });
    const dashboard = await openDashboard(context, extensionId);
    try {
      const targetPage = await createTabPage(context, 'E2E Freeze Save');
      const targetUrl = targetPage.url();
      await createTabPage(context, 'E2E Freeze Sink');
      await waitForTitle(dashboard, 'E2E Freeze Save');
      await waitForTitle(dashboard, 'E2E Freeze Sink');

      await rightClickCardAction(dashboard, 'E2E Freeze Save', 'FREEZE');
      await expect.poll(async () => {
        const tabs = await serviceWorker.evaluate(async () => chrome.tabs.query({}));
        return tabs.find((tab) => tab.title === 'E2E Freeze Save')?.discarded ?? false;
      }, { timeout: 10_000 }).toBe(true);
      const tabsBeforeSave = await serviceWorker.evaluate(async () => chrome.tabs.query({}));
      const originalTab = tabsBeforeSave.find((tab) => tab.title === 'E2E Freeze Save');
      expect(originalTab?.id).toBeDefined();

      await saveLiveTabToVault(dashboard, 'E2E Freeze Save');
      await expect.poll(async () => {
        const local = await readLocalStorage<Array<{ title?: string; wasFrozen?: boolean }>>(serviceWorker, 'vault_local');
        return local?.some((item) => item.title === 'E2E Freeze Save' && item.wasFrozen === true) ?? false;
      }, { timeout: 10_000 }).toBe(true);

      const vaultCard = cardForTitleInPanel(dashboard, '#vault-dropzone', 'E2E Freeze Save');
      await expect(vaultCard.getByRole('img', { name: 'Frozen tab' })).toBeVisible();
      await hoverCardActionInPanel(dashboard, '#vault-dropzone', 'E2E Freeze Save', 'Open in Window');

      const restoredTab = await waitForTab(serviceWorker, (tab) =>
        tab.url === targetUrl && tab.id !== originalTab?.id,
      'restored frozen tab not found');
      await expect.poll(async () => {
        const tabs = await serviceWorker.evaluate(async () => chrome.tabs.query({}));
        const current = tabs.find((tab) => tab.id === restoredTab.id);
        return Boolean(current && current.discarded === true && current.url === targetUrl);
      }, { timeout: 15_000 }).toBe(true);
      const finalTabs = await serviceWorker.evaluate(async () => chrome.tabs.query({}));
      const restored = finalTabs.find((tab) => tab.id === restoredTab.id);
      expect(restored?.url).toBe(targetUrl);
      expect(restored?.url).not.toBe('about:blank');
    } finally {
      await dashboard.close();
    }
  });

  test('78 turning off Show Frozen Status hides snowflakes immediately', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultTab('vault-frozen-hide', 'E2E Snowflake Hide', 'https://snowflake-hide.test/', { wasFrozen: true }),
    ], { restoreFrozenState: true, showFrozenIndicators: true, vaultSyncEnabled: false });
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText('E2E Snowflake Hide', { exact: true })).toBeVisible();
      await expect(dashboard.getByRole('img', { name: 'Frozen tab' })).toHaveCount(1);
      await openSettings(dashboard);
      await selectSettingsTab(dashboard, 'Indicators');
      await expandSettingsSection(dashboard, 'Frozen Tabs');
      const frozenSwitch = dashboard.getByRole('switch', { name: 'Show Frozen Status', exact: true });
      await expect(frozenSwitch).toHaveAttribute('aria-checked', 'true');
      await frozenSwitch.click();
      await expect(dashboard.getByRole('img', { name: 'Frozen tab' })).toHaveCount(0);
      await expect.poll(async () => (await readSyncSettings(serviceWorker)).showFrozenIndicators, { timeout: 12_000 }).toBe(false);
    } finally {
      await dashboard.close();
    }
  });

  test('79 turning off Keep Frozen State confirms, traps focus, cancels, and clears state', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultTab('vault-frozen-confirm', 'E2E Frozen Confirm', 'https://frozen-confirm.test/', { wasFrozen: true }),
    ], { restoreFrozenState: true, showFrozenIndicators: true, vaultSyncEnabled: false });
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText('E2E Frozen Confirm', { exact: true })).toBeVisible();
      await expect(dashboard.getByRole('img', { name: 'Frozen tab' })).toHaveCount(1);
      await openSettings(dashboard);
      await selectSettingsTab(dashboard, 'Vault');
      await expandSettingsSection(dashboard, 'Restoration');

      const frozenSwitch = dashboard.getByRole('switch', { name: 'Keep Frozen State in Vault', exact: true });
      await expect(frozenSwitch).toHaveAttribute('aria-checked', 'true');
      await frozenSwitch.click();

      const dialog = dashboard.getByRole('dialog', { name: 'Turn off Keep Frozen State in Vault?' });
      await expect(dialog).toBeVisible();
      const cancelButton = dashboard.getByRole('button', { name: 'Cancel', exact: true });
      const confirmButton = dashboard.getByRole('button', { name: 'Turn Off and Remove', exact: true });
      await expect(cancelButton).toBeFocused();
      await dashboard.keyboard.press('Tab');
      await expect(confirmButton).toBeFocused();
      await dashboard.keyboard.press('Tab');
      await expect(cancelButton).toBeFocused();
      await dashboard.keyboard.press('Shift+Tab');
      await expect(confirmButton).toBeFocused();

      await cancelButton.click();
      await expect(dialog).toHaveCount(0);
      await expect(frozenSwitch).toHaveAttribute('aria-checked', 'true');
      const localAfterCancel = await readLocalStorage<Array<{ wasFrozen?: boolean }>>(serviceWorker, 'vault_local');
      expect(localAfterCancel?.[0]?.wasFrozen).toBe(true);
      await expect(dashboard.getByRole('img', { name: 'Frozen tab' })).toHaveCount(1);

      await frozenSwitch.click();
      await expect(dialog).toBeVisible();
      await confirmButton.click();
      await expect(dialog).toHaveCount(0);
      await expect(frozenSwitch).toHaveAttribute('aria-checked', 'false');
      await expect(dashboard.getByRole('img', { name: 'Frozen tab' })).toHaveCount(0);
      await expect.poll(async () => {
        const local = await readLocalStorage<Array<{ wasFrozen?: boolean }>>(serviceWorker, 'vault_local');
        return local?.[0]?.wasFrozen;
      }).toBeUndefined();
      await expect.poll(async () => (await readSyncSettings(serviceWorker)).restoreFrozenState, { timeout: 12_000 }).toBe(false);
    } finally {
      await dashboard.close();
    }
  });

  test('80 keeping frozen state off omits vault snowflakes and the FREEZE menu item', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [], {
      restoreFrozenState: false,
      showFrozenIndicators: true,
      vaultSyncEnabled: false,
    });
    const dashboard = await openDashboard(context, extensionId);
    try {
      await createTabPage(context, 'E2E No Frozen Save');
      await createTabPage(context, 'E2E No Frozen Sink');
      await waitForTitle(dashboard, 'E2E No Frozen Save');
      await waitForTitle(dashboard, 'E2E No Frozen Sink');

      await rightClickCardAction(dashboard, 'E2E No Frozen Save', 'FREEZE');
      await expect.poll(async () => {
        const tabs = await serviceWorker.evaluate(async () => chrome.tabs.query({}));
        return tabs.find((tab) => tab.title === 'E2E No Frozen Save')?.discarded ?? false;
      }, { timeout: 10_000 }).toBe(true);

      await saveLiveTabToVault(dashboard, 'E2E No Frozen Save');
      await expect.poll(async () => {
        const local = await readLocalStorage<Array<{ title?: string; wasFrozen?: boolean }>>(serviceWorker, 'vault_local');
        return local?.some((item) => item.title === 'E2E No Frozen Save') ?? false;
      }, { timeout: 10_000 }).toBe(true);
      const local = await readLocalStorage<Array<{ title?: string; wasFrozen?: boolean }>>(serviceWorker, 'vault_local');
      const savedItem = local?.find((item) => item.title === 'E2E No Frozen Save');
      expect(savedItem?.wasFrozen).toBeUndefined();

      const vaultCard = cardForTitleInPanel(dashboard, '#vault-dropzone', 'E2E No Frozen Save');
      await expect(vaultCard.getByRole('img', { name: 'Frozen tab' })).toHaveCount(0);

      await dashboard.locator('#vault-dropzone').getByText('E2E No Frozen Save', { exact: true }).first().click({ button: 'right' });
      await expect(dashboard.getByRole('button', { name: 'OPEN IN WINDOW', exact: true })).toBeVisible();
      expect(await dashboard.getByRole('button', { name: /^(UN)?FREEZE$/ }).count()).toBe(0);
      await dashboard.keyboard.press('Escape');
    } finally {
      await dashboard.close();
    }
  });
});

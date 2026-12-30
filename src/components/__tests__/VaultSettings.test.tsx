import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import React from 'react';

import {
  VaultSettings,
  VaultContextMenuSettings,
  VaultRestorationSettings,
  SETTING_SECTIONS,
} from '../VaultSettings';
import { defaultAppearanceSettings } from '../../store/utils';
import type { VaultQuotaInfo } from '../../types/index';

vi.mock('../ui/CollapsibleSection', () => ({
  CollapsibleSection: ({ id, isExpanded, children }: { id: string; isExpanded: boolean; children: React.ReactNode }) => (
    <section data-testid={id}>{isExpanded && children}</section>
  ),
}));

vi.mock('../ui/Toggle', () => ({
  Toggle: ({ checked, onChange, label, description }: { checked?: boolean; onChange: (value: boolean) => void; label: string; description?: React.ReactNode }) => (
    <button aria-label={label} aria-pressed={!!checked} onClick={() => onChange(!checked)}>
      {label}
      {description && <span>{description}</span>}
    </button>
  ),
}));

const quota: VaultQuotaInfo = {
  used: 50 * 1024,
  total: 100 * 1024,
  available: 50 * 1024,
  percentage: 0.5,
  warningLevel: 'none',
};

const enabledSettings = { ...defaultAppearanceSettings, vaultSyncEnabled: true };

describe('VaultSettings', () => {
  const setAppearanceSettings = vi.fn();
  const setVaultSyncEnabled = vi.fn();
  const toggleSection = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exports the vault settings sections', () => {
    expect(SETTING_SECTIONS.map((section) => section.id)).toEqual([
      'vault-sync',
      'vault-restoration',
      'vault-context-menu',
    ]);
  });

  it('hides content when collapsed', () => {
    render(
      <VaultSettings
        appearanceSettings={enabledSettings}
        setAppearanceSettings={setAppearanceSettings}
        setVaultSyncEnabled={setVaultSyncEnabled}
        vaultQuota={quota}
        expandedSections={new Set()}
        toggleSection={toggleSection}
      />
    );
    expect(screen.queryByRole('button', { name: 'Sync Vault Across Devices' })).not.toBeInTheDocument();
  });

  it('toggles vault sync', async () => {
    setVaultSyncEnabled.mockResolvedValue({ success: true });
    render(
      <VaultSettings
        appearanceSettings={enabledSettings}
        setAppearanceSettings={setAppearanceSettings}
        setVaultSyncEnabled={setVaultSyncEnabled}
        vaultQuota={quota}
        expandedSections={new Set(['vault-sync'])}
        toggleSection={toggleSection}
      />
    );

    const toggle = screen.getByRole('button', { name: 'Sync Vault Across Devices' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(toggle);
    expect(setVaultSyncEnabled).toHaveBeenCalledWith(false);
    expect(setAppearanceSettings).not.toHaveBeenCalled();
  });

  it('reverts sync setting when toggle fails', async () => {
    setVaultSyncEnabled.mockRejectedValue(new Error('quota'));
    render(
      <VaultSettings
        appearanceSettings={enabledSettings}
        setAppearanceSettings={setAppearanceSettings}
        setVaultSyncEnabled={setVaultSyncEnabled}
        vaultQuota={quota}
        expandedSections={new Set(['vault-sync'])}
        toggleSection={toggleSection}
      />
    );

    await userEvent.click(screen.getByRole('button', { name: 'Sync Vault Across Devices' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ vaultSyncEnabled: true });
  });

  it('shows storage usage and quota limit', () => {
    render(
      <VaultSettings
        appearanceSettings={enabledSettings}
        setAppearanceSettings={setAppearanceSettings}
        setVaultSyncEnabled={setVaultSyncEnabled}
        vaultQuota={{ ...quota, warningLevel: 'critical', percentage: 0.95 }}
        expandedSections={new Set(['vault-sync'])}
        toggleSection={toggleSection}
      />
    );

    expect(screen.getByText(/50\.0 KB \/ 100 KB/)).toBeInTheDocument();
    expect(screen.getByText(/95% used/)).toBeInTheDocument();
    expect(screen.getByText('Critical')).toBeInTheDocument();
  });

  it('shows local-only description when sync is off', () => {
    render(
      <VaultSettings
        appearanceSettings={{ ...enabledSettings, vaultSyncEnabled: false }}
        setAppearanceSettings={setAppearanceSettings}
        setVaultSyncEnabled={setVaultSyncEnabled}
        vaultQuota={quota}
        expandedSections={new Set(['vault-sync'])}
        toggleSection={toggleSection}
      />
    );

    expect(screen.getByText(/Vault stored locally only/)).toBeInTheDocument();
  });

  it('highlights the storage display wrapper and scrolls into view', () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(
      <VaultSettings
        appearanceSettings={enabledSettings}
        setAppearanceSettings={setAppearanceSettings}
        setVaultSyncEnabled={setVaultSyncEnabled}
        vaultQuota={quota}
        expandedSections={new Set(['vault-sync'])}
        toggleSection={toggleSection}
        highlightedControl={{ sectionId: 'vault-sync', controlId: 'vault-storage' }}
      />
    );

    expect(document.getElementById('vault-storage')).toHaveClass('ring-2');
    expect(document.getElementById('vault-sync-toggle')).not.toHaveClass('ring-2');
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });
});

describe('VaultContextMenuSettings', () => {
  it('toggles context menu settings', async () => {
    const setAppearanceSettings = vi.fn();
    render(
      <VaultContextMenuSettings
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={setAppearanceSettings}
        expandedSections={new Set(['vault-context-menu'])}
        toggleSection={vi.fn()}
      />
    );

    await userEvent.click(screen.getByRole('button', { name: 'Save Link to Vault' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ contextMenuSaveLink: false });
  });

  it('highlights the targeted context menu wrapper', () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(
      <VaultContextMenuSettings
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={vi.fn()}
        expandedSections={new Set(['vault-context-menu'])}
        toggleSection={vi.fn()}
        highlightedControl={{ sectionId: 'vault-context-menu', controlId: 'context-menu-unsave-link' }}
      />
    );

    expect(document.getElementById('context-menu-unsave-link')).toHaveClass('ring-2');
    expect(document.getElementById('context-menu-save-link')).not.toHaveClass('ring-2');
  });
});

describe('VaultRestorationSettings', () => {
  it('toggles restoration settings', async () => {
    const setAppearanceSettings = vi.fn();
    render(
      <VaultRestorationSettings
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={setAppearanceSettings}
        expandedSections={new Set(['vault-restoration'])}
        toggleSection={vi.fn()}
      />
    );

    await userEvent.click(screen.getByRole('button', { name: 'Restore Pinned State' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      restorePinnedState: !defaultAppearanceSettings.restorePinnedState,
    });
  });

  it('turns on keeping frozen state without a confirmation', async () => {
    const setAppearanceSettings = vi.fn();
    render(
      <VaultRestorationSettings
        appearanceSettings={{ ...defaultAppearanceSettings, restoreFrozenState: false }}
        setAppearanceSettings={setAppearanceSettings}
        expandedSections={new Set(['vault-restoration'])}
        toggleSection={vi.fn()}
      />
    );

    await userEvent.click(screen.getByRole('button', { name: 'Keep Frozen State in Vault' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ restoreFrozenState: true });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks before turning off keeping frozen state and can be cancelled', async () => {
    const setAppearanceSettings = vi.fn();
    const clearVaultFrozenState = vi.fn().mockResolvedValue(undefined);
    render(
      <VaultRestorationSettings
        appearanceSettings={{ ...defaultAppearanceSettings, restoreFrozenState: true }}
        setAppearanceSettings={setAppearanceSettings}
        clearVaultFrozenState={clearVaultFrozenState}
        expandedSections={new Set(['vault-restoration'])}
        toggleSection={vi.fn()}
      />
    );

    await userEvent.click(screen.getByRole('button', { name: 'Keep Frozen State in Vault' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(setAppearanceSettings).not.toHaveBeenCalled();
    expect(clearVaultFrozenState).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(setAppearanceSettings).not.toHaveBeenCalled();
    expect(clearVaultFrozenState).not.toHaveBeenCalled();
  });

  it('turns off keeping frozen state and removes saved states after confirmation', async () => {
    const setAppearanceSettings = vi.fn();
    const clearVaultFrozenState = vi.fn().mockResolvedValue(undefined);
    render(
      <VaultRestorationSettings
        appearanceSettings={{ ...defaultAppearanceSettings, restoreFrozenState: true }}
        setAppearanceSettings={setAppearanceSettings}
        clearVaultFrozenState={clearVaultFrozenState}
        expandedSections={new Set(['vault-restoration'])}
        toggleSection={vi.fn()}
      />
    );

    await userEvent.click(screen.getByRole('button', { name: 'Keep Frozen State in Vault' }));
    await userEvent.click(screen.getByRole('button', { name: 'Turn Off and Remove' }));

    expect(setAppearanceSettings).toHaveBeenCalledWith({ restoreFrozenState: false });
    expect(clearVaultFrozenState).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('highlights the targeted restoration wrapper', () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(
      <VaultRestorationSettings
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={vi.fn()}
        expandedSections={new Set(['vault-restoration'])}
        toggleSection={vi.fn()}
        highlightedControl={{ sectionId: 'vault-restoration', controlId: 'restore-muted' }}
      />
    );

    expect(document.getElementById('restore-muted')).toHaveClass('ring-2');
    expect(document.getElementById('restore-pinned')).not.toHaveClass('ring-2');
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { Sidebar } from '../Sidebar';
import { useStore } from '../../store/useStore';
import type { AppearanceSettings } from '../../types/index';

vi.mock('../../store/useStore', () => ({
  useStore: vi.fn(),
}));

describe('Sidebar Transfer action', () => {
  const openTransferDialog = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();

    const appearanceSettings: Partial<AppearanceSettings> = {
      theme: 'system',
      uiScale: 1,
      settingsScale: 1,
      tabDensity: 'normal',
      animationIntensity: 'full',
      showFavicons: true,
      showAudioIndicators: 'both',
      showFrozenIndicators: true,
      showActiveIndicator: true,
      showTabCount: true,
      accentColor: 'gx-accent',
      borderRadius: 'medium',
      compactGroupHeaders: false,
      buttonSize: 'medium',
      iconPack: 'gx',
      dragOpacity: 0.5,
      loadingSpinnerStyle: 'pulse',
      menuPosition: 'left',
      vaultSyncEnabled: true,
      faviconSource: 'google',
      faviconFallback: 'duckduckgo',
      faviconSize: '32',
      sortGroupsByCount: true,
      sortVaultGroupsByCount: true,
    };

    const state = {
      isDarkMode: true,
      toggleTheme: vi.fn(),
      showVault: true,
      setShowVault: vi.fn(),
      showAppearancePanel: false,
      setShowAppearancePanel: vi.fn(),
      openTransferDialog,
      appearanceSettings,
      undoStack: [],
      redoStack: [],
      undo: vi.fn(),
      redo: vi.fn(),
    };

    const mockedStore = useStore as unknown as ReturnType<typeof vi.fn>;
    mockedStore.mockImplementation((selector: (value: typeof state) => unknown) => selector(state));
  });

  it('opens the transfer dialog on the export tab', async () => {
    const user = userEvent.setup();
    render(<Sidebar />);

    await user.click(screen.getByRole('button', { name: /transfer/i }));

    expect(openTransferDialog).toHaveBeenCalledWith('export');
  });
});

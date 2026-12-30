import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AppearanceSettingsPanel } from '../AppearanceSettingsPanel';
import { useStore, defaultAppearanceSettings } from '../../store/useStore';
import { logger } from '../../utils/logger';

vi.mock('../../store/useStore', () => ({
    useStore: vi.fn(),
    defaultAppearanceSettings: {
        theme: 'system',
        themeElements: { background: true, panels: true, text: true, borders: true, accent: 'theme' },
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
        dragOpacity: 0.8,
        loadingSpinnerStyle: 'pulse',
        menuPosition: 'left',
        vaultSyncEnabled: true,
        faviconSource: 'google',
        faviconFallback: 'duckduckgo',
        faviconSize: '32',
        sortGroupsByCount: true,
        sortVaultGroupsByCount: true,
        autoPinTabManager: true,
        focusExistingTab: true,
        toolbarClickAction: 'toggle-sidebar',
        sidebarLayoutMode: 'overlay',
        sidebarDockSide: 'left',
        sidebarWidthPx: 300,
        sidebarWidthMaxPct: 40,
        sidebarToggleHotkey: { code: 'Space', ctrl: true, meta: true, alt: false, shift: true },
        managerPageHotkey: { code: 'KeyM', ctrl: false, meta: false, alt: true, shift: true },
        hotkeyDefaultsVersion: 1,
        debugMode: false,
    }
}));


type MockFn = ReturnType<typeof vi.fn>;
function asMock<T>(fn: T): MockFn {
    return fn as unknown as MockFn;
}

describe('AppearanceSettingsPanel', () => {
    const mockSetAppearanceSettings = vi.fn();
    const mockSetSettingsPanelWidth = vi.fn();
    const mockOnClose = vi.fn();
    const mockSetVaultSyncEnabled = vi.fn();
    const mockShowHistoryToast = vi.fn();
    let appearanceState: typeof defaultAppearanceSettings;

    beforeEach(() => {
        vi.clearAllMocks();
        Element.prototype.scrollIntoView = vi.fn();
        appearanceState = defaultAppearanceSettings;
        mockSetVaultSyncEnabled.mockReset().mockResolvedValue({ success: true });
        asMock(useStore).mockImplementation((selector: any) => {
            const state = {
                appearanceSettings: appearanceState,
                setAppearanceSettings: mockSetAppearanceSettings,
                vaultQuota: { used: 0, total: 100 },
                setVaultSyncEnabled: mockSetVaultSyncEnabled,
                settingsPanelWidth: 400,
                setSettingsPanelWidth: mockSetSettingsPanelWidth,
                showHistoryToast: mockShowHistoryToast,
            };
            return selector(state);
        });
    });

    it('should render when open', () => {
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);
        expect(screen.getByPlaceholderText(/search settings/i)).toBeTruthy();
        expect(screen.getByText(/appearance/i)).toBeTruthy();
    });

    it('should not render when closed', () => {
        const { container } = render(<AppearanceSettingsPanel isOpen={false} onClose={mockOnClose} />);
        expect(container.firstChild).toBeNull();
    });

    it('should switch tabs', () => {
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        const layoutBtn = screen.getByRole('button', { name: /layout/i });
        fireEvent.click(layoutBtn);

        expect(screen.getByText(/ui scale/i)).toBeTruthy();
    });

    it('should update theme setting', () => {
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        fireEvent.click(screen.getByText(/color themes/i));

        const darkModeOption = screen.getByText(/dark mode/i);
        fireEvent.click(darkModeOption);

        expect(mockSetAppearanceSettings).toHaveBeenCalledWith(expect.objectContaining({ theme: 'dark' }));
    });

    it('should handle search filtering', () => {
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        const searchInput = screen.getByPlaceholderText(/search settings/i);
        fireEvent.change(searchInput, { target: { value: 'Appearance' } });

        const appearanceButtons = screen.getAllByRole('button', { name: /appearance/i });
        fireEvent.click(appearanceButtons[0]);

        expect(screen.getByText(/color themes/i)).toBeDefined();

        fireEvent.change(searchInput, { target: { value: 'NonExistentSetting' } });
        expect(screen.queryByText(/color themes/i)).toBeNull();
    });

    it('renders horizontal padding sliders under Panel Spacing and updates settings', () => {
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        fireEvent.click(screen.getByRole('button', { name: /layout/i }));
        fireEvent.click(screen.getByText('Panel Spacing'));

        const listLabel = screen.getByText('List Padding Left/Right');
        const listSlider = listLabel.closest('.space-y-2')?.querySelector('input[type="range"]') as HTMLInputElement;
        fireEvent.change(listSlider, { target: { value: '20' } });
        expect(mockSetAppearanceSettings).toHaveBeenCalledWith({ panelListPaddingX: 20 });

        const groupLabel = screen.getByText('Group Tab Padding Left/Right');
        const groupSlider = groupLabel.closest('.space-y-2')?.querySelector('input[type="range"]') as HTMLInputElement;
        fireEvent.change(groupSlider, { target: { value: '12' } });
        expect(mockSetAppearanceSettings).toHaveBeenCalledWith({ groupTabPaddingX: 12 });
    });

    it('renders menus and dialogs sliders and updates context menu settings', () => {
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        fireEvent.click(screen.getByRole('button', { name: /layout/i }));
        fireEvent.click(screen.getByText('Menus & Dialogs'));

        const label = screen.getByText('Item Padding Left/Right');
        const slider = label.closest('.space-y-2')?.querySelector('input[type="range"]') as HTMLInputElement;
        fireEvent.change(slider, { target: { value: '12' } });
        expect(mockSetAppearanceSettings).toHaveBeenCalledWith({ contextMenuItemPaddingX: 12 });

        const dialogLabel = screen.getByText('Dialog Padding');
        const dialogSlider = dialogLabel.closest('.space-y-2')?.querySelector('input[type="range"]') as HTMLInputElement;
        fireEvent.change(dialogSlider, { target: { value: '24' } });
        expect(mockSetAppearanceSettings).toHaveBeenCalledWith({ dialogPadding: 24 });
    });

    it('makes horizontal padding settings discoverable via search', () => {
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        const searchInput = screen.getByPlaceholderText(/search settings/i);
        fireEvent.change(searchInput, { target: { value: 'horizontal' } });
        expect(screen.getByText('List Padding Left/Right')).toBeTruthy();
        expect(screen.getByText('Group Tab Padding Left/Right')).toBeTruthy();
    });

    it('lists a matching control only under Controls, not under Sections', () => {
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        const searchInput = screen.getByPlaceholderText(/search settings/i);
        fireEvent.change(searchInput, { target: { value: 'Corner Style' } });

        expect(screen.getByText('Controls (1)')).toBeInTheDocument();
        expect(screen.queryByText(/Sections \(/)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Corner Style/ })).toBeInTheDocument();
    });

    it('expands and highlights the target section when a control result is clicked', () => {
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        fireEvent.change(screen.getByPlaceholderText(/search settings/i), { target: { value: 'Corner Style' } });
        fireEvent.click(screen.getByRole('button', { name: /Corner Style/ }));

        expect(screen.queryByText('Controls (1)')).not.toBeInTheDocument();
        const dropdown = screen.getByRole('button', { name: 'Corner Style' });
        expect(dropdown.className).toContain('ring-2');
    });

    it('expands the target section when a section result is clicked', () => {
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        fireEvent.change(screen.getByPlaceholderText(/search settings/i), { target: { value: 'Border Radius' } });
        expect(screen.getByText('Sections (1)')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Border Radius/ }));

        expect(screen.getByRole('button', { name: 'Corner Style' })).toBeInTheDocument();
    });

    it('restores the sections that were open before the search when the search is cleared', () => {
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'Color Themes' }));
        expect(screen.getByText('Ocean')).toBeInTheDocument();

        fireEvent.change(screen.getByPlaceholderText(/search settings/i), { target: { value: 'Ocean' } });
        fireEvent.click(screen.getByLabelText('Clear settings search'));

        expect(screen.getByText('Ocean')).toBeInTheDocument();
        expect(screen.queryByRole('combobox', { name: 'Animation Style' })).not.toBeInTheDocument();
    });

    it('shows the no-results state for an unmatched query', () => {
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        fireEvent.change(screen.getByPlaceholderText(/search settings/i), { target: { value: 'zzzznotreal' } });

        expect(screen.getByText(/No settings found/)).toBeInTheDocument();
    });

    it('resets non-sync settings and enables vault sync through the service when sync is off', async () => {
        appearanceState = { ...defaultAppearanceSettings, vaultSyncEnabled: false };
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'Reset to Defaults' }));

        await waitFor(() => expect(mockSetVaultSyncEnabled).toHaveBeenCalledWith(true));
        const resetPayload = mockSetAppearanceSettings.mock.calls[0][0] as Record<string, unknown>;
        expect(resetPayload).not.toHaveProperty('vaultSyncEnabled');
        expect(resetPayload.theme).toBe('system');
        expect(mockShowHistoryToast).not.toHaveBeenCalled();
    });

    it('does not call the vault sync service when sync is already at its default', async () => {
        appearanceState = { ...defaultAppearanceSettings, vaultSyncEnabled: true };
        render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'Reset to Defaults' }));

        expect(mockSetAppearanceSettings).toHaveBeenCalled();
        expect(mockSetVaultSyncEnabled).not.toHaveBeenCalled();
    });

    it('reports a failed vault sync reset and does not force sync on', async () => {
        const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
        try {
            appearanceState = { ...defaultAppearanceSettings, vaultSyncEnabled: false };
            mockSetVaultSyncEnabled.mockResolvedValueOnce({ success: false, error: 'storage-error' });
            render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

            fireEvent.click(screen.getByRole('button', { name: 'Reset to Defaults' }));

            await waitFor(() => expect(mockShowHistoryToast).toHaveBeenCalledWith({
                kind: 'warning',
                message: expect.stringContaining('vault sync'),
            }));
            const resetPayload = mockSetAppearanceSettings.mock.calls[0][0] as Record<string, unknown>;
            expect(resetPayload).not.toHaveProperty('vaultSyncEnabled');
            expect(errorSpy).toHaveBeenCalled();
        } finally {
            errorSpy.mockRestore();
        }
    });

    it('reports a thrown vault sync reset error', async () => {
        const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
        try {
            appearanceState = { ...defaultAppearanceSettings, vaultSyncEnabled: false };
            mockSetVaultSyncEnabled.mockRejectedValueOnce(new Error('boom'));
            render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

            fireEvent.click(screen.getByRole('button', { name: 'Reset to Defaults' }));

            await waitFor(() => expect(mockShowHistoryToast).toHaveBeenCalledWith({
                kind: 'warning',
                message: expect.stringContaining('vault sync'),
            }));
            expect(errorSpy).toHaveBeenCalled();
        } finally {
            errorSpy.mockRestore();
        }
    });

    it('should handle closing', () => {
        vi.useFakeTimers();
        try {
            render(<AppearanceSettingsPanel isOpen={true} onClose={mockOnClose} />);

            const closeBtn = screen.getAllByRole('button').find(b => b.querySelector('svg.lucide-x'));
            expect(closeBtn).toBeDefined();
            if (closeBtn) fireEvent.click(closeBtn);

            act(() => {
                vi.advanceTimersByTime(300);
            });

            expect(mockOnClose).toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });
});

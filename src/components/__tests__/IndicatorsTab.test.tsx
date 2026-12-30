import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { IndicatorsTab, SETTING_SECTIONS } from '../IndicatorsTab';
import { defaultAppearanceSettings } from '../../store/utils';
import type { AppearanceSettings } from '../../types';

const VaultIndicatorsHarness: React.FC<{ initial?: Partial<AppearanceSettings> }> = ({ initial }) => {
  const [settings, setSettings] = useState<AppearanceSettings>({
    ...defaultAppearanceSettings,
    vaultIndicatorStyle: 'icon',
    ...initial,
  });

  return (
    <IndicatorsTab
      appearanceSettings={settings}
      setAppearanceSettings={(updates) => setSettings((current) => ({ ...current, ...updates }))}
      expandedSections={new Set(['vault-indicators'])}
      toggleSection={vi.fn()}
    />
  );
};

describe('IndicatorsTab vault indicators', () => {
  it('registers the vault indicator controls for settings search', () => {
    const section = SETTING_SECTIONS.find((entry) => entry.id === 'vault-indicators');
    expect(section?.controls?.map((control) => control.id)).toEqual([
      'vault-indicator-style',
      'unsave-saved-tabs',
      'vault-indicator-color',
      'vault-indicator-border',
    ]);
  });

  it('shows icon previews and color controls by default', () => {
    render(<VaultIndicatorsHarness />);

    expect(screen.getAllByTestId('vault-connection-icon')).toHaveLength(2);
    expect(screen.getByText('Indicator Color')).toBeInTheDocument();
    expect(screen.queryByText('Border Thickness')).not.toBeInTheDocument();
  });

  it('reveals border thickness and updates border preview when Border is selected', async () => {
    render(<VaultIndicatorsHarness />);

    await userEvent.click(screen.getByRole('button', { name: /indicator style/i }));
    await userEvent.click(screen.getByRole('option', { name: 'Border' }));

    const slider = screen.getByRole('slider', { name: 'Border Thickness' });
    expect(screen.getByText('2px')).toBeInTheDocument();
    expect(screen.getAllByTestId('vault-connection-border')).toHaveLength(2);

    fireEvent.change(slider, { target: { value: '4' } });

    expect(screen.getByText('4px')).toBeInTheDocument();
    screen.getAllByTestId('vault-connection-border').forEach((border) => {
      expect(border.style.borderWidth).toBe('4px');
    });
  });

  it('updates the preview color from the color palette', async () => {
    render(<VaultIndicatorsHarness initial={{ vaultIndicatorStyle: 'border' }} />);

    await userEvent.click(screen.getByRole('button', { name: 'Red' }));

    screen.getAllByTestId('vault-connection-border').forEach((border) => {
      expect(border.style.borderColor).toBe('rgb(255, 27, 27)');
    });
  });

  it('shows dot markers without border controls', async () => {
    render(<VaultIndicatorsHarness />);

    await userEvent.click(screen.getByRole('button', { name: /indicator style/i }));
    await userEvent.click(screen.getByRole('option', { name: 'Dot' }));

    expect(screen.getAllByTestId('vault-connection-dot')).toHaveLength(2);
    expect(screen.queryByText('Border Thickness')).not.toBeInTheDocument();
  });

  it('hides all indicator customization when Off is selected', async () => {
    render(<VaultIndicatorsHarness />);

    await userEvent.click(screen.getByRole('button', { name: /indicator style/i }));
    await userEvent.click(screen.getByRole('option', { name: 'Off' }));

    expect(screen.queryByText('Indicator Color')).not.toBeInTheDocument();
    expect(screen.queryByText('Preview')).not.toBeInTheDocument();
    expect(screen.queryByTestId('vault-connection-icon')).not.toBeInTheDocument();
  });
});

describe('IndicatorsTab other indicator sections', () => {
  const allSections = new Set([
    'favicons',
    'active-tab',
    'audio-indicators',
    'frozen-indicators',
    'vault-indicators',
    'tab-count',
  ]);

  const renderAll = (
    overrides: Partial<AppearanceSettings> = {},
    setAppearanceSettings = vi.fn(),
    toggleSection = vi.fn()
  ) => {
    render(
      <IndicatorsTab
        appearanceSettings={{ ...defaultAppearanceSettings, ...overrides }}
        setAppearanceSettings={setAppearanceSettings}
        expandedSections={allSections}
        toggleSection={toggleSection}
      />
    );
    return { setAppearanceSettings, toggleSection };
  };

  it('only renders expanded sections and forwards section toggles', () => {
    const toggleSection = vi.fn();
    render(
      <IndicatorsTab
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={vi.fn()}
        expandedSections={new Set(['tab-count'])}
        toggleSection={toggleSection}
      />
    );

    expect(screen.getByRole('switch', { name: 'Show Tab Count' })).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Show Tab Favicons' })).not.toBeInTheDocument();
  });

  it('toggles favicons and disables source dropdowns when favicons are off', async () => {
    const setAppearanceSettings = vi.fn();
    renderAll({ showFavicons: true }, setAppearanceSettings);

    await userEvent.click(screen.getByRole('switch', { name: 'Show Tab Favicons' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ showFavicons: false });
  });

  it('disables favicon dropdowns when showFavicons is false', () => {
    renderAll({ showFavicons: false });

    expect(screen.getByRole('button', { name: 'Primary Source' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Icon Size' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Fallback Source' })).toBeDisabled();
  });

  it('changes favicon source and clears conflicting fallback', async () => {
    const setAppearanceSettings = vi.fn();
    renderAll({ faviconSource: 'google', faviconFallback: 'duckduckgo' }, setAppearanceSettings);

    await userEvent.click(screen.getByRole('button', { name: 'Primary Source' }));
    await userEvent.click(screen.getByRole('option', { name: 'DuckDuckGo' }));

    expect(setAppearanceSettings).toHaveBeenCalledWith({
      faviconSource: 'duckduckgo',
      faviconFallback: 'none',
    });

    setAppearanceSettings.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Primary Source' }));
    await userEvent.click(screen.getByRole('option', { name: 'Icon Horse' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ faviconSource: 'icon-horse' });
  });

  it('excludes the primary source from fallback options', async () => {
    renderAll({ faviconSource: 'google', faviconFallback: 'none' });

    await userEvent.click(screen.getByRole('button', { name: 'Fallback Source' }));

    expect(screen.queryByRole('option', { name: 'Google (32px)' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'DuckDuckGo' })).toBeInTheDocument();
  });

  it('changes favicon size', async () => {
    const setAppearanceSettings = vi.fn();
    renderAll({}, setAppearanceSettings);

    await userEvent.click(screen.getByRole('button', { name: 'Icon Size' }));
    await userEvent.click(screen.getByRole('option', { name: '64px (Large)' }));

    expect(setAppearanceSettings).toHaveBeenCalledWith({ faviconSize: '64' });
  });

  it('toggles active glow, frozen tabs, and tab count', async () => {
    const setAppearanceSettings = vi.fn();
    renderAll({}, setAppearanceSettings);

    await userEvent.click(screen.getByRole('switch', { name: 'Show Active Glow' }));
    expect(setAppearanceSettings).toHaveBeenLastCalledWith({ showActiveIndicator: false });

    await userEvent.click(screen.getByRole('switch', { name: 'Show Frozen Status' }));
    expect(setAppearanceSettings).toHaveBeenLastCalledWith({ showFrozenIndicators: false });

    await userEvent.click(screen.getByRole('switch', { name: 'Show Tab Count' }));
    expect(setAppearanceSettings).toHaveBeenLastCalledWith({ showTabCount: false });
  });

  it('changes audio indicator display logic', async () => {
    const setAppearanceSettings = vi.fn();
    renderAll({}, setAppearanceSettings);

    await userEvent.click(screen.getByRole('button', { name: 'Display Logic' }));
    await userEvent.click(screen.getByRole('option', { name: 'Only when Muted' }));

    expect(setAppearanceSettings).toHaveBeenCalledWith({ showAudioIndicators: 'muted' });
  });

  it('toggles the unsave button setting', async () => {
    const setAppearanceSettings = vi.fn();
    renderAll({}, setAppearanceSettings);

    await userEvent.click(screen.getByRole('switch', { name: 'Unsave Button for Saved Tabs' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ unsaveSavedTabs: false });
  });

  it('highlights the targeted control and forwards section toggles', () => {
    Element.prototype.scrollIntoView = vi.fn();
    const toggleSection = vi.fn();
    render(
      <IndicatorsTab
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={vi.fn()}
        expandedSections={allSections}
        toggleSection={toggleSection}
        highlightedControl={{ sectionId: 'tab-count', controlId: 'show-tab-count' }}
      />
    );

    expect(screen.getByRole('switch', { name: 'Show Tab Count' })).toHaveClass('ring-2');
    expect(screen.getByRole('switch', { name: 'Show Frozen Status' })).not.toHaveClass('ring-2');
  });

  it('highlights the favicon dropdowns', () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(
      <IndicatorsTab
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={vi.fn()}
        expandedSections={allSections}
        toggleSection={vi.fn()}
        highlightedControl={{ sectionId: 'favicons', controlId: 'favicon-source' }}
      />
    );

    expect(screen.getByRole('button', { name: 'Primary Source' })).toHaveClass('ring-2');
    expect(screen.getByRole('button', { name: 'Icon Size' })).not.toHaveClass('ring-2');
    expect(screen.getByRole('button', { name: 'Fallback Source' })).not.toHaveClass('ring-2');
  });

  it('highlights the audio display dropdown', () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(
      <IndicatorsTab
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={vi.fn()}
        expandedSections={allSections}
        toggleSection={vi.fn()}
        highlightedControl={{ sectionId: 'audio-indicators', controlId: 'audio-display' }}
      />
    );

    expect(screen.getByRole('button', { name: 'Display Logic' })).toHaveClass('ring-2');
  });

  it('highlights the vault indicator color palette', () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(
      <IndicatorsTab
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={vi.fn()}
        expandedSections={allSections}
        toggleSection={vi.fn()}
        highlightedControl={{ sectionId: 'vault-indicators', controlId: 'vault-indicator-color' }}
      />
    );

    expect(screen.getByText('Indicator Color').closest('.space-y-3')).toHaveClass('ring-2');
  });
});

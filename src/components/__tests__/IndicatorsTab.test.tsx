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

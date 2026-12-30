import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import React from 'react';

import { AdvancedTab, SETTING_SECTIONS } from '../AdvancedTab';
import { defaultAppearanceSettings } from '../../store/utils';

vi.mock('../ui/CollapsibleSection', () => ({
  CollapsibleSection: ({ id, title, isExpanded, onToggle, children }: { id: string; title: string; isExpanded: boolean; onToggle?: () => void; children: React.ReactNode }) => (
    <section data-testid={id}>
      <button onClick={onToggle}>{title}</button>
      {isExpanded && children}
    </section>
  ),
}));

vi.mock('../ui/Toggle', () => ({
  Toggle: ({ checked, onChange, label, highlighted }: { checked?: boolean; onChange: (value: boolean) => void; label: string; highlighted?: boolean }) => (
    <button aria-label={label} aria-pressed={!!checked} data-highlighted={highlighted ? 'true' : 'false'} onClick={() => onChange(!checked)}>{label}</button>
  ),
}));

vi.mock('../ui/Slider', () => ({
  Slider: ({ value, onChange, label, highlighted }: { value: number; onChange: (value: number) => void; label: string; highlighted?: boolean }) => (
    <input aria-label={label} type="range" data-highlighted={highlighted ? 'true' : 'false'} value={value} onChange={(event) => onChange(Number(event.target.value))} />
  ),
}));

const allSections = new Set(['header', 'background-effects', 'developer']);

describe('AdvancedTab', () => {
  const setAppearanceSettings = vi.fn();
  const toggleSection = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderTab(expanded: Set<string> = allSections) {
    return render(
      <AdvancedTab
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={setAppearanceSettings}
        expandedSections={expanded}
        toggleSection={toggleSection}
      />
    );
  }

  it('exports the expected settings sections', () => {
    expect(SETTING_SECTIONS.map((section) => section.id)).toEqual(['header', 'background-effects', 'developer']);
  });

  it('hides controls in collapsed sections', () => {
    renderTab(new Set());
    expect(screen.queryByRole('button', { name: 'Show Icon' })).not.toBeInTheDocument();
  });

  it('toggles a header setting', async () => {
    renderTab();
    await userEvent.click(screen.getByRole('button', { name: 'Show Icon' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      showIslandManagerIcon: !defaultAppearanceSettings.showIslandManagerIcon,
    });
  });

  it('toggles the debug logs setting', async () => {
    renderTab();
    await userEvent.click(screen.getByRole('button', { name: 'Enable Debug Logs' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      debugMode: !defaultAppearanceSettings.debugMode,
    });
  });

  it('changes background blur', () => {
    renderTab();
    const slider = screen.getByRole('slider', { name: 'Settings Background Blur' });
    fireEvent.change(slider, { target: { value: '50' } });
    expect(setAppearanceSettings).toHaveBeenCalledWith({ settingsBackgroundBlur: 50 });
  });

  it('forwards section toggles', async () => {
    renderTab();
    await userEvent.click(screen.getByRole('button', { name: 'Developer' }));
    expect(toggleSection).toHaveBeenCalledWith('developer');
  });

  it('toggles remaining header and developer settings', async () => {
    renderTab();

    await userEvent.click(screen.getByRole('button', { name: 'Show Title' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      showIslandManagerTitle: !defaultAppearanceSettings.showIslandManagerTitle,
    });

    await userEvent.click(screen.getByRole('button', { name: 'Move Settings Down' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      moveSettingsButtonDown: !defaultAppearanceSettings.moveSettingsButtonDown,
    });

    await userEvent.click(screen.getByRole('button', { name: 'Show Debug Overlays' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      showDebugOverlays: !defaultAppearanceSettings.showDebugOverlays,
    });

  });

  it('changes background overlay opacity', () => {
    renderTab();
    fireEvent.change(screen.getByRole('slider', { name: 'Settings Overlay Opacity' }), { target: { value: '25' } });
    expect(setAppearanceSettings).toHaveBeenCalledWith({ settingsBackgroundOpacity: 25 });
  });

  it('marks the highlighted control', () => {
    render(
      <AdvancedTab
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={setAppearanceSettings}
        expandedSections={allSections}
        toggleSection={toggleSection}
        highlightedControl={{ sectionId: 'developer', controlId: 'debug-overlays-toggle' }}
      />
    );

    expect(screen.getByRole('button', { name: 'Show Debug Overlays' })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('button', { name: 'Enable Debug Logs' })).toHaveAttribute('data-highlighted', 'false');
  });

  it('marks the highlighted background effect slider', () => {
    render(
      <AdvancedTab
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={setAppearanceSettings}
        expandedSections={allSections}
        toggleSection={toggleSection}
        highlightedControl={{ sectionId: 'background-effects', controlId: 'settings-blur' }}
      />
    );

    expect(screen.getByRole('slider', { name: 'Settings Background Blur' })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('slider', { name: 'Settings Overlay Opacity' })).toHaveAttribute('data-highlighted', 'false');
  });
});

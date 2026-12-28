import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import React from 'react';

import { BehaviorTab, SETTING_SECTIONS } from '../BehaviorTab';
import { defaultAppearanceSettings } from '../../store/utils';
import { DEFAULT_SIDEBAR_TOGGLE_HOTKEY } from '../../utils/hotkeys';

vi.mock('../ui/CollapsibleSection', () => ({
  CollapsibleSection: ({ id, isExpanded, children }: { id: string; isExpanded: boolean; children: React.ReactNode }) => (
    <section data-testid={id}>{isExpanded && children}</section>
  ),
}));

vi.mock('../ui/Toggle', () => ({
  Toggle: ({ checked, onChange, label }: { checked?: boolean; onChange: (value: boolean) => void; label: string }) => (
    <button aria-label={label} aria-pressed={!!checked} onClick={() => onChange(!checked)}>{label}</button>
  ),
}));

vi.mock('../ui/Slider', () => ({
  Slider: ({ value, onChange, label }: { value: number; onChange: (value: number) => void; label: string }) => (
    <input aria-label={label} type="range" value={value} onChange={(event) => onChange(Number(event.target.value))} />
  ),
}));

vi.mock('../ui/Dropdown', () => ({
  Dropdown: ({ value, onChange, options, label }: { value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; label: string }) => (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  ),
}));

const allSections = new Set([
  'drag-drop',
  'tab-manager',
  'tab-actions',
  'search',
  'sort-groups',
  'tab-layout',
  'sidebar-actions',
]);

describe('BehaviorTab', () => {
  const setAppearanceSettings = vi.fn();
  const toggleSection = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderTab(expanded: Set<string> = allSections) {
    return render(
      <BehaviorTab
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={setAppearanceSettings}
        expandedSections={expanded}
        toggleSection={toggleSection}
      />
    );
  }

  it('exports all behavior sections', () => {
    expect(SETTING_SECTIONS.map((section) => section.id)).toEqual([
      'drag-drop',
      'tab-manager',
      'tab-actions',
      'search',
      'sort-groups',
      'tab-layout',
      'sidebar-actions',
    ]);
  });

  it('hides content when sections are collapsed', () => {
    renderTab(new Set());
    expect(screen.queryByRole('button', { name: 'Auto-Pin Tab Manager' })).not.toBeInTheDocument();
  });

  it('toggles auto-pin tab manager', async () => {
    renderTab();
    await userEvent.click(screen.getByRole('button', { name: 'Auto-Pin Tab Manager' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      autoPinTabManager: !defaultAppearanceSettings.autoPinTabManager,
    });
  });

  it('resets the sidebar toggle hotkey', async () => {
    renderTab();
    await userEvent.click(screen.getByRole('button', { name: 'Reset sidebar toggle hotkey' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      sidebarToggleHotkey: DEFAULT_SIDEBAR_TOGGLE_HOTKEY,
    });
  });

  it('changes the toolbar click action', async () => {
    renderTab();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Toolbar Click Action' }), 'open-manager-page');
    expect(setAppearanceSettings).toHaveBeenCalledWith({ toolbarClickAction: 'open-manager-page' });
  });

  it('changes the tab element order', async () => {
    renderTab();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Element Order' }), 'indicators-first');
    expect(setAppearanceSettings).toHaveBeenCalledWith({ tabElementOrder: 'indicators-first' });
  });

  it('keeps pinned skip enabled by default when toggled', async () => {
    renderTab();
    const toggle = screen.getByRole('button', { name: 'Skip Pinned Tabs' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(toggle);
    expect(setAppearanceSettings).toHaveBeenCalledWith({ skipPinnedTabsOnBulkActions: false });
  });
});

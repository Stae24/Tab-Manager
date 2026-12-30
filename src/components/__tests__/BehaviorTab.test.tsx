import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { logger } from '../../utils/logger';

import { BehaviorTab, SETTING_SECTIONS } from '../BehaviorTab';
import { defaultAppearanceSettings } from '../../store/utils';
import { DEFAULT_SIDEBAR_TOGGLE_HOTKEY, formatHotkey } from '../../utils/hotkeys';

vi.mock('../ui/CollapsibleSection', () => ({
  CollapsibleSection: ({ id, isExpanded, children }: { id: string; isExpanded: boolean; children: React.ReactNode }) => (
    <section data-testid={id}>{isExpanded && children}</section>
  ),
}));

vi.mock('../ui/Toggle', () => ({
  Toggle: ({ checked, onChange, label, highlighted }: { checked?: boolean; onChange: (value: boolean) => void; label: string; highlighted?: boolean }) => (
    <button aria-label={label} aria-pressed={!!checked} data-highlighted={highlighted ? 'true' : 'false'} onClick={() => onChange(!checked)}>{label}</button>
  ),
}));

vi.mock('../ui/Dropdown', () => ({
  Dropdown: ({ value, onChange, options, label, highlighted }: { value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; label: string; highlighted?: boolean }) => (
    <select aria-label={label} data-highlighted={highlighted ? 'true' : 'false'} value={value} onChange={(event) => onChange(event.target.value)}>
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
    Element.prototype.scrollIntoView = vi.fn();
  });

  function renderTab(
    expanded: Set<string> = allSections,
    highlightedControl: { sectionId: string; controlId: string } | null = null
  ) {
    return render(
      <BehaviorTab
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={setAppearanceSettings}
        expandedSections={expanded}
        toggleSection={toggleSection}
        highlightedControl={highlightedControl}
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

  it('records a new sidebar toggle hotkey and keeps the primary modifier cross-platform', async () => {
    renderTab();
    const recorder = screen.getByRole('button', { name: 'Change sidebar toggle hotkey' });
    await userEvent.click(recorder);
    expect(recorder).toHaveTextContent('Press new hotkey...');

    fireEvent.keyDown(recorder, { code: 'KeyK', ctrlKey: true, shiftKey: true });

    expect(setAppearanceSettings).toHaveBeenCalledWith({
      sidebarToggleHotkey: { code: 'KeyK', ctrl: true, meta: true, alt: false, shift: true },
    });
    expect(recorder).not.toHaveTextContent('Press new hotkey...');
  });

  it('records a new manager page hotkey', async () => {
    renderTab();
    const recorder = screen.getByRole('button', { name: 'Change manager page hotkey' });
    await userEvent.click(recorder);

    fireEvent.keyDown(recorder, { code: 'KeyJ', altKey: true });

    expect(setAppearanceSettings).toHaveBeenCalledWith({
      managerPageHotkey: { code: 'KeyJ', ctrl: false, meta: false, alt: true, shift: false },
    });
  });

  it('rejects a hotkey without a modifier or that duplicates the other action', async () => {
    renderTab();
    const recorder = screen.getByRole('button', { name: 'Change sidebar toggle hotkey' });
    await userEvent.click(recorder);

    fireEvent.keyDown(recorder, { code: 'KeyK' });
    expect(screen.getByRole('alert')).toHaveTextContent('Use at least one modifier key');

    fireEvent.keyDown(recorder, { code: 'KeyM', ctrlKey: true, metaKey: true, shiftKey: true });
    expect(screen.getByRole('alert')).toHaveTextContent('already used by the other action');
    expect(setAppearanceSettings).not.toHaveBeenCalled();
  });

  it('cancels hotkey recording with Escape and resets the manager page hotkey', async () => {
    renderTab();
    const recorder = screen.getByRole('button', { name: 'Change manager page hotkey' });
    await userEvent.click(recorder);
    fireEvent.keyDown(recorder, { key: 'Escape', code: 'Escape' });
    expect(setAppearanceSettings).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Reset manager page hotkey' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      managerPageHotkey: defaultAppearanceSettings.managerPageHotkey,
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

  it('updates drag and drop sliders', () => {
    renderTab();

    fireEvent.change(screen.getByRole('slider', { name: 'Dragged Item Opacity' }), { target: { value: '0.8' } });
    expect(setAppearanceSettings).toHaveBeenCalledWith({ dragOpacity: 0.8 });

    fireEvent.change(screen.getByRole('slider', { name: 'Drop Animation Duration' }), { target: { value: '300' } });
    expect(setAppearanceSettings).toHaveBeenCalledWith({ dropAnimationDuration: 300 });
  });

  it('toggles focus existing tab', async () => {
    renderTab();
    const toggle = screen.getByRole('button', { name: 'Focus Existing Tab' });
    await userEvent.click(toggle);
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      focusExistingTab: !(defaultAppearanceSettings.focusExistingTab ?? true),
    });
  });

  it('copies the shortcuts URL and shows copied feedback', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    renderTab();
    const button = screen.getByRole('button', { name: /Configure Shortcut/ });
    await userEvent.click(button);

    expect(writeText).toHaveBeenCalledWith('chrome://extensions/shortcuts');
    expect(screen.getByText('Copied! Paste in address bar to open shortcuts')).toBeInTheDocument();
  });

  it('logs a failure when copying the shortcuts URL fails', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    try {
      renderTab();
      await userEvent.click(screen.getByRole('button', { name: /Configure Shortcut/ }));

      expect(errorSpy).toHaveBeenCalledWith('BehaviorTab', 'Failed to copy shortcut URL:', expect.any(Error));
      expect(screen.queryByText('Copied! Paste in address bar to open shortcuts')).not.toBeInTheDocument();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('toggles remaining tab action settings', async () => {
    renderTab();

    await userEvent.click(screen.getByRole('button', { name: 'Keep Active Tab Unfrozen' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ skipActiveTabOnFreeze: false });

    await userEvent.click(screen.getByRole('button', { name: 'Confirm Close Other Tabs' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ confirmCloseOtherTabs: false });
  });

  it('changes search debounce', () => {
    renderTab();
    fireEvent.change(screen.getByRole('slider', { name: 'Search Debounce' }), { target: { value: '500' } });
    expect(setAppearanceSettings).toHaveBeenCalledWith({ searchDebounce: 500 });
  });

  it('toggles group sorting options', async () => {
    renderTab();

    await userEvent.click(screen.getByRole('button', { name: 'Sort Live Groups by Tab Count' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ sortGroupsByCount: !defaultAppearanceSettings.sortGroupsByCount });

    await userEvent.click(screen.getByRole('button', { name: 'Sort Vault Groups by Tab Count' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ sortVaultGroupsByCount: !defaultAppearanceSettings.sortVaultGroupsByCount });
  });

  it('displays formatted hotkeys', () => {
    renderTab();

    expect(screen.getByText(formatHotkey(defaultAppearanceSettings.sidebarToggleHotkey))).toBeInTheDocument();
    expect(screen.getByText(formatHotkey(defaultAppearanceSettings.managerPageHotkey))).toBeInTheDocument();
  });

  it('highlights a toggle and does not highlight the other toggles', () => {
    renderTab(allSections, { sectionId: 'tab-manager', controlId: 'auto-pin-tab-manager' });

    expect(screen.getByRole('button', { name: 'Auto-Pin Tab Manager' })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('button', { name: 'Focus Existing Tab' })).toHaveAttribute('data-highlighted', 'false');
  });

  it('highlights the configure shortcut button and dropdowns', () => {
    renderTab(allSections, { sectionId: 'tab-manager', controlId: 'configure-shortcut' });
    expect(screen.getByRole('button', { name: /Configure Shortcut/ })).toHaveClass('ring-2');

    renderTab(allSections, { sectionId: 'tab-layout', controlId: 'element-order' });
    expect(screen.getAllByRole('combobox', { name: 'Element Order' })[1]).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getAllByRole('combobox', { name: 'Toolbar Click Action' })[1]).toHaveAttribute('data-highlighted', 'false');
  });

  it('highlights a hotkey row and a slider', () => {
    renderTab(allSections, { sectionId: 'sidebar-actions', controlId: 'sidebar-toggle-hotkey' });
    expect(screen.getByText('Sidebar Toggle Hotkey').parentElement).toHaveClass('ring-2');
    expect(screen.getByText('Manager Page Hotkey').parentElement).not.toHaveClass('ring-2');

    renderTab(allSections, { sectionId: 'search', controlId: 'search-debounce' });
    expect(screen.getAllByRole('slider', { name: 'Search Debounce' })[1].parentElement).toHaveClass('ring-2');
    expect(screen.getAllByRole('slider', { name: 'Dragged Item Opacity' })[1].parentElement).not.toHaveClass('ring-2');
  });
});

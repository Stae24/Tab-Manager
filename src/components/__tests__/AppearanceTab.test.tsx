import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import React from 'react';

import { AppearanceTab, SETTING_SECTIONS } from '../AppearanceTab';
import { defaultAppearanceSettings } from '../../store/utils';

vi.mock('../ui/CollapsibleSection', () => ({
  CollapsibleSection: ({ id, isExpanded, children }: { id: string; isExpanded: boolean; children: React.ReactNode }) => (
    <section data-testid={id}>{isExpanded && children}</section>
  ),
}));

vi.mock('../ui/ColorPalette', () => ({
  ColorPalette: ({ onChange, highlighted }: { value: string; onChange: (value: string) => void; label: string; highlighted?: boolean }) => (
    <button aria-label="Mock color palette" data-highlighted={highlighted ? 'true' : 'false'} onClick={() => onChange('#123456')}>Palette</button>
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
  'color-themes',
  'accent-color',
  'themed-elements',
  'animations',
  'border-radius',
]);

describe('AppearanceTab', () => {
  const setAppearanceSettings = vi.fn();
  const toggleSection = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderTab(
    expanded: Set<string> = allSections,
    highlightedControl: { sectionId: string; controlId: string } | null = null
  ) {
    return render(
      <AppearanceTab
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={setAppearanceSettings}
        expandedSections={expanded}
        toggleSection={toggleSection}
        highlightedControl={highlightedControl}
      />
    );
  }

  it('exports all appearance sections', () => {
    expect(SETTING_SECTIONS.map((section) => section.id)).toEqual([
      'color-themes',
      'accent-color',
      'themed-elements',
      'animations',
      'border-radius',
    ]);
  });

  it('hides content for collapsed sections', () => {
    renderTab(new Set());
    expect(screen.queryByText('Ocean')).not.toBeInTheDocument();
  });

  it('selects a theme', async () => {
    renderTab();
    await userEvent.click(screen.getByText('Ocean'));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ theme: 'ocean' });
  });

  it('switches accent mode to theme default', async () => {
    renderTab();
    await userEvent.click(screen.getByText('Theme Default'));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      themeElements: { ...defaultAppearanceSettings.themeElements, accent: 'theme' },
    });
  });

  it('toggles a themed element', async () => {
    renderTab();
    await userEvent.click(screen.getByText('Backgrounds'));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      themeElements: {
        ...defaultAppearanceSettings.themeElements,
        background: !defaultAppearanceSettings.themeElements.background,
      },
    });
  });

  it('changes animation style through the dropdown', async () => {
    renderTab();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Animation Style' }), 'subtle');
    expect(setAppearanceSettings).toHaveBeenCalledWith({ animationIntensity: 'subtle' });
  });

  it('changes corner style through the dropdown', async () => {
    renderTab();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Corner Style' }), 'full');
    expect(setAppearanceSettings).toHaveBeenCalledWith({ borderRadius: 'full' });
  });

  it('selects custom accent mode and shows the color palette only then', async () => {
    renderTab();

    expect(screen.queryByRole('button', { name: 'Mock color palette' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Custom Color'));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      themeElements: { ...defaultAppearanceSettings.themeElements, accent: 'custom' },
    });
  });

  it('shows the palette when accent mode is custom and updates the accent color', async () => {
    render(
      <AppearanceTab
        appearanceSettings={{ ...defaultAppearanceSettings, themeElements: { ...defaultAppearanceSettings.themeElements, accent: 'custom' } }}
        setAppearanceSettings={setAppearanceSettings}
        expandedSections={allSections}
        toggleSection={toggleSection}
      />
    );

    const palette = screen.getByRole('button', { name: 'Mock color palette' });
    expect(palette).toBeInTheDocument();
    await userEvent.click(palette);
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      accentColor: '#123456',
      themeElements: { ...defaultAppearanceSettings.themeElements, accent: 'custom' },
    });
  });

  it('disables accent styling when None is selected', async () => {
    renderTab();

    await userEvent.click(screen.getByText('None'));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      themeElements: { ...defaultAppearanceSettings.themeElements, accent: 'none' },
    });
  });

  it('toggles the panels and text theme elements', async () => {
    renderTab();

    await userEvent.click(screen.getByText('Panels & Sidebars'));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      themeElements: {
        ...defaultAppearanceSettings.themeElements,
        panels: !defaultAppearanceSettings.themeElements.panels,
      },
    });

    await userEvent.click(screen.getByText('Text'));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      themeElements: {
        ...defaultAppearanceSettings.themeElements,
        text: !defaultAppearanceSettings.themeElements.text,
      },
    });
  });

  it('toggles the borders theme element', async () => {
    renderTab();

    await userEvent.click(screen.getByText('Borders'));
    expect(setAppearanceSettings).toHaveBeenCalledWith({
      themeElements: {
        ...defaultAppearanceSettings.themeElements,
        borders: !defaultAppearanceSettings.themeElements.borders,
      },
    });
  });

  it('registers the borders theme element for search', () => {
    const themed = SETTING_SECTIONS.find((section) => section.id === 'themed-elements');
    expect(themed?.controls?.map((control) => control.id)).toEqual([
      'theme-backgrounds',
      'theme-panels',
      'theme-text',
      'theme-borders',
    ]);
  });

  it('does not render the hidden Icon Pack or Loading Spinner sections', () => {
    renderTab(new Set([...allSections, 'icon-pack', 'loading-spinner']));

    expect(screen.queryByText('Icon Pack')).not.toBeInTheDocument();
    expect(screen.queryByText('Loading Spinner')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Icon Style' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Spinner Animation' })).not.toBeInTheDocument();
  });

  it('highlights the selected theme option, dropdowns, and themed element tiles', () => {
    Element.prototype.scrollIntoView = vi.fn();

    renderTab(allSections, { sectionId: 'color-themes', controlId: 'theme-select' });
    expect(screen.getByText('System Default').closest('button')).toHaveClass('ring-2');
    expect(screen.getByText('Ocean').closest('button')).not.toHaveClass('ring-2');
  });

  it('highlights the themed element control that matches the target', () => {
    Element.prototype.scrollIntoView = vi.fn();

    renderTab(allSections, { sectionId: 'themed-elements', controlId: 'theme-text' });
    expect(screen.getByText('Text').closest('button')).toHaveClass('ring-2');
    expect(screen.getByText('Backgrounds').closest('button')).not.toHaveClass('ring-2');
  });

  it('highlights the borders theme element', () => {
    Element.prototype.scrollIntoView = vi.fn();

    renderTab(allSections, { sectionId: 'themed-elements', controlId: 'theme-borders' });
    expect(screen.getByText('Borders').closest('button')).toHaveClass('ring-2');
    expect(screen.getByText('Text').closest('button')).not.toHaveClass('ring-2');
  });

  it('highlights the animation and corner style dropdowns', () => {
    renderTab(allSections, { sectionId: 'border-radius', controlId: 'corner-style' });
    expect(screen.getByRole('combobox', { name: 'Corner Style' })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('combobox', { name: 'Animation Style' })).toHaveAttribute('data-highlighted', 'false');
  });

  it('highlights the accent mode and the custom color palette', () => {
    Element.prototype.scrollIntoView = vi.fn();

    render(
      <AppearanceTab
        appearanceSettings={{ ...defaultAppearanceSettings, themeElements: { ...defaultAppearanceSettings.themeElements, accent: 'custom' } }}
        setAppearanceSettings={setAppearanceSettings}
        expandedSections={allSections}
        toggleSection={toggleSection}
        highlightedControl={{ sectionId: 'accent-color', controlId: 'choose-accent' }}
      />
    );

    expect(screen.getByText('Custom Color').closest('button')).toHaveClass('ring-2');
    expect(screen.getByRole('button', { name: 'Mock color palette' })).toHaveAttribute('data-highlighted', 'true');
  });
});

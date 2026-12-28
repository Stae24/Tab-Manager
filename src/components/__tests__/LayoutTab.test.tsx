import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import userEvent from '@testing-library/user-event';

import { LayoutTab, SETTING_SECTIONS } from '../LayoutTab';
import { defaultAppearanceSettings } from '../../store/utils';
import type { AppearanceSettings } from '../../types';

vi.mock('../ui/CollapsibleSection', () => ({
  CollapsibleSection: ({
    id,
    title,
    isExpanded,
    onToggle,
    children,
  }: {
    id: string;
    title: string;
    isExpanded: boolean;
    onToggle: () => void;
    children: React.ReactNode;
  }) => (
    <section data-testid={id}>
      <button type="button" onClick={onToggle}>{title}</button>
      {isExpanded && children}
    </section>
  ),
}));

const renderLayout = ({
  settings = {},
  sections = [],
  highlightedControl,
}: {
  settings?: Partial<AppearanceSettings>;
  sections?: string[];
  highlightedControl?: { sectionId: string; controlId: string } | null;
} = {}) => {
  const setAppearanceSettings = vi.fn();
  const toggleSection = vi.fn();
  const appearanceSettings = { ...defaultAppearanceSettings, ...settings } as AppearanceSettings;

  render(
    <LayoutTab
      appearanceSettings={appearanceSettings}
      setAppearanceSettings={setAppearanceSettings}
      expandedSections={new Set(sections)}
      toggleSection={toggleSection}
      highlightedControl={highlightedControl}
    />
  );

  return { setAppearanceSettings, toggleSection, appearanceSettings };
};

describe('LayoutTab', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('exports layout sections', () => {
    expect(SETTING_SECTIONS.length).toBeGreaterThan(0);
    expect(SETTING_SECTIONS.every((section) => section.category === 'layout')).toBe(true);
  });

  it('renders the section headers', () => {
    renderLayout();

    for (const section of SETTING_SECTIONS) {
      expect(screen.getByText(section.title)).toBeInTheDocument();
    }
  });

  it('calls toggleSection with the section id when a header is clicked', async () => {
    const { toggleSection } = renderLayout();

    await userEvent.click(screen.getByText('UI Scale'));

    expect(toggleSection).toHaveBeenCalledWith('ui-scale');
  });

  it('only renders controls for expanded sections', () => {
    renderLayout({ sections: ['ui-scale'] });

    expect(screen.getByLabelText('Interface Scale')).toBeInTheDocument();
    expect(screen.queryByLabelText('Button Size')).not.toBeInTheDocument();
  });

  it('updates interface and settings scale from sliders', () => {
    const { setAppearanceSettings } = renderLayout({ sections: ['ui-scale'] });

    fireEvent.change(screen.getByLabelText('Interface Scale'), { target: { value: '1.25' } });
    expect(setAppearanceSettings).toHaveBeenCalledWith({ uiScale: 1.25 });

    fireEvent.change(screen.getByLabelText('Settings Panel Scale'), { target: { value: '0.8' } });
    expect(setAppearanceSettings).toHaveBeenCalledWith({ settingsScale: 0.8 });
  });

  it('selects a tab density option', async () => {
    const { setAppearanceSettings } = renderLayout({ sections: ['tab-density'] });

    const compact = screen.getByRole('button', { name: 'Compact' });
    expect(screen.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(compact);

    expect(setAppearanceSettings).toHaveBeenCalledWith({ tabDensity: 'compact' });
  });

  it('updates tab spacing controls and falls back to density defaults in the display', () => {
    const { setAppearanceSettings } = renderLayout({
      sections: ['tab-spacing'],
      settings: { tabDensity: 'compact' },
    });

    fireEvent.change(screen.getByLabelText('Element Gap'), { target: { value: '9' } });
    expect(setAppearanceSettings).toHaveBeenCalledWith({ tabGap: 9 });

    fireEvent.change(screen.getByLabelText('Tab Padding Top'), { target: { value: '10' } });
    expect(setAppearanceSettings).toHaveBeenCalledWith({ tabPaddingTop: 10 });
  });

  it('changes the button size through the dropdown', async () => {
    const { setAppearanceSettings } = renderLayout({ sections: ['buttons'] });

    await userEvent.click(screen.getByRole('button', { name: 'Button Size' }));
    await userEvent.click(screen.getByRole('option', { name: 'Large' }));

    expect(setAppearanceSettings).toHaveBeenCalledWith({ buttonSize: 'large' });
  });

  it('toggles custom hover padding and disables the padding slider visually when off', async () => {
    const { setAppearanceSettings } = renderLayout({
      sections: ['buttons'],
      settings: { customButtonHoverSize: false, buttonHoverPaddingPx: 4 },
    });

    const toggle = screen.getByRole('switch', { name: 'Enable Custom Hover Padding' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByLabelText('Button Padding').closest('.opacity-50')).not.toBeNull();

    await userEvent.click(toggle);

    expect(setAppearanceSettings).toHaveBeenCalledWith({ customButtonHoverSize: true });
  });

  it('updates sidebar dropdowns', async () => {
    const { setAppearanceSettings } = renderLayout({
      sections: ['sidebar'],
      settings: { sidebarDockSide: 'left', sidebarLayoutMode: 'overlay', sidebarWidthPx: 300 },
    });

    await userEvent.click(screen.getByRole('button', { name: 'Dock Side' }));
    await userEvent.click(screen.getByRole('option', { name: 'Right Side' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ sidebarDockSide: 'right' });

    await userEvent.click(screen.getByRole('button', { name: 'Layout Mode' }));
    await userEvent.click(screen.getByRole('option', { name: 'Push (move page)' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ sidebarLayoutMode: 'push' });
  });

  it('clamps sidebar width when the max percentage shrinks', () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1000 });
    try {
      const { setAppearanceSettings } = renderLayout({
        sections: ['sidebar'],
        settings: { sidebarWidthMaxPct: 50, sidebarWidthPx: 900 },
      });

      expect(setAppearanceSettings).toHaveBeenCalledWith({ sidebarWidthPx: 500 });
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    }
  });

  it('toggles panel layout switches', async () => {
    const { setAppearanceSettings } = renderLayout({
      sections: ['panel-layout'],
      settings: { compactGroupHeaders: false, showPanelName: true, collapseExpandLayout: 'vertical' },
    });

    await userEvent.click(screen.getByRole('switch', { name: 'Compact Headers' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ compactGroupHeaders: true });

    await userEvent.click(screen.getByRole('switch', { name: 'Show Panel Name' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ showPanelName: false });

    await userEvent.click(screen.getByRole('switch', { name: 'Horizontal Collapse/Expand' }));
    expect(setAppearanceSettings).toHaveBeenCalledWith({ collapseExpandLayout: 'horizontal' });
  });

  it('highlights the targeted control', () => {
    renderLayout({
      sections: ['panel-layout'],
      highlightedControl: { sectionId: 'panel-layout', controlId: 'compact-headers' },
    });

    expect(screen.getByRole('switch', { name: 'Compact Headers' })).toHaveClass('ring-2');
    expect(screen.getByRole('switch', { name: 'Show Panel Name' })).not.toHaveClass('ring-2');
  });

  it('updates a spacing slider in a lower section', () => {
    const { setAppearanceSettings } = renderLayout({ sections: ['settings-spacing'] });

    fireEvent.change(screen.getByLabelText('Section Gap'), { target: { value: '20' } });
    expect(setAppearanceSettings).toHaveBeenCalledWith({ settingsSectionGap: 20 });
  });
});

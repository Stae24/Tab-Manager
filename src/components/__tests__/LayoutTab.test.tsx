import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';

import { LayoutTab, SETTING_SECTIONS } from '../LayoutTab';
import { defaultAppearanceSettings } from '../../store/utils';

vi.mock('../ui/CollapsibleSection', () => ({
  CollapsibleSection: ({ id, title, isExpanded, children }: { id: string; title: string; isExpanded: boolean; children: React.ReactNode }) => (
    <section data-testid={id}>
      <h2>{title}</h2>
      {isExpanded && children}
    </section>
  ),
}));

describe('LayoutTab', () => {
  it('exports layout sections', () => {
    expect(SETTING_SECTIONS.length).toBeGreaterThan(0);
    expect(SETTING_SECTIONS.every((section) => section.category === 'layout')).toBe(true);
  });

  it('renders the section headers', () => {
    render(
      <LayoutTab
        appearanceSettings={defaultAppearanceSettings}
        setAppearanceSettings={vi.fn()}
        expandedSections={new Set()}
        toggleSection={vi.fn()}
      />
    );

    for (const section of SETTING_SECTIONS) {
      expect(screen.getByText(section.title)).toBeInTheDocument();
    }
  });
});

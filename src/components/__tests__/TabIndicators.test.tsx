import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { TabIndicators } from '../TabIndicators';
import type { Tab } from '../../types/index';

const baseTab: Tab = {
  id: 'live-tab-1',
  title: 'Test Tab',
  url: 'https://example.com',
  favicon: '',
  active: false,
  discarded: true,
  windowId: 1,
  index: 0,
  groupId: -1,
};

const baseSettings = {
  showFrozenIndicators: true,
  showAudioIndicators: 'off' as const,
  vaultIndicatorStyle: 'off' as const,
  vaultIndicatorColor: '#00d4ff',
};

describe('TabIndicators', () => {
  it('uses the default indicator icon size', () => {
    const { container } = render(<TabIndicators tab={baseTab} settings={baseSettings} />);
    expect(container.querySelector('svg')).toHaveAttribute('width', '14');
  });

  it('applies custom indicator icon size', () => {
    const { container } = render(
      <TabIndicators tab={baseTab} settings={{ ...baseSettings, tabIndicatorIconSize: 20 }} />
    );
    expect(container.querySelector('svg')).toHaveAttribute('width', '20');
  });
});

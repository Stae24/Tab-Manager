import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { TabIndicators } from '../TabIndicators';
import type { Tab, VaultTab } from '../../types/index';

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
  restoreFrozenState: true,
  vaultIndicatorStyle: 'off' as const,
  vaultIndicatorColor: '#00d4ff',
};

const vaultTabBase: VaultTab = {
  id: 'vault-tab-1',
  title: 'Saved Tab',
  url: 'https://example.com',
  favicon: '',
  savedAt: 1,
  originalId: 1,
  wasFrozen: true,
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

  it('shows the frozen indicator for a frozen vault tab when keep frozen state is on', () => {
    const { container } = render(<TabIndicators tab={vaultTabBase} settings={baseSettings} />);
    expect(container.querySelector('svg')).toBeTruthy();
  });

  it('hides the frozen indicator for a vault tab when keep frozen state is off', () => {
    const { container } = render(
      <TabIndicators tab={vaultTabBase} settings={{ ...baseSettings, restoreFrozenState: false }} />
    );
    expect(container.querySelector('svg')).toBeNull();
  });

  it('hides the frozen indicator for a vault tab when frozen indicators are off', () => {
    const { container } = render(
      <TabIndicators tab={vaultTabBase} settings={{ ...baseSettings, showFrozenIndicators: false }} />
    );
    expect(container.querySelector('svg')).toBeNull();
  });
});

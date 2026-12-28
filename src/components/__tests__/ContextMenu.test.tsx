import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';

interface MockMenuSettings {
  contextMenuItemPaddingX?: number;
  contextMenuItemPaddingY?: number;
  contextMenuItemFontSize?: number;
  contextMenuItemGap?: number;
}

let mockSettings: MockMenuSettings = {};

vi.mock('../../store/useStore', () => ({
  useStore: (selector: (state: { appearanceSettings: MockMenuSettings }) => unknown) =>
    selector({ appearanceSettings: mockSettings }),
}));

describe('ContextMenu', () => {
  let ContextMenu: typeof import('../ContextMenu').ContextMenu;

  beforeEach(async () => {
    vi.resetModules();
    mockSettings = {};
    const module = await import('../ContextMenu');
    ContextMenu = module.ContextMenu;
  });

  const getMenu = () => document.querySelector('.gx-context-menu') as HTMLElement;

  it('sets default item CSS variables when settings are missing', () => {
    render(
      <ContextMenu show={true} x={10} y={10} onClose={vi.fn()}>
        <button>Item</button>
      </ContextMenu>
    );

    const menu = getMenu();
    expect(menu).toBeTruthy();
    expect(menu.style.getPropertyValue('--gx-menu-item-px')).toBe('8px');
    expect(menu.style.getPropertyValue('--gx-menu-item-py')).toBe('4px');
    expect(menu.style.getPropertyValue('--gx-menu-item-font-size')).toBe('10px');
    expect(menu.style.getPropertyValue('--gx-menu-item-gap')).toBe('8px');
  });

  it('applies custom context menu item settings as CSS variables', () => {
    mockSettings = {
      contextMenuItemPaddingX: 14,
      contextMenuItemPaddingY: 6,
      contextMenuItemFontSize: 13,
      contextMenuItemGap: 11,
    };

    render(
      <ContextMenu show={true} x={10} y={10} onClose={vi.fn()}>
        <button>Item</button>
      </ContextMenu>
    );

    const menu = getMenu();
    expect(menu.style.getPropertyValue('--gx-menu-item-px')).toBe('14px');
    expect(menu.style.getPropertyValue('--gx-menu-item-py')).toBe('6px');
    expect(menu.style.getPropertyValue('--gx-menu-item-font-size')).toBe('13px');
    expect(menu.style.getPropertyValue('--gx-menu-item-gap')).toBe('11px');
  });

  it('renders nothing when show is false', () => {
    render(
      <ContextMenu show={false} x={10} y={10} onClose={vi.fn()}>
        <button>Item</button>
      </ContextMenu>
    );

    expect(getMenu()).toBeNull();
  });
});

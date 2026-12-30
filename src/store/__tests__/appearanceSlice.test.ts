import { describe, it, expect, vi, beforeEach } from 'vitest';
import { create } from 'zustand';
import { createAppearanceSlice, type AppearanceSlice } from '../slices/useAppearanceSlice';
import { defaultAppearanceSettings } from '../utils';
import { THEME_DEFINITIONS } from '../../utils/themeDefs';

vi.mock('../../services/settingsService', () => ({
  settingsService: { saveSettings: vi.fn() },
}));

const createTestStore = () =>
  create<AppearanceSlice>()((...args) => ({ ...createAppearanceSlice(...args) }));

describe('appearance slice', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('dark'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    document.documentElement.removeAttribute('data-animation-intensity');
    document.documentElement.classList.remove('dark');
    for (const prop of ['--base-border', '--base-gray', '--base-dark', '--base-text', '--gx-accent']) {
      document.documentElement.style.removeProperty(prop);
    }
  });

  it('drives --base-border from borders and --base-gray from panels', () => {
    const store = createTestStore();
    store.getState().setAppearanceSettings({ ...defaultAppearanceSettings, theme: 'dark-pro' });

    expect(document.documentElement.style.getPropertyValue('--base-border')).toBe(THEME_DEFINITIONS['dark-pro'].border);
    expect(document.documentElement.style.getPropertyValue('--base-gray')).toBe(THEME_DEFINITIONS['dark-pro'].panel);

    store.getState().setAppearanceSettings({
      themeElements: { ...defaultAppearanceSettings.themeElements, borders: false },
    });
    expect(document.documentElement.style.getPropertyValue('--base-border')).toBe(THEME_DEFINITIONS.dark.border);
    expect(document.documentElement.style.getPropertyValue('--base-gray')).toBe(THEME_DEFINITIONS['dark-pro'].panel);

    store.getState().setAppearanceSettings({
      themeElements: { ...defaultAppearanceSettings.themeElements, borders: true, panels: false },
    });
    expect(document.documentElement.style.getPropertyValue('--base-border')).toBe(THEME_DEFINITIONS['dark-pro'].border);
    expect(document.documentElement.style.getPropertyValue('--base-gray')).toBe(THEME_DEFINITIONS.dark.panel);
  });

  it('sets and clears the animation intensity attribute', () => {
    const store = createTestStore();

    store.getState().setAppearanceSettings({ ...defaultAppearanceSettings, animationIntensity: 'subtle' });
    expect(document.documentElement.dataset.animationIntensity).toBe('subtle');

    store.getState().setAppearanceSettings({ animationIntensity: 'off' });
    expect(document.documentElement.dataset.animationIntensity).toBe('off');

    store.getState().setAppearanceSettings({ animationIntensity: 'full' });
    expect(document.documentElement.hasAttribute('data-animation-intensity')).toBe(false);
  });

  it('clears a stale animation attribute when full intensity is applied', () => {
    document.documentElement.dataset.animationIntensity = 'off';
    const store = createTestStore();
    store.getState().setAppearanceSettings({ ...defaultAppearanceSettings, animationIntensity: 'full' });
    expect(document.documentElement.hasAttribute('data-animation-intensity')).toBe(false);
  });
});

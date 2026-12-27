import { describe, it, expect } from 'vitest';
import type { LiveItem, Tab, VaultIndicatorStyle, VaultItem, VaultTab } from '../../types/index';
import {
  getLiveUrlIndex,
  getVaultUrlIndex,
  hasAnyLiveUrl,
  hasAnyVaultUrl,
  isLiveUrlOpen,
  isValidVaultIndicatorBorderWidth,
  isValidVaultIndicatorColor,
  isVaultIndicatorStyle,
  isVaultUrlSaved,
  normalizeVaultUrl,
  sanitizeVaultIndicatorBorderWidth,
  sanitizeVaultIndicatorColor,
} from '../vaultConnection';

const makeTab = (url: string, id = 'live-tab-1'): Tab => ({
  id,
  title: 'Tab',
  url,
  favicon: '',
  active: false,
  discarded: false,
  windowId: 1,
  index: 0,
  groupId: -1,
});

const makeVaultTab = (url: string, id = 'vault-tab-1-1'): VaultTab => ({
  id,
  title: 'Saved Tab',
  url,
  favicon: '',
  savedAt: 1,
  originalId: 1,
});

describe('normalizeVaultUrl', () => {
  it('lowercases protocol, host and path, and removes trailing slashes and fragments', () => {
    expect(normalizeVaultUrl('HTTPS://Example.com/Path/?q=1#section')).toBe('https://example.com/path?q=1');
  });

  it('treats trailing slash and fragment variants as the same URL', () => {
    expect(normalizeVaultUrl('https://example.com/path#one')).toBe(normalizeVaultUrl('https://example.com/path/'));
  });

  it('keeps query strings and considers different queries distinct', () => {
    expect(normalizeVaultUrl('https://example.com/path?page=1')).not.toBe(
      normalizeVaultUrl('https://example.com/path?page=2')
    );
  });

  it('keeps http/https distinct but equates www/non-www variants like vault storage', () => {
    expect(normalizeVaultUrl('http://example.com')).not.toBe(normalizeVaultUrl('https://example.com'));
    expect(normalizeVaultUrl('https://www.example.com')).toBe(normalizeVaultUrl('https://example.com'));
  });

  it('ignores tracking parameters like vault storage', () => {
    expect(normalizeVaultUrl('https://www.youtube.com/watch?v=abc&utm_source=test')).toBe(
      normalizeVaultUrl('https://youtube.com/watch?v=abc')
    );
  });

  it('ignores empty and blank URLs', () => {
    expect(normalizeVaultUrl('')).toBe('');
    expect(normalizeVaultUrl('   ')).toBe('');
    expect(normalizeVaultUrl(undefined)).toBe('');
  });

  it('falls back to trimming, removing fragments, trailing slashes and casing for non-URL strings', () => {
    expect(normalizeVaultUrl('Example.COM/Path/#anchor')).toBe('example.com/path');
  });
});

describe('vault connection indexes', () => {
  it('indexes top-level vault tabs and tabs inside vault groups', () => {
    const vault: VaultItem[] = [
      makeVaultTab('https://example.com/a'),
      {
        id: 'vault-group-1-1',
        title: 'Group',
        color: 'blue',
        collapsed: false,
        savedAt: 1,
        originalId: 1,
        tabs: [makeVaultTab('https://example.com/b', 'vault-tab-2-1')],
      },
    ];

    expect(isVaultUrlSaved('https://example.com/a/', vault)).toBe(true);
    expect(isVaultUrlSaved('https://EXAMPLE.com/b#frag', vault)).toBe(true);
    expect(isVaultUrlSaved('https://example.com/c', vault)).toBe(false);
  });

  it('matches a persisted normalized vault URL against the original live URL', () => {
    const vault: VaultItem[] = [makeVaultTab('https://youtube.com/watch?v=abc')];

    expect(isVaultUrlSaved('https://www.youtube.com/watch?v=abc&utm_source=test', vault)).toBe(true);
  });

  it('indexes top-level live tabs and tabs inside live groups', () => {
    const islands: LiveItem[] = [
      makeTab('https://example.com/a'),
      {
        id: 'live-group-1',
        title: 'Group',
        color: 'blue',
        collapsed: false,
        tabs: [makeTab('https://example.com/b', 'live-tab-2')],
      },
    ];

    expect(isLiveUrlOpen('https://example.com/a', islands)).toBe(true);
    expect(isLiveUrlOpen('https://example.com/b#frag', islands)).toBe(true);
    expect(isLiveUrlOpen('https://example.com/c', islands)).toBe(false);
  });

  it('never matches empty URLs', () => {
    const vault: VaultItem[] = [makeVaultTab('')];
    const islands: LiveItem[] = [makeTab('')];

    expect(isVaultUrlSaved('', vault)).toBe(false);
    expect(isLiveUrlOpen('', islands)).toBe(false);
  });

  it('caches indexes by array reference and invalidates on a new array', () => {
    const vault: VaultItem[] = [makeVaultTab('https://example.com/a')];
    const firstIndex = getVaultUrlIndex(vault);
    expect(getVaultUrlIndex(vault)).toBe(firstIndex);

    const updatedVault: VaultItem[] = [...vault, makeVaultTab('https://example.com/b', 'vault-tab-2-1')];
    const updatedIndex = getVaultUrlIndex(updatedVault);
    expect(updatedIndex).not.toBe(firstIndex);
    expect(updatedIndex.has('https://example.com/b')).toBe(true);
    expect(firstIndex.has('https://example.com/b')).toBe(false);

    const islands: LiveItem[] = [makeTab('https://example.com/a')];
    const firstLiveIndex = getLiveUrlIndex(islands);
    expect(getLiveUrlIndex(islands)).toBe(firstLiveIndex);
    expect(getLiveUrlIndex([...islands])).not.toBe(firstLiveIndex);
  });

  it('checks all tabs in a group against the other side', () => {
    const vault: VaultItem[] = [makeVaultTab('https://example.com/b')];
    const islands: LiveItem[] = [makeTab('https://example.com/a')];

    expect(hasAnyVaultUrl([{ url: 'https://example.com/a' }, { url: 'https://example.com/b/' }], vault)).toBe(true);
    expect(hasAnyVaultUrl([{ url: 'https://example.com/c' }], vault)).toBe(false);
    expect(hasAnyVaultUrl([], vault)).toBe(false);
    expect(hasAnyLiveUrl([{ url: 'https://example.com/a' }], islands)).toBe(true);
    expect(hasAnyLiveUrl([{ url: 'https://example.com/b' }], islands)).toBe(false);
  });
});

describe('vault indicator sanitizers', () => {
  it('validates indicator styles', () => {
    const styles: VaultIndicatorStyle[] = ['off', 'icon', 'dot', 'border'];
    styles.forEach((style) => expect(isVaultIndicatorStyle(style)).toBe(true));
    expect(isVaultIndicatorStyle('glow')).toBe(false);
    expect(isVaultIndicatorStyle(undefined)).toBe(false);
  });

  it('accepts six and three digit hex colors and falls back to cyan', () => {
    expect(isValidVaultIndicatorColor('#12ab34')).toBe(true);
    expect(isValidVaultIndicatorColor('#abc')).toBe(true);
    expect(isValidVaultIndicatorColor('red')).toBe(false);
    expect(sanitizeVaultIndicatorColor('#123456')).toBe('#123456');
    expect(sanitizeVaultIndicatorColor('invalid')).toBe('#00d4ff');
  });

  it('validates and clamps border thickness to whole pixels', () => {
    expect(isValidVaultIndicatorBorderWidth(1)).toBe(true);
    expect(isValidVaultIndicatorBorderWidth(4)).toBe(true);
    expect(isValidVaultIndicatorBorderWidth(5)).toBe(false);
    expect(isValidVaultIndicatorBorderWidth('2')).toBe(false);
    expect(sanitizeVaultIndicatorBorderWidth(2.4)).toBe(2);
    expect(sanitizeVaultIndicatorBorderWidth(9)).toBe(4);
    expect(sanitizeVaultIndicatorBorderWidth(0)).toBe(1);
    expect(sanitizeVaultIndicatorBorderWidth('bad')).toBe(2);
  });
});

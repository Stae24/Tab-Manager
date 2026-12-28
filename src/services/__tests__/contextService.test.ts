import { describe, it, expect, vi } from 'vitest';
import { contextService } from '../contextService';

describe('contextService', () => {
  it('returns the current Chrome tab', async () => {
    const tab = { id: 7, url: 'https://example.com' };
    const getCurrent = vi.fn().mockResolvedValue(tab);
    Object.defineProperty(chrome.tabs, 'getCurrent', { value: getCurrent, configurable: true });

    await expect(contextService.getCurrentTab()).resolves.toEqual(tab);
    expect(getCurrent).toHaveBeenCalledTimes(1);
  });
});

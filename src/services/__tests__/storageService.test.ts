import { describe, it, expect, vi, beforeEach } from 'vitest';
import { storageService } from '../storageService';

const syncGet = vi.fn();
const syncSet = vi.fn();
const localGet = vi.fn();
const localSet = vi.fn();

const chromeMock = {
  storage: {
    sync: { get: syncGet, set: syncSet },
    local: { get: localGet, set: localSet },
  },
};

Object.defineProperty(globalThis, 'chrome', {
  value: chromeMock,
  writable: true,
  configurable: true,
});

describe('storageService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads sync keys', async () => {
    syncGet.mockResolvedValue({ appearanceSettings: { theme: 'dark' } });
    await expect(storageService.getSync(['appearanceSettings'])).resolves.toEqual({
      appearanceSettings: { theme: 'dark' },
    });
    expect(syncGet).toHaveBeenCalledWith(['appearanceSettings']);
  });

  it('writes sync items', async () => {
    syncSet.mockResolvedValue(undefined);
    await storageService.setSync({ key: 'value' });
    expect(syncSet).toHaveBeenCalledWith({ key: 'value' });
  });

  it('reads local keys', async () => {
    localGet.mockResolvedValue({ local: 1 });
    await expect(storageService.getLocal(null)).resolves.toEqual({ local: 1 });
    expect(localGet).toHaveBeenCalledWith(null);
  });

  it('writes local items', async () => {
    localSet.mockResolvedValue(undefined);
    await storageService.setLocal({ key: 'value' });
    expect(localSet).toHaveBeenCalledWith({ key: 'value' });
  });
});

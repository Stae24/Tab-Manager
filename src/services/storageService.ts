export const storageService = {
  getSync: (keys: string[] | null): Promise<Record<string, unknown>> =>
    chrome.storage.sync.get(keys) as Promise<Record<string, unknown>>,

  setSync: (items: object): Promise<void> => chrome.storage.sync.set(items),

  getLocal: (keys: string[] | null): Promise<Record<string, unknown>> =>
    chrome.storage.local.get(keys) as Promise<Record<string, unknown>>,

  setLocal: (items: object): Promise<void> => chrome.storage.local.set(items),

  getSession: (keys: string[] | null): Promise<Record<string, unknown>> =>
    chrome.storage.session.get(keys) as Promise<Record<string, unknown>>,

  setSession: (items: object): Promise<void> => chrome.storage.session.set(items)
};

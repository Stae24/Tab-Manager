export const contextService = {
  getCurrentTab: (): Promise<chrome.tabs.Tab | undefined> => chrome.tabs.getCurrent()
};

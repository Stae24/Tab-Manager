export interface RuntimeMessage {
  type: string;
  tabId?: number;
  groupId?: number;
  [key: string]: unknown;
}

export const messageService = {
  send: (message: unknown): Promise<unknown> => chrome.runtime.sendMessage(message),

  onMessage: (listener: (message: RuntimeMessage) => void): (() => void) => {
    const handler = (message: unknown) => {
      if (message && typeof message === 'object' && 'type' in message) {
        listener(message as RuntimeMessage);
      }
    };
    chrome.runtime.onMessage.addListener(handler);
    return () => chrome.runtime.onMessage.removeListener(handler);
  }
};

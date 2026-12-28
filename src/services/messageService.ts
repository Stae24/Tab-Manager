export interface RuntimeMessage {
  type: string;
  tabId?: number;
  groupId?: number;
  [key: string]: unknown;
}

export interface SendMessageOptions {
  ignoreNoReceiver?: boolean;
}

const isNoReceiverError = (message: string): boolean =>
  message.includes('Receiving end does not exist') ||
  message.includes('Could not establish connection');

export const messageService = {
  send: async (message: unknown, options?: SendMessageOptions): Promise<unknown> => {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (options?.ignoreNoReceiver && isNoReceiverError(errorMessage)) {
        return undefined;
      }
      throw error;
    }
  },

  onMessage: (listener: (message: RuntimeMessage) => void): (() => void) => {
    const handler = (message: unknown) => {
      if (
        message &&
        typeof message === 'object' &&
        'type' in message &&
        typeof message.type === 'string'
      ) {
        listener(message as RuntimeMessage);
      }
    };
    chrome.runtime.onMessage.addListener(handler);
    return () => chrome.runtime.onMessage.removeListener(handler);
  }
};

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { messageService } from '../messageService';

const addListener = vi.fn();
const removeListener = vi.fn();
const sendMessage = vi.fn();

const chromeMock = {
  runtime: {
    sendMessage,
    onMessage: { addListener, removeListener },
  },
};

Object.defineProperty(globalThis, 'chrome', {
  value: chromeMock,
  writable: true,
  configurable: true,
});

describe('messageService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends a message through chrome.runtime.sendMessage', async () => {
    sendMessage.mockResolvedValue('ok');
    await expect(messageService.send({ type: 'PING' })).resolves.toBe('ok');
    expect(sendMessage).toHaveBeenCalledWith({ type: 'PING' });
  });

  it('delivers typed messages to the listener', () => {
    const listener = vi.fn();
    messageService.onMessage(listener);

    expect(addListener).toHaveBeenCalledTimes(1);
    const handler = addListener.mock.calls[0][0] as (message: unknown) => void;
    handler({ type: 'REFRESH_TABS' });
    expect(listener).toHaveBeenCalledWith({ type: 'REFRESH_TABS' });
  });

  it('ignores values that are not message objects with a type', () => {
    const listener = vi.fn();
    messageService.onMessage(listener);
    const handler = addListener.mock.calls[0][0] as (message: unknown) => void;

    handler(null);
    handler('text');
    handler({ noType: true });
    expect(listener).not.toHaveBeenCalled();
  });

  it('removes the same handler when unsubscribed', () => {
    const unsubscribe = messageService.onMessage(vi.fn());
    const handler = addListener.mock.calls[0][0];
    unsubscribe();
    expect(removeListener).toHaveBeenCalledWith(handler);
  });
});

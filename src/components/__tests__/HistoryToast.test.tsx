import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { HistoryToast } from '../HistoryToast';
import { useStore } from '../../store/useStore';

vi.mock('../../store/useStore', () => ({
  useStore: vi.fn(),
}));

type MockFn = ReturnType<typeof vi.fn>;
function asMock<T>(fn: T): MockFn {
  return fn as unknown as MockFn;
}

describe('HistoryToast', () => {
  it('renders the full warning message', () => {
    const state = {
      historyToast: {
        id: 'toast-1',
        kind: 'warning' as const,
        message: 'Fixed 2 invalid settings: Theme and Tab Gap',
        canUndo: false,
      },
      dismissHistoryToast: vi.fn(),
      undo: vi.fn(),
    };
    asMock(useStore).mockImplementation((selector: (s: typeof state) => unknown) => selector(state));

    render(<HistoryToast />);

    const message = screen.getByText('Fixed 2 invalid settings: Theme and Tab Gap');
    expect(message).toBeInTheDocument();
    expect(message).toHaveClass('break-words');
  });
});

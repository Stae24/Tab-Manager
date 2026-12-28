import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';

let mockDialogPadding: number | undefined;
const mockSetAppearanceSettings = vi.fn();

vi.mock('../../store/useStore', () => ({
  useStore: (selector: (state: { appearanceSettings: { dialogPadding?: number }; setAppearanceSettings: typeof mockSetAppearanceSettings }) => unknown) =>
    selector({
      appearanceSettings: { dialogPadding: mockDialogPadding },
      setAppearanceSettings: mockSetAppearanceSettings,
    }),
}));

describe('ConfirmCloseDialog', () => {
  let ConfirmCloseDialog: typeof import('../ConfirmCloseDialog').ConfirmCloseDialog;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();
    mockDialogPadding = undefined;
    const module = await import('../ConfirmCloseDialog');
    ConfirmCloseDialog = module.ConfirmCloseDialog;
  });

  it('uses the default dialog padding when not set', () => {
    render(<ConfirmCloseDialog open={true} count={2} onConfirm={vi.fn()} onCancel={vi.fn()} />);

    const dialog = screen.getByRole('dialog');
    expect(dialog.style.padding).toBe('16px');
  });

  it('applies custom dialog padding', () => {
    mockDialogPadding = 24;

    render(<ConfirmCloseDialog open={true} count={2} onConfirm={vi.fn()} onCancel={vi.fn()} />);

    const dialog = screen.getByRole('dialog');
    expect(dialog.style.padding).toBe('24px');
  });

  it('calls onConfirm when the confirm button is clicked', () => {
    const onConfirm = vi.fn();
    render(<ConfirmCloseDialog open={true} count={1} onConfirm={onConfirm} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByText('Close Tabs'));

    expect(onConfirm).toHaveBeenCalled();
  });
});

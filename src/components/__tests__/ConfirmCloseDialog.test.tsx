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

  it('has an accessible name linked to the visible question', () => {
    render(<ConfirmCloseDialog open={true} count={2} onConfirm={vi.fn()} onCancel={vi.fn()} />);

    const dialog = screen.getByRole('dialog', { name: 'Close 2 other tabs?' });
    expect(dialog).toHaveAttribute('aria-labelledby', 'confirm-close-dialog-title');
    expect(document.getElementById('confirm-close-dialog-title')).toHaveTextContent('Close 2 other tabs?');
  });

  it('focuses Cancel on open and restores focus on close', () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();

    const { rerender } = render(
      <ConfirmCloseDialog open={true} count={2} onConfirm={vi.fn()} onCancel={vi.fn()} />
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();

    rerender(<ConfirmCloseDialog open={false} count={2} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(trigger).toHaveFocus();
    trigger.remove();
  });

  it('keeps Tab navigation inside the dialog', () => {
    render(<ConfirmCloseDialog open={true} count={2} onConfirm={vi.fn()} onCancel={vi.fn()} />);

    const checkbox = screen.getByRole('checkbox');
    const closeButton = screen.getByRole('button', { name: 'Close Tabs' });

    closeButton.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(checkbox).toHaveFocus();

    checkbox.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(closeButton).toHaveFocus();
  });
});

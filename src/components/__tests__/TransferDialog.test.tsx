import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import React from 'react';

import { TransferDialog } from '../TransferDialog';
import { defaultAppearanceSettings } from '../../store/utils';

const mockStore = {
  islands: [],
  vault: [],
  importToVault: vi.fn(),
  appearanceSettings: defaultAppearanceSettings,
};

vi.mock('../../store/useStore', () => ({
  useStore: (selector?: (state: typeof mockStore) => unknown) =>
    selector ? selector(mockStore) : mockStore,
}));

describe('TransferDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the export tab in a modal dialog', () => {
    render(<TransferDialog initialTab="export" onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('tab', { name: 'Export' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Import' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'transfer-export-panel');
    expect(screen.getByText('What to export')).toBeInTheDocument();
  });

  it('renders the import tab in a modal dialog', () => {
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('tab', { name: 'Import' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Export' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'transfer-import-panel');
    expect(screen.getByText('Drop a Tab Manager file here')).toBeInTheDocument();
  });

  it('calls onClose on Escape', async () => {
    const onClose = vi.fn();
    render(<TransferDialog initialTab="export" onClose={onClose} />);

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when the backdrop is clicked', async () => {
    const onClose = vi.fn();
    const { container } = render(<TransferDialog initialTab="export" onClose={onClose} />);
    const backdrop = container.firstElementChild;
    expect(backdrop).not.toBeNull();

    await userEvent.click(backdrop as Element);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

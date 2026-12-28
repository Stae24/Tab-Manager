import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import React from 'react';

import { TransferDialog } from '../TransferDialog';
import { defaultAppearanceSettings } from '../../store/utils';
import type { LiveItem, VaultItem } from '../../types';

const { transferFilesMock, transferServiceMock } = vi.hoisted(() => ({
  transferFilesMock: {
    downloadTextFile: vi.fn(),
    copyTextToClipboard: vi.fn(),
  },
  transferServiceMock: {
    captureCurrentWindowId: vi.fn(),
    importToWindow: vi.fn(),
  },
}));

const mockStore = {
  islands: [] as LiveItem[],
  vault: [] as VaultItem[],
  importToVault: vi.fn(),
  appearanceSettings: defaultAppearanceSettings,
  syncLiveTabs: vi.fn(),
};

vi.mock('../../store/useStore', () => {
  const useStore = (selector?: (state: typeof mockStore) => unknown) =>
    selector ? selector(mockStore) : mockStore;
  (useStore as unknown as { getState: () => typeof mockStore }).getState = () => mockStore;
  return { useStore };
});

vi.mock('../../utils/transferFiles', () => ({
  TRANSFER_JSON_MIME: 'application/json',
  CSV_MIME: 'text/csv',
  MARKDOWN_MIME: 'text/markdown',
  downloadTextFile: transferFilesMock.downloadTextFile,
  copyTextToClipboard: transferFilesMock.copyTextToClipboard,
  readTextFile: vi.fn(),
}));

vi.mock('../../services/transferService', () => ({
  transferService: transferServiceMock,
}));

const liveTab = {
  id: 'live-tab-1',
  title: 'Live',
  url: 'https://live.test',
  favicon: '',
  active: false,
  discarded: false,
  windowId: 1,
  index: 0,
  groupId: -1,
  muted: false,
  pinned: false,
  audible: false,
};

const vaultTab = {
  id: 'vault-tab-1',
  title: 'Saved',
  url: 'https://saved.test',
  favicon: '',
  savedAt: 1,
  originalId: 1,
};

const validExport = JSON.stringify({
  format: 'tab-manager-transfer',
  version: 1,
  exportedAt: '',
  vault: { items: [{ title: 'Imported', url: 'https://imported.test' }] },
});

describe('TransferDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.islands = [liveTab];
    mockStore.vault = [vaultTab];
    mockStore.importToVault.mockResolvedValue({ success: true, addedGroups: 0, addedTabs: 1, skippedDuplicates: 0 });
    transferFilesMock.copyTextToClipboard.mockResolvedValue(true);
    transferServiceMock.captureCurrentWindowId.mockResolvedValue(1);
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

  it('downloads the Tab Manager file and reports the filename', async () => {
    render(<TransferDialog initialTab="export" onClose={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: /Download file/ }));

    expect(transferFilesMock.downloadTextFile).toHaveBeenCalledTimes(1);
    const [content, fileName, mime] = transferFilesMock.downloadTextFile.mock.calls[0];
    expect(JSON.parse(content as string)).toMatchObject({
      format: 'tab-manager-transfer',
      version: 1,
      live: { items: [expect.objectContaining({ title: 'Live', url: 'https://live.test' })] },
      vault: { items: [expect.objectContaining({ title: 'Saved', url: 'https://saved.test' })] },
    });
    expect(fileName).toMatch(/^all-\d{4}-\d{2}-\d{2}\.tabmanager\.json$/);
    expect(mime).toBe('application/json');
    expect(screen.getByText(`Downloaded ${fileName}`)).toBeInTheDocument();
  });

  it('downloads CSV and Markdown read-only lists', async () => {
    render(<TransferDialog initialTab="export" onClose={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: 'CSV' }));
    await userEvent.click(screen.getByRole('button', { name: 'Markdown' }));

    expect(transferFilesMock.downloadTextFile).toHaveBeenCalledTimes(2);
    const [csvContent, csvName, csvMime] = transferFilesMock.downloadTextFile.mock.calls[0];
    expect(String(csvContent).startsWith('\uFEFF')).toBe(true);
    expect(String(csvContent)).toContain('https://live.test');
    expect(String(csvContent)).toContain('https://saved.test');
    expect(csvName).toMatch(/^all-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(csvMime).toBe('text/csv');

    const [mdContent, mdName, mdMime] = transferFilesMock.downloadTextFile.mock.calls[1];
    expect(mdContent).toContain('https://live.test');
    expect(mdName).toMatch(/^all-\d{4}-\d{2}-\d{2}\.md$/);
    expect(mdMime).toBe('text/markdown');
  });

  it('exports only the selected source', async () => {
    render(<TransferDialog initialTab="export" onClose={vi.fn()} />);

    const vaultOption = screen.getByRole('button', { name: /Vault/ });
    await userEvent.click(vaultOption);
    expect(vaultOption).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: /Download file/ }));

    const [content, fileName] = transferFilesMock.downloadTextFile.mock.calls[0];
    const parsed = JSON.parse(content as string);
    expect(parsed.live).toBeUndefined();
    expect(parsed.vault).toBeDefined();
    expect(fileName).toMatch(/^vault-\d{4}-\d{2}-\d{2}\.tabmanager\.json$/);
  });

  it('marks the export as copied when clipboard access succeeds', async () => {
    render(<TransferDialog initialTab="export" onClose={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: /^Copy$/ }));

    expect(transferFilesMock.copyTextToClipboard).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Copied. Paste it into a message or the Import tab.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copied/ })).toBeInTheDocument();
  });

  it('falls back to manual copy when clipboard access fails', async () => {
    transferFilesMock.copyTextToClipboard.mockResolvedValue(false);
    render(<TransferDialog initialTab="export" onClose={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: /^Copy$/ }));

    expect(screen.getByText('Clipboard access was blocked. Select the text below and copy it manually.')).toBeInTheDocument();
    const manual = screen.getByLabelText('Export contents to copy manually') as HTMLTextAreaElement;
    expect(JSON.parse(manual.value).format).toBe('tab-manager-transfer');
  });

  it('shows an error for invalid pasted imports', async () => {
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Paste shared export'), { target: { value: 'not a valid export' } });
    await userEvent.click(screen.getByRole('button', { name: /Preview pasted text/ }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      "This isn't valid JSON. Make sure you copied the complete export."
    );
    expect(screen.queryByRole('button', { name: 'Add to vault' })).not.toBeInTheDocument();
  });

  it('previews and imports pasted tabs into the vault', async () => {
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Paste shared export'), { target: { value: validExport } });
    await userEvent.click(screen.getByRole('button', { name: /Preview pasted text/ }));

    expect(screen.getByText('Imported')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Add to vault/ }));

    expect(mockStore.importToVault).toHaveBeenCalledWith(
      [expect.objectContaining({ title: 'Imported', url: 'https://imported.test' })],
      { skipExisting: false }
    );
    expect(screen.getByText('Import complete')).toBeInTheDocument();
    expect(screen.getByText('Added 1 tab to your vault.')).toBeInTheDocument();
  });

  it('shows an import error when saving to the vault fails', async () => {
    mockStore.importToVault.mockResolvedValue({ success: false, error: 'QUOTA_EXCEEDED' });
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Paste shared export'), { target: { value: validExport } });
    await userEvent.click(screen.getByRole('button', { name: /Preview pasted text/ }));
    await userEvent.click(screen.getByRole('button', { name: /Add to vault/ }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'There is not enough storage space to add this import. Your vault was not changed.'
    );
  });
});

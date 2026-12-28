import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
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
    readTextFile: vi.fn(),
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
  replaceVault: vi.fn(),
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
  readTextFile: transferFilesMock.readTextFile,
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
    vi.resetAllMocks();
    mockStore.islands = [liveTab];
    mockStore.vault = [vaultTab];
    mockStore.importToVault.mockResolvedValue({ success: true, addedGroups: 0, addedTabs: 1, skippedDuplicates: 0 });
    mockStore.replaceVault.mockResolvedValue({ success: true, replacedGroups: 0, replacedTabs: 1 });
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

  const openReplacePreview = async (exportText: string = validExport) => {
    fireEvent.change(screen.getByLabelText('Paste shared export'), { target: { value: exportText } });
    await userEvent.click(screen.getByRole('button', { name: /Preview pasted text/ }));
  };

  const chooseReplaceDestination = async () => {
    await userEvent.click(screen.getByRole('radio', { name: /Replace vault/ }));
  };

  const openReplaceConfirm = async () => {
    await chooseReplaceDestination();
    await userEvent.click(screen.getByRole('button', { name: 'Replace vault...' }));
  };

  it('shows replace vault as a destination option that is not selected by default', async () => {
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview();

    expect(screen.getByRole('radio', { name: /Replace vault/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Add to vault/ })).toBeChecked();
    expect(screen.getByRole('button', { name: /Add to vault/ })).toBeEnabled();
  });

  it('asks for confirmation before replacing and lets the user cancel', async () => {
    const onClose = vi.fn();
    render(<TransferDialog initialTab="import" onClose={onClose} />);
    await openReplacePreview();

    await openReplaceConfirm();

    const confirmDialog = screen.getByRole('alertdialog');
    expect(confirmDialog).toHaveTextContent('Replace the vault?');
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(mockStore.replaceVault).not.toHaveBeenCalled();
    expect(mockStore.importToVault).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(mockStore.replaceVault).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Replace vault...' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Replace vault...' })).toHaveFocus();
    expect(screen.getByRole('radio', { name: /Replace vault/ })).toBeChecked();
  });

  it('closes only the replace confirmation on Escape', async () => {
    const onClose = vi.fn();
    render(<TransferDialog initialTab="import" onClose={onClose} />);
    await openReplacePreview();

    await openReplaceConfirm();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('replaces the vault after confirmation without downloading a backup', async () => {
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview();

    await openReplaceConfirm();
    await userEvent.click(screen.getByRole('button', { name: 'Replace vault' }));

    expect(mockStore.replaceVault).toHaveBeenCalledWith([
      expect.objectContaining({ title: 'Imported', url: 'https://imported.test' }),
    ]);
    expect(mockStore.importToVault).not.toHaveBeenCalled();
    expect(transferFilesMock.downloadTextFile).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByText('Vault replaced')).toBeInTheDocument();
    expect(screen.getByText('Replaced your vault with 1 tab.')).toBeInTheDocument();
  });

  it('backs up the current vault without closing the confirmation or replacing it', async () => {
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview();
    await openReplaceConfirm();

    await userEvent.click(screen.getByRole('button', { name: 'Backup Current Vault' }));

    expect(transferFilesMock.downloadTextFile).toHaveBeenCalledTimes(1);
    expect(mockStore.replaceVault).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    const [content, fileName, mime] = transferFilesMock.downloadTextFile.mock.calls[0];
    const backup = JSON.parse(content as string);
    expect(backup.vault.items).toEqual([
      expect.objectContaining({ title: 'Saved', url: 'https://saved.test' }),
    ]);
    expect(fileName).toMatch(/^vault-\d{4}-\d{2}-\d{2}\.tabmanager\.json$/);
    expect(mime).toBe('application/json');
    expect(screen.getByText(
      `Downloaded ${fileName}. Check your downloads before you replace the vault.`
    )).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Replace vault' }));
    expect(mockStore.replaceVault).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Vault replaced')).toBeInTheDocument();
    expect(screen.queryByText(/The previous vault was downloaded/)).not.toBeInTheDocument();
  });

  it('shows a backup download error inside the confirmation without replacing', async () => {
    transferFilesMock.downloadTextFile.mockImplementationOnce(() => {
      throw new Error('download blocked');
    });
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview();
    await openReplaceConfirm();

    await userEvent.click(screen.getByRole('button', { name: 'Backup Current Vault' }));

    expect(mockStore.replaceVault).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The vault backup file could not be downloaded. Check that downloads are allowed and try again. Your vault was not changed.'
    );

    await userEvent.click(screen.getByRole('button', { name: 'Replace vault' }));
    expect(mockStore.replaceVault).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Vault replaced')).toBeInTheDocument();
  });

  it('lets the user try the backup again after a blocked download', async () => {
    transferFilesMock.downloadTextFile.mockImplementationOnce(() => {
      throw new Error('download blocked');
    });
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview();
    await openReplaceConfirm();

    await userEvent.click(screen.getByRole('button', { name: 'Backup Current Vault' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The vault backup file could not be downloaded. Check that downloads are allowed and try again. Your vault was not changed.'
    );

    await userEvent.click(screen.getByRole('button', { name: 'Backup Current Vault' }));

    expect(transferFilesMock.downloadTextFile).toHaveBeenCalledTimes(2);
    expect(mockStore.replaceVault).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(
      /Downloaded vault-\d{4}-\d{2}-\d{2}\.tabmanager\.json\. Check your downloads before you replace the vault\./
    )).toBeInTheDocument();
  });

  it('shows an error and stays on the preview when replacing the vault fails', async () => {
    mockStore.replaceVault.mockResolvedValue({
      success: false,
      replacedGroups: 0,
      replacedTabs: 0,
      error: 'SYNC_FAILED',
    });
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview();

    await openReplaceConfirm();
    await userEvent.click(screen.getByRole('button', { name: 'Replace vault' }));

    expect(mockStore.replaceVault).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Vault replaced')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The vault could not be replaced. Your vault was not changed.'
    );
  });

  it('hides skip existing when replacing and resets replace when switching destination', async () => {
    const duplicateExport = JSON.stringify({
      format: 'tab-manager-transfer',
      version: 1,
      exportedAt: '',
      vault: { items: [{ title: 'Duplicate', url: 'https://saved.test' }] },
    });
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview(duplicateExport);

    expect(screen.getByRole('checkbox', { name: /already in the vault/ })).toBeInTheDocument();
    await chooseReplaceDestination();
    expect(screen.queryByRole('checkbox', { name: /already in the vault/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: /Open in new window/ }));
    expect(screen.getByRole('radio', { name: /Replace vault/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Open in new window/ })).toBeChecked();

    await userEvent.click(screen.getByRole('radio', { name: /Add to vault/ }));
    expect(screen.getByRole('radio', { name: /Replace vault/ })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /already in the vault/ })).toBeInTheDocument();
  });

  it('resets replace after the confirmation is closed and unchecks on a new import', async () => {
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview();

    await openReplaceConfirm();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await userEvent.click(screen.getByRole('button', { name: /Change/ }));
    await openReplacePreview();
    expect(screen.getByRole('radio', { name: /Replace vault/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Add to vault/ })).toBeChecked();
  });

  it('locks the confirmation while the vault is being replaced', async () => {
    let resolveReplace: ((value: { success: boolean; replacedGroups: number; replacedTabs: number }) => void) | undefined;
    mockStore.replaceVault.mockImplementation(
      () => new Promise((resolve) => { resolveReplace = resolve; })
    );
    const onClose = vi.fn();
    render(<TransferDialog initialTab="import" onClose={onClose} />);
    await openReplacePreview();

    await openReplaceConfirm();
    await userEvent.click(screen.getByRole('button', { name: 'Replace vault' }));

    expect(screen.getByRole('button', { name: 'Replacing...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Backup Current Vault' })).toBeDisabled();

    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    const confirmDialog = screen.getByRole('alertdialog');
    fireEvent.mouseDown(confirmDialog.parentElement as Element);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    await act(async () => {
      resolveReplace?.({ success: true, replacedGroups: 0, replacedTabs: 1 });
    });

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByText('Vault replaced')).toBeInTheDocument();
  });

  it('ignores a second replace click before state updates lock the buttons', async () => {
    let resolveReplace: ((value: { success: boolean; replacedGroups: number; replacedTabs: number }) => void) | undefined;
    mockStore.replaceVault.mockImplementation(
      () => new Promise((resolve) => { resolveReplace = resolve; })
    );
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview();

    await openReplaceConfirm();
    const confirmButton = screen.getByRole('button', { name: 'Replace vault' });

    act(() => {
      confirmButton.click();
      confirmButton.click();
    });

    expect(mockStore.replaceVault).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveReplace?.({ success: true, replacedGroups: 0, replacedTabs: 1 });
    });
    expect(screen.getByText('Vault replaced')).toBeInTheDocument();
  });

    it('can back up repeatedly and uses the latest vault state on each click', async () => {
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview();
    await openReplaceConfirm();

    mockStore.vault = [
      ...mockStore.vault,
      {
        id: 'vault-tab-2',
        title: 'Added later',
        url: 'https://later.test',
        favicon: '',
        savedAt: 2,
        originalId: 2,
      },
    ];
    await userEvent.click(screen.getByRole('button', { name: 'Backup Current Vault' }));

    mockStore.vault = [
      ...mockStore.vault,
      {
        id: 'vault-tab-3',
        title: 'Added third',
        url: 'https://third.test',
        favicon: '',
        savedAt: 3,
        originalId: 3,
      },
    ];
    await userEvent.click(screen.getByRole('button', { name: 'Backup Current Vault' }));

    expect(transferFilesMock.downloadTextFile).toHaveBeenCalledTimes(2);
    expect(mockStore.replaceVault).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    const first = JSON.parse(transferFilesMock.downloadTextFile.mock.calls[0][0] as string);
    const second = JSON.parse(transferFilesMock.downloadTextFile.mock.calls[1][0] as string);
    expect(first.vault.items.map((item: { url: string }) => item.url)).toEqual([
      'https://saved.test',
      'https://later.test',
    ]);
    expect(second.vault.items.map((item: { url: string }) => item.url)).toEqual([
      'https://saved.test',
      'https://later.test',
      'https://third.test',
    ]);
  });

  it('handles replacing an empty vault and backs up an empty vault file', async () => {
    mockStore.vault = [];
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview();
    await openReplaceConfirm();

    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'This replaces your empty vault with 1 tab from this import.'
    );

    await userEvent.click(screen.getByRole('button', { name: 'Backup Current Vault' }));

    expect(transferFilesMock.downloadTextFile).toHaveBeenCalledTimes(1);
    expect(mockStore.replaceVault).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    const [content] = transferFilesMock.downloadTextFile.mock.calls[0];
    expect(JSON.parse(content as string).vault.items).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: 'Replace vault' }));
    expect(mockStore.replaceVault).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Vault replaced')).toBeInTheDocument();
  });

  it('can retry replacing the vault after a failed replace', async () => {
    mockStore.replaceVault
      .mockResolvedValueOnce({ success: false, replacedGroups: 0, replacedTabs: 0, error: 'SYNC_FAILED' })
      .mockResolvedValueOnce({ success: true, replacedGroups: 0, replacedTabs: 1 });
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview();

    await openReplaceConfirm();
    await userEvent.click(screen.getByRole('button', { name: 'Replace vault' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The vault could not be replaced. Your vault was not changed.'
    );

    await userEvent.click(screen.getByRole('button', { name: 'Replace vault...' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Replace vault' }));

    expect(mockStore.replaceVault).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Vault replaced')).toBeInTheDocument();
  });

  it('shows a clear error when the import is empty for replace', async () => {
    mockStore.replaceVault.mockResolvedValue({
      success: false,
      replacedGroups: 0,
      replacedTabs: 0,
      error: 'EMPTY_IMPORT',
    });
    render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
    await openReplacePreview();

    await openReplaceConfirm();
    await userEvent.click(screen.getByRole('button', { name: 'Replace vault' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'This import has no items to put in the vault. Your vault was not changed.'
    );
  });

  describe('file reading', () => {
    it('reads a chosen file and opens the import preview', async () => {
      transferFilesMock.readTextFile.mockResolvedValue(validExport);
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      const file = new File([validExport], 'tabs.tabmanager.json', { type: 'application/json' });

      fireEvent.change(screen.getByLabelText('Choose a Tab Manager export file'), {
        target: { files: [file] },
      });

      expect(await screen.findByText('Imported')).toBeInTheDocument();
      expect(transferFilesMock.readTextFile).toHaveBeenCalledWith(file);
      expect(screen.getByText('tabs.tabmanager.json')).toBeInTheDocument();
      expect(transferServiceMock.captureCurrentWindowId).toHaveBeenCalledTimes(1);
    });

    it('reads a dropped file and opens the import preview', async () => {
      transferFilesMock.readTextFile.mockResolvedValue(validExport);
      const { container } = render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      const file = new File([validExport], 'dropped.tabmanager.json', { type: 'application/json' });
      const dropZone = screen.getByText('Drop a Tab Manager file here').parentElement;
      expect(dropZone).not.toBeNull();

      fireEvent.drop(dropZone as Element, {
        dataTransfer: { files: [file], types: ['Files'] },
      });

      expect(await screen.findByText('Imported')).toBeInTheDocument();
      expect(transferFilesMock.readTextFile).toHaveBeenCalledWith(file);
      expect(screen.getByText('dropped.tabmanager.json')).toBeInTheDocument();
      expect(container.firstElementChild).not.toBeNull();
    });

    it('locks the dialog while a chosen file is being read', async () => {
      let resolveRead: ((value: string) => void) | undefined;
      transferFilesMock.readTextFile.mockImplementation(
        () => new Promise<string>((resolve) => { resolveRead = resolve; })
      );
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      const file = new File([validExport], 'slow.tabmanager.json', { type: 'application/json' });

      fireEvent.change(screen.getByLabelText('Choose a Tab Manager export file'), {
        target: { files: [file] },
      });

      expect(screen.getByRole('button', { name: /Reading file/ })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Close transfer dialog' })).toBeDisabled();

      await act(async () => {
        resolveRead?.(validExport);
      });

      expect(await screen.findByText('Imported')).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Export' })).not.toBeDisabled();
    });

    it('rejects an oversized chosen file without reading it', async () => {
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);

      fireEvent.change(screen.getByLabelText('Choose a Tab Manager export file'), {
        target: { files: [{ name: 'huge.tabmanager.json', size: 10 * 1024 * 1024 + 1 }] },
      });

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'This export is too large. The maximum size is 10 MB.'
      );
      expect(transferFilesMock.readTextFile).not.toHaveBeenCalled();
      expect(screen.getByText('Drop a Tab Manager file here')).toBeInTheDocument();
    });

    it('shows an error when the chosen file cannot be read', async () => {
      transferFilesMock.readTextFile.mockRejectedValue(new Error('read-failed'));
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      const file = new File([validExport], 'broken.tabmanager.json', { type: 'application/json' });

      fireEvent.change(screen.getByLabelText('Choose a Tab Manager export file'), {
        target: { files: [file] },
      });

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'The file could not be read. It may have moved or become unavailable.'
      );
      expect(screen.queryByText('Imported')).not.toBeInTheDocument();
    });

    it('shows the size error when the file reader reports too-large', async () => {
      transferFilesMock.readTextFile.mockRejectedValue(new Error('too-large'));
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      const file = new File([validExport], 'race.tabmanager.json', { type: 'application/json' });

      fireEvent.change(screen.getByLabelText('Choose a Tab Manager export file'), {
        target: { files: [file] },
      });

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'This export is too large. The maximum size is 10 MB.'
      );
    });
  });

  describe('import preview', () => {
    it('truncates long previews and reports the remaining items', async () => {
      const items = Array.from({ length: 35 }, (_, index) => ({
        title: `Tab ${index + 1}`,
        url: `https://example${index + 1}.test`,
      }));
      const bigExport = JSON.stringify({
        format: 'tab-manager-transfer',
        version: 1,
        exportedAt: '',
        vault: { items },
      });
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);

      await openReplacePreview(bigExport);

      expect(screen.getByText('Tab 30')).toBeInTheDocument();
      expect(screen.queryByText('Tab 31')).not.toBeInTheDocument();
      expect(screen.getByText('+ 5 more items')).toBeInTheDocument();
    });

    it('renders group and tab details in the preview', async () => {
      const groupedExport = JSON.stringify({
        format: 'tab-manager-transfer',
        version: 1,
        exportedAt: '',
        live: {
          items: [
            {
              title: 'Work',
              color: 'blue',
              tabs: [
                { title: 'Docs', url: 'https://docs.test' },
                { title: 'Mail', url: 'https://mail.test' },
              ],
            },
            { title: 'Loose', url: 'https://loose.test' },
          ],
        },
      });
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);

      await openReplacePreview(groupedExport);

      expect(screen.getByText(/1 group and 3 tabs/)).toBeInTheDocument();
      expect(screen.getByText('Work')).toBeInTheDocument();
      expect(screen.getByText('2 tabs')).toBeInTheDocument();
      expect(screen.getByText('Loose')).toBeInTheDocument();
      expect(screen.getByText('loose.test')).toBeInTheDocument();
    });

    it('shows parse issue notes in the preview', async () => {
      const exportWithIssues = JSON.stringify({
        format: 'tab-manager-transfer',
        version: 1,
        exportedAt: '',
        vault: {
          items: [
            { title: 'Unsafe', url: 'javascript:alert(1)' },
            { title: 'Safe', url: 'https://safe.test' },
          ],
        },
      });
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);

      await openReplacePreview(exportWithIssues);

      expect(screen.getByRole('status')).toHaveTextContent(
        '1 tab was skipped because the URL cannot be imported safely.'
      );
      expect(screen.getByText('Safe')).toBeInTheDocument();
      expect(screen.queryByText('Unsafe')).not.toBeInTheDocument();
    });

    it('explains window destination counts when a window target is selected', async () => {
      const groupedExport = JSON.stringify({
        format: 'tab-manager-transfer',
        version: 1,
        exportedAt: '',
        live: {
          items: [
            {
              title: 'Work',
              color: 'blue',
              tabs: [{ title: 'Docs', url: 'https://docs.test' }],
            },
          ],
        },
      });
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      await openReplacePreview(groupedExport);

      await userEvent.click(screen.getByRole('radio', { name: /Open in new window/ }));

      expect(screen.getByText(/1 group and 1 tab will be opened\./)).toBeInTheDocument();
      expect(screen.getByText(/Only a new window is created/)).toBeInTheDocument();
    });

    it('imports with skip existing enabled for duplicate tabs', async () => {
      const duplicateExport = JSON.stringify({
        format: 'tab-manager-transfer',
        version: 1,
        exportedAt: '',
        vault: {
          items: [
            { title: 'Duplicate', url: 'https://saved.test' },
            { title: 'Fresh', url: 'https://fresh.test' },
          ],
        },
      });
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      await openReplacePreview(duplicateExport);

      await userEvent.click(screen.getByRole('checkbox', { name: /already in the vault/ }));
      expect(screen.getByText('1 tab already in the vault will be skipped.')).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Add to vault' }));

      expect(mockStore.importToVault).toHaveBeenCalledWith(
        [
          expect.objectContaining({ title: 'Duplicate', url: 'https://saved.test' }),
          expect.objectContaining({ title: 'Fresh', url: 'https://fresh.test' }),
        ],
        { skipExisting: true }
      );
    });

    it('disables the import when skipping removes every tab', async () => {
      const duplicateExport = JSON.stringify({
        format: 'tab-manager-transfer',
        version: 1,
        exportedAt: '',
        vault: { items: [{ title: 'Duplicate', url: 'https://saved.test' }] },
      });
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      await openReplacePreview(duplicateExport);

      await userEvent.click(screen.getByRole('checkbox', { name: /already in the vault/ }));

      expect(screen.getByRole('button', { name: 'Add to vault' })).toBeDisabled();
    });
  });

  describe('window import result flows', () => {
    const windowResult = (overrides: Record<string, unknown> = {}) => ({
      windowId: 2,
      addedTabs: 1,
      addedGroups: 0,
      plannedTabs: 1,
      plannedGroups: 0,
      skippedUnsupportedTabs: 0,
      skippedGroups: 0,
      extractedPinnedTabs: 0,
      partial: false,
      issues: [],
      ...overrides,
    });

    it('imports into the current window using the captured window id', async () => {
      transferServiceMock.captureCurrentWindowId.mockResolvedValue(7);
      transferServiceMock.importToWindow.mockResolvedValue(windowResult({ windowId: 7 }));
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      await openReplacePreview();

      await userEvent.click(screen.getByRole('radio', { name: /Add to current window/ }));
      await userEvent.click(screen.getByRole('button', { name: 'Add to current window' }));

      expect(await screen.findByText('Import complete')).toBeInTheDocument();
      expect(screen.getByText('Added 1 tab to the current window.')).toBeInTheDocument();
      expect(transferServiceMock.captureCurrentWindowId).toHaveBeenCalledTimes(1);
      expect(transferServiceMock.importToWindow).toHaveBeenCalledWith(
        [expect.objectContaining({ title: 'Imported', url: 'https://imported.test' })],
        expect.objectContaining({ destination: 'current-window', windowId: 7 })
      );
      expect(mockStore.syncLiveTabs).toHaveBeenCalledTimes(1);
    });

    it('opens a new window and reports success', async () => {
      transferServiceMock.importToWindow.mockResolvedValue(windowResult());
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      await openReplacePreview();

      await userEvent.click(screen.getByRole('radio', { name: /Open in new window/ }));
      await userEvent.click(screen.getByRole('button', { name: 'Open in new window' }));

      expect(await screen.findByText('Import complete')).toBeInTheDocument();
      expect(screen.getByText('Added 1 tab in a new window.')).toBeInTheDocument();
      expect(screen.getByText('The new window is ready to use.')).toBeInTheDocument();
      expect(transferServiceMock.importToWindow).toHaveBeenCalledWith(
        [expect.objectContaining({ title: 'Imported' })],
        expect.objectContaining({ destination: 'new-window', windowId: null })
      );
      expect(mockStore.syncLiveTabs).toHaveBeenCalledTimes(1);
    });

    it('shows partial window import issues in the result', async () => {
      transferServiceMock.importToWindow.mockResolvedValue(windowResult({
        windowId: 5,
        addedTabs: 1,
        addedGroups: 1,
        plannedTabs: 2,
        plannedGroups: 1,
        skippedUnsupportedTabs: 1,
        skippedGroups: 1,
        extractedPinnedTabs: 1,
        partial: true,
        issues: ['1 tab could not be opened and was skipped.'],
      }));
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      await openReplacePreview();

      await userEvent.click(screen.getByRole('radio', { name: /Open in new window/ }));
      await userEvent.click(screen.getByRole('button', { name: 'Open in new window' }));

      expect(await screen.findByText('Imported with issues')).toBeInTheDocument();
      expect(screen.getByText('Added 1 group and 1 tab in a new window.')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(
        'Skipped 1 browser-only tab that cannot be opened automatically.'
      );
      expect(screen.getByText('Skipped 1 group with no tabs that could be opened.')).toBeInTheDocument();
      expect(screen.getByText('1 pinned tab was opened outside its group.')).toBeInTheDocument();
      expect(screen.getByText('1 tab could not be opened and was skipped.')).toBeInTheDocument();
    });

    it('stays on the preview and shows the error when no window tabs were added', async () => {
      transferServiceMock.importToWindow.mockResolvedValue(windowResult({
        windowId: null,
        addedTabs: 0,
        plannedTabs: 1,
        partial: true,
        issues: ['The window could not be created.'],
      }));
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      await openReplacePreview();

      await userEvent.click(screen.getByRole('radio', { name: /Open in new window/ }));
      await userEvent.click(screen.getByRole('button', { name: 'Open in new window' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('The window could not be created.');
      expect(screen.getByRole('button', { name: 'Open in new window' })).toBeInTheDocument();
      expect(screen.queryByText('Import complete')).not.toBeInTheDocument();
      expect(mockStore.syncLiveTabs).not.toHaveBeenCalled();
    });
  });

  describe('result actions', () => {
    it('resets the import flow when choosing import another', async () => {
      render(<TransferDialog initialTab="import" onClose={vi.fn()} />);
      await openReplacePreview();
      await userEvent.click(screen.getByRole('button', { name: 'Add to vault' }));
      expect(await screen.findByText('Import complete')).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Import another' }));

      expect(screen.getByText('Drop a Tab Manager file here')).toBeInTheDocument();
      expect(screen.getByLabelText('Paste shared export')).toHaveValue('');
      expect(screen.queryByText('Import complete')).not.toBeInTheDocument();
    });

    it('closes the dialog from the result view with Done', async () => {
      const onClose = vi.fn();
      render(<TransferDialog initialTab="import" onClose={onClose} />);
      await openReplacePreview();
      await userEvent.click(screen.getByRole('button', { name: 'Add to vault' }));
      expect(await screen.findByText('Import complete')).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Done' }));

      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});

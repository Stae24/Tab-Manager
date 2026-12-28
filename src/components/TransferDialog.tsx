import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AppWindow,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ClipboardPaste,
  Copy,
  Download,
  FileJson,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  Monitor,
  Save,
  Upload,
  X
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { DIALOG_PADDING_DEFAULT } from '../constants';
import type { VaultItem, VaultTab } from '../types/index';
import type { TransferDialogTab } from '../store/slices/useUISlice';
import type { VaultImportResult, VaultReplaceResult } from '../store/slices/useVaultSlice';
import { transferService, type WindowImportResult } from '../services/transferService';
import {
  MAX_TRANSFER_BYTES,
  TRANSFER_FILE_SUFFIX,
  buildCsvList,
  buildMarkdownList,
  buildTransferDocument,
  buildWindowImportPlan,
  countDuplicateTransferTabs,
  countTransferItems,
  getTransferFileName,
  getTransferItems,
  getTransferStats,
  isTransferGroup,
  liveItemsToTransferItems,
  parseTransferInput,
  serializeTransferDocument,
  vaultItemsToTransferItems,
  type ParsedTransfer,
  type TransferExportSource,
  type TransferItem,
  type TransferRestoreSettings
} from '../utils/transferFormat';
import {
  CSV_MIME,
  MARKDOWN_MIME,
  TRANSFER_JSON_MIME,
  copyTextToClipboard,
  downloadTextFile,
  readTextFile
} from '../utils/transferFiles';
import { logger } from '../utils/logger';
import { cn } from '../utils/cn';

interface TransferDialogProps {
  initialTab: TransferDialogTab;
  onClose: () => void;
}

type ImportStage = 'input' | 'preview' | 'result';
type ImportDestination = 'vault' | 'replace-vault' | 'current-window' | 'new-window';

type ImportOutcome =
  | { kind: 'vault'; result: VaultImportResult }
  | { kind: 'replace'; result: VaultReplaceResult }
  | { kind: 'window'; destination: Exclude<ImportDestination, 'vault' | 'replace-vault'>; result: WindowImportResult };

const PREVIEW_ITEM_LIMIT = 30;
const MAX_PASTE_QUICK_BYTES = 1024 * 1024;
const importDestinationDescriptions: Record<ImportDestination, string> = {
  vault: 'Save without opening any tabs.',
  'replace-vault': 'Delete the vault and use this import instead. You will confirm first.',
  'current-window': 'Append after the tabs already open.',
  'new-window': 'Build a separate, focused window.'
};

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function describeCounts(groups: number, tabs: number): string {
  const parts: string[] = [];
  if (groups > 0) parts.push(plural(groups, 'group', 'groups'));
  if (tabs > 0) parts.push(plural(tabs, 'tab', 'tabs'));
  return parts.length > 0 ? parts.join(' and ') : 'nothing';
}

function isPasteTooLarge(value: string): boolean {
  if (value.length > MAX_TRANSFER_BYTES) return true;
  if (value.length <= MAX_PASTE_QUICK_BYTES) return false;
  return new TextEncoder().encode(value).length > MAX_TRANSFER_BYTES;
}

function formatUrlLabel(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.hostname || url;
    }
    return `${parsed.protocol}//${parsed.host || parsed.pathname}`;
  } catch {
    return url;
  }
}

function formatVaultError(error?: string): string {
  switch (error) {
    case 'QUOTA_EXCEEDED':
      return 'There is not enough storage space to add this import. Your vault was not changed.';
    case 'SYNC_FAILED':
      return 'The import could not be saved to your vault. Your vault was not changed.';
    default:
      return 'The import could not be saved to your vault. Your vault was not changed.';
  }
}

function formatVaultReplaceError(error?: string): string {
  switch (error) {
    case 'QUOTA_EXCEEDED':
      return 'There is not enough storage space to replace your vault. Your vault was not changed.';
    case 'EMPTY_IMPORT':
      return 'This import has no items to put in the vault. Your vault was not changed.';
    case 'SYNC_FAILED':
    default:
      return 'The vault could not be replaced. Your vault was not changed.';
  }
}

function collectVaultUrls(vault: VaultItem[]): string[] {
  const urls: string[] = [];
  for (const item of vault) {
    if ('tabs' in item && Array.isArray(item.tabs)) {
      for (const tab of item.tabs) urls.push(tab.url);
    } else {
      urls.push((item as VaultTab).url);
    }
  }
  return urls;
}

function getOutcomeNotes(outcome: ImportOutcome): string[] {
  if (outcome.kind === 'replace') {
    return [];
  }
  if (outcome.kind === 'vault') {
    const notes: string[] = [];
    if (outcome.result.skippedDuplicates > 0) {
      notes.push(`Skipped ${plural(outcome.result.skippedDuplicates, 'tab', 'tabs')} already in the vault.`);
    }
    return notes;
  }

  const { result } = outcome;
  const notes: string[] = [];

  if (result.skippedUnsupportedTabs > 0) {
    notes.push(`Skipped ${plural(result.skippedUnsupportedTabs, 'browser-only tab', 'browser-only tabs')} that cannot be opened automatically.`);
  }
  if (result.skippedGroups > 0) {
    notes.push(`Skipped ${plural(result.skippedGroups, 'group', 'groups')} with no tabs that could be opened.`);
  }
  if (result.extractedPinnedTabs > 0) {
    notes.push(`${plural(result.extractedPinnedTabs, 'pinned tab was', 'pinned tabs were')} opened outside ${result.extractedPinnedTabs === 1 ? 'its group' : 'their groups'}.`);
  }
  notes.push(...result.issues);
  return notes;
}

const ImportPreviewList: React.FC<{ items: TransferItem[] }> = ({ items }) => {
  const visibleItems = items.slice(0, PREVIEW_ITEM_LIMIT);
  const remaining = items.length - visibleItems.length;

  return (
    <div className="divide-y divide-gx-border/60 overflow-hidden rounded-lg border border-gx-border bg-gx-dark/20">
      {visibleItems.map((item, index) => {
        if (isTransferGroup(item)) {
          return (
            <div key={`group-${index}`} className="flex min-w-0 items-center gap-2 px-3 py-2">
              <FolderOpen size={14} className="flex-shrink-0 text-gx-accent" />
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-gx-text">
                {item.title || 'Untitled group'}
              </span>
              <span className="flex-shrink-0 text-[10px] text-gx-muted">
                {plural(item.tabs.length, 'tab', 'tabs')}
              </span>
            </div>
          );
        }

        return (
          <div key={`tab-${index}`} className="flex min-w-0 items-center gap-2 px-3 py-2">
            <FileText size={14} className="flex-shrink-0 text-gx-muted" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs text-gx-text">{item.title || item.url}</div>
              <div className="truncate text-[10px] text-gx-muted">{formatUrlLabel(item.url)}</div>
            </div>
          </div>
        );
      })}
      {remaining > 0 && (
        <div className="px-3 py-2 text-[10px] text-gx-muted">
          + {plural(remaining, 'more item', 'more items')}
        </div>
      )}
    </div>
  );
};

const NoteList: React.FC<{ notes: string[] }> = ({ notes }) => {
  if (notes.length === 0) return null;

  return (
    <div className="rounded-lg border border-yellow-500/20 bg-yellow-500/5 p-3" role="status">
      <div className="flex items-start gap-2">
        <AlertTriangle size={14} className="mt-0.5 flex-shrink-0 text-yellow-400" />
        <ul className="min-w-0 space-y-1 text-[11px] leading-relaxed text-gx-muted">
          {notes.map((note, index) => (
            <li key={index} className="break-words">{note}</li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export const TransferDialog: React.FC<TransferDialogProps> = ({ initialTab, onClose }) => {
  const islands = useStore((state) => state.islands);
  const vault = useStore((state) => state.vault);
  const importToVault = useStore((state) => state.importToVault);
  const replaceVault = useStore((state) => state.replaceVault);
  const restorePinnedState = useStore((state) => state.appearanceSettings.restorePinnedState);
  const restoreMutedState = useStore((state) => state.appearanceSettings.restoreMutedState);
  const restoreFrozenState = useStore((state) => state.appearanceSettings.restoreFrozenState);
  const dialogPadding = useStore((state) => state.appearanceSettings.dialogPadding) ?? DIALOG_PADDING_DEFAULT;

  const panelRef = useRef<HTMLDivElement>(null);
  const confirmPanelRef = useRef<HTMLDivElement>(null);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const copyResetTimerRef = useRef<number | null>(null);
  const copyRequestRef = useRef(0);
  const fileReadRequestRef = useRef(0);
  const targetWindowPromiseRef = useRef<Promise<number | null> | null>(null);
  const importInFlightRef = useRef(false);

  const [activeTab, setActiveTab] = useState<TransferDialogTab>(initialTab);

  const liveCounts = useMemo(() => countTransferItems(liveItemsToTransferItems(islands)), [islands]);
  const vaultCounts = useMemo(() => countTransferItems(vaultItemsToTransferItems(vault)), [vault]);
  const liveHasContent = liveCounts.groups + liveCounts.tabs > 0;
  const vaultHasContent = vaultCounts.groups + vaultCounts.tabs > 0;

  const [exportSource, setExportSource] = useState<TransferExportSource>(() => {
    if (liveHasContent && vaultHasContent) return 'both';
    if (vaultHasContent) return 'vault';
    return 'live';
  });
  const [copied, setCopied] = useState(false);
  const [manualCopyContent, setManualCopyContent] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [importStage, setImportStage] = useState<ImportStage>('input');
  const [pasteText, setPasteText] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [parsedImport, setParsedImport] = useState<ParsedTransfer | null>(null);
  const [importDestination, setImportDestination] = useState<ImportDestination>('vault');
  const [skipExisting, setSkipExisting] = useState(false);
  const [showReplaceConfirm, setShowReplaceConfirm] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isReadingFile, setIsReadingFile] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [importOutcome, setImportOutcome] = useState<ImportOutcome | null>(null);

  const includeLive = exportSource === 'live' || exportSource === 'both';
  const includeVault = exportSource === 'vault' || exportSource === 'both';

  const exportDocument = useMemo(() => {
    return buildTransferDocument({
      live: includeLive ? islands : undefined,
      vault: includeVault ? vault : undefined
    });
  }, [includeLive, includeVault, islands, vault]);
  const exportStats = useMemo(() => getTransferStats(exportDocument), [exportDocument]);
  const exportText = useMemo(() => serializeTransferDocument(exportDocument), [exportDocument]);
  const exportSelectedCounts = exportStats.groups + exportStats.tabs;
  const canExport = exportSelectedCounts > 0;

  const importItems = useMemo(
    () => (parsedImport ? getTransferItems(parsedImport.document) : []),
    [parsedImport]
  );

  const existingVaultUrls = useMemo(() => collectVaultUrls(vault), [vault]);
  const duplicateCount = useMemo(
    () => (parsedImport ? countDuplicateTransferTabs(importItems, existingVaultUrls) : 0),
    [parsedImport, importItems, existingVaultUrls]
  );

  const restoreSettings = useMemo<TransferRestoreSettings>(() => ({
    restorePinnedState,
    restoreMutedState,
    restoreFrozenState
  }), [restorePinnedState, restoreMutedState, restoreFrozenState]);

  const windowPlan = useMemo(
    () => buildWindowImportPlan(importItems, restoreSettings),
    [importItems, restoreSettings]
  );

  const sourceStats = useMemo(() => {
    if (!parsedImport) return null;
    return parsedImport.stats;
  }, [parsedImport]);

  const emptyGroupCount = useMemo(
    () => importItems.reduce((count, item) => count + (isTransferGroup(item) && item.tabs.length === 0 ? 1 : 0), 0),
    [importItems]
  );

  const remainingVaultTabs = parsedImport ? parsedImport.stats.tabs - (skipExisting ? duplicateCount : 0) : 0;
  const canImportVault = parsedImport
    ? importDestination === 'replace-vault'
      ? importItems.length > 0
      : (skipExisting ? remainingVaultTabs > 0 || emptyGroupCount > 0 : importItems.length > 0)
    : false;
  const canImportWindow = windowPlan.totalTabs > 0;
  const canImport = importDestination === 'vault' || importDestination === 'replace-vault' ? canImportVault : canImportWindow;

  const previewNotes = useMemo(() => {
    if (!parsedImport) return [];

    const notes = parsedImport.issues.map((issue) => issue.message);

    if (importDestination === 'vault' || importDestination === 'replace-vault') {
      if (importDestination === 'replace-vault') {
        notes.push(vaultHasContent
          ? `Your vault will be replaced. ${describeCounts(vaultCounts.groups, vaultCounts.tabs)} currently saved will be removed.`
          : 'Your vault is empty. This import will become the new vault.');
        return notes;
      }
      if (skipExisting && duplicateCount > 0) {
        notes.push(`${plural(duplicateCount, 'tab', 'tabs')} already in the vault will be skipped.`);
      }
      return notes;
    }

    if (windowPlan.skippedUnsupportedTabs > 0) {
      notes.push(`Skipped ${plural(windowPlan.skippedUnsupportedTabs, 'browser-only tab', 'browser-only tabs')} that cannot be opened automatically.`);
    }
    if (windowPlan.skippedGroups > 0) {
      notes.push(`Skipped ${plural(windowPlan.skippedGroups, 'group', 'groups')} with no tabs that could be opened.`);
    }
    if (windowPlan.extractedPinnedTabs > 0) {
      notes.push(`${plural(windowPlan.extractedPinnedTabs, 'pinned tab will', 'pinned tabs will')} open outside ${windowPlan.extractedPinnedTabs === 1 ? 'its group' : 'their groups'}.`);
    }
    return notes;
  }, [parsedImport, importDestination, skipExisting, duplicateCount, windowPlan, vaultHasContent, vaultCounts]);

  const isLocked = isImporting || isReadingFile;

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
    return () => {
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    if (!showReplaceConfirm) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    confirmCancelRef.current?.focus();
    return () => {
      previousFocus?.focus();
    };
  }, [showReplaceConfirm]);

  const resetExportFeedback = () => {
    copyRequestRef.current += 1;
    if (copyResetTimerRef.current !== null) {
      window.clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = null;
    }
    setCopied(false);
    setManualCopyContent(null);
    setExportFeedback(null);
    setExportError(null);
  };

  const handleExportSourceChange = (source: TransferExportSource) => {
    setExportSource(source);
    resetExportFeedback();
  };

  const handleCopy = async () => {
    resetExportFeedback();
    if (!canExport) return;

    const requestId = copyRequestRef.current + 1;
    copyRequestRef.current = requestId;
    const success = await copyTextToClipboard(exportText);
    if (requestId !== copyRequestRef.current) return;

    if (success) {
      setCopied(true);
      copyResetTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyResetTimerRef.current = null;
      }, 2500);
      return;
    }

    setManualCopyContent(exportText);
    setExportError('Clipboard access was blocked. Select the text below and copy it manually.');
  };

  const handleDownloadNative = () => {
    resetExportFeedback();
    if (!canExport) return;

    const fileName = getTransferFileName(exportSource, TRANSFER_FILE_SUFFIX);
    try {
      downloadTextFile(exportText, fileName, TRANSFER_JSON_MIME);
      setExportFeedback(`Downloaded ${fileName}`);
    } catch (error) {
      logger.error('TransferDialog', 'Failed to download transfer file:', error);
      setExportError('The file could not be downloaded. Check that downloads are allowed and try again.');
    }
  };

  const handleDownloadList = (format: 'csv' | 'md') => {
    resetExportFeedback();
    if (!canExport) return;

    try {
      if (format === 'csv') {
        const content = buildCsvList(includeLive ? islands : undefined, includeVault ? vault : undefined);
        const fileName = getTransferFileName(exportSource, '.csv');
        downloadTextFile(`\uFEFF${content}`, fileName, CSV_MIME);
        setExportFeedback(`Downloaded ${fileName}`);
      } else {
        const content = buildMarkdownList(includeLive ? islands : undefined, includeVault ? vault : undefined);
        const fileName = getTransferFileName(exportSource, '.md');
        downloadTextFile(content, fileName, MARKDOWN_MIME);
        setExportFeedback(`Downloaded ${fileName}`);
      }
    } catch (error) {
      logger.error('TransferDialog', 'Failed to download list export:', error);
      setExportError('The file could not be downloaded. Check that downloads are allowed and try again.');
    }
  };

  function processImportText(text: string, label: string): boolean {
    const parsed = parseTransferInput(text);
    if (!parsed.ok) {
      setInputError(parsed.error);
      setParsedImport(null);
      return false;
    }

    setInputError(null);
    setImportError(null);
    setImportOutcome(null);
    setSourceLabel(label);
    setParsedImport(parsed.value);
    setImportDestination('vault');
    setSkipExisting(false);
    setShowReplaceConfirm(false);
    setBackupStatus(null);
    setImportStage('preview');
    targetWindowPromiseRef.current = transferService.captureCurrentWindowId();
    return true;
  }

  async function handleFileSelection(file: File | undefined): Promise<void> {
    if (!file) return;

    const requestId = ++fileReadRequestRef.current;
    setInputError(null);

    if (file.size > MAX_TRANSFER_BYTES) {
      setInputError(`This export is too large. The maximum size is ${Math.round(MAX_TRANSFER_BYTES / (1024 * 1024))} MB.`);
      return;
    }

    setIsReadingFile(true);
    try {
      const text = await readTextFile(file);
      if (requestId !== fileReadRequestRef.current) return;
      processImportText(text, file.name);
    } catch (error) {
      if (requestId !== fileReadRequestRef.current) return;
      logger.warn('TransferDialog', 'Could not read import file:', error);
      setInputError(error instanceof Error && error.message === 'too-large'
        ? `This export is too large. The maximum size is ${Math.round(MAX_TRANSFER_BYTES / (1024 * 1024))} MB.`
        : 'The file could not be read. It may have moved or become unavailable.');
    } finally {
      if (requestId === fileReadRequestRef.current) {
        setIsReadingFile(false);
      }
    }
  }

  const handlePasteChange = (value: string) => {
    if (isPasteTooLarge(value)) {
      setInputError(`Pasted text is too large. The maximum size is ${Math.round(MAX_TRANSFER_BYTES / (1024 * 1024))} MB.`);
      return;
    }
    setInputError(null);
    setPasteText(value);
  };

  const handleBackToInput = () => {
    setImportStage('input');
    setParsedImport(null);
    setImportError(null);
    setImportOutcome(null);
    setShowReplaceConfirm(false);
    setBackupStatus(null);
    targetWindowPromiseRef.current = null;
  };

  const handleImportAnother = () => {
    setImportStage('input');
    setPasteText('');
    setSourceLabel('');
    setParsedImport(null);
    setImportDestination('vault');
    setSkipExisting(false);
    setShowReplaceConfirm(false);
    setBackupStatus(null);
    setInputError(null);
    setImportError(null);
    setImportOutcome(null);
    targetWindowPromiseRef.current = null;
    fileReadRequestRef.current += 1;
    setIsReadingFile(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleBackupCurrentVault = () => {
    if (isImporting) return;
    const fileName = getTransferFileName('vault', TRANSFER_FILE_SUFFIX);
    try {
      const currentVault = useStore.getState().vault;
      const backupDocument = buildTransferDocument({ vault: currentVault });
      downloadTextFile(serializeTransferDocument(backupDocument), fileName, TRANSFER_JSON_MIME);
      setBackupStatus({
        kind: 'success',
        message: `Downloaded ${fileName}. Check your downloads before you replace the vault.`
      });
    } catch (error) {
      logger.error('TransferDialog', 'Failed to download vault backup before replace:', error);
      setBackupStatus({
        kind: 'error',
        message: 'The vault backup file could not be downloaded. Check that downloads are allowed and try again. Your vault was not changed.'
      });
    }
  };

  const executeImport = async () => {
    if (!parsedImport || !canImport || isImporting || importInFlightRef.current) return;

    importInFlightRef.current = true;
    setIsImporting(true);
    setImportError(null);
    const items = getTransferItems(parsedImport.document);

    try {
      if (importDestination === 'vault' || importDestination === 'replace-vault') {
        if (importDestination === 'replace-vault') {
          const replaceResult = await replaceVault(items);
          if (!replaceResult.success) {
            setImportError(formatVaultReplaceError(replaceResult.error));
            return;
          }
          setImportOutcome({ kind: 'replace', result: replaceResult });
          setImportStage('result');
          return;
        }

        const vaultResult = await importToVault(items, { skipExisting });
        if (!vaultResult.success) {
          setImportError(formatVaultError(vaultResult.error));
          return;
        }
        setImportOutcome({ kind: 'vault', result: vaultResult });
        setImportStage('result');
        return;
      }

      const settings = useStore.getState().appearanceSettings;
      const restore: TransferRestoreSettings = {
        restorePinnedState: settings.restorePinnedState,
        restoreMutedState: settings.restoreMutedState,
        restoreFrozenState: settings.restoreFrozenState
      };

      let windowId: number | null = null;
      if (importDestination === 'current-window') {
        const windowPromise = targetWindowPromiseRef.current ?? transferService.captureCurrentWindowId();
        targetWindowPromiseRef.current = windowPromise;
        windowId = await windowPromise;
      }

      const windowResult = await transferService.importToWindow(items, {
        destination: importDestination,
        windowId,
        settings: restore
      });

      if (windowResult.windowId === null && windowResult.addedTabs === 0) {
        setImportError(windowResult.issues[0] ?? 'The tabs could not be imported into a browser window.');
        return;
      }

      setImportOutcome({ kind: 'window', destination: importDestination, result: windowResult });
      setImportStage('result');
      await useStore.getState().syncLiveTabs();
    } catch (error) {
      logger.error('TransferDialog', 'Import failed unexpectedly:', error);
      setImportError('The import could not be completed. No existing tabs or vault entries were changed.');
    } finally {
      importInFlightRef.current = false;
      setIsImporting(false);
      setShowReplaceConfirm(false);
      setBackupStatus(null);
    }
  };

  const handleConfirmImport = () => {
    if (!parsedImport || !canImport || isImporting) return;
    if (importDestination === 'replace-vault') {
      setImportError(null);
      setBackupStatus(null);
      setShowReplaceConfirm(true);
      return;
    }
    void executeImport();
  };

  const handleCancelReplaceConfirm = () => {
    if (isImporting) return;
    setShowReplaceConfirm(false);
    setBackupStatus(null);
  };

  const handleOverlayKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      if (showReplaceConfirm) {
        event.preventDefault();
        if (!isImporting) {
          setShowReplaceConfirm(false);
          setBackupStatus(null);
        }
        return;
      }
      if (!isLocked) {
        event.preventDefault();
        onClose();
      }
      return;
    }

    if (event.key !== 'Tab') return;
    const container = showReplaceConfirm ? confirmPanelRef.current : panelRef.current;
    if (!container) return;

    const focusable = Array.from(container.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]):not([type="file"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter((element) => element.getAttribute('aria-hidden') !== 'true');

    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const activeElement = document.activeElement;

    if (event.shiftKey && (activeElement === first || activeElement === container)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const handlePastePreview = () => {
    processImportText(pasteText, 'Pasted text');
  };

  const renderExportTab = () => {
    const sourceOptions: Array<{
      value: TransferExportSource;
      label: string;
      description: string;
      icon: React.ElementType;
      groups: number;
      tabs: number;
      available: boolean;
    }> = [
      {
        value: 'live',
        label: 'Live tabs',
        description: 'Tabs in this window',
        icon: Monitor,
        groups: liveCounts.groups,
        tabs: liveCounts.tabs,
        available: liveHasContent
      },
      {
        value: 'vault',
        label: 'Vault',
        description: 'Saved tabs and groups',
        icon: Save,
        groups: vaultCounts.groups,
        tabs: vaultCounts.tabs,
        available: vaultHasContent
      },
      {
        value: 'both',
        label: 'Everything',
        description: 'Live tabs and vault',
        icon: Layers,
        groups: liveCounts.groups + vaultCounts.groups,
        tabs: liveCounts.tabs + vaultCounts.tabs,
        available: liveHasContent || vaultHasContent
      }
    ];

    return (
      <div className="space-y-4">
        <div>
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-gx-muted">What to export</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {sourceOptions.map((option) => {
              const Icon = option.icon;
              const selected = exportSource === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handleExportSourceChange(option.value)}
                  disabled={!option.available}
                  aria-pressed={selected}
                  className={cn(
                    'min-w-0 rounded-lg border p-3 text-left transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gx-accent/60',
                    selected
                      ? 'border-gx-accent bg-gx-accent/10'
                      : 'border-gx-border bg-gx-dark/20 hover:border-gx-accent/40 hover:bg-gx-accent/5',
                    !option.available && 'cursor-not-allowed opacity-40'
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Icon size={15} className={cn('flex-shrink-0', selected ? 'text-gx-accent' : 'text-gx-muted')} />
                    <span className="truncate text-xs font-bold text-gx-text">{option.label}</span>
                  </div>
                  <div className="mt-1 text-[10px] text-gx-muted">
                    {option.available ? describeCounts(option.groups, option.tabs) : 'Nothing saved'}
                  </div>
                  <div className="mt-0.5 hidden text-[10px] text-gx-subtle sm:block">{option.description}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-lg border border-gx-border bg-gx-dark/20 p-3">
          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-gx-accent/15 text-gx-accent">
            <FileJson size={18} />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-gx-text">Tab Manager file</div>
            <div className="mt-0.5 text-[11px] leading-relaxed text-gx-muted">
              {canExport
                ? `${describeCounts(exportStats.groups, exportStats.tabs)} ready to copy or download. This file can be imported again.`
                : 'There is nothing to export from this selection.'}
            </div>
          </div>
        </div>

        <div>
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-gx-muted">Read-only lists</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleDownloadList('csv')}
              disabled={!canExport || isLocked}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gx-border bg-gx-dark/20 px-3 py-1.5 text-[11px] text-gx-muted transition-colors hover:border-gx-accent/40 hover:text-gx-text disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download size={12} />
              CSV
            </button>
            <button
              type="button"
              onClick={() => handleDownloadList('md')}
              disabled={!canExport || isLocked}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gx-border bg-gx-dark/20 px-3 py-1.5 text-[11px] text-gx-muted transition-colors hover:border-gx-accent/40 hover:text-gx-text disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download size={12} />
              Markdown
            </button>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-gx-subtle">
            Lists are for reading and sharing only. Use the Tab Manager file to import later. Exports include full tab titles and URLs.
          </p>
        </div>
      </div>
    );
  };

  const renderImportInput = () => (
    <div className="space-y-4">
      <div
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
            event.stopPropagation();
            setIsDraggingFile(true);
          }
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          setIsDraggingFile(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setIsDraggingFile(false);
          const file = event.dataTransfer.files?.[0];
          if (file) void handleFileSelection(file);
        }}
        className={cn(
          'rounded-lg border border-dashed p-4 text-center transition-colors',
          isDraggingFile ? 'border-gx-accent bg-gx-accent/10' : 'border-gx-border bg-gx-dark/20'
        )}
      >
        <Upload size={20} className="mx-auto mb-2 text-gx-muted" />
        <div className="text-xs font-bold text-gx-text">Drop a Tab Manager file here</div>
        <div className="mt-1 text-[10px] text-gx-muted">or choose a downloaded .tabmanager.json file</div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.tabmanager.json,application/json,text/plain"
          className="sr-only"
          aria-label="Choose a Tab Manager export file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void handleFileSelection(file);
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isLocked}
          className="mt-3 inline-flex items-center gap-2 rounded-lg border border-gx-border bg-gx-gray px-3 py-2 text-xs font-bold text-gx-text transition-colors hover:border-gx-accent/50 hover:bg-gx-accent/10 disabled:cursor-wait disabled:opacity-50"
        >
          {isReadingFile ? <Loader2 size={14} className="animate-spin" /> : <FolderOpen size={14} />}
          {isReadingFile ? 'Reading file...' : 'Choose file'}
        </button>
      </div>

      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-gx-border" />
        <span className="text-[10px] font-bold uppercase tracking-wider text-gx-subtle">or paste shared text</span>
        <div className="h-px flex-1 bg-gx-border" />
      </div>

      <div>
        <label htmlFor="transfer-paste-input" className="sr-only">Paste shared export</label>
        <textarea
          id="transfer-paste-input"
          value={pasteText}
          onChange={(event) => handlePasteChange(event.target.value)}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
              event.preventDefault();
              handlePastePreview();
            }
          }}
          disabled={isLocked}
          rows={5}
          spellCheck={false}
          placeholder='Paste a copied Tab Manager export here, then choose "Preview pasted text".'
          className="w-full resize-y rounded-lg border border-gx-border bg-gx-dark/30 p-3 font-mono text-[11px] leading-relaxed text-gx-text placeholder:text-gx-subtle focus:border-gx-accent/60 focus:outline-none focus:ring-1 focus:ring-gx-accent/40 disabled:opacity-60"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] text-gx-subtle">You can also press Ctrl/Cmd + Enter.</span>
          <button
            type="button"
            onClick={handlePastePreview}
            disabled={isLocked || pasteText.trim().length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-gx-accent px-3 py-2 text-xs font-bold text-gx-dark transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ClipboardPaste size={14} />
            Preview pasted text
          </button>
        </div>
      </div>

      {inputError && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-gx-red/30 bg-gx-red/10 p-3 text-[11px] leading-relaxed text-gx-text">
          <AlertTriangle size={14} className="mt-0.5 flex-shrink-0 text-gx-red" />
          <span className="min-w-0 break-words">{inputError}</span>
        </div>
      )}

      <p className="text-[10px] leading-relaxed text-gx-subtle">
        Imports add to what you already have unless you choose to replace your vault. Files and pasted text are checked before anything is added.
      </p>
    </div>
  );

  const renderImportPreview = () => {
    if (!parsedImport || !sourceStats) return null;

    const destinationOptions: Array<{
      value: ImportDestination;
      label: string;
      icon: React.ElementType;
    }> = [
      { value: 'vault', label: 'Add to vault', icon: Save },
      { value: 'replace-vault', label: 'Replace vault', icon: AlertTriangle },
      { value: 'current-window', label: 'Add to current window', icon: AppWindow },
      { value: 'new-window', label: 'Open in new window', icon: Upload }
    ];

    return (
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-xs font-bold text-gx-text" title={sourceLabel}>{sourceLabel || 'Shared export'}</div>
            <div className="mt-0.5 text-[11px] text-gx-muted">
              {describeCounts(sourceStats.groups, sourceStats.tabs)}
              {sourceStats.live.groups + sourceStats.live.tabs > 0 && sourceStats.vault.groups + sourceStats.vault.tabs > 0 && (
                <span>
                  {' '}(Live: {describeCounts(sourceStats.live.groups, sourceStats.live.tabs)}; Vault: {describeCounts(sourceStats.vault.groups, sourceStats.vault.tabs)})
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleBackToInput}
            disabled={isLocked}
            className="flex flex-shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-gx-muted transition-colors hover:bg-gx-accent/10 hover:text-gx-text disabled:opacity-40"
          >
            <ChevronLeft size={13} />
            Change
          </button>
        </div>

        <ImportPreviewList items={importItems} />

        <div>
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-gx-muted">Where should it go?</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {destinationOptions.map((option) => {
              const Icon = option.icon;
              const selected = importDestination === option.value;
              const isReplace = option.value === 'replace-vault';
              return (
                <label
                  key={option.value}
                  className={cn(
                    'flex cursor-pointer items-start gap-2 rounded-lg border p-3 transition-colors',
                    isReplace
                      ? selected
                        ? 'border-red-500/40 bg-red-500/10'
                        : 'border-gx-border bg-gx-dark/20 hover:border-red-500/40 hover:bg-red-500/5'
                      : selected
                        ? 'border-gx-accent bg-gx-accent/10'
                        : 'border-gx-border bg-gx-dark/20 hover:border-gx-accent/40',
                    isImporting && 'cursor-wait opacity-60'
                  )}
                >
                  <input
                    type="radio"
                    name="transfer-import-destination"
                    value={option.value}
                    checked={selected}
                    disabled={isImporting}
                    onChange={() => {
                      setImportDestination(option.value);
                      setShowReplaceConfirm(false);
                      setBackupStatus(null);
                      setImportError(null);
                    }}
                    className={cn(
                      'mt-0.5 h-3.5 w-3.5 flex-shrink-0',
                      isReplace ? 'accent-gx-red' : 'accent-gx-accent'
                    )}
                  />
                  <span className="min-w-0">
                    <span className={cn(
                      'flex items-center gap-1.5 text-xs font-bold',
                      isReplace && selected ? 'text-red-300' : 'text-gx-text'
                    )}>
                      <Icon
                        size={13}
                        className={cn(
                          'flex-shrink-0',
                          isReplace
                            ? selected
                              ? 'text-red-400'
                              : 'text-red-400/80'
                            : selected
                              ? 'text-gx-accent'
                              : 'text-gx-muted'
                        )}
                      />
                      <span>{option.label}</span>
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-relaxed text-gx-muted">
                      {importDestinationDescriptions[option.value]}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {importDestination === 'vault' && duplicateCount > 0 && (
          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-gx-border bg-gx-dark/20 p-3">
            <input
              type="checkbox"
              checked={skipExisting}
              disabled={isImporting}
              onChange={(event) => {
                setSkipExisting(event.target.checked);
                setImportError(null);
              }}
              className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 accent-gx-accent"
            />
            <span className="text-[11px] leading-relaxed text-gx-text">
              Skip {plural(duplicateCount, 'tab', 'tabs')} already in the vault
            </span>
          </label>
        )}

        {importDestination !== 'vault' && importDestination !== 'replace-vault' && (
          <div className="rounded-lg border border-gx-border bg-gx-dark/20 px-3 py-2 text-[10px] leading-relaxed text-gx-muted">
            {importDestination === 'current-window'
              ? 'The destination window is remembered from when this preview opened.'
              : 'Only a new window is created. Your existing windows are left alone.'}
            {' '}
            {describeCounts(windowPlan.totalGroups, windowPlan.totalTabs)} will be opened.
          </div>
        )}

        <NoteList notes={previewNotes} />

        {importError && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-gx-red/30 bg-gx-red/10 p-3 text-[11px] leading-relaxed text-gx-text">
            <AlertTriangle size={14} className="mt-0.5 flex-shrink-0 text-gx-red" />
            <span className="min-w-0 break-words">{importError}</span>
          </div>
        )}
      </div>
    );
  };

  const renderImportResult = () => {
    if (!importOutcome) return null;

    const windowOutcome = importOutcome.kind === 'window' ? importOutcome : null;
    const vaultOutcome = importOutcome.kind === 'vault' ? importOutcome : null;
    const replaceOutcome = importOutcome.kind === 'replace' ? importOutcome : null;
    const hasIssues = importOutcome.kind === 'window' && importOutcome.result.partial;
    const notes = getOutcomeNotes(importOutcome);

    let summary = '';
    if (replaceOutcome) {
      const { replacedGroups, replacedTabs } = replaceOutcome.result;
      summary = `Replaced your vault with ${describeCounts(replacedGroups, replacedTabs)}.`;
    } else if (vaultOutcome) {
      const { addedGroups, addedTabs } = vaultOutcome.result;
      summary = addedGroups + addedTabs > 0
        ? `Added ${describeCounts(addedGroups, addedTabs)} to your vault.`
        : 'No new tabs were added to your vault.';
    } else if (windowOutcome) {
      const { addedGroups, addedTabs } = windowOutcome.result;
      const location = windowOutcome.destination === 'new-window' ? 'in a new window' : 'to the current window';
      summary = addedTabs > 0
        ? `Added ${describeCounts(addedGroups, addedTabs)} ${location}.`
        : `No tabs were added ${location}.`;
    }

    return (
      <div className="flex flex-col items-center py-4 text-center">
        <div className={cn(
          'mb-3 flex h-12 w-12 items-center justify-center rounded-full',
          hasIssues || notes.length > 0 ? 'bg-yellow-500/15 text-yellow-400' : 'bg-green-500/15 text-green-400'
        )}>
          {hasIssues || notes.length > 0
            ? <AlertTriangle size={24} />
            : <CheckCircle2 size={24} />}
        </div>
        <h3 className="text-base font-bold text-gx-text">
          {hasIssues ? 'Imported with issues' : replaceOutcome ? 'Vault replaced' : 'Import complete'}
        </h3>
        <p className="mt-1 max-w-md text-xs leading-relaxed text-gx-muted">{summary}</p>
        {windowOutcome?.destination === 'new-window' && windowOutcome.result.addedTabs > 0 && (
          <p className="mt-1 text-[11px] text-gx-muted">The new window is ready to use.</p>
        )}
        {notes.length > 0 && (
          <div className="mt-4 w-full text-left">
            <NoteList notes={notes} />
          </div>
        )}
      </div>
    );
  };

  const renderFooter = () => {
    if (activeTab === 'export') {
      return (
        <>
          {exportError && (
            <div role="alert" className="mb-2 flex items-start gap-2 text-[11px] leading-relaxed text-yellow-300">
              <AlertTriangle size={13} className="mt-0.5 flex-shrink-0" />
              <span className="min-w-0 break-words">{exportError}</span>
            </div>
          )}
          {manualCopyContent !== null && (
            <div className="mb-2">
              <label htmlFor="transfer-manual-copy" className="sr-only">Export contents to copy manually</label>
              <textarea
                id="transfer-manual-copy"
                readOnly
                value={manualCopyContent}
                rows={4}
                onFocus={(event) => event.currentTarget.select()}
                className="w-full resize-y rounded-lg border border-gx-border bg-gx-dark/40 p-2 font-mono text-[10px] text-gx-text focus:border-gx-accent focus:outline-none"
              />
            </div>
          )}
          {exportFeedback && (
            <div role="status" aria-live="polite" className="mb-2 truncate text-[11px] text-green-400">
              {exportFeedback}
            </div>
          )}
          {copied && (
            <div role="status" aria-live="polite" className="mb-2 text-[11px] text-green-400">
              Copied. Paste it into a message or the Import tab.
            </div>
          )}
          <div className="grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">
            <button
              type="button"
              onClick={handleDownloadNative}
              disabled={!canExport || isLocked}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gx-accent px-3 py-2.5 text-xs font-bold text-gx-dark transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download size={15} />
              Download file
            </button>
            <button
              type="button"
              onClick={() => { void handleCopy(); }}
              disabled={!canExport || isLocked}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-gx-border bg-gx-gray px-3 py-2.5 text-xs font-bold text-gx-text transition-colors hover:border-gx-accent/50 hover:bg-gx-accent/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copied ? <Check size={15} className="text-green-400" /> : <Copy size={15} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </>
      );
    }

    if (importStage === 'preview') {
      return (
        <div className="grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">
          <button
            type="button"
            onClick={handleBackToInput}
            disabled={isImporting}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-gx-border bg-gx-gray px-3 py-2.5 text-xs font-bold text-gx-text transition-colors hover:border-gx-accent/40 hover:bg-gx-accent/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft size={15} />
            Back
          </button>
          <button
            type="button"
            onClick={handleConfirmImport}
            disabled={!canImport || isImporting}
            className={cn(
              'inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40',
              importDestination === 'replace-vault'
                ? 'border border-red-500/40 bg-red-500/15 text-red-300 transition-colors hover:bg-red-500/25'
                : 'bg-gx-accent text-gx-dark transition-opacity hover:opacity-90'
            )}
          >
            {isImporting
              ? <Loader2 size={15} className="animate-spin" />
              : importDestination === 'replace-vault'
                ? <AlertTriangle size={15} />
                : <Upload size={15} />}
            {isImporting
              ? 'Importing...'
              : importDestination === 'replace-vault'
                ? 'Replace vault...'
                : importDestination === 'vault'
                  ? 'Add to vault'
                  : importDestination === 'current-window'
                    ? 'Add to current window'
                    : 'Open in new window'}
          </button>
        </div>
      );
    }

    if (importStage === 'result') {
      return (
        <div className="grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">
          <button
            type="button"
            onClick={handleImportAnother}
            className="inline-flex items-center justify-center rounded-lg border border-gx-border bg-gx-gray px-3 py-2.5 text-xs font-bold text-gx-text transition-colors hover:border-gx-accent/40 hover:bg-gx-accent/10"
          >
            Import another
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center rounded-lg bg-gx-accent px-3 py-2.5 text-xs font-bold text-gx-dark transition-opacity hover:opacity-90"
          >
            Done
          </button>
        </div>
      );
    }

    return null;
  };

  const renderedFooter = renderFooter();

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-2 backdrop-blur-sm sm:p-4"
      onMouseDown={(event) => {
        if (showReplaceConfirm) return;
        if (event.target === event.currentTarget && !isLocked) onClose();
      }}
      onKeyDown={handleOverlayKeyDown}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDrop={(event) => event.preventDefault()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-dialog-title"
        tabIndex={-1}
        className="flex max-h-full min-h-0 w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-gx-accent/20 bg-gx-gray text-gx-text shadow-2xl outline-none"
      >
        <div className="flex flex-shrink-0 items-start gap-3 border-b border-gx-border" style={{ padding: dialogPadding }}>
          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-gx-accent/15 text-gx-accent">
            <ArrowLeftRight size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="transfer-dialog-title" className="text-base font-bold text-gx-text">Transfer tabs</h2>
            <p className="mt-0.5 text-[11px] leading-relaxed text-gx-muted">
              Back up, share, or move tabs between browsers.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLocked}
            aria-label="Close transfer dialog"
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-gx-muted transition-colors hover:bg-gx-accent/10 hover:text-gx-text disabled:cursor-wait disabled:opacity-40"
          >
            <X size={17} />
          </button>
        </div>

        <div className="flex-shrink-0" style={{ paddingLeft: dialogPadding, paddingRight: dialogPadding, paddingTop: dialogPadding }}>
          <div role="tablist" aria-label="Transfer mode" className="grid grid-cols-2 gap-1 rounded-lg border border-gx-border bg-gx-dark/25 p-1">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'export'}
              aria-controls="transfer-export-panel"
              disabled={isLocked}
              onClick={() => setActiveTab('export')}
              className={cn(
                'flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-bold transition-colors',
                activeTab === 'export'
                  ? 'bg-gx-accent/15 text-gx-accent'
                  : 'text-gx-muted hover:bg-gx-accent/5 hover:text-gx-text',
                isLocked && 'cursor-wait opacity-50'
              )}
            >
              <Download size={14} />
              Export
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'import'}
              aria-controls="transfer-import-panel"
              disabled={isLocked}
              onClick={() => setActiveTab('import')}
              className={cn(
                'flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-bold transition-colors',
                activeTab === 'import'
                  ? 'bg-gx-accent/15 text-gx-accent'
                  : 'text-gx-muted hover:bg-gx-accent/5 hover:text-gx-text',
                isLocked && 'cursor-wait opacity-50'
              )}
            >
              <Upload size={14} />
              Import
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" style={{ padding: dialogPadding }}>
          {activeTab === 'export' ? (
            <div id="transfer-export-panel" role="tabpanel">
              {renderExportTab()}
            </div>
          ) : (
            <div id="transfer-import-panel" role="tabpanel">
              {importStage === 'input' && renderImportInput()}
              {importStage === 'preview' && renderImportPreview()}
              {importStage === 'result' && renderImportResult()}
            </div>
          )}
        </div>

        {renderedFooter && (
          <div className="flex-shrink-0 border-t border-gx-border bg-gx-dark/15" style={{ padding: dialogPadding }}>
            {renderedFooter}
          </div>
        )}
      </div>

      {showReplaceConfirm && parsedImport && sourceStats && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 p-2 backdrop-blur-sm sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isImporting) {
              setShowReplaceConfirm(false);
              setBackupStatus(null);
            }
          }}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes('Files')) event.preventDefault();
          }}
          onDrop={(event) => event.preventDefault()}
        >
          <div
            ref={confirmPanelRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="transfer-replace-title"
            aria-describedby="transfer-replace-description"
            tabIndex={-1}
            className="max-h-[calc(100vh-2rem)] w-full max-w-md overflow-y-auto rounded-xl border border-red-500/30 bg-gx-gray p-4 text-gx-text shadow-2xl outline-none"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-red-500/15 text-red-400">
                <AlertTriangle size={18} />
              </div>
              <div className="min-w-0">
                <h3 id="transfer-replace-title" className="text-sm font-bold text-gx-text">Replace the vault?</h3>
                <p id="transfer-replace-description" className="mt-1 text-[11px] leading-relaxed text-gx-muted">
                  {vaultHasContent
                    ? `This deletes ${describeCounts(vaultCounts.groups, vaultCounts.tabs)} currently saved in your vault and replaces them with ${describeCounts(sourceStats.groups, sourceStats.tabs)} from this import.`
                    : `This replaces your empty vault with ${describeCounts(sourceStats.groups, sourceStats.tabs)} from this import.`}
                </p>
                <p className="mt-2 text-[11px] leading-relaxed text-gx-muted">
                  This cannot be undone unless you back up the current vault first. Use "Backup Current Vault" to download a copy, then choose "Replace vault" when the backup is saved.
                </p>
              </div>
            </div>
            {backupStatus && (
              <div
                role={backupStatus.kind === 'error' ? 'alert' : 'status'}
                className={cn(
                  'mt-3 flex items-start gap-2 rounded-lg border p-2.5 text-[11px] leading-relaxed',
                  backupStatus.kind === 'error'
                    ? 'border-gx-red/30 bg-gx-red/10 text-gx-text'
                    : 'border-green-500/30 bg-green-500/10 text-green-300'
                )}
              >
                {backupStatus.kind === 'error'
                  ? <AlertTriangle size={14} className="mt-0.5 flex-shrink-0 text-gx-red" />
                  : <CheckCircle2 size={14} className="mt-0.5 flex-shrink-0" />}
                <span className="min-w-0 break-words">{backupStatus.message}</span>
              </div>
            )}
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleBackupCurrentVault}
                disabled={isImporting}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-gx-accent px-3 py-2.5 text-xs font-bold text-gx-dark transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download size={15} />
                Backup Current Vault
              </button>
              <button
                type="button"
                onClick={() => { void executeImport(); }}
                disabled={isImporting}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-xs font-bold text-red-300 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isImporting ? <Loader2 size={15} className="animate-spin" /> : <AlertTriangle size={15} />}
                {isImporting ? 'Replacing...' : 'Replace vault'}
              </button>
              <button
                ref={confirmCancelRef}
                type="button"
                onClick={handleCancelReplaceConfirm}
                disabled={isImporting}
                className="inline-flex items-center justify-center rounded-lg border border-gx-border bg-gx-gray px-3 py-2.5 text-xs font-bold text-gx-text transition-colors hover:border-gx-accent/40 hover:bg-gx-accent/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

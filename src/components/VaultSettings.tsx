import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Cloud, HardDrive, Link, Volume2, Snowflake, Menu } from 'lucide-react';
import { CollapsibleSection } from './ui/CollapsibleSection';
import { Toggle } from './ui/Toggle';
import { useHighlightScroll } from './ui/useHighlightScroll';
import { cn } from '../utils/cn';
import type { AppearanceSettings, VaultStorageResult, VaultQuotaInfo, QuotaWarningLevel } from '../types';
import { CHROME_SYNC_QUOTA_BYTES } from '../constants';
import { logger } from '../utils/logger';
import type { SettingSection } from './AppearanceSettingsPanel';

export const SETTING_SECTIONS: SettingSection[] = [
    {
        id: 'vault-sync',
        title: 'Cloud Sync',
        category: 'vault',
        icon: Cloud,
        controls: [
            { id: 'vault-sync-toggle', label: 'Sync Vault Across Devices', description: 'Vault syncs via Chrome/Opera account', keywords: ['sync', 'cloud', 'vault', 'chrome', 'storage'] },
            { id: 'vault-storage', label: 'Storage Used', keywords: ['storage', 'quota', 'used', 'limit'] },
        ],
    },
    {
        id: 'vault-restoration',
        title: 'Restoration',
        category: 'vault',
        icon: Link,
        controls: [
            { id: 'restore-pinned', label: 'Restore Pinned State', description: 'Reopen pinned tabs as pinned', keywords: ['restore', 'pinned', 'pin'] },
            { id: 'restore-muted', label: 'Restore Muted State', description: 'Reopen muted tabs as muted', keywords: ['restore', 'muted', 'mute'] },
            { id: 'restore-frozen', label: 'Keep Frozen State in Vault', description: 'Save and restore frozen state for vault tabs', keywords: ['restore', 'keep', 'frozen', 'freeze', 'discard', 'vault'] },
        ],
    },
    {
        id: 'vault-context-menu',
        title: 'Context Menu',
        category: 'vault',
        icon: Menu,
        controls: [
            { id: 'context-menu-save-link', label: 'Save Link to Vault', description: 'Show Save Link to Vault when right-clicking a link', keywords: ['context menu', 'right click', 'link', 'save', 'vault', 'browser'] },
            { id: 'context-menu-unsave-link', label: 'Unsave Link from Vault', description: 'Show Unsave Link from Vault when right-clicking a link', keywords: ['context menu', 'right click', 'link', 'unsave', 'remove', 'vault', 'browser'] },
        ],
    },
];

function warningColor(warningLevel: QuotaWarningLevel, kind: 'text' | 'bg'): string {
    if (warningLevel === 'critical') {
        return kind === 'text' ? 'text-gx-red' : 'bg-gx-red';
    }
    if (warningLevel === 'warning') {
        return kind === 'text' ? 'text-yellow-400' : 'bg-yellow-500';
    }
    return kind === 'text' ? 'text-gray-300' : 'bg-gx-accent';
}

interface VaultSettingsProps {
    appearanceSettings: AppearanceSettings;
    setAppearanceSettings: (settings: Partial<AppearanceSettings>) => void;
    setVaultSyncEnabled: (enabled: boolean) => Promise<VaultStorageResult>;
    vaultQuota: VaultQuotaInfo | null;
    expandedSections: Set<string>;
    toggleSection: (id: string) => void;
    highlightedControl?: { sectionId: string; controlId: string } | null;
}

export const VaultSettings: React.FC<VaultSettingsProps> = ({
    appearanceSettings,
    setAppearanceSettings,
    setVaultSyncEnabled,
    vaultQuota,
    expandedSections,
    toggleSection,
    highlightedControl
}) => {
    const syncToggleHighlighted = highlightedControl?.sectionId === 'vault-sync' && highlightedControl?.controlId === 'vault-sync-toggle';
    const storageHighlighted = highlightedControl?.sectionId === 'vault-sync' && highlightedControl?.controlId === 'vault-storage';
    const syncToggleRef = useHighlightScroll<HTMLDivElement>(syncToggleHighlighted);
    const storageRef = useHighlightScroll<HTMLDivElement>(storageHighlighted);
    const syncLimitKB = vaultQuota ? Math.round(vaultQuota.total / 1024) : Math.round(CHROME_SYNC_QUOTA_BYTES / 1024);

    return (
        <CollapsibleSection
            id="vault-sync"
            title="Cloud Sync"
            icon={Cloud}
            isExpanded={expandedSections.has('vault-sync')}
            onToggle={() => toggleSection('vault-sync')}
        >
            <div className="space-y-4">
                <div ref={syncToggleRef} id="vault-sync-toggle" className={cn(syncToggleHighlighted && "animate-pulse rounded-lg ring-2 ring-gx-accent -m-1 p-1")}>
                    <Toggle
                        checked={appearanceSettings.vaultSyncEnabled}
                        onChange={async (checked) => {
                            const previousValue = appearanceSettings.vaultSyncEnabled;
                            try {
                                await setVaultSyncEnabled(checked);
                            } catch (error: unknown) {
                                logger.error('[VaultSettings] Failed to toggle vault sync:', error);
                                setAppearanceSettings({ vaultSyncEnabled: previousValue });
                            }
                        }}
                        label="Sync Vault Across Devices"
                        description={
                            appearanceSettings.vaultSyncEnabled
                                ? `Vault syncs via Chrome/Opera account (${syncLimitKB}KB limit)`
                                : "Vault stored locally only (unlimited space)"
                        }
                    />
                </div>

                {vaultQuota && (
                    <div ref={storageRef} id="vault-storage" className={cn(
                        storageHighlighted && "animate-pulse rounded-lg ring-2 ring-gx-accent -m-1 p-1",
                        "bg-gx-gray/50 rounded-lg p-3 space-y-2"
                    )}>
                        <div className="flex items-center justify-between text-xs">
                            <span className="text-gray-400 flex items-center gap-2">
                                {appearanceSettings.vaultSyncEnabled ? (
                                    <Cloud size={12} className="text-gx-accent" />
                                ) : (
                                    <HardDrive size={12} className="text-gray-500" />
                                )}
                                Storage Used
                            </span>
                            <span className={cn(
                                "font-mono",
                                warningColor(vaultQuota.warningLevel, 'text')
                            )}>
                                {(vaultQuota.used / 1024).toFixed(1)} KB / {(vaultQuota.total / 1024).toFixed(0)} KB
                            </span>
                        </div>
                        <div className="relative h-2 bg-gx-dark rounded-full overflow-hidden">
                            <div
                                className={cn(
                                    "absolute h-full transition-all duration-300",
                                    warningColor(vaultQuota.warningLevel, 'bg')
                                )}
                                style={{ width: `${Math.min(vaultQuota.percentage * 100, 100)}%` }}
                            />
                        </div>
                        <div className="text-[10px] text-gray-500">
                            {Math.round(vaultQuota.percentage * 100)}% used
                            {vaultQuota.warningLevel !== 'none' && (
                                <span className={cn(
                                    "ml-2 font-bold uppercase",
                                    warningColor(vaultQuota.warningLevel, 'text')
                                )}>
                                    {vaultQuota.warningLevel === 'critical' ? 'Critical' : 'Warning'}
                                </span>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </CollapsibleSection>
    );
};

interface VaultContextMenuSettingsProps {
    appearanceSettings: AppearanceSettings;
    setAppearanceSettings: (settings: Partial<AppearanceSettings>) => void;
    expandedSections: Set<string>;
    toggleSection: (id: string) => void;
    highlightedControl?: { sectionId: string; controlId: string } | null;
}

export const VaultContextMenuSettings: React.FC<VaultContextMenuSettingsProps> = ({
    appearanceSettings,
    setAppearanceSettings,
    expandedSections,
    toggleSection,
    highlightedControl
}) => {
    const saveHighlighted = highlightedControl?.sectionId === 'vault-context-menu' && highlightedControl?.controlId === 'context-menu-save-link';
    const unsaveHighlighted = highlightedControl?.sectionId === 'vault-context-menu' && highlightedControl?.controlId === 'context-menu-unsave-link';
    const saveRef = useHighlightScroll<HTMLDivElement>(saveHighlighted);
    const unsaveRef = useHighlightScroll<HTMLDivElement>(unsaveHighlighted);

    return (
        <CollapsibleSection
            id="vault-context-menu"
            title="Context Menu"
            icon={Menu}
            isExpanded={expandedSections.has('vault-context-menu')}
            onToggle={() => toggleSection('vault-context-menu')}
        >
            <div className="space-y-4">
                <div ref={saveRef} id="context-menu-save-link" className={cn(saveHighlighted && "animate-pulse rounded-lg ring-2 ring-gx-accent -m-1 p-1")}>
                    <Toggle
                        checked={appearanceSettings.contextMenuSaveLink !== false}
                        onChange={(checked) => setAppearanceSettings({ contextMenuSaveLink: checked })}
                        label="Save Link to Vault"
                        description="Show Save Link to Vault when right-clicking a link"
                    />
                </div>
                <div ref={unsaveRef} id="context-menu-unsave-link" className={cn(unsaveHighlighted && "animate-pulse rounded-lg ring-2 ring-gx-accent -m-1 p-1")}>
                    <Toggle
                        checked={appearanceSettings.contextMenuUnsaveLink !== false}
                        onChange={(checked) => setAppearanceSettings({ contextMenuUnsaveLink: checked })}
                        label="Unsave Link from Vault"
                        description="Show Unsave Link from Vault when right-clicking a link"
                    />
                </div>
            </div>
        </CollapsibleSection>
    );
};

interface ConfirmDisableFrozenDialogProps {
    open: boolean;
    onConfirm: () => void;
    onCancel: () => void;
}

const ConfirmDisableFrozenDialog: React.FC<ConfirmDisableFrozenDialogProps> = ({ open, onConfirm, onCancel }) => {
    const dialogRef = useRef<HTMLDivElement>(null);
    const cancelRef = useRef<HTMLButtonElement>(null);
    const onCancelRef = useRef(onCancel);

    useEffect(() => {
        onCancelRef.current = onCancel;
    }, [onCancel]);

    useEffect(() => {
        if (!open) return;
        const previouslyFocused = document.activeElement as HTMLElement | null;
        cancelRef.current?.focus();
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                onCancelRef.current();
                return;
            }
            if (event.key !== 'Tab') return;
            const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
                'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            );
            const elements = focusable ? Array.from(focusable) : [];
            if (elements.length === 0) {
                event.preventDefault();
                return;
            }
            const first = elements[0];
            const last = elements[elements.length - 1];
            const activeInside = dialogRef.current?.contains(document.activeElement) ?? false;
            if (event.shiftKey) {
                if (!activeInside || document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                }
            } else if (!activeInside || document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            if (previouslyFocused && previouslyFocused.isConnected) {
                previouslyFocused.focus();
            }
        };
    }, [open]);

    if (!open) return null;

    return createPortal(
        <div
            className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/60"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onCancel();
            }}
        >
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="confirm-disable-frozen-title"
                className="w-80 rounded-lg border border-gx-accent/20 bg-gx-gray p-4 shadow-2xl"
            >
                <div className="flex items-start gap-3">
                    <Snowflake className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />
                    <div>
                        <p id="confirm-disable-frozen-title" className="text-sm font-bold text-gx-text">
                            Turn off Keep Frozen State in Vault?
                        </p>
                        <p className="mt-1 text-[11px] text-gx-muted">
                            This removes frozen state from all saved vault tabs. You can undo this action.
                        </p>
                    </div>
                </div>
                <div className="mt-4 flex justify-end gap-2">
                    <button
                        ref={cancelRef}
                        type="button"
                        onClick={onCancel}
                        className="rounded border border-gx-border px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gx-muted transition-colors hover:bg-gx-hover hover:text-gx-text"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        className="rounded bg-gx-red/20 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gx-red transition-colors hover:bg-gx-red/30"
                    >
                        Turn Off and Remove
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

interface VaultRestorationSettingsProps {
    appearanceSettings: AppearanceSettings;
    setAppearanceSettings: (settings: Partial<AppearanceSettings>) => void;
    clearVaultFrozenState?: () => Promise<void>;
    expandedSections: Set<string>;
    toggleSection: (id: string) => void;
    highlightedControl?: { sectionId: string; controlId: string } | null;
}

export const VaultRestorationSettings: React.FC<VaultRestorationSettingsProps> = ({
    appearanceSettings,
    setAppearanceSettings,
    clearVaultFrozenState,
    expandedSections,
    toggleSection,
    highlightedControl
}) => {
    const [showDisableConfirm, setShowDisableConfirm] = useState(false);
    const pinnedHighlighted = highlightedControl?.sectionId === 'vault-restoration' && highlightedControl?.controlId === 'restore-pinned';
    const mutedHighlighted = highlightedControl?.sectionId === 'vault-restoration' && highlightedControl?.controlId === 'restore-muted';
    const frozenHighlighted = highlightedControl?.sectionId === 'vault-restoration' && highlightedControl?.controlId === 'restore-frozen';
    const pinnedRef = useHighlightScroll<HTMLDivElement>(pinnedHighlighted);
    const mutedRef = useHighlightScroll<HTMLDivElement>(mutedHighlighted);
    const frozenRef = useHighlightScroll<HTMLDivElement>(frozenHighlighted);

    const handleConfirmDisableFrozen = () => {
        setShowDisableConfirm(false);
        setAppearanceSettings({ restoreFrozenState: false });
        if (clearVaultFrozenState) {
            void clearVaultFrozenState().catch((error: unknown) => {
                logger.error('[VaultSettings] Failed to remove frozen state from vault:', error);
            });
        }
    };

    return (
        <CollapsibleSection
            id="vault-restoration"
            title="Restoration"
            icon={Link}
            isExpanded={expandedSections.has('vault-restoration')}
            onToggle={() => toggleSection('vault-restoration')}
        >
            <div className="space-y-4">
                <div ref={pinnedRef} id="restore-pinned" className={cn(pinnedHighlighted && "animate-pulse rounded-lg ring-2 ring-gx-accent -m-1 p-1")}>
                    <Toggle
                        checked={appearanceSettings.restorePinnedState}
                        onChange={(checked) => setAppearanceSettings({ restorePinnedState: checked })}
                        label="Restore Pinned State"
                        description="Reopen pinned tabs as pinned"
                    />
                </div>
                <div ref={mutedRef} id="restore-muted" className={cn(mutedHighlighted && "animate-pulse rounded-lg ring-2 ring-gx-accent -m-1 p-1")}>
                    <Toggle
                        checked={appearanceSettings.restoreMutedState}
                        onChange={(checked) => setAppearanceSettings({ restoreMutedState: checked })}
                        label="Restore Muted State"
                        description="Reopen muted tabs as muted"
                    />
                </div>
                <div ref={frozenRef} id="restore-frozen" className={cn(frozenHighlighted && "animate-pulse rounded-lg ring-2 ring-gx-accent -m-1 p-1")}>
                    <Toggle
                        checked={appearanceSettings.restoreFrozenState}
                        onChange={(checked) => {
                            if (!checked && appearanceSettings.restoreFrozenState) {
                                setShowDisableConfirm(true);
                                return;
                            }
                            setAppearanceSettings({ restoreFrozenState: checked });
                        }}
                        label="Keep Frozen State in Vault"
                        description="Save and restore frozen state for vault tabs"
                    />
                </div>
            </div>
            <ConfirmDisableFrozenDialog
                open={showDisableConfirm}
                onConfirm={handleConfirmDisableFrozen}
                onCancel={() => setShowDisableConfirm(false)}
            />
        </CollapsibleSection>
    );
};

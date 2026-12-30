import React, { useState, useRef, useEffect } from 'react';
import { MousePointer, Pin, Keyboard, Search as SearchIcon, ArrowDownUp, GripVertical, Sidebar, Box, Snowflake } from 'lucide-react';
import { CollapsibleSection } from './ui/CollapsibleSection';
import { Slider } from './ui/Slider';
import { Toggle } from './ui/Toggle';
import { Dropdown } from './ui/Dropdown';
import { Button } from './ui/Button';
import {
    DRAG_OPACITY_MIN,
    DRAG_OPACITY_MAX,
    DRAG_OPACITY_STEP,
    DROP_ANIMATION_DURATION_MIN,
    DROP_ANIMATION_DURATION_MAX,
    DROP_ANIMATION_DURATION_STEP,
    DROP_ANIMATION_DURATION_DEFAULT_MS,
    SEARCH_DEBOUNCE_MIN,
    SEARCH_DEBOUNCE_MAX,
    SEARCH_DEBOUNCE_STEP,
    SEARCH_DEBOUNCE_MS
} from '../constants';
import { formatHotkey, DEFAULT_SIDEBAR_TOGGLE_HOTKEY, DEFAULT_MANAGER_PAGE_HOTKEY, normalizeHotkeyFromEvent, isValidHotkey, hotkeysEqual } from '../utils/hotkeys';
import { logger } from '../utils/logger';
import { cn } from '../utils/cn';
import { useHighlightScroll } from './ui/useHighlightScroll';
import type { AppearanceSettings, ToolbarClickAction, TabElementOrder } from '../types';
import type { SettingSection } from './AppearanceSettingsPanel';

export const SETTING_SECTIONS: SettingSection[] = [
    {
        id: 'drag-drop',
        title: 'Drag & Drop',
        category: 'behavior',
        icon: MousePointer,
        controls: [
            { id: 'dragged-opacity', label: 'Dragged Item Opacity', keywords: ['drag', 'opacity', 'dragged'] },
            { id: 'drop-animation-duration', label: 'Drop Animation Duration', keywords: ['drop', 'animation', 'duration', 'delay', 'overlay'] },
        ],
    },
    {
        id: 'tab-manager',
        title: 'Tab Manager',
        category: 'behavior',
        icon: Pin,
        controls: [
            { id: 'auto-pin-tab-manager', label: 'Auto-Pin Tab Manager', description: 'Automatically pin the Tab Manager page when opened via extension icon', keywords: ['auto', 'pin', 'tab', 'manager'] },
            { id: 'focus-existing-tab', label: 'Focus Existing Tab', description: 'If Tab Manager is already open, switch to it instead of creating a new tab', keywords: ['focus', 'existing', 'tab'] },
            { id: 'configure-shortcut', label: 'Configure Shortcut', keywords: ['shortcut', 'keyboard', 'hotkey'] },
        ],
    },
    {
        id: 'tab-actions',
        title: 'Tab Actions',
        category: 'behavior',
        icon: Snowflake,
        controls: [
            { id: 'skip-pinned-bulk-actions', label: 'Skip Pinned Tabs', description: 'Keep pinned tabs open and unfrozen when using Freeze Other Tabs, Close Other Tabs, or Freeze All', keywords: ['pinned', 'pin', 'freeze', 'close', 'other', 'bulk'] },
            { id: 'skip-active-tab-freeze', label: 'Keep Active Tab Unfrozen', description: 'Leave the currently active tab loaded when freezing tabs', keywords: ['active', 'freeze', 'frozen', 'tab'] },
            { id: 'confirm-close-other-tabs', label: 'Confirm Close Other Tabs', description: 'Ask before closing multiple tabs with Close Other Tabs', keywords: ['confirm', 'close', 'other', 'tabs', 'dialog'] },
        ],
    },
    {
        id: 'search',
        title: 'Search',
        category: 'behavior',
        icon: SearchIcon,
        controls: [
            { id: 'search-debounce', label: 'Search Debounce', keywords: ['search', 'debounce', 'delay'] },
        ],
    },
    {
        id: 'sort-groups',
        title: 'Sort Groups',
        category: 'behavior',
        icon: ArrowDownUp,
        controls: [
            { id: 'sort-live-groups', label: 'Sort Live Groups by Tab Count', description: 'Sort Live Workspace groups from most to least tabs', keywords: ['sort', 'live', 'groups', 'count'] },
            { id: 'sort-vault-groups', label: 'Sort Vault Groups by Tab Count', description: 'Sort Neural Vault groups from most to least tabs', keywords: ['sort', 'vault', 'groups', 'count'] },
        ],
    },
    {
        id: 'tab-layout',
        title: 'Tab Layout',
        category: 'behavior',
        icon: GripVertical,
        controls: [
            { id: 'element-order', label: 'Element Order', keywords: ['element', 'order', 'layout', 'favicon', 'indicator', 'position'] },
        ],
    },
    {
        id: 'sidebar-actions',
        title: 'Sidebar Actions',
        category: 'behavior',
        icon: Sidebar,
        controls: [
            { id: 'toolbar-click', label: 'Toolbar Click Action', keywords: ['toolbar', 'click', 'sidebar', 'manager', 'page'] },
            { id: 'sidebar-toggle-hotkey', label: 'Sidebar Toggle Hotkey', keywords: ['sidebar', 'toggle', 'hotkey', 'keyboard'] },
            { id: 'manager-page-hotkey', label: 'Manager Page Hotkey', keywords: ['manager', 'page', 'hotkey', 'keyboard'] },
        ],
    },
];

interface BehaviorTabProps {
    appearanceSettings: AppearanceSettings;
    setAppearanceSettings: (settings: Partial<AppearanceSettings>) => void;
    expandedSections: Set<string>;
    toggleSection: (id: string) => void;
    highlightedControl?: { sectionId: string; controlId: string } | null;
}

type HotkeyField = 'sidebarToggleHotkey' | 'managerPageHotkey';
const MODIFIER_KEY_CODES = new Set([
  'ControlLeft', 'ControlRight', 'MetaLeft', 'MetaRight',
  'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight',
]);

export const BehaviorTab: React.FC<BehaviorTabProps> = ({
  appearanceSettings,
  setAppearanceSettings,
  expandedSections,
  toggleSection,
  highlightedControl,
}) => {
  const isHighlighted = (sectionId: string, controlId: string) =>
    highlightedControl?.sectionId === sectionId && highlightedControl?.controlId === controlId;
  const configureShortcutHighlighted = isHighlighted('tab-manager', 'configure-shortcut');
  const sidebarHotkeyHighlighted = isHighlighted('sidebar-actions', 'sidebar-toggle-hotkey');
  const managerHotkeyHighlighted = isHighlighted('sidebar-actions', 'manager-page-hotkey');
  const configureShortcutRef = useHighlightScroll<HTMLButtonElement>(configureShortcutHighlighted);
  const sidebarHotkeyRef = useHighlightScroll<HTMLDivElement>(sidebarHotkeyHighlighted);
  const managerHotkeyRef = useHighlightScroll<HTMLDivElement>(managerHotkeyHighlighted);
  const [shortcutCopied, setShortcutCopied] = useState(false);
  const [recordingHotkey, setRecordingHotkey] = useState<HotkeyField | null>(null);
  const [hotkeyError, setHotkeyError] = useState<string | null>(null);
  const shortcutTimeoutRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (shortcutTimeoutRef.current) {
        clearTimeout(shortcutTimeoutRef.current);
        shortcutTimeoutRef.current = undefined;
      }
    };
  }, []);

  const handleHotkeyKeyDown = (field: HotkeyField, event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (recordingHotkey !== field) return;
    event.preventDefault();
    event.stopPropagation();

    if (event.key === 'Escape') {
      setRecordingHotkey(null);
      setHotkeyError(null);
      return;
    }

    if (event.code === '' || MODIFIER_KEY_CODES.has(event.code)) return;

    const binding = normalizeHotkeyFromEvent(event.nativeEvent);
    if (!isValidHotkey(binding)) {
      setHotkeyError('Use at least one modifier key (Ctrl, Alt, Shift, or Cmd).');
      return;
    }

    const otherField: HotkeyField = field === 'sidebarToggleHotkey' ? 'managerPageHotkey' : 'sidebarToggleHotkey';
    if (hotkeysEqual(binding, appearanceSettings[otherField])) {
      setHotkeyError('This hotkey is already used by the other action.');
      return;
    }

    setHotkeyError(null);
    setRecordingHotkey(null);
    setAppearanceSettings({ [field]: binding });
  };

  const startRecordingHotkey = (field: HotkeyField) => {
    setHotkeyError(null);
    setRecordingHotkey((current) => (current === field ? null : field));
  };

    return (
        <>
            <CollapsibleSection
                id="drag-drop"
                title="Drag & Drop"
                icon={MousePointer}
                isExpanded={expandedSections.has('drag-drop')}
                onToggle={() => toggleSection('drag-drop')}
            >
                <Slider
                    value={appearanceSettings.dragOpacity}
                    onChange={(value) => setAppearanceSettings({ dragOpacity: value })}
                    min={DRAG_OPACITY_MIN}
                    max={DRAG_OPACITY_MAX}
                    step={DRAG_OPACITY_STEP}
                    label="Dragged Item Opacity"
                    displayValue={`${Math.round(appearanceSettings.dragOpacity * 100)}%`}
                    highlighted={isHighlighted('drag-drop', 'dragged-opacity')}
                />
                <Slider
                    value={appearanceSettings.dropAnimationDuration ?? DROP_ANIMATION_DURATION_DEFAULT_MS}
                    onChange={(value) => setAppearanceSettings({ dropAnimationDuration: value })}
                    min={DROP_ANIMATION_DURATION_MIN}
                    max={DROP_ANIMATION_DURATION_MAX}
                    step={DROP_ANIMATION_DURATION_STEP}
                    label="Drop Animation Duration"
                    displayValue={`${appearanceSettings.dropAnimationDuration ?? DROP_ANIMATION_DURATION_DEFAULT_MS}ms`}
                    highlighted={isHighlighted('drag-drop', 'drop-animation-duration')}
                />
            </CollapsibleSection>

            <CollapsibleSection
                id="tab-manager"
                title="Tab Manager"
                icon={Pin}
                isExpanded={expandedSections.has('tab-manager')}
                onToggle={() => toggleSection('tab-manager')}
            >
                <Toggle
                    checked={appearanceSettings.autoPinTabManager}
                    onChange={(checked) => setAppearanceSettings({ autoPinTabManager: checked })}
                    label="Auto-Pin Tab Manager"
                    description="Automatically pin the Tab Manager page when opened via extension icon"
                    highlighted={isHighlighted('tab-manager', 'auto-pin-tab-manager')}
                />
                <Toggle
                    checked={appearanceSettings.focusExistingTab ?? true}
                    onChange={(checked) => setAppearanceSettings({ focusExistingTab: checked })}
                    label="Focus Existing Tab"
                    description="If Tab Manager is already open, switch to it instead of creating a new tab"
                    highlighted={isHighlighted('tab-manager', 'focus-existing-tab')}
                />
                <div className="h-2" />
                <button
                    ref={configureShortcutRef}
                    onClick={async () => {
                        try {
                            await navigator.clipboard.writeText('chrome://extensions/shortcuts');
                            if (shortcutTimeoutRef.current !== undefined) {
                                clearTimeout(shortcutTimeoutRef.current);
                            }
                            setShortcutCopied(true);
                            shortcutTimeoutRef.current = window.setTimeout(() => setShortcutCopied(false), 2000);
                        } catch (err) {
                            logger.error('BehaviorTab', 'Failed to copy shortcut URL:', err);
                        }
                    }}
                    className={cn(
                        "flex items-center gap-3 w-full p-3 rounded-lg transition-all border bg-gx-gray border-white/5 hover:border-gx-accent/20",
                        configureShortcutHighlighted && "ring-2 ring-gx-accent animate-pulse"
                    )}
                >
                    <Keyboard className="w-5 h-5 text-gx-accent" />
                    <div className="flex-1 text-left">
                        <span className="text-xs font-bold block text-gray-300">
                            Configure Shortcut
                        </span>
                        <span className="text-[10px] text-gray-500 block mt-0.5">
                            {shortcutCopied
                                ? 'Copied! Paste in address bar to open shortcuts'
                                : 'Copy link and paste in address bar to customize keyboard shortcut'}
                        </span>
                    </div>
                </button>
            </CollapsibleSection>

            <CollapsibleSection
                id="tab-actions"
                title="Tab Actions"
                icon={Snowflake}
                isExpanded={expandedSections.has('tab-actions')}
                onToggle={() => toggleSection('tab-actions')}
            >
                <Toggle
                    checked={appearanceSettings.skipPinnedTabsOnBulkActions !== false}
                    onChange={(checked) => setAppearanceSettings({ skipPinnedTabsOnBulkActions: checked })}
                    label="Skip Pinned Tabs"
                    description="Keep pinned tabs open and unfrozen when using Freeze Other Tabs, Close Other Tabs, or Freeze All"
                    highlighted={isHighlighted('tab-actions', 'skip-pinned-bulk-actions')}
                />
                <Toggle
                    checked={appearanceSettings.skipActiveTabOnFreeze !== false}
                    onChange={(checked) => setAppearanceSettings({ skipActiveTabOnFreeze: checked })}
                    label="Keep Active Tab Unfrozen"
                    description="Leave the currently active tab loaded when freezing tabs"
                    highlighted={isHighlighted('tab-actions', 'skip-active-tab-freeze')}
                />
                <Toggle
                    checked={appearanceSettings.confirmCloseOtherTabs !== false}
                    onChange={(checked) => setAppearanceSettings({ confirmCloseOtherTabs: checked })}
                    label="Confirm Close Other Tabs"
                    description="Ask before closing multiple tabs with Close Other Tabs"
                    highlighted={isHighlighted('tab-actions', 'confirm-close-other-tabs')}
                />
            </CollapsibleSection>

            <CollapsibleSection
                id="search"
                title="Search"
                icon={SearchIcon}
                isExpanded={expandedSections.has('search')}
                onToggle={() => toggleSection('search')}
            >
                <Slider
                    value={appearanceSettings.searchDebounce ?? SEARCH_DEBOUNCE_MS}
                    onChange={(value) => setAppearanceSettings({ searchDebounce: value })}
                    min={SEARCH_DEBOUNCE_MIN}
                    max={SEARCH_DEBOUNCE_MAX}
                    step={SEARCH_DEBOUNCE_STEP}
                    label="Search Debounce"
                    displayValue={`${appearanceSettings.searchDebounce ?? SEARCH_DEBOUNCE_MS}ms`}
                    highlighted={isHighlighted('search', 'search-debounce')}
                />
            </CollapsibleSection>

            <CollapsibleSection
                id="sort-groups"
                title="Sort Groups"
                icon={ArrowDownUp}
                isExpanded={expandedSections.has('sort-groups')}
                onToggle={() => toggleSection('sort-groups')}
            >
                <Toggle
                    checked={appearanceSettings.sortGroupsByCount}
                    onChange={(checked) => setAppearanceSettings({ sortGroupsByCount: checked })}
                    label="Sort Live Groups by Tab Count"
                    description="When enabled, Live Workspace groups are sorted from most to least tabs"
                    highlighted={isHighlighted('sort-groups', 'sort-live-groups')}
                />
                <Toggle
                    checked={appearanceSettings.sortVaultGroupsByCount}
                    onChange={(checked) => setAppearanceSettings({ sortVaultGroupsByCount: checked })}
                    label="Sort Vault Groups by Tab Count"
                    description="When enabled, Neural Vault groups are sorted from most to least tabs"
                    highlighted={isHighlighted('sort-groups', 'sort-vault-groups')}
                />
            </CollapsibleSection>

            <CollapsibleSection
                id="tab-layout"
                title="Tab Layout"
                icon={GripVertical}
                isExpanded={expandedSections.has('tab-layout')}
                onToggle={() => toggleSection('tab-layout')}
            >
                <Dropdown
                    value={appearanceSettings.tabElementOrder}
                    onChange={(value) => setAppearanceSettings({ tabElementOrder: value as TabElementOrder })}
                    options={[
                        { value: 'favicon-indicators-title', label: 'Favicon → Indicators → Title' },
                        { value: 'indicators-first', label: 'Indicators → Favicon → Title' },
                        { value: 'favicon-first', label: 'Favicon → Title → Indicators' },
                    ]}
                    label="Element Order"
                    highlighted={isHighlighted('tab-layout', 'element-order')}
                />
            </CollapsibleSection>

            <CollapsibleSection
                id="sidebar-actions"
                title="Sidebar Actions"
                icon={Sidebar}
                isExpanded={expandedSections.has('sidebar-actions')}
                onToggle={() => toggleSection('sidebar-actions')}
            >
                <div className="space-y-4">
                    <Dropdown
                        value={appearanceSettings.toolbarClickAction}
                        onChange={(value) => {
                            const validActions: ToolbarClickAction[] = ['toggle-sidebar', 'open-manager-page'];
                            if (validActions.includes(value as ToolbarClickAction)) {
                                setAppearanceSettings({ toolbarClickAction: value as ToolbarClickAction });
                            }
                        }}
                        options={[
                            { value: 'toggle-sidebar', label: 'Toggle Sidebar', icon: Sidebar },
                            { value: 'open-manager-page', label: 'Open Manager Page', icon: Box },
                        ]}
                        label="Toolbar Click Action"
                        highlighted={isHighlighted('sidebar-actions', 'toolbar-click')}
                    />

                    <div ref={sidebarHotkeyRef} className={cn("space-y-2", sidebarHotkeyHighlighted && "rounded-lg ring-2 ring-gx-accent animate-pulse p-1 -m-1")}>
                        <span className="text-[10px] text-gray-500 font-bold tracking-widest uppercase block">Sidebar Toggle Hotkey</span>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => startRecordingHotkey('sidebarToggleHotkey')}
                                onKeyDown={(event) => handleHotkeyKeyDown('sidebarToggleHotkey', event)}
                                onBlur={() => {
                                    if (recordingHotkey === 'sidebarToggleHotkey') setRecordingHotkey(null);
                                }}
                                aria-label="Change sidebar toggle hotkey"
                                className="flex-1 px-3 py-2.5 bg-gx-gray border border-white/5 rounded-lg text-left hover:border-gx-accent/30 transition-colors"
                            >
                                <span className="text-xs text-gray-200 font-mono">
                                    {recordingHotkey === 'sidebarToggleHotkey'
                                        ? 'Press new hotkey...'
                                        : formatHotkey(appearanceSettings.sidebarToggleHotkey)}
                                </span>
                            </Button>
                            <Button
                                variant="link"
                                onClick={() => setAppearanceSettings({ sidebarToggleHotkey: DEFAULT_SIDEBAR_TOGGLE_HOTKEY })}
                                className="px-3 py-2 text-[10px] text-gray-500 hover:text-gx-red transition-colors"
                                aria-label="Reset sidebar toggle hotkey"
                            >
                                Reset
                            </Button>
                        </div>
                    </div>

                    <div ref={managerHotkeyRef} className={cn("space-y-2", managerHotkeyHighlighted && "rounded-lg ring-2 ring-gx-accent animate-pulse p-1 -m-1")}>
                        <span className="text-[10px] text-gray-500 font-bold tracking-widest uppercase block">Manager Page Hotkey</span>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => startRecordingHotkey('managerPageHotkey')}
                                onKeyDown={(event) => handleHotkeyKeyDown('managerPageHotkey', event)}
                                onBlur={() => {
                                    if (recordingHotkey === 'managerPageHotkey') setRecordingHotkey(null);
                                }}
                                aria-label="Change manager page hotkey"
                                className="flex-1 px-3 py-2.5 bg-gx-gray border border-white/5 rounded-lg text-left hover:border-gx-accent/30 transition-colors"
                            >
                                <span className="text-xs text-gray-200 font-mono">
                                    {recordingHotkey === 'managerPageHotkey'
                                        ? 'Press new hotkey...'
                                        : formatHotkey(appearanceSettings.managerPageHotkey)}
                                </span>
                            </Button>
                            <Button
                                variant="link"
                                onClick={() => setAppearanceSettings({ managerPageHotkey: DEFAULT_MANAGER_PAGE_HOTKEY })}
                                className="px-3 py-2 text-[10px] text-gray-500 hover:text-gx-red transition-colors"
                                aria-label="Reset manager page hotkey"
                            >
                                Reset
                            </Button>
                        </div>
                    </div>

                    {hotkeyError && (
                        <p role="alert" className="text-[10px] text-gx-red">{hotkeyError}</p>
                    )}
                </div>
            </CollapsibleSection>
        </>
    );
};

import React, { useState, useEffect } from 'react';
import { ZoomIn, Layout, SlidersHorizontal, Sidebar, MinusCircle, Minus, Layers, Plus, Check, LayoutPanelTop } from 'lucide-react';
import { CollapsibleSection } from './ui/CollapsibleSection';
import { Dropdown } from './ui/Dropdown';
import { Slider } from './ui/Slider';
import { Toggle } from './ui/Toggle';
import { cn } from '../utils/cn';
import { SpacingIcon } from './ui/SpacingIcon';
import {
    UI_SCALE_MIN,
    UI_SCALE_MAX,
    UI_SCALE_STEP,
    SIDEBAR_MIN_WIDTH,
    SIDEBAR_MAX_WIDTH_PCT_MIN,
    SIDEBAR_MAX_WIDTH_PCT_MAX,
    SIDEBAR_MAX_WIDTH_PCT_DEFAULT,
    SIDEBAR_HEADER_PADDING_MIN,
    SIDEBAR_HEADER_PADDING_MAX,
    SIDEBAR_HEADER_PADDING_DEFAULT,
    SIDEBAR_HEADER_PADDING_STEP,
    SIDEBAR_ROW_GAP_MIN,
    SIDEBAR_ROW_GAP_MAX,
    SIDEBAR_ROW_GAP_DEFAULT,
    SIDEBAR_ROW_GAP_STEP,
    SIDEBAR_BUTTON_GAP_MIN,
    SIDEBAR_BUTTON_GAP_MAX,
    SIDEBAR_BUTTON_GAP_DEFAULT,
    SIDEBAR_BUTTON_GAP_STEP,
    SIDEBAR_BUTTON_PADDING_Y_MIN,
    SIDEBAR_BUTTON_PADDING_Y_MAX,
    SIDEBAR_BUTTON_PADDING_Y_DEFAULT,
    SIDEBAR_BUTTON_PADDING_Y_STEP,
    SIDEBAR_BUTTON_ICON_SIZE_MIN,
    SIDEBAR_BUTTON_ICON_SIZE_MAX,
    SIDEBAR_BUTTON_ICON_SIZE_DEFAULT,
    SIDEBAR_BUTTON_ICON_SIZE_STEP,
    PANEL_HEADER_PADDING_TOP_MIN,
    PANEL_HEADER_PADDING_TOP_MAX,
    PANEL_HEADER_PADDING_TOP_DEFAULT,
    PANEL_HEADER_PADDING_TOP_STEP,
    PANEL_HEADER_PADDING_BOTTOM_MIN,
    PANEL_HEADER_PADDING_BOTTOM_MAX,
    PANEL_HEADER_PADDING_BOTTOM_DEFAULT,
    PANEL_HEADER_PADDING_BOTTOM_STEP,
    PANEL_HEADER_PADDING_LEFT_MIN,
    PANEL_HEADER_PADDING_LEFT_MAX,
    PANEL_HEADER_PADDING_LEFT_DEFAULT,
    PANEL_HEADER_PADDING_LEFT_STEP,
    PANEL_HEADER_PADDING_RIGHT_MIN,
    PANEL_HEADER_PADDING_RIGHT_MAX,
    PANEL_HEADER_PADDING_RIGHT_DEFAULT,
    PANEL_HEADER_PADDING_RIGHT_STEP,
    PANEL_HEADER_ICON_TITLE_GAP_MIN,
    PANEL_HEADER_ICON_TITLE_GAP_MAX,
    PANEL_HEADER_ICON_TITLE_GAP_DEFAULT,
    PANEL_HEADER_ICON_TITLE_GAP_STEP,
    PANEL_HEADER_TITLE_ACTION_GAP_MIN,
    PANEL_HEADER_TITLE_ACTION_GAP_MAX,
    PANEL_HEADER_TITLE_ACTION_GAP_DEFAULT,
    PANEL_HEADER_TITLE_ACTION_GAP_STEP,
    PANEL_HEADER_ACTION_GAP_MIN,
    PANEL_HEADER_ACTION_GAP_MAX,
    PANEL_HEADER_ACTION_GAP_DEFAULT,
    PANEL_HEADER_ACTION_GAP_STEP,
    PANEL_LIST_GAP_MIN,
    PANEL_LIST_GAP_MAX,
    PANEL_LIST_GAP_DEFAULT,
    PANEL_LIST_GAP_STEP,
    PANEL_LIST_PADDING_TOP_MIN,
    PANEL_LIST_PADDING_TOP_MAX,
    PANEL_LIST_PADDING_TOP_DEFAULT,
    PANEL_LIST_PADDING_TOP_STEP,
    PANEL_LIST_PADDING_BOTTOM_MIN,
    PANEL_LIST_PADDING_BOTTOM_MAX,
    PANEL_LIST_PADDING_BOTTOM_DEFAULT,
    PANEL_LIST_PADDING_BOTTOM_STEP,
    PANEL_LIST_PADDING_X_MIN,
    PANEL_LIST_PADDING_X_MAX,
    PANEL_LIST_PADDING_X_DEFAULT,
    PANEL_LIST_PADDING_X_STEP,
    GROUP_TAB_PADDING_X_MIN,
    GROUP_TAB_PADDING_X_MAX,
    GROUP_TAB_PADDING_X_DEFAULT,
    GROUP_TAB_PADDING_X_STEP,
    GROUP_TAB_PADDING_TOP_MIN,
    GROUP_TAB_PADDING_TOP_MAX,
    GROUP_TAB_PADDING_TOP_DEFAULT,
    GROUP_TAB_PADDING_TOP_STEP,
    GROUP_TAB_PADDING_BOTTOM_MIN,
    GROUP_TAB_PADDING_BOTTOM_MAX,
    GROUP_TAB_PADDING_BOTTOM_DEFAULT,
    GROUP_TAB_PADDING_BOTTOM_STEP,
    SETTINGS_HEADER_PADDING_MIN,
    SETTINGS_HEADER_PADDING_MAX,
    SETTINGS_HEADER_PADDING_DEFAULT,
    SETTINGS_HEADER_PADDING_STEP,
    SETTINGS_TABS_PADDING_MIN,
    SETTINGS_TABS_PADDING_MAX,
    SETTINGS_TABS_PADDING_DEFAULT,
    SETTINGS_TABS_PADDING_STEP,
    SETTINGS_TAB_GAP_MIN,
    SETTINGS_TAB_GAP_MAX,
    SETTINGS_TAB_GAP_DEFAULT,
    SETTINGS_TAB_GAP_STEP,
    SETTINGS_CONTENT_PADDING_MIN,
    SETTINGS_CONTENT_PADDING_MAX,
    SETTINGS_CONTENT_PADDING_DEFAULT,
    SETTINGS_CONTENT_PADDING_STEP,
    SETTINGS_SECTION_GAP_MIN,
    SETTINGS_SECTION_GAP_MAX,
    SETTINGS_SECTION_GAP_DEFAULT,
    SETTINGS_SECTION_GAP_STEP,
    TAB_GAP_MIN,
    TAB_GAP_MAX,
    TAB_GAP_DEFAULT,
    TAB_GAP_STEP,
    TAB_INDICATOR_GAP_MIN,
    TAB_INDICATOR_GAP_MAX,
    TAB_INDICATOR_GAP_DEFAULT,
    TAB_INDICATOR_GAP_STEP,
    TAB_FAVICON_MARGIN_LEFT_MIN,
    TAB_FAVICON_MARGIN_LEFT_MAX,
    TAB_FAVICON_MARGIN_LEFT_DEFAULT,
    TAB_FAVICON_MARGIN_LEFT_STEP,
    TAB_FAVICON_MARGIN_RIGHT_MIN,
    TAB_FAVICON_MARGIN_RIGHT_MAX,
    TAB_FAVICON_MARGIN_RIGHT_DEFAULT,
    TAB_FAVICON_MARGIN_RIGHT_STEP,
    SEARCH_BAR_BUTTON_GAP_MIN,
    SEARCH_BAR_BUTTON_GAP_MAX,
    SEARCH_BAR_BUTTON_GAP_DEFAULT,
    SEARCH_BAR_BUTTON_GAP_STEP,
    SEARCH_BAR_SCOPE_GAP_MIN,
    SEARCH_BAR_SCOPE_GAP_MAX,
    SEARCH_BAR_SCOPE_GAP_DEFAULT,
    SEARCH_BAR_SCOPE_GAP_STEP,
    SEARCH_BAR_PADDING_X_MIN,
    SEARCH_BAR_PADDING_X_MAX,
    SEARCH_BAR_PADDING_X_DEFAULT,
    SEARCH_BAR_PADDING_X_STEP,
    SEARCH_BAR_PADDING_Y_MIN,
    SEARCH_BAR_PADDING_Y_MAX,
    SEARCH_BAR_PADDING_Y_DEFAULT,
    SEARCH_BAR_PADDING_Y_STEP,
    SEARCH_BAR_INNER_GAP_MIN,
    SEARCH_BAR_INNER_GAP_MAX,
    SEARCH_BAR_INNER_GAP_DEFAULT,
    SEARCH_BAR_INNER_GAP_STEP,
    SEARCH_BAR_MIN_WIDTH_MIN,
    SEARCH_BAR_MIN_WIDTH_MAX,
    SEARCH_BAR_MIN_WIDTH_DEFAULT,
    SEARCH_BAR_MIN_WIDTH_STEP,
    SEARCH_BAR_FONT_SIZE_MIN,
    SEARCH_BAR_FONT_SIZE_MAX,
    SEARCH_BAR_FONT_SIZE_DEFAULT,
    SEARCH_BAR_FONT_SIZE_STEP,
    SEARCH_BAR_ICON_SIZE_MIN,
    SEARCH_BAR_ICON_SIZE_MAX,
    SEARCH_BAR_ICON_SIZE_DEFAULT,
    SEARCH_BAR_ICON_SIZE_STEP,
    GROUP_TAB_GAP_MIN,
    GROUP_TAB_GAP_MAX,
    GROUP_TAB_GAP_DEFAULT,
    GROUP_TAB_GAP_STEP,
    GROUP_HEADER_PADDING_TOP_MIN,
    GROUP_HEADER_PADDING_TOP_MAX,
    GROUP_HEADER_PADDING_TOP_STEP,
    GROUP_HEADER_PADDING_BOTTOM_MIN,
    GROUP_HEADER_PADDING_BOTTOM_MAX,
    GROUP_HEADER_PADDING_BOTTOM_STEP,
    GROUP_HEADER_PADDING_LEFT_MIN,
    GROUP_HEADER_PADDING_LEFT_MAX,
    GROUP_HEADER_PADDING_LEFT_STEP,
    GROUP_HEADER_PADDING_RIGHT_MIN,
    GROUP_HEADER_PADDING_RIGHT_MAX,
    GROUP_HEADER_PADDING_RIGHT_STEP,
    GROUP_HEADER_GAP_MIN,
    GROUP_HEADER_GAP_MAX,
    GROUP_HEADER_GAP_DEFAULT,
    GROUP_HEADER_GAP_STEP,
    GROUP_BORDER_WIDTH_MIN,
    GROUP_BORDER_WIDTH_MAX,
    GROUP_BORDER_WIDTH_DEFAULT,
    GROUP_BORDER_WIDTH_STEP,
    TAB_PADDING_MIN,
    TAB_PADDING_MAX,
    TAB_PADDING_STEP,
    TAB_ACTION_BUTTON_GAP_MIN,
    TAB_ACTION_BUTTON_GAP_MAX,
    TAB_ACTION_BUTTON_GAP_DEFAULT,
    TAB_ACTION_BUTTON_GAP_STEP,
    TAB_FAVICON_DISPLAY_SIZE_MIN,
    TAB_FAVICON_DISPLAY_SIZE_MAX,
    TAB_FAVICON_DISPLAY_SIZE_DEFAULT,
    TAB_FAVICON_DISPLAY_SIZE_STEP,
    ACTIVE_INDICATOR_WIDTH_MIN,
    ACTIVE_INDICATOR_WIDTH_MAX,
    ACTIVE_INDICATOR_WIDTH_DEFAULT,
    ACTIVE_INDICATOR_WIDTH_STEP,
    ACTIVE_INDICATOR_HEIGHT_MIN,
    ACTIVE_INDICATOR_HEIGHT_MAX,
    ACTIVE_INDICATOR_HEIGHT_DEFAULT,
    ACTIVE_INDICATOR_HEIGHT_STEP,
    TAB_INDICATOR_ICON_SIZE_MIN,
    TAB_INDICATOR_ICON_SIZE_MAX,
    TAB_INDICATOR_ICON_SIZE_DEFAULT,
    TAB_INDICATOR_ICON_SIZE_STEP,
    TAB_BORDER_WIDTH_MIN,
    TAB_BORDER_WIDTH_MAX,
    TAB_BORDER_WIDTH_DEFAULT,
    TAB_BORDER_WIDTH_STEP,
    CONTEXT_MENU_ITEM_PADDING_X_MIN,
    CONTEXT_MENU_ITEM_PADDING_X_MAX,
    CONTEXT_MENU_ITEM_PADDING_X_DEFAULT,
    CONTEXT_MENU_ITEM_PADDING_X_STEP,
    CONTEXT_MENU_ITEM_PADDING_Y_MIN,
    CONTEXT_MENU_ITEM_PADDING_Y_MAX,
    CONTEXT_MENU_ITEM_PADDING_Y_DEFAULT,
    CONTEXT_MENU_ITEM_PADDING_Y_STEP,
    CONTEXT_MENU_ITEM_FONT_SIZE_MIN,
    CONTEXT_MENU_ITEM_FONT_SIZE_MAX,
    CONTEXT_MENU_ITEM_FONT_SIZE_DEFAULT,
    CONTEXT_MENU_ITEM_FONT_SIZE_STEP,
    CONTEXT_MENU_ITEM_GAP_MIN,
    CONTEXT_MENU_ITEM_GAP_MAX,
    CONTEXT_MENU_ITEM_GAP_DEFAULT,
    CONTEXT_MENU_ITEM_GAP_STEP,
    DIALOG_PADDING_MIN,
    DIALOG_PADDING_MAX,
    DIALOG_PADDING_DEFAULT,
    DIALOG_PADDING_STEP,
    DROPZONE_PADDING_MIN,
    DROPZONE_PADDING_MAX,
    DROPZONE_PADDING_DEFAULT,
    DROPZONE_PADDING_STEP,
    EMPTY_STATE_PADDING_MIN,
    EMPTY_STATE_PADDING_MAX,
    EMPTY_STATE_PADDING_DEFAULT,
    EMPTY_STATE_PADDING_STEP,
} from '../constants';
import { getGroupHeaderPadding, getTabDensityPadding } from '../utils/spacingHelpers';
import type { AppearanceSettings, ButtonSize, SidebarLayoutMode, SidebarDockSide } from '../types';
import type { SettingSection } from './AppearanceSettingsPanel';

export const SETTING_SECTIONS: SettingSection[] = [
    {
        id: 'ui-scale',
        title: 'UI Scale',
        category: 'layout',
        icon: ZoomIn,
        controls: [
            { id: 'interface-scale', label: 'Interface Scale', keywords: ['scale', 'zoom', 'interface', 'ui'] },
            { id: 'settings-scale', label: 'Settings Panel Scale', keywords: ['settings', 'panel', 'scale'] },
        ],
    },
    {
        id: 'tab-density',
        title: 'Tab Density',
        category: 'layout',
        icon: Layout,
        controls: [
            { id: 'tab-density-options', label: 'Tab Density', keywords: ['tab', 'density', 'minified', 'compact', 'normal', 'spacious'] },
        ],
    },
    {
        id: 'tab-spacing',
        title: 'Tab Spacing',
        category: 'layout',
        icon: SlidersHorizontal,
        controls: [
            { id: 'tab-element-gap', label: 'Element Gap', keywords: ['tab', 'gap', 'spacing', 'element'] },
            { id: 'tab-indicator-gap', label: 'Indicator Gap', keywords: ['tab', 'indicator', 'gap', 'spacing'] },
            { id: 'tab-favicon-margin-left', label: 'Favicon Margin Left', keywords: ['tab', 'favicon', 'margin', 'left', 'spacing'] },
            { id: 'tab-favicon-margin-right', label: 'Favicon Margin Right', keywords: ['tab', 'favicon', 'margin', 'right', 'spacing'] },
            { id: 'tab-padding-top', label: 'Tab Padding Top', keywords: ['tab', 'padding', 'top'] },
            { id: 'tab-padding-bottom', label: 'Tab Padding Bottom', keywords: ['tab', 'padding', 'bottom'] },
            { id: 'tab-padding-left', label: 'Tab Padding Left', keywords: ['tab', 'padding', 'left'] },
            { id: 'tab-padding-right', label: 'Tab Padding Right', keywords: ['tab', 'padding', 'right'] },
            { id: 'tab-action-button-gap', label: 'Tab Action Button Gap', keywords: ['tab', 'action', 'button', 'gap'] },
            { id: 'tab-favicon-display-size', label: 'Favicon Display Size', keywords: ['tab', 'favicon', 'icon', 'size'] },
            { id: 'active-indicator-width', label: 'Active Indicator Width', keywords: ['tab', 'active', 'indicator', 'width'] },
            { id: 'active-indicator-height', label: 'Active Indicator Height', keywords: ['tab', 'active', 'indicator', 'height'] },
            { id: 'tab-indicator-icon-size', label: 'Indicator Icon Size', keywords: ['tab', 'indicator', 'icon', 'size'] },
            { id: 'tab-border-width', label: 'Tab Border Width', keywords: ['tab', 'border', 'width'] },
        ],
    },
    {
        id: 'buttons',
        title: 'Buttons',
        category: 'layout',
        icon: SlidersHorizontal,
        controls: [
            { id: 'button-size', label: 'Button Size', keywords: ['button', 'size', 'small', 'medium', 'large'] },
            { id: 'custom-button-hover-size', label: 'Custom Button Size', keywords: ['button', 'hover', 'size', 'custom', 'padding'] },
            { id: 'button-hover-padding', label: 'Button Padding', keywords: ['button', 'padding', 'px', 'pixels'] },
        ],
    },
    {
        id: 'sidebar',
        title: 'Sidebar',
        category: 'layout',
        icon: Sidebar,
        controls: [
            { id: 'dock-side', label: 'Dock Side', keywords: ['dock', 'side', 'left', 'right'] },
            { id: 'layout-mode', label: 'Layout Mode', keywords: ['layout', 'mode', 'overlay', 'push'] },
            { id: 'sidebar-width', label: 'Sidebar Width', keywords: ['sidebar', 'width'] },
            { id: 'max-width', label: 'Max Width', keywords: ['max', 'width', 'percentage'] },
        ],
    },
    {
        id: 'sidebar-spacing',
        title: 'Sidebar Spacing',
        category: 'layout',
        icon: SpacingIcon,
        controls: [
            { id: 'sidebar-header-padding', label: 'Sidebar Header Padding', keywords: ['sidebar', 'header', 'padding'] },
            { id: 'sidebar-row-gap', label: 'Sidebar Row Gap', keywords: ['sidebar', 'row', 'gap'] },
            { id: 'sidebar-button-gap', label: 'Sidebar Button Gap', keywords: ['sidebar', 'button', 'gap'] },
            { id: 'sidebar-button-padding-y', label: 'Sidebar Button Padding Y', keywords: ['sidebar', 'button', 'padding', 'vertical'] },
            { id: 'sidebar-button-icon-size', label: 'Sidebar Button Icon Size', keywords: ['sidebar', 'button', 'icon', 'size'] },
        ],
    },
    {
        id: 'panel-layout',
        title: 'Panel Layout',
        category: 'layout',
        icon: LayoutPanelTop,
        controls: [
            { id: 'compact-headers', label: 'Compact Headers', description: 'Use smaller headers for tab groups to save space', keywords: ['compact', 'small', 'headers'] },
            { id: 'show-panel-name', label: 'Show Panel Name', description: 'Display "Live" and "Vault" text in panel headers', keywords: ['panel', 'name', 'text', 'header'] },
            { id: 'show-panel-icon', label: 'Show Panel Icon', description: 'Display folder and save icons in panel headers', keywords: ['panel', 'icon', 'header'] },
            { id: 'collapse-expand-layout', label: 'Horizontal Collapse/Expand', description: 'Stack collapse/expand buttons horizontally instead of vertically', keywords: ['collapse', 'expand', 'layout', 'buttons', 'vertical', 'horizontal'] },
        ],
    },
    {
        id: 'panel-spacing',
        title: 'Panel Spacing',
        category: 'layout',
        icon: SpacingIcon,
        controls: [
            { id: 'panel-header-padding-top', label: 'Panel Header Padding Top', keywords: ['panel', 'header', 'padding', 'top'] },
            { id: 'panel-header-padding-bottom', label: 'Panel Header Padding Bottom', keywords: ['panel', 'header', 'padding', 'bottom'] },
            { id: 'panel-header-padding-left', label: 'Panel Header Padding Left', keywords: ['panel', 'header', 'padding', 'left'] },
            { id: 'panel-header-padding-right', label: 'Panel Header Padding Right', keywords: ['panel', 'header', 'padding', 'right'] },
            { id: 'panel-header-icon-title-gap', label: 'Panel Header Icon-Title Gap', keywords: ['panel', 'header', 'icon', 'title', 'gap'] },
            { id: 'panel-header-title-action-gap', label: 'Panel Header Title-Action Gap', keywords: ['panel', 'header', 'title', 'action', 'gap'] },
            { id: 'panel-header-action-gap', label: 'Panel Header Action Button Gap', keywords: ['panel', 'header', 'action', 'gap', 'button'] },
            { id: 'panel-list-gap', label: 'Panel List Gap', keywords: ['panel', 'list', 'gap'] },
            { id: 'panel-list-padding-top', label: 'Panel List Padding Top', keywords: ['panel', 'list', 'padding', 'top'] },
            { id: 'panel-list-padding-bottom', label: 'Panel List Padding Bottom', keywords: ['panel', 'list', 'padding', 'bottom'] },
            { id: 'panel-list-padding-x', label: 'List Padding Left/Right', keywords: ['panel', 'list', 'padding', 'left', 'right', 'horizontal', 'tab', 'group', 'spacing'] },
            { id: 'group-tab-padding-x', label: 'Group Tab Padding Left/Right', keywords: ['group', 'island', 'tab', 'padding', 'left', 'right', 'horizontal', 'spacing'] },
            { id: 'group-tab-padding-top', label: 'Group Tab Padding Top', keywords: ['group', 'island', 'tab', 'padding', 'top', 'vertical', 'spacing'] },
            { id: 'group-tab-padding-bottom', label: 'Group Tab Padding Bottom', keywords: ['group', 'island', 'tab', 'padding', 'bottom', 'vertical', 'spacing'] },
            { id: 'group-tab-gap', label: 'Group Tab Gap', keywords: ['group', 'island', 'tab', 'gap', 'spacing'] },
            { id: 'group-header-padding-top', label: 'Group Header Padding Top', keywords: ['group', 'header', 'padding', 'top'] },
            { id: 'group-header-padding-bottom', label: 'Group Header Padding Bottom', keywords: ['group', 'header', 'padding', 'bottom'] },
            { id: 'group-header-padding-left', label: 'Group Header Padding Left', keywords: ['group', 'header', 'padding', 'left'] },
            { id: 'group-header-padding-right', label: 'Group Header Padding Right', keywords: ['group', 'header', 'padding', 'right'] },
            { id: 'group-header-gap', label: 'Group Header Item Gap', keywords: ['group', 'header', 'item', 'gap'] },
            { id: 'group-border-width', label: 'Group Border Width', keywords: ['group', 'island', 'border', 'width'] },
            { id: 'dropzone-padding', label: 'Drop Zone Padding', keywords: ['drop', 'zone', 'dropzone', 'padding'] },
            { id: 'empty-state-padding', label: 'Empty State Padding', keywords: ['empty', 'state', 'padding'] },
        ],
    },
    {
        id: 'search-bar',
        title: 'Search Bar',
        category: 'layout',
        icon: SpacingIcon,
        controls: [
            { id: 'search-bar-button-gap', label: 'Button Gap', keywords: ['search', 'bar', 'button', 'gap', 'spacing'] },
            { id: 'search-bar-scope-gap', label: 'Scope Button Gap', keywords: ['search', 'scope', 'button', 'gap', 'current', 'all'] },
            { id: 'search-bar-padding-x', label: 'Search Bar Padding Left/Right', keywords: ['search', 'bar', 'padding', 'horizontal'] },
            { id: 'search-bar-padding-y', label: 'Search Bar Padding Top/Bottom', keywords: ['search', 'bar', 'padding', 'vertical'] },
            { id: 'search-bar-inner-gap', label: 'Search Bar Inner Gap', keywords: ['search', 'bar', 'icon', 'input', 'gap', 'inner'] },
            { id: 'search-bar-min-width', label: 'Search Bar Min Width', keywords: ['search', 'bar', 'width', 'min'] },
            { id: 'search-bar-font-size', label: 'Search Bar Font Size', keywords: ['search', 'bar', 'font', 'size'] },
            { id: 'search-bar-icon-size', label: 'Search Bar Icon Size', keywords: ['search', 'bar', 'icon', 'size'] },
        ],
    },
    {
        id: 'menus-dialogs',
        title: 'Menus & Dialogs',
        category: 'layout',
        icon: SpacingIcon,
        controls: [
            { id: 'context-menu-item-padding-x', label: 'Menu Item Padding Left/Right', keywords: ['context', 'menu', 'item', 'padding', 'horizontal'] },
            { id: 'context-menu-item-padding-y', label: 'Menu Item Padding Top/Bottom', keywords: ['context', 'menu', 'item', 'padding', 'vertical'] },
            { id: 'context-menu-item-font-size', label: 'Menu Item Font Size', keywords: ['context', 'menu', 'item', 'font', 'size'] },
            { id: 'context-menu-item-gap', label: 'Menu Item Icon Gap', keywords: ['context', 'menu', 'item', 'icon', 'gap'] },
            { id: 'dialog-padding', label: 'Dialog Padding', keywords: ['dialog', 'padding'] },
        ],
    },
    {
        id: 'settings-spacing',
        title: 'Settings Spacing',
        category: 'layout',
        icon: SpacingIcon,
        controls: [
            { id: 'settings-header-padding', label: 'Settings Header Padding', keywords: ['settings', 'header', 'padding'] },
            { id: 'settings-tabs-padding', label: 'Settings Tabs Padding', keywords: ['settings', 'tabs', 'padding'] },
            { id: 'settings-tab-gap', label: 'Settings Tab Gap', keywords: ['settings', 'tab', 'gap'] },
            { id: 'settings-content-padding', label: 'Settings Content Padding', keywords: ['settings', 'content', 'padding'] },
            { id: 'settings-section-gap', label: 'Settings Section Gap', keywords: ['settings', 'section', 'gap'] },
        ],
    },
];

interface LayoutTabProps {
    appearanceSettings: AppearanceSettings;
    setAppearanceSettings: (settings: Partial<AppearanceSettings>) => void;
    expandedSections: Set<string>;
    toggleSection: (id: string) => void;
    highlightedControl?: { sectionId: string; controlId: string } | null;
}

export const LayoutTab: React.FC<LayoutTabProps> = ({
    appearanceSettings,
    setAppearanceSettings,
    expandedSections,
    toggleSection,
    highlightedControl,
}) => {
    const sidebarWidthMaxPct = appearanceSettings.sidebarWidthMaxPct ?? SIDEBAR_MAX_WIDTH_PCT_DEFAULT;
    const densityPadding = getTabDensityPadding(appearanceSettings.tabDensity);
    const groupHeaderDefaults = getGroupHeaderPadding(appearanceSettings.compactGroupHeaders);
    const [sidebarMaxPx, setSidebarMaxPx] = useState(() =>
        typeof window !== 'undefined' ? Math.floor(window.innerWidth * (sidebarWidthMaxPct / 100)) : 1920
    );

    useEffect(() => {
        const handleResize = () => {
            const newMax = Math.floor(window.innerWidth * (sidebarWidthMaxPct / 100));
            setSidebarMaxPx(newMax);
        };
        handleResize();
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, [sidebarWidthMaxPct]);

    useEffect(() => {
        const newMax = Math.floor((typeof window !== 'undefined' ? window.innerWidth : 1920) * (sidebarWidthMaxPct / 100));
        if (appearanceSettings.sidebarWidthPx > newMax) {
            setAppearanceSettings({ sidebarWidthPx: newMax });
        }
    }, [sidebarWidthMaxPct, setAppearanceSettings]);

    return (
        <>
            <CollapsibleSection
                id="ui-scale"
                title="UI Scale"
                icon={ZoomIn}
                isExpanded={expandedSections.has('ui-scale')}
                onToggle={() => toggleSection('ui-scale')}
            >
                <div className="space-y-4">
                    <Slider
                        value={appearanceSettings.uiScale}
                        onChange={(value) => setAppearanceSettings({ uiScale: value })}
                        min={UI_SCALE_MIN}
                        max={UI_SCALE_MAX}
                        step={UI_SCALE_STEP}
                        label="Interface Scale"
                        displayValue={`${Math.round(appearanceSettings.uiScale * 100)}%`}
                    />
                    <Slider
                        value={appearanceSettings.settingsScale}
                        onChange={(value) => setAppearanceSettings({ settingsScale: value })}
                        min={UI_SCALE_MIN}
                        max={UI_SCALE_MAX}
                        step={UI_SCALE_STEP}
                        label="Settings Panel Scale"
                        displayValue={`${Math.round(appearanceSettings.settingsScale * 100)}%`}
                    />
                </div>
            </CollapsibleSection>

            <CollapsibleSection
                id="tab-density"
                title="Tab Density"
                icon={Layout}
                isExpanded={expandedSections.has('tab-density')}
                onToggle={() => toggleSection('tab-density')}
            >
                <div className="grid grid-cols-4 gap-2">
                    {[
                        { value: 'minified', label: 'Minified', icon: MinusCircle },
                        { value: 'compact', label: 'Compact', icon: Minus },
                        { value: 'normal', label: 'Normal', icon: Layers },
                        { value: 'spacious', label: 'Spacious', icon: Plus },
                    ].map((density) => (
                        <button
                            type="button"
                            key={density.value}
                            onClick={() => setAppearanceSettings({ tabDensity: density.value as 'minified' | 'compact' | 'normal' | 'spacious' })}
                            aria-pressed={appearanceSettings.tabDensity === density.value}
                            className={cn(
                                "flex flex-col items-center gap-2 p-4 rounded-lg border transition-all",
                                appearanceSettings.tabDensity === density.value
                                    ? "bg-gx-cyan/10 border-gx-cyan/50"
                                    : "bg-gx-gray border-white/5 hover:border-gx-cyan/30"
                            )}
                        >
                            <density.icon size={20} className={cn(
                                appearanceSettings.tabDensity === density.value ? "text-gx-cyan" : "text-gray-500"
                            )} />
                            <span className={cn(
                                "text-[10px] font-bold uppercase tracking-wider",
                                appearanceSettings.tabDensity === density.value ? "text-gx-cyan" : "text-gray-500"
                            )}>
                                {density.label}
                            </span>
                        </button>
                    ))}
                </div>
            </CollapsibleSection>

            <CollapsibleSection
                id="tab-spacing"
                title="Tab Spacing"
                icon={SpacingIcon}
                isExpanded={expandedSections.has('tab-spacing')}
                onToggle={() => toggleSection('tab-spacing')}
            >
                <div className="space-y-4">
                    <Slider
                        value={appearanceSettings.tabGap ?? TAB_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ tabGap: value })}
                        min={TAB_GAP_MIN}
                        max={TAB_GAP_MAX}
                        step={TAB_GAP_STEP}
                        label="Element Gap"
                        displayValue={`${appearanceSettings.tabGap ?? TAB_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.tabIndicatorGap ?? TAB_INDICATOR_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ tabIndicatorGap: value })}
                        min={TAB_INDICATOR_GAP_MIN}
                        max={TAB_INDICATOR_GAP_MAX}
                        step={TAB_INDICATOR_GAP_STEP}
                        label="Indicator Gap"
                        displayValue={`${appearanceSettings.tabIndicatorGap ?? TAB_INDICATOR_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.tabFaviconMarginLeft ?? TAB_FAVICON_MARGIN_LEFT_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ tabFaviconMarginLeft: value })}
                        min={TAB_FAVICON_MARGIN_LEFT_MIN}
                        max={TAB_FAVICON_MARGIN_LEFT_MAX}
                        step={TAB_FAVICON_MARGIN_LEFT_STEP}
                        label="Favicon Margin Left"
                        displayValue={`${appearanceSettings.tabFaviconMarginLeft ?? TAB_FAVICON_MARGIN_LEFT_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.tabFaviconMarginRight ?? TAB_FAVICON_MARGIN_RIGHT_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ tabFaviconMarginRight: value })}
                        min={TAB_FAVICON_MARGIN_RIGHT_MIN}
                        max={TAB_FAVICON_MARGIN_RIGHT_MAX}
                        step={TAB_FAVICON_MARGIN_RIGHT_STEP}
                        label="Favicon Margin Right"
                        displayValue={`${appearanceSettings.tabFaviconMarginRight ?? TAB_FAVICON_MARGIN_RIGHT_DEFAULT}px`}
                    />
                    <div className="text-[10px] text-gx-muted font-bold tracking-widest uppercase">Tab Padding</div>
                    <Slider
                        value={appearanceSettings.tabPaddingTop ?? densityPadding.top}
                        onChange={(value) => setAppearanceSettings({ tabPaddingTop: value })}
                        min={TAB_PADDING_MIN}
                        max={TAB_PADDING_MAX}
                        step={TAB_PADDING_STEP}
                        label="Tab Padding Top"
                        displayValue={`${appearanceSettings.tabPaddingTop ?? densityPadding.top}px`}
                    />
                    <Slider
                        value={appearanceSettings.tabPaddingBottom ?? densityPadding.bottom}
                        onChange={(value) => setAppearanceSettings({ tabPaddingBottom: value })}
                        min={TAB_PADDING_MIN}
                        max={TAB_PADDING_MAX}
                        step={TAB_PADDING_STEP}
                        label="Tab Padding Bottom"
                        displayValue={`${appearanceSettings.tabPaddingBottom ?? densityPadding.bottom}px`}
                    />
                    <Slider
                        value={appearanceSettings.tabPaddingLeft ?? densityPadding.left}
                        onChange={(value) => setAppearanceSettings({ tabPaddingLeft: value })}
                        min={TAB_PADDING_MIN}
                        max={TAB_PADDING_MAX}
                        step={TAB_PADDING_STEP}
                        label="Tab Padding Left"
                        displayValue={`${appearanceSettings.tabPaddingLeft ?? densityPadding.left}px`}
                    />
                    <Slider
                        value={appearanceSettings.tabPaddingRight ?? densityPadding.right}
                        onChange={(value) => setAppearanceSettings({ tabPaddingRight: value })}
                        min={TAB_PADDING_MIN}
                        max={TAB_PADDING_MAX}
                        step={TAB_PADDING_STEP}
                        label="Tab Padding Right"
                        displayValue={`${appearanceSettings.tabPaddingRight ?? densityPadding.right}px`}
                    />
                    <div className="text-[10px] text-gx-muted font-bold tracking-widest uppercase">Tab Appearance</div>
                    <Slider
                        value={appearanceSettings.tabActionButtonGap ?? TAB_ACTION_BUTTON_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ tabActionButtonGap: value })}
                        min={TAB_ACTION_BUTTON_GAP_MIN}
                        max={TAB_ACTION_BUTTON_GAP_MAX}
                        step={TAB_ACTION_BUTTON_GAP_STEP}
                        label="Action Button Gap"
                        displayValue={`${appearanceSettings.tabActionButtonGap ?? TAB_ACTION_BUTTON_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.tabFaviconDisplaySize ?? TAB_FAVICON_DISPLAY_SIZE_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ tabFaviconDisplaySize: value })}
                        min={TAB_FAVICON_DISPLAY_SIZE_MIN}
                        max={TAB_FAVICON_DISPLAY_SIZE_MAX}
                        step={TAB_FAVICON_DISPLAY_SIZE_STEP}
                        label="Favicon Display Size"
                        displayValue={`${appearanceSettings.tabFaviconDisplaySize ?? TAB_FAVICON_DISPLAY_SIZE_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.activeIndicatorWidth ?? ACTIVE_INDICATOR_WIDTH_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ activeIndicatorWidth: value })}
                        min={ACTIVE_INDICATOR_WIDTH_MIN}
                        max={ACTIVE_INDICATOR_WIDTH_MAX}
                        step={ACTIVE_INDICATOR_WIDTH_STEP}
                        label="Active Indicator Width"
                        displayValue={`${appearanceSettings.activeIndicatorWidth ?? ACTIVE_INDICATOR_WIDTH_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.activeIndicatorHeight ?? ACTIVE_INDICATOR_HEIGHT_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ activeIndicatorHeight: value })}
                        min={ACTIVE_INDICATOR_HEIGHT_MIN}
                        max={ACTIVE_INDICATOR_HEIGHT_MAX}
                        step={ACTIVE_INDICATOR_HEIGHT_STEP}
                        label="Active Indicator Height"
                        displayValue={`${appearanceSettings.activeIndicatorHeight ?? ACTIVE_INDICATOR_HEIGHT_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.tabIndicatorIconSize ?? TAB_INDICATOR_ICON_SIZE_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ tabIndicatorIconSize: value })}
                        min={TAB_INDICATOR_ICON_SIZE_MIN}
                        max={TAB_INDICATOR_ICON_SIZE_MAX}
                        step={TAB_INDICATOR_ICON_SIZE_STEP}
                        label="Indicator Icon Size"
                        displayValue={`${appearanceSettings.tabIndicatorIconSize ?? TAB_INDICATOR_ICON_SIZE_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.tabBorderWidth ?? TAB_BORDER_WIDTH_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ tabBorderWidth: value })}
                        min={TAB_BORDER_WIDTH_MIN}
                        max={TAB_BORDER_WIDTH_MAX}
                        step={TAB_BORDER_WIDTH_STEP}
                        label="Tab Border Width"
                        displayValue={`${appearanceSettings.tabBorderWidth ?? TAB_BORDER_WIDTH_DEFAULT}px`}
                    />
                </div>
            </CollapsibleSection>

            <CollapsibleSection
                id="buttons"
                title="Buttons"
                icon={SlidersHorizontal}
                isExpanded={expandedSections.has('buttons')}
                onToggle={() => toggleSection('buttons')}
            >
                <div className="space-y-4">
                    <Dropdown
                        value={appearanceSettings.buttonSize}
                        onChange={(value) => setAppearanceSettings({ buttonSize: value as ButtonSize })}
                        options={[
                            { value: 'small', label: 'Small' },
                            { value: 'medium', label: 'Medium' },
                            { value: 'large', label: 'Large' },
                        ]}
                        label="Button Size"
                    />
                    <Toggle
                        checked={appearanceSettings.customButtonHoverSize}
                        onChange={(checked) => setAppearanceSettings({ customButtonHoverSize: checked })}
                        label="Enable Custom Hover Padding"
                        description="Override the default button padding with a custom value"
                        highlighted={highlightedControl?.sectionId === 'buttons' && highlightedControl?.controlId === 'custom-button-hover-size'}
                    />
                    <div className={cn(!appearanceSettings.customButtonHoverSize && "opacity-50 pointer-events-none")}>
                        <Slider
                            value={appearanceSettings.buttonHoverPaddingPx}
                            onChange={(value) => setAppearanceSettings({ buttonHoverPaddingPx: value })}
                            min={2}
                            max={24}
                            step={1}
                            label="Button Padding"
                            displayValue={`${appearanceSettings.buttonHoverPaddingPx}px`}
                        />
                    </div>
                </div>
            </CollapsibleSection>

            <CollapsibleSection
                id="sidebar"
                title="Sidebar"
                icon={Sidebar}
                isExpanded={expandedSections.has('sidebar')}
                onToggle={() => toggleSection('sidebar')}
            >
                <div className="space-y-4">
                    <Dropdown
                        value={appearanceSettings.sidebarDockSide}
                        onChange={(value) => {
                            const validSides: SidebarDockSide[] = ['left', 'right'];
                            if (validSides.includes(value as SidebarDockSide)) {
                                setAppearanceSettings({ sidebarDockSide: value as SidebarDockSide });
                            }
                        }}
                        options={[
                            { value: 'left', label: 'Left Side' },
                            { value: 'right', label: 'Right Side' },
                        ]}
                        label="Dock Side"
                    />
                    <Dropdown
                        value={appearanceSettings.sidebarLayoutMode}
                        onChange={(value) => {
                            const validModes: SidebarLayoutMode[] = ['overlay', 'push'];
                            if (validModes.includes(value as SidebarLayoutMode)) {
                                setAppearanceSettings({ sidebarLayoutMode: value as SidebarLayoutMode });
                            }
                        }}
                        options={[
                            { value: 'overlay', label: 'Overlay (on top)' },
                            { value: 'push', label: 'Push (move page)' },
                        ]}
                        label="Layout Mode"
                    />
                    <Slider
                        value={appearanceSettings.sidebarWidthPx}
                        onChange={(value) => setAppearanceSettings({ sidebarWidthPx: value })}
                        min={SIDEBAR_MIN_WIDTH}
                        max={sidebarMaxPx}
                        step={10}
                        label="Sidebar Width"
                        displayValue={`${appearanceSettings.sidebarWidthPx}px`}
                    />
                    <Slider
                        value={sidebarWidthMaxPct}
                        onChange={(value) => setAppearanceSettings({ sidebarWidthMaxPct: value })}
                        min={SIDEBAR_MAX_WIDTH_PCT_MIN}
                        max={SIDEBAR_MAX_WIDTH_PCT_MAX}
                        step={1}
                        label="Max Width"
                        displayValue={`${sidebarWidthMaxPct}%`}
                    />
                </div>
            </CollapsibleSection>

            <CollapsibleSection
                id="sidebar-spacing"
                title="Sidebar Spacing"
                icon={SpacingIcon}
                isExpanded={expandedSections.has('sidebar-spacing')}
                onToggle={() => toggleSection('sidebar-spacing')}
            >
                <div className="space-y-4">
                    <Slider
                        value={appearanceSettings.sidebarHeaderPadding ?? SIDEBAR_HEADER_PADDING_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ sidebarHeaderPadding: value })}
                        min={SIDEBAR_HEADER_PADDING_MIN}
                        max={SIDEBAR_HEADER_PADDING_MAX}
                        step={SIDEBAR_HEADER_PADDING_STEP}
                        label="Header Padding"
                        displayValue={`${appearanceSettings.sidebarHeaderPadding ?? SIDEBAR_HEADER_PADDING_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.sidebarRowGap ?? SIDEBAR_ROW_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ sidebarRowGap: value })}
                        min={SIDEBAR_ROW_GAP_MIN}
                        max={SIDEBAR_ROW_GAP_MAX}
                        step={SIDEBAR_ROW_GAP_STEP}
                        label="Row Gap"
                        displayValue={`${appearanceSettings.sidebarRowGap ?? SIDEBAR_ROW_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.sidebarButtonGap ?? SIDEBAR_BUTTON_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ sidebarButtonGap: value })}
                        min={SIDEBAR_BUTTON_GAP_MIN}
                        max={SIDEBAR_BUTTON_GAP_MAX}
                        step={SIDEBAR_BUTTON_GAP_STEP}
                        label="Button Gap"
                        displayValue={`${appearanceSettings.sidebarButtonGap ?? SIDEBAR_BUTTON_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.sidebarButtonPaddingY ?? SIDEBAR_BUTTON_PADDING_Y_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ sidebarButtonPaddingY: value })}
                        min={SIDEBAR_BUTTON_PADDING_Y_MIN}
                        max={SIDEBAR_BUTTON_PADDING_Y_MAX}
                        step={SIDEBAR_BUTTON_PADDING_Y_STEP}
                        label="Button Padding Y"
                        displayValue={`${appearanceSettings.sidebarButtonPaddingY ?? SIDEBAR_BUTTON_PADDING_Y_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.sidebarButtonIconSize ?? SIDEBAR_BUTTON_ICON_SIZE_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ sidebarButtonIconSize: value })}
                        min={SIDEBAR_BUTTON_ICON_SIZE_MIN}
                        max={SIDEBAR_BUTTON_ICON_SIZE_MAX}
                        step={SIDEBAR_BUTTON_ICON_SIZE_STEP}
                        label="Button Icon Size"
                        displayValue={`${appearanceSettings.sidebarButtonIconSize ?? SIDEBAR_BUTTON_ICON_SIZE_DEFAULT}px`}
                    />
                </div>
            </CollapsibleSection>

            <CollapsibleSection
                id="panel-layout"
                title="Panel Layout"
                icon={LayoutPanelTop}
                isExpanded={expandedSections.has('panel-layout')}
                onToggle={() => toggleSection('panel-layout')}
            >
                <div className="space-y-2">
                    <Toggle
                        checked={appearanceSettings.compactGroupHeaders}
                        onChange={(checked) => setAppearanceSettings({ compactGroupHeaders: checked })}
                        label="Compact Headers"
                        description="Use smaller headers for tab groups to save space"
                        highlighted={highlightedControl?.sectionId === 'panel-layout' && highlightedControl?.controlId === 'compact-headers'}
                    />
                    <Toggle
                        checked={appearanceSettings.showPanelName}
                        onChange={(checked) => setAppearanceSettings({ showPanelName: checked })}
                        label="Show Panel Name"
                        description='Display "Live" and "Vault" text in panel headers'
                        highlighted={highlightedControl?.sectionId === 'panel-layout' && highlightedControl?.controlId === 'show-panel-name'}
                    />
                    <Toggle
                        checked={appearanceSettings.showPanelIcon}
                        onChange={(checked) => setAppearanceSettings({ showPanelIcon: checked })}
                        label="Show Panel Icon"
                        description="Display folder and save icons in panel headers"
                        highlighted={highlightedControl?.sectionId === 'panel-layout' && highlightedControl?.controlId === 'show-panel-icon'}
                    />
                    <Toggle
                        checked={appearanceSettings.collapseExpandLayout === 'horizontal'}
                        onChange={(checked) => setAppearanceSettings({ collapseExpandLayout: checked ? 'horizontal' : 'vertical' })}
                        label="Horizontal Collapse/Expand"
                        description="Stack collapse/expand buttons horizontally instead of vertically"
                        highlighted={highlightedControl?.sectionId === 'panel-layout' && highlightedControl?.controlId === 'collapse-expand-layout'}
                    />
                </div>
            </CollapsibleSection>

            <CollapsibleSection
                id="panel-spacing"
                title="Panel Spacing"
                icon={SpacingIcon}
                isExpanded={expandedSections.has('panel-spacing')}
                onToggle={() => toggleSection('panel-spacing')}
            >
                <div className="space-y-4">
                    <div className="text-[10px] text-gx-muted font-bold tracking-widest uppercase">Header Padding</div>
                    <Slider
                        value={appearanceSettings.panelHeaderPaddingTop ?? PANEL_HEADER_PADDING_TOP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ panelHeaderPaddingTop: value })}
                        min={PANEL_HEADER_PADDING_TOP_MIN}
                        max={PANEL_HEADER_PADDING_TOP_MAX}
                        step={PANEL_HEADER_PADDING_TOP_STEP}
                        label="Top"
                        displayValue={`${appearanceSettings.panelHeaderPaddingTop ?? PANEL_HEADER_PADDING_TOP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.panelHeaderPaddingBottom ?? PANEL_HEADER_PADDING_BOTTOM_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ panelHeaderPaddingBottom: value })}
                        min={PANEL_HEADER_PADDING_BOTTOM_MIN}
                        max={PANEL_HEADER_PADDING_BOTTOM_MAX}
                        step={PANEL_HEADER_PADDING_BOTTOM_STEP}
                        label="Bottom"
                        displayValue={`${appearanceSettings.panelHeaderPaddingBottom ?? PANEL_HEADER_PADDING_BOTTOM_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.panelHeaderPaddingLeft ?? PANEL_HEADER_PADDING_LEFT_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ panelHeaderPaddingLeft: value })}
                        min={PANEL_HEADER_PADDING_LEFT_MIN}
                        max={PANEL_HEADER_PADDING_LEFT_MAX}
                        step={PANEL_HEADER_PADDING_LEFT_STEP}
                        label="Left"
                        displayValue={`${appearanceSettings.panelHeaderPaddingLeft ?? PANEL_HEADER_PADDING_LEFT_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.panelHeaderPaddingRight ?? PANEL_HEADER_PADDING_RIGHT_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ panelHeaderPaddingRight: value })}
                        min={PANEL_HEADER_PADDING_RIGHT_MIN}
                        max={PANEL_HEADER_PADDING_RIGHT_MAX}
                        step={PANEL_HEADER_PADDING_RIGHT_STEP}
                        label="Right"
                        displayValue={`${appearanceSettings.panelHeaderPaddingRight ?? PANEL_HEADER_PADDING_RIGHT_DEFAULT}px`}
                    />
                    <div className="border-t border-gx-border pt-4 mt-4">
                        <div className="text-[10px] text-gx-muted font-bold tracking-widest uppercase mb-4">Header Gaps</div>
                    </div>
                    <Slider
                        value={appearanceSettings.panelHeaderIconTitleGap ?? PANEL_HEADER_ICON_TITLE_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ panelHeaderIconTitleGap: value })}
                        min={PANEL_HEADER_ICON_TITLE_GAP_MIN}
                        max={PANEL_HEADER_ICON_TITLE_GAP_MAX}
                        step={PANEL_HEADER_ICON_TITLE_GAP_STEP}
                        label="Icon-Title Gap"
                        displayValue={`${appearanceSettings.panelHeaderIconTitleGap ?? PANEL_HEADER_ICON_TITLE_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.panelHeaderTitleActionGap ?? PANEL_HEADER_TITLE_ACTION_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ panelHeaderTitleActionGap: value })}
                        min={PANEL_HEADER_TITLE_ACTION_GAP_MIN}
                        max={PANEL_HEADER_TITLE_ACTION_GAP_MAX}
                        step={PANEL_HEADER_TITLE_ACTION_GAP_STEP}
                        label="Title-Action Gap"
                        displayValue={`${appearanceSettings.panelHeaderTitleActionGap ?? PANEL_HEADER_TITLE_ACTION_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.panelHeaderActionGap ?? PANEL_HEADER_ACTION_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ panelHeaderActionGap: value })}
                        min={PANEL_HEADER_ACTION_GAP_MIN}
                        max={PANEL_HEADER_ACTION_GAP_MAX}
                        step={PANEL_HEADER_ACTION_GAP_STEP}
                        label="Action Button Gap"
                        displayValue={`${appearanceSettings.panelHeaderActionGap ?? PANEL_HEADER_ACTION_GAP_DEFAULT}px`}
                    />
                    <div className="border-t border-gx-border pt-4 mt-4">
                        <div className="text-[10px] text-gx-muted font-bold tracking-widest uppercase mb-4">List Spacing</div>
                    </div>
                    <Slider
                        value={appearanceSettings.panelListGap ?? PANEL_LIST_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ panelListGap: value })}
                        min={PANEL_LIST_GAP_MIN}
                        max={PANEL_LIST_GAP_MAX}
                        step={PANEL_LIST_GAP_STEP}
                        label="List Gap"
                        displayValue={`${appearanceSettings.panelListGap ?? PANEL_LIST_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.panelListPaddingTop ?? PANEL_LIST_PADDING_TOP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ panelListPaddingTop: value })}
                        min={PANEL_LIST_PADDING_TOP_MIN}
                        max={PANEL_LIST_PADDING_TOP_MAX}
                        step={PANEL_LIST_PADDING_TOP_STEP}
                        label="List Padding Top"
                        displayValue={`${appearanceSettings.panelListPaddingTop ?? PANEL_LIST_PADDING_TOP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.panelListPaddingBottom ?? PANEL_LIST_PADDING_BOTTOM_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ panelListPaddingBottom: value })}
                        min={PANEL_LIST_PADDING_BOTTOM_MIN}
                        max={PANEL_LIST_PADDING_BOTTOM_MAX}
                        step={PANEL_LIST_PADDING_BOTTOM_STEP}
                        label="List Padding Bottom"
                        displayValue={`${appearanceSettings.panelListPaddingBottom ?? PANEL_LIST_PADDING_BOTTOM_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.panelListPaddingX ?? PANEL_LIST_PADDING_X_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ panelListPaddingX: value })}
                        min={PANEL_LIST_PADDING_X_MIN}
                        max={PANEL_LIST_PADDING_X_MAX}
                        step={PANEL_LIST_PADDING_X_STEP}
                        label="List Padding Left/Right"
                        displayValue={`${appearanceSettings.panelListPaddingX ?? PANEL_LIST_PADDING_X_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.groupTabPaddingX ?? GROUP_TAB_PADDING_X_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ groupTabPaddingX: value })}
                        min={GROUP_TAB_PADDING_X_MIN}
                        max={GROUP_TAB_PADDING_X_MAX}
                        step={GROUP_TAB_PADDING_X_STEP}
                        label="Group Tab Padding Left/Right"
                        displayValue={`${appearanceSettings.groupTabPaddingX ?? GROUP_TAB_PADDING_X_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.groupTabPaddingTop ?? GROUP_TAB_PADDING_TOP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ groupTabPaddingTop: value })}
                        min={GROUP_TAB_PADDING_TOP_MIN}
                        max={GROUP_TAB_PADDING_TOP_MAX}
                        step={GROUP_TAB_PADDING_TOP_STEP}
                        label="Group Tab Padding Top"
                        displayValue={`${appearanceSettings.groupTabPaddingTop ?? GROUP_TAB_PADDING_TOP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.groupTabPaddingBottom ?? GROUP_TAB_PADDING_BOTTOM_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ groupTabPaddingBottom: value })}
                        min={GROUP_TAB_PADDING_BOTTOM_MIN}
                        max={GROUP_TAB_PADDING_BOTTOM_MAX}
                        step={GROUP_TAB_PADDING_BOTTOM_STEP}
                        label="Group Tab Padding Bottom"
                        displayValue={`${appearanceSettings.groupTabPaddingBottom ?? GROUP_TAB_PADDING_BOTTOM_DEFAULT}px`}
                    />
                    <div className="text-[10px] text-gx-muted font-bold tracking-widest uppercase">Group Look</div>
                    <Slider
                        value={appearanceSettings.groupTabGap ?? GROUP_TAB_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ groupTabGap: value })}
                        min={GROUP_TAB_GAP_MIN}
                        max={GROUP_TAB_GAP_MAX}
                        step={GROUP_TAB_GAP_STEP}
                        label="Group Tab Gap"
                        displayValue={`${appearanceSettings.groupTabGap ?? GROUP_TAB_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.groupBorderWidth ?? GROUP_BORDER_WIDTH_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ groupBorderWidth: value })}
                        min={GROUP_BORDER_WIDTH_MIN}
                        max={GROUP_BORDER_WIDTH_MAX}
                        step={GROUP_BORDER_WIDTH_STEP}
                        label="Group Border Width"
                        displayValue={`${appearanceSettings.groupBorderWidth ?? GROUP_BORDER_WIDTH_DEFAULT}px`}
                    />
                    <div className="text-[10px] text-gx-muted font-bold tracking-widest uppercase">Group Header Padding</div>
                    <Slider
                        value={appearanceSettings.groupHeaderPaddingTop ?? groupHeaderDefaults.top}
                        onChange={(value) => setAppearanceSettings({ groupHeaderPaddingTop: value })}
                        min={GROUP_HEADER_PADDING_TOP_MIN}
                        max={GROUP_HEADER_PADDING_TOP_MAX}
                        step={GROUP_HEADER_PADDING_TOP_STEP}
                        label="Header Padding Top"
                        displayValue={`${appearanceSettings.groupHeaderPaddingTop ?? groupHeaderDefaults.top}px`}
                    />
                    <Slider
                        value={appearanceSettings.groupHeaderPaddingBottom ?? groupHeaderDefaults.bottom}
                        onChange={(value) => setAppearanceSettings({ groupHeaderPaddingBottom: value })}
                        min={GROUP_HEADER_PADDING_BOTTOM_MIN}
                        max={GROUP_HEADER_PADDING_BOTTOM_MAX}
                        step={GROUP_HEADER_PADDING_BOTTOM_STEP}
                        label="Header Padding Bottom"
                        displayValue={`${appearanceSettings.groupHeaderPaddingBottom ?? groupHeaderDefaults.bottom}px`}
                    />
                    <Slider
                        value={appearanceSettings.groupHeaderPaddingLeft ?? groupHeaderDefaults.left}
                        onChange={(value) => setAppearanceSettings({ groupHeaderPaddingLeft: value })}
                        min={GROUP_HEADER_PADDING_LEFT_MIN}
                        max={GROUP_HEADER_PADDING_LEFT_MAX}
                        step={GROUP_HEADER_PADDING_LEFT_STEP}
                        label="Header Padding Left"
                        displayValue={`${appearanceSettings.groupHeaderPaddingLeft ?? groupHeaderDefaults.left}px`}
                    />
                    <Slider
                        value={appearanceSettings.groupHeaderPaddingRight ?? groupHeaderDefaults.right}
                        onChange={(value) => setAppearanceSettings({ groupHeaderPaddingRight: value })}
                        min={GROUP_HEADER_PADDING_RIGHT_MIN}
                        max={GROUP_HEADER_PADDING_RIGHT_MAX}
                        step={GROUP_HEADER_PADDING_RIGHT_STEP}
                        label="Header Padding Right"
                        displayValue={`${appearanceSettings.groupHeaderPaddingRight ?? groupHeaderDefaults.right}px`}
                    />
                    <Slider
                        value={appearanceSettings.groupHeaderGap ?? GROUP_HEADER_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ groupHeaderGap: value })}
                        min={GROUP_HEADER_GAP_MIN}
                        max={GROUP_HEADER_GAP_MAX}
                        step={GROUP_HEADER_GAP_STEP}
                        label="Header Item Gap"
                        displayValue={`${appearanceSettings.groupHeaderGap ?? GROUP_HEADER_GAP_DEFAULT}px`}
                    />
                    <div className="text-[10px] text-gx-muted font-bold tracking-widest uppercase">Drop Zones & Empty States</div>
                    <Slider
                        value={appearanceSettings.dropzonePadding ?? DROPZONE_PADDING_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ dropzonePadding: value })}
                        min={DROPZONE_PADDING_MIN}
                        max={DROPZONE_PADDING_MAX}
                        step={DROPZONE_PADDING_STEP}
                        label="Drop Zone Padding"
                        displayValue={`${appearanceSettings.dropzonePadding ?? DROPZONE_PADDING_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.emptyStatePadding ?? EMPTY_STATE_PADDING_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ emptyStatePadding: value })}
                        min={EMPTY_STATE_PADDING_MIN}
                        max={EMPTY_STATE_PADDING_MAX}
                        step={EMPTY_STATE_PADDING_STEP}
                        label="Empty State Padding"
                        displayValue={`${appearanceSettings.emptyStatePadding ?? EMPTY_STATE_PADDING_DEFAULT}px`}
                    />
                </div>
            </CollapsibleSection>

            <CollapsibleSection
                id="menus-dialogs"
                title="Menus & Dialogs"
                icon={SpacingIcon}
                isExpanded={expandedSections.has('menus-dialogs')}
                onToggle={() => toggleSection('menus-dialogs')}
            >
                <div className="space-y-4">
                    <div className="text-[10px] text-gx-muted font-bold tracking-widest uppercase">Context Menu Items</div>
                    <Slider
                        value={appearanceSettings.contextMenuItemPaddingX ?? CONTEXT_MENU_ITEM_PADDING_X_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ contextMenuItemPaddingX: value })}
                        min={CONTEXT_MENU_ITEM_PADDING_X_MIN}
                        max={CONTEXT_MENU_ITEM_PADDING_X_MAX}
                        step={CONTEXT_MENU_ITEM_PADDING_X_STEP}
                        label="Item Padding Left/Right"
                        displayValue={`${appearanceSettings.contextMenuItemPaddingX ?? CONTEXT_MENU_ITEM_PADDING_X_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.contextMenuItemPaddingY ?? CONTEXT_MENU_ITEM_PADDING_Y_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ contextMenuItemPaddingY: value })}
                        min={CONTEXT_MENU_ITEM_PADDING_Y_MIN}
                        max={CONTEXT_MENU_ITEM_PADDING_Y_MAX}
                        step={CONTEXT_MENU_ITEM_PADDING_Y_STEP}
                        label="Item Padding Top/Bottom"
                        displayValue={`${appearanceSettings.contextMenuItemPaddingY ?? CONTEXT_MENU_ITEM_PADDING_Y_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.contextMenuItemFontSize ?? CONTEXT_MENU_ITEM_FONT_SIZE_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ contextMenuItemFontSize: value })}
                        min={CONTEXT_MENU_ITEM_FONT_SIZE_MIN}
                        max={CONTEXT_MENU_ITEM_FONT_SIZE_MAX}
                        step={CONTEXT_MENU_ITEM_FONT_SIZE_STEP}
                        label="Item Font Size"
                        displayValue={`${appearanceSettings.contextMenuItemFontSize ?? CONTEXT_MENU_ITEM_FONT_SIZE_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.contextMenuItemGap ?? CONTEXT_MENU_ITEM_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ contextMenuItemGap: value })}
                        min={CONTEXT_MENU_ITEM_GAP_MIN}
                        max={CONTEXT_MENU_ITEM_GAP_MAX}
                        step={CONTEXT_MENU_ITEM_GAP_STEP}
                        label="Item Icon Gap"
                        displayValue={`${appearanceSettings.contextMenuItemGap ?? CONTEXT_MENU_ITEM_GAP_DEFAULT}px`}
                    />
                    <div className="text-[10px] text-gx-muted font-bold tracking-widest uppercase">Dialogs</div>
                    <Slider
                        value={appearanceSettings.dialogPadding ?? DIALOG_PADDING_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ dialogPadding: value })}
                        min={DIALOG_PADDING_MIN}
                        max={DIALOG_PADDING_MAX}
                        step={DIALOG_PADDING_STEP}
                        label="Dialog Padding"
                        displayValue={`${appearanceSettings.dialogPadding ?? DIALOG_PADDING_DEFAULT}px`}
                    />
                </div>
            </CollapsibleSection>

            <CollapsibleSection
                id="search-bar"
                title="Search Bar"
                icon={SpacingIcon}
                isExpanded={expandedSections.has('search-bar')}
                onToggle={() => toggleSection('search-bar')}
            >
                <div className="space-y-4">
                    <Slider
                        value={appearanceSettings.searchBarButtonGap ?? SEARCH_BAR_BUTTON_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ searchBarButtonGap: value })}
                        min={SEARCH_BAR_BUTTON_GAP_MIN}
                        max={SEARCH_BAR_BUTTON_GAP_MAX}
                        step={SEARCH_BAR_BUTTON_GAP_STEP}
                        label="Button Gap"
                        displayValue={`${appearanceSettings.searchBarButtonGap ?? SEARCH_BAR_BUTTON_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.searchBarScopeGap ?? SEARCH_BAR_SCOPE_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ searchBarScopeGap: value })}
                        min={SEARCH_BAR_SCOPE_GAP_MIN}
                        max={SEARCH_BAR_SCOPE_GAP_MAX}
                        step={SEARCH_BAR_SCOPE_GAP_STEP}
                        label="Scope Button Gap"
                        displayValue={`${appearanceSettings.searchBarScopeGap ?? SEARCH_BAR_SCOPE_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.searchBarPaddingX ?? SEARCH_BAR_PADDING_X_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ searchBarPaddingX: value })}
                        min={SEARCH_BAR_PADDING_X_MIN}
                        max={SEARCH_BAR_PADDING_X_MAX}
                        step={SEARCH_BAR_PADDING_X_STEP}
                        label="Padding Left/Right"
                        displayValue={`${appearanceSettings.searchBarPaddingX ?? SEARCH_BAR_PADDING_X_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.searchBarPaddingY ?? SEARCH_BAR_PADDING_Y_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ searchBarPaddingY: value })}
                        min={SEARCH_BAR_PADDING_Y_MIN}
                        max={SEARCH_BAR_PADDING_Y_MAX}
                        step={SEARCH_BAR_PADDING_Y_STEP}
                        label="Padding Top/Bottom"
                        displayValue={`${appearanceSettings.searchBarPaddingY ?? SEARCH_BAR_PADDING_Y_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.searchBarInnerGap ?? SEARCH_BAR_INNER_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ searchBarInnerGap: value })}
                        min={SEARCH_BAR_INNER_GAP_MIN}
                        max={SEARCH_BAR_INNER_GAP_MAX}
                        step={SEARCH_BAR_INNER_GAP_STEP}
                        label="Inner Gap"
                        displayValue={`${appearanceSettings.searchBarInnerGap ?? SEARCH_BAR_INNER_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.searchBarMinWidth ?? SEARCH_BAR_MIN_WIDTH_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ searchBarMinWidth: value })}
                        min={SEARCH_BAR_MIN_WIDTH_MIN}
                        max={SEARCH_BAR_MIN_WIDTH_MAX}
                        step={SEARCH_BAR_MIN_WIDTH_STEP}
                        label="Min Width"
                        displayValue={`${appearanceSettings.searchBarMinWidth ?? SEARCH_BAR_MIN_WIDTH_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.searchBarFontSize ?? SEARCH_BAR_FONT_SIZE_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ searchBarFontSize: value })}
                        min={SEARCH_BAR_FONT_SIZE_MIN}
                        max={SEARCH_BAR_FONT_SIZE_MAX}
                        step={SEARCH_BAR_FONT_SIZE_STEP}
                        label="Font Size"
                        displayValue={`${appearanceSettings.searchBarFontSize ?? SEARCH_BAR_FONT_SIZE_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.searchBarIconSize ?? SEARCH_BAR_ICON_SIZE_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ searchBarIconSize: value })}
                        min={SEARCH_BAR_ICON_SIZE_MIN}
                        max={SEARCH_BAR_ICON_SIZE_MAX}
                        step={SEARCH_BAR_ICON_SIZE_STEP}
                        label="Icon Size"
                        displayValue={`${appearanceSettings.searchBarIconSize ?? SEARCH_BAR_ICON_SIZE_DEFAULT}px`}
                    />
                </div>
            </CollapsibleSection>

            <CollapsibleSection
                id="settings-spacing"
                title="Settings Spacing"
                icon={SpacingIcon}
                isExpanded={expandedSections.has('settings-spacing')}
                onToggle={() => toggleSection('settings-spacing')}
            >
                <div className="space-y-4">
                    <Slider
                        value={appearanceSettings.settingsHeaderPadding ?? SETTINGS_HEADER_PADDING_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ settingsHeaderPadding: value })}
                        min={SETTINGS_HEADER_PADDING_MIN}
                        max={SETTINGS_HEADER_PADDING_MAX}
                        step={SETTINGS_HEADER_PADDING_STEP}
                        label="Header Padding"
                        displayValue={`${appearanceSettings.settingsHeaderPadding ?? SETTINGS_HEADER_PADDING_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.settingsTabsPadding ?? SETTINGS_TABS_PADDING_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ settingsTabsPadding: value })}
                        min={SETTINGS_TABS_PADDING_MIN}
                        max={SETTINGS_TABS_PADDING_MAX}
                        step={SETTINGS_TABS_PADDING_STEP}
                        label="Tabs Padding"
                        displayValue={`${appearanceSettings.settingsTabsPadding ?? SETTINGS_TABS_PADDING_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.settingsTabGap ?? SETTINGS_TAB_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ settingsTabGap: value })}
                        min={SETTINGS_TAB_GAP_MIN}
                        max={SETTINGS_TAB_GAP_MAX}
                        step={SETTINGS_TAB_GAP_STEP}
                        label="Tab Gap"
                        displayValue={`${appearanceSettings.settingsTabGap ?? SETTINGS_TAB_GAP_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.settingsContentPadding ?? SETTINGS_CONTENT_PADDING_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ settingsContentPadding: value })}
                        min={SETTINGS_CONTENT_PADDING_MIN}
                        max={SETTINGS_CONTENT_PADDING_MAX}
                        step={SETTINGS_CONTENT_PADDING_STEP}
                        label="Content Padding"
                        displayValue={`${appearanceSettings.settingsContentPadding ?? SETTINGS_CONTENT_PADDING_DEFAULT}px`}
                    />
                    <Slider
                        value={appearanceSettings.settingsSectionGap ?? SETTINGS_SECTION_GAP_DEFAULT}
                        onChange={(value) => setAppearanceSettings({ settingsSectionGap: value })}
                        min={SETTINGS_SECTION_GAP_MIN}
                        max={SETTINGS_SECTION_GAP_MAX}
                        step={SETTINGS_SECTION_GAP_STEP}
                        label="Section Gap"
                        displayValue={`${appearanceSettings.settingsSectionGap ?? SETTINGS_SECTION_GAP_DEFAULT}px`}
                    />
                </div>
            </CollapsibleSection>
        </>
    );
};

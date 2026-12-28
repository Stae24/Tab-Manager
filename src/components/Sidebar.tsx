import React, { useRef, useState } from 'react';
import { Sun, Moon, RefreshCw, ArrowLeftRight, Settings, Save, Undo, Redo, History, Trash2 } from 'lucide-react';
import { useStore } from '../store/useStore';
import { cn } from '../utils/cn';
import { AppearanceSettingsPanel } from './AppearanceSettingsPanel';
import {
  SIDEBAR_HEADER_PADDING_DEFAULT,
  SIDEBAR_ROW_GAP_DEFAULT,
  SIDEBAR_BUTTON_GAP_DEFAULT,
  SIDEBAR_BUTTON_PADDING_Y_DEFAULT,
  SIDEBAR_BUTTON_ICON_SIZE_DEFAULT,
} from '../constants';

export const Sidebar: React.FC = () => {
  const isDarkMode = useStore(state => state.isDarkMode);
  const toggleTheme = useStore(state => state.toggleTheme);
  const showVault = useStore(state => state.showVault);
  const setShowVault = useStore(state => state.setShowVault);
  const showAppearancePanel = useStore(state => state.showAppearancePanel);
  const setShowAppearancePanel = useStore(state => state.setShowAppearancePanel);
  const openTransferDialog = useStore(state => state.openTransferDialog);
  const undoStack = useStore(state => state.undoStack);
  const redoStack = useStore(state => state.redoStack);
  const undo = useStore(state => state.undo);
  const redo = useStore(state => state.redo);
  const isCommandRunning = useStore(state => state.isCommandRunning ?? false);
  const jumpToHistory = useStore(state => state.jumpToHistory);
  const clearHistory = useStore(state => state.clearHistory);
  const appearanceSettings = useStore(state => state.appearanceSettings);
  const [showHistory, setShowHistory] = useState(false);

  const formatEntryTime = (timestamp: number): string => {
    try {
      return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const headerPadding = appearanceSettings.sidebarHeaderPadding ?? SIDEBAR_HEADER_PADDING_DEFAULT;
  const rowGap = appearanceSettings.sidebarRowGap ?? SIDEBAR_ROW_GAP_DEFAULT;
  const buttonGap = appearanceSettings.sidebarButtonGap ?? SIDEBAR_BUTTON_GAP_DEFAULT;
  const buttonPaddingY = appearanceSettings.sidebarButtonPaddingY ?? SIDEBAR_BUTTON_PADDING_Y_DEFAULT;
  const buttonIconSize = appearanceSettings.sidebarButtonIconSize ?? SIDEBAR_BUTTON_ICON_SIZE_DEFAULT;


  const appearancePanelRef = useRef<HTMLDivElement>(null);


  return (
    <div 
      className="relative flex flex-col border-b border-gx-gray bg-gx-gray/50"
      style={{ 
        padding: headerPadding, 
        gap: rowGap 
      }}
    >
      {/* Logo / Title */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 flex-1">
          {appearanceSettings.showIslandManagerIcon && (
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-gx-accent to-gx-red flex items-center justify-center shadow-lg shadow-gx-accent/30">
              <RefreshCw className="w-4 h-4 text-gx-text" />
            </div>
          )}
          {appearanceSettings.showIslandManagerTitle && (
            <div>
              <h1 className="text-sm font-bold text-gx-text tracking-wide uppercase">
                Island Manager
              </h1>
              <p className="text-[10px] text-gx-muted font-mono">GX EDITION</p>
            </div>
          )}
          {!appearanceSettings.showIslandManagerIcon && !appearanceSettings.showIslandManagerTitle && (
            <div className="flex-1" />
          )}
        </div>
        {!appearanceSettings.moveSettingsButtonDown && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowAppearancePanel(!showAppearancePanel);
            }}
            aria-label={showAppearancePanel ? 'Close settings' : 'Open settings'}
            title="Settings"
            className={cn(
              "p-2 rounded-lg transition-all border",
              showAppearancePanel
                ? "bg-gx-cyan/20 border-gx-cyan/50 text-gx-cyan"
                : "bg-gx-gray hover:bg-gx-accent/20 text-gx-muted hover:text-gx-text border-gx-border"
            )}
          >
            <Settings size={18} />
          </button>
        )}
      </div>

      <div className="flex relative" style={{ gap: buttonGap }}>
        <button
          data-testid="sidebar-undo"
          onClick={undo}
          disabled={undoStack.length === 0 || isCommandRunning}
          className={cn(
            "flex-1 flex items-center justify-center rounded-lg bg-gx-gray transition-all border border-gx-border",
            undoStack.length === 0 || isCommandRunning ? "opacity-30" : "hover:bg-gx-gray/80 hover:border-gx-accent/30"
          )}
          style={{ gap: buttonGap, padding: `${buttonPaddingY}px 0` }}
          title={isCommandRunning ? 'Action in progress' : undoStack.length > 0 ? `Undo ${undoStack[undoStack.length - 1].label}` : 'Nothing to undo'}
        >
          <Undo size={buttonIconSize} className="text-gx-accent" />
          <span className="text-[10px] font-bold uppercase">Undo</span>
        </button>
        <button
          data-testid="sidebar-redo"
          onClick={redo}
          disabled={redoStack.length === 0 || isCommandRunning}
          className={cn(
            "flex-1 flex items-center justify-center rounded-lg bg-gx-gray transition-all border border-gx-border",
            redoStack.length === 0 || isCommandRunning ? "opacity-30" : "hover:bg-gx-gray/80 hover:border-gx-accent/30"
          )}
          style={{ gap: buttonGap, padding: `${buttonPaddingY}px 0` }}
          title={isCommandRunning ? 'Action in progress' : redoStack.length > 0 ? `Redo ${redoStack[0].label}` : 'Nothing to redo'}
        >
          <Redo size={buttonIconSize} className="text-gx-accent" />
          <span className="text-[10px] font-bold uppercase">Redo</span>
        </button>
        <button
          onClick={() => setShowHistory(prev => !prev)}
          disabled={isCommandRunning}
          aria-label="History"
          title="History"
          className={cn(
            "flex items-center justify-center rounded-lg bg-gx-gray transition-all border border-gx-border px-2",
            showHistory ? "border-gx-accent/50 text-gx-accent" : "hover:bg-gx-gray/80 hover:border-gx-accent/30"
          )}
          style={{ padding: `${buttonPaddingY}px 8px` }}
        >
          <History size={buttonIconSize} className="text-gx-accent" />
        </button>
        {showHistory && (
          <div
            role="menu"
            aria-label="Action history"
            className="absolute right-0 top-full mt-1 z-[100] w-64 max-h-80 overflow-y-auto rounded-lg border border-gx-border bg-gx-gray p-2 shadow-xl"
          >
            <div className="flex items-center justify-between px-1 pb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-gx-muted">History</span>
              <button
                onClick={() => { if (clearHistory) void clearHistory(); }}
                disabled={undoStack.length === 0 && redoStack.length === 0}
                title="Clear history"
                className="p-1 rounded hover:bg-gx-red/20 text-gx-muted hover:text-gx-red disabled:opacity-30"
              >
                <Trash2 size={11} />
              </button>
            </div>
            {undoStack.length === 0 && redoStack.length === 0 && (
              <p className="px-1 py-2 text-[10px] text-gx-muted">No actions yet.</p>
            )}
            {undoStack.length > 0 && (
              <div className="mb-2">
                <p className="px-1 py-1 text-[9px] font-bold uppercase tracking-wider text-gx-subtle">Undo</p>
                {undoStack.map((entry, index) => ({ entry, index })).reverse().map(({ entry, index }) => (
                  <button
                    key={entry.id || `${entry.label}-${entry.timestamp}-${index}`}
                    onClick={() => { if (jumpToHistory) void jumpToHistory({ area: 'undo', index }); setShowHistory(false); }}
                    disabled={isCommandRunning}
                    className="w-full flex items-center justify-between gap-2 px-1 py-1 rounded text-left text-[10px] text-gx-text hover:bg-gx-accent/20 disabled:opacity-40"
                    title={`Undo back to after: ${entry.label}`}
                  >
                    <span className="truncate">{entry.label}</span>
                    <span className="shrink-0 text-[9px] text-gx-muted">{formatEntryTime(entry.timestamp)}</span>
                  </button>
                ))}
              </div>
            )}
            {redoStack.length > 0 && (
              <div>
                <p className="px-1 py-1 text-[9px] font-bold uppercase tracking-wider text-gx-subtle">Redo</p>
                {redoStack.map((entry, index) => (
                  <button
                    key={entry.id || `${entry.label}-${entry.timestamp}-${index}`}
                    onClick={() => { if (jumpToHistory) void jumpToHistory({ area: 'redo', index }); setShowHistory(false); }}
                    disabled={isCommandRunning}
                    className="w-full flex items-center justify-between gap-2 px-1 py-1 rounded text-left text-[10px] text-gx-text hover:bg-gx-accent/20 disabled:opacity-40"
                    title={`Redo up to: ${entry.label}`}
                  >
                    <span className="truncate">{entry.label}</span>
                    <span className="shrink-0 text-[9px] text-gx-muted">{formatEntryTime(entry.timestamp)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {appearanceSettings.moveSettingsButtonDown && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowAppearancePanel(!showAppearancePanel);
            }}
            aria-label={showAppearancePanel ? 'Close settings' : 'Open settings'}
            title="Settings"
            className={cn(
              "w-9 h-9 flex items-center justify-center rounded-lg transition-all border",
              showAppearancePanel
                ? "bg-gx-cyan/20 border-gx-cyan/50 text-gx-cyan"
                : "bg-gx-gray hover:bg-gx-accent/20 text-gx-muted hover:text-gx-text border-gx-border"
            )}
          >
            <Settings size={18} />
          </button>
        )}
      </div>

      <div className="flex" style={{ gap: buttonGap }}>
        {/* Theme toggle */}
        <button
          onClick={toggleTheme}
          className="flex-1 flex items-center justify-center rounded-lg bg-gx-gray hover:bg-gx-gray/80 transition-all border border-gx-border hover:border-gx-accent/30"
          style={{ gap: buttonGap, padding: `${buttonPaddingY}px 0` }}
        >
          {isDarkMode ? <Moon size={buttonIconSize} className="text-gx-accent" /> : <Sun size={buttonIconSize} className="text-yellow-500" />}
          <span className="text-[10px] font-bold uppercase">Theme</span>
        </button>

        {/* Vault toggle */}
        <button
          onClick={() => setShowVault(!showVault)}
          className={cn(
            "flex-1 flex items-center justify-center rounded-lg transition-all border",
            showVault
              ? "bg-gx-gray border-gx-border hover:bg-gx-gray/80 hover:border-gx-accent/30"
              : "bg-gx-red/10 border-gx-red/20 text-gx-muted hover:bg-gx-red/20 hover:border-gx-red/30"
          )}
          style={{ gap: buttonGap, padding: `${buttonPaddingY}px 0` }}
        >
          <Save size={buttonIconSize} className={showVault ? "text-gx-red" : "text-gx-muted"} />
          <span className="text-[10px] font-bold uppercase">
            Vault {showVault ? 'ON' : 'OFF'}
          </span>
        </button>

        {/* Transfer */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            openTransferDialog('export');
          }}
          title="Export or import tabs"
          className="flex-1 flex items-center justify-center rounded-lg bg-gx-gray hover:bg-gx-gray/80 transition-all border border-gx-border hover:border-gx-accent/30"
          style={{ gap: buttonGap, padding: `${buttonPaddingY}px 0` }}
        >
          <ArrowLeftRight size={buttonIconSize} className="text-gx-accent" />
          <span className="text-[10px] font-bold uppercase">Transfer</span>
        </button>
      </div>

      {/* Appearance Settings Panel (Slide-over) */}
      <div ref={appearancePanelRef}>
        <AppearanceSettingsPanel
          isOpen={showAppearancePanel}
          onClose={() => setShowAppearancePanel(false)}
        />
      </div>
    </div>
  );
};

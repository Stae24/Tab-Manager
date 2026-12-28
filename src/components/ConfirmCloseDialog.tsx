import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { useStore } from '../store/useStore';
import { DIALOG_PADDING_DEFAULT } from '../constants';

interface ConfirmCloseDialogProps {
  open: boolean;
  count: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmCloseDialog: React.FC<ConfirmCloseDialogProps> = ({ open, count, onConfirm, onCancel }) => {
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const setAppearanceSettings = useStore((state) => state.setAppearanceSettings);
  const dialogPadding = useStore((state) => state.appearanceSettings.dialogPadding) ?? DIALOG_PADDING_DEFAULT;
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) setDontShowAgain(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    previouslyFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelButtonRef.current?.focus();
    return () => {
      const previous = previouslyFocusedRef.current;
      previouslyFocusedRef.current = null;
      if (previous && previous.isConnected) {
        previous.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
        return;
      }
      if (e.key !== 'Tab') return;

      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')
      ).filter((el) => !el.hasAttribute('disabled'));
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (e.shiftKey) {
        if (active === first || !dialog.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialog.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/60"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-close-dialog-title"
        className="w-80 bg-gx-gray border border-gx-accent/20 rounded-lg shadow-2xl"
        style={{ padding: dialogPadding }}
      >
        <div className="flex items-start gap-3">
          <Trash2 className="w-5 h-5 text-gx-red shrink-0 mt-0.5" />
          <div>
            <p id="confirm-close-dialog-title" className="text-sm font-bold text-gx-text">
              Close {count} other {count === 1 ? 'tab' : 'tabs'}?
            </p>
            <p className="text-[11px] text-gx-muted mt-1">
              You can undo this action with Undo.
            </p>
          </div>
        </div>

        <label className="flex items-center gap-2 mt-4 cursor-pointer text-[11px] text-gx-muted">
          <input
            type="checkbox"
            checked={dontShowAgain}
            onChange={(e) => {
              const checked = e.target.checked;
              setDontShowAgain(checked);
              setAppearanceSettings?.({ confirmCloseOtherTabs: !checked });
            }}
            className="accent-gx-accent"
          />
          <span>Don&apos;t show this again</span>
        </label>

        <div className="flex justify-end gap-2 mt-4">
          <button
            ref={cancelButtonRef}
            onClick={onCancel}
            className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider rounded border border-gx-border text-gx-muted hover:bg-gx-hover hover:text-gx-text transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              if (dontShowAgain) setAppearanceSettings?.({ confirmCloseOtherTabs: false });
              onConfirm();
            }}
            className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider rounded bg-gx-red/20 text-gx-red hover:bg-gx-red/30 transition-colors"
          >
            Close Tabs
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

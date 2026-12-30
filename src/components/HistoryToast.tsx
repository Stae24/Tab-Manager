import React, { useEffect } from 'react';
import { Undo, X, CheckCircle2, AlertTriangle, XCircle, Info } from 'lucide-react';
import { useStore } from '../store/useStore';
import { cn } from '../utils/cn';
import { Button } from './ui/Button';

const TOAST_DURATION_MS = 5000;

export const HistoryToast: React.FC = () => {
  const toast = useStore(state => state.historyToast);
  const dismissHistoryToast = useStore(state => state.dismissHistoryToast);
  const undo = useStore(state => state.undo);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      if (typeof dismissHistoryToast === 'function') dismissHistoryToast();
    }, TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast, dismissHistoryToast]);

  if (!toast) return null;

  const icon = toast.kind === 'success'
    ? <CheckCircle2 size={14} className="text-gx-green shrink-0" />
    : toast.kind === 'warning'
      ? <AlertTriangle size={14} className="text-yellow-400 shrink-0" />
      : toast.kind === 'error'
        ? <XCircle size={14} className="text-gx-red shrink-0" />
        : <Info size={14} className="text-gx-cyan shrink-0" />;

  return (
    <div
      data-testid="history-toast"
      role="status"
      aria-live="polite"
      className={cn(
        'fixed bottom-4 right-4 z-[10002] flex items-center gap-2 max-w-sm rounded-lg border px-3 py-2 shadow-2xl bg-gx-gray text-gx-text text-[11px]',
        toast.kind === 'error' ? 'border-gx-red/50' : toast.kind === 'warning' ? 'border-yellow-400/40' : 'border-gx-border'
      )}
    >
      {icon}
      <span className="flex-1 break-words">{toast.message}</span>
      {toast.canUndo && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            if (typeof undo === 'function') void undo();
            if (typeof dismissHistoryToast === 'function') dismissHistoryToast();
          }}
          className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-gx-border text-[10px] font-bold uppercase hover:bg-gx-accent/20 hover:border-gx-accent/40"
          title="Undo this action"
        >
          <Undo size={11} />
          Undo
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => { if (typeof dismissHistoryToast === 'function') dismissHistoryToast(); }}
        aria-label="Dismiss notification"
        className="p-0.5 rounded text-gx-muted hover:text-gx-text hover:bg-gx-hover"
      >
        <X size={12} />
      </Button>
    </div>
  );
};

import React from 'react';
import { AppWindow, Archive } from 'lucide-react';
import { cn } from '../utils/cn';
import { sanitizeVaultIndicatorBorderWidth, sanitizeVaultIndicatorColor } from '../utils/vaultConnection';
import type { VaultIndicatorStyle } from '../types/index';

export type VaultConnectionState = 'in-vault' | 'open-live';

const CONNECTION_CONFIG: Record<VaultConnectionState, { label: string; Icon: React.ElementType }> = {
  'in-vault': { label: 'Saved in vault', Icon: Archive },
  'open-live': { label: 'Open in a tab', Icon: AppWindow },
};

interface VaultConnectionIndicatorBaseProps {
  state: VaultConnectionState | null | undefined;
  style: VaultIndicatorStyle | undefined;
  color: string | undefined;
}

interface VaultConnectionMarkerProps extends VaultConnectionIndicatorBaseProps {
  marginRight?: number;
  className?: string;
}

export const VaultConnectionMarker: React.FC<VaultConnectionMarkerProps> = ({
  state,
  style,
  color,
  marginRight = 0,
  className,
}) => {
  if (!state || (style !== 'icon' && style !== 'dot')) return null;

  const config = CONNECTION_CONFIG[state];
  const safeColor = sanitizeVaultIndicatorColor(color);
  const Icon = config.Icon;

  return (
    <span
      role="img"
      aria-label={config.label}
      title={config.label}
      data-testid={`vault-connection-${style}`}
      data-status={state}
      className={cn('relative z-10 flex shrink-0 items-center justify-center', className)}
      style={{ marginRight }}
    >
      {style === 'icon' ? (
        <Icon size={14} aria-hidden="true" style={{ color: safeColor }} />
      ) : (
        <span
          aria-hidden="true"
          className="block rounded-full"
          style={{ width: 6, height: 6, backgroundColor: safeColor }}
        />
      )}
    </span>
  );
};

interface VaultConnectionBorderProps extends VaultConnectionIndicatorBaseProps {
  width: number | undefined;
  className?: string;
}

export const VaultConnectionBorder: React.FC<VaultConnectionBorderProps> = ({
  state,
  style,
  color,
  width,
  className,
}) => {
  if (!state || style !== 'border') return null;

  return (
    <span
      aria-hidden="true"
      data-testid="vault-connection-border"
      data-status={state}
      className={cn('pointer-events-none absolute inset-0', className)}
      style={{
        borderStyle: 'solid',
        borderWidth: sanitizeVaultIndicatorBorderWidth(width),
        borderColor: sanitizeVaultIndicatorColor(color),
        borderRadius: 'inherit',
      }}
    />
  );
};

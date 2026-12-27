import { useStore } from '../store/useStore';
import {
  hasAnyLiveUrl,
  hasAnyVaultUrl,
  isLiveUrlOpen,
  isVaultUrlSaved,
} from '../utils/vaultConnection';

/**
 * Returns whether a live tab is saved in the vault, or whether a vault tab is
 * currently open in a live tab. Subscribes only to the resulting boolean.
 */
export const useVaultConnectionStatus = (url: string, isVault: boolean): boolean => {
  return useStore((state) => (
    isVault
      ? isLiveUrlOpen(url, state.islands)
      : isVaultUrlSaved(url, state.vault)
  ));
};

/**
 * Returns whether any tab in a group is connected on the other side.
 * Only computes while enabled (used for collapsed group headers).
 */
export const useVaultGroupConnectionStatus = (
  tabs: readonly { url: string }[],
  isVault: boolean,
  enabled = true
): boolean => {
  return useStore((state) => {
    if (!enabled || tabs.length === 0) return false;
    return isVault
      ? hasAnyLiveUrl(tabs, state.islands)
      : hasAnyVaultUrl(tabs, state.vault);
  });
};

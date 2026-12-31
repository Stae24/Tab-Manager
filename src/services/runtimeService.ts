export const runtimeService = {
  getManifestPermissions: (): string[] => {
    try {
      return chrome.runtime.getManifest?.()?.permissions ?? [];
    } catch {
      return [];
    }
  },
  getExtensionId: (): string => chrome.runtime.id,
};

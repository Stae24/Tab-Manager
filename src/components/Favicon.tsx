import React, { useState, useMemo, useEffect } from 'react';
import { Globe } from 'lucide-react';
import { cn } from '../utils/cn';
import type { FaviconSource, FaviconFallback, FaviconSize } from '../store/useStore';
import { runtimeService } from '../services/runtimeService';

interface FaviconProps {
  src?: string;
  url?: string;
  className?: string;
  style?: React.CSSProperties;
  onLoad?: () => void;
  source?: FaviconSource;
  fallback?: FaviconFallback;
  size?: FaviconSize;
}

const RESTRICTED_PROTOCOLS = [
  'chrome://',
  'about:',
  'file:',
  'data:',
  'chrome-extension:',
  'edge:',
  'opera:',
  'view-source:',
];

const getGoogleFaviconUrl = (effectiveUrl: string, size: string): string | null => {
  try {
    const hostname = new URL(effectiveUrl).hostname;
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=${size}`;
  } catch {
    return null;
  }
};

const getGoogleHdFaviconUrl = (effectiveUrl: string): string | null => {
  try {
    const hostname = new URL(effectiveUrl).hostname;
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=128`;
  } catch {
    return null;
  }
};

const getDuckDuckGoFaviconUrl = (effectiveUrl: string): string | null => {
  try {
    const hostname = new URL(effectiveUrl).hostname;
    return `https://icons.duckduckgo.com/ip3/${hostname}.ico`;
  } catch {
    return null;
  }
};

const getIconHorseUrl = (effectiveUrl: string): string | null => {
  try {
    const hostname = new URL(effectiveUrl).hostname;
    return `https://icon.horse/icon/${hostname}`;
  } catch {
    return null;
  }
};

const supportsNativeFavicon = (): boolean => {
  try {
    // The _favicon service only exists when the manifest has the favicon permission.
    return runtimeService.getManifestPermissions().includes('favicon');
  } catch {
    return false;
  }
};

const getChromeFaviconUrl = (effectiveUrl: string, size: string): string | null => {
  if (!supportsNativeFavicon()) {
    return null;
  }
  try {
    const faviconUrl = new URL(`chrome-extension://${runtimeService.getExtensionId()}/_favicon/`);
    faviconUrl.searchParams.set("pageUrl", effectiveUrl);
    faviconUrl.searchParams.set("size", size);
    return faviconUrl.toString();
  } catch {
    return null;
  }
};

const getFaviconUrl = (source: FaviconSource, effectiveUrl: string, size: string): string | null => {
  switch (source) {
    case 'google':
      return getGoogleFaviconUrl(effectiveUrl, size);
    case 'google-hd':
      return getGoogleHdFaviconUrl(effectiveUrl);
    case 'duckduckgo':
      return getDuckDuckGoFaviconUrl(effectiveUrl);
    case 'icon-horse':
      return getIconHorseUrl(effectiveUrl);
    case 'chrome':
      return getChromeFaviconUrl(effectiveUrl, size);
    default:
      return null;
  }
};

const getFallbackSource = (fallback: FaviconFallback): FaviconSource | null => {
  if (fallback === 'none') {
    return null;
  }
  return fallback;
};

interface NavigatorWithConnection extends Navigator {
  connection?: {
    saveData: boolean;
  };
}

export const Favicon: React.FC<FaviconProps> = ({ 
  src, 
  url, 
  className, 
  style,
  onLoad,
  source = 'google',
  fallback = 'duckduckgo',
  size = '32'
}) => {
  const [tier, setTier] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const effectiveUrl = url || src;

  const isDataSaver = useMemo(() => {
    return (navigator as NavigatorWithConnection).connection?.saveData === true;
  }, []);

  useEffect(() => {
    setTier(0);
  }, [src, url, source, size]);

  const finalSrc = useMemo(() => {
    if (src?.startsWith('data:')) {
      return src;
    }

    if (!effectiveUrl || isDataSaver) {
      return null;
    }

    const isRestricted = RESTRICTED_PROTOCOLS.some(p => effectiveUrl.startsWith(p));
    if (isRestricted) {
      return null;
    }

    const maxTier = fallback !== 'none' ? 1 : 0;
    if (tier > maxTier) {
      return null;
    }

    if (tier === 0) {
      const primaryUrl = getFaviconUrl(source, effectiveUrl, size);
      if (primaryUrl) {
        return primaryUrl;
      }
    }

    if (fallback !== 'none') {
      const fallbackSource = getFallbackSource(fallback);
      if (fallbackSource) {
        const fallbackUrl = getFaviconUrl(fallbackSource, effectiveUrl, size);
        if (fallbackUrl) {
          return fallbackUrl;
        }
      }
    }

    return null;
  }, [src, url, effectiveUrl, tier, source, fallback, size, isDataSaver]);

  const handleLoad = () => {
    setIsLoaded(true);
    onLoad?.();
  };

  const handleError = () => {
    const maxTier = fallback !== 'none' ? 1 : 0;
    setTier(prev => Math.min(prev + 1, maxTier + 1));
  };

  if (!finalSrc) {
    return (
      <Globe 
        className={cn(
          "text-gray-500 transition-opacity duration-300 opacity-100",
          className
        )} 
        style={style}
        size={16} 
      />
    );
  }

  return (
    <img
      src={finalSrc}
      alt=""
      className={cn("transition-opacity duration-300", isLoaded ? "opacity-100" : "opacity-0", className)}
      style={style}
      onLoad={handleLoad}
      onError={handleError}
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  );
};

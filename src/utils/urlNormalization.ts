const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'fbclid', 'gclid', 'msclkid', 'ref', 'source', '_ga', 'mc_cid', 'mc_eid'
]);

interface NormalizeHttpUrlOptions {
  protocolMarker: boolean;
  includeHash: boolean;
  lowercasePath?: boolean;
}

function normalizeHttpUrl(url: string, options: NormalizeHttpUrlOptions): string | null {
  try {
    const parsed = new URL(url);

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    const hostname = parsed.hostname.replace(/^www\./, '');

    const params = new URLSearchParams(parsed.search);
    for (const key of Array.from(params.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        params.delete(key);
      }
    }

    const prefix = options.protocolMarker
      ? (parsed.protocol === 'https:' ? 's:' : 'h:')
      : `${parsed.protocol}//`;
    let normalized = prefix + hostname;

    if (parsed.port) {
      normalized += ':' + parsed.port;
    }

    if (parsed.pathname && parsed.pathname !== '/') {
      let path = parsed.pathname;
      if (path.endsWith('/')) {
        path = path.slice(0, -1);
      }
      if (options.lowercasePath) {
        path = path.toLowerCase();
      }
      normalized += path;
    }

    const cleanSearch = params.toString();
    if (cleanSearch) {
      normalized += '?' + cleanSearch;
    }

    if (options.includeHash && parsed.hash && parsed.hash !== '#') {
      normalized += parsed.hash;
    }

    return normalized;
  } catch {
    return null;
  }
}

/**
 * Compact URL representation used by vault persistence. HTTP(S) URLs use an
 * `s:`/`h:` protocol marker and omit `www.` plus tracking parameters.
 */
export function normalizeUrlForStorage(url: string): string {
  return normalizeHttpUrl(url, { protocolMarker: true, includeHash: true }) ?? url;
}

export function denormalizeStorageUrl(normalized: string): string {
  if (normalized.startsWith('http://') || normalized.startsWith('https://')) {
    return normalized;
  }

  if (normalized.startsWith('s:')) {
    return 'https://' + normalized.slice(2);
  }
  if (normalized.startsWith('h:')) {
    return 'http://' + normalized.slice(2);
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(normalized)) {
    return normalized;
  }

  return 'https://' + normalized;
}

/**
 * Canonical key for matching live tabs against vault tabs. Mirrors vault
 * storage normalization (ignoring `www.` and tracking parameters) while also
 * ignoring fragments and path casing.
 */
export function normalizeConnectionUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  const normalized = normalizeHttpUrl(trimmed, {
    protocolMarker: false,
    includeHash: false,
    lowercasePath: true
  });
  if (normalized !== null) {
    return normalized;
  }

  return trimmed.split('#')[0].trim().replace(/\/+$/, '').toLowerCase();
}

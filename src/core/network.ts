/**
 * Real network reachability detection for both Web browsers and Android WebView / APK builds.
 * Android WebView often reports `navigator.onLine === true` even in Airplane Mode or with no
 * Wi-Fi/mobile data, so we combine `navigator.onLine` with a fast, cache-busted fetch probe.
 */

export const DEFAULT_CONNECTIVITY_PROBES = [
  'https://clients3.google.com/generate_204',
  'https://api.github.com',
];

export interface ProbeOptions {
  navigatorOnline?: boolean;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  probeUrls?: string[];
}

export async function probeNetworkOnline(options: ProbeOptions = {}): Promise<boolean> {
  const navOnline =
    options.navigatorOnline !== undefined
      ? options.navigatorOnline
      : typeof navigator !== 'undefined'
        ? navigator.onLine
        : true;

  if (!navOnline) return false;

  const fetchImpl =
    options.fetchFn ?? (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null);
  if (!fetchImpl) return navOnline;

  const timeoutMs = options.timeoutMs ?? 2800;
  const urls = options.probeUrls ?? DEFAULT_CONNECTIVITY_PROBES;

  for (const baseUrl of urls) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer =
      controller !== null
        ? setTimeout(() => {
            try {
              controller.abort();
            } catch {
              // ignore abort race
            }
          }, timeoutMs)
        : null;
    try {
      const sep = baseUrl.includes('?') ? '&' : '?';
      const url = `${baseUrl}${sep}_sf_ping=${Date.now()}`;
      await fetchImpl(url, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller?.signal,
      });
      return true;
    } catch {
      // Try next probe URL before declaring offline
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  return false;
}

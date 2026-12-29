export interface OpenExternalLinkDeps {
  fetchImpl?: typeof fetch;
  windowOpen?: (url?: string | URL, target?: string, features?: string) => Window | null;
  hostname?: string;
}

export interface ExternalLinkClickEventLike {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  stopPropagation: () => void;
  preventDefault: () => void;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * Only allow http/https URLs to be handed off to the OS default browser or window.open.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function isLoopbackClientHost(hostname?: string): boolean {
  const host = (hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')).toLowerCase();
  return LOOPBACK_HOSTS.has(host);
}

/**
 * Opens an external http(s) URL in the user's OS default / active-profile browser via the
 * loopback-only `/api/runtime/open-url` endpoint when running locally. This avoids spawning
 * a blank window inside Jotbrink's isolated `--user-data-dir` Chromium app window.
 *
 * Returns `true` if the host OS handler accepted the URL, or `false` if it fell back to
 * `window.open` (e.g., remote LAN/mobile client, unavailable endpoint, or invalid URL).
 */
export async function openExternalLink(
  rawUrl: string,
  deps: OpenExternalLinkDeps = {}
): Promise<boolean> {
  if (!isSafeExternalUrl(rawUrl)) {
    return false;
  }

  const trimmed = rawUrl.trim();
  const winOpen =
    deps.windowOpen ?? (typeof window !== 'undefined' ? window.open.bind(window) : undefined);

  if (!isLoopbackClientHost(deps.hostname)) {
    winOpen?.(trimmed, '_blank', 'noopener,noreferrer');
    return false;
  }

  const fetchImpl = deps.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (fetchImpl) {
    try {
      const res = await fetchImpl('/api/runtime/open-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
        if (data?.ok === true) {
          return true;
        }
      }
    } catch {
      // Fall through to browser window.open fallback
    }
  }

  winOpen?.(trimmed, '_blank', 'noopener,noreferrer');
  return false;
}

/**
 * Click handler for `<a href={url} target="_blank" rel="noopener noreferrer">` node links.
 * Stops canvas/row selection propagation and routes unmodified primary-button clicks on
 * loopback clients through `openExternalLink` so links open as a tab in the active browser profile.
 */
export function handleExternalLinkClick(
  e: ExternalLinkClickEventLike,
  url: string,
  deps?: OpenExternalLinkDeps
): void {
  e.stopPropagation();
  const isPlainLeftClick =
    e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
  if (!isPlainLeftClick) {
    return;
  }
  if (!isSafeExternalUrl(url) || !isLoopbackClientHost(deps?.hostname)) {
    return;
  }
  e.preventDefault();
  void openExternalLink(url, deps);
}

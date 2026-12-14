import { create } from 'zustand';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaState {
  isOnline: boolean;
  isStandalone: boolean;
  canInstall: boolean;
  swRegistered: boolean;
  deferredPrompt: BeforeInstallPromptEvent | null;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    window.matchMedia?.('(display-mode: standalone)')?.matches === true
  );
}

export const usePwaStore = create<PwaState>((set, get) => ({
  isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
  isStandalone: detectStandalone(),
  canInstall: false,
  swRegistered: false,
  deferredPrompt: null,

  promptInstall: async () => {
    const ev = get().deferredPrompt;
    if (!ev) return 'unavailable';
    try {
      await ev.prompt();
      const choice = await ev.userChoice;
      set({ deferredPrompt: null, canInstall: false });
      return choice.outcome;
    } catch {
      return 'dismissed';
    }
  },
}));

let initialized = false;

/**
 * 註冊 PWA Service Worker、追蹤上／離線狀態與 Android Chrome 安裝提示事件（beforeinstallprompt）。
 */
export function initPwaSupport(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const updateOnline = () => {
    usePwaStore.setState({ isOnline: navigator.onLine });
  };
  window.addEventListener('online', updateOnline);
  window.addEventListener('offline', updateOnline);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    usePwaStore.setState({
      deferredPrompt: e as BeforeInstallPromptEvent,
      canInstall: true,
    });
  });

  window.addEventListener('appinstalled', () => {
    usePwaStore.setState({
      deferredPrompt: null,
      canInstall: false,
      isStandalone: true,
    });
  });

  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost')) {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(() => {
        usePwaStore.setState({ swRegistered: true });
      })
      .catch(() => {
        // Non-fatal in unsupported / private contexts
      });
  }
}

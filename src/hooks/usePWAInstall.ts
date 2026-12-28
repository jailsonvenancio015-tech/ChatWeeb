import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export function buildStandaloneInstallUrl(origin: string): string {
  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  return `${cleanOrigin}/?install=pwa`;
}

export function detectEdgeUserAgent(ua: string): boolean {
  return /edg(?:a|ios)?\//i.test(ua || '');
}

export function detectIOSUserAgent(ua: string, maxTouchPoints = 0): boolean {
  const raw = ua || '';
  if (/iphone|ipad|ipod/i.test(raw)) return true;
  if (/macintosh/i.test(raw) && maxTouchPoints > 1) return true;
  return false;
}

export function detectChromeOrChromium(ua: string): boolean {
  return /chrome|crios|chromium|edg/i.test(ua || '');
}

export function hasInstallQueryParam(search: string): boolean {
  try {
    const params = new URLSearchParams(search || '');
    return params.get('install') === 'pwa';
  } catch {
    return false;
  }
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export interface PWAInstallState {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isEdge: boolean;
  isChromium: boolean;
  isInIframe: boolean;
  wantsInstallParam: boolean;
  swReady: boolean;
  standaloneInstallUrl: string;
  install: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  dismissInstallParam: () => void;
}

let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;

export function usePWAInstall(): PWAInstallState {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => cachedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const standaloneMatch = window.matchMedia?.('(display-mode: standalone)').matches;
    const wcoMatch = window.matchMedia?.('(display-mode: window-controls-overlay)').matches;
    const iosStandalone = Boolean((window.navigator as { standalone?: boolean }).standalone);
    return Boolean(standaloneMatch || wcoMatch || iosStandalone);
  });
  const [swReady, setSwReady] = useState<boolean>(false);
  const [wantsInstallParam, setWantsInstallParam] = useState<boolean>(() =>
    typeof window !== 'undefined' ? hasInstallQueryParam(window.location.search) : false
  );

  const isInIframe = (() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  const isIOS = detectIOSUserAgent(ua, maxTouchPoints);
  const isEdge = detectEdgeUserAgent(ua);
  const isChromium = detectChromeOrChromium(ua);
  const standaloneInstallUrl =
    typeof window !== 'undefined' ? buildStandaloneInstallUrl(window.location.origin) : '/?install=pwa';

  useEffect(() => {
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      cachedDeferredPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const onAppInstalled = () => {
      cachedDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      setWantsInstallParam(false);
    };

    const mql = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) setIsInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    mql?.addEventListener?.('change', onDisplayModeChange);

    if ('serviceWorker' in navigator) {
      let active = true;
      if (navigator.serviceWorker.controller) {
        setSwReady(true);
      }
      navigator.serviceWorker.ready
        .then(() => {
          if (active) setSwReady(true);
        })
        .catch(() => {
          if (active) setSwReady(false);
        });
      return () => {
        active = false;
        window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
        window.removeEventListener('appinstalled', onAppInstalled);
        mql?.removeEventListener?.('change', onDisplayModeChange);
      };
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      mql?.removeEventListener?.('change', onDisplayModeChange);
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptToUse = deferredPrompt || cachedDeferredPrompt;
    if (!promptToUse) return 'unavailable';
    await promptToUse.prompt();
    const { outcome } = await promptToUse.userChoice;
    cachedDeferredPrompt = null;
    setDeferredPrompt(null);
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setWantsInstallParam(false);
    }
    return outcome;
  }, [deferredPrompt]);

  const dismissInstallParam = useCallback(() => {
    setWantsInstallParam(false);
    if (typeof window !== 'undefined' && hasInstallQueryParam(window.location.search)) {
      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete('install');
        window.history.replaceState({}, '', `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
      } catch {
        // ignore URL mutation errors
      }
    }
  }, []);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isEdge,
    isChromium,
    isInIframe,
    wantsInstallParam,
    swReady,
    standaloneInstallUrl,
    install,
    dismissInstallParam,
  };
}

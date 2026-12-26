import {
  resolveNotificationAssetUrl,
  urlBase64ToUint8Array,
} from '../utils/pushNotifications';

export type DevicePushStatus =
  | 'unsupported'
  | 'ios-needs-install'
  | 'default'
  | 'denied'
  | 'subscribed'
  | 'granted-not-subscribed';

export interface DevicePushState {
  status: DevicePushStatus;
  permission: NotificationPermission | 'unsupported';
  endpoint: string | null;
}

function isIosBrowserNotStandalone(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent.toLowerCase();
  const isIos = /iphone|ipad|ipod/.test(ua);
  if (!isIos) return false;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  return !isStandalone;
}

export function isDeviceNotificationSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window
  );
}

export function isWebPushSupported(): boolean {
  return (
    isDeviceNotificationSupported() &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export async function getDevicePushState(): Promise<DevicePushState> {
  if (!isDeviceNotificationSupported()) {
    return { status: 'unsupported', permission: 'unsupported', endpoint: null };
  }
  const permission = Notification.permission;
  if (isIosBrowserNotStandalone() && !('PushManager' in window)) {
    return { status: 'ios-needs-install', permission, endpoint: null };
  }
  if (permission === 'denied') {
    return { status: 'denied', permission, endpoint: null };
  }
  if (permission === 'default') {
    return { status: 'default', permission, endpoint: null };
  }
  if (!isWebPushSupported()) {
    return { status: 'granted-not-subscribed', permission, endpoint: null };
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      return { status: 'subscribed', permission, endpoint: sub.endpoint };
    }
    return { status: 'granted-not-subscribed', permission, endpoint: null };
  } catch {
    return { status: 'granted-not-subscribed', permission, endpoint: null };
  }
}

async function fetchVapidPublicKey(): Promise<string | null> {
  try {
    const res = await fetch('/api/push/public-key');
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; publicKey?: string };
    return data.ok && typeof data.publicKey === 'string' && data.publicKey.length > 20
      ? data.publicKey
      : null;
  } catch {
    return null;
  }
}

async function ensureServiceWorkerReady(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
    ]);
  } catch {
    return null;
  }
}

export async function subscribeDevicePush(authToken: string | null): Promise<{
  ok: boolean;
  status: DevicePushStatus;
  error?: string;
}> {
  if (!isDeviceNotificationSupported()) {
    return { ok: false, status: 'unsupported', error: 'Este navegador não suporta notificações.' };
  }
  if (isIosBrowserNotStandalone() && !('PushManager' in window)) {
    return {
      ok: false,
      status: 'ios-needs-install',
      error: 'No iPhone/iPad, toque em Compartilhar e "Adicionar à Tela de Início" para ativar alertas.',
    };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      return { ok: false, status: 'default', error: 'Não foi possível solicitar permissão.' };
    }
  }
  if (permission === 'denied') {
    return {
      ok: false,
      status: 'denied',
      error: 'Permissão bloqueada. Libere as notificações nas configurações do navegador.',
    };
  }

  if (!isWebPushSupported()) {
    return { ok: true, status: 'granted-not-subscribed' };
  }

  const publicKey = await fetchVapidPublicKey();
  const reg = await ensureServiceWorkerReady();
  if (!publicKey || !reg) {
    return { ok: true, status: 'granted-not-subscribed' };
  }

  try {
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    if (authToken) {
      await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
    }
    return { ok: true, status: 'subscribed' };
  } catch {
    return { ok: true, status: 'granted-not-subscribed' };
  }
}

export async function syncExistingPushSubscription(authToken: string | null): Promise<void> {
  if (!authToken || !isWebPushSupported()) return;
  if (Notification.permission !== 'granted') return;
  try {
    const reg = await ensureServiceWorkerReady();
    if (!reg) return;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const publicKey = await fetchVapidPublicKey();
      if (!publicKey) return;
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    });
  } catch {
    // non-fatal background sync
  }
}

export async function unsubscribeDevicePush(authToken: string | null): Promise<void> {
  if (!isWebPushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    const endpoint = sub?.endpoint;
    if (sub) {
      await sub.unsubscribe();
    }
    if (authToken && endpoint) {
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ endpoint }),
      });
    }
  } catch {
    // non-fatal
  }
}

export async function sendTestDeviceNotification(params: {
  authToken: string | null;
  userId: string;
  userName: string;
}): Promise<boolean> {
  if (params.authToken) {
    try {
      const res = await fetch('/api/push/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.authToken}`,
        },
      });
      if (res.ok) {
        const data = (await res.json()) as { sent?: number };
        if (data.sent && data.sent > 0) return true;
      }
    } catch {
      // fall through to local notification preview
    }
  }
  return showLocalDeviceNotification({
    title: params.userName || 'Pappo®',
    body: 'Notificações ativadas — você verá a foto e a prévia da mensagem aqui.',
    icon: params.userId ? `/api/avatar/${encodeURIComponent(params.userId)}` : '/pwa-192x192.png',
    tag: 'pappo-test',
    url: '/',
  });
}

export async function showLocalDeviceNotification(params: {
  title: string;
  body: string;
  icon: string;
  image?: string;
  tag: string;
  roomCode?: string;
  url?: string;
}): Promise<boolean> {
  if (!isDeviceNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const iconUrl = resolveNotificationAssetUrl(params.icon, origin);
  const badgeUrl = resolveNotificationAssetUrl('/pwa-192x192.png', origin);
  const minimalOptions: NotificationOptions = {
    body: params.body,
    icon: iconUrl,
    badge: badgeUrl,
    tag: params.tag,
    data: {
      url: params.url || (params.roomCode ? `/?room=${encodeURIComponent(params.roomCode)}` : '/'),
      roomCode: params.roomCode || '',
    },
  };
  const richOptions: NotificationOptions & { image?: string; renotify?: boolean } = {
    ...minimalOptions,
    renotify: true,
  };
  if (params.image) {
    richOptions.image = resolveNotificationAssetUrl(params.image, origin);
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) {
        await reg
          .showNotification(params.title, richOptions)
          .catch(() => reg.showNotification(params.title, minimalOptions));
        return true;
      }
    }
  } catch {
    // fallback to Notification constructor
  }

  try {
    const notif = new Notification(params.title, minimalOptions);
    notif.onclick = () => {
      window.focus();
      notif.close();
      if (params.roomCode) {
        window.dispatchEvent(new CustomEvent('pappo:open-room', { detail: { roomCode: params.roomCode } }));
      }
    };
    return true;
  } catch {
    return false;
  }
}

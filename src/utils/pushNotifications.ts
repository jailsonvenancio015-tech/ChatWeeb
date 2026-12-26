import type { ChatAttachment, ChatMessage, GroupConfig } from '../types/app';

export interface PushNotificationPayload {
  title: string;
  body: string;
  icon: string;
  badge: string;
  image?: string;
  tag: string;
  roomCode: string;
  senderId: string;
  messageId: string;
  url: string;
  timestamp: number;
  renotify: boolean;
}

export interface ParsedSafeImageDataUrl {
  mimeType: string;
  ext: string;
  bytes: Buffer | Uint8Array;
}

const SAFE_IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

const MAX_NOTIFICATION_BODY_LENGTH = 110;
const SAFE_ROOM_CODE_RE = /^[A-Za-z0-9_-]{2,64}$/;

/**
 * Normalizes whitespace and clips notification body text so it renders
 * cleanly as a minimized preview across Android, iOS, and desktop banners.
 */
export function truncateNotificationPreview(
  rawText: string,
  maxLength: number = MAX_NOTIFICATION_BODY_LENGTH
): string {
  const collapsed = String(rawText || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!collapsed) return '';
  if (collapsed.length <= maxLength) return collapsed;
  const slice = collapsed.slice(0, Math.max(1, maxLength - 1)).trimEnd();
  return `${slice}…`;
}

function summarizeAttachmentForPush(att: ChatAttachment): string {
  const kind = att.kind || '';
  if (kind === 'image') return '📷 Foto';
  if (kind === 'sticker') return '😊 Figurinha';
  if (kind === 'video') return '🎥 Vídeo';
  if (kind === 'audio' || att.mimeType?.startsWith('audio/')) return '🎤 Áudio';
  if (att.mimeType === 'application/pdf' || /\.pdf$/i.test(att.name || '')) {
    return att.name ? `📄 ${att.name}` : '📄 PDF';
  }
  return att.name ? `📎 ${att.name}` : '📎 Arquivo';
}

export function buildMessageNotificationBody(message: Partial<ChatMessage>): string {
  const textPreview = truncateNotificationPreview(message.text || '', MAX_NOTIFICATION_BODY_LENGTH);
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];

  if (attachments.length > 0) {
    const firstLabel =
      attachments.length === 1
        ? summarizeAttachmentForPush(attachments[0])
        : `📎 ${attachments.length} arquivos`;
    return textPreview
      ? truncateNotificationPreview(`${firstLabel} · ${textPreview}`, MAX_NOTIFICATION_BODY_LENGTH)
      : firstLabel;
  }

  if (message.poll) {
    return truncateNotificationPreview(`📊 Enquete: ${message.poll.question}`, MAX_NOTIFICATION_BODY_LENGTH);
  }
  if (message.location) {
    return message.location.label
      ? truncateNotificationPreview(`📍 ${message.location.label}`, MAX_NOTIFICATION_BODY_LENGTH)
      : '📍 Localização compartilhada';
  }
  if (message.eventCard) {
    return truncateNotificationPreview(`📅 ${message.eventCard.title}`, MAX_NOTIFICATION_BODY_LENGTH);
  }
  if (message.sharedContact) {
    return truncateNotificationPreview(`👤 Contato: ${message.sharedContact.name}`, MAX_NOTIFICATION_BODY_LENGTH);
  }
  if (message.game) {
    return '🎮 Convite para jogar';
  }
  if (message.reminder) {
    return truncateNotificationPreview(`⏰ ${message.reminder.title}`, MAX_NOTIFICATION_BODY_LENGTH);
  }
  if (message.onceView) {
    return '🔒 Mensagem de visualização única';
  }

  return textPreview || 'Nova mensagem';
}

/**
 * Builds a complete Web Push / Notification API payload containing the sender's
 * photo URL, a minimized preview of the message, optional sent-image thumbnail,
 * and deep-link route to open the exact conversation.
 */
export function buildPushNotificationPayload(params: {
  message: Partial<ChatMessage>;
  roomCode: string;
  senderName: string;
  senderId: string;
  group?: Partial<GroupConfig> | null;
  imagePreviewUrl?: string;
}): PushNotificationPayload {
  const cleanRoom = String(params.roomCode || '').trim() || 'PAPPO-GERAL';
  const cleanSenderId = String(params.senderId || '').trim();
  const cleanSenderName = truncateNotificationPreview(params.senderName || 'Contato', 48) || 'Contato';
  const isGroup = params.group?.kind === 'group' && Boolean(params.group?.name);
  const title = isGroup
    ? `${truncateNotificationPreview(params.group!.name!, 36)} · ${cleanSenderName}`
    : cleanSenderName;

  const avatarIcon = cleanSenderId
    ? `/api/avatar/${encodeURIComponent(cleanSenderId)}`
    : '/pwa-192x192.png';

  const safeImage =
    params.imagePreviewUrl &&
    (params.imagePreviewUrl.startsWith('/api/media/') || /^https?:\/\//i.test(params.imagePreviewUrl))
      ? params.imagePreviewUrl
      : undefined;

  return {
    title,
    body: buildMessageNotificationBody(params.message),
    icon: avatarIcon,
    badge: '/pwa-192x192.png',
    ...(safeImage ? { image: safeImage } : {}),
    tag: `pappo-room-${cleanRoom}`,
    roomCode: cleanRoom,
    senderId: cleanSenderId,
    messageId: String(params.message.id || ''),
    url: `/?room=${encodeURIComponent(cleanRoom)}`,
    timestamp: typeof params.message.timestamp === 'number' ? params.message.timestamp : Date.now(),
    renotify: true,
  };
}

/**
 * Safely parses base64 image data URLs (PNG/JPEG/WebP/GIF/AVIF only — rejects SVG/HTML)
 * into raw bytes suitable for serving as /api/avatar/:userId or push notification images.
 */
export function parseSafeImageDataUrl(
  rawDataUrl: string,
  maxBytes: number = 6 * 1024 * 1024
): ParsedSafeImageDataUrl | null {
  if (typeof rawDataUrl !== 'string' || !rawDataUrl.startsWith('data:image/')) return null;
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(rawDataUrl);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const ext = SAFE_IMAGE_MIME_TO_EXT[mimeType];
  if (!ext) return null;

  const cleanB64 = match[2].replace(/\s+/g, '');
  if (!cleanB64) return null;

  let bytes: Uint8Array;
  if (typeof Buffer !== 'undefined') {
    bytes = Buffer.from(cleanB64, 'base64');
  } else {
    const binary = atob(cleanB64);
    const arr = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      arr[i] = binary.charCodeAt(i);
    }
    bytes = arr;
  }

  if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) return null;
  return { mimeType, ext, bytes };
}

/**
 * Converts a URL-safe base64 VAPID public key into a Uint8Array for
 * PushManager.subscribe({ applicationServerKey }).
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  let binary: string;
  if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') {
    binary = Buffer.from(base64, 'base64').toString('binary');
  } else {
    binary = atob(base64);
  }
  const buffer = new ArrayBuffer(binary.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    outputArray[i] = binary.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Extracts and validates the ?room= deep-link parameter opened by clicking a notification.
 */
export function resolveRoomCodeFromSearch(search: string): string | null {
  try {
    const params = new URLSearchParams(search || '');
    const raw = (params.get('room') || '').trim();
    if (!raw || !SAFE_ROOM_CODE_RE.test(raw)) return null;
    return raw;
  } catch {
    return null;
  }
}

export function isValidPushSubscriptionRecord(raw: unknown): raw is {
  endpoint: string;
  keys: { p256dh: string; auth: string };
} {
  if (!raw || typeof raw !== 'object') return false;
  const sub = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof sub.endpoint !== 'string' || !/^https:\/\//i.test(sub.endpoint)) return false;
  if (sub.endpoint.length > 2048) return false;
  if (!sub.keys || typeof sub.keys !== 'object') return false;
  if (typeof sub.keys.p256dh !== 'string' || sub.keys.p256dh.length < 16) return false;
  if (typeof sub.keys.auth !== 'string' || sub.keys.auth.length < 8) return false;
  return true;
}

/**
 * Resolves a relative notification asset path (avatar photo, badge, image)
 * against the Service Worker scope origin so iOS Safari 16.4+ and Android
 * Chrome always receive a clean absolute URL.
 */
export function resolveNotificationAssetUrl(rawUrl: string | undefined, scopeOrigin: string): string {
  const fallback = `${String(scopeOrigin || '').replace(/\/+$/, '')}/pwa-192x192.png`;
  const clean = String(rawUrl || '').trim();
  if (!clean) return fallback;
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('/')) {
    return `${String(scopeOrigin || '').replace(/\/+$/, '')}${clean}`;
  }
  return fallback;
}

/**
 * Decides whether the HTTP persistence fallback should run for an outbound
 * message event after checking WebSocket readiness and server mesh:ack.
 */
export function shouldRunHttpSaveFallback(wsConnected: boolean, ackReceived: boolean): boolean {
  if (!wsConnected) return true;
  return !ackReceived;
}


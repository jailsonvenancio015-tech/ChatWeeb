import type { ChatMessage, GroupConfig } from '../types/app';

const KEEPALIVE_SAFE_BYTE_LIMIT = 56_000;

export function isInlineDataImageUrl(url: unknown): boolean {
  return typeof url === 'string' && url.trim().toLowerCase().startsWith('data:');
}

/**
 * Strips heavy inline base64 avatar data from chat messages before sending over
 * WebSocket/HTTP. Receivers already resolve avatars from the synced profiles map
 * or `/api/avatar/:userId`, keeping text messages tiny (~300 bytes) for instant delivery.
 */
export function stripMessageForWire(message: ChatMessage): ChatMessage {
  if (!isInlineDataImageUrl(message.senderAvatar)) {
    return message;
  }
  return {
    ...message,
    senderAvatar: '',
  };
}

/**
 * Strips heavy inline base64 images (avatar, cover, custom wallpaper) from a
 * group descriptor attached as routing metadata on regular chat events so
 * sending "oi" never drags hundreds of KB across the socket.
 */
export function stripGroupForWire(group?: GroupConfig | null): GroupConfig | undefined {
  if (!group) return undefined;
  const next: GroupConfig = { ...group };
  if (isInlineDataImageUrl(next.avatarUrl)) {
    delete (next as Partial<GroupConfig>).avatarUrl;
  }
  if (isInlineDataImageUrl(next.coverUrl)) {
    delete (next as Partial<GroupConfig>).coverUrl;
  }
  if (next.customWallpaper && isInlineDataImageUrl(next.customWallpaper.image)) {
    delete (next as Partial<GroupConfig>).customWallpaper;
  }
  return next;
}

/**
 * Only `group:config` needs to transmit full inline group media (avatar/cover/wallpaper).
 */
export function shouldSendFullGroupConfig(eventKind: string): boolean {
  return eventKind === 'group:config';
}

/**
 * Browser `fetch(..., { keepalive: true })` silently fails when request body > 64KB.
 * Only enable keepalive when safely beneath that limit.
 */
export function isKeepaliveSafe(jsonBody: string): boolean {
  return jsonBody.length <= KEEPALIVE_SAFE_BYTE_LIMIT;
}

/**
 * Adaptive safety-net sync interval: when WebSocket is healthy, real-time events
 * arrive in milliseconds so polling stays calm (saving mobile battery & bandwidth).
 * Only poll aggressively while disconnected/reconnecting.
 */
export function pickAdaptiveSyncIntervalMs(wsConnected: boolean, inChatView: boolean): number {
  if (!wsConnected) return inChatView ? 3000 : 6000;
  return inChatView ? 15000 : 25000;
}

/**
 * Returns true only when an incoming authoritative roomVersion skips at least one
 * unseen server mutation.
 */
export function shouldTriggerVersionGapSync(prevVersion: number, incomingVersion: number): boolean {
  if (!Number.isFinite(prevVersion) || !Number.isFinite(incomingVersion)) return false;
  return prevVersion > 0 && incomingVersion > prevVersion + 1;
}

/**
 * Strips heavy inline media from any outgoing chat event envelope (except `group:config`).
 */
export function compactChatEventForWire<T extends { kind: string }>(
  event: T,
  roomGroup?: GroupConfig | null
): { event: T; roomGroup?: GroupConfig } {
  const sendFullGroup = shouldSendFullGroupConfig(event.kind);
  const compactGroup = sendFullGroup ? (roomGroup ?? undefined) : stripGroupForWire(roomGroup);

  if (event.kind === 'chat:message' && 'message' in event && event.message) {
    return {
      event: {
        ...event,
        message: stripMessageForWire(event.message as ChatMessage),
      },
      roomGroup: compactGroup,
    };
  }

  return {
    event,
    roomGroup: compactGroup,
  };
}

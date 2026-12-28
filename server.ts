import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import dns from 'dns';
import os from 'os';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import * as webpush from 'web-push';
import {
  applyChatEventToMessages,
  applyHostElection,
  canDeletePostComment,
  canDeleteStory,
  canEditPost,
  canViewPrivateProfileContent,
  computeConnectionScore,
  electNextHost,
  extractMentions,
  extractRoomCodeFromEvent,
  generateAppUserId,
  getVisibleFeedPosts,
  isChatMeshEventKind,
  isPostActive,
  isPrivateDmRoom,
  isProfileVerified,
  isSafeHttpUrl,
  isSafeMediaUrl,
  isStoryActive,
  isValidRoomCode,
  normalizeRoomCode,
  recordDeletedMessageId,
  recordSeenEventId,
  resolveCallTargetUserIds,
  resolveChatEventRecipients,
  shouldAutoPromoteRoomHost,
  shouldBroadcastGloballyEvent,
  shouldNotifyFromUser,
  shouldPromoteBetterHost,
  toggleCommentLike,
  togglePinCommentId,
  validateStrongPassword,
  validateUniqueIdentity,
} from './src/utils/meshProtocol.ts';
import {
  buildFallbackLinkPreview,
  extractMetaFromHtml,
  isPrivateOrLoopbackHost,
  normalizeExternalUrl,
} from './src/utils/richLinks.ts';
import { CodeChunkAssembler, decodeCodePacket } from './src/utils/fileCodeEngine.ts';
import {
  buildPushNotificationPayload,
  isValidPushSubscriptionRecord,
  parseSafeImageDataUrl,
} from './src/utils/pushNotifications.ts';
import type {
  AccountSettings,
  ChatMessage,
  FollowRelation,
  GroupConfig,
  NotificationItem,
  PeerNode,
  PostComment,
  ProfileLinkItem,
  SocialPost,
  StickerItem,
  StoryItem,
  UserProfile,
} from './src/types/app.ts';
import { isSqlConfigured } from './src/db/index.ts';
import {
  deleteAccountInDb,
  deleteFollowInDb,
  deleteMessageInDb,
  deletePostInDb,
  deleteSessionInDb,
  deleteStoryInDb,
  hashSessionToken,
  loadAllFromCloudSql,
  upsertAccountInDb,
  upsertFollowInDb,
  upsertGroupInDb,
  upsertMessageInDb,
  upsertNotificationsInDb,
  upsertPostInDb,
  upsertPushSubscriptionsInDb,
  upsertSessionInDb,
  upsertStoryInDb,
} from './src/db/store.ts';
import { findAccountByFirebaseUid, getOrCreateFirebaseUser } from './src/db/users.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { registerCloudRoutes } from './src/server/cloudRoutes.ts';

interface RoomPeerEntry {
  ws: WebSocket;
  peer: PeerNode;
}

interface RoomState {
  roomCode: string;
  hostPeerId: string | null;
  peers: Map<string, RoomPeerEntry>;
  createdAt: number;
}

interface StoredAccount {
  userId: string;
  usernameLower: string;
  passwordSalt: string;
  passwordHash: string;
  profile: UserProfile;
  stickers: StickerItem[];
  likedPostIds: string[];
  settings?: Partial<AccountSettings>;
  createdAt: number;
  updatedAt: number;
}

interface StoredPushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  updatedAt: number;
}

interface PersistedStore {
  accounts: Record<string, StoredAccount>;
  posts: SocialPost[];
  stories?: StoryItem[];
  followRelations?: FollowRelation[];
  notificationsByUser?: Record<string, NotificationItem[]>;
  groupsByCode?: Record<string, GroupConfig>;
  messagesByRoom?: Record<string, ChatMessage[]>;
  deletedMessageIdsByRoom?: Record<string, string[]>;
  pushSubscriptionsByUser?: Record<string, StoredPushSubscription[]>;
  sessions?: Record<string, { userId: string; createdAt: number }>;
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), '.pulso-data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const MEDIA_DIR = path.resolve(DATA_DIR, 'media');
const VAPID_PATH = path.resolve(DATA_DIR, 'vapid.json');
const SAFE_TRANSFER_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

const mediaCodeCache = new Map<string, string>();
const mediaPreviewUrlByTransferId = new Map<string, string>();
const pendingTransferWaiters = new Map<string, Array<(previewUrl: string | undefined) => void>>();
const serverCodeAssembler = new CodeChunkAssembler();
let vapidPublicKey = '';
let webPushConfigured = false;

function ensureVapidConfigured(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    let keys: { publicKey: string; privateKey: string } | null = null;
    if (fs.existsSync(VAPID_PATH)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(VAPID_PATH, 'utf8')) as {
          publicKey?: string;
          privateKey?: string;
        };
        if (parsed.publicKey && parsed.privateKey) {
          keys = { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
        }
      } catch {
        keys = null;
      }
    }
    if (!keys) {
      keys = webpush.generateVAPIDKeys();
      fs.writeFileSync(VAPID_PATH, JSON.stringify(keys), 'utf8');
    }
    const contact =
      process.env.VAPID_SUBJECT && /^(mailto:|https?:\/\/)/i.test(process.env.VAPID_SUBJECT)
        ? process.env.VAPID_SUBJECT
        : 'mailto:suporte@pappo.app';
    webpush.setVapidDetails(contact, keys.publicKey, keys.privateKey);
    vapidPublicKey = keys.publicKey;
    webPushConfigured = true;
  } catch {
    webPushConfigured = false;
  }
}

function resolveTransferWaiters(transferId: string, previewUrl: string | undefined): void {
  const waiters = pendingTransferWaiters.get(transferId);
  if (!waiters || waiters.length === 0) return;
  pendingTransferWaiters.delete(transferId);
  for (const fn of waiters) {
    try {
      fn(previewUrl);
    } catch {
      // ignore
    }
  }
}

function waitForTransferPreviewUrl(transferId: string, timeoutMs = 450): Promise<string | undefined> {
  const existing = mediaPreviewUrlByTransferId.get(transferId);
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve) => {
    let done = false;
    const finish = (url: string | undefined) => {
      if (done) return;
      done = true;
      resolve(url);
    };
    const timer = setTimeout(() => {
      const list = pendingTransferWaiters.get(transferId);
      if (list) {
        const next = list.filter((fn) => fn !== finish);
        if (next.length > 0) pendingTransferWaiters.set(transferId, next);
        else pendingTransferWaiters.delete(transferId);
      }
      finish(mediaPreviewUrlByTransferId.get(transferId));
    }, timeoutMs);
    const wrapped = (url: string | undefined) => {
      clearTimeout(timer);
      finish(url);
    };
    const list = pendingTransferWaiters.get(transferId) || [];
    list.push(wrapped);
    pendingTransferWaiters.set(transferId, list);
  });
}

async function savePushImagePreviewFromCode(transferId: string, code: string): Promise<string | undefined> {
  if (!SAFE_TRANSFER_ID_RE.test(transferId)) return undefined;
  const cachedUrl = mediaPreviewUrlByTransferId.get(transferId);
  if (cachedUrl) return cachedUrl;
  try {
    const decoded = await decodeCodePacket(code);
    if (!decoded.mimeType.startsWith('image/')) {
      resolveTransferWaiters(transferId, undefined);
      return undefined;
    }
    const parsed = parseSafeImageDataUrl(decoded.dataUrl, 8 * 1024 * 1024);
    if (!parsed) {
      resolveTransferWaiters(transferId, undefined);
      return undefined;
    }
    const fileName = `m-push-${transferId}.${parsed.ext}`;
    const targetPath = path.join(UPLOADS_DIR, fileName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      resolveTransferWaiters(transferId, undefined);
      return undefined;
    }
    await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
    await fs.promises.writeFile(targetPath, parsed.bytes);
    const url = `/api/media/${fileName}`;
    mediaPreviewUrlByTransferId.set(transferId, url);
    if (mediaPreviewUrlByTransferId.size > 160) {
      const oldest = mediaPreviewUrlByTransferId.keys().next().value;
      if (oldest) mediaPreviewUrlByTransferId.delete(oldest);
    }
    resolveTransferWaiters(transferId, url);
    return url;
  } catch {
    resolveTransferWaiters(transferId, undefined);
    return undefined;
  }
}

async function savePushImagePreviewFromDataUrl(transferId: string, dataUrl: string): Promise<string | undefined> {
  if (!SAFE_TRANSFER_ID_RE.test(transferId)) return undefined;
  const parsed = parseSafeImageDataUrl(dataUrl, 8 * 1024 * 1024);
  if (!parsed) return undefined;
  const fileName = `m-push-${transferId}.${parsed.ext}`;
  const targetPath = path.join(UPLOADS_DIR, fileName);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) return undefined;
  try {
    await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
    await fs.promises.writeFile(targetPath, parsed.bytes);
    const url = `/api/media/${fileName}`;
    mediaPreviewUrlByTransferId.set(transferId, url);
    resolveTransferWaiters(transferId, url);
    return url;
  } catch {
    return undefined;
  }
}

function getSafeMediaPath(transferId: string): string | null {
  if (!SAFE_TRANSFER_ID_RE.test(transferId)) return null;
  const resolved = path.resolve(MEDIA_DIR, `${transferId}.pcode`);
  if (!resolved.startsWith(MEDIA_DIR + path.sep)) return null;
  return resolved;
}

async function persistMediaCodePacket(transferId: string, code: string): Promise<void> {
  const filePath = getSafeMediaPath(transferId);
  if (!filePath) return;
  try {
    await fs.promises.mkdir(MEDIA_DIR, { recursive: true });
    await fs.promises.writeFile(filePath, code, 'utf8');
  } catch {
    // non-fatal disk persistence warning
  }
}

function cacheMediaCodePacket(transferId: string, code: string): void {
  if (!SAFE_TRANSFER_ID_RE.test(transferId)) return;
  mediaCodeCache.set(transferId, code);
  // Keep memory cache bounded (latest 80 packets); full archive remains on disk
  if (mediaCodeCache.size > 80) {
    const oldestKey = mediaCodeCache.keys().next().value;
    if (oldestKey) mediaCodeCache.delete(oldestKey);
  }
  void persistMediaCodePacket(transferId, code);
  void savePushImagePreviewFromCode(transferId, code);
}

const rooms = new Map<string, RoomState>();
const globalMeshPeers = new Map<string, RoomPeerEntry>();
let globalHostPeerId: string | null = null;
const globalDirectory = new Map<string, UserProfile>();
const accountsById = new Map<string, StoredAccount>();
const postsById = new Map<string, SocialPost>();
const storiesById = new Map<string, StoryItem>();
const followRelations: FollowRelation[] = [];
const followerCountsByUser = new Map<string, number>();
const notificationsByUser = new Map<string, NotificationItem[]>();
const serverGroups = new Map<string, GroupConfig>();
const serverMessagesByRoom = new Map<string, ChatMessage[]>();
const deletedMessageIdsByRoom = new Map<string, string[]>();
const roomVersionByCode = new Map<string, number>();

function getRoomVersion(roomCode: string): number {
  return roomVersionByCode.get(roomCode) || 0;
}

function bumpRoomVersion(roomCode: string): number {
  const next = (roomVersionByCode.get(roomCode) || 0) + 1;
  roomVersionByCode.set(roomCode, next);
  return next;
}

const pushSubscriptionsByUser = new Map<string, StoredPushSubscription[]>();
const sessions = new Map<string, { userId: string; createdAt: number }>();
const sessionsByHash = new Map<string, { userId: string; createdAt: number }>();
const userSockets = new Map<string, Set<WebSocket>>();
const socketPeerIds = new WeakMap<WebSocket, string>();
const seenServerEventIds = new Set<string>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persistInFlight = false;
let persistQueuedAgain = false;
let cloudSqlHydrationPromise: Promise<void> | null = null;

function logDbWriteError(label: string, err: unknown): void {
  console.error(`[CloudSQL] ${label}:`, err instanceof Error ? err.message : err);
}

function getSessionByToken(
  token: string | null | undefined
): { userId: string; createdAt: number } | undefined {
  if (!token) return undefined;
  const direct = sessions.get(token);
  if (direct) return direct;
  return sessionsByHash.get(hashSessionToken(token));
}

function setSessionRecord(token: string, userId: string, createdAt: number): void {
  const rec = { userId, createdAt };
  sessions.set(token, rec);
  sessionsByHash.set(hashSessionToken(token), rec);
  void upsertSessionInDb(token, userId, createdAt).catch((err) =>
    logDbWriteError('session upsert', err)
  );
}

function deleteSessionsForUser(userId: string): void {
  for (const [tok, sess] of sessions.entries()) {
    if (sess.userId === userId) {
      sessions.delete(tok);
      void deleteSessionInDb(tok).catch((err) => logDbWriteError('session delete', err));
    }
  }
  for (const [hash, sess] of sessionsByHash.entries()) {
    if (sess.userId === userId) {
      sessionsByHash.delete(hash);
    }
  }
}

function syncAccountToDb(acc: StoredAccount): void {
  const packedSettings: Record<string, unknown> = {
    ...(acc.settings || {}),
    __stickers: Array.isArray(acc.stickers) ? acc.stickers : [],
    __likedPostIds: Array.isArray(acc.likedPostIds) ? acc.likedPostIds : [],
  };
  void upsertAccountInDb({
    userId: acc.userId,
    handle: acc.usernameLower || acc.profile.handle.toLowerCase(),
    appId: acc.profile.appId,
    profile: acc.profile,
    settings: packedSettings,
    passwordHash: acc.passwordHash,
    passwordSalt: acc.passwordSalt,
    createdAt: acc.createdAt,
    updatedAt: acc.updatedAt,
  }).catch((err) => logDbWriteError('account upsert', err));
}

function syncGroupToDb(roomCode: string): void {
  const cfg = serverGroups.get(roomCode);
  if (!cfg) return;
  void upsertGroupInDb({
    roomCode,
    config: cfg,
    version: getRoomVersion(roomCode),
    deletedMessageIds: deletedMessageIdsByRoom.get(roomCode) || [],
  }).catch((err) => logDbWriteError('group upsert', err));
}

function syncChatEventToDb(
  roomCode: string,
  evKind: string,
  innerEvent: Record<string, unknown>,
  prevMsgs: ChatMessage[],
  nextMsgs: ChatMessage[]
): void {
  syncGroupToDb(roomCode);
  if (evKind === 'group:config') return;
  if (evKind === 'chat:delete' && typeof innerEvent.messageId === 'string' && innerEvent.messageId) {
    void deleteMessageInDb(innerEvent.messageId).catch((err) =>
      logDbWriteError('message delete', err)
    );
    return;
  }
  const prevById = new Map<string, ChatMessage>();
  for (const m of prevMsgs) {
    if (m?.id) prevById.set(m.id, m);
  }
  for (const msg of nextMsgs) {
    if (!msg?.id) continue;
    const prev = prevById.get(msg.id);
    if (!prev || prev !== msg) {
      void upsertMessageInDb(roomCode, msg).catch((err) =>
        logDbWriteError('message upsert', err)
      );
    }
  }
}

function syncNotificationsToDb(userId: string): void {
  const items = notificationsByUser.get(userId) || [];
  void upsertNotificationsInDb(userId, items).catch((err) =>
    logDbWriteError('notifications upsert', err)
  );
}

function syncPushSubscriptionsToDb(userId: string): void {
  const items = pushSubscriptionsByUser.get(userId) || [];
  void upsertPushSubscriptionsInDb(userId, items).catch((err) =>
    logDbWriteError('push subscriptions upsert', err)
  );
}

function ensureCloudSqlHydrated(): Promise<void> {
  if (!isSqlConfigured()) return Promise.resolve();
  if (cloudSqlHydrationPromise) return cloudSqlHydrationPromise;
  cloudSqlHydrationPromise = (async () => {
    try {
      const hydrated = await loadAllFromCloudSql();
      if (!hydrated) return;

      for (const accRow of hydrated.accounts) {
        const rawSettings = { ...(accRow.settings || {}) };
        const rawStickers = Array.isArray(rawSettings.__stickers)
          ? (rawSettings.__stickers as StickerItem[])
          : [];
        const rawLiked = Array.isArray(rawSettings.__likedPostIds)
          ? (rawSettings.__likedPostIds as string[])
          : [];
        delete rawSettings.__stickers;
        delete rawSettings.__likedPostIds;

        const existing = accountsById.get(accRow.userId);
        if (existing && existing.updatedAt > accRow.updatedAt) continue;

        const stored: StoredAccount = {
          userId: accRow.userId,
          usernameLower: accRow.handle || accRow.profile.handle.toLowerCase(),
          passwordSalt: accRow.passwordSalt,
          passwordHash: accRow.passwordHash,
          profile: accRow.profile,
          stickers: rawStickers,
          likedPostIds: rawLiked,
          settings: rawSettings as Partial<AccountSettings>,
          createdAt: accRow.createdAt,
          updatedAt: accRow.updatedAt,
        };
        accountsById.set(stored.userId, stored);
        globalDirectory.set(stored.profile.id, stored.profile);
      }

      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      for (const s of hydrated.sessions) {
        if (s.createdAt > cutoff && accountsById.has(s.userId)) {
          sessionsByHash.set(s.tokenHash, { userId: s.userId, createdAt: s.createdAt });
        }
      }

      for (const grp of hydrated.groups) {
        const code = normalizeRoomCode(grp.roomCode);
        if (!code) continue;
        const currentVer = roomVersionByCode.get(code) || 0;
        if (grp.version >= currentVer || !serverGroups.has(code)) {
          serverGroups.set(code, { ...grp.config, roomCode: code });
          roomVersionByCode.set(code, Math.max(currentVer, grp.version));
        }
        if (grp.deletedMessageIds.length > 0) {
          const merged = Array.from(
            new Set([...(deletedMessageIdsByRoom.get(code) || []), ...grp.deletedMessageIds])
          ).slice(-250);
          deletedMessageIdsByRoom.set(code, merged);
        }
      }

      for (const [rawCode, msgs] of hydrated.messagesByRoom.entries()) {
        const code = normalizeRoomCode(rawCode);
        if (!code) continue;
        const deleted = new Set(deletedMessageIdsByRoom.get(code) || []);
        const byId = new Map<string, ChatMessage>();
        for (const m of msgs) {
          if (m?.id && !deleted.has(m.id)) byId.set(m.id, m);
        }
        for (const m of serverMessagesByRoom.get(code) || []) {
          if (m?.id && !deleted.has(m.id)) byId.set(m.id, m);
        }
        const merged = Array.from(byId.values()).sort((a, b) => a.timestamp - b.timestamp);
        serverMessagesByRoom.set(code, merged);
      }

      for (const post of hydrated.posts) {
        if (post?.id && accountsById.has(post.authorId) && !postsById.has(post.id)) {
          postsById.set(post.id, post);
        }
      }

      const now = Date.now();
      for (const story of hydrated.stories) {
        if (story?.id && accountsById.has(story.authorId) && isStoryActive(story, now) && !storiesById.has(story.id)) {
          storiesById.set(story.id, story);
        }
      }

      const followKeys = new Set(followRelations.map((r) => `${r.fromUserId}:${r.toUserId}`));
      for (const rel of hydrated.followRelations) {
        const key = `${rel.fromUserId}:${rel.toUserId}`;
        if (!followKeys.has(key)) {
          followRelations.push(rel);
          followKeys.add(key);
        }
      }
      rebuildFollowerCounts();

      for (const [uid, items] of hydrated.notificationsByUser.entries()) {
        if (!notificationsByUser.has(uid) && items.length > 0) {
          notificationsByUser.set(uid, items.slice(0, 100));
        }
      }

      for (const [uid, items] of hydrated.pushSubscriptionsByUser.entries()) {
        const valid = items.filter((s) => isValidPushSubscriptionRecord(s));
        if (!pushSubscriptionsByUser.has(uid) && valid.length > 0) {
          pushSubscriptionsByUser.set(uid, valid.slice(-8) as StoredPushSubscription[]);
        }
      }
    } catch (err) {
      logDbWriteError('lazy hydration', err);
    }
  })();
  return cloudSqlHydrationPromise;
}

async function sendWebPushToUser(
  userId: string,
  payload: Record<string, unknown>
): Promise<number> {
  if (!webPushConfigured || !userId) return 0;
  const subs = pushSubscriptionsByUser.get(userId);
  if (!subs || subs.length === 0) return 0;
  const body = JSON.stringify(payload);
  let sentCount = 0;
  const staleEndpoints = new Set<string>();

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          body,
          { TTL: 86_400, urgency: 'high' }
        );
        sentCount += 1;
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number } | null)?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          staleEndpoints.add(sub.endpoint);
        }
      }
    })
  );

  if (staleEndpoints.size > 0) {
    const remaining = (pushSubscriptionsByUser.get(userId) || []).filter(
      (s) => !staleEndpoints.has(s.endpoint)
    );
    if (remaining.length > 0) pushSubscriptionsByUser.set(userId, remaining);
    else pushSubscriptionsByUser.delete(userId);
    syncPushSubscriptionsToDb(userId);
    persistStore();
  }
  return sentCount;
}

function dispatchChatPushNotifications(params: {
  message: ChatMessage;
  roomCode: string;
  group?: GroupConfig | null;
  recipientIds: string[];
}): void {
  if (!webPushConfigured) return;
  const { message, roomCode, group, recipientIds } = params;
  if (!message || !message.senderId || message.senderId === 'system') return;

  const uniqueTargets = Array.from(
    new Set(recipientIds.filter((uid) => Boolean(uid) && uid !== message.senderId))
  ).filter((uid) => {
    const accSettings = accountsById.get(uid)?.settings;
    if (accSettings?.dndMode) return false;
    if (accSettings?.mutedRoomCodes?.includes(roomCode)) return false;
    if (accSettings?.blockedUserIds?.includes(message.senderId)) return false;
    if (!shouldNotifyFromUser(accSettings?.mutedNotificationUserIds, message.senderId)) {
      return false;
    }
    return (pushSubscriptionsByUser.get(uid)?.length || 0) > 0;
  });

  if (uniqueTargets.length === 0) return;

  void (async () => {
    let imagePreviewUrl: string | undefined;
    const imageAtt = Array.isArray(message.attachments)
      ? message.attachments.find((a) => a.kind === 'image' || a.mimeType?.startsWith('image/'))
      : undefined;

    if (imageAtt) {
      if (imageAtt.dataUrl && imageAtt.dataUrl.startsWith('/api/media/')) {
        imagePreviewUrl = imageAtt.dataUrl;
      } else if (imageAtt.dataUrl && imageAtt.dataUrl.startsWith('data:image/')) {
        const tid = imageAtt.codeTransferId || `inline-${message.id}-${imageAtt.id}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 72);
        imagePreviewUrl = await savePushImagePreviewFromDataUrl(tid, imageAtt.dataUrl);
      } else if (imageAtt.codeTransferId && SAFE_TRANSFER_ID_RE.test(imageAtt.codeTransferId)) {
        imagePreviewUrl = await waitForTransferPreviewUrl(imageAtt.codeTransferId, 450);
      }
    }

    const senderProfile = accountsById.get(message.senderId)?.profile || globalDirectory.get(message.senderId);
    const payload = buildPushNotificationPayload({
      message,
      roomCode,
      senderId: message.senderId,
      senderName: senderProfile?.name || message.senderName || 'Contato',
      group,
      imagePreviewUrl,
    });

    await Promise.all(
      uniqueTargets.map((uid) => sendWebPushToUser(uid, payload as unknown as Record<string, unknown>))
    );
  })();
}

function rebuildFollowerCounts(): void {
  followerCountsByUser.clear();
  for (const rel of followRelations) {
    if (rel.status === 'accepted') {
      followerCountsByUser.set(rel.toUserId, (followerCountsByUser.get(rel.toUserId) || 0) + 1);
    }
  }
}

function getFollowerCount(userId: string): number {
  return followerCountsByUser.get(userId) || 0;
}

function enrichProfile(profile: UserProfile): UserProfile {
  const followerCount = getFollowerCount(profile.id);
  const verified = isProfileVerified(profile, followerCount);
  if (profile.followerCount === followerCount && profile.isVerified === verified) {
    return profile;
  }
  return {
    ...profile,
    followerCount,
    isVerified: verified,
  };
}

function ensureStoreLoaded(): void {
  try {
    if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PersistedStore;
      if (parsed.accounts) {
        for (const acc of Object.values(parsed.accounts)) {
          if (acc && acc.userId && acc.profile) {
            accountsById.set(acc.userId, acc);
            globalDirectory.set(acc.profile.id, acc.profile);
          }
        }
      }
      if (Array.isArray(parsed.posts)) {
        for (const post of parsed.posts) {
          if (post && post.id && accountsById.has(post.authorId)) {
            postsById.set(post.id, post);
          }
        }
      }
      if (Array.isArray(parsed.stories)) {
        const now = Date.now();
        for (const st of parsed.stories) {
          if (st && st.id && accountsById.has(st.authorId) && isStoryActive(st, now)) {
            storiesById.set(st.id, st);
          }
        }
      }
      if (Array.isArray(parsed.followRelations)) {
        for (const rel of parsed.followRelations) {
          if (rel && rel.fromUserId && rel.toUserId) {
            followRelations.push(rel);
          }
        }
      }
      rebuildFollowerCounts();
      if (parsed.notificationsByUser) {
        for (const [uid, list] of Object.entries(parsed.notificationsByUser)) {
          if (Array.isArray(list)) {
            notificationsByUser.set(uid, list.slice(0, 100));
          }
        }
      }
      if (parsed.groupsByCode && typeof parsed.groupsByCode === 'object') {
        for (const [rawCode, grp] of Object.entries(parsed.groupsByCode)) {
          const code = normalizeRoomCode(rawCode);
          if (code && grp && grp.roomCode) {
            serverGroups.set(code, { ...grp, roomCode: code });
          }
        }
      }
      if (parsed.messagesByRoom && typeof parsed.messagesByRoom === 'object') {
        for (const [rawCode, list] of Object.entries(parsed.messagesByRoom)) {
          const code = normalizeRoomCode(rawCode);
          if (code && Array.isArray(list)) {
            serverMessagesByRoom.set(code, list);
          }
        }
      }
      if (parsed.deletedMessageIdsByRoom && typeof parsed.deletedMessageIdsByRoom === 'object') {
        for (const [rawCode, ids] of Object.entries(parsed.deletedMessageIdsByRoom)) {
          const code = normalizeRoomCode(rawCode);
          if (code && Array.isArray(ids)) {
            deletedMessageIdsByRoom.set(
              code,
              ids.filter((id): id is string => typeof id === 'string' && Boolean(id)).slice(-250)
            );
          }
        }
      }
      if (parsed.pushSubscriptionsByUser && typeof parsed.pushSubscriptionsByUser === 'object') {
        for (const [uid, list] of Object.entries(parsed.pushSubscriptionsByUser)) {
          if (uid && Array.isArray(list)) {
            const valid = list.filter((s) => isValidPushSubscriptionRecord(s));
            if (valid.length > 0) {
              pushSubscriptionsByUser.set(uid, valid.slice(-8));
            }
          }
        }
      }
      if (parsed.sessions && typeof parsed.sessions === 'object') {
        const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
        for (const [tok, sess] of Object.entries(parsed.sessions)) {
          if (
            tok &&
            sess &&
            typeof sess.userId === 'string' &&
            accountsById.has(sess.userId) &&
            typeof sess.createdAt === 'number' &&
            sess.createdAt > cutoff
          ) {
            sessions.set(tok, sess);
          }
        }
      }
    }
  } catch {
    // start cleanly if store file does not exist or is unreadable
  }
  ensureVapidConfigured();
}

function buildStorePayloadJson(): string {
  const payload: PersistedStore = {
    accounts: Object.fromEntries(accountsById.entries()),
    posts: Array.from(postsById.values()),
    stories: Array.from(storiesById.values()),
    followRelations,
    notificationsByUser: Object.fromEntries(notificationsByUser.entries()),
    groupsByCode: Object.fromEntries(serverGroups.entries()),
    messagesByRoom: Object.fromEntries(serverMessagesByRoom.entries()),
    deletedMessageIdsByRoom: Object.fromEntries(deletedMessageIdsByRoom.entries()),
    pushSubscriptionsByUser: Object.fromEntries(pushSubscriptionsByUser.entries()),
    sessions: Object.fromEntries(sessions.entries()),
  };
  return JSON.stringify(payload);
}

async function flushStoreAsync(): Promise<void> {
  if (isSqlConfigured()) return;
  if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) return;
  if (persistInFlight) {
    persistQueuedAgain = true;
    return;
  }
  persistInFlight = true;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
    }
    const json = buildStorePayloadJson();
    const tmpPath = `${STORE_PATH}.tmp`;
    await fs.promises.writeFile(tmpPath, json, 'utf8');
    await fs.promises.rename(tmpPath, STORE_PATH);
  } catch {
    // ignore disk write issues in ephemeral containers
  } finally {
    persistInFlight = false;
    if (persistQueuedAgain) {
      persistQueuedAgain = false;
      schedulePersistStore();
    }
  }
}

function schedulePersistStore(): void {
  if (isSqlConfigured()) return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void flushStoreAsync();
  }, 100);
}

function persistStore(): void {
  if (isSqlConfigured()) return;
  schedulePersistStore();
}

function flushStoreSync(): void {
  if (isSqlConfigured()) return;
  try {
    if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, buildStorePayloadJson(), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch {
    // ignore
  }
}

function hashPassword(password: string, existingSalt?: string): Promise<{ salt: string; hash: string }> {
  return new Promise((resolve, reject) => {
    const salt = existingSalt || crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) return reject(err);
      resolve({ salt, hash: derived.toString('hex') });
    });
  });
}

async function verifyPassword(password: string, salt: string, storedHex: string): Promise<boolean> {
  try {
    const { hash } = await hashPassword(password, salt);
    const a = Buffer.from(hash, 'hex');
    const b = Buffer.from(storedHex, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function getAllProfilesRecord(): Record<string, UserProfile> {
  const rec: Record<string, UserProfile> = {};
  for (const [id, prof] of globalDirectory.entries()) {
    rec[id] = enrichProfile(prof);
  }
  for (const acc of accountsById.values()) {
    rec[acc.userId] = enrichProfile(acc.profile);
  }
  return rec;
}

function getAllSocketsForUser(targetUserId: string): WebSocket[] {
  const result = new Set<WebSocket>();
  const sockets = userSockets.get(targetUserId);
  if (sockets) {
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) result.add(sock);
    }
  }
  for (const entry of globalMeshPeers.values()) {
    if (entry.peer.userId === targetUserId && entry.ws.readyState === WebSocket.OPEN) {
      result.add(entry.ws);
    }
  }
  return Array.from(result);
}

function getAllConnectedUserIds(): string[] {
  const ids = new Set<string>(userSockets.keys());
  for (const entry of globalMeshPeers.values()) {
    if (entry.peer.userId) ids.add(entry.peer.userId);
  }
  return Array.from(ids);
}

function pushSocialEventToUser(
  targetUserId: string,
  event: Record<string, unknown>,
  excludeWs?: WebSocket
): void {
  const sockets = getAllSocketsForUser(targetUserId);
  if (sockets.length === 0) return;
  const raw = JSON.stringify({
    type: 'social:push',
    eventId: `srv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    event,
  });
  for (const sock of sockets) {
    if (excludeWs && sock === excludeWs) continue;
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(raw);
    }
  }
}

function broadcastSocialToEligibleUsers(
  authorId: string,
  event: Record<string, unknown>,
  excludeUserId?: string
): void {
  const authorAcc = accountsById.get(authorId);
  const authorProfile = authorAcc?.profile || globalDirectory.get(authorId);
  const isPrivate = authorProfile ? Boolean(authorProfile.isPrivate) : false;

  for (const targetUserId of getAllConnectedUserIds()) {
    if (excludeUserId && targetUserId === excludeUserId) continue;
    if (targetUserId === authorId || !isPrivate) {
      pushSocialEventToUser(targetUserId, event);
      continue;
    }
    const isAcceptedFollower = followRelations.some(
      (r) => r.fromUserId === targetUserId && r.toUserId === authorId && r.status === 'accepted'
    );
    if (isAcceptedFollower) {
      pushSocialEventToUser(targetUserId, event);
    }
  }
}

function broadcastProfileUpdate(profile: UserProfile, excludeWs?: WebSocket): void {
  const enriched = enrichProfile(profile);
  const event = { kind: 'profile:update', profile: enriched };
  const sent = new Set<WebSocket>();
  const raw = JSON.stringify({
    type: 'social:push',
    eventId: `srv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    event,
  });
  for (const targetUserId of getAllConnectedUserIds()) {
    for (const sock of getAllSocketsForUser(targetUserId)) {
      if (excludeWs && sock === excludeWs) continue;
      if (sent.has(sock)) continue;
      sent.add(sock);
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(raw);
      }
    }
  }
}

function addAndPushNotification(
  targetUserId: string,
  notif: Omit<NotificationItem, 'id' | 'timestamp' | 'read'>
): NotificationItem | null {
  if (!targetUserId || targetUserId === notif.fromUserId) return null;
  const targetAccount = accountsById.get(targetUserId);
  if (!shouldNotifyFromUser(targetAccount?.settings?.mutedNotificationUserIds, notif.fromUserId)) {
    return null;
  }
  const item: NotificationItem = {
    id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    read: false,
    ...notif,
  };
  const prev = notificationsByUser.get(targetUserId) || [];
  const next = [item, ...prev].slice(0, 100);
  notificationsByUser.set(targetUserId, next);
  syncNotificationsToDb(targetUserId);
  pushSocialEventToUser(targetUserId, { kind: 'social:notification', notification: item });
  return item;
}

function notifyAcceptedFollowersOnNewContent(
  authorProfile: UserProfile,
  type: 'post' | 'story',
  postId?: string,
  text?: string
): void {
  const followerIds = new Set(
    followRelations
      .filter((r) => r.toUserId === authorProfile.id && r.status === 'accepted')
      .map((r) => r.fromUserId)
  );
  for (const followerId of followerIds) {
    addAndPushNotification(followerId, {
      type,
      fromUserId: authorProfile.id,
      fromName: authorProfile.name,
      fromHandle: authorProfile.handle,
      fromAvatar: authorProfile.avatarUrl,
      postId,
      text: text?.slice(0, 80),
    });
  }
}

function notifyMentionedUsers(
  authorProfile: UserProfile,
  text: string,
  postId?: string
): void {
  const handles = extractMentions(text);
  if (handles.length === 0) return;
  const profiles = Object.values(getAllProfilesRecord());
  for (const h of handles) {
    const target = profiles.find((p) => p.handle.toLowerCase() === h);
    if (target && target.id !== authorProfile.id) {
      addAndPushNotification(target.id, {
        type: 'mention',
        fromUserId: authorProfile.id,
        fromName: authorProfile.name,
        fromHandle: authorProfile.handle,
        fromAvatar: authorProfile.avatarUrl,
        postId,
        text: text.slice(0, 80),
      });
    }
  }
}

function userHasAccessToGroup(grp: GroupConfig, userId: string): boolean {
  if (!userId) return false;
  if (grp.creatorId === userId) return true;
  if (
    grp.kind !== 'dm' &&
    Array.isArray(grp.removedMemberIds) &&
    grp.removedMemberIds.includes(userId)
  ) {
    return false;
  }
  if (Array.isArray(grp.dmParticipantIds) && grp.dmParticipantIds.includes(userId)) return true;
  if (Array.isArray(grp.memberIds) && grp.memberIds.includes(userId)) return true;
  if (Array.isArray(grp.adminIds) && grp.adminIds.includes(userId)) return true;
  const liveRoom = rooms.get(grp.roomCode);
  if (liveRoom) {
    for (const entry of liveRoom.peers.values()) {
      if (entry.peer.userId === userId) return true;
    }
  }
  return false;
}

function getChatSyncForUser(userId: string): {
  groups: Record<string, GroupConfig>;
  messagesByRoom: Record<string, ChatMessage[]>;
  deletedMessageIdsByRoom: Record<string, string[]>;
  roomVersions: Record<string, number>;
  profiles: UserProfile[];
} {
  const groups: Record<string, GroupConfig> = {};
  const messagesByRoom: Record<string, ChatMessage[]> = {};
  const deletedIdsMap: Record<string, string[]> = {};
  const roomVersions: Record<string, number> = {};
  const participantIds = new Set<string>();
  const profilesRec = getAllProfilesRecord();

  for (const [code, grp] of serverGroups.entries()) {
    if (!userHasAccessToGroup(grp, userId)) continue;
    groups[code] = grp;
    roomVersions[code] = getRoomVersion(code);
    const msgs = serverMessagesByRoom.get(code);
    if (msgs && msgs.length > 0) {
      messagesByRoom[code] = msgs;
    }
    const delIds = deletedMessageIdsByRoom.get(code);
    if (delIds && delIds.length > 0) {
      deletedIdsMap[code] = delIds;
    }
    for (const uid of grp.dmParticipantIds || []) participantIds.add(uid);
    for (const uid of grp.memberIds || []) participantIds.add(uid);
    if (grp.creatorId) participantIds.add(grp.creatorId);
  }

  // Also include messages if the user is participating in a room without a saved group record yet
  for (const [code, msgs] of serverMessagesByRoom.entries()) {
    if (messagesByRoom[code]) continue;
    if (msgs.some((m) => m.senderId === userId)) {
      messagesByRoom[code] = msgs;
      roomVersions[code] = getRoomVersion(code);
      const delIds = deletedMessageIdsByRoom.get(code);
      if (delIds && delIds.length > 0) {
        deletedIdsMap[code] = delIds;
      }
    }
  }

  const profiles: UserProfile[] = [];
  for (const uid of participantIds) {
    if (profilesRec[uid]) profiles.push(profilesRec[uid]);
  }
  return { groups, messagesByRoom, deletedMessageIdsByRoom: deletedIdsMap, roomVersions, profiles };
}

function isInlineDataUrlServer(url: unknown): boolean {
  return typeof url === 'string' && url.trim().toLowerCase().startsWith('data:');
}

function stripGroupImagesForEcho(group?: GroupConfig | null): GroupConfig | undefined {
  if (!group) return undefined;
  const copy: GroupConfig = { ...group };
  if (isInlineDataUrlServer(copy.avatarUrl)) {
    delete (copy as Partial<GroupConfig>).avatarUrl;
  }
  if (isInlineDataUrlServer(copy.coverUrl)) {
    delete (copy as Partial<GroupConfig>).coverUrl;
  }
  if (copy.customWallpaper && isInlineDataUrlServer(copy.customWallpaper.image)) {
    delete (copy as Partial<GroupConfig>).customWallpaper;
  }
  return copy;
}

function stripEventMediaForEcho(evKind: string, event: Record<string, unknown>): Record<string, unknown> {
  if (evKind !== 'chat:message' || !event.message || typeof event.message !== 'object') {
    return event;
  }
  const msg = event.message as ChatMessage;
  if (!isInlineDataUrlServer(msg.senderAvatar)) {
    return event;
  }
  return {
    ...event,
    message: { ...msg, senderAvatar: '' },
  };
}

function sendChatSyncToSocket(ws: WebSocket, userId: string): void {
  if (ws.readyState !== WebSocket.OPEN || !userId) return;
  const sync = getChatSyncForUser(userId);
  ws.send(
    JSON.stringify({
      type: 'chat:sync',
      groups: sync.groups,
      messagesByRoom: sync.messagesByRoom,
      deletedMessageIdsByRoom: sync.deletedMessageIdsByRoom,
      roomVersions: sync.roomVersions,
      profiles: sync.profiles,
    })
  );
}

function isSafeServerGroupImageUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 3_500_000) return false;
  if (/^\/api\/media\/[a-zA-Z0-9._-]+$/.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  if (/^https?:\/\/[^\s<>"']+$/i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }
  return false;
}

function sanitizeServerGroupCustomWallpaper(raw: unknown): GroupConfig['customWallpaper'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const type = obj.type === 'color' || obj.type === 'image' ? obj.type : 'preset';
  const safeImage =
    type === 'image' && isSafeServerGroupImageUrl(obj.image) && String(obj.image || '').trim()
      ? String(obj.image).trim()
      : undefined;
  if (type === 'image' && !safeImage) {
    return { type: 'preset', presetId: 'default', pattern: 'none', dim: 0, blur: 0, fit: 'cover' };
  }
  const safeColor =
    typeof obj.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(obj.color.trim())
      ? obj.color.trim()
      : undefined;
  const safePattern =
    obj.pattern === 'dots' || obj.pattern === 'grid' || obj.pattern === 'diagonal'
      ? obj.pattern
      : 'none';
  const safeFit = obj.fit === 'contain' || obj.fit === 'tile' ? obj.fit : 'cover';
  const dim =
    typeof obj.dim === 'number' && Number.isFinite(obj.dim)
      ? Math.max(0, Math.min(75, Math.round(obj.dim)))
      : 0;
  const blur =
    typeof obj.blur === 'number' && Number.isFinite(obj.blur)
      ? Math.max(0, Math.min(24, Math.round(obj.blur)))
      : 0;
  return {
    type,
    presetId: typeof obj.presetId === 'string' ? obj.presetId.slice(0, 40) : 'default',
    color: safeColor,
    image: safeImage,
    pattern: safePattern,
    dim,
    blur,
    fit: safeFit,
  };
}

function sanitizeServerGroupTags(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().replace(/\s+/g, ' ').slice(0, 20);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 6) break;
  }
  return out;
}

function upsertServerGroup(
  roomCode: string,
  incoming: Partial<GroupConfig>,
  actorUserId?: string | null
): GroupConfig {
  const code = normalizeRoomCode(roomCode);
  const existing = serverGroups.get(code);
  const isDm =
    incoming.kind === 'dm' || existing?.kind === 'dm' || isPrivateDmRoom(code);

  const dmParticipants = Array.from(
    new Set([
      ...(existing?.dmParticipantIds || []),
      ...(incoming.dmParticipantIds || []),
    ])
  )
    .filter(Boolean)
    .slice(0, 2);

  if (isDm) {
    const memberSet = new Set<string>([
      ...(existing?.memberIds || []),
      ...(incoming.memberIds || []),
      ...dmParticipants,
    ]);
    if (actorUserId && (dmParticipants.length < 2 || dmParticipants.includes(actorUserId))) {
      memberSet.add(actorUserId);
    }
    const nextDm: GroupConfig = {
      roomCode: code,
      kind: 'dm',
      dmParticipantIds: dmParticipants,
      name: incoming.name ?? existing?.name ?? `Conversa`,
      description: incoming.description ?? existing?.description ?? 'Conversa privada 1-a-1.',
      avatarUrl:
        incoming.avatarUrl !== undefined && isSafeServerGroupImageUrl(incoming.avatarUrl)
          ? incoming.avatarUrl
          : existing?.avatarUrl ?? '',
      creatorId: existing?.creatorId || incoming.creatorId || actorUserId || '',
      memberIds: Array.from(memberSet),
      hostPeerId: incoming.hostPeerId ?? existing?.hostPeerId ?? '',
      accentColor: incoming.accentColor ?? existing?.accentColor ?? 'emerald',
      wallpaper: incoming.wallpaper ?? existing?.wallpaper ?? 'minimal',
      customWallpaper:
        incoming.customWallpaper !== undefined
          ? sanitizeServerGroupCustomWallpaper(incoming.customWallpaper)
          : existing?.customWallpaper,
      allowMedia: incoming.allowMedia ?? existing?.allowMedia ?? true,
      allowCalls: incoming.allowCalls ?? existing?.allowCalls ?? true,
      requireApproval: incoming.requireApproval ?? existing?.requireApproval ?? false,
      disappearSec: incoming.disappearSec ?? existing?.disappearSec,
      createdAt: existing?.createdAt ?? incoming.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };
    serverGroups.set(code, nextDm);
    return nextDm;
  }

  // Group role checks on existing groups with a known creator
  const existingCreatorId = existing?.creatorId || '';
  const hasAuthoritativeGroup = Boolean(existing && existingCreatorId);
  const existingAdmins = new Set<string>([
    ...(existingCreatorId ? [existingCreatorId] : []),
    ...(existing?.adminIds || []),
  ]);
  const actorIsCreator = !hasAuthoritativeGroup || (actorUserId ? actorUserId === existingCreatorId : false);
  const actorIsAdmin = !hasAuthoritativeGroup || (actorUserId ? existingAdmins.has(actorUserId) : false);
  const actorCanEditInfo = actorIsAdmin || existing?.onlyAdminsEditInfo === false;
  const actorCanAddMembers = actorIsAdmin || existing?.onlyAdminsAddMembers !== true;

  const existingRemoved = new Set<string>(existing?.removedMemberIds || []);
  const nextRemovedSet = new Set<string>(existingRemoved);
  if (actorIsAdmin && Array.isArray(incoming.removedMemberIds)) {
    nextRemovedSet.clear();
    for (const id of incoming.removedMemberIds) {
      if (typeof id === 'string' && id && id !== existingCreatorId) {
        nextRemovedSet.add(id);
      }
    }
  }

  const memberSet = new Set<string>(existing?.memberIds || []);
  if (existingCreatorId) memberSet.add(existingCreatorId);

  if (actorIsAdmin && Array.isArray(incoming.memberIds)) {
    for (const id of incoming.memberIds) {
      if (typeof id === 'string' && id && !nextRemovedSet.has(id)) {
        memberSet.add(id);
      }
    }
    // Admins can explicitly remove members by omitting them from memberIds when removedMemberIds is supplied
    if (Array.isArray(incoming.removedMemberIds)) {
      for (const kicked of nextRemovedSet) {
        memberSet.delete(kicked);
      }
    }
  } else if (actorCanAddMembers && Array.isArray(incoming.memberIds)) {
    const cap = Number(existing?.maxMembers || 0);
    for (const id of incoming.memberIds) {
      if (typeof id !== 'string' || !id || nextRemovedSet.has(id)) continue;
      if (cap > 0 && memberSet.size >= cap && !memberSet.has(id)) continue;
      memberSet.add(id);
    }
  }

  // Allow non-kicked actor to join via room code if invite is not locked and cap not reached
  if (actorUserId && !nextRemovedSet.has(actorUserId)) {
    const alreadyMember = memberSet.has(actorUserId);
    const cap = Number(existing?.maxMembers || 0);
    const canJoin =
      !hasAuthoritativeGroup ||
      alreadyMember ||
      (!existing?.inviteLocked && (cap <= 0 || memberSet.size < cap));
    if (canJoin) {
      memberSet.add(actorUserId);
    }
  }

  // Creator ownership transfer (creator only)
  let nextCreatorId = existingCreatorId || incoming.creatorId || actorUserId || '';
  if (
    hasAuthoritativeGroup &&
    actorIsCreator &&
    typeof incoming.creatorId === 'string' &&
    incoming.creatorId &&
    memberSet.has(incoming.creatorId)
  ) {
    nextCreatorId = incoming.creatorId;
  }
  if (nextCreatorId) {
    memberSet.add(nextCreatorId);
    nextRemovedSet.delete(nextCreatorId);
  }

  // Admin promotion/demotion (creator only on existing group)
  let nextAdminIds: string[];
  if (actorIsCreator && Array.isArray(incoming.adminIds)) {
    const set = new Set<string>(
      incoming.adminIds.filter((id): id is string => typeof id === 'string' && Boolean(id) && !nextRemovedSet.has(id))
    );
    if (nextCreatorId) set.add(nextCreatorId);
    for (const id of set) memberSet.add(id);
    nextAdminIds = Array.from(set);
  } else {
    const set = new Set<string>(
      (existing?.adminIds || incoming.adminIds || []).filter(
        (id): id is string => typeof id === 'string' && Boolean(id) && !nextRemovedSet.has(id)
      )
    );
    if (nextCreatorId) set.add(nextCreatorId);
    nextAdminIds = Array.from(set);
  }

  const nextName =
    actorCanEditInfo && typeof incoming.name === 'string' && incoming.name.trim()
      ? incoming.name.trim().slice(0, 64)
      : existing?.name ?? `Grupo ${code}`;
  const nextDescription =
    actorCanEditInfo && typeof incoming.description === 'string'
      ? incoming.description.trim().slice(0, 280)
      : existing?.description ?? 'Conversa em grupo conectada em tempo real.';
  const nextRules =
    actorCanEditInfo && typeof incoming.rules === 'string'
      ? incoming.rules.trim().slice(0, 1000)
      : existing?.rules;
  const nextPinnedAnnouncement =
    actorIsAdmin && incoming.pinnedAnnouncement !== undefined
      ? String(incoming.pinnedAnnouncement || '').trim().slice(0, 240)
      : existing?.pinnedAnnouncement;
  const nextThemeEmoji =
    actorCanEditInfo && typeof incoming.themeEmoji === 'string'
      ? incoming.themeEmoji.slice(0, 8)
      : existing?.themeEmoji;
  const nextAvatarUrl =
    actorCanEditInfo && incoming.avatarUrl !== undefined && isSafeServerGroupImageUrl(incoming.avatarUrl)
      ? incoming.avatarUrl.trim()
      : existing?.avatarUrl ?? '';
  const nextCoverUrl =
    actorCanEditInfo && incoming.coverUrl !== undefined && isSafeServerGroupImageUrl(incoming.coverUrl)
      ? incoming.coverUrl.trim()
      : existing?.coverUrl ?? '';
  const nextCoverPreset =
    actorCanEditInfo && typeof incoming.coverPreset === 'string'
      ? incoming.coverPreset.slice(0, 40)
      : existing?.coverPreset;
  const nextTags =
    actorCanEditInfo && incoming.tags !== undefined
      ? sanitizeServerGroupTags(incoming.tags)
      : existing?.tags;
  const nextCustomWallpaper =
    actorCanEditInfo && incoming.customWallpaper !== undefined
      ? sanitizeServerGroupCustomWallpaper(incoming.customWallpaper)
      : existing?.customWallpaper;

  const allowedSlowModes = new Set([0, 5, 15, 30, 60, 300]);
  const incomingSlow = Number(incoming.slowModeSec);
  const nextSlowModeSec =
    actorIsAdmin && Number.isFinite(incomingSlow) && allowedSlowModes.has(incomingSlow)
      ? incomingSlow
      : existing?.slowModeSec ?? 0;

  const incomingMax = Number(incoming.maxMembers);
  const nextMaxMembers =
    actorIsAdmin && Number.isFinite(incomingMax) && incomingMax >= 0 && incomingMax <= 1000
      ? Math.round(incomingMax)
      : existing?.maxMembers ?? 0;

  const nextNicknames = (() => {
    if (!actorIsAdmin || !incoming.memberNicknames || typeof incoming.memberNicknames !== 'object') {
      return existing?.memberNicknames;
    }
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(incoming.memberNicknames)) {
      if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
        clean[k] = v.trim().slice(0, 32);
      }
    }
    return clean;
  })();

  const next: GroupConfig = {
    roomCode: code,
    kind: 'group',
    name: nextName,
    description: nextDescription,
    rules: nextRules,
    pinnedAnnouncement: nextPinnedAnnouncement,
    themeEmoji: nextThemeEmoji,
    avatarUrl: nextAvatarUrl,
    coverUrl: nextCoverUrl,
    coverPreset: nextCoverPreset,
    creatorId: nextCreatorId,
    adminIds: nextAdminIds,
    memberIds: Array.from(memberSet),
    removedMemberIds: Array.from(nextRemovedSet),
    adminOnly: actorIsAdmin ? incoming.adminOnly ?? existing?.adminOnly : existing?.adminOnly,
    onlyAdminsEditInfo: actorIsAdmin
      ? incoming.onlyAdminsEditInfo ?? existing?.onlyAdminsEditInfo ?? true
      : existing?.onlyAdminsEditInfo ?? true,
    onlyAdminsAddMembers: actorIsAdmin
      ? incoming.onlyAdminsAddMembers ?? existing?.onlyAdminsAddMembers ?? false
      : existing?.onlyAdminsAddMembers ?? false,
    inviteLocked: actorIsAdmin
      ? incoming.inviteLocked ?? existing?.inviteLocked ?? false
      : existing?.inviteLocked ?? false,
    slowModeSec: nextSlowModeSec,
    maxMembers: nextMaxMembers,
    tags: nextTags,
    disappearSec: actorIsAdmin ? incoming.disappearSec ?? existing?.disappearSec : existing?.disappearSec,
    memberNicknames: nextNicknames,
    hostPeerId: incoming.hostPeerId ?? existing?.hostPeerId ?? '',
    accentColor: actorCanEditInfo ? incoming.accentColor ?? existing?.accentColor ?? 'emerald' : existing?.accentColor ?? 'emerald',
    wallpaper: actorCanEditInfo ? incoming.wallpaper ?? existing?.wallpaper ?? 'minimal' : existing?.wallpaper ?? 'minimal',
    customWallpaper: nextCustomWallpaper,
    allowMedia: actorIsAdmin ? incoming.allowMedia ?? existing?.allowMedia ?? true : existing?.allowMedia ?? true,
    allowCalls: actorIsAdmin ? incoming.allowCalls ?? existing?.allowCalls ?? true : existing?.allowCalls ?? true,
    requireApproval: actorIsAdmin ? incoming.requireApproval ?? existing?.requireApproval ?? false : existing?.requireApproval ?? false,
    createdAt: existing?.createdAt ?? incoming.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  };

  serverGroups.set(code, next);
  return next;
}

function sanitizeAccountForClient(acc: StoredAccount) {
  const now = Date.now();
  const profilesRec = getAllProfilesRecord();
  const allPosts = Array.from(postsById.values());
  const visiblePosts = getVisibleFeedPosts(acc.userId, allPosts, profilesRec, followRelations, now);
  const activeStories = Array.from(storiesById.values())
    .filter((s) => {
      if (!isStoryActive(s, now)) return false;
      const author = profilesRec[s.authorId];
      if (!author) return s.authorId === acc.userId;
      return canViewPrivateProfileContent(acc.userId, author, followRelations);
    })
    .sort((a, b) => b.timestamp - a.timestamp);
  const myFollows = followRelations.filter(
    (r) => r.fromUserId === acc.userId || r.toUserId === acc.userId
  );
  const myNotifications = notificationsByUser.get(acc.userId) || [];
  const chatSync = getChatSyncForUser(acc.userId);

  return {
    profile: enrichProfile(acc.profile),
    profiles: Object.values(profilesRec),
    stickers: acc.stickers || [],
    likedPostIds: acc.likedPostIds || [],
    settings: acc.settings || {},
    posts: visiblePosts,
    stories: activeStories,
    followRelations: myFollows,
    notifications: myNotifications,
    groups: chatSync.groups,
    messagesByRoom: chatSync.messagesByRoom,
  };
}

const SESSION_COOKIE_NAME = 'pappo_session';
const SESSION_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days

function parseRequestCookies(req: express.Request): Record<string, string> {
  const raw = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isSafeCookieMutation(req: express.Request): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with'] === 'PappoNuvem') return true;
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

function setPersistentSessionCookie(res: express.Response, req: express.Request, token: string): void {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').toLowerCase();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  const isLocalHttp =
    proto === 'http' && (host.startsWith('localhost') || host.startsWith('127.0.0.1'));
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_COOKIE_MAX_AGE_SEC}`,
  ];
  if (!isLocalHttp) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearPersistentSessionCookie(res: express.Response, req: express.Request): void {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').toLowerCase();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  const isLocalHttp =
    proto === 'http' && (host.startsWith('localhost') || host.startsWith('127.0.0.1'));
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (!isLocalHttp) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseRequestCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (!cookieToken) return null;
  if (!isSafeCookieMutation(req)) return null;
  return cookieToken;
}

function getOrCreateRoom(roomCode: string): RoomState {
  const normalized = normalizeRoomCode(roomCode);
  let room = rooms.get(normalized);
  if (!room) {
    room = {
      roomCode: normalized,
      hostPeerId: null,
      peers: new Map(),
      createdAt: Date.now(),
    };
    rooms.set(normalized, room);
  }
  return room;
}

function getSerializedPeers(room: RoomState): PeerNode[] {
  const list = Array.from(room.peers.values()).map((entry) => entry.peer);
  if (room.hostPeerId) {
    return applyHostElection(list, room.hostPeerId);
  }
  return list;
}

function broadcastToRoom(
  room: RoomState,
  payload: Record<string, unknown>,
  excludePeerId?: string
): void {
  const raw = JSON.stringify(payload);
  for (const [peerId, entry] of room.peers.entries()) {
    if (excludePeerId && peerId === excludePeerId) continue;
    if (entry.ws.readyState === WebSocket.OPEN) {
      entry.ws.send(raw);
    }
  }
}

function sendToPeer(room: RoomState, targetPeerId: string, payload: Record<string, unknown>): void {
  const entry = room.peers.get(targetPeerId);
  if (entry && entry.ws.readyState === WebSocket.OPEN) {
    entry.ws.send(JSON.stringify(payload));
  }
}

function getSerializedGlobalPeers(): PeerNode[] {
  const list = Array.from(globalMeshPeers.values()).map((entry) => entry.peer);
  if (globalHostPeerId) {
    return applyHostElection(list, globalHostPeerId);
  }
  return list;
}

function broadcastGlobalMesh(payload: Record<string, unknown>, excludePeerId?: string): void {
  const raw = JSON.stringify(payload);
  for (const [peerId, entry] of globalMeshPeers.entries()) {
    if (excludePeerId && peerId === excludePeerId) continue;
    if (entry.ws.readyState === WebSocket.OPEN) {
      entry.ws.send(raw);
    }
  }
}

function maybePromoteGlobalBestHost(): void {
  if (globalMeshPeers.size < 2 || !globalHostPeerId) return;
  const currentHost = globalMeshPeers.get(globalHostPeerId)?.peer;
  const allPeers = Array.from(globalMeshPeers.values()).map((e) => e.peer);
  const challenger = shouldPromoteBetterHost(currentHost, allPeers);
  if (!challenger) return;

  const previousName = currentHost?.name ?? 'Anfitrião anterior';
  globalHostPeerId = challenger.peerId;
  const updatedPeers = getSerializedGlobalPeers();
  for (const p of updatedPeers) {
    const entry = globalMeshPeers.get(p.peerId);
    if (entry) entry.peer = p;
  }
  broadcastGlobalMesh({
    type: 'global:host-migrated',
    previousHostPeerId: currentHost?.peerId ?? null,
    previousHostName: previousName,
    newHostPeerId: globalHostPeerId,
    newHostName: challenger.name,
    peers: updatedPeers,
    timestamp: Date.now(),
  });
}

function maybePromoteRoomBestHost(room: RoomState): void {
  if (!shouldAutoPromoteRoomHost(room.roomCode)) return;
  if (room.peers.size < 2 || !room.hostPeerId) return;
  const currentHost = room.peers.get(room.hostPeerId)?.peer;
  const allPeers = Array.from(room.peers.values()).map((e) => e.peer);
  const challenger = shouldPromoteBetterHost(currentHost, allPeers);
  if (!challenger) return;

  const previousHostPeerId = currentHost?.peerId ?? null;
  const previousName = currentHost?.name ?? 'Anfitrião anterior';
  room.hostPeerId = challenger.peerId;
  const updatedPeers = getSerializedPeers(room);
  for (const p of updatedPeers) {
    const entry = room.peers.get(p.peerId);
    if (entry) entry.peer = p;
  }
  broadcastToRoom(room, {
    type: 'host:migrated',
    roomCode: room.roomCode,
    previousHostPeerId,
    previousHostName: previousName,
    newHostPeerId: room.hostPeerId,
    newHostName: challenger.name,
    peers: updatedPeers,
    timestamp: Date.now(),
  });
}

function handleGlobalPeerLeave(peerId: string): void {
  const leavingEntry = globalMeshPeers.get(peerId);
  if (!leavingEntry) return;
  const wasHost = globalHostPeerId === peerId;
  globalMeshPeers.delete(peerId);

  if (globalMeshPeers.size === 0) {
    globalHostPeerId = null;
    return;
  }

  if (wasHost) {
    const remainingPeers = Array.from(globalMeshPeers.values()).map((e) => e.peer);
    const nextHost = electNextHost(remainingPeers, peerId);
    globalHostPeerId = nextHost ? nextHost.peerId : null;
    const updatedPeers = getSerializedGlobalPeers();
    for (const p of updatedPeers) {
      const entry = globalMeshPeers.get(p.peerId);
      if (entry) entry.peer = p;
    }
    broadcastGlobalMesh({
      type: 'global:host-migrated',
      previousHostPeerId: peerId,
      previousHostName: leavingEntry.peer.name ?? 'Anfitrião anterior',
      newHostPeerId: globalHostPeerId,
      newHostName: nextHost?.name ?? 'Novo dispositivo',
      peers: updatedPeers,
      timestamp: Date.now(),
    });
  } else {
    broadcastGlobalMesh({
      type: 'global:peers',
      hostPeerId: globalHostPeerId,
      peers: getSerializedGlobalPeers(),
    });
  }
}

function handlePeerLeave(roomCode: string, peerId: string): void {
  const room = rooms.get(roomCode);
  if (!room) return;

  const wasHost = room.hostPeerId === peerId;
  const leavingEntry = room.peers.get(peerId);
  room.peers.delete(peerId);

  if (room.peers.size === 0) {
    rooms.delete(roomCode);
    return;
  }

  if (wasHost) {
    const remainingPeers = Array.from(room.peers.values()).map((e) => e.peer);
    const nextHost = electNextHost(remainingPeers, peerId);
    room.hostPeerId = nextHost ? nextHost.peerId : null;
    const updatedPeers = getSerializedPeers(room);
    for (const p of updatedPeers) {
      const entry = room.peers.get(p.peerId);
      if (entry) entry.peer = p;
    }

    broadcastToRoom(room, {
      type: 'host:migrated',
      roomCode,
      previousHostPeerId: peerId,
      previousHostName: leavingEntry?.peer.name ?? 'Anfitrião anterior',
      newHostPeerId: room.hostPeerId,
      newHostName: nextHost?.name ?? 'Novo dispositivo',
      peers: updatedPeers,
      timestamp: Date.now(),
    });
  } else {
    broadcastToRoom(room, {
      type: 'peers:update',
      roomCode,
      hostPeerId: room.hostPeerId,
      peers: getSerializedPeers(room),
    });
  }
}

async function startServer() {
  ensureStoreLoaded();
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const app = express();

  app.use('/api', (req, _res, next) => {
    if (req.path === '/health') return next();
    void ensureCloudSqlHydrated().then(
      () => next(),
      () => next()
    );
  });

  const MIME_TO_EXT: Record<string, string> = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'video/ogg': 'ogv',
    'video/x-m4v': 'mp4',
    'video/x-matroska': 'webm',
    'video/3gpp': '3gp',
    'video/x-msvideo': 'avi',
    'video/mpeg': 'mpeg',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/pjpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/heic': 'heic',
    'image/heif': 'heif',
    'image/avif': 'avif',
    'image/bmp': 'bmp',
    'image/tiff': 'tiff',
    'image/svg+xml': 'svg',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/webm': 'weba',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/aac': 'aac',
    'audio/flac': 'flac',
    'application/pdf': 'pdf',
    'text/plain': 'txt',
    'text/csv': 'csv',
    'text/markdown': 'md',
    'application/json': 'json',
    'application/zip': 'zip',
    'application/x-zip-compressed': 'zip',
    'application/msword': 'doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.ms-excel': 'xls',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
    'application/vnd.ms-powerpoint': 'ppt',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  };
  const EXT_TO_MIME: Record<string, string> = {
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    ogv: 'video/ogg',
    m4v: 'video/mp4',
    mkv: 'video/webm',
    '3gp': 'video/3gpp',
    avi: 'video/x-msvideo',
    mpeg: 'video/mpeg',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    heic: 'image/heic',
    heif: 'image/heif',
    avif: 'image/avif',
    bmp: 'image/bmp',
    tiff: 'image/tiff',
    svg: 'image/svg+xml',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    weba: 'audio/webm',
    ogg: 'audio/ogg',
    wav: 'audio/wav',
    aac: 'audio/aac',
    flac: 'audio/flac',
    pdf: 'application/pdf',
    txt: 'text/plain; charset=utf-8',
    csv: 'text/csv; charset=utf-8',
    md: 'text/markdown; charset=utf-8',
    json: 'application/json; charset=utf-8',
    zip: 'application/zip',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  };

  app.post(
    '/api/media/upload',
    express.raw({
      type: () => true,
      limit: '120mb',
    }),
    async (req, res) => {
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        res.status(400).json({ ok: false, error: 'Arquivo de mídia vazio ou inválido.' });
        return;
      }
      const rawMime = String(req.headers['x-file-type'] || req.headers['content-type'] || 'application/octet-stream')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const rawNameHeader = String(req.headers['x-file-name'] || 'media');
      let rawName = rawNameHeader;
      try {
        rawName = decodeURIComponent(rawNameHeader);
      } catch {
        rawName = rawNameHeader;
      }
      const rawKindHint = String(req.headers['x-media-kind'] || '').trim().toLowerCase();
      const nameExtMatch = rawName.trim().toLowerCase().match(/\.([a-z0-9]{2,5})$/);
      const extFromName = nameExtMatch && EXT_TO_MIME[nameExtMatch[1]] ? nameExtMatch[1] : '';
      const ext =
        MIME_TO_EXT[rawMime] ||
        extFromName ||
        (rawKindHint === 'image' ? 'jpg' : rawKindHint === 'video' ? 'mp4' : rawKindHint === 'audio' ? 'webm' : 'bin');
      const resolvedMime =
        EXT_TO_MIME[ext] ||
        (rawMime && rawMime !== 'application/octet-stream'
          ? rawMime
          : rawKindHint === 'image'
          ? 'image/jpeg'
          : rawKindHint === 'video'
          ? 'video/mp4'
          : 'application/octet-stream');
      const preserveHeader = String(req.headers['x-preserve-filename'] || '').trim();
      const safePreserve =
        /^m-[a-z0-9]{4,16}-[a-f0-9]{6,16}\.[a-z0-9]{2,5}$/i.test(preserveHeader)
          ? preserveHeader
          : '';
      const fileId =
        safePreserve ||
        `m-${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
      const targetPath = path.join(UPLOADS_DIR, fileId);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ ok: false, error: 'Nome de arquivo inválido.' });
        return;
      }
      try {
        await fs.promises.writeFile(targetPath, buf);
        res.status(201).json({
          ok: true,
          url: `/api/media/${fileId}`,
          mimeType: resolvedMime,
          size: buf.length,
        });
      } catch {
        res.status(500).json({ ok: false, error: 'Falha ao salvar mídia no servidor.' });
      }
    }
  );

  app.get('/api/media/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      res.status(400).end();
      return;
    }
    const fullPath = path.join(UPLOADS_DIR, filename);
    if (!fullPath.startsWith(UPLOADS_DIR) || !fs.existsSync(fullPath)) {
      res.status(404).end();
      return;
    }
    const stat = fs.statSync(fullPath);
    const total = stat.size;
    const ext = filename.split('.').pop()?.toLowerCase() || '';
    const contentType = EXT_TO_MIME[ext] || 'application/octet-stream';
    const range = req.headers.range;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=31536000');
    res.setHeader('Content-Type', contentType);

    const wantDownload = req.query.download === '1' || req.query.download === 'true';
    const rawDispName = typeof req.query.name === 'string' ? req.query.name : filename;
    const safeDispName =
      rawDispName
        .replace(/["\\\r\n/]/g, '_')
        .trim()
        .slice(0, 140) || filename;
    if (wantDownload) {
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeDispName}"; filename*=UTF-8''${encodeURIComponent(safeDispName)}`
      );
    } else if (ext === 'pdf') {
      res.setHeader('Content-Disposition', `inline; filename="${safeDispName}"`);
    }

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = Math.max(0, parseInt(parts[0], 10) || 0);
      const end = parts[1] ? Math.min(total - 1, parseInt(parts[1], 10)) : total - 1;
      if (start >= total || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', chunkSize);
      fs.createReadStream(fullPath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', total);
    fs.createReadStream(fullPath).pipe(res);
  });

  app.use(express.json({ limit: '45mb' }));

  app.post('/api/auth/firebase-sync', requireAuth, async (req: AuthRequest, res) => {
    const uid = req.user?.uid;
    const email = req.user?.email;
    if (!uid || !email) {
      res.status(400).json({ error: 'Token Firebase inválido: uid e email são obrigatórios.' });
      return;
    }
    try {
      await ensureCloudSqlHydrated();
      const firebaseUser = await getOrCreateFirebaseUser({
        uid,
        email,
        displayName: typeof req.user?.name === 'string' ? req.user.name : null,
        photoUrl: typeof req.user?.picture === 'string' ? req.user.picture : null,
      });
      const linked = await findAccountByFirebaseUid(uid);
      res.json({
        ok: true,
        firebaseUser,
        linkedUserId: linked?.userId ?? null,
      });
    } catch (error) {
      console.error('Error syncing Firebase user:', error);
      res.status(500).json({ error: 'Database query failed. Please try again later.' });
    }
  });

  app.get('/api/auth/firebase-me', requireAuth, (req: AuthRequest, res) => {
    res.json({
      ok: true,
      uid: req.user?.uid ?? null,
      email: req.user?.email ?? null,
      name: typeof req.user?.name === 'string' ? req.user.name : null,
    });
  });

  registerCloudRoutes(app, {
    cloudDir: path.resolve(DATA_DIR, 'cloud'),
    getAuthenticatedUserId: (req) => {
      const token = extractBearerToken(req as express.Request);
      return getSessionByToken(token)?.userId ?? null;
    },
    getAllProfiles: () => Object.values(getAllProfilesRecord()),
    getProfileById: (uid) => {
      const acc = accountsById.get(uid);
      if (acc?.profile) return enrichProfile(acc.profile);
      const dir = globalDirectory.get(uid);
      return dir ? enrichProfile(dir) : undefined;
    },
    notifyUserUpdated: (uid) => {
      pushSocialEventToUser(uid, { kind: 'cloud:updated', timestamp: Date.now() });
    },
  });

  app.get('/api/media-code/:transferId', async (req, res) => {
    const transferId = String(req.params.transferId || '').trim();
    const filePath = getSafeMediaPath(transferId);
    if (!filePath) {
      res.status(400).json({ ok: false, error: 'Identificador de arquivo inválido.' });
      return;
    }
    const cached = mediaCodeCache.get(transferId);
    if (cached) {
      res.json({ ok: true, transferId, code: cached });
      return;
    }
    try {
      const diskCode = await fs.promises.readFile(filePath, 'utf8');
      mediaCodeCache.set(transferId, diskCode);
      res.json({ ok: true, transferId, code: diskCode });
    } catch {
      res.status(404).json({ ok: false, error: 'Arquivo não encontrado no servidor.' });
    }
  });

  app.post('/api/media-code/:transferId', (req, res) => {
    const transferId = String(req.params.transferId || '').trim();
    if (!SAFE_TRANSFER_ID_RE.test(transferId)) {
      res.status(400).json({ ok: false, error: 'Identificador de arquivo inválido.' });
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!code || !code.startsWith('PAPPO-CODE-V1|') || code.length > 48 * 1024 * 1024) {
      res.status(400).json({ ok: false, error: 'Pacote de código inválido.' });
      return;
    }
    cacheMediaCodePacket(transferId, code);
    res.status(201).json({ ok: true, transferId });
  });

  // Serves sender's real avatar directly (no 302 redirect for fallback) so iOS Safari 16.4+
  // and Android Chrome OS push notifications always display the sender's photo reliably.
  app.get('/api/avatar/:userId', (req, res) => {
    const userId = String(req.params.userId || '').trim();
    const profile = accountsById.get(userId)?.profile || globalDirectory.get(userId);
    const rawAvatar = typeof profile?.avatarUrl === 'string' ? profile.avatarUrl.trim() : '';
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=300');
    if (rawAvatar.startsWith('data:image/')) {
      const parsed = parseSafeImageDataUrl(rawAvatar, 3 * 1024 * 1024);
      if (parsed) {
        res.setHeader('Content-Type', parsed.mimeType);
        res.end(parsed.bytes);
        return;
      }
    } else if (rawAvatar.startsWith('/api/media/') || /^https?:\/\//i.test(rawAvatar)) {
      res.redirect(302, rawAvatar);
      return;
    }
    const publicIcon = path.resolve(process.cwd(), 'public', 'pwa-192x192.png');
    const distIcon = path.resolve(process.cwd(), 'dist', 'pwa-192x192.png');
    const targetIcon = fs.existsSync(publicIcon) ? publicIcon : fs.existsSync(distIcon) ? distIcon : '';
    if (targetIcon) {
      res.setHeader('Content-Type', 'image/png');
      res.sendFile(targetIcon);
      return;
    }
    res.status(404).end();
  });

  app.get('/api/push/public-key', (_req, res) => {
    res.json({
      ok: webPushConfigured,
      publicKey: vapidPublicKey || '',
    });
  });

  app.post('/api/push/subscribe', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    const sub = req.body?.subscription;
    if (!isValidPushSubscriptionRecord(sub)) {
      res.status(400).json({ ok: false, error: 'Assinatura de notificação inválida.' });
      return;
    }
    const list = (pushSubscriptionsByUser.get(session.userId) || []).filter(
      (item) => item.endpoint !== sub.endpoint
    );
    list.push({
      endpoint: sub.endpoint,
      keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
      updatedAt: Date.now(),
    });
    pushSubscriptionsByUser.set(session.userId, list.slice(-8));
    syncPushSubscriptionsToDb(session.userId);
    persistStore();
    res.json({ ok: true, count: pushSubscriptionsByUser.get(session.userId)?.length || 0 });
  });

  app.post('/api/push/unsubscribe', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
    if (endpoint) {
      const remaining = (pushSubscriptionsByUser.get(session.userId) || []).filter(
        (item) => item.endpoint !== endpoint
      );
      if (remaining.length > 0) pushSubscriptionsByUser.set(session.userId, remaining);
      else pushSubscriptionsByUser.delete(session.userId);
      syncPushSubscriptionsToDb(session.userId);
      persistStore();
    }
    res.json({ ok: true });
  });

  app.post('/api/push/test', async (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    const me = accountsById.get(session.userId)?.profile || globalDirectory.get(session.userId);
    const payload = buildPushNotificationPayload({
      message: {
        id: `test-${Date.now()}`,
        text: 'Notificações ativadas — suas mensagens aparecerão aqui mesmo fora do app.',
        timestamp: Date.now(),
      },
      roomCode: 'PAPPO-GERAL',
      senderId: session.userId,
      senderName: me?.name || 'Pappo®',
      group: null,
    });
    const sent = await sendWebPushToUser(
      session.userId,
      payload as unknown as Record<string, unknown>
    );
    res.json({ ok: true, sent });
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      activeRooms: rooms.size,
      directoryCount: globalDirectory.size,
      registeredAccounts: accountsById.size,
      timestamp: Date.now(),
    });
  });

  // SSRF-safe link metadata preview endpoint
  app.get('/api/link-preview', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const normalized = normalizeExternalUrl(rawUrl);
    if (!normalized) {
      res.status(400).json({ ok: false, error: 'URL externa inválida.' });
      return;
    }

    const verifyPublicHost = async (candidateUrl: string): Promise<'ok' | 'blocked' | 'offline'> => {
      try {
        const parsed = new URL(candidateUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'blocked';
        if (isPrivateOrLoopbackHost(parsed.hostname)) return 'blocked';
        const records = await dns.promises.lookup(parsed.hostname, { all: true });
        if (!Array.isArray(records) || records.length === 0) return 'offline';
        for (const rec of records) {
          if (isPrivateOrLoopbackHost(rec.address)) return 'blocked';
        }
        return 'ok';
      } catch {
        return 'offline';
      }
    };

    const initialCheck = await verifyPublicHost(normalized);
    if (initialCheck === 'blocked') {
      res.status(400).json({ ok: false, error: 'Endereço de rede não permitido.' });
      return;
    }
    if (initialCheck === 'offline') {
      res.json(buildFallbackLinkPreview(normalized));
      return;
    }

    try {
      let targetUrl = normalized;
      let response = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(2500),
        headers: {
          'User-Agent': 'PulsoLinkPreview/1.0',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get('location');
        if (loc) {
          const redirected = normalizeExternalUrl(new URL(loc, targetUrl).toString());
          if (!redirected || (await verifyPublicHost(redirected)) !== 'ok') {
            res.json(buildFallbackLinkPreview(normalized));
            return;
          }
          targetUrl = redirected;
          response = await fetch(targetUrl, {
            method: 'GET',
            redirect: 'manual',
            signal: AbortSignal.timeout(2500),
            headers: {
              'User-Agent': 'PulsoLinkPreview/1.0',
              Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
            },
          });
        }
      }

      if (!response.ok) {
        res.json(buildFallbackLinkPreview(normalized));
        return;
      }

      const contentType = String(response.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
        res.json(buildFallbackLinkPreview(normalized));
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        res.json(buildFallbackLinkPreview(normalized));
        return;
      }

      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      const maxBytes = 512 * 1024;
      while (totalBytes < maxBytes) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value);
        totalBytes += value.byteLength;
      }
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
      const html = Buffer.concat(chunks).toString('utf8');
      res.json(extractMetaFromHtml(html, targetUrl));
    } catch {
      res.json(buildFallbackLinkPreview(normalized));
    }
  });

  app.get('/api/directory', (_req, res) => {
    const activeOnlineUserIds = new Set<string>();
    for (const entry of globalMeshPeers.values()) {
      activeOnlineUserIds.add(entry.peer.userId);
    }
    for (const room of rooms.values()) {
      for (const entry of room.peers.values()) {
        activeOnlineUserIds.add(entry.peer.userId);
      }
    }
    const realProfiles = Array.from(globalDirectory.values())
      .filter((p) => accountsById.has(p.id) || activeOnlineUserIds.has(p.id))
      .map((p) => enrichProfile(p));
    res.json({
      ok: true,
      profiles: realProfiles,
    });
  });

  app.post('/api/auth/register', async (req, res) => {
    const body = req.body as {
      name?: unknown;
      username?: unknown;
      password?: unknown;
      accentColor?: unknown;
      bio?: unknown;
      isPrivate?: unknown;
    };

    const rawName = typeof body.name === 'string' ? body.name : '';
    const rawUsername = typeof body.username === 'string' ? body.username : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';
    const accentColor =
      typeof body.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)
        ? body.accentColor
        : '#7c5cff';
    const bio =
      typeof body.bio === 'string' && body.bio.trim()
        ? body.bio.trim().slice(0, 160)
        : 'Perfil conectado no Pappo®.';
    const isPrivate = typeof body.isPrivate === 'boolean' ? body.isPrivate : false;

    const pwdCheck = validateStrongPassword(rawPassword);
    if (!pwdCheck.ok) {
      res.status(400).json({
        ok: false,
        error: `Senha fraca. Falta: ${pwdCheck.unmet.join(', ')}.`,
      });
      return;
    }

    const existingProfiles = getAllProfilesRecord();
    const tempId = `user-${crypto.randomBytes(6).toString('hex')}`;
    const idCheck = validateUniqueIdentity(rawName, rawUsername, tempId, existingProfiles);
    if (!idCheck.ok) {
      res.status(409).json({ ok: false, error: idCheck.error });
      return;
    }

    try {
      const { salt, hash } = await hashPassword(rawPassword);
      const now = Date.now();
      const profile: UserProfile = {
        id: tempId,
        appId: generateAppUserId(),
        name: idCheck.cleanName,
        handle: idCheck.cleanHandle,
        handleEditedCount: 0,
        bio,
        avatarUrl: '',
        coverPreset: 'grad-1',
        gridAspect: '1:1',
        pinnedPostIds: [],
        postOrder: [],
        links: [],
        accentColor,
        isPrivate,
        joinedAt: now,
      };
      const account: StoredAccount = {
        userId: tempId,
        usernameLower: idCheck.cleanHandle,
        passwordSalt: salt,
        passwordHash: hash,
        profile,
        stickers: [],
        likedPostIds: [],
        createdAt: now,
        updatedAt: now,
      };
      accountsById.set(account.userId, account);
      globalDirectory.set(profile.id, profile);
      syncAccountToDb(account);
      persistStore();
      broadcastProfileUpdate(profile);

      const token = crypto.randomBytes(32).toString('hex');
      setSessionRecord(token, account.userId, now);
      setPersistentSessionCookie(res, req, token);
      persistStore();

      res.status(201).json({
        ok: true,
        token,
        account: sanitizeAccountForClient(account),
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Erro ao criar conta segura.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const body = req.body as { username?: unknown; password?: unknown };
    const cleanHandle = (typeof body.username === 'string' ? body.username : '')
      .trim()
      .toLowerCase()
      .replace(/^@/, '');
    const password = typeof body.password === 'string' ? body.password : '';

    if (!cleanHandle || !password) {
      res.status(400).json({ ok: false, error: 'Informe seu @usuário e senha.' });
      return;
    }

    const account = Array.from(accountsById.values()).find(
      (acc) => acc.usernameLower === cleanHandle || acc.profile.handle.toLowerCase() === cleanHandle
    );

    if (!account) {
      res.status(401).json({ ok: false, error: 'Usuário ou senha inválidos.' });
      return;
    }

    const valid = await verifyPassword(password, account.passwordSalt, account.passwordHash);
    if (!valid) {
      res.status(401).json({ ok: false, error: 'Usuário ou senha inválidos.' });
      return;
    }

    const token = crypto.randomBytes(32).toString('hex');
    setSessionRecord(token, account.userId, Date.now());
    setPersistentSessionCookie(res, req, token);
    persistStore();

    res.json({
      ok: true,
      token,
      account: sanitizeAccountForClient(account),
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Sessão não autenticada.' });
      return;
    }
    const account = accountsById.get(session.userId);
    if (!account) {
      res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
      return;
    }
    res.json({ ok: true, account: sanitizeAccountForClient(account) });
  });

  app.get('/api/auth/session', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.json({ ok: true, authenticated: false, user: null });
      return;
    }
    const account = accountsById.get(session.userId);
    if (!account) {
      res.json({ ok: true, authenticated: false, user: null });
      return;
    }
    res.json({ ok: true, authenticated: true, account: sanitizeAccountForClient(account) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      sessions.delete(token);
      sessionsByHash.delete(hashSessionToken(token));
      void deleteSessionInDb(token).catch((err) => logDbWriteError('session delete', err));
      persistStore();
    }
    clearPersistentSessionCookie(res, req);
    res.json({ ok: true });
  });

  app.get('/api/account/sessions', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Sessão não autenticada.' });
      return;
    }
    let count = 0;
    let oldestAt = session.createdAt;
    for (const s of sessionsByHash.values()) {
      if (s.userId === session.userId) {
        count += 1;
        if (s.createdAt < oldestAt) oldestAt = s.createdAt;
      }
    }
    res.json({
      ok: true,
      activeCount: Math.max(1, count),
      currentStartedAt: session.createdAt,
      oldestStartedAt: oldestAt,
    });
  });

  app.post('/api/account/sessions/revoke-others', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!token || !session) {
      res.status(401).json({ ok: false, error: 'Sessão não autenticada.' });
      return;
    }
    const keepHash = hashSessionToken(token);
    let revoked = 0;
    for (const [tok, sess] of sessions.entries()) {
      if (sess.userId === session.userId && tok !== token) {
        sessions.delete(tok);
        void deleteSessionInDb(tok).catch((err) => logDbWriteError('session delete', err));
        revoked += 1;
      }
    }
    for (const [hash, sess] of sessionsByHash.entries()) {
      if (sess.userId === session.userId && hash !== keepHash) {
        sessionsByHash.delete(hash);
      }
    }
    persistStore();
    res.json({ ok: true, revokedCount: revoked, activeCount: 1 });
  });

  app.patch('/api/account/profile', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Sessão não autenticada.' });
      return;
    }
    const account = accountsById.get(session.userId);
    if (!account) {
      res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
      return;
    }
    const body = (req.body || {}) as {
      name?: unknown;
      bio?: unknown;
      avatarUrl?: unknown;
      accentColor?: unknown;
    };
    if (typeof body.name === 'string' && body.name.trim()) {
      account.profile.name = body.name.trim().slice(0, 60);
    }
    if (typeof body.bio === 'string') {
      account.profile.bio = body.bio.trim().slice(0, 220);
    }
    if (typeof body.avatarUrl === 'string') {
      const val = body.avatarUrl.trim();
      if (!val || isSafeServerGroupImageUrl(val)) {
        account.profile.avatarUrl = val;
      }
    }
    if (typeof body.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)) {
      account.profile.accentColor = body.accentColor;
    }
    account.updatedAt = Date.now();
    accountsById.set(account.userId, account);
    globalDirectory.set(account.profile.id, account.profile);
    syncAccountToDb(account);
    persistStore();
    broadcastProfileUpdate(account.profile);
    res.json({ ok: true, account: sanitizeAccountForClient(account) });
  });

  app.patch('/api/account/preferences', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Sessão não autenticada.' });
      return;
    }
    const account = accountsById.get(session.userId);
    if (!account) {
      res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
      return;
    }
    const incoming = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const prevSettings = (account.settings || {}) as Record<string, unknown>;
    const prevCloudPrefs =
      prevSettings.__cloudPrefs && typeof prevSettings.__cloudPrefs === 'object'
        ? (prevSettings.__cloudPrefs as Record<string, unknown>)
        : {};
    const nextCloudPrefs = { ...prevCloudPrefs, ...incoming };
    account.settings = {
      ...(account.settings || {}),
      __cloudPrefs: nextCloudPrefs,
    } as Partial<AccountSettings>;
    account.updatedAt = Date.now();
    accountsById.set(account.userId, account);
    syncAccountToDb(account);
    persistStore();
    res.json({ ok: true, preferences: nextCloudPrefs, account: sanitizeAccountForClient(account) });
  });

  app.post('/api/auth/password', async (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Sessão não autenticada.' });
      return;
    }
    const account = accountsById.get(session.userId);
    if (!account) {
      res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
      return;
    }
    const { currentPassword, newPassword } = (req.body || {}) as {
      currentPassword?: string;
      newPassword?: string;
    };
    const valid = await verifyPassword(
      String(currentPassword || ''),
      account.passwordSalt,
      account.passwordHash
    );
    if (!valid) {
      res.status(403).json({ ok: false, error: 'Senha atual incorreta.' });
      return;
    }
    const pwdCheck = validateStrongPassword(String(newPassword || ''));
    if (!pwdCheck.ok) {
      res.status(400).json({
        ok: false,
        error: `Nova senha fraca. Falta: ${pwdCheck.unmet.join(', ')}.`,
      });
      return;
    }
    const { salt, hash } = await hashPassword(String(newPassword));
    account.passwordSalt = salt;
    account.passwordHash = hash;
    account.updatedAt = Date.now();
    accountsById.set(account.userId, account);
    syncAccountToDb(account);
    persistStore();
    res.json({ ok: true });
  });

  app.put('/api/auth/account', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Sessão não autenticada.' });
      return;
    }
    const account = accountsById.get(session.userId);
    if (!account) {
      res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
      return;
    }

    const body = req.body as {
      profile?: Partial<UserProfile>;
      stickers?: StickerItem[];
      likedPostIds?: string[];
      settings?: Partial<AccountSettings>;
    };

    if (body.profile) {
      const candidateName = typeof body.profile.name === 'string' ? body.profile.name : account.profile.name;
      const candidateHandle =
        typeof body.profile.handle === 'string' ? body.profile.handle : account.profile.handle;

      const existingProfiles = getAllProfilesRecord();
      const idCheck = validateUniqueIdentity(
        candidateName,
        candidateHandle,
        account.userId,
        existingProfiles,
        account.profile.handle,
        account.profile.handleEditedCount ?? 0
      );

      if (!idCheck.ok) {
        res.status(409).json({ ok: false, error: idCheck.error });
        return;
      }

      const safeLinks: ProfileLinkItem[] | undefined = Array.isArray(body.profile.links)
        ? body.profile.links
            .slice(0, 10)
            .filter((l) => l && typeof l.url === 'string' && isSafeHttpUrl(l.url))
            .map((l) => ({
              id: typeof l.id === 'string' ? l.id : `lnk-${Math.random().toString(36).slice(2, 7)}`,
              title: typeof l.title === 'string' && l.title.trim() ? l.title.trim().slice(0, 40) : 'Link',
              url: l.url.trim().slice(0, 300),
            }))
        : account.profile.links;

      const handleChanged = idCheck.cleanHandle !== account.profile.handle.toLowerCase();
      const validFrames = new Set(['circle', 'squircle', 'ring-glow']);
      const validLayouts = new Set(['grid-3', 'grid-2', 'list']);
      const validPalettes = new Set(['aurora', 'gold', 'prism', 'ocean']);

      const validStatuses = new Set(['online', 'away', 'busy', 'offline']);
      const safeStatus =
        typeof body.profile.status === 'string' && validStatuses.has(body.profile.status)
          ? (body.profile.status as UserProfile['status'])
          : account.profile.status || 'online';

      account.profile = {
        ...account.profile,
        name: idCheck.cleanName,
        handle: idCheck.cleanHandle,
        handleEditedCount: handleChanged
          ? (account.profile.handleEditedCount ?? 0) + 1
          : account.profile.handleEditedCount ?? 0,
        bio: typeof body.profile.bio === 'string' ? body.profile.bio.slice(0, 240) : account.profile.bio,
        quickStatus:
          typeof body.profile.quickStatus === 'string'
            ? body.profile.quickStatus.trim().slice(0, 80)
            : account.profile.quickStatus,
        status: safeStatus,
        email:
          typeof body.profile.email === 'string'
            ? body.profile.email.trim().slice(0, 120)
            : account.profile.email,
        phone:
          typeof body.profile.phone === 'string'
            ? body.profile.phone.trim().slice(0, 40)
            : account.profile.phone,
        avatarUrl:
          typeof body.profile.avatarUrl === 'string'
            ? body.profile.avatarUrl
            : account.profile.avatarUrl,
        avatarFrame:
          typeof body.profile.avatarFrame === 'string' && validFrames.has(body.profile.avatarFrame)
            ? body.profile.avatarFrame
            : account.profile.avatarFrame,
        coverUrl:
          typeof body.profile.coverUrl === 'string'
            ? body.profile.coverUrl.trim()
              ? isSafeMediaUrl(body.profile.coverUrl.trim())
                ? body.profile.coverUrl.trim()
                : account.profile.coverUrl
              : ''
            : account.profile.coverUrl,
        coverPreset:
          typeof body.profile.coverPreset === 'string'
            ? body.profile.coverPreset
            : account.profile.coverPreset,
        coverPositionY:
          typeof body.profile.coverPositionY === 'number'
            ? Math.max(0, Math.min(100, Math.round(body.profile.coverPositionY)))
            : account.profile.coverPositionY,
        location:
          typeof body.profile.location === 'string'
            ? body.profile.location.slice(0, 80)
            : account.profile.location,
        links: safeLinks,
        gridAspect:
          body.profile.gridAspect === '4:5' || body.profile.gridAspect === '1:1'
            ? body.profile.gridAspect
            : account.profile.gridAspect,
        profileLayout:
          typeof body.profile.profileLayout === 'string' && validLayouts.has(body.profile.profileLayout)
            ? body.profile.profileLayout
            : account.profile.profileLayout,
        postCategories:
          body.profile.postCategories && typeof body.profile.postCategories === 'object'
            ? Object.fromEntries(
                Object.entries(body.profile.postCategories)
                  .filter(([k, v]) => typeof k === 'string' && typeof v === 'string')
                  .map(([k, v]) => [k, v.slice(0, 32)])
              )
            : account.profile.postCategories,
        pinnedPostIds: Array.isArray(body.profile.pinnedPostIds)
          ? body.profile.pinnedPostIds.filter((id): id is string => typeof id === 'string').slice(0, 3)
          : account.profile.pinnedPostIds,
        postOrder: Array.isArray(body.profile.postOrder)
          ? body.profile.postOrder.filter((id): id is string => typeof id === 'string')
          : account.profile.postOrder,
        accentColor:
          typeof body.profile.accentColor === 'string'
            ? body.profile.accentColor
            : account.profile.accentColor,
        isPrivate:
          typeof body.profile.isPrivate === 'boolean'
            ? body.profile.isPrivate
            : account.profile.isPrivate,
        isVerified:
          typeof body.profile.isVerified === 'boolean'
            ? body.profile.isVerified
            : account.profile.isVerified,
        verifiedPalette:
          typeof body.profile.verifiedPalette === 'string' && validPalettes.has(body.profile.verifiedPalette)
            ? body.profile.verifiedPalette
            : account.profile.verifiedPalette,
        thoughtBubble:
          body.profile.thoughtBubble !== undefined
            ? body.profile.thoughtBubble
            : account.profile.thoughtBubble,
      };
      account.usernameLower = account.profile.handle.toLowerCase();
      const enrichedSaved = enrichProfile(account.profile);
      globalDirectory.set(account.profile.id, enrichedSaved);
      broadcastProfileUpdate(enrichedSaved);
    }

    if (Array.isArray(body.stickers)) {
      account.stickers = body.stickers.slice(0, 60).map((s) => ({
        ...s,
        ownerId: account.userId,
      }));
    }

    if (Array.isArray(body.likedPostIds)) {
      account.likedPostIds = Array.from(
        new Set(body.likedPostIds.filter((id): id is string => typeof id === 'string'))
      );
    }

    if (body.settings && typeof body.settings === 'object') {
      account.settings = {
        ...account.settings,
        ...body.settings,
      };
    }

    account.updatedAt = Date.now();
    accountsById.set(account.userId, account);
    syncAccountToDb(account);
    persistStore();

    res.json({ ok: true, account: sanitizeAccountForClient(account) });
  });

  app.delete('/api/auth/account', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Sessão não autenticada.' });
      return;
    }
    const uid = session.userId;
    accountsById.delete(uid);
    globalDirectory.delete(uid);
    notificationsByUser.delete(uid);
    for (const [pid, post] of postsById.entries()) {
      if (post.authorId === uid) {
        postsById.delete(pid);
        void deletePostInDb(pid).catch((err) => logDbWriteError('post delete', err));
      }
    }
    for (const [sid, story] of storiesById.entries()) {
      if (story.authorId === uid) {
        storiesById.delete(sid);
        void deleteStoryInDb(sid).catch((err) => logDbWriteError('story delete', err));
      }
    }
    for (let i = followRelations.length - 1; i >= 0; i -= 1) {
      if (followRelations[i].fromUserId === uid || followRelations[i].toUserId === uid) {
        const rel = followRelations[i];
        followRelations.splice(i, 1);
        void deleteFollowInDb(rel.fromUserId, rel.toUserId).catch((err) =>
          logDbWriteError('follow delete', err)
        );
      }
    }
    rebuildFollowerCounts();
    deleteSessionsForUser(uid);
    void deleteAccountInDb(uid).catch((err) => logDbWriteError('account delete', err));
    persistStore();
    res.json({ ok: true });
  });

  // Real-time social feed respecting follow & privacy rules (+ optional cursor pagination)
  app.get('/api/feed', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    const viewerId = session.userId;
    const now = Date.now();
    const profilesRec = getAllProfilesRecord();
    const allVisiblePosts = getVisibleFeedPosts(
      viewerId,
      Array.from(postsById.values()),
      profilesRec,
      followRelations,
      now
    );
    const beforeParam = Number(req.query.before);
    const limitParam = Number(req.query.limit);
    let filteredPosts = Number.isFinite(beforeParam) && beforeParam > 0
      ? allVisiblePosts.filter((p) => p.timestamp < beforeParam)
      : allVisiblePosts;
    const totalCount = filteredPosts.length;
    const hasLimit = Number.isFinite(limitParam) && limitParam > 0;
    const hasMore = hasLimit ? filteredPosts.length > limitParam : false;
    if (hasLimit) {
      filteredPosts = filteredPosts.slice(0, Math.min(200, Math.floor(limitParam)));
    }

    const visibleStories = Array.from(storiesById.values())
      .filter((s) => {
        if (!isStoryActive(s, now)) return false;
        const author = profilesRec[s.authorId];
        if (!author) return s.authorId === viewerId;
        return canViewPrivateProfileContent(viewerId, author, followRelations);
      })
      .sort((a, b) => b.timestamp - a.timestamp);
    const myRelations = followRelations.filter(
      (r) => r.fromUserId === viewerId || r.toUserId === viewerId
    );
    const chatSync = getChatSyncForUser(viewerId);
    res.json({
      ok: true,
      posts: filteredPosts,
      totalCount,
      hasMore,
      stories: visibleStories,
      followRelations: myRelations,
      notifications: notificationsByUser.get(viewerId) || [],
      profiles: Object.values(profilesRec),
      groups: chatSync.groups,
      messagesByRoom: chatSync.messagesByRoom,
    });
  });

  app.get('/api/chat/sync', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    const sync = getChatSyncForUser(session.userId);
    res.json({
      ok: true,
      groups: sync.groups,
      messagesByRoom: sync.messagesByRoom,
      deletedMessageIdsByRoom: sync.deletedMessageIdsByRoom,
      roomVersions: sync.roomVersions,
      profiles: sync.profiles,
    });
  });

  app.get('/api/chat/rooms/:code/messages', (req, res) => {
    const code = normalizeRoomCode(String(req.params.code || ''));
    if (!isValidRoomCode(code)) {
      res.status(400).json({ ok: false, error: 'Código da conversa inválido.' });
      return;
    }
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    const userId = session.userId;
    let grp = serverGroups.get(code);
    if (grp && grp.kind === 'dm' && !userHasAccessToGroup(grp, userId)) {
      res.status(403).json({ ok: false, error: 'Sem permissão nesta conversa privada.' });
      return;
    }
    if (grp && grp.kind !== 'dm' && !grp.memberIds?.includes(userId)) {
      grp = upsertServerGroup(code, grp, userId);
      syncGroupToDb(code);
      persistStore();
    }
    res.json({
      ok: true,
      roomCode: code,
      roomVersion: getRoomVersion(code),
      group: grp || null,
      messages: serverMessagesByRoom.get(code) || [],
      deletedMessageIds: deletedMessageIdsByRoom.get(code) || [],
    });
  });

  app.post('/api/chat/events', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const innerEvent = req.body?.event as Record<string, unknown> | undefined;
    const evKind = typeof innerEvent?.kind === 'string' ? innerEvent.kind : '';
    if (!innerEvent || !isChatMeshEventKind(evKind)) {
      res.status(400).json({ ok: false, error: 'Evento de chat inválido.' });
      return;
    }

    const eventId =
      typeof req.body?.eventId === 'string' && req.body.eventId
        ? req.body.eventId
        : `http-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const msgObj = innerEvent.message as ChatMessage | undefined;
    const actorUserId =
      session?.userId ||
      (typeof msgObj?.senderId === 'string' ? msgObj.senderId : null) ||
      (typeof innerEvent.userId === 'string' ? innerEvent.userId : null);

    if (!actorUserId) {
      res.status(401).json({ ok: false, error: 'Usuário inválido para envio no chat.' });
      return;
    }
    if (accountsById.has(actorUserId) && !session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    if (session && msgObj?.senderId && msgObj.senderId !== session.userId && msgObj.senderId !== 'system') {
      res.status(403).json({ ok: false, error: 'Remetente inválido.' });
      return;
    }

    const msgRoomGroup = req.body?.roomGroup as GroupConfig | undefined;
    const explicitTargets = Array.isArray(req.body?.targetUserIds)
      ? (req.body.targetUserIds as unknown[]).filter((uid): uid is string => typeof uid === 'string' && Boolean(uid))
      : [];
    const targetRoomCode = extractRoomCodeFromEvent(
      innerEvent,
      msgRoomGroup?.roomCode ? normalizeRoomCode(msgRoomGroup.roomCode) : null
    );

    if (!targetRoomCode) {
      res.status(400).json({ ok: false, error: 'Sala de chat não identificada.' });
      return;
    }

    if (!recordSeenEventId(seenServerEventIds, eventId)) {
      res.json({
        ok: true,
        duplicate: true,
        roomCode: targetRoomCode,
        roomVersion: getRoomVersion(targetRoomCode),
        roomGroup: serverGroups.get(targetRoomCode) || msgRoomGroup || null,
      });
      return;
    }

    let authoritativeGroup: GroupConfig | undefined = serverGroups.get(targetRoomCode);
    if (evKind === 'group:config' && innerEvent.config) {
      authoritativeGroup = upsertServerGroup(
        targetRoomCode,
        innerEvent.config as Partial<GroupConfig>,
        actorUserId
      );
    } else if (msgRoomGroup && msgRoomGroup.roomCode) {
      authoritativeGroup = upsertServerGroup(targetRoomCode, msgRoomGroup, actorUserId);
    } else if (!authoritativeGroup && evKind === 'chat:message' && msgObj) {
      const isDm = isPrivateDmRoom(targetRoomCode);
      const dmIds = isDm
        ? Array.from(new Set([msgObj.senderId, ...explicitTargets].filter(Boolean)))
        : undefined;
      authoritativeGroup = upsertServerGroup(
        targetRoomCode,
        {
          roomCode: targetRoomCode,
          kind: isDm ? 'dm' : 'group',
          dmParticipantIds: dmIds,
          name: isDm ? msgObj.senderName : `Grupo ${targetRoomCode}`,
          avatarUrl: isDm ? msgObj.senderAvatar : '',
          creatorId: msgObj.senderId,
          memberIds: [msgObj.senderId, ...explicitTargets].filter(Boolean),
        },
        actorUserId
      );
    } else if (authoritativeGroup && actorUserId && !authoritativeGroup.memberIds?.includes(actorUserId)) {
      authoritativeGroup = upsertServerGroup(targetRoomCode, authoritativeGroup, actorUserId);
    }

    const prevMsgsForDb = evKind !== 'group:config' ? serverMessagesByRoom.get(targetRoomCode) || [] : [];
    let nextMsgsForDb: ChatMessage[] = prevMsgsForDb;
    if (evKind !== 'group:config') {
      const nextMsgs = applyChatEventToMessages(prevMsgsForDb, innerEvent, targetRoomCode);
      nextMsgsForDb = nextMsgs;
      serverMessagesByRoom.set(targetRoomCode, nextMsgs);
      if (evKind === 'chat:delete' && typeof innerEvent.messageId === 'string' && innerEvent.messageId) {
        deletedMessageIdsByRoom.set(
          targetRoomCode,
          recordDeletedMessageId(deletedMessageIdsByRoom.get(targetRoomCode), innerEvent.messageId)
        );
      }
    }

    const roomVersion = bumpRoomVersion(targetRoomCode);
    syncChatEventToDb(targetRoomCode, evKind, innerEvent, prevMsgsForDb, nextMsgsForDb);

    const originPeerId =
      typeof req.body?.originPeerId === 'string' && req.body.originPeerId.trim()
        ? req.body.originPeerId.trim()
        : '';

    const echoEvent = stripEventMediaForEcho(evKind, innerEvent);
    const echoGroup =
      evKind === 'group:config'
        ? authoritativeGroup || msgRoomGroup || undefined
        : stripGroupImagesForEcho(authoritativeGroup || msgRoomGroup);

    const outboundPayload = JSON.stringify({
      type: 'mesh:event',
      eventId,
      event: echoEvent,
      fromPeerId: originPeerId || actorUserId,
      roomCode: targetRoomCode,
      roomVersion,
      roomGroup: echoGroup,
      timestamp: Date.now(),
    });

    const deliveredSockets = new Set<WebSocket>();
    const targetRoom = rooms.get(targetRoomCode);
    const roomPeerUserIds: string[] = [];
    if (targetRoom) {
      for (const [pid, entry] of targetRoom.peers.entries()) {
        if (entry.peer.userId) roomPeerUserIds.push(entry.peer.userId);
        const isOriginSocket =
          (originPeerId && pid === originPeerId) || (!originPeerId && entry.peer.userId === actorUserId);
        if (isOriginSocket || deliveredSockets.has(entry.ws)) continue;
        deliveredSockets.add(entry.ws);
        if (entry.ws.readyState === WebSocket.OPEN) {
          entry.ws.send(outboundPayload);
        }
      }
    }

    const recipientIds = resolveChatEventRecipients(
      authoritativeGroup || msgRoomGroup,
      innerEvent,
      roomPeerUserIds,
      explicitTargets
    );
    for (const uid of recipientIds) {
      if (!originPeerId && uid === actorUserId) continue;
      for (const sock of getAllSocketsForUser(uid)) {
        if (originPeerId && socketPeerIds.get(sock) === originPeerId) continue;
        if (deliveredSockets.has(sock)) continue;
        deliveredSockets.add(sock);
        if (sock.readyState === WebSocket.OPEN) {
          sock.send(outboundPayload);
        }
      }
    }

    persistStore();

    if (evKind === 'chat:message' && msgObj) {
      dispatchChatPushNotifications({
        message: msgObj,
        roomCode: targetRoomCode,
        group: authoritativeGroup || msgRoomGroup || null,
        recipientIds,
      });
    }

    res.json({
      ok: true,
      roomCode: targetRoomCode,
      roomVersion,
      roomGroup: authoritativeGroup || msgRoomGroup || null,
    });
  });

  // Follow & unfollow + privacy approval flow
  app.post('/api/follows', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    const fromUserId = session.userId;
    const toUserId = typeof req.body?.toUserId === 'string' ? req.body.toUserId : '';
    const action = typeof req.body?.action === 'string' ? req.body.action : 'follow';
    if (!toUserId || toUserId === fromUserId) {
      res.status(400).json({ ok: false, error: 'Usuário de destino inválido.' });
      return;
    }
    const targetAccount = accountsById.get(toUserId);
    const targetProfile = targetAccount?.profile || globalDirectory.get(toUserId);
    if (!targetProfile) {
      res.status(404).json({ ok: false, error: 'Perfil não encontrado.' });
      return;
    }

    const idx = followRelations.findIndex(
      (r) => r.fromUserId === fromUserId && r.toUserId === toUserId
    );

    if (action === 'unfollow' || (idx >= 0 && action === 'toggle')) {
      if (idx >= 0) {
        const wasPending = followRelations[idx].status === 'pending';
        followRelations.splice(idx, 1);
        rebuildFollowerCounts();
        if (wasPending) {
          const targetNotes = notificationsByUser.get(toUserId) || [];
          const filteredNotes = targetNotes.filter(
            (n) => !(n.type === 'follow' && n.fromUserId === fromUserId)
          );
          if (filteredNotes.length !== targetNotes.length) {
            notificationsByUser.set(toUserId, filteredNotes);
            syncNotificationsToDb(toUserId);
          }
        }
        const updatedTarget = accountsById.get(toUserId)?.profile || globalDirectory.get(toUserId);
        if (updatedTarget) broadcastProfileUpdate(updatedTarget);
        void deleteFollowInDb(fromUserId, toUserId).catch((err) => logDbWriteError('follow delete', err));
        persistStore();
      }
      pushSocialEventToUser(fromUserId, {
        kind: 'social:follow-respond',
        fromUserId,
        toUserId,
        status: 'rejected',
      });
      pushSocialEventToUser(toUserId, {
        kind: 'social:follow-respond',
        fromUserId,
        toUserId,
        status: 'rejected',
      });
      res.json({ ok: true, status: 'none' });
      return;
    }

    if (idx >= 0) {
      res.json({ ok: true, relation: followRelations[idx], status: followRelations[idx].status });
      return;
    }

    const status: FollowRelation['status'] = targetProfile.isPrivate ? 'pending' : 'accepted';
    const relation: FollowRelation = {
      fromUserId,
      toUserId,
      status,
      timestamp: Date.now(),
    };
    followRelations.push(relation);
    if (status === 'accepted') {
      rebuildFollowerCounts();
      broadcastProfileUpdate(targetProfile);
    }

    const fromAcc = accountsById.get(fromUserId);
    const fromProfile = fromAcc?.profile || globalDirectory.get(fromUserId);
    if (fromProfile) {
      pushSocialEventToUser(toUserId, {
        kind: 'profile:update',
        profile: enrichProfile(fromProfile),
      });
      addAndPushNotification(toUserId, {
        type: 'follow',
        fromUserId,
        fromName: fromProfile.name,
        fromHandle: fromProfile.handle,
        fromAvatar: fromProfile.avatarUrl,
        text: status === 'pending' ? 'solicitou seguir você' : 'começou a seguir você',
      });
    }

    void upsertFollowInDb(relation).catch((err) => logDbWriteError('follow upsert', err));
    persistStore();
    pushSocialEventToUser(toUserId, { kind: 'social:follow-request', relation });
    pushSocialEventToUser(fromUserId, { kind: 'social:follow-request', relation });

    res.status(201).json({ ok: true, relation, status });
  });

  app.post('/api/follows/respond', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    const toUserId = session.userId;
    const fromUserId = typeof req.body?.fromUserId === 'string' ? req.body.fromUserId : '';
    const status = req.body?.status === 'accepted' ? 'accepted' : 'rejected';

    const idx = followRelations.findIndex(
      (r) => r.fromUserId === fromUserId && r.toUserId === toUserId
    );
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'Solicitação não encontrada.' });
      return;
    }

    if (status === 'rejected') {
      followRelations.splice(idx, 1);
      rebuildFollowerCounts();
    } else {
      followRelations[idx] = { ...followRelations[idx], status: 'accepted', timestamp: Date.now() };
      rebuildFollowerCounts();
      const myProfile = accountsById.get(toUserId)?.profile || globalDirectory.get(toUserId);
      if (myProfile) {
        broadcastProfileUpdate(myProfile);
        addAndPushNotification(fromUserId, {
          type: 'follow_accept',
          fromUserId: toUserId,
          fromName: myProfile.name,
          fromHandle: myProfile.handle,
          fromAvatar: myProfile.avatarUrl,
          text: 'aceitou sua solicitação para seguir',
        });
      }
    }

    if (status === 'rejected') {
      void deleteFollowInDb(fromUserId, toUserId).catch((err) => logDbWriteError('follow delete', err));
    } else if (followRelations[idx]) {
      void upsertFollowInDb(followRelations[idx]).catch((err) => logDbWriteError('follow upsert', err));
    }
    persistStore();
    const payload = { kind: 'social:follow-respond', fromUserId, toUserId, status };
    pushSocialEventToUser(fromUserId, payload);
    pushSocialEventToUser(toUserId, payload);
    res.json({ ok: true, status });
  });

  app.delete('/api/follows/follower/:followerId', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    const ownerUserId = session.userId;
    const followerId = String(req.params.followerId || '');
    const idx = followRelations.findIndex(
      (r) => r.fromUserId === followerId && r.toUserId === ownerUserId
    );
    if (idx >= 0) {
      followRelations.splice(idx, 1);
      rebuildFollowerCounts();
      const updatedOwner = accountsById.get(ownerUserId)?.profile || globalDirectory.get(ownerUserId);
      if (updatedOwner) broadcastProfileUpdate(updatedOwner);
      void deleteFollowInDb(followerId, ownerUserId).catch((err) => logDbWriteError('follow delete', err));
      persistStore();
    }
    const payload = {
      kind: 'social:follow-respond',
      fromUserId: followerId,
      toUserId: ownerUserId,
      status: 'rejected',
    };
    pushSocialEventToUser(followerId, payload);
    pushSocialEventToUser(ownerUserId, payload);
    res.json({ ok: true });
  });

  app.get('/api/notifications', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    res.json({ ok: true, notifications: notificationsByUser.get(session.userId) || [] });
  });

  app.post('/api/notifications/read', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    const list = notificationsByUser.get(session.userId) || [];
    const updated = list.map((n) => ({ ...n, read: true }));
    notificationsByUser.set(session.userId, updated);
    syncNotificationsToDb(session.userId);
    persistStore();
    res.json({ ok: true, notifications: updated });
  });

  app.delete('/api/notifications', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    notificationsByUser.set(session.userId, []);
    syncNotificationsToDb(session.userId);
    persistStore();
    res.json({ ok: true, notifications: [] });
  });

  // Posts endpoints (+ optional cursor pagination)
  app.get('/api/posts', (req, res) => {
    const authorId = typeof req.query.authorId === 'string' ? req.query.authorId.trim() : '';
    const beforeParam = Number(req.query.before);
    const limitParam = Number(req.query.limit);
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const viewerId = session?.userId || '';
    const now = Date.now();
    const profilesRec = getAllProfilesRecord();

    let list = Array.from(postsById.values()).filter((p) => {
      if (!isPostActive(p, now)) return false;
      const author = profilesRec[p.authorId];
      if (!author) return true;
      return canViewPrivateProfileContent(viewerId, author, followRelations);
    });
    if (authorId) {
      list = list.filter((p) => p.authorId === authorId);
    }
    list.sort((a, b) => b.timestamp - a.timestamp);
    if (Number.isFinite(beforeParam) && beforeParam > 0) {
      list = list.filter((p) => p.timestamp < beforeParam);
    }
    const totalCount = list.length;
    const hasLimit = Number.isFinite(limitParam) && limitParam > 0;
    const hasMore = hasLimit ? list.length > limitParam : false;
    if (hasLimit) {
      list = list.slice(0, Math.min(200, Math.floor(limitParam)));
    }
    res.json({ ok: true, posts: list, totalCount, hasMore });
  });

  app.post('/api/posts', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const post = req.body?.post as SocialPost | undefined;
    if (!post || !post.id || !post.authorId) {
      res.status(400).json({ ok: false, error: 'Dados da publicação inválidos.' });
      return;
    }
    if (accountsById.has(post.authorId) && session?.userId !== post.authorId) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária para publicar neste perfil.' });
      return;
    }
    if (session && session.userId !== post.authorId) {
      res.status(403).json({ ok: false, error: 'Sem permissão para publicar em outro perfil.' });
      return;
    }
    const cleanMusicUrl =
      typeof post.musicUrl === 'string' && isSafeHttpUrl(post.musicUrl)
        ? post.musicUrl.trim()
        : undefined;
    const cleanPost: SocialPost = {
      ...post,
      musicUrl: cleanMusicUrl,
      repostedBy: Array.isArray(post.repostedBy) ? post.repostedBy : [],
      likedBy: Array.isArray(post.likedBy) ? post.likedBy : [],
      savedBy: Array.isArray(post.savedBy) ? post.savedBy : [],
      comments: Array.isArray(post.comments) ? post.comments : [],
      commentsDisabled: Boolean(post.commentsDisabled),
      pinnedCommentIds: Array.isArray(post.pinnedCommentIds)
        ? post.pinnedCommentIds.slice(0, 3)
        : [],
    };
    postsById.set(cleanPost.id, cleanPost);
    void upsertPostInDb(cleanPost).catch((err) => logDbWriteError('post upsert', err));

    const authorProfile = accountsById.get(cleanPost.authorId)?.profile || globalDirectory.get(cleanPost.authorId);
    if (authorProfile) {
      notifyAcceptedFollowersOnNewContent(authorProfile, 'post', cleanPost.id, cleanPost.caption);
      notifyMentionedUsers(authorProfile, cleanPost.caption || '', cleanPost.id);
    }

    void flushStoreAsync();
    broadcastSocialToEligibleUsers(cleanPost.authorId, { kind: 'social:post', post: cleanPost });
    res.status(201).json({ ok: true, post: cleanPost });
  });

  app.patch('/api/posts/:id', (req, res) => {
    const postId = String(req.params.id || '');
    const existing = postsById.get(postId);
    if (!existing) {
      res.status(404).json({ ok: false, error: 'Publicação não encontrada.' });
      return;
    }
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (accountsById.has(existing.authorId) && session?.userId !== existing.authorId) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária para editar esta publicação.' });
      return;
    }
    const requesterId =
      session?.userId || (typeof req.body?.authorId === 'string' ? req.body.authorId : '');

    if (!canEditPost(existing, requesterId)) {
      res.status(403).json({
        ok: false,
        error: 'Edição permitida apenas ao autor nos primeiros 5 minutos.',
      });
      return;
    }

    const patch = (req.body?.patch || {}) as Partial<SocialPost>;
    const updated: SocialPost = {
      ...existing,
      caption: typeof patch.caption === 'string' ? patch.caption : existing.caption,
      filterId: patch.filterId || existing.filterId,
      textCardBg: patch.textCardBg ?? existing.textCardBg,
      gridCropX: typeof patch.gridCropX === 'number' ? patch.gridCropX : existing.gridCropX,
      gridCropY: typeof patch.gridCropY === 'number' ? patch.gridCropY : existing.gridCropY,
      category: typeof patch.category === 'string' ? patch.category.slice(0, 32) : existing.category,
      editedAt: Date.now(),
    };
    postsById.set(postId, updated);
    void upsertPostInDb(updated).catch((err) => logDbWriteError('post upsert', err));
    persistStore();
    broadcastSocialToEligibleUsers(existing.authorId, {
      kind: 'social:post-edit',
      postId,
      patch: {
        caption: updated.caption,
        filterId: updated.filterId,
        textCardBg: updated.textCardBg,
        gridCropX: updated.gridCropX,
        gridCropY: updated.gridCropY,
        category: updated.category,
      },
      editedAt: updated.editedAt!,
    });
    res.json({ ok: true, post: updated });
  });

  app.delete('/api/posts/:id', (req, res) => {
    const postId = String(req.params.id || '');
    const existing = postsById.get(postId);
    if (!existing) {
      res.json({ ok: true });
      return;
    }
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (accountsById.has(existing.authorId) && session?.userId !== existing.authorId) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária para apagar esta publicação.' });
      return;
    }
    const requesterId =
      session?.userId || (typeof req.query.authorId === 'string' ? req.query.authorId : '');

    if (!requesterId || existing.authorId !== requesterId) {
      res.status(403).json({ ok: false, error: 'Somente o autor pode apagar a publicação.' });
      return;
    }

    postsById.delete(postId);
    void deletePostInDb(postId).catch((err) => logDbWriteError('post delete', err));
    void flushStoreAsync();
    broadcastSocialToEligibleUsers(existing.authorId, { kind: 'social:post-delete', postId });
    res.json({ ok: true });
  });

  app.post('/api/posts/:id/like', (req, res) => {
    const postId = String(req.params.id || '');
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const userId =
      session?.userId || (typeof req.body?.userId === 'string' ? req.body.userId : '');
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Usuário inválido.' });
      return;
    }

    const existing = postsById.get(postId);
    let liked = false;
    if (existing) {
      const hasLiked = existing.likedBy.includes(userId);
      liked = !hasLiked;
      existing.likedBy = hasLiked
        ? existing.likedBy.filter((id) => id !== userId)
        : [...existing.likedBy, userId];
      postsById.set(postId, existing);
      void upsertPostInDb(existing).catch((err) => logDbWriteError('post upsert', err));

      if (liked && existing.authorId !== userId) {
        const liker = accountsById.get(userId)?.profile || globalDirectory.get(userId);
        if (liker) {
          addAndPushNotification(existing.authorId, {
            type: 'like',
            fromUserId: liker.id,
            fromName: liker.name,
            fromHandle: liker.handle,
            fromAvatar: liker.avatarUrl,
            postId,
            text: existing.caption?.slice(0, 60),
          });
        }
      }
      broadcastSocialToEligibleUsers(
        existing.authorId,
        {
          kind: 'social:post-like',
          postId,
          userId,
          likedBy: existing.likedBy,
        },
        userId
      );
    }

    const account = accountsById.get(userId);
    if (account) {
      const currentLikes = new Set(account.likedPostIds || []);
      if (currentLikes.has(postId)) {
        currentLikes.delete(postId);
        liked = false;
      } else {
        currentLikes.add(postId);
        liked = true;
      }
      account.likedPostIds = Array.from(currentLikes);
      account.updatedAt = Date.now();
      accountsById.set(userId, account);
      syncAccountToDb(account);
    }

    persistStore();
    res.json({ ok: true, liked, post: existing || null });
  });

  app.post('/api/posts/:id/repost', (req, res) => {
    const postId = String(req.params.id || '');
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const userId = session?.userId || (typeof req.body?.userId === 'string' ? req.body.userId : '');
    const existing = postsById.get(postId);
    if (!userId || !existing) {
      res.status(404).json({ ok: false, error: 'Publicação não encontrada.' });
      return;
    }
    const already = existing.repostedBy.includes(userId);
    existing.repostedBy = already
      ? existing.repostedBy.filter((id) => id !== userId)
      : [...existing.repostedBy, userId];
    postsById.set(postId, existing);
    void upsertPostInDb(existing).catch((err) => logDbWriteError('post upsert', err));

    if (!already && existing.authorId !== userId) {
      const actor = accountsById.get(userId)?.profile || globalDirectory.get(userId);
      if (actor) {
        addAndPushNotification(existing.authorId, {
          type: 'repost',
          fromUserId: actor.id,
          fromName: actor.name,
          fromHandle: actor.handle,
          fromAvatar: actor.avatarUrl,
          postId,
          text: existing.caption?.slice(0, 60),
        });
      }
    }
    persistStore();
    broadcastSocialToEligibleUsers(
      existing.authorId,
      { kind: 'social:repost', postId, userId, repostedBy: existing.repostedBy },
      userId
    );
    res.json({ ok: true, reposted: !already, post: existing });
  });

  app.post('/api/posts/:id/save', (req, res) => {
    const postId = String(req.params.id || '');
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const userId = session?.userId;
    const existing = postsById.get(postId);
    if (!userId || !existing) {
      res.status(404).json({ ok: false, error: 'Publicação não encontrada.' });
      return;
    }
    const already = existing.savedBy.includes(userId);
    existing.savedBy = already
      ? existing.savedBy.filter((id) => id !== userId)
      : [...existing.savedBy, userId];
    postsById.set(postId, existing);
    void upsertPostInDb(existing).catch((err) => logDbWriteError('post upsert', err));
    persistStore();
    res.json({ ok: true, saved: !already, post: existing });
  });

  app.post('/api/posts/:id/comment', (req, res) => {
    const postId = String(req.params.id || '');
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const userId = session?.userId || (typeof req.body?.userId === 'string' ? req.body.userId : '');
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 400) : '';
    const rawStickerUrl = typeof req.body?.stickerUrl === 'string' ? req.body.stickerUrl.trim() : '';
    const stickerUrl = rawStickerUrl && isSafeMediaUrl(rawStickerUrl) ? rawStickerUrl : undefined;
    const stickerName = typeof req.body?.stickerName === 'string' ? req.body.stickerName.slice(0, 40) : undefined;
    const replyToCommentId =
      typeof req.body?.replyToCommentId === 'string' ? req.body.replyToCommentId : undefined;
    const replyToAuthorId =
      typeof req.body?.replyToAuthorId === 'string' ? req.body.replyToAuthorId : undefined;
    const replyToAuthorName =
      typeof req.body?.replyToAuthorName === 'string'
        ? req.body.replyToAuthorName.slice(0, 60)
        : undefined;

    const existing = postsById.get(postId);
    if (!userId || !existing || (!text && !stickerUrl)) {
      res.status(400).json({ ok: false, error: 'Comentário inválido.' });
      return;
    }
    if (existing.commentsDisabled) {
      res.status(403).json({ ok: false, error: 'Comentários desativados pelo autor.' });
      return;
    }
    const actor = accountsById.get(userId)?.profile || globalDirectory.get(userId);
    const comment: PostComment = {
      id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorId: userId,
      authorName: actor?.name || 'Usuário',
      authorHandle: actor?.handle || 'usuario',
      authorAvatar: actor?.avatarUrl || '',
      text,
      timestamp: Date.now(),
      likedBy: [],
      replyToCommentId,
      replyToAuthorId,
      replyToAuthorName,
      stickerUrl,
      stickerName,
    };
    existing.comments = [...existing.comments, comment];
    postsById.set(postId, existing);
    void upsertPostInDb(existing).catch((err) => logDbWriteError('post upsert', err));

    if (actor) {
      if (existing.authorId !== userId) {
        addAndPushNotification(existing.authorId, {
          type: 'comment',
          fromUserId: actor.id,
          fromName: actor.name,
          fromHandle: actor.handle,
          fromAvatar: actor.avatarUrl,
          postId,
          text: text || (stickerName ? `Figurinha: ${stickerName}` : 'Comentou com figurinha'),
        });
      }
      if (replyToAuthorId && replyToAuthorId !== userId && replyToAuthorId !== existing.authorId) {
        addAndPushNotification(replyToAuthorId, {
          type: 'comment',
          fromUserId: actor.id,
          fromName: actor.name,
          fromHandle: actor.handle,
          fromAvatar: actor.avatarUrl,
          postId,
          text: `respondeu ao seu comentário: ${text || 'figurinha'}`,
        });
      }
      if (text) {
        notifyMentionedUsers(actor, text, postId);
      }
    }

    persistStore();
    broadcastSocialToEligibleUsers(existing.authorId, {
      kind: 'social:post-comment',
      postId,
      comment,
    });
    res.status(201).json({ ok: true, comment, post: existing });
  });

  app.post('/api/posts/:id/comments/:commentId/like', (req, res) => {
    const postId = String(req.params.id || '');
    const commentId = String(req.params.commentId || '');
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const userId = session?.userId || (typeof req.body?.userId === 'string' ? req.body.userId : '');
    const existing = postsById.get(postId);
    if (!userId || !existing) {
      res.status(404).json({ ok: false, error: 'Publicação não encontrada.' });
      return;
    }
    const targetCmt = existing.comments.find((c) => c.id === commentId);
    if (!targetCmt) {
      res.status(404).json({ ok: false, error: 'Comentário não encontrado.' });
      return;
    }
    existing.comments = existing.comments.map((c) =>
      c.id === commentId ? { ...c, likedBy: toggleCommentLike(c.likedBy, userId) } : c
    );
    postsById.set(postId, existing);
    void upsertPostInDb(existing).catch((err) => logDbWriteError('post upsert', err));
    persistStore();
    broadcastSocialToEligibleUsers(
      existing.authorId,
      {
        kind: 'social:comment-like',
        postId,
        commentId,
        userId,
      },
      userId
    );
    res.json({ ok: true, post: existing });
  });

  app.delete('/api/posts/:id/comments/:commentId', (req, res) => {
    const postId = String(req.params.id || '');
    const commentId = String(req.params.commentId || '');
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const requesterId =
      session?.userId || (typeof req.query.userId === 'string' ? req.query.userId : '');
    const existing = postsById.get(postId);
    if (!existing) {
      res.status(404).json({ ok: false, error: 'Publicação não encontrada.' });
      return;
    }
    const targetCmt = existing.comments.find((c) => c.id === commentId);
    if (!targetCmt) {
      res.json({ ok: true, post: existing });
      return;
    }
    if (!canDeletePostComment(existing, targetCmt, requesterId)) {
      res.status(403).json({ ok: false, error: 'Sem permissão para remover este comentário.' });
      return;
    }
    existing.comments = existing.comments.filter((c) => c.id !== commentId);
    existing.pinnedCommentIds = (existing.pinnedCommentIds || []).filter((id) => id !== commentId);
    postsById.set(postId, existing);
    void upsertPostInDb(existing).catch((err) => logDbWriteError('post upsert', err));
    persistStore();
    broadcastSocialToEligibleUsers(existing.authorId, {
      kind: 'social:comment-delete',
      postId,
      commentId,
    });
    res.json({ ok: true, post: existing });
  });

  app.post('/api/posts/:id/comments/:commentId/pin', (req, res) => {
    const postId = String(req.params.id || '');
    const commentId = String(req.params.commentId || '');
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const requesterId =
      session?.userId || (typeof req.body?.userId === 'string' ? req.body.userId : '');
    const existing = postsById.get(postId);
    if (!existing) {
      res.status(404).json({ ok: false, error: 'Publicação não encontrada.' });
      return;
    }
    if (!requesterId || existing.authorId !== requesterId) {
      res.status(403).json({ ok: false, error: 'Apenas o dono da publicação pode fixar comentários.' });
      return;
    }
    if (!existing.comments.some((c) => c.id === commentId)) {
      res.status(404).json({ ok: false, error: 'Comentário não encontrado.' });
      return;
    }
    const pinResult = togglePinCommentId(existing.pinnedCommentIds, commentId, 3);
    if (pinResult.limitReached) {
      res.status(400).json({ ok: false, error: 'Limite de 3 comentários fixados atingido.' });
      return;
    }
    existing.pinnedCommentIds = pinResult.pinnedIds;
    postsById.set(postId, existing);
    void upsertPostInDb(existing).catch((err) => logDbWriteError('post upsert', err));
    persistStore();
    broadcastSocialToEligibleUsers(existing.authorId, {
      kind: 'social:comment-pin',
      postId,
      pinnedCommentIds: existing.pinnedCommentIds,
    });
    res.json({ ok: true, pinnedCommentIds: existing.pinnedCommentIds, post: existing });
  });

  app.patch('/api/posts/:id/comments-settings', (req, res) => {
    const postId = String(req.params.id || '');
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const requesterId =
      session?.userId || (typeof req.body?.userId === 'string' ? req.body.userId : '');
    const existing = postsById.get(postId);
    if (!existing) {
      res.status(404).json({ ok: false, error: 'Publicação não encontrada.' });
      return;
    }
    if (!requesterId || existing.authorId !== requesterId) {
      res.status(403).json({ ok: false, error: 'Apenas o dono da publicação pode configurar comentários.' });
      return;
    }
    const commentsDisabled = Boolean(req.body?.commentsDisabled);
    existing.commentsDisabled = commentsDisabled;
    postsById.set(postId, existing);
    void upsertPostInDb(existing).catch((err) => logDbWriteError('post upsert', err));
    persistStore();
    broadcastSocialToEligibleUsers(existing.authorId, {
      kind: 'social:post-settings',
      postId,
      commentsDisabled,
    });
    res.json({ ok: true, commentsDisabled, post: existing });
  });

  app.post('/api/posts/:id/poll-vote', (req, res) => {
    const postId = String(req.params.id || '');
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const userId = session?.userId;
    const optionId = typeof req.body?.optionId === 'string' ? req.body.optionId : '';
    const existing = postsById.get(postId);
    if (!userId || !existing || !existing.poll || !optionId) {
      res.status(400).json({ ok: false, error: 'Voto inválido.' });
      return;
    }
    const allowMultiple = existing.poll.allowMultiple;
    existing.poll = {
      ...existing.poll,
      options: existing.poll.options.map((opt) => {
        const voted = opt.voterIds.includes(userId);
        if (opt.id === optionId) {
          return {
            ...opt,
            voterIds: voted ? opt.voterIds.filter((v) => v !== userId) : [...opt.voterIds, userId],
          };
        }
        return allowMultiple ? opt : { ...opt, voterIds: opt.voterIds.filter((v) => v !== userId) };
      }),
    };
    postsById.set(postId, existing);
    void upsertPostInDb(existing).catch((err) => logDbWriteError('post upsert', err));
    persistStore();
    broadcastSocialToEligibleUsers(existing.authorId, {
      kind: 'social:post',
      post: existing,
    });
    res.json({ ok: true, post: existing });
  });

  // Stories endpoints
  app.get('/api/stories', (req, res) => {
    const authorId = typeof req.query.authorId === 'string' ? req.query.authorId.trim() : '';
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const viewerId = session?.userId || '';
    const now = Date.now();
    const profilesRec = getAllProfilesRecord();

    let list = Array.from(storiesById.values()).filter((s) => {
      if (!isStoryActive(s, now)) return false;
      const author = profilesRec[s.authorId];
      if (!author) return true;
      return canViewPrivateProfileContent(viewerId, author, followRelations);
    });
    if (authorId) {
      list = list.filter((s) => s.authorId === authorId);
    }
    list.sort((a, b) => b.timestamp - a.timestamp);
    res.json({ ok: true, stories: list });
  });

  app.post('/api/stories', (req, res) => {
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    const story = req.body?.story as StoryItem | undefined;
    if (!story || !story.id || !story.authorId) {
      res.status(400).json({ ok: false, error: 'Dados do story inválidos.' });
      return;
    }
    if (accountsById.has(story.authorId) && session?.userId !== story.authorId) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária para publicar story neste perfil.' });
      return;
    }
    if (session && session.userId !== story.authorId) {
      res.status(403).json({ ok: false, error: 'Sem permissão para publicar story em outro perfil.' });
      return;
    }
    const cleanStory: StoryItem = {
      ...story,
      viewedBy: Array.isArray(story.viewedBy) ? story.viewedBy : [],
    };
    storiesById.set(cleanStory.id, cleanStory);
    void upsertStoryInDb(cleanStory).catch((err) => logDbWriteError('story upsert', err));

    const authorProfile = accountsById.get(cleanStory.authorId)?.profile || globalDirectory.get(cleanStory.authorId);
    if (authorProfile) {
      notifyAcceptedFollowersOnNewContent(authorProfile, 'story', undefined, cleanStory.text);
    }

    void flushStoreAsync();
    broadcastSocialToEligibleUsers(cleanStory.authorId, { kind: 'social:story', story: cleanStory });
    res.status(201).json({ ok: true, story: cleanStory });
  });

  app.delete('/api/stories/:id', (req, res) => {
    const storyId = String(req.params.id || '');
    const existing = storiesById.get(storyId);
    if (!existing) {
      res.json({ ok: true });
      return;
    }
    const token = extractBearerToken(req);
    const session = getSessionByToken(token);
    if (accountsById.has(existing.authorId) && session?.userId !== existing.authorId) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária para apagar este story.' });
      return;
    }
    const requesterId =
      session?.userId || (typeof req.query.authorId === 'string' ? req.query.authorId : '');

    if (!canDeleteStory(existing, requesterId)) {
      res.status(403).json({ ok: false, error: 'Somente o autor pode apagar o próprio story.' });
      return;
    }

    storiesById.delete(storyId);
    void deleteStoryInDb(storyId).catch((err) => logDbWriteError('story delete', err));
    void flushStoreAsync();
    broadcastSocialToEligibleUsers(existing.authorId, { kind: 'social:story-delete', storyId });
    res.json({ ok: true });
  });

  app.get('/api/rooms/:code/status', (req, res) => {
    const code = normalizeRoomCode(String(req.params.code || ''));
    if (!isValidRoomCode(code)) {
      res.status(400).json({ ok: false, error: 'Código de acesso inválido.' });
      return;
    }
    const room = rooms.get(code);
    res.json({
      ok: true,
      roomCode: code,
      active: Boolean(room),
      peerCount: room ? room.peers.size : 0,
      hostPeerId: room?.hostPeerId ?? null,
    });
  });

  app.get('/api/network/info', (_req, res) => {
    const interfaces = os.networkInterfaces();
    const lanAddresses: Array<{ interfaceName: string; ip: string; url: string }> = [];
    for (const [name, list] of Object.entries(interfaces)) {
      if (!list) continue;
      for (const info of list) {
        if (info.family === 'IPv4' && !info.internal && info.address) {
          lanAddresses.push({
            interfaceName: name,
            ip: info.address,
            url: `http://${info.address}:${PORT}`,
          });
        }
      }
    }
    res.json({
      ok: true,
      serverTime: Date.now(),
      port: PORT,
      lanAddresses,
    });
  });

  const server = http.createServer(app);
  server.on('connection', (socket) => {
    socket.setNoDelay?.(true);
  });
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 45 * 1024 * 1024,
    perMessageDeflate: false,
  });

  wss.on('connection', (ws) => {
    let boundRoomCode: string | null = null;
    let boundPeerId: string | null = null;
    let boundGlobalPeerId: string | null = null;
    let boundUserId: string | null = null;

    const bindSocketToUser = (userId: string) => {
      if (!userId) return;
      if (boundUserId && boundUserId !== userId) {
        userSockets.get(boundUserId)?.delete(ws);
      }
      boundUserId = userId;
      let set = userSockets.get(userId);
      if (!set) {
        set = new Set<WebSocket>();
        userSockets.set(userId, set);
      }
      set.add(ws);
    };

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'user:subscribe') {
        const tok = typeof msg.token === 'string' ? msg.token : '';
        const applySubscribe = () => {
          const sess = getSessionByToken(tok);
          const verifiedUserId = sess?.userId;
          if (verifiedUserId) {
            bindSocketToUser(verifiedUserId);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'user:subscribed', userId: verifiedUserId }));
              if (msg.skipSync !== true) {
                sendChatSyncToSocket(ws, verifiedUserId);
              }
            }
          }
        };
        if (tok && !getSessionByToken(tok) && isSqlConfigured()) {
          void ensureCloudSqlHydrated().then(applySubscribe, applySubscribe);
        } else {
          applySubscribe();
        }
        return;
      }

      if (type === 'global:register') {
        const tok = typeof msg.token === 'string' ? msg.token : '';
        const sess = getSessionByToken(tok);
        if (sess?.userId) {
          bindSocketToUser(sess.userId);
        }

        const rawPeer = msg.peer as Partial<PeerNode> | undefined;
        if (!rawPeer || typeof rawPeer.peerId !== 'string' || !rawPeer.peerId) {
          return;
        }
        const now = Date.now();
        const existingGlobal = globalMeshPeers.get(rawPeer.peerId);
        const latencyMs = typeof rawPeer.latencyMs === 'number' ? Math.max(0, Math.round(rawPeer.latencyMs)) : existingGlobal?.peer.latencyMs;
        const networkType = typeof rawPeer.networkType === 'string' ? rawPeer.networkType.slice(0, 24) : existingGlobal?.peer.networkType || 'wifi';
        const joinedAt = existingGlobal?.peer.joinedAt ?? (typeof rawPeer.joinedAt === 'number' ? rawPeer.joinedAt : now);

        const peer: PeerNode = {
          peerId: rawPeer.peerId,
          userId: typeof rawPeer.userId === 'string' ? rawPeer.userId : rawPeer.peerId,
          appId: typeof rawPeer.appId === 'string' ? rawPeer.appId : undefined,
          name: typeof rawPeer.name === 'string' ? rawPeer.name.slice(0, 60) : 'Dispositivo',
          handle: typeof rawPeer.handle === 'string' ? rawPeer.handle.slice(0, 40) : 'usuario',
          avatarUrl: typeof rawPeer.avatarUrl === 'string' ? rawPeer.avatarUrl : '',
          accentColor: typeof rawPeer.accentColor === 'string' ? rawPeer.accentColor : '#7c5cff',
          joinedAt,
          lastHeartbeat: now,
          latencyMs,
          networkType,
          connectionScore: computeConnectionScore(latencyMs, networkType, now, joinedAt),
          isHost: false,
          connectionType: 'webrtc',
          deviceLabel: typeof rawPeer.deviceLabel === 'string' ? rawPeer.deviceLabel.slice(0, 40) : 'Web',
        };

        boundGlobalPeerId = peer.peerId;
        socketPeerIds.set(ws, peer.peerId);
        globalMeshPeers.set(peer.peerId, { ws, peer });

        if (!globalHostPeerId || !globalMeshPeers.has(globalHostPeerId)) {
          const all = Array.from(globalMeshPeers.values()).map((e) => e.peer);
          const elected = electNextHost(all);
          globalHostPeerId = elected ? elected.peerId : peer.peerId;
        }

        const serialized = getSerializedGlobalPeers();
        for (const p of serialized) {
          const entry = globalMeshPeers.get(p.peerId);
          if (entry) entry.peer = p;
        }
        broadcastGlobalMesh({
          type: 'global:peers',
          hostPeerId: globalHostPeerId,
          peers: serialized,
        });
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'directory:sync',
              directory: Array.from(globalDirectory.values()).map((p) => enrichProfile(p)),
            })
          );
        }
        return;
      }

      if (type === 'ping') {
        const now = Date.now();
        const latencyMs = typeof msg.latencyMs === 'number' ? Math.max(0, Math.round(msg.latencyMs)) : undefined;
        const networkType = typeof msg.networkType === 'string' ? msg.networkType.slice(0, 24) : undefined;

        if (boundGlobalPeerId) {
          const gEntry = globalMeshPeers.get(boundGlobalPeerId);
          if (gEntry) {
            if (latencyMs !== undefined) gEntry.peer.latencyMs = latencyMs;
            if (networkType) gEntry.peer.networkType = networkType;
            gEntry.peer.lastHeartbeat = now;
            gEntry.peer.connectionScore = computeConnectionScore(
              gEntry.peer.latencyMs,
              gEntry.peer.networkType,
              now,
              gEntry.peer.joinedAt
            );
            maybePromoteGlobalBestHost();
          }
        }

        if (boundRoomCode && boundPeerId) {
          const room = rooms.get(boundRoomCode);
          const entry = room?.peers.get(boundPeerId);
          if (room && entry) {
            if (latencyMs !== undefined) entry.peer.latencyMs = latencyMs;
            if (networkType) entry.peer.networkType = networkType;
            entry.peer.lastHeartbeat = now;
            entry.peer.connectionScore = computeConnectionScore(
              entry.peer.latencyMs,
              entry.peer.networkType,
              now,
              entry.peer.joinedAt
            );
            if (shouldAutoPromoteRoomHost(room.roomCode)) {
              maybePromoteRoomBestHost(room);
            }
          }
        }
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'pong',
              clientSentAt: typeof msg.clientSentAt === 'number' ? msg.clientSentAt : undefined,
              timestamp: now,
            })
          );
        }
        return;
      }

      if (type === 'leave') {
        if (boundRoomCode && boundPeerId) {
          handlePeerLeave(boundRoomCode, boundPeerId);
          boundRoomCode = null;
          boundPeerId = null;
        }
        return;
      }

      if (type === 'directory:register') {
        const prof = msg.profile as Partial<UserProfile> | undefined;
        if (
          prof &&
          typeof prof.id === 'string' &&
          prof.id !== 'user-draft' &&
          typeof prof.name === 'string' &&
          prof.name.trim().length > 0
        ) {
          const existing = globalDirectory.get(prof.id);
          const nextDirProfile: UserProfile = {
            ...(existing || {}),
            id: prof.id,
            appId: typeof prof.appId === 'string' ? prof.appId : existing?.appId || 'USR-0000-W',
            name: prof.name.slice(0, 60),
            handle: typeof prof.handle === 'string' ? prof.handle.slice(0, 40) : existing?.handle || 'usuario',
            handleEditedCount:
              typeof prof.handleEditedCount === 'number'
                ? prof.handleEditedCount
                : existing?.handleEditedCount || 0,
            bio: typeof prof.bio === 'string' ? prof.bio.slice(0, 240) : existing?.bio || '',
            quickStatus:
              typeof prof.quickStatus === 'string'
                ? prof.quickStatus.slice(0, 80)
                : existing?.quickStatus,
            status:
              prof.status === 'online' || prof.status === 'away' || prof.status === 'busy' || prof.status === 'offline'
                ? prof.status
                : existing?.status || 'online',
            email: typeof prof.email === 'string' ? prof.email.slice(0, 120) : existing?.email,
            phone: typeof prof.phone === 'string' ? prof.phone.slice(0, 40) : existing?.phone,
            avatarUrl: typeof prof.avatarUrl === 'string' ? prof.avatarUrl : existing?.avatarUrl || '',
            avatarFrame: typeof prof.avatarFrame === 'string' ? (prof.avatarFrame as UserProfile['avatarFrame']) : existing?.avatarFrame,
            coverUrl:
              typeof prof.coverUrl === 'string'
                ? prof.coverUrl.trim()
                  ? isSafeMediaUrl(prof.coverUrl.trim())
                    ? prof.coverUrl.trim()
                    : existing?.coverUrl
                  : ''
                : existing?.coverUrl,
            coverPreset: typeof prof.coverPreset === 'string' ? prof.coverPreset : existing?.coverPreset,
            coverPositionY: typeof prof.coverPositionY === 'number' ? prof.coverPositionY : existing?.coverPositionY,
            location: typeof prof.location === 'string' ? prof.location : existing?.location,
            links: Array.isArray(prof.links) ? prof.links : existing?.links,
            accentColor: typeof prof.accentColor === 'string' ? prof.accentColor : existing?.accentColor || '#7c5cff',
            isPrivate: typeof prof.isPrivate === 'boolean' ? prof.isPrivate : existing?.isPrivate ?? false,
            isVerified: typeof prof.isVerified === 'boolean' ? prof.isVerified : existing?.isVerified,
            verifiedPalette: typeof prof.verifiedPalette === 'string' ? (prof.verifiedPalette as UserProfile['verifiedPalette']) : existing?.verifiedPalette,
            joinedAt: typeof prof.joinedAt === 'number' ? prof.joinedAt : existing?.joinedAt || Date.now(),
            thoughtBubble: prof.thoughtBubble !== undefined ? prof.thoughtBubble : existing?.thoughtBubble ?? null,
          };
          if (accountsById.has(prof.id) && boundUserId !== prof.id) {
            const authoritative = globalDirectory.get(prof.id) || accountsById.get(prof.id)?.profile;
            if (authoritative && ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'directory:sync',
                  directory: [enrichProfile(authoritative)],
                })
              );
            }
            return;
          }
          globalDirectory.set(prof.id, nextDirProfile);
          broadcastProfileUpdate(nextDirProfile, ws);
        }
        return;
      }

      if (type === 'join') {
        const rawCode = typeof msg.roomCode === 'string' ? msg.roomCode : '';
        const roomCode = normalizeRoomCode(rawCode);
        if (!isValidRoomCode(roomCode)) {
          ws.send(JSON.stringify({ type: 'error', message: 'Código de sala inválido.' }));
          return;
        }

        const rawPeer = msg.peer as Partial<PeerNode> | undefined;
        if (!rawPeer || typeof rawPeer.peerId !== 'string' || !rawPeer.peerId) {
          return;
        }

        if (boundRoomCode && boundPeerId && boundRoomCode !== roomCode) {
          handlePeerLeave(boundRoomCode, boundPeerId);
        }

        const room = getOrCreateRoom(roomCode);
        const isFirstOrCreator = room.peers.size === 0 || !room.hostPeerId;
        if (isFirstOrCreator) {
          room.hostPeerId = rawPeer.peerId;
        }

        const now = Date.now();
        const latencyMs = typeof rawPeer.latencyMs === 'number' ? Math.max(0, Math.round(rawPeer.latencyMs)) : undefined;
        const networkType = typeof rawPeer.networkType === 'string' ? rawPeer.networkType.slice(0, 24) : 'wifi';
        const joinedAt = typeof rawPeer.joinedAt === 'number' ? rawPeer.joinedAt : now;

        const peer: PeerNode = {
          peerId: rawPeer.peerId,
          userId: typeof rawPeer.userId === 'string' ? rawPeer.userId : rawPeer.peerId,
          appId: typeof rawPeer.appId === 'string' ? rawPeer.appId : undefined,
          name: typeof rawPeer.name === 'string' ? rawPeer.name.slice(0, 60) : 'Dispositivo',
          handle: typeof rawPeer.handle === 'string' ? rawPeer.handle.slice(0, 40) : 'usuario',
          avatarUrl: typeof rawPeer.avatarUrl === 'string' ? rawPeer.avatarUrl : '',
          accentColor: typeof rawPeer.accentColor === 'string' ? rawPeer.accentColor : '#7c5cff',
          joinedAt,
          lastHeartbeat: now,
          latencyMs,
          networkType,
          connectionScore: computeConnectionScore(latencyMs, networkType, now, joinedAt),
          isHost: room.hostPeerId === rawPeer.peerId,
          connectionType: room.hostPeerId === rawPeer.peerId ? 'host' : 'webrtc',
          deviceLabel: typeof rawPeer.deviceLabel === 'string' ? rawPeer.deviceLabel.slice(0, 40) : 'Web',
        };

        boundRoomCode = roomCode;
        boundPeerId = peer.peerId;
        socketPeerIds.set(ws, peer.peerId);
        room.peers.set(peer.peerId, { ws, peer });

        // Ensure group membership & persist updated memberIds when joining a non-DM group
        const existingSrvGroup = serverGroups.get(roomCode);
        if (existingSrvGroup && existingSrvGroup.kind !== 'dm') {
          const actorUid = boundUserId || peer.userId;
          if (actorUid && !existingSrvGroup.memberIds?.includes(actorUid)) {
            upsertServerGroup(roomCode, existingSrvGroup, actorUid);
            syncGroupToDb(roomCode);
            persistStore();
          }
        }

        const serializedPeers = getSerializedPeers(room);
        ws.send(
          JSON.stringify({
            type: 'joined',
            roomCode,
            hostPeerId: room.hostPeerId,
            isHost: room.hostPeerId === peer.peerId,
            peers: serializedPeers,
            group: serverGroups.get(roomCode) || null,
            messages: serverMessagesByRoom.get(roomCode) || [],
            roomVersion: getRoomVersion(roomCode),
          })
        );

        broadcastToRoom(
          room,
          {
            type: 'peers:update',
            roomCode,
            hostPeerId: room.hostPeerId,
            peers: serializedPeers,
          },
          peer.peerId
        );

        if (room.hostPeerId && room.hostPeerId !== peer.peerId) {
          sendToPeer(room, room.hostPeerId, {
            type: 'sync:request',
            roomCode,
            requesterPeerId: peer.peerId,
          });
        }
        return;
      }

      if (type === 'group:leave') {
        const leaveCode = typeof msg.roomCode === 'string' ? normalizeRoomCode(msg.roomCode) : '';
        const uid = boundUserId || (typeof msg.userId === 'string' ? msg.userId : '');
        if (leaveCode && uid && (!accountsById.has(uid) || boundUserId === uid)) {
          const grp = serverGroups.get(leaveCode);
          if (grp && grp.kind === 'group') {
            const updatedGroup: GroupConfig = {
              ...grp,
              memberIds: (grp.memberIds || []).filter((id) => id !== uid),
              adminIds: (grp.adminIds || []).filter((id) => id !== uid),
              updatedAt: Date.now(),
            };
            serverGroups.set(leaveCode, updatedGroup);
            bumpRoomVersion(leaveCode);
            syncGroupToDb(leaveCode);
            persistStore();
            const leavePayload = JSON.stringify({
              type: 'mesh:event',
              eventId: `srv-leave-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              event: { kind: 'group:config', config: updatedGroup },
              fromPeerId: uid,
              roomCode: leaveCode,
              roomGroup: updatedGroup,
              timestamp: Date.now(),
            });
            const delivered = new Set<WebSocket>([ws]);
            const targetRoom = rooms.get(leaveCode);
            const roomUserIds: string[] = [];
            if (targetRoom) {
              for (const entry of targetRoom.peers.values()) {
                if (entry.peer.userId) roomUserIds.push(entry.peer.userId);
                if (delivered.has(entry.ws)) continue;
                delivered.add(entry.ws);
                if (entry.ws.readyState === WebSocket.OPEN) entry.ws.send(leavePayload);
              }
            }
            const recipients = resolveChatEventRecipients(updatedGroup, null, roomUserIds, updatedGroup.memberIds || []);
            for (const targetUid of recipients) {
              for (const sock of getAllSocketsForUser(targetUid)) {
                if (delivered.has(sock)) continue;
                delivered.add(sock);
                if (sock.readyState === WebSocket.OPEN) sock.send(leavePayload);
              }
            }
          }
        }
        return;
      }

      if (type === 'chat:typing') {
        const targetRoomCode =
          typeof msg.roomCode === 'string' && msg.roomCode.trim()
            ? normalizeRoomCode(msg.roomCode)
            : boundRoomCode;
        if (!targetRoomCode) return;
        const fromPeer = boundPeerId || boundGlobalPeerId || '';
        const typingPayload = JSON.stringify({
          ...msg,
          fromPeerId: fromPeer,
          roomCode: targetRoomCode,
        });
        const deliveredSockets = new Set<WebSocket>([ws]);
        const targetRoom = rooms.get(targetRoomCode);
        if (targetRoom) {
          for (const entry of targetRoom.peers.values()) {
            if (deliveredSockets.has(entry.ws)) continue;
            deliveredSockets.add(entry.ws);
            if (entry.ws.readyState === WebSocket.OPEN) entry.ws.send(typingPayload);
          }
        }
        const srvGrp = serverGroups.get(targetRoomCode);
        if (srvGrp) {
          const recipients = resolveChatEventRecipients(srvGrp, null, [], []);
          for (const uid of recipients) {
            for (const sock of getAllSocketsForUser(uid)) {
              if (deliveredSockets.has(sock)) continue;
              deliveredSockets.add(sock);
              if (sock.readyState === WebSocket.OPEN) sock.send(typingPayload);
            }
          }
        }
        return;
      }

      if (type === 'mesh:event') {
        const innerEvent = msg.event as Record<string, unknown> | undefined;
        const evKind = typeof innerEvent?.kind === 'string' ? innerEvent.kind : '';
        const fromPeer = boundPeerId || boundGlobalPeerId || '';
        const deliveredSockets = new Set<WebSocket>([ws]);
        const outboundBase = {
          ...msg,
          fromPeerId: fromPeer,
          roomCode: boundRoomCode || undefined,
        };

        // 1. Live global profile & thought broadcasts to ALL connected users (with spoofing guard & persistence)
        if ((evKind === 'profile:update' || evKind === 'profile:thought') && innerEvent) {
          let outboundEvent: Record<string, unknown> = innerEvent;
          if (evKind === 'profile:update' && innerEvent?.profile) {
            const rawP = innerEvent.profile as UserProfile;
            if (!rawP.id || rawP.id === 'user-draft') return;
            if (accountsById.has(rawP.id) && boundUserId !== rawP.id) return;
            const prevDir = globalDirectory.get(rawP.id);
            const validStatuses = new Set(['online', 'away', 'busy', 'offline']);
            const safeCoverUrl =
              typeof rawP.coverUrl === 'string'
                ? rawP.coverUrl.trim()
                  ? isSafeMediaUrl(rawP.coverUrl.trim())
                    ? rawP.coverUrl.trim()
                    : prevDir?.coverUrl
                  : ''
                : prevDir?.coverUrl;
            const sanitizedPatch: UserProfile = {
              ...(prevDir || {}),
              ...rawP,
              bio: typeof rawP.bio === 'string' ? rawP.bio.slice(0, 240) : prevDir?.bio || '',
              quickStatus:
                typeof rawP.quickStatus === 'string'
                  ? rawP.quickStatus.slice(0, 80)
                  : prevDir?.quickStatus,
              status:
                typeof rawP.status === 'string' && validStatuses.has(rawP.status)
                  ? rawP.status
                  : prevDir?.status || 'online',
              email: typeof rawP.email === 'string' ? rawP.email.slice(0, 120) : prevDir?.email,
              phone: typeof rawP.phone === 'string' ? rawP.phone.slice(0, 40) : prevDir?.phone,
              coverUrl: safeCoverUrl,
              coverPositionY:
                typeof rawP.coverPositionY === 'number'
                  ? Math.max(0, Math.min(100, Math.round(rawP.coverPositionY)))
                  : prevDir?.coverPositionY ?? 50,
            };
            const acc = accountsById.get(rawP.id);
            if (acc && boundUserId === rawP.id) {
              acc.profile = { ...acc.profile, ...sanitizedPatch };
              acc.updatedAt = Date.now();
              accountsById.set(rawP.id, acc);
              syncAccountToDb(acc);
              persistStore();
            }
            const enrichedProfile = enrichProfile(sanitizedPatch);
            globalDirectory.set(rawP.id, enrichedProfile);
            outboundEvent = { kind: 'profile:update', profile: enrichedProfile };

            // Refresh live online peer metadata so member badges & lists reflect renames/avatars immediately
            let globalPeerChanged = false;
            for (const entry of globalMeshPeers.values()) {
              if (entry.peer.userId === rawP.id) {
                entry.peer = {
                  ...entry.peer,
                  name: enrichedProfile.name || entry.peer.name,
                  handle: enrichedProfile.handle || entry.peer.handle,
                  avatarUrl: enrichedProfile.avatarUrl ?? entry.peer.avatarUrl,
                  accentColor: enrichedProfile.accentColor || entry.peer.accentColor,
                };
                globalPeerChanged = true;
              }
            }
            if (globalPeerChanged) {
              broadcastGlobalMesh({
                type: 'global:peers',
                hostPeerId: globalHostPeerId,
                peers: getSerializedGlobalPeers(),
              });
            }
            for (const room of rooms.values()) {
              let roomChanged = false;
              for (const entry of room.peers.values()) {
                if (entry.peer.userId === rawP.id) {
                  entry.peer = {
                    ...entry.peer,
                    name: enrichedProfile.name || entry.peer.name,
                    handle: enrichedProfile.handle || entry.peer.handle,
                    avatarUrl: enrichedProfile.avatarUrl ?? entry.peer.avatarUrl,
                    accentColor: enrichedProfile.accentColor || entry.peer.accentColor,
                  };
                  roomChanged = true;
                }
              }
              if (roomChanged) {
                broadcastToRoom(room, {
                  type: 'peers:update',
                  roomCode: room.roomCode,
                  hostPeerId: room.hostPeerId,
                  peers: getSerializedPeers(room),
                });
              }
            }
          } else if (evKind === 'profile:thought' && typeof innerEvent?.userId === 'string') {
            const uid = innerEvent.userId;
            if (accountsById.has(uid) && boundUserId !== uid) return;
            const thoughtBubble = (innerEvent.thoughtBubble as UserProfile['thoughtBubble']) ?? null;
            const existingDir = globalDirectory.get(uid);
            if (existingDir) {
              globalDirectory.set(uid, {
                ...existingDir,
                thoughtBubble,
              });
            }
            const acc = accountsById.get(uid);
            if (acc && boundUserId === uid) {
              acc.profile = { ...acc.profile, thoughtBubble };
              acc.updatedAt = Date.now();
              accountsById.set(uid, acc);
              syncAccountToDb(acc);
              persistStore();
            }
          }
          const outboundPayload = JSON.stringify({ ...outboundBase, event: outboundEvent });
          for (const targetUid of getAllConnectedUserIds()) {
            for (const sock of getAllSocketsForUser(targetUid)) {
              if (deliveredSockets.has(sock)) continue;
              deliveredSockets.add(sock);
              if (sock.readyState === WebSocket.OPEN) sock.send(outboundPayload);
            }
          }
          return;
        }

        // 2. Live global social broadcasts (posts, edits, deletes, stories, likes, comments, reposts)
        if (shouldBroadcastGloballyEvent(evKind)) {
          const postObj = innerEvent?.post as SocialPost | undefined;
          const storyObj = innerEvent?.story as StoryItem | undefined;
          const authorId =
            postObj?.authorId ||
            storyObj?.authorId ||
            (typeof innerEvent?.userId === 'string' ? innerEvent.userId : '') ||
            boundUserId ||
            '';
          const authorProfile = authorId
            ? accountsById.get(authorId)?.profile || globalDirectory.get(authorId)
            : undefined;
          const isPrivate = authorProfile ? Boolean(authorProfile.isPrivate) : false;
          const outboundPayload = JSON.stringify(outboundBase);

          for (const targetUid of getAllConnectedUserIds()) {
            const eligible =
              !isPrivate ||
              !authorId ||
              targetUid === authorId ||
              followRelations.some(
                (r) => r.fromUserId === targetUid && r.toUserId === authorId && r.status === 'accepted'
              );
            if (!eligible) continue;
            for (const sock of getAllSocketsForUser(targetUid)) {
              if (deliveredSockets.has(sock)) continue;
              deliveredSockets.add(sock);
              if (sock.readyState === WebSocket.OPEN) sock.send(outboundPayload);
            }
          }
          return;
        }

        // 3. Authoritative chat persistence + cross-room / group / DM routing
        if (isChatMeshEventKind(evKind) && innerEvent) {
          const evId = typeof msg.eventId === 'string' ? msg.eventId : '';
          const targetRoomCode = extractRoomCodeFromEvent(innerEvent, boundRoomCode);
          if (evId && !recordSeenEventId(seenServerEventIds, evId)) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'mesh:ack',
                  eventId: evId,
                  duplicate: true,
                  roomCode: targetRoomCode || boundRoomCode || undefined,
                  roomVersion: targetRoomCode ? getRoomVersion(targetRoomCode) : undefined,
                })
              );
            }
            return;
          }
          const explicitTargets = Array.isArray(msg.targetUserIds)
            ? msg.targetUserIds.filter((uid): uid is string => typeof uid === 'string' && Boolean(uid))
            : [];
          const msgRoomGroup = msg.roomGroup as GroupConfig | undefined;
          const actorUserId =
            boundUserId ||
            (typeof (innerEvent.message as { senderId?: unknown } | undefined)?.senderId === 'string'
              ? (innerEvent.message as { senderId: string }).senderId
              : typeof innerEvent.userId === 'string'
              ? innerEvent.userId
              : null);

          let authoritativeGroup: GroupConfig | undefined = targetRoomCode
            ? serverGroups.get(targetRoomCode)
            : undefined;

          let roomVersionForAck: number | undefined;
          if (targetRoomCode) {
            if (evKind === 'group:config' && innerEvent.config) {
              authoritativeGroup = upsertServerGroup(
                targetRoomCode,
                innerEvent.config as Partial<GroupConfig>,
                actorUserId
              );
            } else if (msgRoomGroup && msgRoomGroup.roomCode) {
              authoritativeGroup = upsertServerGroup(
                targetRoomCode,
                msgRoomGroup,
                actorUserId
              );
            } else if (!authoritativeGroup && evKind === 'chat:message' && innerEvent.message) {
              const chatMsg = innerEvent.message as ChatMessage;
              const isDm = isPrivateDmRoom(targetRoomCode);
              const dmIds = isDm
                ? Array.from(new Set([chatMsg.senderId, ...explicitTargets].filter(Boolean)))
                : undefined;
              authoritativeGroup = upsertServerGroup(
                targetRoomCode,
                {
                  roomCode: targetRoomCode,
                  kind: isDm ? 'dm' : 'group',
                  dmParticipantIds: dmIds,
                  name: isDm ? chatMsg.senderName : `Grupo ${targetRoomCode}`,
                  avatarUrl: isDm ? chatMsg.senderAvatar : '',
                  creatorId: chatMsg.senderId,
                  memberIds: [chatMsg.senderId, ...explicitTargets].filter(Boolean),
                },
                actorUserId
              );
            } else if (authoritativeGroup && actorUserId && !authoritativeGroup.memberIds?.includes(actorUserId)) {
              authoritativeGroup = upsertServerGroup(targetRoomCode, authoritativeGroup, actorUserId);
            }

            const prevMsgsForDb = evKind !== 'group:config' ? serverMessagesByRoom.get(targetRoomCode) || [] : [];
            let nextMsgsForDb: ChatMessage[] = prevMsgsForDb;
            if (evKind !== 'group:config') {
              const nextMsgs = applyChatEventToMessages(prevMsgsForDb, innerEvent, targetRoomCode);
              nextMsgsForDb = nextMsgs;
              serverMessagesByRoom.set(targetRoomCode, nextMsgs);
              if (evKind === 'chat:delete' && typeof innerEvent.messageId === 'string' && innerEvent.messageId) {
                deletedMessageIdsByRoom.set(
                  targetRoomCode,
                  recordDeletedMessageId(deletedMessageIdsByRoom.get(targetRoomCode), innerEvent.messageId)
                );
              }
            }
            const bumpedVersion = bumpRoomVersion(targetRoomCode);
            syncChatEventToDb(targetRoomCode, evKind, innerEvent, prevMsgsForDb, nextMsgsForDb);
            roomVersionForAck = bumpedVersion;
          }
          const roomVersion = roomVersionForAck;

          const echoEvent = stripEventMediaForEcho(evKind, innerEvent);
          const echoGroup =
            evKind === 'group:config'
              ? authoritativeGroup || msgRoomGroup || undefined
              : stripGroupImagesForEcho(authoritativeGroup || msgRoomGroup);

          const outboundPayload = JSON.stringify({
            ...outboundBase,
            event: echoEvent,
            roomCode: targetRoomCode || boundRoomCode || undefined,
            roomVersion,
            roomGroup: echoGroup,
          });

          const targetRoom = targetRoomCode ? rooms.get(targetRoomCode) : undefined;
          const roomPeerUserIds: string[] = [];
          if (targetRoom) {
            for (const [pid, entry] of targetRoom.peers.entries()) {
              if (entry.peer.userId) roomPeerUserIds.push(entry.peer.userId);
              if (pid === boundPeerId || deliveredSockets.has(entry.ws)) continue;
              deliveredSockets.add(entry.ws);
              if (entry.ws.readyState === WebSocket.OPEN) {
                entry.ws.send(outboundPayload);
              }
            }
          }

          const recipientIds = resolveChatEventRecipients(
            authoritativeGroup || msgRoomGroup,
            innerEvent,
            roomPeerUserIds,
            explicitTargets
          );
          for (const uid of recipientIds) {
            for (const sock of getAllSocketsForUser(uid)) {
              if (deliveredSockets.has(sock)) continue;
              deliveredSockets.add(sock);
              if (sock.readyState === WebSocket.OPEN) {
                sock.send(outboundPayload);
              }
            }
          }

          if (evId && ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'mesh:ack',
                eventId: evId,
                roomCode: targetRoomCode || boundRoomCode || undefined,
                roomVersion,
              })
            );
          }

          if (targetRoomCode) {
            persistStore();
            if (evKind === 'chat:message' && innerEvent.message) {
              dispatchChatPushNotifications({
                message: innerEvent.message as ChatMessage,
                roomCode: targetRoomCode,
                group: authoritativeGroup || msgRoomGroup || null,
                recipientIds,
              });
            }
          }
          return;
        }

        // 4. Fallback room broadcast for any other custom event
        const fallbackPayload = JSON.stringify(outboundBase);
        const activeRoom = boundRoomCode ? rooms.get(boundRoomCode) : undefined;
        if (activeRoom) {
          for (const [pid, entry] of activeRoom.peers.entries()) {
            if (pid === boundPeerId || deliveredSockets.has(entry.ws)) continue;
            deliveredSockets.add(entry.ws);
            if (entry.ws.readyState === WebSocket.OPEN) {
              entry.ws.send(fallbackPayload);
            }
          }
        }
        return;
      }

      if (type === 'file:code-chunk') {
        const transferId = typeof msg.transferId === 'string' ? msg.transferId.trim() : '';
        const messageId = typeof msg.messageId === 'string' ? msg.messageId : '';
        const attachmentId = typeof msg.attachmentId === 'string' ? msg.attachmentId : '';
        const chunkIndex = typeof msg.chunkIndex === 'number' ? msg.chunkIndex : -1;
        const totalChunks = typeof msg.totalChunks === 'number' ? msg.totalChunks : -1;
        const data = typeof msg.data === 'string' ? msg.data : '';
        if (
          !SAFE_TRANSFER_ID_RE.test(transferId) ||
          !messageId ||
          !attachmentId ||
          chunkIndex < 0 ||
          totalChunks < 1 ||
          chunkIndex >= totalChunks ||
          !data ||
          data.length > 512 * 1024
        ) {
          return;
        }
        const rawRoomCode = typeof msg.roomCode === 'string' ? normalizeRoomCode(msg.roomCode) : '';
        const targetRoomCode = rawRoomCode || boundRoomCode || '';
        const explicitTargets = Array.isArray(msg.targetUserIds)
          ? msg.targetUserIds.filter((uid): uid is string => typeof uid === 'string' && Boolean(uid))
          : [];
        const fromPeerId = boundPeerId || boundGlobalPeerId || 'peer';
        const outboundPayload = JSON.stringify({
          type: 'file:code-chunk',
          roomCode: targetRoomCode || undefined,
          messageId,
          attachmentId,
          transferId,
          chunkIndex,
          totalChunks,
          data,
          fromPeerId,
        });

        const deliveredSockets = new Set<WebSocket>([ws]);
        const targetRoom = targetRoomCode ? rooms.get(targetRoomCode) : undefined;
        const roomPeerUserIds: string[] = [];
        if (targetRoom) {
          for (const [pid, entry] of targetRoom.peers.entries()) {
            if (entry.peer.userId) roomPeerUserIds.push(entry.peer.userId);
            if (pid === boundPeerId || deliveredSockets.has(entry.ws)) continue;
            deliveredSockets.add(entry.ws);
            if (entry.ws.readyState === WebSocket.OPEN) {
              entry.ws.send(outboundPayload);
            }
          }
        }
        const authoritativeGroup = targetRoomCode ? serverGroups.get(targetRoomCode) : undefined;
        const recipientSet = new Set<string>([
          ...explicitTargets,
          ...(authoritativeGroup?.memberIds || []),
          ...(authoritativeGroup?.dmParticipantIds || []),
        ]);
        for (const uid of recipientSet) {
          if (!uid) continue;
          for (const sock of getAllSocketsForUser(uid)) {
            if (deliveredSockets.has(sock)) continue;
            deliveredSockets.add(sock);
            if (sock.readyState === WebSocket.OPEN) {
              sock.send(outboundPayload);
            }
          }
        }

        // Assemble server-side asynchronously (never blocks relay of other chunks)
        const assembled = serverCodeAssembler.addChunk({
          transferId,
          chunkIndex,
          totalChunks,
          data,
        });
        if (assembled.complete && assembled.code) {
          cacheMediaCodePacket(transferId, assembled.code);
        }
        if (chunkIndex % 25 === 0) {
          serverCodeAssembler.pruneStale();
        }
        if (ws.readyState === WebSocket.OPEN && chunkIndex === totalChunks - 1) {
          ws.send(JSON.stringify({ type: 'file:chunk-ack', transferId, chunkIndex }));
        }
        return;
      }

      if (type === 'webrtc:signal') {
        const targetPeerId = typeof msg.targetPeerId === 'string' ? msg.targetPeerId : '';
        const senderPeerId = boundPeerId || boundGlobalPeerId || '';
        if (targetPeerId && senderPeerId) {
          const currentRoom = boundRoomCode ? rooms.get(boundRoomCode) : undefined;
          let targetEntry = currentRoom?.peers.get(targetPeerId) || globalMeshPeers.get(targetPeerId);
          if (!targetEntry) {
            for (const candidateRoom of rooms.values()) {
              const found = candidateRoom.peers.get(targetPeerId);
              if (found) {
                targetEntry = found;
                break;
              }
            }
          }
          if (targetEntry && targetEntry.ws.readyState === WebSocket.OPEN) {
            targetEntry.ws.send(
              JSON.stringify({
                type: 'webrtc:signal',
                fromPeerId: senderPeerId,
                signal: msg.signal,
              })
            );
          }
        }
        return;
      }

      if (type === 'call:code-frame') {
        const senderPeerId = boundPeerId || boundGlobalPeerId || '';
        if (typeof msg.packet !== 'string' || !msg.packet || msg.packet.length > 320_000) {
          return;
        }
        const rawRoomCode = typeof msg.roomCode === 'string' ? normalizeRoomCode(msg.roomCode) : '';
        const targetRoomCode = rawRoomCode || boundRoomCode || '';
        const targetRoom = targetRoomCode ? rooms.get(targetRoomCode) : undefined;
        const srvGroup = targetRoomCode ? serverGroups.get(targetRoomCode) : undefined;
        const explicitTargets = Array.isArray(msg.targetUserIds)
          ? msg.targetUserIds.filter((uid): uid is string => typeof uid === 'string' && Boolean(uid))
          : [];
        const senderUserId =
          boundUserId ||
          (typeof msg.userId === 'string' ? msg.userId : null);

        const roomPeerUserIds: string[] = [];
        const deliveredSockets = new Set<WebSocket>([ws]);
        const outboundPayload = JSON.stringify({
          type: 'call:code-frame',
          callId: typeof msg.callId === 'string' ? msg.callId : '',
          roomCode: targetRoomCode || undefined,
          fromPeerId: senderPeerId,
          userId: senderUserId || undefined,
          packet: msg.packet,
        });

        // Fast-path: drop live frames for congested sockets instead of buffering stale lag
        const sendFast = (sock: WebSocket) => {
          if (sock.readyState !== WebSocket.OPEN) return;
          if (sock.bufferedAmount > 512 * 1024) return;
          try {
            sock.send(outboundPayload);
          } catch {
            // ignore closed socket race
          }
        };

        if (targetRoom) {
          for (const [pid, entry] of targetRoom.peers.entries()) {
            if (entry.peer.userId) roomPeerUserIds.push(entry.peer.userId);
            if (pid === senderPeerId || deliveredSockets.has(entry.ws)) continue;
            deliveredSockets.add(entry.ws);
            sendFast(entry.ws);
          }
        }

        const targetUserIds = resolveCallTargetUserIds(
          srvGroup,
          roomPeerUserIds,
          explicitTargets,
          senderUserId
        );
        for (const uid of targetUserIds) {
          for (const sock of getAllSocketsForUser(uid)) {
            if (deliveredSockets.has(sock)) continue;
            deliveredSockets.add(sock);
            sendFast(sock);
          }
        }
        return;
      }

      if (
        type === 'call:invite' ||
        type === 'call:accept' ||
        type === 'call:reject' ||
        type === 'call:state' ||
        type === 'call:reaction' ||
        type === 'call:chat' ||
        type === 'call:end'
      ) {
        const senderPeerId = boundPeerId || boundGlobalPeerId || '';
        const rawRoomCode = typeof msg.roomCode === 'string' ? normalizeRoomCode(msg.roomCode) : '';
        const targetRoomCode = rawRoomCode || boundRoomCode || '';
        const targetRoom = targetRoomCode ? rooms.get(targetRoomCode) : undefined;
        const srvGroup = targetRoomCode ? serverGroups.get(targetRoomCode) : undefined;
        const explicitTargets = Array.isArray(msg.targetUserIds)
          ? msg.targetUserIds.filter((uid): uid is string => typeof uid === 'string' && Boolean(uid))
          : [];
        const senderUserId =
          boundUserId ||
          (typeof msg.callerId === 'string' ? msg.callerId : typeof msg.userId === 'string' ? msg.userId : null);

        const roomPeerUserIds: string[] = [];
        const deliveredSockets = new Set<WebSocket>([ws]);
        const outboundPayload = JSON.stringify({
          ...msg,
          fromPeerId: senderPeerId,
          userId: senderUserId || (typeof msg.userId === 'string' ? msg.userId : undefined),
          roomCode: targetRoomCode || undefined,
          groupName:
            typeof msg.groupName === 'string' && msg.groupName
              ? msg.groupName
              : srvGroup?.name || undefined,
        });

        if (targetRoom) {
          for (const [pid, entry] of targetRoom.peers.entries()) {
            if (entry.peer.userId) roomPeerUserIds.push(entry.peer.userId);
            if (pid === senderPeerId || deliveredSockets.has(entry.ws)) continue;
            deliveredSockets.add(entry.ws);
            if (entry.ws.readyState === WebSocket.OPEN) {
              entry.ws.send(outboundPayload);
            }
          }
        }

        const targetUserIds = resolveCallTargetUserIds(
          srvGroup,
          roomPeerUserIds,
          explicitTargets,
          senderUserId
        );
        for (const uid of targetUserIds) {
          for (const sock of getAllSocketsForUser(uid)) {
            if (deliveredSockets.has(sock)) continue;
            deliveredSockets.add(sock);
            if (sock.readyState === WebSocket.OPEN) {
              sock.send(outboundPayload);
            }
          }
        }
        return;
      }

      if (!boundRoomCode || !boundPeerId) return;
      const room = rooms.get(boundRoomCode);
      if (!room) return;

      const currentEntry = room.peers.get(boundPeerId);
      if (currentEntry) {
        currentEntry.peer.lastHeartbeat = Date.now();
      }

      if (type === 'peer:update') {
        const patch = msg.peer as Partial<PeerNode> | undefined;
        if (currentEntry && patch) {
          currentEntry.peer = {
            ...currentEntry.peer,
            name: typeof patch.name === 'string' ? patch.name.slice(0, 60) : currentEntry.peer.name,
            handle: typeof patch.handle === 'string' ? patch.handle.slice(0, 40) : currentEntry.peer.handle,
            avatarUrl: typeof patch.avatarUrl === 'string' ? patch.avatarUrl : currentEntry.peer.avatarUrl,
            accentColor: typeof patch.accentColor === 'string' ? patch.accentColor : currentEntry.peer.accentColor,
          };
          broadcastToRoom(room, {
            type: 'peers:update',
            roomCode: boundRoomCode,
            hostPeerId: room.hostPeerId,
            peers: getSerializedPeers(room),
          });
        }
        return;
      }

      if (type === 'host:transfer') {
        const targetPeerId = typeof msg.targetPeerId === 'string' ? msg.targetPeerId : '';
        if (room.hostPeerId === boundPeerId && room.peers.has(targetPeerId)) {
          const previousName = currentEntry?.peer.name ?? 'Anfitrião';
          const nextEntry = room.peers.get(targetPeerId);
          room.hostPeerId = targetPeerId;
          const updatedPeers = getSerializedPeers(room);
          for (const p of updatedPeers) {
            const entry = room.peers.get(p.peerId);
            if (entry) entry.peer = p;
          }
          broadcastToRoom(room, {
            type: 'host:migrated',
            roomCode: boundRoomCode,
            previousHostPeerId: boundPeerId,
            previousHostName: previousName,
            newHostPeerId: targetPeerId,
            newHostName: nextEntry?.peer.name ?? 'Novo dispositivo',
            peers: updatedPeers,
            timestamp: Date.now(),
          });
        }
        return;
      }

      if (type === 'sync:snapshot') {
        const targetPeerId = typeof msg.targetPeerId === 'string' ? msg.targetPeerId : '';
        if (targetPeerId) {
          sendToPeer(room, targetPeerId, {
            type: 'sync:snapshot',
            roomCode: boundRoomCode,
            fromPeerId: boundPeerId,
            payload: msg.payload,
          });
        }
        return;
      }
    });

    ws.on('close', () => {
      if (boundUserId) {
        const set = userSockets.get(boundUserId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) userSockets.delete(boundUserId);
        }
      }
      if (boundGlobalPeerId) {
        handleGlobalPeerLeave(boundGlobalPeerId);
      }
      if (boundRoomCode && boundPeerId) {
        handlePeerLeave(boundRoomCode, boundPeerId);
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // Vite 8 injects /@vite/client unconditionally even when hmr/ws are false,
    // which otherwise tries to connect to ws://<host>:24678 and logs
    // "Error: WebSocket closed without opened.". Keep real client exports and
    // lifecycle (so plugins calling import.meta.hot.send never throw
    // SendBeforeConnectError) while turning the disabled HMR socket into a no-op.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patched = result.code
          .replace(/wsTransport\.connect\(handlers\)/g, 'Promise.resolve()')
          .replace(/wsTransport\.disconnect\(\)/g, 'Promise.resolve()')
          .replace(/wsTransport\.send\(data\)/g, 'void 0');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        return res.status(200).send(patched);
      } catch (err) {
        return next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Pulso server listening on http://0.0.0.0:${PORT}`);
  });

  const handleGracefulShutdown = () => {
    flushStoreSync();
    process.exit(0);
  };
  process.on('SIGINT', handleGracefulShutdown);
  process.on('SIGTERM', handleGracefulShutdown);
}

startServer().catch((err) => {
  console.error('Failed to start Pulso server:', err);
  process.exit(1);
});

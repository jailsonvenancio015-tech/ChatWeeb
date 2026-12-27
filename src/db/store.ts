import crypto from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import type {
  ChatMessage,
  FollowRelation,
  GroupConfig,
  NotificationItem,
  SocialPost,
  StoryItem,
  UserProfile,
} from '../types/app.ts';
import { db, isSqlConfigured } from './index.ts';
import {
  appAccounts,
  appSessions,
  chatGroups,
  chatMessages,
  followRelationsTable,
  pushSubscriptions,
  socialPosts,
  socialStories,
  userNotifications,
} from './schema.ts';

export interface CloudSqlAccountRecord {
  userId: string;
  handle: string;
  appId?: string;
  firebaseUid?: string | null;
  profile: UserProfile;
  settings: Record<string, unknown>;
  passwordHash: string;
  passwordSalt: string;
  createdAt: number;
  updatedAt: number;
}

export interface CloudSqlHydratedStore {
  accounts: CloudSqlAccountRecord[];
  sessions: Array<{ tokenHash: string; userId: string; createdAt: number }>;
  groups: Array<{
    roomCode: string;
    version: number;
    config: GroupConfig;
    deletedMessageIds: string[];
  }>;
  messagesByRoom: Map<string, ChatMessage[]>;
  posts: SocialPost[];
  stories: StoryItem[];
  followRelations: FollowRelation[];
  notificationsByUser: Map<string, NotificationItem[]>;
  pushSubscriptionsByUser: Map<string, unknown[]>;
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function loadAllFromCloudSql(): Promise<CloudSqlHydratedStore | null> {
  if (!isSqlConfigured()) return null;
  try {
    const [
      accountRows,
      sessionRows,
      groupRows,
      messageRows,
      postRows,
      storyRows,
      followRows,
      notifRows,
      pushRows,
    ] = await Promise.all([
      db.select().from(appAccounts),
      db.select().from(appSessions),
      db.select().from(chatGroups),
      db.select().from(chatMessages).orderBy(asc(chatMessages.timestamp)),
      db.select().from(socialPosts),
      db.select().from(socialStories),
      db.select().from(followRelationsTable),
      db.select().from(userNotifications),
      db.select().from(pushSubscriptions),
    ]);

    const messagesByRoom = new Map<string, ChatMessage[]>();
    for (const row of messageRows) {
      const list = messagesByRoom.get(row.roomCode) || [];
      list.push(row.payloadJson as ChatMessage);
      messagesByRoom.set(row.roomCode, list);
    }

    const notificationsByUser = new Map<string, NotificationItem[]>();
    for (const row of notifRows) {
      if (Array.isArray(row.itemsJson)) {
        notificationsByUser.set(row.userId, row.itemsJson as NotificationItem[]);
      }
    }

    const pushSubscriptionsByUser = new Map<string, unknown[]>();
    for (const row of pushRows) {
      if (Array.isArray(row.itemsJson)) {
        pushSubscriptionsByUser.set(row.userId, row.itemsJson);
      }
    }

    return {
      accounts: accountRows.map((r) => ({
        userId: r.userId,
        handle: r.handle,
        appId: r.appId ?? undefined,
        firebaseUid: r.firebaseUid,
        profile: r.profileJson as UserProfile,
        settings: (r.settingsJson || {}) as Record<string, unknown>,
        passwordHash: r.passwordHash,
        passwordSalt: r.passwordSalt,
        createdAt: Number(r.createdAt),
        updatedAt: Number(r.updatedAt),
      })),
      sessions: sessionRows.map((s) => ({
        tokenHash: s.tokenHash,
        userId: s.userId,
        createdAt: Number(s.createdAt),
      })),
      groups: groupRows.map((g) => ({
        roomCode: g.roomCode,
        version: g.version,
        config: g.configJson as GroupConfig,
        deletedMessageIds: Array.isArray(g.deletedMessageIds)
          ? (g.deletedMessageIds as string[])
          : [],
      })),
      messagesByRoom,
      posts: postRows.map((p) => p.payloadJson as SocialPost),
      stories: storyRows.map((s) => s.payloadJson as StoryItem),
      followRelations: followRows.map((f) => ({
        fromUserId: f.fromUserId,
        toUserId: f.toUserId,
        status: f.status as FollowRelation['status'],
        timestamp: Number(f.createdAt),
      })),
      notificationsByUser,
      pushSubscriptionsByUser,
    };
  } catch (error) {
    console.error('Cloud SQL initial load failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertAccountInDb(acc: CloudSqlAccountRecord): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db
      .insert(appAccounts)
      .values({
        userId: acc.userId,
        handle: acc.handle,
        appId: acc.appId ?? null,
        firebaseUid: acc.firebaseUid ?? null,
        profileJson: acc.profile,
        settingsJson: acc.settings,
        passwordHash: acc.passwordHash,
        passwordSalt: acc.passwordSalt,
        createdAt: acc.createdAt,
        updatedAt: acc.updatedAt,
      })
      .onConflictDoUpdate({
        target: appAccounts.userId,
        set: {
          handle: acc.handle,
          appId: acc.appId ?? null,
          ...(acc.firebaseUid !== undefined ? { firebaseUid: acc.firebaseUid } : {}),
          profileJson: acc.profile,
          settingsJson: acc.settings,
          passwordHash: acc.passwordHash,
          passwordSalt: acc.passwordSalt,
          updatedAt: acc.updatedAt,
        },
      });
  } catch (error) {
    console.error('Cloud SQL account upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteAccountInDb(userId: string): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db.delete(appSessions).where(eq(appSessions.userId, userId));
    await db.delete(userNotifications).where(eq(userNotifications.userId, userId));
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
    await db.delete(appAccounts).where(eq(appAccounts.userId, userId));
  } catch (error) {
    console.error('Cloud SQL account delete failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertSessionInDb(
  rawToken: string,
  userId: string,
  createdAt: number
): Promise<void> {
  if (!isSqlConfigured()) return;
  const tokenHash = hashSessionToken(rawToken);
  try {
    await db
      .insert(appSessions)
      .values({ tokenHash, userId, createdAt })
      .onConflictDoUpdate({
        target: appSessions.tokenHash,
        set: { userId, createdAt },
      });
  } catch (error) {
    console.error('Cloud SQL session upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteSessionInDb(rawToken: string): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db.delete(appSessions).where(eq(appSessions.tokenHash, hashSessionToken(rawToken)));
  } catch (error) {
    console.error('Cloud SQL session delete failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertGroupInDb(params: {
  roomCode: string;
  config: GroupConfig;
  version: number;
  deletedMessageIds: string[];
}): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db
      .insert(chatGroups)
      .values({
        roomCode: params.roomCode,
        kind: params.config.kind || 'group',
        version: params.version,
        configJson: params.config,
        deletedMessageIds: params.deletedMessageIds,
        updatedAt: Date.now(),
      })
      .onConflictDoUpdate({
        target: chatGroups.roomCode,
        set: {
          kind: params.config.kind || 'group',
          version: params.version,
          configJson: params.config,
          deletedMessageIds: params.deletedMessageIds,
          updatedAt: Date.now(),
        },
      });
  } catch (error) {
    console.error('Cloud SQL group upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertMessageInDb(roomCode: string, message: ChatMessage): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db
      .insert(chatMessages)
      .values({
        id: message.id,
        roomCode,
        senderId: message.senderId,
        timestamp: message.timestamp,
        editedAt: message.editedAt ?? null,
        pinned: Boolean(message.pinned),
        payloadJson: message,
      })
      .onConflictDoUpdate({
        target: chatMessages.id,
        set: {
          roomCode,
          editedAt: message.editedAt ?? null,
          pinned: Boolean(message.pinned),
          payloadJson: message,
        },
      });
  } catch (error) {
    console.error('Cloud SQL message upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteMessageInDb(messageId: string): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db.delete(chatMessages).where(eq(chatMessages.id, messageId));
  } catch (error) {
    console.error('Cloud SQL message delete failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertPostInDb(post: SocialPost): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db
      .insert(socialPosts)
      .values({
        id: post.id,
        authorId: post.authorId,
        timestamp: post.timestamp,
        payloadJson: post,
      })
      .onConflictDoUpdate({
        target: socialPosts.id,
        set: { payloadJson: post },
      });
  } catch (error) {
    console.error('Cloud SQL post upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deletePostInDb(postId: string): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db.delete(socialPosts).where(eq(socialPosts.id, postId));
  } catch (error) {
    console.error('Cloud SQL post delete failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertStoryInDb(story: StoryItem): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db
      .insert(socialStories)
      .values({
        id: story.id,
        authorId: story.authorId,
        timestamp: story.timestamp,
        payloadJson: story,
      })
      .onConflictDoUpdate({
        target: socialStories.id,
        set: { payloadJson: story },
      });
  } catch (error) {
    console.error('Cloud SQL story upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteStoryInDb(storyId: string): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db.delete(socialStories).where(eq(socialStories.id, storyId));
  } catch (error) {
    console.error('Cloud SQL story delete failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertFollowInDb(relation: FollowRelation): Promise<void> {
  if (!isSqlConfigured()) return;
  const id = `${relation.fromUserId}:${relation.toUserId}`;
  try {
    await db
      .insert(followRelationsTable)
      .values({
        id,
        fromUserId: relation.fromUserId,
        toUserId: relation.toUserId,
        status: relation.status,
        createdAt: relation.timestamp,
      })
      .onConflictDoUpdate({
        target: followRelationsTable.id,
        set: { status: relation.status },
      });
  } catch (error) {
    console.error('Cloud SQL follow upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteFollowInDb(fromUserId: string, toUserId: string): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db
      .delete(followRelationsTable)
      .where(eq(followRelationsTable.id, `${fromUserId}:${toUserId}`));
  } catch (error) {
    console.error('Cloud SQL follow delete failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertNotificationsInDb(
  userId: string,
  items: NotificationItem[]
): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db
      .insert(userNotifications)
      .values({ userId, itemsJson: items, updatedAt: Date.now() })
      .onConflictDoUpdate({
        target: userNotifications.userId,
        set: { itemsJson: items, updatedAt: Date.now() },
      });
  } catch (error) {
    console.error('Cloud SQL notifications upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertPushSubscriptionsInDb(
  userId: string,
  items: unknown[]
): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db
      .insert(pushSubscriptions)
      .values({ userId, itemsJson: items, updatedAt: Date.now() })
      .onConflictDoUpdate({
        target: pushSubscriptions.userId,
        set: { itemsJson: items, updatedAt: Date.now() },
      });
  } catch (error) {
    console.error('Cloud SQL push subscriptions upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const appAccounts = pgTable('app_accounts', {
  userId: text('user_id').primaryKey(),
  handle: text('handle').notNull().unique(),
  appId: text('app_id'),
  firebaseUid: text('firebase_uid').references(() => users.uid, { onDelete: 'set null' }),
  profileJson: jsonb('profile_json').notNull(),
  settingsJson: jsonb('settings_json').notNull(),
  passwordHash: text('password_hash').notNull(),
  passwordSalt: text('password_salt').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const appSessions = pgTable(
  'app_sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: text('user_id').notNull(),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [index('app_sessions_user_id_idx').on(table.userId)]
);

export const chatGroups = pgTable('chat_groups', {
  roomCode: text('room_code').primaryKey(),
  kind: text('kind').notNull().default('group'),
  version: integer('version').notNull().default(0),
  configJson: jsonb('config_json').notNull(),
  deletedMessageIds: jsonb('deleted_message_ids').notNull().default([]),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: text('id').primaryKey(),
    roomCode: text('room_code').notNull(),
    senderId: text('sender_id').notNull(),
    timestamp: bigint('timestamp', { mode: 'number' }).notNull(),
    editedAt: bigint('edited_at', { mode: 'number' }),
    pinned: boolean('pinned').notNull().default(false),
    payloadJson: jsonb('payload_json').notNull(),
  },
  (table) => [index('chat_messages_room_ts_idx').on(table.roomCode, table.timestamp)]
);

export const socialPosts = pgTable(
  'social_posts',
  {
    id: text('id').primaryKey(),
    authorId: text('author_id').notNull(),
    timestamp: bigint('timestamp', { mode: 'number' }).notNull(),
    payloadJson: jsonb('payload_json').notNull(),
  },
  (table) => [index('social_posts_ts_idx').on(table.timestamp)]
);

export const socialStories = pgTable(
  'social_stories',
  {
    id: text('id').primaryKey(),
    authorId: text('author_id').notNull(),
    timestamp: bigint('timestamp', { mode: 'number' }).notNull(),
    payloadJson: jsonb('payload_json').notNull(),
  },
  (table) => [index('social_stories_ts_idx').on(table.timestamp)]
);

export const followRelationsTable = pgTable('follow_relations', {
  id: text('id').primaryKey(),
  fromUserId: text('from_user_id').notNull(),
  toUserId: text('to_user_id').notNull(),
  status: text('status').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const userNotifications = pgTable('user_notifications', {
  userId: text('user_id').primaryKey(),
  itemsJson: jsonb('items_json').notNull().default([]),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const pushSubscriptions = pgTable('push_subscriptions', {
  userId: text('user_id').primaryKey(),
  itemsJson: jsonb('items_json').notNull().default([]),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const cloudFolders = pgTable(
  'cloud_folders',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    parentId: text('parent_id'),
    name: text('name').notNull(),
    color: text('color').notNull().default('#2563eb'),
    starred: boolean('starred').notNull().default(false),
    trashedAt: bigint('trashed_at', { mode: 'number' }),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [index('cloud_folders_owner_parent_idx').on(table.ownerId, table.parentId)]
);

export const cloudFiles = pgTable(
  'cloud_files',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    folderId: text('folder_id'),
    name: text('name').notNull(),
    storageName: text('storage_name').notNull().unique(),
    mimeType: text('mime_type').notNull(),
    category: text('category').notNull(),
    extension: text('extension').notNull().default(''),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
    sha256: text('sha256').notNull(),
    description: text('description').notNull().default(''),
    textPreview: text('text_preview'),
    starred: boolean('starred').notNull().default(false),
    trashedAt: bigint('trashed_at', { mode: 'number' }),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('cloud_files_owner_folder_idx').on(table.ownerId, table.folderId),
    index('cloud_files_owner_updated_idx').on(table.ownerId, table.updatedAt),
  ]
);

export const cloudShares = pgTable(
  'cloud_shares',
  {
    id: text('id').primaryKey(),
    fileId: text('file_id')
      .notNull()
      .references(() => cloudFiles.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id').notNull(),
    targetUserId: text('target_user_id'),
    shareTokenHash: text('share_token_hash'),
    shareTokenPreview: text('share_token_preview'),
    accessLevel: text('access_level').notNull().default('view'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('cloud_shares_file_idx').on(table.fileId),
    index('cloud_shares_target_idx').on(table.targetUserId),
  ]
);

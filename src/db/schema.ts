import {
  bigint,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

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
    iconName: text('icon_name').notNull().default('Folder'),
    iconColor: text('icon_color').notNull().default(''),
    description: text('description').notNull().default(''),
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
    encodedLength: bigint('encoded_length', { mode: 'number' }).notNull().default(0),
    codec: text('codec').notNull().default('raw'),
    checksumFnv1a: text('checksum_fnv1a').notNull().default(''),
    sha256: text('sha256').notNull(),
    chunkCount: integer('chunk_count').notNull().default(1),
    codeVersion: text('code_version').notNull().default('1.0'),
    description: text('description').notNull().default(''),
    tagsJson: jsonb('tags_json').notNull().default([]),
    textPreview: text('text_preview'),
    starred: boolean('starred').notNull().default(false),
    trashedAt: bigint('trashed_at', { mode: 'number' }),
    lastViewedAt: bigint('last_viewed_at', { mode: 'number' }),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('cloud_files_owner_folder_idx').on(table.ownerId, table.folderId),
    index('cloud_files_owner_updated_idx').on(table.ownerId, table.updatedAt),
  ]
);

/**
 * Durable chunked binary storage directly inside Cloud SQL PostgreSQL.
 * Guarantees uploaded files survive container restarts, redeploys, and
 * ephemeral local-disk wipes with full per-chunk SHA-256 verification.
 */
export const cloudFileBlobs = pgTable(
  'cloud_file_blobs',
  {
    fileId: text('file_id')
      .notNull()
      .references(() => cloudFiles.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    data: bytea('data').notNull(),
    byteLength: integer('byte_length').notNull(),
    sha256: text('sha256').notNull(),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.fileId, table.chunkIndex] }),
    index('cloud_file_blobs_file_idx').on(table.fileId),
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
    tokenValue: text('token_value'),
    fileName: text('file_name').notNull().default(''),
    fileCategory: text('file_category').notNull().default('other'),
    fileMimeType: text('file_mime_type').notNull().default('application/octet-stream'),
    fileSizeBytes: bigint('file_size_bytes', { mode: 'number' }).notNull().default(0),
    label: text('label').notNull().default('Link compartilhado'),
    recipientHint: text('recipient_hint').notNull().default(''),
    stylePreset: text('style_preset').notNull().default('card'),
    accentColor: text('accent_color').notNull().default('#2563EB'),
    welcomeMessage: text('welcome_message').notNull().default(''),
    requireVisitorName: boolean('require_visitor_name').notNull().default(true),
    allowedRecipientsJson: jsonb('allowed_recipients_json').notNull().default([]),
    active: boolean('active').notNull().default(true),
    expiresAt: bigint('expires_at', { mode: 'number' }),
    maxViews: integer('max_views'),
    viewsCount: integer('views_count').notNull().default(0),
    downloadsCount: integer('downloads_count').notNull().default(0),
    lastAccessedAt: bigint('last_accessed_at', { mode: 'number' }),
    lastViewerName: text('last_viewer_name'),
    accessLevel: text('access_level').notNull().default('view'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull().default(0),
  },
  (table) => [
    index('cloud_shares_file_idx').on(table.fileId),
    index('cloud_shares_target_idx').on(table.targetUserId),
    index('cloud_shares_owner_idx').on(table.ownerId),
    index('cloud_shares_token_hash_idx').on(table.shareTokenHash),
  ]
);

export const cloudShareAccessLogs = pgTable(
  'cloud_share_access_logs',
  {
    id: text('id').primaryKey(),
    shareId: text('share_id')
      .notNull()
      .references(() => cloudShares.id, { onDelete: 'cascade' }),
    fileId: text('file_id').notNull(),
    fileName: text('file_name').notNull(),
    ownerId: text('owner_id').notNull(),
    viewerName: text('viewer_name').notNull(),
    viewerEmail: text('viewer_email').notNull().default(''),
    action: text('action').notNull().default('view'),
    deviceLabel: text('device_label').notNull().default('Navegador'),
    accessedAt: bigint('accessed_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('cloud_access_logs_owner_ts_idx').on(table.ownerId, table.accessedAt),
    index('cloud_access_logs_share_idx').on(table.shareId),
  ]
);

/**
 * Durable resumable upload sessions for heavy videos, audios, and large photos.
 * Chunks are staged inside Cloud SQL until completion, then atomically promoted
 * into cloud_files + cloud_file_blobs with zero RAM buffering of huge files.
 */
export const cloudUploadSessions = pgTable(
  'cloud_upload_sessions',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    folderId: text('folder_id'),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    totalSizeBytes: bigint('total_size_bytes', { mode: 'number' }).notNull().default(0),
    chunkSizeBytes: integer('chunk_size_bytes').notNull().default(524288),
    totalChunks: integer('total_chunks').notNull().default(1),
    description: text('description').notNull().default(''),
    tagsJson: jsonb('tags_json').notNull().default([]),
    status: text('status').notNull().default('uploading'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [index('cloud_upload_sessions_owner_idx').on(table.ownerId, table.updatedAt)]
);

export const cloudUploadChunks = pgTable(
  'cloud_upload_chunks',
  {
    uploadId: text('upload_id')
      .notNull()
      .references(() => cloudUploadSessions.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    data: bytea('data').notNull(),
    byteLength: integer('byte_length').notNull(),
    sha256: text('sha256').notNull(),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.uploadId, table.chunkIndex] }),
    index('cloud_upload_chunks_upload_idx').on(table.uploadId),
  ]
);


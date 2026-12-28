import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { db, isSqlConfigured } from './index.ts';
import {
  cloudFileBlobs,
  cloudFiles,
  cloudFolders,
  cloudShareAccessLogs,
  cloudShares,
  cloudUploadChunks,
  cloudUploadSessions,
} from './schema.ts';
import type {
  CloudFile,
  CloudFileCategory,
  CloudFolder,
  CloudShareRecord,
  ShareAccessLog,
  SharePageStyle,
} from '../types/cloud.ts';

export const BLOB_CHUNK_SIZE = 512 * 1024; // 512 KB per PostgreSQL bytea chunk

export function hashShareToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function mapFolderRow(row: typeof cloudFolders.$inferSelect): CloudFolder {
  return {
    id: row.id,
    ownerId: row.ownerId,
    parentId: row.parentId ?? null,
    name: row.name,
    color: row.color || '#2563EB',
    iconName: row.iconName || 'Folder',
    iconColor: row.iconColor || '',
    description: row.description || '',
    starred: Boolean(row.starred),
    trashedAt: row.trashedAt !== null ? Number(row.trashedAt) : null,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

function mapFileRow(row: typeof cloudFiles.$inferSelect): CloudFile {
  const tags = Array.isArray(row.tagsJson)
    ? row.tagsJson.filter((t): t is string => typeof t === 'string')
    : [];
  const codecRaw = row.codec;
  const codec: 'b64' | 'gz64' | 'raw' =
    codecRaw === 'b64' || codecRaw === 'gz64' ? codecRaw : 'raw';
  return {
    id: row.id,
    ownerId: row.ownerId,
    folderId: row.folderId ?? null,
    name: row.name,
    storageName: row.storageName,
    mimeType: row.mimeType,
    category: row.category as CloudFileCategory,
    extension: row.extension,
    sizeBytes: Number(row.sizeBytes),
    encodedLength: Number(row.encodedLength || row.sizeBytes || 0),
    codec,
    checksumFnv1a: row.checksumFnv1a || '',
    sha256: row.sha256,
    chunkCount: Math.max(1, Number(row.chunkCount || 1)),
    codeVersion: row.codeVersion || '1.0',
    description: row.description || '',
    tags,
    textPreview: row.textPreview ?? null,
    starred: Boolean(row.starred),
    trashedAt: row.trashedAt !== null ? Number(row.trashedAt) : null,
    lastViewedAt: row.lastViewedAt !== null ? Number(row.lastViewedAt) : null,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
    blobStoredInDb: true,
  };
}

function mapShareRow(row: typeof cloudShares.$inferSelect): CloudShareRecord {
  const stylePreset: SharePageStyle =
    row.stylePreset === 'minimal' || row.stylePreset === 'immersive' ? row.stylePreset : 'card';
  const allowedRecipients = Array.isArray(row.allowedRecipientsJson)
    ? row.allowedRecipientsJson.filter((v): v is string => typeof v === 'string')
    : [];
  return {
    id: row.id,
    token: row.tokenValue || '',
    fileId: row.fileId,
    fileName: row.fileName || '',
    fileCategory: (row.fileCategory || 'other') as CloudFileCategory,
    fileMimeType: row.fileMimeType || 'application/octet-stream',
    fileSizeBytes: Number(row.fileSizeBytes || 0),
    ownerId: row.ownerId,
    targetUserId: row.targetUserId ?? null,
    shareTokenPreview: row.shareTokenPreview ?? null,
    label: row.label || 'Link compartilhado',
    recipientHint: row.recipientHint || '',
    accessLevel: row.accessLevel === 'download' ? 'download' : 'view',
    stylePreset,
    accentColor: row.accentColor || '#2563EB',
    welcomeMessage: row.welcomeMessage || '',
    requireVisitorName: Boolean(row.requireVisitorName),
    allowedRecipients,
    active: row.active !== false,
    expiresAt: row.expiresAt !== null ? Number(row.expiresAt) : null,
    maxViews: row.maxViews !== null ? Number(row.maxViews) : null,
    viewsCount: Number(row.viewsCount || 0),
    downloadsCount: Number(row.downloadsCount || 0),
    lastAccessedAt: row.lastAccessedAt !== null ? Number(row.lastAccessedAt) : null,
    lastViewerName: row.lastViewerName ?? null,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt || row.createdAt),
  };
}

function mapAccessLogRow(row: typeof cloudShareAccessLogs.$inferSelect): ShareAccessLog {
  return {
    id: row.id,
    shareId: row.shareId,
    fileId: row.fileId,
    fileName: row.fileName,
    ownerId: row.ownerId,
    viewerName: row.viewerName,
    viewerEmail: row.viewerEmail || '',
    action: row.action === 'download' ? 'download' : 'view',
    deviceLabel: row.deviceLabel || 'Navegador',
    accessedAt: Number(row.accessedAt),
  };
}

// --- FOLDERS ---

export async function listUserFolders(ownerId: string): Promise<CloudFolder[]> {
  if (!isSqlConfigured()) return [];
  const rows = await db
    .select()
    .from(cloudFolders)
    .where(eq(cloudFolders.ownerId, ownerId))
    .orderBy(desc(cloudFolders.updatedAt));
  return rows.map(mapFolderRow);
}

export async function getFolderById(folderId: string): Promise<CloudFolder | null> {
  if (!isSqlConfigured()) return null;
  const rows = await db.select().from(cloudFolders).where(eq(cloudFolders.id, folderId)).limit(1);
  return rows[0] ? mapFolderRow(rows[0]) : null;
}

export async function createFolderInDb(folder: CloudFolder): Promise<CloudFolder> {
  if (!isSqlConfigured()) return folder;
  await db.insert(cloudFolders).values({
    id: folder.id,
    ownerId: folder.ownerId,
    parentId: folder.parentId,
    name: folder.name,
    color: folder.color,
    iconName: folder.iconName || 'Folder',
    iconColor: folder.iconColor || '',
    description: folder.description || '',
    starred: folder.starred,
    trashedAt: folder.trashedAt,
    createdAt: folder.createdAt,
    updatedAt: folder.updatedAt,
  });
  return folder;
}

export async function updateFolderInDb(
  folderId: string,
  ownerId: string,
  patch: Partial<
    Pick<
      CloudFolder,
      'name' | 'parentId' | 'color' | 'iconName' | 'iconColor' | 'description' | 'starred' | 'trashedAt'
    >
  >
): Promise<CloudFolder | null> {
  if (!isSqlConfigured()) return null;
  const updated = await db
    .update(cloudFolders)
    .set({
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.parentId !== undefined ? { parentId: patch.parentId } : {}),
      ...(patch.color !== undefined ? { color: patch.color } : {}),
      ...(patch.iconName !== undefined ? { iconName: patch.iconName } : {}),
      ...(patch.iconColor !== undefined ? { iconColor: patch.iconColor } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.starred !== undefined ? { starred: patch.starred } : {}),
      ...(patch.trashedAt !== undefined ? { trashedAt: patch.trashedAt } : {}),
      updatedAt: Date.now(),
    })
    .where(and(eq(cloudFolders.id, folderId), eq(cloudFolders.ownerId, ownerId)))
    .returning();
  return updated[0] ? mapFolderRow(updated[0]) : null;
}

export async function deleteFoldersInDb(folderIds: string[], ownerId: string): Promise<void> {
  if (!isSqlConfigured() || folderIds.length === 0) return;
  await db
    .delete(cloudFolders)
    .where(and(inArray(cloudFolders.id, folderIds), eq(cloudFolders.ownerId, ownerId)));
}

// --- FILES ---

export async function listUserFiles(ownerId: string): Promise<CloudFile[]> {
  if (!isSqlConfigured()) return [];
  const rows = await db
    .select()
    .from(cloudFiles)
    .where(eq(cloudFiles.ownerId, ownerId))
    .orderBy(desc(cloudFiles.updatedAt));
  return rows.map(mapFileRow);
}

export async function listUserBlobFileIds(ownerId: string): Promise<Set<string>> {
  if (!isSqlConfigured()) return new Set();
  const rows = await db
    .select({ fileId: cloudFileBlobs.fileId })
    .from(cloudFileBlobs)
    .innerJoin(cloudFiles, eq(cloudFileBlobs.fileId, cloudFiles.id))
    .where(eq(cloudFiles.ownerId, ownerId))
    .groupBy(cloudFileBlobs.fileId);
  return new Set(rows.map((r) => r.fileId));
}

export async function getFileById(fileId: string): Promise<CloudFile | null> {
  if (!isSqlConfigured()) return null;
  const rows = await db.select().from(cloudFiles).where(eq(cloudFiles.id, fileId)).limit(1);
  return rows[0] ? mapFileRow(rows[0]) : null;
}

export async function createFileInDb(file: CloudFile & { storageName: string }): Promise<CloudFile> {
  if (!isSqlConfigured()) return file;
  await db.insert(cloudFiles).values({
    id: file.id,
    ownerId: file.ownerId,
    folderId: file.folderId,
    name: file.name,
    storageName: file.storageName,
    mimeType: file.mimeType,
    category: file.category,
    extension: file.extension,
    sizeBytes: file.sizeBytes,
    encodedLength: file.encodedLength || file.sizeBytes,
    codec: file.codec || 'raw',
    checksumFnv1a: file.checksumFnv1a || '',
    sha256: file.sha256,
    chunkCount: Math.max(1, file.chunkCount || 1),
    codeVersion: file.codeVersion || '1.0',
    description: file.description || '',
    tagsJson: Array.isArray(file.tags) ? file.tags : [],
    textPreview: file.textPreview,
    starred: file.starred,
    trashedAt: file.trashedAt,
    lastViewedAt: file.lastViewedAt ?? null,
    createdAt: file.createdAt,
    updatedAt: file.updatedAt,
  });
  return file;
}

/**
 * Atomically create file metadata AND all binary chunks inside one Cloud SQL transaction.
 * Guarantees a file record can NEVER exist without its preserved bytes.
 */
export async function createFileWithBlobInDb(
  file: CloudFile & { storageName: string },
  data: Buffer
): Promise<CloudFile> {
  if (!isSqlConfigured()) return file;
  const now = Date.now();
  const chunks: Array<{
    fileId: string;
    chunkIndex: number;
    data: Buffer;
    byteLength: number;
    sha256: string;
    createdAt: number;
  }> = [];

  if (data.length === 0) {
    chunks.push({
      fileId: file.id,
      chunkIndex: 0,
      data: Buffer.alloc(0),
      byteLength: 0,
      sha256: sha256Hex(Buffer.alloc(0)),
      createdAt: now,
    });
  } else {
    let idx = 0;
    for (let offset = 0; offset < data.length; offset += BLOB_CHUNK_SIZE) {
      const slice = Buffer.from(data.subarray(offset, Math.min(data.length, offset + BLOB_CHUNK_SIZE)));
      chunks.push({
        fileId: file.id,
        chunkIndex: idx,
        data: slice,
        byteLength: slice.length,
        sha256: sha256Hex(slice),
        createdAt: now,
      });
      idx += 1;
    }
  }

  const savedFile: CloudFile & { storageName: string } = {
    ...file,
    chunkCount: chunks.length,
    blobStoredInDb: true,
  };

  await db.transaction(async (tx) => {
    await tx.insert(cloudFiles).values({
      id: savedFile.id,
      ownerId: savedFile.ownerId,
      folderId: savedFile.folderId,
      name: savedFile.name,
      storageName: savedFile.storageName,
      mimeType: savedFile.mimeType,
      category: savedFile.category,
      extension: savedFile.extension,
      sizeBytes: savedFile.sizeBytes,
      encodedLength: savedFile.encodedLength || savedFile.sizeBytes,
      codec: savedFile.codec || 'raw',
      checksumFnv1a: savedFile.checksumFnv1a || '',
      sha256: savedFile.sha256,
      chunkCount: chunks.length,
      codeVersion: savedFile.codeVersion || '1.0',
      description: savedFile.description || '',
      tagsJson: Array.isArray(savedFile.tags) ? savedFile.tags : [],
      textPreview: savedFile.textPreview,
      starred: savedFile.starred,
      trashedAt: savedFile.trashedAt,
      lastViewedAt: savedFile.lastViewedAt ?? null,
      createdAt: savedFile.createdAt,
      updatedAt: savedFile.updatedAt,
    });

    for (const chunk of chunks) {
      await tx.insert(cloudFileBlobs).values(chunk);
    }
  });

  return savedFile;
}

export async function replaceFileBlobAndMetaInDb(
  fileId: string,
  ownerId: string,
  data: Buffer,
  patch: Partial<
    Pick<
      CloudFile,
      'sizeBytes' | 'encodedLength' | 'codec' | 'checksumFnv1a' | 'sha256' | 'textPreview'
    >
  >
): Promise<CloudFile | null> {
  if (!isSqlConfigured()) return null;
  const now = Date.now();
  const chunks: Array<{
    fileId: string;
    chunkIndex: number;
    data: Buffer;
    byteLength: number;
    sha256: string;
    createdAt: number;
  }> = [];
  if (data.length === 0) {
    chunks.push({
      fileId,
      chunkIndex: 0,
      data: Buffer.alloc(0),
      byteLength: 0,
      sha256: sha256Hex(Buffer.alloc(0)),
      createdAt: now,
    });
  } else {
    let idx = 0;
    for (let offset = 0; offset < data.length; offset += BLOB_CHUNK_SIZE) {
      const slice = Buffer.from(data.subarray(offset, Math.min(data.length, offset + BLOB_CHUNK_SIZE)));
      chunks.push({
        fileId,
        chunkIndex: idx,
        data: slice,
        byteLength: slice.length,
        sha256: sha256Hex(slice),
        createdAt: now,
      });
      idx += 1;
    }
  }

  return db.transaction(async (tx) => {
    const updated = await tx
      .update(cloudFiles)
      .set({
        ...(patch.sizeBytes !== undefined ? { sizeBytes: patch.sizeBytes } : {}),
        ...(patch.encodedLength !== undefined ? { encodedLength: patch.encodedLength } : {}),
        ...(patch.codec !== undefined ? { codec: patch.codec } : {}),
        ...(patch.checksumFnv1a !== undefined ? { checksumFnv1a: patch.checksumFnv1a } : {}),
        ...(patch.sha256 !== undefined ? { sha256: patch.sha256 } : {}),
        ...(patch.textPreview !== undefined ? { textPreview: patch.textPreview } : {}),
        chunkCount: chunks.length,
        updatedAt: now,
      })
      .where(and(eq(cloudFiles.id, fileId), eq(cloudFiles.ownerId, ownerId)))
      .returning();

    if (!updated[0]) return null;
    await tx.delete(cloudFileBlobs).where(eq(cloudFileBlobs.fileId, fileId));
    for (const chunk of chunks) {
      await tx.insert(cloudFileBlobs).values(chunk);
    }
    return mapFileRow(updated[0]);
  });
}

export async function saveFileBlobToDb(fileId: string, data: Buffer): Promise<number> {
  if (!isSqlConfigured()) return 0;
  const now = Date.now();
  const chunks: Array<{
    fileId: string;
    chunkIndex: number;
    data: Buffer;
    byteLength: number;
    sha256: string;
    createdAt: number;
  }> = [];
  if (data.length === 0) {
    chunks.push({
      fileId,
      chunkIndex: 0,
      data: Buffer.alloc(0),
      byteLength: 0,
      sha256: sha256Hex(Buffer.alloc(0)),
      createdAt: now,
    });
  } else {
    let idx = 0;
    for (let offset = 0; offset < data.length; offset += BLOB_CHUNK_SIZE) {
      const slice = Buffer.from(data.subarray(offset, Math.min(data.length, offset + BLOB_CHUNK_SIZE)));
      chunks.push({
        fileId,
        chunkIndex: idx,
        data: slice,
        byteLength: slice.length,
        sha256: sha256Hex(slice),
        createdAt: now,
      });
      idx += 1;
    }
  }
  await db.transaction(async (tx) => {
    await tx.delete(cloudFileBlobs).where(eq(cloudFileBlobs.fileId, fileId));
    for (const chunk of chunks) {
      await tx.insert(cloudFileBlobs).values(chunk);
    }
  });
  return chunks.length;
}

export async function readFileBlobFromDb(
  fileId: string
): Promise<{ buffer: Buffer; chunkCount: number; chunksVerified: boolean } | null> {
  if (!isSqlConfigured()) return null;
  const rows = await db
    .select({
      chunkIndex: cloudFileBlobs.chunkIndex,
      data: cloudFileBlobs.data,
      byteLength: cloudFileBlobs.byteLength,
      sha256: cloudFileBlobs.sha256,
    })
    .from(cloudFileBlobs)
    .where(eq(cloudFileBlobs.fileId, fileId))
    .orderBy(asc(cloudFileBlobs.chunkIndex));

  if (rows.length === 0) return null;

  let chunksVerified = true;
  const parts: Buffer[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    const buf = Buffer.isBuffer(r.data) ? r.data : Buffer.from(r.data);
    if (r.chunkIndex !== i || buf.length !== r.byteLength || sha256Hex(buf) !== r.sha256) {
      chunksVerified = false;
    }
    parts.push(buf);
  }
  return {
    buffer: Buffer.concat(parts),
    chunkCount: rows.length,
    chunksVerified,
  };
}

export async function getFileBlobStatsInDb(
  fileId: string
): Promise<{ chunkCount: number; totalBytes: number } | null> {
  if (!isSqlConfigured()) return null;
  const rows = await db
    .select({
      chunkCount: sql<number>`count(*)::int`,
      totalBytes: sql<number>`coalesce(sum(${cloudFileBlobs.byteLength}), 0)::bigint`,
    })
    .from(cloudFileBlobs)
    .where(eq(cloudFileBlobs.fileId, fileId));
  const row = rows[0];
  if (!row || Number(row.chunkCount) === 0) return null;
  return {
    chunkCount: Number(row.chunkCount),
    totalBytes: Number(row.totalBytes),
  };
}

/**
 * Fast byte-range reader directly from Cloud SQL PostgreSQL.
 * Queries ONLY metadata first (no bytea payload!), determines the exact chunk
 * indices overlapping [start, end], and fetches ONLY those chunks so large
 * videos and audios start playing instantly with minimal RAM usage.
 */
export async function readFileRangeFromDb(
  fileId: string,
  start: number,
  end: number
): Promise<Buffer | null> {
  if (!isSqlConfigured()) return null;
  const metaRows = await db
    .select({
      chunkIndex: cloudFileBlobs.chunkIndex,
      byteLength: cloudFileBlobs.byteLength,
    })
    .from(cloudFileBlobs)
    .where(eq(cloudFileBlobs.fileId, fileId))
    .orderBy(asc(cloudFileBlobs.chunkIndex));

  if (metaRows.length === 0) return null;

  const needed: Array<{ chunkIndex: number; chunkStart: number; chunkEnd: number }> = [];
  let cursor = 0;
  for (const m of metaRows) {
    const len = Number(m.byteLength || 0);
    const cStart = cursor;
    const cEnd = cursor + len - 1;
    cursor += len;
    if (len > 0 && cEnd >= start && cStart <= end) {
      needed.push({ chunkIndex: m.chunkIndex, chunkStart: cStart, chunkEnd: cEnd });
    }
  }
  if (needed.length === 0) return Buffer.alloc(0);

  const indices = needed.map((n) => n.chunkIndex);
  const dataRows = await db
    .select({
      chunkIndex: cloudFileBlobs.chunkIndex,
      data: cloudFileBlobs.data,
      byteLength: cloudFileBlobs.byteLength,
      sha256: cloudFileBlobs.sha256,
    })
    .from(cloudFileBlobs)
    .where(and(eq(cloudFileBlobs.fileId, fileId), inArray(cloudFileBlobs.chunkIndex, indices)))
    .orderBy(asc(cloudFileBlobs.chunkIndex));

  const rowMap = new Map(dataRows.map((r) => [r.chunkIndex, r]));
  const slices: Buffer[] = [];
  for (const item of needed) {
    const r = rowMap.get(item.chunkIndex);
    if (!r) return null;
    const buf = Buffer.isBuffer(r.data) ? r.data : Buffer.from(r.data);
    if (buf.length !== r.byteLength || sha256Hex(buf) !== r.sha256) return null;
    const localStart = Math.max(0, start - item.chunkStart);
    const localEnd = Math.min(buf.length, end - item.chunkStart + 1);
    if (localEnd > localStart) {
      slices.push(buf.subarray(localStart, localEnd));
    }
  }
  return Buffer.concat(slices);
}

/**
 * Streams all chunks of a file from Cloud SQL one-by-one (constant ~1MB RAM)
 * with per-chunk SHA-256 verification. Ideal for disk cache healing and ZIP streaming.
 */
export async function streamFileChunksFromDb(
  fileId: string,
  onChunk: (buf: Buffer, chunkIndex: number) => Promise<void> | void
): Promise<{ ok: boolean; chunkCount: number; sha256: string; totalBytes: number }> {
  if (!isSqlConfigured()) return { ok: false, chunkCount: 0, sha256: '', totalBytes: 0 };
  const metaRows = await db
    .select({ chunkIndex: cloudFileBlobs.chunkIndex })
    .from(cloudFileBlobs)
    .where(eq(cloudFileBlobs.fileId, fileId))
    .orderBy(asc(cloudFileBlobs.chunkIndex));
  if (metaRows.length === 0) return { ok: false, chunkCount: 0, sha256: '', totalBytes: 0 };

  const hash = crypto.createHash('sha256');
  let totalBytes = 0;
  let verifiedCount = 0;
  const BATCH = 4;

  for (let i = 0; i < metaRows.length; i += BATCH) {
    const batchIndices = metaRows.slice(i, i + BATCH).map((m) => m.chunkIndex);
    const rows = await db
      .select({
        chunkIndex: cloudFileBlobs.chunkIndex,
        data: cloudFileBlobs.data,
        byteLength: cloudFileBlobs.byteLength,
        sha256: cloudFileBlobs.sha256,
      })
      .from(cloudFileBlobs)
      .where(and(eq(cloudFileBlobs.fileId, fileId), inArray(cloudFileBlobs.chunkIndex, batchIndices)))
      .orderBy(asc(cloudFileBlobs.chunkIndex));

    for (const r of rows) {
      const buf = Buffer.isBuffer(r.data) ? r.data : Buffer.from(r.data);
      if (buf.length !== r.byteLength || sha256Hex(buf) !== r.sha256) {
        return { ok: false, chunkCount: verifiedCount, sha256: '', totalBytes };
      }
      hash.update(buf);
      totalBytes += buf.length;
      verifiedCount += 1;
      await onChunk(buf, r.chunkIndex);
    }
  }

  return {
    ok: verifiedCount === metaRows.length,
    chunkCount: verifiedCount,
    sha256: hash.digest('hex'),
    totalBytes,
  };
}

// --- RESUMABLE CHUNKED UPLOADS ---

export interface CloudUploadSessionRow {
  id: string;
  ownerId: string;
  folderId: string | null;
  fileName: string;
  mimeType: string;
  totalSizeBytes: number;
  chunkSizeBytes: number;
  totalChunks: number;
  description: string;
  tags: string[];
  status: string;
  createdAt: number;
  updatedAt: number;
}

function mapUploadSessionRow(row: typeof cloudUploadSessions.$inferSelect): CloudUploadSessionRow {
  return {
    id: row.id,
    ownerId: row.ownerId,
    folderId: row.folderId ?? null,
    fileName: row.fileName,
    mimeType: row.mimeType,
    totalSizeBytes: Number(row.totalSizeBytes || 0),
    chunkSizeBytes: Number(row.chunkSizeBytes || BLOB_CHUNK_SIZE),
    totalChunks: Math.max(1, Number(row.totalChunks || 1)),
    description: row.description || '',
    tags: Array.isArray(row.tagsJson)
      ? row.tagsJson.filter((t): t is string => typeof t === 'string')
      : [],
    status: row.status || 'uploading',
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

export async function createUploadSessionInDb(
  session: CloudUploadSessionRow
): Promise<CloudUploadSessionRow> {
  if (!isSqlConfigured()) return session;
  await db.insert(cloudUploadSessions).values({
    id: session.id,
    ownerId: session.ownerId,
    folderId: session.folderId,
    fileName: session.fileName,
    mimeType: session.mimeType,
    totalSizeBytes: session.totalSizeBytes,
    chunkSizeBytes: session.chunkSizeBytes,
    totalChunks: session.totalChunks,
    description: session.description,
    tagsJson: session.tags,
    status: session.status,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  });
  return session;
}

export async function getUploadSessionInDb(
  uploadId: string,
  ownerId: string
): Promise<CloudUploadSessionRow | null> {
  if (!isSqlConfigured()) return null;
  const rows = await db
    .select()
    .from(cloudUploadSessions)
    .where(and(eq(cloudUploadSessions.id, uploadId), eq(cloudUploadSessions.ownerId, ownerId)))
    .limit(1);
  return rows[0] ? mapUploadSessionRow(rows[0]) : null;
}

export async function upsertUploadChunkInDb(
  uploadId: string,
  chunkIndex: number,
  data: Buffer
): Promise<{ sha256: string; byteLength: number }> {
  const hash = sha256Hex(data);
  if (!isSqlConfigured()) return { sha256: hash, byteLength: data.length };
  const now = Date.now();
  await db
    .insert(cloudUploadChunks)
    .values({
      uploadId,
      chunkIndex,
      data,
      byteLength: data.length,
      sha256: hash,
      createdAt: now,
    })
    .onConflictDoUpdate({
      target: [cloudUploadChunks.uploadId, cloudUploadChunks.chunkIndex],
      set: {
        data,
        byteLength: data.length,
        sha256: hash,
        createdAt: now,
      },
    });
  await db
    .update(cloudUploadSessions)
    .set({ updatedAt: now })
    .where(eq(cloudUploadSessions.id, uploadId));
  return { sha256: hash, byteLength: data.length };
}

export async function listUploadChunkIndicesInDb(uploadId: string): Promise<number[]> {
  if (!isSqlConfigured()) return [];
  const rows = await db
    .select({ chunkIndex: cloudUploadChunks.chunkIndex })
    .from(cloudUploadChunks)
    .where(eq(cloudUploadChunks.uploadId, uploadId))
    .orderBy(asc(cloudUploadChunks.chunkIndex));
  return rows.map((r) => r.chunkIndex);
}

export async function deleteUploadSessionInDb(uploadId: string, ownerId: string): Promise<void> {
  if (!isSqlConfigured()) return;
  await db
    .delete(cloudUploadSessions)
    .where(and(eq(cloudUploadSessions.id, uploadId), eq(cloudUploadSessions.ownerId, ownerId)));
}

/**
 * Atomically promotes staged upload chunks into cloud_files + cloud_file_blobs
 * directly inside PostgreSQL (zero Node.js RAM buffering of huge files!).
 */
export async function completeUploadSessionAtomicInDb(params: {
  uploadId: string;
  ownerId: string;
  file: CloudFile & { storageName: string };
}): Promise<{ file: CloudFile; sha256: string; checksumFnv1a: string; totalBytes: number; chunkCount: number }> {
  // Compute full SHA-256 + FNV-1a streaming in small batches (constant RAM!)
  const metaRows = await db
    .select({ chunkIndex: cloudUploadChunks.chunkIndex })
    .from(cloudUploadChunks)
    .where(eq(cloudUploadChunks.uploadId, params.uploadId))
    .orderBy(asc(cloudUploadChunks.chunkIndex));

  if (metaRows.length === 0) {
    throw new Error('Nenhum bloco encontrado para concluir o envio.');
  }

  const shaHash = crypto.createHash('sha256');
  let fnv = 0x811c9dc5;
  let totalBytes = 0;
  let textPreviewBuf: Buffer | null = null;
  const BATCH = 4;

  for (let i = 0; i < metaRows.length; i += BATCH) {
    const batchIndices = metaRows.slice(i, i + BATCH).map((m) => m.chunkIndex);
    const rows = await db
      .select({
        chunkIndex: cloudUploadChunks.chunkIndex,
        data: cloudUploadChunks.data,
        byteLength: cloudUploadChunks.byteLength,
        sha256: cloudUploadChunks.sha256,
      })
      .from(cloudUploadChunks)
      .where(
        and(
          eq(cloudUploadChunks.uploadId, params.uploadId),
          inArray(cloudUploadChunks.chunkIndex, batchIndices)
        )
      )
      .orderBy(asc(cloudUploadChunks.chunkIndex));

    for (const r of rows) {
      const buf = Buffer.isBuffer(r.data) ? r.data : Buffer.from(r.data);
      if (buf.length !== r.byteLength || sha256Hex(buf) !== r.sha256) {
        throw new Error('Integridade de bloco inválida durante a finalização.');
      }
      if (i === 0 && r.chunkIndex === 0 && !textPreviewBuf) {
        textPreviewBuf = buf.subarray(0, 12000);
      }
      shaHash.update(buf);
      for (let b = 0; b < buf.length; b += 1) {
        fnv ^= buf[b];
        fnv = Math.imul(fnv, 0x01000193) >>> 0;
      }
      totalBytes += buf.length;
    }
  }

  const finalSha = shaHash.digest('hex');
  const finalFnv = (fnv >>> 0).toString(16).padStart(8, '0');
  const now = Date.now();
  const isText = params.file.category === 'text' || params.file.category === 'code';
  const textPreview =
    isText && textPreviewBuf
      ? textPreviewBuf.toString('utf8').replace(/\0/g, '').slice(0, 2000)
      : params.file.textPreview;

  const savedFile: CloudFile & { storageName: string } = {
    ...params.file,
    sizeBytes: totalBytes,
    encodedLength: totalBytes,
    sha256: finalSha,
    checksumFnv1a: finalFnv,
    chunkCount: metaRows.length,
    textPreview,
    updatedAt: now,
    blobStoredInDb: true,
  };

  await db.transaction(async (tx) => {
    await tx.insert(cloudFiles).values({
      id: savedFile.id,
      ownerId: savedFile.ownerId,
      folderId: savedFile.folderId,
      name: savedFile.name,
      storageName: savedFile.storageName,
      mimeType: savedFile.mimeType,
      category: savedFile.category,
      extension: savedFile.extension,
      sizeBytes: savedFile.sizeBytes,
      encodedLength: savedFile.encodedLength,
      codec: savedFile.codec || 'raw',
      checksumFnv1a: savedFile.checksumFnv1a,
      sha256: savedFile.sha256,
      chunkCount: savedFile.chunkCount,
      codeVersion: savedFile.codeVersion || '1.0',
      description: savedFile.description || '',
      tagsJson: Array.isArray(savedFile.tags) ? savedFile.tags : [],
      textPreview: savedFile.textPreview,
      starred: savedFile.starred,
      trashedAt: null,
      lastViewedAt: null,
      createdAt: savedFile.createdAt,
      updatedAt: savedFile.updatedAt,
    });

    await tx.execute(sql`
      INSERT INTO cloud_file_blobs (file_id, chunk_index, data, byte_length, sha256, created_at)
      SELECT ${savedFile.id}, chunk_index, data, byte_length, sha256, created_at
      FROM cloud_upload_chunks
      WHERE upload_id = ${params.uploadId}
      ORDER BY chunk_index ASC
    `);

    await tx
      .delete(cloudUploadSessions)
      .where(
        and(eq(cloudUploadSessions.id, params.uploadId), eq(cloudUploadSessions.ownerId, params.ownerId))
      );
  });

  return {
    file: savedFile,
    sha256: finalSha,
    checksumFnv1a: finalFnv,
    totalBytes,
    chunkCount: metaRows.length,
  };
}

/**
 * Ensures a nested relative folder path exists under baseParentId for folder uploads.
 * Reuses existing non-trashed folders with matching names (case-insensitive).
 */
export async function ensureFolderPathInDb(
  ownerId: string,
  baseParentId: string | null,
  segments: string[]
): Promise<{ folderId: string | null; createdFolders: CloudFolder[] }> {
  const existing = await listUserFolders(ownerId);
  const byParentAndName = new Map<string, CloudFolder>();
  for (const f of existing) {
    if (f.trashedAt !== null) continue;
    const key = `${f.parentId || 'root'}::${f.name.trim().toLowerCase()}`;
    byParentAndName.set(key, f);
  }

  let currentParent = baseParentId;
  const createdFolders: CloudFolder[] = [];

  for (const rawSeg of segments) {
    const clean = rawSeg.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!clean || clean === '.' || clean === '..') continue;
    const key = `${currentParent || 'root'}::${clean.toLowerCase()}`;
    const found = byParentAndName.get(key);
    if (found) {
      currentParent = found.id;
      continue;
    }
    const now = Date.now();
    const newFolder: CloudFolder = {
      id: `cld-${crypto.randomUUID()}`,
      ownerId,
      parentId: currentParent,
      name: clean,
      color: '#2563EB',
      iconName: 'Folder',
      iconColor: '',
      description: '',
      starred: false,
      trashedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await createFolderInDb(newFolder);
    byParentAndName.set(key, newFolder);
    createdFolders.push(newFolder);
    currentParent = newFolder.id;
  }

  return { folderId: currentParent, createdFolders };
}

export async function updateFileInDb(
  fileId: string,
  ownerId: string,
  patch: Partial<
    Pick<
      CloudFile,
      | 'name'
      | 'folderId'
      | 'description'
      | 'tags'
      | 'textPreview'
      | 'sizeBytes'
      | 'encodedLength'
      | 'codec'
      | 'checksumFnv1a'
      | 'sha256'
      | 'starred'
      | 'trashedAt'
      | 'lastViewedAt'
    >
  >
): Promise<CloudFile | null> {
  if (!isSqlConfigured()) return null;
  const updated = await db
    .update(cloudFiles)
    .set({
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.folderId !== undefined ? { folderId: patch.folderId } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.tags !== undefined ? { tagsJson: patch.tags } : {}),
      ...(patch.textPreview !== undefined ? { textPreview: patch.textPreview } : {}),
      ...(patch.sizeBytes !== undefined ? { sizeBytes: patch.sizeBytes } : {}),
      ...(patch.encodedLength !== undefined ? { encodedLength: patch.encodedLength } : {}),
      ...(patch.codec !== undefined ? { codec: patch.codec } : {}),
      ...(patch.checksumFnv1a !== undefined ? { checksumFnv1a: patch.checksumFnv1a } : {}),
      ...(patch.sha256 !== undefined ? { sha256: patch.sha256 } : {}),
      ...(patch.starred !== undefined ? { starred: patch.starred } : {}),
      ...(patch.trashedAt !== undefined ? { trashedAt: patch.trashedAt } : {}),
      ...(patch.lastViewedAt !== undefined ? { lastViewedAt: patch.lastViewedAt } : {}),
      updatedAt: Date.now(),
    })
    .where(and(eq(cloudFiles.id, fileId), eq(cloudFiles.ownerId, ownerId)))
    .returning();
  return updated[0] ? mapFileRow(updated[0]) : null;
}

export async function deleteFilesInDb(fileIds: string[], ownerId: string): Promise<void> {
  if (!isSqlConfigured() || fileIds.length === 0) return;
  await db
    .delete(cloudFiles)
    .where(and(inArray(cloudFiles.id, fileIds), eq(cloudFiles.ownerId, ownerId)));
}

// --- SHARES ---

export async function listSharesSentByUser(ownerId: string): Promise<CloudShareRecord[]> {
  if (!isSqlConfigured()) return [];
  const rows = await db
    .select()
    .from(cloudShares)
    .where(eq(cloudShares.ownerId, ownerId))
    .orderBy(desc(cloudShares.createdAt));
  return rows.map(mapShareRow);
}

export async function listFilesSharedWithUser(
  targetUserId: string
): Promise<Array<{ share: CloudShareRecord; file: CloudFile }>> {
  if (!isSqlConfigured()) return [];
  const shareRows = await db
    .select()
    .from(cloudShares)
    .where(and(eq(cloudShares.targetUserId, targetUserId), eq(cloudShares.active, true)))
    .orderBy(desc(cloudShares.createdAt));
  if (shareRows.length === 0) return [];
  const fileIds = Array.from(new Set(shareRows.map((s) => s.fileId)));
  const fileRows = await db.select().from(cloudFiles).where(inArray(cloudFiles.id, fileIds));
  const fileById = new Map(fileRows.map((f) => [f.id, mapFileRow(f)]));
  const out: Array<{ share: CloudShareRecord; file: CloudFile }> = [];
  for (const s of shareRows) {
    const f = fileById.get(s.fileId);
    if (f && !f.trashedAt) {
      out.push({ share: mapShareRow(s), file: f });
    }
  }
  return out;
}

export async function createShareInDb(params: {
  id: string;
  file: CloudFile;
  ownerId: string;
  targetUserId: string | null;
  rawToken?: string | null;
  label?: string;
  recipientHint?: string;
  accessLevel?: 'view' | 'download';
  stylePreset?: SharePageStyle;
  accentColor?: string;
  welcomeMessage?: string;
  requireVisitorName?: boolean;
  allowedRecipients?: string[];
  expiresAt?: number | null;
  maxViews?: number | null;
}): Promise<CloudShareRecord> {
  const now = Date.now();
  const shareTokenHash = params.rawToken ? hashShareToken(params.rawToken) : null;
  const shareTokenPreview = params.rawToken ? `${params.rawToken.slice(0, 8)}...` : null;
  const accessLevel = params.accessLevel === 'download' ? 'download' : 'view';
  const stylePreset: SharePageStyle =
    params.stylePreset === 'minimal' || params.stylePreset === 'immersive'
      ? params.stylePreset
      : 'card';
  const allowedRecipients = Array.isArray(params.allowedRecipients) ? params.allowedRecipients : [];

  const rowValues = {
    id: params.id,
    fileId: params.file.id,
    ownerId: params.ownerId,
    targetUserId: params.targetUserId,
    shareTokenHash,
    shareTokenPreview,
    tokenValue: params.rawToken ?? null,
    fileName: params.file.name,
    fileCategory: params.file.category,
    fileMimeType: params.file.mimeType,
    fileSizeBytes: params.file.sizeBytes,
    label: params.label || 'Link compartilhado',
    recipientHint: params.recipientHint || '',
    stylePreset,
    accentColor: params.accentColor || '#2563EB',
    welcomeMessage: params.welcomeMessage || '',
    requireVisitorName: params.requireVisitorName !== false,
    allowedRecipientsJson: allowedRecipients,
    active: true,
    expiresAt: params.expiresAt ?? null,
    maxViews: params.maxViews ?? null,
    viewsCount: 0,
    downloadsCount: 0,
    lastAccessedAt: null,
    lastViewerName: null,
    accessLevel,
    createdAt: now,
    updatedAt: now,
  };

  if (isSqlConfigured()) {
    await db.insert(cloudShares).values(rowValues);
  }

  return {
    id: rowValues.id,
    token: params.rawToken || '',
    fileId: rowValues.fileId,
    fileName: rowValues.fileName,
    fileCategory: params.file.category,
    fileMimeType: rowValues.fileMimeType,
    fileSizeBytes: rowValues.fileSizeBytes,
    ownerId: rowValues.ownerId,
    targetUserId: rowValues.targetUserId,
    shareTokenPreview,
    label: rowValues.label,
    recipientHint: rowValues.recipientHint,
    accessLevel,
    stylePreset,
    accentColor: rowValues.accentColor,
    welcomeMessage: rowValues.welcomeMessage,
    requireVisitorName: rowValues.requireVisitorName,
    allowedRecipients,
    active: true,
    expiresAt: rowValues.expiresAt,
    maxViews: rowValues.maxViews,
    viewsCount: 0,
    downloadsCount: 0,
    lastAccessedAt: null,
    lastViewerName: null,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateShareInDb(
  shareId: string,
  ownerId: string,
  patch: Partial<{
    accessLevel: 'view' | 'download';
    stylePreset: SharePageStyle;
    accentColor: string;
    welcomeMessage: string;
    requireVisitorName: boolean;
    active: boolean;
    label: string;
    recipientHint: string;
    allowedRecipients: string[];
    expiresAt: number | null;
    maxViews: number | null;
  }>
): Promise<CloudShareRecord | null> {
  if (!isSqlConfigured()) return null;
  const updated = await db
    .update(cloudShares)
    .set({
      ...(patch.accessLevel !== undefined ? { accessLevel: patch.accessLevel } : {}),
      ...(patch.stylePreset !== undefined ? { stylePreset: patch.stylePreset } : {}),
      ...(patch.accentColor !== undefined ? { accentColor: patch.accentColor } : {}),
      ...(patch.welcomeMessage !== undefined ? { welcomeMessage: patch.welcomeMessage } : {}),
      ...(patch.requireVisitorName !== undefined ? { requireVisitorName: patch.requireVisitorName } : {}),
      ...(patch.active !== undefined ? { active: patch.active } : {}),
      ...(patch.label !== undefined ? { label: patch.label } : {}),
      ...(patch.recipientHint !== undefined ? { recipientHint: patch.recipientHint } : {}),
      ...(patch.allowedRecipients !== undefined ? { allowedRecipientsJson: patch.allowedRecipients } : {}),
      ...(patch.expiresAt !== undefined ? { expiresAt: patch.expiresAt } : {}),
      ...(patch.maxViews !== undefined ? { maxViews: patch.maxViews } : {}),
      updatedAt: Date.now(),
    })
    .where(and(eq(cloudShares.id, shareId), eq(cloudShares.ownerId, ownerId)))
    .returning();
  return updated[0] ? mapShareRow(updated[0]) : null;
}

export async function deleteShareInDb(shareId: string, ownerId: string): Promise<boolean> {
  if (!isSqlConfigured()) return false;
  const deleted = await db
    .delete(cloudShares)
    .where(and(eq(cloudShares.id, shareId), eq(cloudShares.ownerId, ownerId)))
    .returning();
  return deleted.length > 0;
}

export async function hasUserShareAccess(fileId: string, userId: string): Promise<boolean> {
  if (!isSqlConfigured()) return false;
  const rows = await db
    .select({ id: cloudShares.id })
    .from(cloudShares)
    .where(
      and(
        eq(cloudShares.fileId, fileId),
        eq(cloudShares.targetUserId, userId),
        eq(cloudShares.active, true)
      )
    )
    .limit(1);
  return rows.length > 0;
}

export async function getShareAndFileByToken(
  rawToken: string
): Promise<{ share: CloudShareRecord; file: CloudFile } | null> {
  if (!isSqlConfigured() || !rawToken) return null;
  const hash = hashShareToken(rawToken);
  const rows = await db
    .select()
    .from(cloudShares)
    .where(and(eq(cloudShares.shareTokenHash, hash), isNotNull(cloudShares.shareTokenHash)))
    .limit(1);
  if (!rows[0]) return null;
  const file = await getFileById(rows[0].fileId);
  if (!file || file.trashedAt) return null;
  return { share: mapShareRow(rows[0]), file };
}

export async function recordShareAccessLogInDb(entry: ShareAccessLog): Promise<ShareAccessLog> {
  if (!isSqlConfigured()) return entry;
  await db.transaction(async (tx) => {
    await tx.insert(cloudShareAccessLogs).values({
      id: entry.id,
      shareId: entry.shareId,
      fileId: entry.fileId,
      fileName: entry.fileName,
      ownerId: entry.ownerId,
      viewerName: entry.viewerName,
      viewerEmail: entry.viewerEmail,
      action: entry.action,
      deviceLabel: entry.deviceLabel,
      accessedAt: entry.accessedAt,
    });

    if (entry.action === 'download') {
      await tx
        .update(cloudShares)
        .set({
          downloadsCount: sql`${cloudShares.downloadsCount} + 1`,
          lastAccessedAt: entry.accessedAt,
          lastViewerName: entry.viewerName,
          updatedAt: entry.accessedAt,
        })
        .where(eq(cloudShares.id, entry.shareId));
    } else {
      await tx
        .update(cloudShares)
        .set({
          viewsCount: sql`${cloudShares.viewsCount} + 1`,
          lastAccessedAt: entry.accessedAt,
          lastViewerName: entry.viewerName,
          updatedAt: entry.accessedAt,
        })
        .where(eq(cloudShares.id, entry.shareId));
    }
  });
  return entry;
}

export async function listAccessLogsByOwner(ownerId: string, limit = 200): Promise<ShareAccessLog[]> {
  if (!isSqlConfigured()) return [];
  const rows = await db
    .select()
    .from(cloudShareAccessLogs)
    .where(eq(cloudShareAccessLogs.ownerId, ownerId))
    .orderBy(desc(cloudShareAccessLogs.accessedAt))
    .limit(limit);
  return rows.map(mapAccessLogRow);
}

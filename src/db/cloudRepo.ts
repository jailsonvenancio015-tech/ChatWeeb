import crypto from 'node:crypto';
import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import { db, isSqlConfigured } from './index.ts';
import { cloudFiles, cloudFolders, cloudShares } from './schema.ts';
import type { CloudFile, CloudFileCategory, CloudFolder, CloudShareRecord } from '../types/cloud.ts';

export function hashShareToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function mapFolderRow(row: typeof cloudFolders.$inferSelect): CloudFolder {
  return {
    id: row.id,
    ownerId: row.ownerId,
    parentId: row.parentId ?? null,
    name: row.name,
    color: row.color,
    starred: Boolean(row.starred),
    trashedAt: row.trashedAt !== null ? Number(row.trashedAt) : null,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

function mapFileRow(row: typeof cloudFiles.$inferSelect): CloudFile {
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
    sha256: row.sha256,
    description: row.description,
    textPreview: row.textPreview ?? null,
    starred: Boolean(row.starred),
    trashedAt: row.trashedAt !== null ? Number(row.trashedAt) : null,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

function mapShareRow(row: typeof cloudShares.$inferSelect): CloudShareRecord {
  return {
    id: row.id,
    fileId: row.fileId,
    ownerId: row.ownerId,
    targetUserId: row.targetUserId ?? null,
    shareTokenPreview: row.shareTokenPreview ?? null,
    accessLevel: row.accessLevel === 'download' ? 'download' : 'view',
    createdAt: Number(row.createdAt),
  };
}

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
  patch: Partial<Pick<CloudFolder, 'name' | 'parentId' | 'color' | 'starred' | 'trashedAt'>>
): Promise<CloudFolder | null> {
  if (!isSqlConfigured()) return null;
  const updated = await db
    .update(cloudFolders)
    .set({
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.parentId !== undefined ? { parentId: patch.parentId } : {}),
      ...(patch.color !== undefined ? { color: patch.color } : {}),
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

export async function listUserFiles(ownerId: string): Promise<CloudFile[]> {
  if (!isSqlConfigured()) return [];
  const rows = await db
    .select()
    .from(cloudFiles)
    .where(eq(cloudFiles.ownerId, ownerId))
    .orderBy(desc(cloudFiles.updatedAt));
  return rows.map(mapFileRow);
}

export async function getFileById(fileId: string): Promise<CloudFile | null> {
  if (!isSqlConfigured()) return null;
  const rows = await db.select().from(cloudFiles).where(eq(cloudFiles.id, fileId)).limit(1);
  return rows[0] ? mapFileRow(rows[0]) : null;
}

export async function createFileInDb(file: CloudFile): Promise<CloudFile> {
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
    sha256: file.sha256,
    description: file.description,
    textPreview: file.textPreview,
    starred: file.starred,
    trashedAt: file.trashedAt,
    createdAt: file.createdAt,
    updatedAt: file.updatedAt,
  });
  return file;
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
      | 'textPreview'
      | 'sizeBytes'
      | 'sha256'
      | 'starred'
      | 'trashedAt'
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
      ...(patch.textPreview !== undefined ? { textPreview: patch.textPreview } : {}),
      ...(patch.sizeBytes !== undefined ? { sizeBytes: patch.sizeBytes } : {}),
      ...(patch.sha256 !== undefined ? { sha256: patch.sha256 } : {}),
      ...(patch.starred !== undefined ? { starred: patch.starred } : {}),
      ...(patch.trashedAt !== undefined ? { trashedAt: patch.trashedAt } : {}),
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
    .where(eq(cloudShares.targetUserId, targetUserId))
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
  fileId: string;
  ownerId: string;
  targetUserId: string | null;
  rawToken?: string | null;
  accessLevel?: 'view' | 'download';
}): Promise<CloudShareRecord> {
  const createdAt = Date.now();
  const shareTokenHash = params.rawToken ? hashShareToken(params.rawToken) : null;
  const shareTokenPreview = params.rawToken ? `${params.rawToken.slice(0, 8)}...` : null;
  const accessLevel = params.accessLevel === 'download' ? 'download' : 'view';
  if (isSqlConfigured()) {
    await db.insert(cloudShares).values({
      id: params.id,
      fileId: params.fileId,
      ownerId: params.ownerId,
      targetUserId: params.targetUserId,
      shareTokenHash,
      shareTokenPreview,
      accessLevel,
      createdAt,
    });
  }
  return {
    id: params.id,
    fileId: params.fileId,
    ownerId: params.ownerId,
    targetUserId: params.targetUserId,
    shareTokenPreview,
    accessLevel,
    createdAt,
  };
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
    .where(and(eq(cloudShares.fileId, fileId), eq(cloudShares.targetUserId, userId)))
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

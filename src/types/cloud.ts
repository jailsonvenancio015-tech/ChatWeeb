export type CloudFileCategory = 'image' | 'video' | 'pdf' | 'text' | 'audio' | 'archive' | 'other';

export type CloudSection =
  | 'drive'
  | 'recent'
  | 'starred'
  | 'shared'
  | 'trash'
  | 'storage';

export type CloudSortField = 'name' | 'updatedAt' | 'sizeBytes' | 'category';
export type CloudSortDirection = 'asc' | 'desc';

export interface CloudFolder {
  id: string;
  ownerId: string;
  parentId: string | null;
  name: string;
  color: string;
  starred: boolean;
  trashedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface CloudFile {
  id: string;
  ownerId: string;
  folderId: string | null;
  name: string;
  storageName: string;
  mimeType: string;
  category: CloudFileCategory;
  extension: string;
  sizeBytes: number;
  sha256: string;
  description: string;
  textPreview: string | null;
  starred: boolean;
  trashedAt: number | null;
  createdAt: number;
  updatedAt: number;
  ownerName?: string;
  ownerHandle?: string;
  ownerAppId?: string;
}

export interface CloudShareRecord {
  id: string;
  fileId: string;
  ownerId: string;
  targetUserId: string | null;
  targetName?: string;
  targetHandle?: string;
  targetAppId?: string;
  shareTokenPreview: string | null;
  accessLevel: 'view' | 'download';
  createdAt: number;
}

export interface CloudStorageSummary {
  quotaBytes: number;
  usedBytes: number;
  trashBytes: number;
  freeBytes: number;
  usedPercent: number;
  fileCount: number;
  folderCount: number;
  trashCount: number;
  byCategory: Record<CloudFileCategory, { bytes: number; count: number }>;
}

export interface CloudUserAccount {
  id: string;
  appId: string;
  name: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  accentColor: string;
  joinedAt: number;
}

export interface CloudOverviewPayload {
  ok: boolean;
  folders: CloudFolder[];
  files: CloudFile[];
  sharesSent: CloudShareRecord[];
  sharedWithMe: Array<{ share: CloudShareRecord; file: CloudFile }>;
  summary: CloudStorageSummary;
}

export type CloudFileCategory =
  | 'image'
  | 'video'
  | 'pdf'
  | 'text'
  | 'audio'
  | 'archive'
  | 'code'
  | 'other';

export type CloudSection =
  | 'drive'
  | 'recent'
  | 'starred'
  | 'shared'
  | 'activity'
  | 'storage'
  | 'trash'
  | 'settings';

export type CloudViewMode =
  | 'grid-compact'
  | 'grid-standard'
  | 'grid-large'
  | 'list-detailed'
  | 'list-compact'
  | 'gallery'
  | 'columns';

export type CloudSortField = 'name' | 'updatedAt' | 'sizeBytes' | 'category';
export type CloudSortDirection = 'asc' | 'desc';

export type ThemeMode = 'light' | 'dark' | 'amoled' | 'system';
export type UiDensity = 'compact' | 'standard' | 'comfortable';
export type FontChoice = 'jakarta' | 'dm' | 'mono' | 'system';
export type FolderCardStyle = 'tinted' | 'solid' | 'minimal';
export type FolderSize = 'compact' | 'standard' | 'large';
export type CornerStyle = 'sharp' | 'soft' | 'rounded';
export type SurfaceStyle = 'clean' | 'dots' | 'grid' | 'gradient';
export type FileThumbRatio = 'landscape' | 'square' | 'compact';
export type ShareAccessLevel = 'view' | 'download';
export type SharePageStyle = 'minimal' | 'card' | 'immersive';

export interface UserPreferences {
  theme: ThemeMode;
  accentColor: string;
  density: UiDensity;
  fontChoice: FontChoice;
  cornerStyle: CornerStyle;
  surfaceStyle: SurfaceStyle;
  glassEffects: boolean;
  reducedMotion: boolean;
  folderStyle: FolderCardStyle;
  folderSize: FolderSize;
  showFolderCounts: boolean;
  showFolderStar: boolean;
  defaultViewMode: CloudViewMode;
  defaultSortField: CloudSortField;
  defaultSortDirection: CloudSortDirection;
  fileThumbRatio: FileThumbRatio;
  showFileExtensions: boolean;
  showFileDate: boolean;
  showFileSize: boolean;
  showFileCategoryBadge: boolean;
  showCodeIntegrityBadge: boolean;
  compactSidebar: boolean;
  confirmBeforeDelete: boolean;
  rememberLastFolder: boolean;
  defaultShareStyle: SharePageStyle;
  defaultShareAccess: ShareAccessLevel;
  defaultShareHours: number;
  defaultRequireVisitorName: boolean;
  defaultShareWelcome: string;
}

export interface CloudUserAccount {
  id: string;
  appId: string;
  name: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  accentColor: string;
  quotaBytes: number;
  joinedAt: number;
  preferences: UserPreferences;
  isDemo?: boolean;
}

export interface CloudFolder {
  id: string;
  ownerId: string;
  parentId: string | null;
  name: string;
  color: string;
  iconName: string;
  iconColor: string;
  description: string;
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
  storageName?: string;
  mimeType: string;
  category: CloudFileCategory;
  extension: string;
  sizeBytes: number;
  encodedLength: number;
  codec: 'b64' | 'gz64' | 'raw';
  checksumFnv1a: string;
  sha256: string;
  chunkCount: number;
  codeVersion: string;
  description: string;
  tags: string[];
  textPreview: string | null;
  starred: boolean;
  trashedAt: number | null;
  lastViewedAt: number | null;
  createdAt: number;
  updatedAt: number;
  ownerName?: string;
  ownerHandle?: string;
  ownerAppId?: string;
  blobStoredInDb?: boolean;
}

export interface ShareAccessLog {
  id: string;
  shareId: string;
  fileId: string;
  fileName: string;
  ownerId: string;
  viewerName: string;
  viewerEmail: string;
  action: 'view' | 'download';
  deviceLabel: string;
  accessedAt: number;
}

export interface CloudShareRecord {
  id: string;
  token: string;
  fileId: string;
  fileName: string;
  fileCategory: CloudFileCategory;
  fileMimeType: string;
  fileSizeBytes: number;
  ownerId: string;
  targetUserId?: string | null;
  targetName?: string;
  targetHandle?: string;
  targetAppId?: string;
  shareTokenPreview?: string | null;
  label: string;
  recipientHint: string;
  accessLevel: ShareAccessLevel;
  stylePreset?: SharePageStyle;
  accentColor?: string;
  welcomeMessage?: string;
  requireVisitorName?: boolean;
  allowedRecipients?: string[];
  active: boolean;
  expiresAt: number | null;
  maxViews: number | null;
  viewsCount: number;
  downloadsCount: number;
  lastAccessedAt: number | null;
  lastViewerName: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface CloudStorageSummary {
  quotaBytes: number;
  usedBytes: number;
  encodedBytes: number;
  savedBytes: number;
  trashBytes: number;
  freeBytes: number;
  usedPercent: number;
  fileCount: number;
  folderCount: number;
  trashCount: number;
  shareCount: number;
  totalViews: number;
  totalDownloads: number;
  byCategory: Record<CloudFileCategory, { bytes: number; count: number }>;
}

export interface CloudOverviewPayload {
  ok: boolean;
  folders: CloudFolder[];
  files: CloudFile[];
  shares: CloudShareRecord[];
  sharesSent?: CloudShareRecord[];
  sharedWithMe?: Array<{ share: CloudShareRecord; file: CloudFile }>;
  accessLogs: ShareAccessLog[];
  summary: CloudStorageSummary;
}

export interface PublicSharePayload {
  ok: boolean;
  share: {
    token: string;
    label: string;
    accessLevel: ShareAccessLevel;
    stylePreset: SharePageStyle;
    accentColor: string;
    welcomeMessage: string;
    requireVisitorName: boolean;
    restrictedAccess: boolean;
    active: boolean;
    expiresAt: number | null;
    maxViews: number | null;
    viewsCount: number;
    downloadsCount: number;
    ownerName: string;
    ownerHandle: string;
    ownerAvatarUrl: string;
  };
  file: {
    id: string;
    name: string;
    mimeType: string;
    category: CloudFileCategory;
    extension: string;
    sizeBytes: number;
    description: string;
    updatedAt: number;
    checksumFnv1a: string;
    codeVersion: string;
    textPreview: string | null;
  };
}

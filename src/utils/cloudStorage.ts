import type {
  CloudFile,
  CloudFileCategory,
  CloudFolder,
  CloudSortDirection,
  CloudSortField,
  CloudStorageSummary,
} from '../types/cloud.ts';

/** 2 TB (binary Tebibytes = 2 * 1024^4 bytes) per user account */
export const CLOUD_QUOTA_BYTES = 2 * 1024 * 1024 * 1024 * 1024;

export const CLOUD_CATEGORY_LABELS: Record<CloudFileCategory, string> = {
  image: 'Imagens',
  video: 'Vídeos',
  pdf: 'PDF',
  text: 'Textos',
  audio: 'Áudio',
  code: 'Código',
  archive: 'Compactados',
  other: 'Outros',
};

export const CLOUD_CATEGORY_COLORS: Record<CloudFileCategory, string> = {
  image: '#2563eb',
  video: '#7c3aed',
  pdf: '#dc2626',
  text: '#0d9488',
  audio: '#d97706',
  code: '#4f46e5',
  archive: '#475569',
  other: '#64748b',
};

export function createEmptyCategoryBreakdown(): Record<
  CloudFileCategory,
  { bytes: number; count: number }
> {
  return {
    image: { bytes: 0, count: 0 },
    video: { bytes: 0, count: 0 },
    pdf: { bytes: 0, count: 0 },
    text: { bytes: 0, count: 0 },
    audio: { bytes: 0, count: 0 },
    code: { bytes: 0, count: 0 },
    archive: { bytes: 0, count: 0 },
    other: { bytes: 0, count: 0 },
  };
}

export function formatBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(safe) / Math.log(1024)));
  const val = safe / Math.pow(1024, idx);
  if (idx === 0) return `${Math.round(val)} B`;
  const formatted = val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2);
  return `${formatted.replace('.', ',')} ${units[idx]}`;
}

export function extractFileExtension(fileName: string): string {
  const clean = fileName.trim();
  const dot = clean.lastIndexOf('.');
  if (dot <= 0 || dot === clean.length - 1) return '';
  const ext = clean
    .slice(dot + 1)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 12);
  return ext;
}

export function sanitizeFileName(raw: string, fallback = 'arquivo'): string {
  const base = raw
    .replace(/[\\/\0\r\n<>:"|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  if (!base || base === '.' || base === '..') return fallback;
  return base;
}

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'yaml',
  'yml',
  'toml',
  'ini',
  'log',
  'sql',
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'py',
  'rs',
  'go',
  'java',
  'c',
  'cpp',
  'h',
  'css',
  'scss',
  'sh',
  'env',
  'doc',
  'docx',
  'rtf',
  'odt',
]);

const ARCHIVE_EXTENSIONS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'tgz']);

const IMAGE_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'avif',
  'bmp',
  'heic',
  'heif',
  'tiff',
  'svg',
  'ico',
]);

const VIDEO_EXTENSIONS = new Set([
  'mp4',
  'webm',
  'mov',
  'mkv',
  'avi',
  'm4v',
  '3gp',
  'ogv',
  'mpeg',
  'mpg',
]);

const AUDIO_EXTENSIONS = new Set(['mp3', 'm4a', 'wav', 'ogg', 'weba', 'aac', 'flac', 'opus']);

export function classifyFileCategory(mimeType: string, fileName = ''): CloudFileCategory {
  const mime = (mimeType || '').toLowerCase().split(';')[0].trim();
  const ext = extractFileExtension(fileName);

  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (mime.startsWith('image/') || IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (mime.startsWith('video/') || VIDEO_EXTENSIONS.has(ext)) return 'video';
  if (mime.startsWith('audio/') || AUDIO_EXTENSIONS.has(ext)) return 'audio';
  if (
    mime.includes('zip') ||
    mime.includes('tar') ||
    mime.includes('gzip') ||
    mime.includes('rar') ||
    mime.includes('7z') ||
    ARCHIVE_EXTENSIONS.has(ext)
  ) {
    return 'archive';
  }
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    mime === 'application/msword' ||
    mime.includes('wordprocessingml') ||
    mime.includes('spreadsheetml') ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return 'text';
  }
  return 'other';
}

/** Active formats that must ALWAYS be downloaded as attachment to prevent XSS */
export function isDangerousInlineMime(mimeType: string, fileName = ''): boolean {
  const mime = (mimeType || '').toLowerCase().split(';')[0].trim();
  const ext = extractFileExtension(fileName);
  const blockedMimes = new Set([
    'text/html',
    'application/xhtml+xml',
    'image/svg+xml',
    'application/javascript',
    'text/javascript',
    'application/xml',
    'text/xml',
  ]);
  const blockedExts = new Set(['html', 'htm', 'xhtml', 'svg', 'svgz', 'js', 'mjs', 'cjs', 'xml']);
  return blockedMimes.has(mime) || blockedExts.has(ext);
}

export function isEditableTextFile(mimeType: string, fileName = ''): boolean {
  if (isDangerousInlineMime(mimeType, fileName)) {
    const ext = extractFileExtension(fileName);
    if (ext === 'svg' || ext === 'svgz') return false;
  }
  const mime = (mimeType || '').toLowerCase().split(';')[0].trim();
  const ext = extractFileExtension(fileName);
  const binaryTextExts = new Set(['doc', 'docx', 'odt', 'rtf', 'xlsx', 'xls']);
  if (binaryTextExts.has(ext)) return false;
  return (
    mime === 'text/plain' ||
    mime === 'text/markdown' ||
    mime === 'text/csv' ||
    mime === 'application/json' ||
    ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log', 'yaml', 'yml', 'sql', 'ts', 'tsx', 'js', 'py', 'rs', 'go', 'css', 'sh', 'ini', 'toml'].includes(
      ext
    )
  );
}

export function isPreviewableInline(mimeType: string, fileName = ''): boolean {
  if (isDangerousInlineMime(mimeType, fileName)) return false;
  const cat = classifyFileCategory(mimeType, fileName);
  if (cat === 'image' || cat === 'video' || cat === 'audio' || cat === 'pdf') return true;
  return isEditableTextFile(mimeType, fileName);
}

export function buildBreadcrumbs(
  folders: CloudFolder[],
  currentFolderId: string | null
): CloudFolder[] {
  if (!currentFolderId) return [];
  const byId = new Map<string, CloudFolder>();
  for (const f of folders) byId.set(f.id, f);

  const trail: CloudFolder[] = [];
  const visited = new Set<string>();
  let cursor: string | null = currentFolderId;
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const node = byId.get(cursor);
    if (!node) break;
    trail.unshift(node);
    cursor = node.parentId;
  }
  return trail;
}

export function canMoveFolder(
  folders: CloudFolder[],
  folderId: string,
  targetParentId: string | null
): boolean {
  if (targetParentId === null) return true;
  if (targetParentId === folderId) return false;

  const byId = new Map<string, CloudFolder>();
  for (const f of folders) byId.set(f.id, f);

  const visited = new Set<string>();
  let cursor: string | null = targetParentId;
  while (cursor && !visited.has(cursor)) {
    if (cursor === folderId) return false;
    visited.add(cursor);
    const node = byId.get(cursor);
    cursor = node?.parentId ?? null;
  }
  return true;
}

export function computeStorageSummary(
  files: CloudFile[],
  folders: CloudFolder[],
  quotaBytes = CLOUD_QUOTA_BYTES
): CloudStorageSummary {
  const byCategory = createEmptyCategoryBreakdown();
  let usedBytes = 0;
  let trashBytes = 0;
  let fileCount = 0;
  let trashCount = 0;

  for (const file of files) {
    const size = Math.max(0, Number(file.sizeBytes) || 0);
    if (file.trashedAt) {
      trashBytes += size;
      trashCount += 1;
    } else {
      usedBytes += size;
      fileCount += 1;
      const cat = file.category in byCategory ? file.category : 'other';
      byCategory[cat].bytes += size;
      byCategory[cat].count += 1;
    }
  }

  const folderCount = folders.filter((f) => !f.trashedAt).length;
  const totalOccupied = usedBytes + trashBytes;
  const freeBytes = Math.max(0, quotaBytes - totalOccupied);
  const usedPercent =
    quotaBytes > 0 ? Math.min(100, (totalOccupied / quotaBytes) * 100) : 0;

  return {
    quotaBytes,
    usedBytes,
    encodedBytes: usedBytes,
    savedBytes: 0,
    trashBytes,
    freeBytes,
    usedPercent,
    fileCount,
    folderCount,
    trashCount,
    shareCount: 0,
    totalViews: 0,
    totalDownloads: 0,
    byCategory,
  };
}

export function filterAndSortFiles(params: {
  files: CloudFile[];
  query?: string;
  category?: CloudFileCategory | 'all';
  sortBy?: CloudSortField;
  direction?: CloudSortDirection;
}): CloudFile[] {
  const q = (params.query || '').trim().toLowerCase();
  const cat = params.category || 'all';
  const sortBy = params.sortBy || 'updatedAt';
  const dir = params.direction === 'asc' ? 1 : -1;

  const filtered = params.files.filter((file) => {
    if (cat !== 'all' && file.category !== cat) return false;
    if (!q) return true;
    return (
      file.name.toLowerCase().includes(q) ||
      file.extension.toLowerCase().includes(q) ||
      file.description.toLowerCase().includes(q) ||
      (file.textPreview && file.textPreview.toLowerCase().includes(q)) ||
      CLOUD_CATEGORY_LABELS[file.category].toLowerCase().includes(q)
    );
  });

  return filtered.sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name, 'pt-BR') * dir;
    if (sortBy === 'sizeBytes') return (a.sizeBytes - b.sizeBytes) * dir;
    if (sortBy === 'category') {
      const cmp = CLOUD_CATEGORY_LABELS[a.category].localeCompare(
        CLOUD_CATEGORY_LABELS[b.category],
        'pt-BR'
      );
      return cmp !== 0 ? cmp * dir : a.name.localeCompare(b.name, 'pt-BR');
    }
    return (a.updatedAt - b.updatedAt) * dir;
  });
}

export function formatRelativePtBr(timestamp: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 60) return 'Agora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Há ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Há ${diffHr} h`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Ontem';
  if (diffDays < 7) return `Há ${diffDays} dias`;
  return new Date(timestamp).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

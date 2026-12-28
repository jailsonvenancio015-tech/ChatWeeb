import type {
  CloudFile,
  CloudFileCategory,
  CloudFolder,
  CloudShareRecord,
  CloudSortDirection,
  CloudSortField,
  CloudStorageSummary,
  ShareAccessLog,
  UserPreferences,
} from '../types/cloud';

export const DEFAULT_QUOTA_BYTES = 2 * 1024 * 1024 * 1024 * 1024; // 2 TB per cloud account

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'light',
  accentColor: '#2563EB',
  density: 'standard',
  fontChoice: 'jakarta',
  cornerStyle: 'rounded',
  surfaceStyle: 'clean',
  glassEffects: true,
  reducedMotion: false,
  folderStyle: 'tinted',
  folderSize: 'standard',
  showFolderCounts: true,
  showFolderStar: true,
  defaultViewMode: 'grid-standard',
  defaultSortField: 'updatedAt',
  defaultSortDirection: 'desc',
  fileThumbRatio: 'landscape',
  showFileExtensions: true,
  showFileDate: true,
  showFileSize: true,
  showFileCategoryBadge: false,
  showCodeIntegrityBadge: true,
  compactSidebar: false,
  confirmBeforeDelete: true,
  rememberLastFolder: false,
  defaultShareStyle: 'card',
  defaultShareAccess: 'view',
  defaultShareHours: 168,
  defaultRequireVisitorName: true,
  defaultShareWelcome: 'Arquivo enviado com segurança pela minha nuvem privada.',
};

export interface PlatformThemePreset {
  id: string;
  name: string;
  subtitle: string;
  swatch: string;
  bgPreview: string;
  patch: Partial<UserPreferences>;
}

export const PLATFORM_THEME_PRESETS: PlatformThemePreset[] = [
  {
    id: 'safira-clean',
    name: 'Safira Limpo',
    subtitle: 'Claro e equilibrado',
    swatch: '#2563EB',
    bgPreview: '#F7F8FA',
    patch: {
      theme: 'light',
      accentColor: '#2563EB',
      fontChoice: 'jakarta',
      cornerStyle: 'rounded',
      surfaceStyle: 'clean',
      glassEffects: true,
      reducedMotion: false,
      folderStyle: 'tinted',
      density: 'standard',
    },
  },
  {
    id: 'grafite-pro',
    name: 'Grafite Pro',
    subtitle: 'Escuro preciso',
    swatch: '#0EA5E9',
    bgPreview: '#0B0F17',
    patch: {
      theme: 'dark',
      accentColor: '#0EA5E9',
      fontChoice: 'jakarta',
      cornerStyle: 'soft',
      surfaceStyle: 'grid',
      glassEffects: true,
      reducedMotion: false,
      folderStyle: 'solid',
      density: 'standard',
    },
  },
  {
    id: 'amoled-turbo',
    name: 'AMOLED Turbo',
    subtitle: 'Máxima velocidade',
    swatch: '#10B981',
    bgPreview: '#000000',
    patch: {
      theme: 'amoled',
      accentColor: '#10B981',
      fontChoice: 'system',
      cornerStyle: 'soft',
      surfaceStyle: 'clean',
      glassEffects: false,
      reducedMotion: true,
      folderStyle: 'minimal',
      density: 'compact',
    },
  },
  {
    id: 'editorial-warm',
    name: 'Editorial',
    subtitle: 'Claro com textura',
    swatch: '#D97706',
    bgPreview: '#FAF8F5',
    patch: {
      theme: 'light',
      accentColor: '#D97706',
      fontChoice: 'dm',
      cornerStyle: 'sharp',
      surfaceStyle: 'dots',
      glassEffects: true,
      reducedMotion: false,
      folderStyle: 'minimal',
      density: 'comfortable',
    },
  },
  {
    id: 'dev-mono',
    name: 'Dev Mono',
    subtitle: 'Estilo terminal',
    swatch: '#7C3AED',
    bgPreview: '#0B0F17',
    patch: {
      theme: 'dark',
      accentColor: '#7C3AED',
      fontChoice: 'mono',
      cornerStyle: 'sharp',
      surfaceStyle: 'grid',
      glassEffects: false,
      reducedMotion: false,
      folderStyle: 'tinted',
      density: 'compact',
    },
  },
  {
    id: 'aurora-soft',
    name: 'Aurora',
    subtitle: 'Gradiente suave',
    swatch: '#E11D48',
    bgPreview: '#F9F5F7',
    patch: {
      theme: 'light',
      accentColor: '#E11D48',
      fontChoice: 'dm',
      cornerStyle: 'rounded',
      surfaceStyle: 'gradient',
      glassEffects: true,
      reducedMotion: false,
      folderStyle: 'tinted',
      density: 'standard',
    },
  },
];

export const SHARE_STYLE_OPTIONS: Array<{
  id: 'minimal' | 'card' | 'immersive';
  label: string;
  description: string;
}> = [
  { id: 'minimal', label: 'Minimalista', description: 'Tela limpa e direta' },
  { id: 'card', label: 'Cartão', description: 'Visual clássico elegante' },
  { id: 'immersive', label: 'Editorial escuro', description: 'Foco total no arquivo' },
];

export const SHARE_DURATION_PRESETS: Array<{ hours: number; label: string }> = [
  { hours: 1, label: '1 hora' },
  { hours: 6, label: '6 horas' },
  { hours: 24, label: '24 horas' },
  { hours: 168, label: '7 dias' },
  { hours: 720, label: '30 dias' },
  { hours: 0, label: 'Sem prazo' },
];

export const ACCENT_PRESETS: Array<{ name: string; hex: string; hover: string }> = [
  { name: 'Safira', hex: '#2563EB', hover: '#1D4ED8' },
  { name: 'Índigo', hex: '#4F46E5', hover: '#4338CA' },
  { name: 'Esmeralda', hex: '#059669', hover: '#047857' },
  { name: 'Petróleo', hex: '#0891B2', hover: '#0E7490' },
  { name: 'Céu', hex: '#0EA5E9', hover: '#0284C7' },
  { name: 'Âmbar', hex: '#D97706', hover: '#B45309' },
  { name: 'Coral', hex: '#E11D48', hover: '#BE123C' },
  { name: 'Violeta', hex: '#7C3AED', hover: '#6D28D9' },
  { name: 'Rosa', hex: '#DB2777', hover: '#BE185D' },
  { name: 'Grafite', hex: '#1E293B', hover: '#0F172A' },
];

export const FOLDER_COLOR_SWATCHES = [
  '#2563EB', '#3B82F6', '#0EA5E9', '#0891B2', '#0D9488', '#059669',
  '#16A34A', '#65A30D', '#CA8A04', '#D97706', '#EA580C', '#DC2626',
  '#E11D48', '#DB2777', '#C026D3', '#9333EA', '#7C3AED', '#4F46E5',
  '#334155', '#475569', '#64748B', '#78716C', '#92400E', '#111827',
];

export const ICON_COLOR_SWATCHES = [
  '#FFFFFF', '#F8FAFC', '#0F172A', '#1E293B', '#475569', '#94A3B8',
  '#2563EB', '#0EA5E9', '#0891B2', '#059669', '#16A34A', '#84CC16',
  '#EAB308', '#F59E0B', '#F97316', '#EF4444', '#F43F5E', '#EC4899',
  '#D946EF', '#A855F7', '#8B5CF6', '#6366F1', '#14B8A6', '#FDE047',
];

export const CATEGORY_LABELS: Record<CloudFileCategory, string> = {
  image: 'Imagens',
  video: 'Vídeos',
  pdf: 'PDFs',
  text: 'Documentos',
  audio: 'Áudios',
  code: 'Código',
  archive: 'Compactados',
  other: 'Outros',
};

export const CATEGORY_COLORS: Record<CloudFileCategory, string> = {
  image: '#2563EB',
  video: '#7C3AED',
  pdf: '#DC2626',
  text: '#0891B2',
  audio: '#059669',
  code: '#4F46E5',
  archive: '#D97706',
  other: '#64748B',
};

export const VIEW_MODE_OPTIONS: Array<{
  id:
    | 'grid-compact'
    | 'grid-standard'
    | 'grid-large'
    | 'list-detailed'
    | 'list-compact'
    | 'gallery'
    | 'columns';
  label: string;
  shortLabel: string;
  description: string;
}> = [
  { id: 'grid-compact', label: 'Grade compacta', shortLabel: 'Compacta', description: 'Mais itens por linha' },
  { id: 'grid-standard', label: 'Grade padrão', shortLabel: 'Grade', description: 'Visual equilibrado' },
  { id: 'grid-large', label: 'Grade grande', shortLabel: 'Grande', description: 'Prévias amplas' },
  { id: 'list-detailed', label: 'Lista detalhada', shortLabel: 'Lista', description: 'Colunas completas' },
  { id: 'list-compact', label: 'Lista compacta', shortLabel: 'Densa', description: 'Linhas rápidas' },
  { id: 'gallery', label: 'Galeria visual', shortLabel: 'Galeria', description: 'Foco em imagens' },
  { id: 'columns', label: 'Colunas', shortLabel: 'Colunas', description: 'Navegação em árvore' },
];

export function extractExtension(fileName: string): string {
  const clean = (fileName || '').trim();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === clean.length - 1) return '';
  return clean.slice(lastDot + 1).toLowerCase().slice(0, 12);
}

export function stripExtension(fileName: string): string {
  const ext = extractExtension(fileName);
  if (!ext) return fileName;
  return fileName.slice(0, -(ext.length + 1));
}

export function classifyFileCategory(mimeType: string, fileName: string): CloudFileCategory {
  const mime = (mimeType || '').split(';')[0].trim().toLowerCase();
  const ext = extractExtension(fileName);

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp', 'svg'].includes(ext)) {
    return 'image';
  }
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v'].includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].includes(ext)) {
    return 'audio';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (
    ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'].includes(ext) ||
    mime.includes('zip') ||
    mime.includes('tar') ||
    mime.includes('compressed')
  ) {
    return 'archive';
  }
  if (
    ['ts', 'tsx', 'js', 'jsx', 'py', 'java', 'go', 'rs', 'css', 'html', 'json', 'sql', 'sh', 'yaml', 'yml', 'toml', 'xml', 'c', 'cpp'].includes(ext) ||
    mime === 'application/json' ||
    mime === 'application/javascript' ||
    mime === 'text/html'
  ) {
    return 'code';
  }
  if (
    mime.startsWith('text/') ||
    ['txt', 'md', 'csv', 'rtf', 'doc', 'docx', 'odt', 'log'].includes(ext)
  ) {
    return 'text';
  }
  return 'other';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  const isCleanInt = exp >= 3 && Math.abs(val - Math.round(val)) < 0.005;
  const formatted =
    exp === 0 || isCleanInt
      ? String(Math.round(val))
      : val.toFixed(val >= 100 ? 0 : val >= 10 ? 1 : 2);
  return `${formatted.replace('.', ',')} ${units[exp]}`;
}

export function normalizeRecipientEntry(raw: string): string {
  const clean = (raw || '').trim().toLowerCase().replace(/^@+/, '');
  return clean.slice(0, 120);
}

export function normalizeRecipientList(raw: unknown): string[] {
  const list: string[] = Array.isArray(raw)
    ? raw.map((item) => String(item || ''))
    : typeof raw === 'string'
    ? raw.split(/[\n,;]+/)
    : [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of list) {
    const norm = normalizeRecipientEntry(item);
    if (norm.length >= 2 && !seen.has(norm)) {
      seen.add(norm);
      result.push(norm);
      if (result.length >= 50) break;
    }
  }
  return result;
}

export function isRecipientAllowed(
  allowedRecipients: string[] | undefined,
  candidateValues: Array<string | undefined | null>
): boolean {
  if (!allowedRecipients || allowedRecipients.length === 0) return true;
  const allowedSet = new Set(allowedRecipients.map((r) => normalizeRecipientEntry(r)).filter(Boolean));
  if (allowedSet.size === 0) return true;
  for (const val of candidateValues) {
    if (!val) continue;
    const norm = normalizeRecipientEntry(val);
    if (norm && allowedSet.has(norm)) return true;
  }
  return false;
}

export function formatRelativePtBr(timestamp: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 45) return 'Agora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Há ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Ontem';
  if (diffDays < 30) return `Há ${diffDays} dias`;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp));
}

export function formatDateTimePtBr(timestamp: number): string {
  const date = new Date(timestamp);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${day}/${month}/${year} às ${hours}:${minutes}:${seconds}`;
}

export function buildBreadcrumbs(
  folders: CloudFolder[],
  currentFolderId: string | null
): Array<{ id: string | null; name: string }> {
  const crumbs: Array<{ id: string | null; name: string }> = [];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const visited = new Set<string>();
  let cursor = currentFolderId;

  while (cursor && byId.has(cursor) && !visited.has(cursor)) {
    visited.add(cursor);
    const folder = byId.get(cursor)!;
    crumbs.unshift({ id: folder.id, name: folder.name });
    cursor = folder.parentId;
  }

  crumbs.unshift({ id: null, name: 'Meu Drive' });
  return crumbs;
}

export function collectDescendantFolderIds(
  folders: CloudFolder[],
  rootFolderId: string
): Set<string> {
  const result = new Set<string>([rootFolderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const folder of folders) {
      if (folder.parentId && result.has(folder.parentId) && !result.has(folder.id)) {
        result.add(folder.id);
        changed = true;
      }
    }
  }
  return result;
}

export function filterAndSortItems<T extends { name: string; updatedAt: number }>(
  items: T[],
  options: {
    search?: string;
    sortField: CloudSortField;
    sortDirection: CloudSortDirection;
    getSize?: (item: T) => number;
    getCategory?: (item: T) => string;
    getSearchText?: (item: T) => string;
  }
): T[] {
  const query = (options.search || '').trim().toLowerCase();
  const filtered = query
    ? items.filter((item) => {
        const hay = options.getSearchText
          ? options.getSearchText(item).toLowerCase()
          : item.name.toLowerCase();
        return hay.includes(query);
      })
    : items.slice();

  const dir = options.sortDirection === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    switch (options.sortField) {
      case 'name':
        return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }) * dir;
      case 'sizeBytes': {
        const sa = options.getSize ? options.getSize(a) : 0;
        const sb = options.getSize ? options.getSize(b) : 0;
        return (sa - sb) * dir;
      }
      case 'category': {
        const ca = options.getCategory ? options.getCategory(a) : '';
        const cb = options.getCategory ? options.getCategory(b) : '';
        const cmp = ca.localeCompare(cb, 'pt-BR');
        return (cmp !== 0 ? cmp : a.name.localeCompare(b.name, 'pt-BR')) * dir;
      }
      case 'updatedAt':
      default:
        return (a.updatedAt - b.updatedAt) * dir;
    }
  });

  return filtered;
}

export function computeStorageSummary(
  files: CloudFile[],
  folders: CloudFolder[],
  shares: CloudShareRecord[],
  accessLogs: ShareAccessLog[],
  quotaBytes = DEFAULT_QUOTA_BYTES
): CloudStorageSummary {
  const byCategory: CloudStorageSummary['byCategory'] = {
    image: { bytes: 0, count: 0 },
    video: { bytes: 0, count: 0 },
    pdf: { bytes: 0, count: 0 },
    text: { bytes: 0, count: 0 },
    audio: { bytes: 0, count: 0 },
    code: { bytes: 0, count: 0 },
    archive: { bytes: 0, count: 0 },
    other: { bytes: 0, count: 0 },
  };

  let usedBytes = 0;
  let encodedBytes = 0;
  let trashBytes = 0;
  let fileCount = 0;
  let trashCount = 0;

  for (const file of files) {
    if (file.trashedAt !== null) {
      trashBytes += file.sizeBytes;
      trashCount += 1;
      continue;
    }
    usedBytes += file.sizeBytes;
    encodedBytes += file.encodedLength || file.sizeBytes;
    fileCount += 1;
    const bucket = byCategory[file.category] || byCategory.other;
    bucket.bytes += file.sizeBytes;
    bucket.count += 1;
  }

  const activeFolders = folders.filter((f) => f.trashedAt === null);
  const trashedFolders = folders.filter((f) => f.trashedAt !== null);
  trashCount += trashedFolders.length;

  const totalUsed = usedBytes + trashBytes;
  const freeBytes = Math.max(0, quotaBytes - totalUsed);
  const usedPercent = quotaBytes > 0 ? Math.min(100, (totalUsed / quotaBytes) * 100) : 0;

  const totalViews =
    accessLogs.filter((l) => l.action === 'view').length ||
    shares.reduce((acc, s) => acc + s.viewsCount, 0);
  const totalDownloads =
    accessLogs.filter((l) => l.action === 'download').length ||
    shares.reduce((acc, s) => acc + s.downloadsCount, 0);

  return {
    quotaBytes,
    usedBytes,
    encodedBytes,
    savedBytes: Math.max(0, Math.round(usedBytes * 1.34) - encodedBytes),
    trashBytes,
    freeBytes,
    usedPercent: Number(usedPercent.toFixed(1)),
    fileCount,
    folderCount: activeFolders.length,
    trashCount,
    shareCount: shares.filter((s) => s.active).length,
    totalViews,
    totalDownloads,
    byCategory,
  };
}

export function isShareAccessible(
  share: Pick<CloudShareRecord, 'active' | 'expiresAt' | 'maxViews' | 'viewsCount'>,
  now = Date.now()
): { ok: boolean; reason?: string } {
  if (!share.active) {
    return { ok: false, reason: 'Este link foi pausado ou revogado pelo proprietário.' };
  }
  if (share.expiresAt !== null && share.expiresAt <= now) {
    return { ok: false, reason: 'Este link de compartilhamento expirou.' };
  }
  if (share.maxViews !== null && share.viewsCount >= share.maxViews) {
    return { ok: false, reason: 'Este link atingiu o limite máximo de visualizações.' };
  }
  return { ok: true };
}

export function detectDeviceLabel(userAgent: string): string {
  const ua = (userAgent || '').toLowerCase();
  const isMobile = /iphone|ipad|android|mobile/.test(ua);
  let os = 'Dispositivo';
  if (ua.includes('iphone')) os = 'iPhone';
  else if (ua.includes('ipad')) os = 'iPad';
  else if (ua.includes('android')) os = 'Android';
  else if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('mac os') || ua.includes('macintosh')) os = 'macOS';
  else if (ua.includes('linux')) os = 'Linux';

  let browser = 'Navegador';
  if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('opr/') || ua.includes('opera')) browser = 'Opera';
  else if (ua.includes('chrome/')) browser = 'Chrome';
  else if (ua.includes('firefox/')) browser = 'Firefox';
  else if (ua.includes('safari/')) browser = 'Safari';

  return `${os} · ${browser}${isMobile ? ' (Celular)' : ''}`;
}

export function contrastTextForHex(hex: string): string {
  const clean = (hex || '#2563eb').replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0F172A' : '#FFFFFF';
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '#2563eb').replace('#', '');
  if (clean.length !== 6) return `rgba(37, 99, 235, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function validateStrongPassword(password: string): { ok: boolean; unmet: string[] } {
  const unmet: string[] = [];
  if (password.length < 6) unmet.push('mínimo 6 caracteres');
  if (!/[a-zA-Z]/.test(password)) unmet.push('pelo menos uma letra');
  if (!/[0-9]/.test(password)) unmet.push('pelo menos um número');
  return { ok: unmet.length === 0, unmet };
}

export function isDangerousInlineMime(mimeType: string): boolean {
  const clean = (mimeType || '').split(';')[0].trim().toLowerCase();
  return (
    clean === 'text/html' ||
    clean === 'image/svg+xml' ||
    clean === 'application/xhtml+xml' ||
    clean === 'text/xml' ||
    clean === 'application/xml'
  );
}

export function safeFileUrlPath(id: string): string {
  return encodeURIComponent(id);
}

export function formatTimeRemainingPtBr(expiresAt: number | null, now = Date.now()): string {
  if (expiresAt === null) return 'Sem expiração';
  const diffMs = expiresAt - now;
  if (diffMs <= 0) return 'Expirado';
  const totalMin = Math.floor(diffMs / 60_000);
  if (totalMin < 60) return `Expira em ${Math.max(1, totalMin)} min`;
  const totalHours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (totalHours < 24) {
    return remMin > 0 ? `Expira em ${totalHours}h ${remMin}m` : `Expira em ${totalHours}h`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  if (days < 60) {
    return remHours > 0 ? `Expira em ${days}d ${remHours}h` : `Expira em ${days}d`;
  }
  return `Válido até ${new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(expiresAt))}`;
}

export function formatShareStyleLabel(style?: string): string {
  if (style === 'minimal') return 'Minimalista';
  if (style === 'immersive') return 'Editorial escuro';
  return 'Cartão';
}

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ZipArchive } from 'archiver';
import express, { type Express, type Request, type Response } from 'express';
import {
  completeUploadSessionAtomicInDb,
  createFileWithBlobInDb,
  createFolderInDb,
  createShareInDb,
  createUploadSessionInDb,
  deleteFilesInDb,
  deleteFoldersInDb,
  deleteShareInDb,
  deleteUploadSessionInDb,
  ensureFolderPathInDb,
  getFileBlobStatsInDb,
  getFileById,
  getFolderById,
  getShareAndFileByToken,
  getUploadSessionInDb,
  hasUserShareAccess,
  listAccessLogsByOwner,
  listFilesSharedWithUser,
  listSharesSentByUser,
  listUploadChunkIndicesInDb,
  listUserBlobFileIds,
  listUserFiles,
  listUserFolders,
  readFileBlobFromDb,
  readFileRangeFromDb,
  recordShareAccessLogInDb,
  replaceFileBlobAndMetaInDb,
  saveFileBlobToDb,
  streamFileChunksFromDb,
  updateFileInDb,
  updateFolderInDb,
  updateShareInDb,
  upsertUploadChunkInDb,
} from '../db/cloudRepo.ts';
import type {
  CloudFile,
  CloudFolder,
  CloudShareRecord,
  ShareAccessLog,
  SharePageStyle,
} from '../types/cloud.ts';
import type { UserProfile } from '../types/app.ts';
import {
  classifyFileCategory,
  collectDescendantFolderIds,
  computeStorageSummary,
  DEFAULT_QUOTA_BYTES,
  detectDeviceLabel,
  extractExtension,
  isRecipientAllowed,
  isShareAccessible,
  normalizeRecipientList,
} from '../utils/cloudUtils.ts';
import { computeFnv1aHex, PAPPO_CODE_PREFIX } from '../utils/nuvemCodeEngine.ts';
import {
  canMoveFolder,
  isDangerousInlineMime,
  isEditableTextFile,
  sanitizeFileName,
} from '../utils/cloudStorage.ts';

const SAFE_STORAGE_NAME_RE = /^[a-zA-Z0-9_-]{8,80}(\.[a-z0-9]{1,12})?$/;
const SAFE_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SAFE_ICON_RE = /^[A-Za-z0-9]{1,48}$/;
const TICKET_TTL_MS = 10 * 60 * 1000;
const TICKET_SECRET = crypto.randomBytes(32);
const SHARE_GRANT_TTL_MS = 6 * 60 * 60 * 1000;
const SHARE_GRANT_SECRET =
  process.env.SHARE_GRANT_SECRET || crypto.randomBytes(32).toString('hex');

export interface CloudRoutesDeps {
  cloudDir: string;
  getAuthenticatedUserId: (req: Request) => string | null;
  getAllProfiles: () => UserProfile[];
  getProfileById: (userId: string) => UserProfile | undefined;
  notifyUserUpdated: (userId: string) => void;
}

function resolveBlobPath(cloudDir: string, storageName: string): string | null {
  if (!SAFE_STORAGE_NAME_RE.test(storageName)) return null;
  const resolved = path.resolve(cloudDir, storageName);
  if (!resolved.startsWith(cloudDir + path.sep)) return null;
  return resolved;
}

function computeSha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function createMediaTicket(fileId: string, userId: string): string {
  const exp = Date.now() + TICKET_TTL_MS;
  const payload = `${fileId}.${userId}.${exp}`;
  const sig = crypto.createHmac('sha256', TICKET_SECRET).update(payload).digest('base64url');
  return `${Buffer.from(payload, 'utf8').toString('base64url')}.${sig}`;
}

function verifyMediaTicket(ticket: string, expectedFileId: string): string | null {
  try {
    const [b64, sig] = ticket.split('.');
    if (!b64 || !sig) return null;
    const payload = Buffer.from(b64, 'base64url').toString('utf8');
    const expectedSig = crypto
      .createHmac('sha256', TICKET_SECRET)
      .update(payload)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const [fileId, userId, expStr] = payload.split('.');
    const exp = Number(expStr);
    if (!fileId || !userId || !Number.isFinite(exp) || Date.now() > exp) return null;
    if (fileId !== expectedFileId) return null;
    return userId;
  } catch {
    return null;
  }
}

function signShareGrant(token: string, ttlMs = SHARE_GRANT_TTL_MS): string {
  const exp = Date.now() + ttlMs;
  const sig = crypto
    .createHmac('sha256', SHARE_GRANT_SECRET)
    .update(`${token}.${exp}`)
    .digest('base64url');
  return `${exp}.${sig}`;
}

function verifyShareGrant(token: string, grant: string): boolean {
  if (!token || !grant) return false;
  const parts = grant.split('.');
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  const sig = parts[1];
  if (!Number.isFinite(exp) || exp <= Date.now() || !sig) return false;
  const expected = crypto
    .createHmac('sha256', SHARE_GRANT_SECRET)
    .update(`${token}.${exp}`)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function buildTextPreview(buf: Buffer, mimeType: string, fileName: string): string | null {
  if (!isEditableTextFile(mimeType, fileName)) return null;
  const slice = buf.subarray(0, 12000).toString('utf8').replace(/\0/g, '');
  return slice.slice(0, 2000);
}

function encodeContentDisposition(disposition: 'inline' | 'attachment', fileName: string): string {
  const asciiFallback = fileName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(fileName);
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

function sanitizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.replace(/^#+/, '').trim().slice(0, 32);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

async function unlinkBlobQuietly(cloudDir: string, storageName?: string): Promise<void> {
  if (!storageName) return;
  const filePath = resolveBlobPath(cloudDir, storageName);
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // ignore missing cache file
  }
}

async function writeBlobCacheAtomically(
  cloudDir: string,
  storageName: string,
  data: Buffer
): Promise<string> {
  await fs.promises.mkdir(cloudDir, { recursive: true });
  const target = resolveBlobPath(cloudDir, storageName);
  if (!target) throw new Error('Nome de armazenamento inválido.');
  const tmp = `${target}.tmp-${crypto.randomBytes(4).toString('hex')}`;
  await fs.promises.writeFile(tmp, data);
  await fs.promises.rename(tmp, target);
  return target;
}

// Fast in-memory set of file IDs already confirmed to exist in Cloud SQL.
// Avoids a redundant COUNT(*) query on every warm-cache read/video seek!
const verifiedDbFileIds = new Set<string>();
const activeCacheHeals = new Set<string>();

function sanitizeZipSegment(raw: string): string {
  const cleaned = raw.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\.+$/g, '').trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') return 'item';
  return cleaned.slice(0, 120);
}

const ALREADY_COMPRESSED_EXTS = new Set([
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'heic', 'heif',
  'mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi',
  'mp3', 'm4a', 'aac', 'ogg', 'opus', 'flac',
  'zip', 'gz', 'bz2', 'xz', '7z', 'rar', 'pdf', 'woff2',
]);

async function hydrateDiskCacheStreaming(cloudDir: string, file: CloudFile): Promise<boolean> {
  if (!file.storageName) return false;
  const cachePath = resolveBlobPath(cloudDir, file.storageName);
  if (!cachePath) return false;
  const tmpPath = `${cachePath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const ws = fs.createWriteStream(tmpPath);
  try {
    const result = await streamFileChunksFromDb(file.id, async (chunk) => {
      if (!ws.write(chunk)) {
        await new Promise<void>((resolve, reject) => {
          ws.once('drain', resolve);
          ws.once('error', reject);
        });
      }
    });
    await new Promise<void>((resolve, reject) => {
      ws.end((err?: Error | null) => (err ? reject(err) : resolve()));
    });
    if (!result.ok || (file.sha256 && result.sha256 !== file.sha256)) {
      await fs.promises.unlink(tmpPath).catch(() => {});
      return false;
    }
    await fs.promises.rename(tmpPath, cachePath);
    verifiedDbFileIds.add(file.id);
    return true;
  } catch (err) {
    ws.destroy();
    await fs.promises.unlink(tmpPath).catch(() => {});
    console.warn(`[Cloud] streaming cache heal skipped for ${file.id}:`, err);
    return false;
  }
}

function scheduleBackgroundCacheHeal(cloudDir: string, file: CloudFile): void {
  if (activeCacheHeals.has(file.id)) return;
  activeCacheHeals.add(file.id);
  void hydrateDiskCacheStreaming(cloudDir, file).finally(() => {
    activeCacheHeals.delete(file.id);
  });
}

/**
 * Guarantees a file's exact bytes are available for reading/streaming.
 * Priority:
 *   1. Fast local disk cache (instant 0-DB-roundtrip path once confirmed in Cloud SQL!)
 *   2. Permanent Cloud SQL chunked blob storage (streaming low-RAM reconstruction + self-heal!)
 *   3. Legacy fallback: if disk exists but DB blob row was missing, backfill DB!
 */
async function resolveAndHealFilePath(
  cloudDir: string,
  file: CloudFile
): Promise<{ filePath: string; source: 'cache' | 'cloudsql-healed' | 'disk-backfilled' } | null> {
  if (!file.storageName) return null;
  const cachePath = resolveBlobPath(cloudDir, file.storageName);
  if (!cachePath) return null;

  const expectedSize = Number(file.sizeBytes || 0);
  let cacheValid = false;
  if (fs.existsSync(cachePath)) {
    try {
      const stat = fs.statSync(cachePath);
      if (stat.size === expectedSize) {
        cacheValid = true;
      }
    } catch {
      cacheValid = false;
    }
  }

  if (cacheValid) {
    if (!verifiedDbFileIds.has(file.id)) {
      const dbStats = await getFileBlobStatsInDb(file.id).catch(() => null);
      if (dbStats) {
        verifiedDbFileIds.add(file.id);
      } else {
        try {
          const diskBuf = await fs.promises.readFile(cachePath);
          await saveFileBlobToDb(file.id, diskBuf);
          verifiedDbFileIds.add(file.id);
          return { filePath: cachePath, source: 'disk-backfilled' };
        } catch {
          // non-fatal, still serve valid disk cache
        }
      }
    }
    return { filePath: cachePath, source: 'cache' };
  }

  const healed = await hydrateDiskCacheStreaming(cloudDir, file);
  if (!healed) return null;
  return { filePath: cachePath, source: 'cloudsql-healed' };
}

function streamFileWithRange(
  req: Request,
  res: Response,
  filePath: string,
  file: CloudFile,
  forceDownload: boolean
): void {
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ ok: false, error: 'Arquivo não encontrado.' });
    return;
  }
  const stat = fs.statSync(filePath);
  const totalSize = stat.size;
  const dangerous = isDangerousInlineMime(file.mimeType, file.name);
  const disposition: 'inline' | 'attachment' =
    !forceDownload && !dangerous ? 'inline' : 'attachment';

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Type',
    dangerous ? 'application/octet-stream' : file.mimeType || 'application/octet-stream'
  );
  res.setHeader('Content-Disposition', encodeContentDisposition(disposition, file.name));
  res.setHeader('Accept-Ranges', 'bytes');
  if (file.sha256) {
    const etag = `"${file.sha256}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    if (req.headers['if-none-match'] === etag && !req.headers.range) {
      res.status(304).end();
      return;
    }
  } else {
    res.setHeader('Cache-Control', 'private, max-age=300');
  }

  const rangeHeader = req.headers.range;
  if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader) && totalSize > 0) {
    const [startRaw, endRaw] = rangeHeader.replace(/^bytes=/, '').split('-');
    const start = startRaw ? Number.parseInt(startRaw, 10) : 0;
    const end = endRaw ? Number.parseInt(endRaw, 10) : totalSize - 1;
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end < start ||
      start >= totalSize
    ) {
      res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
      return;
    }
    const clampedEnd = Math.min(end, totalSize - 1);
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${clampedEnd}/${totalSize}`);
    res.setHeader('Content-Length', String(clampedEnd - start + 1));
    fs.createReadStream(filePath, { start, end: clampedEnd }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(totalSize));
  fs.createReadStream(filePath).pipe(res);
}

function buildFileRecord(params: {
  id: string;
  ownerId: string;
  folderId: string | null;
  name: string;
  storageName: string;
  mimeType: string;
  description: string;
  tags: string[];
  buf: Buffer;
  starred?: boolean;
}): CloudFile & { storageName: string } {
  const now = Date.now();
  const ext = extractExtension(params.name);
  const sha256 = computeSha256(params.buf);
  const checksumFnv1a = computeFnv1aHex(new Uint8Array(params.buf));
  const category = classifyFileCategory(params.mimeType, params.name);
  return {
    id: params.id,
    ownerId: params.ownerId,
    folderId: params.folderId,
    name: params.name,
    storageName: params.storageName,
    mimeType: params.mimeType,
    category,
    extension: ext,
    sizeBytes: params.buf.length,
    encodedLength: params.buf.length,
    codec: 'raw',
    checksumFnv1a,
    sha256,
    chunkCount: Math.max(1, Math.ceil(params.buf.length / (512 * 1024))),
    codeVersion: PAPPO_CODE_PREFIX,
    description: params.description.slice(0, 600),
    tags: params.tags,
    textPreview: buildTextPreview(params.buf, params.mimeType, params.name),
    starred: Boolean(params.starred),
    trashedAt: null,
    lastViewedAt: null,
    createdAt: now,
    updatedAt: now,
    blobStoredInDb: true,
  };
}

export function registerCloudRoutes(app: Express, deps: CloudRoutesDeps): void {
  fs.mkdirSync(deps.cloudDir, { recursive: true });

  const requireSession = (req: Request, res: Response): string | null => {
    const userId = deps.getAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return null;
    }
    return userId;
  };

  async function saveUploadedBuffer(params: {
    userId: string;
    buf: Buffer;
    fileName: string;
    mimeType: string;
    folderId: string | null;
    description?: string;
    tags?: string[];
    starred?: boolean;
  }): Promise<{ ok: true; file: CloudFile } | { ok: false; status: number; error: string }> {
    const { userId, buf, fileName, mimeType, folderId } = params;
    if (buf.length > 120 * 1024 * 1024) {
      return { ok: false, status: 413, error: 'Arquivo acima do limite de 120 MB.' };
    }
    if (folderId) {
      const folder = await getFolderById(folderId);
      if (!folder || folder.ownerId !== userId) {
        return { ok: false, status: 404, error: 'Pasta de destino não encontrada.' };
      }
    }
    const existingFiles = await listUserFiles(userId);
    const totalUsed = existingFiles.reduce((acc, f) => acc + (Number(f.sizeBytes) || 0), 0);
    if (totalUsed + buf.length > DEFAULT_QUOTA_BYTES) {
      return { ok: false, status: 413, error: 'Limite de 2 TB atingido nesta conta.' };
    }

    const fileId = `clf-${crypto.randomUUID()}`;
    const ext = extractExtension(fileName);
    const storageName = ext ? `${fileId}.${ext}` : fileId;
    const record = buildFileRecord({
      id: fileId,
      ownerId: userId,
      folderId,
      name: fileName,
      storageName,
      mimeType,
      description: params.description || '',
      tags: params.tags || [],
      buf,
      starred: params.starred,
    });

    // 1. Primary durable write inside Cloud SQL transaction (metadata + chunks)
    const saved = await createFileWithBlobInDb(record, buf);
    verifiedDbFileIds.add(saved.id);
    // 2. Fast local read-through cache (non-fatal if disk is tight; Cloud SQL is source of truth)
    try {
      await writeBlobCacheAtomically(deps.cloudDir, storageName, buf);
    } catch (err) {
      console.warn('[Cloud] local cache write skipped (durable copy in Cloud SQL is safe):', err);
    }

    deps.notifyUserUpdated(userId);
    return { ok: true, file: saved };
  }

  // Raw binary upload (up to 120 MB)
  app.post(
    '/api/cloud/upload',
    express.raw({ type: () => true, limit: '120mb' }),
    async (req: Request, res: Response) => {
      const userId = requireSession(req, res);
      if (!userId) return;
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        res.status(400).json({ ok: false, error: 'Selecione um arquivo válido para enviar.' });
        return;
      }
      try {
        const rawNameHeader = String(req.headers['x-file-name'] || 'arquivo');
        let decodedName = rawNameHeader;
        try {
          decodedName = decodeURIComponent(rawNameHeader);
        } catch {
          // keep raw
        }
        const fileName = sanitizeFileName(decodedName, 'arquivo');
        const mimeType =
          String(req.headers['x-file-type'] || req.headers['content-type'] || 'application/octet-stream')
            .split(';')[0]
            .trim()
            .toLowerCase()
            .slice(0, 120) || 'application/octet-stream';
        const rawFolderId =
          typeof req.headers['x-folder-id'] === 'string' ? req.headers['x-folder-id'].trim() : '';
        const folderId = rawFolderId && rawFolderId !== 'root' ? rawFolderId : null;
        const description = (() => {
          const raw = String(req.headers['x-file-description'] || '');
          try {
            return decodeURIComponent(raw).slice(0, 600);
          } catch {
            return raw.slice(0, 600);
          }
        })();

        const result = await saveUploadedBuffer({
          userId,
          buf,
          fileName,
          mimeType,
          folderId,
          description,
        });
        if (!result.ok) {
          res.status(result.status).json({ ok: false, error: result.error });
          return;
        }
        res.status(201).json({ ok: true, file: result.file });
      } catch (error) {
        console.error('[Cloud] upload failed:', error);
        res.status(500).json({ ok: false, error: 'Não foi possível salvar o arquivo agora.' });
      }
    }
  );

  // JSON base64 upload (used by Nuvem Código UI)
  app.post('/api/cloud/files/upload', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    try {
      const body = (req.body || {}) as {
        name?: unknown;
        mimeType?: unknown;
        base64Data?: unknown;
        folderId?: unknown;
        description?: unknown;
        tags?: unknown;
      };
      const base64Data = typeof body.base64Data === 'string' ? body.base64Data : '';
      if (!base64Data) {
        res.status(400).json({ ok: false, error: 'Conteúdo do arquivo ausente.' });
        return;
      }
      const cleanB64 = base64Data.includes(',') ? base64Data.split(',').pop() || '' : base64Data;
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length === 0) {
        res.status(400).json({ ok: false, error: 'Arquivo vazio ou inválido.' });
        return;
      }
      const fileName = sanitizeFileName(
        typeof body.name === 'string' ? body.name : 'arquivo',
        'arquivo'
      );
      const mimeType =
        (typeof body.mimeType === 'string' ? body.mimeType : 'application/octet-stream')
          .split(';')[0]
          .trim()
          .toLowerCase()
          .slice(0, 120) || 'application/octet-stream';
      const folderId =
        typeof body.folderId === 'string' && body.folderId.trim() && body.folderId !== 'root'
          ? body.folderId.trim()
          : null;
      const result = await saveUploadedBuffer({
        userId,
        buf,
        fileName,
        mimeType,
        folderId,
        description: typeof body.description === 'string' ? body.description : '',
        tags: sanitizeTags(body.tags),
      });
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.status(201).json({ ok: true, file: result.file });
    } catch (error) {
      console.error('[Cloud] base64 upload failed:', error);
      res.status(500).json({ ok: false, error: 'Falha ao gravar arquivo na nuvem.' });
    }
  });

  // Full overview
  app.get('/api/cloud/overview', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    try {
      const [folders, rawFiles, rawSharesSent, rawSharedWithMe, accessLogs, blobIds] =
        await Promise.all([
          listUserFolders(userId),
          listUserFiles(userId),
          listSharesSentByUser(userId),
          listFilesSharedWithUser(userId),
          listAccessLogsByOwner(userId, 200),
          listUserBlobFileIds(userId).catch(() => new Set<string>()),
        ]);

      const files = rawFiles.map((f) => ({
        ...f,
        blobStoredInDb: blobIds.has(f.id),
      }));
      const fileById = new Map(files.map((f) => [f.id, f]));

      const shares: CloudShareRecord[] = rawSharesSent.map((s) => {
        const target = s.targetUserId ? deps.getProfileById(s.targetUserId) : undefined;
        const f = fileById.get(s.fileId);
        return {
          ...s,
          fileName: s.fileName || f?.name || 'Arquivo',
          fileCategory: (s.fileCategory !== 'other' ? s.fileCategory : f?.category) || 'other',
          fileMimeType:
            s.fileMimeType !== 'application/octet-stream'
              ? s.fileMimeType
              : f?.mimeType || 'application/octet-stream',
          fileSizeBytes: s.fileSizeBytes || f?.sizeBytes || 0,
          targetName: target?.name,
          targetHandle: target?.handle,
          targetAppId: target?.appId,
        };
      });

      const sharedWithMe = rawSharedWithMe.map(({ share, file }) => {
        const owner = deps.getProfileById(file.ownerId);
        return {
          share,
          file: {
            ...file,
            ownerName: owner?.name || 'Usuário',
            ownerHandle: owner?.handle || 'usuario',
            ownerAppId: owner?.appId,
          },
        };
      });

      const summary = computeStorageSummary(
        files,
        folders,
        shares,
        accessLogs,
        DEFAULT_QUOTA_BYTES
      );

      res.json({
        ok: true,
        folders,
        files,
        shares,
        sharesSent: shares,
        sharedWithMe,
        accessLogs,
        summary,
      });
    } catch (error) {
      console.error('[Cloud] overview failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao carregar sua nuvem.' });
    }
  });

  // Create folder
  app.post('/api/cloud/folders', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const body = (req.body || {}) as {
      name?: unknown;
      parentId?: unknown;
      color?: unknown;
      iconName?: unknown;
      iconColor?: unknown;
      description?: unknown;
    };
    const name = sanitizeFileName(typeof body.name === 'string' ? body.name : '', '');
    if (!name) {
      res.status(400).json({ ok: false, error: 'Informe um nome para a pasta.' });
      return;
    }
    const parentId =
      typeof body.parentId === 'string' && body.parentId && body.parentId !== 'root'
        ? body.parentId
        : null;
    const color =
      typeof body.color === 'string' && SAFE_COLOR_RE.test(body.color) ? body.color : '#2563EB';
    const iconName =
      typeof body.iconName === 'string' && SAFE_ICON_RE.test(body.iconName)
        ? body.iconName
        : 'Folder';
    const iconColor =
      typeof body.iconColor === 'string' && SAFE_COLOR_RE.test(body.iconColor)
        ? body.iconColor
        : '';
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 300) : '';

    try {
      if (parentId) {
        const parent = await getFolderById(parentId);
        if (!parent || parent.ownerId !== userId) {
          res.status(404).json({ ok: false, error: 'Pasta pai não encontrada.' });
          return;
        }
      }
      const now = Date.now();
      const folder: CloudFolder = {
        id: `cld-${crypto.randomUUID()}`,
        ownerId: userId,
        parentId,
        name: name.slice(0, 80),
        color,
        iconName,
        iconColor,
        description,
        starred: false,
        trashedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await createFolderInDb(folder);
      deps.notifyUserUpdated(userId);
      res.status(201).json({ ok: true, folder });
    } catch (error) {
      console.error('[Cloud] create folder failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível criar a pasta.' });
    }
  });

  // Update folder
  app.patch('/api/cloud/folders/:id', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const folderId = String(req.params.id || '');
    try {
      const allFolders = await listUserFolders(userId);
      const existing = allFolders.find((f) => f.id === folderId);
      if (!existing) {
        res.status(404).json({ ok: false, error: 'Pasta não encontrada.' });
        return;
      }
      const body = (req.body || {}) as {
        name?: unknown;
        parentId?: unknown;
        color?: unknown;
        iconName?: unknown;
        iconColor?: unknown;
        description?: unknown;
        starred?: unknown;
        trashed?: unknown;
      };
      const patch: Partial<
        Pick<
          CloudFolder,
          'name' | 'parentId' | 'color' | 'iconName' | 'iconColor' | 'description' | 'starred' | 'trashedAt'
        >
      > = {};

      if (typeof body.name === 'string') {
        const clean = sanitizeFileName(body.name, '');
        if (!clean) {
          res.status(400).json({ ok: false, error: 'Nome de pasta inválido.' });
          return;
        }
        patch.name = clean.slice(0, 80);
      }
      if (body.parentId !== undefined) {
        const nextParent =
          typeof body.parentId === 'string' && body.parentId && body.parentId !== 'root'
            ? body.parentId
            : null;
        if (!canMoveFolder(allFolders, folderId, nextParent)) {
          res
            .status(400)
            .json({ ok: false, error: 'Não é possível mover uma pasta para dentro dela mesma.' });
          return;
        }
        if (nextParent && !allFolders.some((f) => f.id === nextParent)) {
          res.status(404).json({ ok: false, error: 'Pasta de destino não encontrada.' });
          return;
        }
        patch.parentId = nextParent;
      }
      if (typeof body.color === 'string' && SAFE_COLOR_RE.test(body.color)) {
        patch.color = body.color;
      }
      if (typeof body.iconName === 'string' && SAFE_ICON_RE.test(body.iconName)) {
        patch.iconName = body.iconName;
      }
      if (typeof body.iconColor === 'string') {
        patch.iconColor = SAFE_COLOR_RE.test(body.iconColor) ? body.iconColor : '';
      }
      if (typeof body.description === 'string') {
        patch.description = body.description.trim().slice(0, 300);
      }
      if (typeof body.starred === 'boolean') {
        patch.starred = body.starred;
      }
      if (typeof body.trashed === 'boolean') {
        const now = body.trashed ? Date.now() : null;
        patch.trashedAt = now;
        const subFolderIds = Array.from(collectDescendantFolderIds(allFolders, folderId));
        for (const subId of subFolderIds) {
          if (subId !== folderId) {
            await updateFolderInDb(subId, userId, { trashedAt: now });
          }
        }
        const files = await listUserFiles(userId);
        const subSet = new Set(subFolderIds);
        for (const f of files) {
          if (f.folderId && subSet.has(f.folderId)) {
            await updateFileInDb(f.id, userId, { trashedAt: now });
          }
        }
      }

      const updated = await updateFolderInDb(folderId, userId, patch);
      deps.notifyUserUpdated(userId);
      res.json({ ok: true, folder: updated });
    } catch (error) {
      console.error('[Cloud] update folder failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível atualizar a pasta.' });
    }
  });

  // Delete folder permanently
  app.delete('/api/cloud/folders/:id', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const folderId = String(req.params.id || '');
    try {
      const allFolders = await listUserFolders(userId);
      if (!allFolders.some((f) => f.id === folderId)) {
        res.status(404).json({ ok: false, error: 'Pasta não encontrada.' });
        return;
      }
      const idsToDelete = Array.from(collectDescendantFolderIds(allFolders, folderId));
      const idSet = new Set(idsToDelete);
      const files = await listUserFiles(userId);
      const filesToDelete = files.filter((f) => f.folderId && idSet.has(f.folderId));
      await deleteFilesInDb(
        filesToDelete.map((f) => f.id),
        userId
      );
      await deleteFoldersInDb(idsToDelete, userId);
      for (const f of filesToDelete) {
        verifiedDbFileIds.delete(f.id);
      }
      await Promise.all(filesToDelete.map((f) => unlinkBlobQuietly(deps.cloudDir, f.storageName)));
      deps.notifyUserUpdated(userId);
      res.json({ ok: true, deletedFolders: idsToDelete.length, deletedFiles: filesToDelete.length });
    } catch (error) {
      console.error('[Cloud] delete folder failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível excluir a pasta.' });
    }
  });

  // Ensure nested relative folder hierarchy exists (for folder uploads!)
  app.post('/api/cloud/folders/ensure-path', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    try {
      const body = (req.body || {}) as { baseFolderId?: unknown; segments?: unknown };
      const rawBase =
        typeof body.baseFolderId === 'string' && body.baseFolderId && body.baseFolderId !== 'root'
          ? body.baseFolderId
          : null;
      if (rawBase) {
        const base = await getFolderById(rawBase);
        if (!base || base.ownerId !== userId) {
          res.status(404).json({ ok: false, error: 'Pasta base não encontrada.' });
          return;
        }
      }
      const rawSegments = Array.isArray(body.segments) ? body.segments : [];
      const segments = rawSegments
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.trim())
        .filter((s) => s && s !== '.' && s !== '..')
        .slice(0, 16);
      const result = await ensureFolderPathInDb(userId, rawBase, segments);
      if (result.createdFolders.length > 0) {
        deps.notifyUserUpdated(userId);
      }
      res.json({ ok: true, folderId: result.folderId, createdFolders: result.createdFolders });
    } catch (error) {
      console.error('[Cloud] ensure folder path failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível criar a estrutura de pastas.' });
    }
  });

  // Signed short-lived ticket for native browser ZIP folder download
  app.post('/api/cloud/folders/:id/zip-ticket', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const folderId = String(req.params.id || '');
    try {
      if (folderId !== 'root') {
        const folder = await getFolderById(folderId);
        if (!folder || folder.ownerId !== userId) {
          res.status(404).json({ ok: false, error: 'Pasta não encontrada.' });
          return;
        }
      }
      const ticket = createMediaTicket(`zip:${folderId}`, userId);
      res.json({
        ok: true,
        ticket,
        downloadUrl: `/api/cloud/folders/${encodeURIComponent(folderId)}/download-zip?ticket=${encodeURIComponent(ticket)}`,
      });
    } catch (error) {
      console.error('[Cloud] zip ticket failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível preparar o download da pasta.' });
    }
  });

  // Streaming single-file ZIP download of an entire folder (including nested subfolders!)
  app.get('/api/cloud/folders/:id/download-zip', async (req: Request, res: Response) => {
    const folderId = String(req.params.id || '');
    const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
    const userId =
      (ticket ? verifyMediaTicket(ticket, `zip:${folderId}`) : null) ||
      deps.getAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }

    try {
      const allFolders = await listUserFolders(userId);
      const allFiles = await listUserFiles(userId);
      const activeFolders = allFolders.filter((f) => f.trashedAt === null);
      const activeFiles = allFiles.filter((f) => f.trashedAt === null);

      let zipBaseName = 'Pappo-Nuvem-Completo';
      let includedFolderIds: Set<string>;
      let rootFiles: CloudFile[];
      const folderMap = new Map(activeFolders.map((f) => [f.id, f]));

      if (folderId === 'root') {
        includedFolderIds = new Set(activeFolders.map((f) => f.id));
        rootFiles = activeFiles;
      } else {
        const rootFolder = activeFolders.find((f) => f.id === folderId);
        if (!rootFolder) {
          res.status(404).json({ ok: false, error: 'Pasta não encontrada.' });
          return;
        }
        zipBaseName = sanitizeZipSegment(rootFolder.name);
        includedFolderIds = collectDescendantFolderIds(activeFolders, folderId);
        rootFiles = activeFiles.filter((f) => f.folderId && includedFolderIds.has(f.folderId));
      }

      const relDirCache = new Map<string, string>();
      const getRelativeFolderPath = (fId: string | null): string => {
        if (!fId) return '';
        if (folderId !== 'root' && fId === folderId) return '';
        if (relDirCache.has(fId)) return relDirCache.get(fId)!;
        const parts: string[] = [];
        const visited = new Set<string>();
        let cur: string | null = fId;
        while (cur && !visited.has(cur)) {
          if (folderId !== 'root' && cur === folderId) break;
          visited.add(cur);
          const f = folderMap.get(cur);
          if (!f) break;
          parts.unshift(sanitizeZipSegment(f.name));
          cur = f.parentId;
        }
        const joined = parts.join('/');
        relDirCache.set(fId, joined);
        return joined;
      };

      const zipFileName = `${zipBaseName}.zip`;
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', encodeContentDisposition('attachment', zipFileName));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');

      // Use fast store-level default and per-entry store:true for media to maximize speed
      const archive = new ZipArchive({ zlib: { level: 1 } });
      archive.on('error', (err: Error) => {
        console.error('[Cloud] zip stream error:', err);
        if (!res.headersSent) {
          res.status(500).json({ ok: false, error: 'Erro ao gerar arquivo ZIP.' });
        } else {
          res.destroy(err);
        }
      });
      archive.pipe(res);

      // Register empty folders so the complete structure is preserved
      const usedDirs = new Set<string>();
      for (const f of activeFolders) {
        if (!includedFolderIds.has(f.id)) continue;
        if (folderId !== 'root' && f.id === folderId) continue;
        const dirPath = getRelativeFolderPath(f.id);
        if (dirPath && !usedDirs.has(dirPath)) {
          usedDirs.add(dirPath);
          archive.append(Buffer.alloc(0), { name: `${dirPath}/` });
        }
      }

      const usedEntries = new Set<string>();
      const uniqueEntryName = (dirPath: string, fileName: string): string => {
        const cleanFile = sanitizeZipSegment(fileName);
        const dotIdx = cleanFile.lastIndexOf('.');
        const stem = dotIdx > 0 ? cleanFile.slice(0, dotIdx) : cleanFile;
        const ext = dotIdx > 0 ? cleanFile.slice(dotIdx) : '';
        let attempt = dirPath ? `${dirPath}/${cleanFile}` : cleanFile;
        let counter = 1;
        while (usedEntries.has(attempt.toLowerCase())) {
          const numbered = `${stem} (${counter})${ext}`;
          attempt = dirPath ? `${dirPath}/${numbered}` : numbered;
          counter += 1;
        }
        usedEntries.add(attempt.toLowerCase());
        return attempt;
      };

      for (const file of rootFiles) {
        const dirPath = getRelativeFolderPath(file.folderId);
        const entryName = uniqueEntryName(dirPath, file.name);
        const ext = extractExtension(file.name).toLowerCase();
        const shouldStore = ALREADY_COMPRESSED_EXTS.has(ext);
        const entryDate = new Date(file.updatedAt || file.createdAt || Date.now());

        const cachePath = file.storageName ? resolveBlobPath(deps.cloudDir, file.storageName) : null;
        const hasValidCache =
          cachePath &&
          fs.existsSync(cachePath) &&
          (() => {
            try {
              return fs.statSync(cachePath).size === Number(file.sizeBytes || 0);
            } catch {
              return false;
            }
          })();

        if (hasValidCache && cachePath) {
          archive.append(fs.createReadStream(cachePath), {
            name: entryName,
            date: entryDate,
            store: shouldStore,
          });
          continue;
        }

        // Stream directly from Cloud SQL chunks into ZIP (constant ~1MB RAM!)
        const { PassThrough } = await import('node:stream');
        const pass = new PassThrough();
        archive.append(pass, {
          name: entryName,
          date: entryDate,
          store: shouldStore,
        });
        const streamRes = await streamFileChunksFromDb(file.id, async (chunk) => {
          if (!pass.write(chunk)) {
            await new Promise<void>((resolve, reject) => {
              pass.once('drain', resolve);
              pass.once('error', reject);
            });
          }
        });
        if (!streamRes.ok) {
          pass.destroy(new Error(`Integridade falhou ao reconstruir ${file.name}`));
          break;
        }
        pass.end();
      }

      if (rootFiles.length === 0 && usedDirs.size === 0) {
        archive.append(
          Buffer.from('Esta pasta estava vazia no momento do download.\n', 'utf8'),
          { name: 'pasta-vazia.txt' }
        );
      }

      await archive.finalize();
    } catch (error) {
      console.error('[Cloud] download-zip failed:', error);
      if (!res.headersSent) {
        res.status(500).json({ ok: false, error: 'Não foi possível gerar o arquivo ZIP da pasta.' });
      }
    }
  });

  // --- RESUMABLE CHUNKED UPLOADS (for heavy videos, long audios & high-res photos!) ---
  app.post('/api/cloud/uploads/init', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    try {
      const body = (req.body || {}) as {
        fileName?: unknown;
        mimeType?: unknown;
        totalSizeBytes?: unknown;
        chunkSizeBytes?: unknown;
        folderId?: unknown;
        description?: unknown;
        tags?: unknown;
      };
      const rawName = typeof body.fileName === 'string' ? body.fileName : 'arquivo';
      const fileName = sanitizeFileName(rawName, 'arquivo');
      const mimeType =
        (typeof body.mimeType === 'string' ? body.mimeType : 'application/octet-stream')
          .split(';')[0]
          .trim()
          .toLowerCase()
          .slice(0, 120) || 'application/octet-stream';
      const totalSizeBytes = Math.max(0, Math.floor(Number(body.totalSizeBytes || 0)));
      const maxChunkSize = 4 * 1024 * 1024;
      const chunkSizeBytes = Math.max(
        256 * 1024,
        Math.min(maxChunkSize, Math.floor(Number(body.chunkSizeBytes || 1024 * 1024)))
      );
      if (!Number.isFinite(totalSizeBytes) || totalSizeBytes <= 0) {
        res.status(400).json({ ok: false, error: 'Tamanho de arquivo inválido.' });
        return;
      }
      const rawFolderId =
        typeof body.folderId === 'string' && body.folderId && body.folderId !== 'root'
          ? body.folderId
          : null;
      if (rawFolderId) {
        const folder = await getFolderById(rawFolderId);
        if (!folder || folder.ownerId !== userId) {
          res.status(404).json({ ok: false, error: 'Pasta de destino não encontrada.' });
          return;
        }
      }
      const existingFiles = await listUserFiles(userId);
      const totalUsed = existingFiles.reduce((acc, f) => acc + (Number(f.sizeBytes) || 0), 0);
      if (totalUsed + totalSizeBytes > DEFAULT_QUOTA_BYTES) {
        res.status(413).json({ ok: false, error: 'Limite de 2 TB atingido nesta conta.' });
        return;
      }
      const totalChunks = Math.max(1, Math.ceil(totalSizeBytes / chunkSizeBytes));
      const now = Date.now();
      const uploadId = `upl-${crypto.randomUUID()}`;
      const session = await createUploadSessionInDb({
        id: uploadId,
        ownerId: userId,
        folderId: rawFolderId,
        fileName,
        mimeType,
        totalSizeBytes,
        chunkSizeBytes,
        totalChunks,
        description: typeof body.description === 'string' ? body.description.slice(0, 600) : '',
        tags: sanitizeTags(body.tags),
        status: 'uploading',
        createdAt: now,
        updatedAt: now,
      });
      res.status(201).json({
        ok: true,
        uploadId: session.id,
        chunkSizeBytes: session.chunkSizeBytes,
        totalChunks: session.totalChunks,
      });
    } catch (error) {
      console.error('[Cloud] upload init failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível iniciar o envio em blocos.' });
    }
  });

  app.put(
    '/api/cloud/uploads/:uploadId/chunk/:index',
    express.raw({ type: () => true, limit: '5mb' }),
    async (req: Request, res: Response) => {
      const userId = requireSession(req, res);
      if (!userId) return;
      const uploadId = String(req.params.uploadId || '');
      const chunkIndex = Number.parseInt(String(req.params.index || ''), 10);
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        res.status(400).json({ ok: false, error: 'Bloco vazio ou inválido.' });
        return;
      }
      try {
        const session = await getUploadSessionInDb(uploadId, userId);
        if (!session) {
          res.status(404).json({ ok: false, error: 'Sessão de envio não encontrada.' });
          return;
        }
        if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= session.totalChunks) {
          res.status(400).json({ ok: false, error: 'Índice de bloco fora do intervalo.' });
          return;
        }
        const saved = await upsertUploadChunkInDb(uploadId, chunkIndex, buf);
        res.json({ ok: true, chunkIndex, byteLength: saved.byteLength, sha256: saved.sha256 });
      } catch (error) {
        console.error('[Cloud] upload chunk failed:', error);
        res.status(500).json({ ok: false, error: 'Falha ao salvar bloco do arquivo.' });
      }
    }
  );

  app.get('/api/cloud/uploads/:uploadId/status', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const uploadId = String(req.params.uploadId || '');
    try {
      const session = await getUploadSessionInDb(uploadId, userId);
      if (!session) {
        res.status(404).json({ ok: false, error: 'Sessão de envio não encontrada.' });
        return;
      }
      const receivedIndices = await listUploadChunkIndicesInDb(uploadId);
      res.json({
        ok: true,
        uploadId: session.id,
        totalChunks: session.totalChunks,
        chunkSizeBytes: session.chunkSizeBytes,
        receivedIndices,
      });
    } catch (error) {
      console.error('[Cloud] upload status failed:', error);
      res.status(500).json({ ok: false, error: 'Falha ao consultar status do envio.' });
    }
  });

  app.post('/api/cloud/uploads/:uploadId/complete', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const uploadId = String(req.params.uploadId || '');
    try {
      const session = await getUploadSessionInDb(uploadId, userId);
      if (!session) {
        res.status(404).json({ ok: false, error: 'Sessão de envio não encontrada.' });
        return;
      }
      const received = await listUploadChunkIndicesInDb(uploadId);
      if (received.length !== session.totalChunks) {
        res.status(409).json({
          ok: false,
          error: `Faltam blocos para concluir (${received.length}/${session.totalChunks}).`,
          receivedIndices: received,
        });
        return;
      }
      const fileId = `clf-${crypto.randomUUID()}`;
      const ext = extractExtension(session.fileName);
      const storageName = ext ? `${fileId}.${ext}` : fileId;
      const now = Date.now();
      const baseFile: CloudFile & { storageName: string } = {
        id: fileId,
        ownerId: userId,
        folderId: session.folderId,
        name: session.fileName,
        storageName,
        mimeType: session.mimeType,
        category: classifyFileCategory(session.mimeType, session.fileName),
        extension: ext,
        sizeBytes: session.totalSizeBytes,
        encodedLength: session.totalSizeBytes,
        codec: 'raw',
        checksumFnv1a: '',
        sha256: '',
        chunkCount: session.totalChunks,
        codeVersion: PAPPO_CODE_PREFIX,
        description: session.description,
        tags: session.tags,
        textPreview: null,
        starred: false,
        trashedAt: null,
        lastViewedAt: null,
        createdAt: now,
        updatedAt: now,
        blobStoredInDb: true,
      };
      const completed = await completeUploadSessionAtomicInDb({
        uploadId,
        ownerId: userId,
        file: baseFile,
      });
      verifiedDbFileIds.add(completed.file.id);
      scheduleBackgroundCacheHeal(deps.cloudDir, completed.file);
      deps.notifyUserUpdated(userId);
      res.status(201).json({ ok: true, file: completed.file });
    } catch (error) {
      console.error('[Cloud] upload complete failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao finalizar e preservar o arquivo.' });
    }
  });

  app.delete('/api/cloud/uploads/:uploadId', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const uploadId = String(req.params.uploadId || '');
    try {
      await deleteUploadSessionInDb(uploadId, userId);
      res.json({ ok: true });
    } catch (error) {
      console.error('[Cloud] upload cancel failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível cancelar o envio.' });
    }
  });

  // Create note / markdown / text / json / csv (supports both { title, format } and { name, extension })
  app.post('/api/cloud/notes', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const body = (req.body || {}) as {
      title?: unknown;
      name?: unknown;
      format?: unknown;
      extension?: unknown;
      content?: unknown;
      folderId?: unknown;
      description?: unknown;
      tags?: unknown;
      starred?: unknown;
    };
    const allowedExts = new Set(['txt', 'md', 'json', 'csv']);
    const rawExt =
      typeof body.format === 'string'
        ? body.format.toLowerCase()
        : typeof body.extension === 'string'
        ? body.extension.toLowerCase()
        : 'md';
    const ext = allowedExts.has(rawExt) ? rawExt : 'md';
    const rawTitle =
      typeof body.title === 'string' && body.title.trim()
        ? body.title
        : typeof body.name === 'string' && body.name.trim()
        ? body.name
        : 'Nova nota';
    const cleanName = sanitizeFileName(rawTitle, 'Nova nota');
    const fileName = cleanName.toLowerCase().endsWith(`.${ext}`) ? cleanName : `${cleanName}.${ext}`;
    const content = typeof body.content === 'string' ? body.content : '';
    const buf = Buffer.from(content, 'utf8');
    if (buf.length > 10 * 1024 * 1024) {
      res.status(413).json({ ok: false, error: 'Nota muito grande (máx. 10 MB).' });
      return;
    }
    const folderId =
      typeof body.folderId === 'string' && body.folderId && body.folderId !== 'root'
        ? body.folderId
        : null;
    const mimeMap: Record<string, string> = {
      txt: 'text/plain',
      md: 'text/markdown',
      json: 'application/json',
      csv: 'text/csv',
    };
    try {
      const result = await saveUploadedBuffer({
        userId,
        buf,
        fileName,
        mimeType: mimeMap[ext] || 'text/plain',
        folderId,
        description: typeof body.description === 'string' ? body.description : '',
        tags: sanitizeTags(body.tags),
        starred: Boolean(body.starred),
      });
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.status(201).json({ ok: true, file: result.file });
    } catch (error) {
      console.error('[Cloud] create note failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível criar o documento.' });
    }
  });

  // Update editable text file content (atomically updates Cloud SQL blob + disk cache)
  app.put('/api/cloud/files/:id/content', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const fileId = String(req.params.id || '');
    try {
      const existing = await getFileById(fileId);
      if (!existing || existing.ownerId !== userId) {
        res.status(404).json({ ok: false, error: 'Arquivo não encontrado.' });
        return;
      }
      if (!isEditableTextFile(existing.mimeType, existing.name)) {
        res
          .status(400)
          .json({ ok: false, error: 'Este tipo de arquivo não pode ser editado como texto.' });
        return;
      }
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      const buf = Buffer.from(content, 'utf8');
      if (buf.length > 10 * 1024 * 1024) {
        res.status(413).json({ ok: false, error: 'Conteúdo acima do limite de 10 MB.' });
        return;
      }
      const updated = await replaceFileBlobAndMetaInDb(fileId, userId, buf, {
        sizeBytes: buf.length,
        encodedLength: buf.length,
        checksumFnv1a: computeFnv1aHex(new Uint8Array(buf)),
        sha256: computeSha256(buf),
        textPreview: content.slice(0, 2000),
      });
      if (existing.storageName) {
        try {
          await writeBlobCacheAtomically(deps.cloudDir, existing.storageName, buf);
        } catch {
          // durable copy already updated in Cloud SQL
        }
      }
      deps.notifyUserUpdated(userId);
      res.json({ ok: true, file: updated });
    } catch (error) {
      console.error('[Cloud] update file content failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível salvar as alterações.' });
    }
  });

  // Real integrity verification + auto-heal check
  app.get('/api/cloud/files/:id/integrity', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const fileId = String(req.params.id || '');
    try {
      const file = await getFileById(fileId);
      if (!file) {
        res.status(404).json({ ok: false, error: 'Arquivo não encontrado.' });
        return;
      }
      const allowed = file.ownerId === userId || (await hasUserShareAccess(fileId, userId));
      if (!allowed) {
        res.status(403).json({ ok: false, error: 'Sem permissão.' });
        return;
      }

      const dbBlob = await readFileBlobFromDb(file.id);
      let verified = false;
      let chunkCount = file.chunkCount || 1;
      let actualBytes = file.sizeBytes;
      let actualSha256 = file.sha256;
      let actualFnv1a = file.checksumFnv1a;

      if (dbBlob) {
        actualBytes = dbBlob.buffer.length;
        actualSha256 = computeSha256(dbBlob.buffer);
        actualFnv1a = computeFnv1aHex(new Uint8Array(dbBlob.buffer));
        chunkCount = dbBlob.chunkCount;
        verified =
          dbBlob.chunksVerified &&
          actualBytes === file.sizeBytes &&
          (!file.sha256 || actualSha256 === file.sha256);

        // Self-heal disk cache if missing or out of sync
        if (verified && file.storageName) {
          const cachePath = resolveBlobPath(deps.cloudDir, file.storageName);
          if (cachePath) {
            const needsHeal =
              !fs.existsSync(cachePath) || fs.statSync(cachePath).size !== actualBytes;
            if (needsHeal) {
              await writeBlobCacheAtomically(deps.cloudDir, file.storageName, dbBlob.buffer);
            }
          }
        }
      } else if (file.storageName) {
        // Legacy disk file: verify & migrate into Cloud SQL automatically!
        const cachePath = resolveBlobPath(deps.cloudDir, file.storageName);
        if (cachePath && fs.existsSync(cachePath)) {
          const diskBuf = await fs.promises.readFile(cachePath);
          actualBytes = diskBuf.length;
          actualSha256 = computeSha256(diskBuf);
          actualFnv1a = computeFnv1aHex(new Uint8Array(diskBuf));
          verified = actualBytes === file.sizeBytes && (!file.sha256 || actualSha256 === file.sha256);
          if (verified) {
            chunkCount = await saveFileBlobToDb(file.id, diskBuf);
          }
        }
      }

      res.json({
        ok: true,
        integrity: {
          verified,
          version: file.codeVersion || PAPPO_CODE_PREFIX,
          codec: file.codec || 'raw',
          checksumFnv1a: actualFnv1a || file.checksumFnv1a || '',
          sha256: actualSha256 || file.sha256,
          originalSize: actualBytes,
          encodedLength: file.encodedLength || actualBytes,
          chunkCount,
          compressionRatio:
            actualBytes > 0 ? Number(((file.encodedLength || actualBytes) / actualBytes).toFixed(3)) : 1,
          packetPreviewHeader: `${PAPPO_CODE_PREFIX}|cloudsql|${file.mimeType}|${file.sizeBytes}|${(actualFnv1a || '').slice(0, 8)}|sha256:${actualSha256.slice(0, 16)}…`,
          storedInCloudSql: Boolean(dbBlob || verified),
        },
      });
    } catch (error) {
      console.error('[Cloud] integrity check failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao verificar integridade.' });
    }
  });

  // Short-lived signed ticket for media/iframe previews
  app.post('/api/cloud/files/:id/ticket', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const fileId = String(req.params.id || '');
    try {
      const file = await getFileById(fileId);
      if (!file) {
        res.status(404).json({ ok: false, error: 'Arquivo não encontrado.' });
        return;
      }
      const allowed = file.ownerId === userId || (await hasUserShareAccess(fileId, userId));
      if (!allowed) {
        res.status(403).json({ ok: false, error: 'Sem permissão para acessar este arquivo.' });
        return;
      }
      const ticket = createMediaTicket(fileId, userId);
      res.json({
        ok: true,
        ticket,
        previewUrl: `/api/cloud/files/${encodeURIComponent(fileId)}/download?inline=1&ticket=${encodeURIComponent(ticket)}`,
        downloadUrl: `/api/cloud/files/${encodeURIComponent(fileId)}/download?ticket=${encodeURIComponent(ticket)}`,
      });
    } catch (error) {
      console.error('[Cloud] ticket failed:', error);
      res.status(500).json({ ok: false, error: 'Falha ao gerar acesso ao arquivo.' });
    }
  });

  // Raw file read/download (used by Nuvem Código FilePreviewModal & fetchFileBlob)
  const serveAuthorizedFile = async (req: Request, res: Response, defaultInline: boolean) => {
    const fileId = String(req.params.id || '');
    const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
    const userId =
      (ticket ? verifyMediaTicket(ticket, fileId) : null) || deps.getAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      return;
    }
    try {
      const file = await getFileById(fileId);
      if (!file) {
        res.status(404).json({ ok: false, error: 'Arquivo não encontrado.' });
        return;
      }
      const allowed = file.ownerId === userId || (await hasUserShareAccess(fileId, userId));
      if (!allowed) {
        res.status(403).json({ ok: false, error: 'Sem permissão para acessar este arquivo.' });
        return;
      }
      const forceDownload = defaultInline ? req.query.download === '1' : req.query.inline !== '1';
      const cachePath = file.storageName ? resolveBlobPath(deps.cloudDir, file.storageName) : null;
      const expectedSize = Number(file.sizeBytes || 0);
      const hasValidCache = Boolean(
        cachePath &&
          fs.existsSync(cachePath) &&
          (() => {
            try {
              return fs.statSync(cachePath).size === expectedSize;
            } catch {
              return false;
            }
          })()
      );

      // Fast path: if disk cache is cold and this is a Range video/audio seek,
      // serve ONLY the overlapping chunks straight from PostgreSQL in milliseconds!
      const rangeHeader = req.headers.range;
      if (!hasValidCache && rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader) && expectedSize > 0) {
        const [startRaw, endRaw] = rangeHeader.replace(/^bytes=/, '').split('-');
        const start = startRaw ? Number.parseInt(startRaw, 10) : 0;
        const requestedEnd = endRaw ? Number.parseInt(endRaw, 10) : Math.min(expectedSize - 1, start + 2 * 1024 * 1024 - 1);
        const clampedEnd = Math.min(requestedEnd, expectedSize - 1);
        if (Number.isFinite(start) && Number.isFinite(clampedEnd) && start >= 0 && clampedEnd >= start && start < expectedSize) {
          const slice = await readFileRangeFromDb(file.id, start, clampedEnd);
          if (slice) {
            const dangerous = isDangerousInlineMime(file.mimeType, file.name);
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader(
              'Content-Type',
              dangerous ? 'application/octet-stream' : file.mimeType || 'application/octet-stream'
            );
            res.setHeader(
              'Content-Disposition',
              encodeContentDisposition(!forceDownload && !dangerous ? 'inline' : 'attachment', file.name)
            );
            res.setHeader('Accept-Ranges', 'bytes');
            if (file.sha256) {
              res.setHeader('ETag', `"${file.sha256}"`);
              res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
            }
            res.status(206);
            res.setHeader('Content-Range', `bytes ${start}-${clampedEnd}/${expectedSize}`);
            res.setHeader('Content-Length', String(slice.length));
            res.end(slice);
            scheduleBackgroundCacheHeal(deps.cloudDir, file);
            if (file.ownerId === userId) {
              void updateFileInDb(fileId, userId, { lastViewedAt: Date.now() }).catch(() => {});
            }
            return;
          }
        }
      }

      const resolved = await resolveAndHealFilePath(deps.cloudDir, file);
      if (!resolved) {
        res
          .status(404)
          .json({ ok: false, error: 'Dados do arquivo temporariamente indisponíveis.' });
        return;
      }
      if (file.ownerId === userId) {
        void updateFileInDb(fileId, userId, { lastViewedAt: Date.now() }).catch(() => {});
      }
      streamFileWithRange(req, res, resolved.filePath, file, forceDownload);
    } catch (error) {
      console.error('[Cloud] file serve failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao abrir arquivo.' });
    }
  };

  app.get('/api/cloud/files/:id/raw', (req: Request, res: Response) => {
    void serveAuthorizedFile(req, res, true);
  });

  app.get('/api/cloud/files/:id/download', (req: Request, res: Response) => {
    void serveAuthorizedFile(req, res, false);
  });

  // Update file metadata
  app.patch('/api/cloud/files/:id', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const fileId = String(req.params.id || '');
    try {
      const existing = await getFileById(fileId);
      if (!existing || existing.ownerId !== userId) {
        res.status(404).json({ ok: false, error: 'Arquivo não encontrado.' });
        return;
      }
      const body = (req.body || {}) as {
        name?: unknown;
        folderId?: unknown;
        description?: unknown;
        tags?: unknown;
        starred?: unknown;
        trashed?: unknown;
      };
      const patch: Partial<
        Pick<CloudFile, 'name' | 'folderId' | 'description' | 'tags' | 'starred' | 'trashedAt'>
      > = {};
      if (typeof body.name === 'string') {
        const clean = sanitizeFileName(body.name, '');
        if (!clean) {
          res.status(400).json({ ok: false, error: 'Nome inválido.' });
          return;
        }
        patch.name = clean;
      }
      if (body.folderId !== undefined) {
        const nextFolderId =
          typeof body.folderId === 'string' && body.folderId && body.folderId !== 'root'
            ? body.folderId
            : null;
        if (nextFolderId) {
          const folder = await getFolderById(nextFolderId);
          if (!folder || folder.ownerId !== userId) {
            res.status(404).json({ ok: false, error: 'Pasta de destino não encontrada.' });
            return;
          }
        }
        patch.folderId = nextFolderId;
      }
      if (typeof body.description === 'string') {
        patch.description = body.description.slice(0, 600);
      }
      if (body.tags !== undefined) {
        patch.tags = sanitizeTags(body.tags);
      }
      if (typeof body.starred === 'boolean') {
        patch.starred = body.starred;
      }
      if (typeof body.trashed === 'boolean') {
        patch.trashedAt = body.trashed ? Date.now() : null;
      }
      const updated = await updateFileInDb(fileId, userId, patch);
      deps.notifyUserUpdated(userId);
      res.json({ ok: true, file: updated });
    } catch (error) {
      console.error('[Cloud] update file failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível atualizar o arquivo.' });
    }
  });

  // Duplicate file (copies durable Cloud SQL blob + disk cache + metadata)
  app.post('/api/cloud/files/:id/duplicate', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const fileId = String(req.params.id || '');
    try {
      const existing = await getFileById(fileId);
      if (!existing || existing.ownerId !== userId) {
        res.status(404).json({ ok: false, error: 'Arquivo não encontrado.' });
        return;
      }
      const resolved = await resolveAndHealFilePath(deps.cloudDir, existing);
      if (!resolved) {
        res.status(404).json({ ok: false, error: 'Dados do arquivo não encontrados.' });
        return;
      }
      const buf = await fs.promises.readFile(resolved.filePath);
      const newId = `clf-${crypto.randomUUID()}`;
      const newStorage = existing.extension ? `${newId}.${existing.extension}` : newId;
      const dot = existing.name.lastIndexOf('.');
      const copyName =
        dot > 0
          ? `${existing.name.slice(0, dot)} (cópia)${existing.name.slice(dot)}`
          : `${existing.name} (cópia)`;
      const dup = buildFileRecord({
        id: newId,
        ownerId: userId,
        folderId: existing.folderId,
        name: sanitizeFileName(copyName, existing.name),
        storageName: newStorage,
        mimeType: existing.mimeType,
        description: existing.description,
        tags: existing.tags,
        buf,
        starred: false,
      });
      const saved = await createFileWithBlobInDb(dup, buf);
      try {
        await writeBlobCacheAtomically(deps.cloudDir, newStorage, buf);
      } catch {
        // durable copy safe in Cloud SQL
      }
      deps.notifyUserUpdated(userId);
      res.status(201).json({ ok: true, file: saved });
    } catch (error) {
      console.error('[Cloud] duplicate failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível duplicar o arquivo.' });
    }
  });

  // Permanently delete single file
  app.delete('/api/cloud/files/:id', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const fileId = String(req.params.id || '');
    try {
      const existing = await getFileById(fileId);
      if (!existing || existing.ownerId !== userId) {
        res.status(404).json({ ok: false, error: 'Arquivo não encontrado.' });
        return;
      }
      await deleteFilesInDb([fileId], userId);
      await unlinkBlobQuietly(deps.cloudDir, existing.storageName);
      deps.notifyUserUpdated(userId);
      res.json({ ok: true });
    } catch (error) {
      console.error('[Cloud] delete file failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível excluir o arquivo.' });
    }
  });

  // Bulk actions
  app.post('/api/cloud/bulk', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const body = (req.body || {}) as {
      action?: string;
      fileIds?: string[];
      folderIds?: string[];
      targetFolderId?: string | null;
    };
    const action = body.action || '';
    const fileIds = Array.isArray(body.fileIds)
      ? body.fileIds.filter((id): id is string => typeof id === 'string')
      : [];
    const folderIds = Array.isArray(body.folderIds)
      ? body.folderIds.filter((id): id is string => typeof id === 'string')
      : [];

    try {
      const [allFolders, allFiles] = await Promise.all([
        listUserFolders(userId),
        listUserFiles(userId),
      ]);
      const targetFolderId =
        typeof body.targetFolderId === 'string' && body.targetFolderId && body.targetFolderId !== 'root'
          ? body.targetFolderId
          : null;

      if (action === 'star' || action === 'unstar') {
        const starred = action === 'star';
        for (const fid of fileIds) await updateFileInDb(fid, userId, { starred });
        for (const did of folderIds) await updateFolderInDb(did, userId, { starred });
      } else if (action === 'trash' || action === 'restore') {
        const trashedAt = action === 'trash' ? Date.now() : null;
        for (const fid of fileIds) await updateFileInDb(fid, userId, { trashedAt });
        for (const did of folderIds) await updateFolderInDb(did, userId, { trashedAt });
      } else if (action === 'move') {
        if (targetFolderId && !allFolders.some((f) => f.id === targetFolderId)) {
          res.status(404).json({ ok: false, error: 'Pasta de destino não encontrada.' });
          return;
        }
        for (const fid of fileIds) await updateFileInDb(fid, userId, { folderId: targetFolderId });
        for (const did of folderIds) {
          if (canMoveFolder(allFolders, did, targetFolderId)) {
            await updateFolderInDb(did, userId, { parentId: targetFolderId });
          }
        }
      } else if (action === 'delete') {
        const folderIdSet = new Set<string>();
        for (const did of folderIds) {
          if (allFolders.some((f) => f.id === did)) {
            for (const d of collectDescendantFolderIds(allFolders, did)) folderIdSet.add(d);
          }
        }
        const fileIdSet = new Set(fileIds);
        const blobsToRemove = allFiles.filter(
          (f) => fileIdSet.has(f.id) || (f.folderId && folderIdSet.has(f.folderId))
        );
        await deleteFilesInDb(
          blobsToRemove.map((f) => f.id),
          userId
        );
        if (folderIdSet.size > 0) {
          await deleteFoldersInDb(Array.from(folderIdSet), userId);
        }
        await Promise.all(blobsToRemove.map((f) => unlinkBlobQuietly(deps.cloudDir, f.storageName)));
      } else {
        res.status(400).json({ ok: false, error: 'Ação em lote inválida.' });
        return;
      }
      deps.notifyUserUpdated(userId);
      res.json({ ok: true });
    } catch (error) {
      console.error('[Cloud] bulk action failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao executar ação em lote.' });
    }
  });

  // Empty trash
  app.post('/api/cloud/trash/empty', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    try {
      const [allFolders, allFiles] = await Promise.all([
        listUserFolders(userId),
        listUserFiles(userId),
      ]);
      const trashedFolders = allFolders.filter((f) => Boolean(f.trashedAt));
      const trashedFolderIds = new Set(trashedFolders.map((f) => f.id));
      const trashedFiles = allFiles.filter(
        (f) => Boolean(f.trashedAt) || (f.folderId && trashedFolderIds.has(f.folderId))
      );
      await deleteFilesInDb(
        trashedFiles.map((f) => f.id),
        userId
      );
      await deleteFoldersInDb(
        trashedFolders.map((f) => f.id),
        userId
      );
      await Promise.all(trashedFiles.map((f) => unlinkBlobQuietly(deps.cloudDir, f.storageName)));
      deps.notifyUserUpdated(userId);
      res.json({
        ok: true,
        deletedFiles: trashedFiles.length,
        deletedFolders: trashedFolders.length,
      });
    } catch (error) {
      console.error('[Cloud] empty trash failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao esvaziar a lixeira.' });
    }
  });

  // Create share (supports BOTH direct user sharing via USR-.../@handle AND rich public link!)
  app.post('/api/cloud/shares', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const body = (req.body || {}) as {
      fileId?: string;
      mode?: 'user' | 'link';
      recipient?: string;
      label?: string;
      recipientHint?: string;
      allowedRecipients?: string[];
      accessLevel?: 'view' | 'download';
      stylePreset?: SharePageStyle;
      accentColor?: string;
      welcomeMessage?: string;
      requireVisitorName?: boolean;
      expiresInHours?: number;
      expiresAt?: number | null;
      maxViews?: number | null;
    };
    const fileId = typeof body.fileId === 'string' ? body.fileId : '';
    if (!fileId) {
      res.status(400).json({ ok: false, error: 'Arquivo não informado.' });
      return;
    }

    try {
      const file = await getFileById(fileId);
      if (!file || file.ownerId !== userId) {
        res.status(404).json({ ok: false, error: 'Arquivo não encontrado.' });
        return;
      }

      if (body.mode === 'user' && body.recipient) {
        const rawRecipient = String(body.recipient).trim().toLowerCase().replace(/^@/, '');
        const profiles = deps.getAllProfiles();
        const target = profiles.find(
          (p) =>
            p.handle.toLowerCase() === rawRecipient ||
            (p.appId && p.appId.toLowerCase() === rawRecipient) ||
            p.id.toLowerCase() === rawRecipient
        );
        if (!target) {
          res.status(404).json({ ok: false, error: 'Conta não encontrada. Confira o ID ou @usuário.' });
          return;
        }
        if (target.id === userId) {
          res.status(400).json({ ok: false, error: 'Este arquivo já pertence à sua nuvem.' });
          return;
        }
        const share = await createShareInDb({
          id: `cls-${crypto.randomUUID()}`,
          file,
          ownerId: userId,
          targetUserId: target.id,
          label: `Enviado para ${target.name}`,
          recipientHint: target.appId || `@${target.handle}`,
          accessLevel: 'download',
          requireVisitorName: false,
        });
        deps.notifyUserUpdated(userId);
        deps.notifyUserUpdated(target.id);
        res.status(201).json({
          ok: true,
          share: {
            ...share,
            targetName: target.name,
            targetHandle: target.handle,
            targetAppId: target.appId,
          },
        });
        return;
      }

      // Rich public link share
      const rawToken = crypto.randomBytes(24).toString('hex');
      let expiresAt: number | null = null;
      if (typeof body.expiresAt === 'number' && Number.isFinite(body.expiresAt) && body.expiresAt > Date.now()) {
        expiresAt = body.expiresAt;
      } else if (typeof body.expiresInHours === 'number' && body.expiresInHours > 0) {
        expiresAt = Date.now() + body.expiresInHours * 3600 * 1000;
      }
      const maxViews =
        typeof body.maxViews === 'number' && Number.isFinite(body.maxViews) && body.maxViews > 0
          ? Math.floor(body.maxViews)
          : null;
      const stylePreset: SharePageStyle =
        body.stylePreset === 'minimal' || body.stylePreset === 'immersive'
          ? body.stylePreset
          : 'card';
      const accentColor =
        typeof body.accentColor === 'string' && SAFE_COLOR_RE.test(body.accentColor)
          ? body.accentColor
          : '#2563EB';
      const allowedRecipients = normalizeRecipientList(body.allowedRecipients || []);

      const share = await createShareInDb({
        id: `cls-${crypto.randomUUID()}`,
        file,
        ownerId: userId,
        targetUserId: null,
        rawToken,
        label:
          typeof body.label === 'string' && body.label.trim()
            ? body.label.trim().slice(0, 100)
            : `Link para ${file.name}`,
        recipientHint:
          typeof body.recipientHint === 'string' ? body.recipientHint.trim().slice(0, 120) : '',
        accessLevel: body.accessLevel === 'download' ? 'download' : 'view',
        stylePreset,
        accentColor,
        welcomeMessage:
          typeof body.welcomeMessage === 'string' ? body.welcomeMessage.trim().slice(0, 400) : '',
        requireVisitorName: body.requireVisitorName !== false,
        allowedRecipients,
        expiresAt,
        maxViews,
      });

      deps.notifyUserUpdated(userId);
      res.status(201).json({
        ok: true,
        share,
        shareUrl: `/api/public/share/${rawToken}/file`,
      });
    } catch (error) {
      console.error('[Cloud] create share failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível compartilhar o arquivo.' });
    }
  });

  // Update share link settings
  app.patch('/api/cloud/shares/:id', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const shareId = String(req.params.id || '');
    try {
      const body = (req.body || {}) as {
        accessLevel?: unknown;
        stylePreset?: unknown;
        accentColor?: unknown;
        welcomeMessage?: unknown;
        requireVisitorName?: unknown;
        active?: unknown;
        label?: unknown;
        recipientHint?: unknown;
        allowedRecipients?: unknown;
        expiresInHours?: unknown;
        expiresAt?: unknown;
        maxViews?: unknown;
      };
      const patch: Parameters<typeof updateShareInDb>[2] = {};
      if (body.accessLevel === 'view' || body.accessLevel === 'download') {
        patch.accessLevel = body.accessLevel;
      }
      if (
        body.stylePreset === 'minimal' ||
        body.stylePreset === 'card' ||
        body.stylePreset === 'immersive'
      ) {
        patch.stylePreset = body.stylePreset;
      }
      if (typeof body.accentColor === 'string' && SAFE_COLOR_RE.test(body.accentColor)) {
        patch.accentColor = body.accentColor;
      }
      if (typeof body.welcomeMessage === 'string') {
        patch.welcomeMessage = body.welcomeMessage.trim().slice(0, 400);
      }
      if (typeof body.requireVisitorName === 'boolean') {
        patch.requireVisitorName = body.requireVisitorName;
      }
      if (typeof body.active === 'boolean') {
        patch.active = body.active;
      }
      if (typeof body.label === 'string' && body.label.trim()) {
        patch.label = body.label.trim().slice(0, 100);
      }
      if (typeof body.recipientHint === 'string') {
        patch.recipientHint = body.recipientHint.trim().slice(0, 120);
      }
      if (Array.isArray(body.allowedRecipients)) {
        patch.allowedRecipients = normalizeRecipientList(body.allowedRecipients);
      }
      if (body.expiresAt === null) {
        patch.expiresAt = null;
      } else if (typeof body.expiresAt === 'number' && Number.isFinite(body.expiresAt)) {
        patch.expiresAt = body.expiresAt;
      } else if (typeof body.expiresInHours === 'number') {
        patch.expiresAt =
          body.expiresInHours > 0 ? Date.now() + body.expiresInHours * 3600 * 1000 : null;
      }
      if (body.maxViews === null) {
        patch.maxViews = null;
      } else if (typeof body.maxViews === 'number' && Number.isFinite(body.maxViews)) {
        patch.maxViews = body.maxViews > 0 ? Math.floor(body.maxViews) : null;
      }

      const updated = await updateShareInDb(shareId, userId, patch);
      if (!updated) {
        res.status(404).json({ ok: false, error: 'Compartilhamento não encontrado.' });
        return;
      }
      deps.notifyUserUpdated(userId);
      res.json({ ok: true, share: updated });
    } catch (error) {
      console.error('[Cloud] update share failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível atualizar o link.' });
    }
  });

  app.delete('/api/cloud/shares/:id', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const shareId = String(req.params.id || '');
    try {
      const removed = await deleteShareInDb(shareId, userId);
      if (!removed) {
        res.status(404).json({ ok: false, error: 'Compartilhamento não encontrado.' });
        return;
      }
      deps.notifyUserUpdated(userId);
      res.json({ ok: true });
    } catch (error) {
      console.error('[Cloud] delete share failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível revogar o acesso.' });
    }
  });

  // --- PUBLIC SHARE VIEW ROUTES ---
  app.get('/api/public/share/:token', async (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{48}$/.test(rawToken)) {
      res.status(404).json({ ok: false, error: 'Link inválido ou expirado.' });
      return;
    }
    try {
      const found = await getShareAndFileByToken(rawToken);
      if (!found) {
        res.status(404).json({ ok: false, error: 'Link revogado ou arquivo removido.' });
        return;
      }
      const { share, file } = found;
      const accessCheck = isShareAccessible(share);
      if (!accessCheck.ok) {
        res.status(403).json({ ok: false, error: accessCheck.reason || 'Link indisponível.' });
        return;
      }
      const owner = deps.getProfileById(share.ownerId);
      res.json({
        ok: true,
        share: {
          token: rawToken,
          label: share.label,
          accessLevel: share.accessLevel,
          stylePreset: share.stylePreset || 'card',
          accentColor: share.accentColor || '#2563EB',
          welcomeMessage: share.welcomeMessage || '',
          requireVisitorName: Boolean(share.requireVisitorName),
          restrictedAccess: Boolean(share.allowedRecipients && share.allowedRecipients.length > 0),
          active: share.active,
          expiresAt: share.expiresAt,
          maxViews: share.maxViews,
          viewsCount: share.viewsCount,
          downloadsCount: share.downloadsCount,
          ownerName: owner?.name || 'Usuário Pappo',
          ownerHandle: owner?.handle || 'pappo',
          ownerAvatarUrl: owner?.avatarUrl || '',
        },
        file: {
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          category: file.category,
          extension: file.extension,
          sizeBytes: file.sizeBytes,
          description: file.description,
          updatedAt: file.updatedAt,
          checksumFnv1a: file.checksumFnv1a,
          codeVersion: file.codeVersion,
          textPreview: file.textPreview,
        },
      });
    } catch (error) {
      console.error('[Cloud] public share info failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao carregar compartilhamento.' });
    }
  });

  app.post('/api/public/share/:token/access', async (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{48}$/.test(rawToken)) {
      res.status(404).json({ ok: false, error: 'Link inválido.' });
      return;
    }
    try {
      const found = await getShareAndFileByToken(rawToken);
      if (!found) {
        res.status(404).json({ ok: false, error: 'Link revogado ou arquivo removido.' });
        return;
      }
      const { share, file } = found;
      const accessCheck = isShareAccessible(share);
      if (!accessCheck.ok) {
        res.status(403).json({ ok: false, error: accessCheck.reason || 'Acesso bloqueado.' });
        return;
      }

      const body = (req.body || {}) as {
        viewerName?: unknown;
        viewerEmail?: unknown;
        action?: unknown;
      };
      const viewerName =
        typeof body.viewerName === 'string' && body.viewerName.trim()
          ? body.viewerName.trim().slice(0, 80)
          : 'Visitante';
      const viewerEmail =
        typeof body.viewerEmail === 'string' ? body.viewerEmail.trim().slice(0, 120) : '';
      const action: 'view' | 'download' = body.action === 'download' ? 'download' : 'view';

      if (action === 'download' && share.accessLevel !== 'download') {
        res.status(403).json({ ok: false, error: 'Este link permite apenas visualização.' });
        return;
      }
      if (share.allowedRecipients && share.allowedRecipients.length > 0) {
        if (!isRecipientAllowed(share.allowedRecipients, [viewerEmail, viewerName])) {
          res.status(403).json({
            ok: false,
            error: 'Acesso restrito aos e-mails ou IDs autorizados pelo proprietário.',
          });
          return;
        }
      }

      const log: ShareAccessLog = {
        id: `log-${crypto.randomUUID()}`,
        shareId: share.id,
        fileId: file.id,
        fileName: file.name,
        ownerId: share.ownerId,
        viewerName,
        viewerEmail,
        action,
        deviceLabel: detectDeviceLabel(String(req.headers['user-agent'] || '')),
        accessedAt: Date.now(),
      };
      await recordShareAccessLogInDb(log);
      deps.notifyUserUpdated(share.ownerId);

      res.json({
        ok: true,
        logId: log.id,
        accessedAt: log.accessedAt,
        grantToken: signShareGrant(rawToken),
      });
    } catch (error) {
      console.error('[Cloud] public share access log failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao registrar acesso.' });
    }
  });

  app.get('/api/public/share/:token/file', async (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{48}$/.test(rawToken)) {
      res.status(404).json({ ok: false, error: 'Link inválido ou expirado.' });
      return;
    }
    try {
      const found = await getShareAndFileByToken(rawToken);
      if (!found) {
        res.status(404).json({ ok: false, error: 'Link revogado ou arquivo removido.' });
        return;
      }
      const { share, file } = found;
      const accessCheck = isShareAccessible(share);
      if (!accessCheck.ok) {
        res.status(403).json({ ok: false, error: accessCheck.reason || 'Acesso bloqueado.' });
        return;
      }
      const isRestricted =
        Boolean(share.allowedRecipients && share.allowedRecipients.length > 0) ||
        Boolean(share.requireVisitorName);
      if (isRestricted) {
        const grant = typeof req.query.grant === 'string' ? req.query.grant : '';
        if (!verifyShareGrant(rawToken, grant)) {
          res.status(403).json({ ok: false, error: 'Confirme sua identificação para abrir este arquivo.' });
          return;
        }
      }
      const forceDownload = req.query.download === '1';
      if (forceDownload && share.accessLevel !== 'download') {
        res.status(403).json({ ok: false, error: 'Download desabilitado neste link.' });
        return;
      }
      const resolved = await resolveAndHealFilePath(deps.cloudDir, file);
      if (!resolved) {
        res.status(404).json({ ok: false, error: 'Arquivo indisponível.' });
        return;
      }
      streamFileWithRange(req, res, resolved.filePath, file, forceDownload);
    } catch (error) {
      console.error('[Cloud] public share file failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao abrir arquivo compartilhado.' });
    }
  });

  // Legacy public download alias
  app.get('/api/cloud/public/:token', async (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{48}$/.test(rawToken)) {
      res.status(404).json({ ok: false, error: 'Link inválido ou expirado.' });
      return;
    }
    try {
      const found = await getShareAndFileByToken(rawToken);
      if (!found) {
        res.status(404).json({ ok: false, error: 'Link revogado ou arquivo removido.' });
        return;
      }
      const accessCheck = isShareAccessible(found.share);
      if (!accessCheck.ok) {
        res.status(403).json({ ok: false, error: accessCheck.reason || 'Acesso bloqueado.' });
        return;
      }
      const resolved = await resolveAndHealFilePath(deps.cloudDir, found.file);
      if (!resolved) {
        res.status(404).json({ ok: false, error: 'Arquivo não encontrado.' });
        return;
      }
      streamFileWithRange(req, res, resolved.filePath, found.file, req.query.inline !== '1');
    } catch (error) {
      console.error('[Cloud] legacy public link failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao abrir link compartilhado.' });
    }
  });
}

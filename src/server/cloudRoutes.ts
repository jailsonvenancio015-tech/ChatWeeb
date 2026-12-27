import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import {
  createFileInDb,
  createFolderInDb,
  createShareInDb,
  deleteFilesInDb,
  deleteFoldersInDb,
  deleteShareInDb,
  getFileById,
  getFolderById,
  getShareAndFileByToken,
  hasUserShareAccess,
  listFilesSharedWithUser,
  listSharesSentByUser,
  listUserFiles,
  listUserFolders,
  updateFileInDb,
  updateFolderInDb,
} from '../db/cloudRepo.ts';
import type { CloudFile, CloudFolder, CloudShareRecord } from '../types/cloud.ts';
import type { UserProfile } from '../types/app.ts';
import {
  canMoveFolder,
  classifyFileCategory,
  CLOUD_QUOTA_BYTES,
  computeStorageSummary,
  extractFileExtension,
  isDangerousInlineMime,
  isEditableTextFile,
  sanitizeFileName,
} from '../utils/cloudStorage.ts';

const SAFE_STORAGE_NAME_RE = /^[a-zA-Z0-9_-]{8,80}(\.[a-z0-9]{1,12})?$/;
const SAFE_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const TICKET_TTL_MS = 10 * 60 * 1000;
const TICKET_SECRET = crypto.randomBytes(32);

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

function computeSha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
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

async function unlinkBlobQuietly(cloudDir: string, storageName: string): Promise<void> {
  const filePath = resolveBlobPath(cloudDir, storageName);
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // ignore missing file
  }
}

async function writeBlobAtomically(cloudDir: string, storageName: string, data: Buffer): Promise<string> {
  await fs.promises.mkdir(cloudDir, { recursive: true });
  const target = resolveBlobPath(cloudDir, storageName);
  if (!target) throw new Error('Nome de armazenamento inválido.');
  const tmp = `${target}.tmp-${crypto.randomBytes(4).toString('hex')}`;
  await fs.promises.writeFile(tmp, data);
  await fs.promises.rename(tmp, target);
  return target;
}

function collectDescendantFolderIds(folders: CloudFolder[], rootId: string): string[] {
  const result = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        changed = true;
      }
    }
  }
  return Array.from(result);
}

function streamFileWithRange(
  req: Request,
  res: Response,
  filePath: string,
  file: CloudFile,
  forceDownload: boolean
): void {
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ ok: false, error: 'Arquivo físico não encontrado no servidor.' });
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
  res.setHeader('Cache-Control', 'private, max-age=300');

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

  // Upload raw binary file directly to 2 TB personal cloud (up to 120 MB per file)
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
        const rawFolderId = typeof req.headers['x-folder-id'] === 'string' ? req.headers['x-folder-id'].trim() : '';
        const folderId = rawFolderId && rawFolderId !== 'root' ? rawFolderId : null;
        const description = (() => {
          const raw = String(req.headers['x-file-description'] || '');
          try {
            return decodeURIComponent(raw).slice(0, 500);
          } catch {
            return raw.slice(0, 500);
          }
        })();

        if (folderId) {
          const folder = await getFolderById(folderId);
          if (!folder || folder.ownerId !== userId) {
            res.status(404).json({ ok: false, error: 'Pasta de destino não encontrada.' });
            return;
          }
        }

        const existingFiles = await listUserFiles(userId);
        const totalUsed = existingFiles.reduce((acc, f) => acc + (Number(f.sizeBytes) || 0), 0);
        if (totalUsed + buf.length > CLOUD_QUOTA_BYTES) {
          res.status(413).json({ ok: false, error: 'Limite de 2 TB atingido nesta conta.' });
          return;
        }

        const fileId = `clf-${crypto.randomUUID()}`;
        const ext = extractFileExtension(fileName);
        const storageName = ext ? `${fileId}.${ext}` : fileId;
        await writeBlobAtomically(deps.cloudDir, storageName, buf);

        const now = Date.now();
        const fileRecord: CloudFile = {
          id: fileId,
          ownerId: userId,
          folderId,
          name: fileName,
          storageName,
          mimeType,
          category: classifyFileCategory(mimeType, fileName),
          extension: ext,
          sizeBytes: buf.length,
          sha256: computeSha256(buf),
          description,
          textPreview: buildTextPreview(buf, mimeType, fileName),
          starred: false,
          trashedAt: null,
          createdAt: now,
          updatedAt: now,
        };

        await createFileInDb(fileRecord);
        deps.notifyUserUpdated(userId);
        res.status(201).json({ ok: true, file: fileRecord });
      } catch (error) {
        console.error('[Cloud] upload failed:', error);
        res.status(500).json({ ok: false, error: 'Não foi possível salvar o arquivo agora.' });
      }
    }
  );

  // Full overview: folders, files, shares sent/received, 2 TB quota summary
  app.get('/api/cloud/overview', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    try {
      const [folders, files, rawSharesSent, rawSharedWithMe] = await Promise.all([
        listUserFolders(userId),
        listUserFiles(userId),
        listSharesSentByUser(userId),
        listFilesSharedWithUser(userId),
      ]);

      const sharesSent: CloudShareRecord[] = rawSharesSent.map((s) => {
        const target = s.targetUserId ? deps.getProfileById(s.targetUserId) : undefined;
        return {
          ...s,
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

      res.json({
        ok: true,
        folders,
        files,
        sharesSent,
        sharedWithMe,
        summary: computeStorageSummary(files, folders, CLOUD_QUOTA_BYTES),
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
    const body = (req.body || {}) as { name?: unknown; parentId?: unknown; color?: unknown };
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
      typeof body.color === 'string' && SAFE_COLOR_RE.test(body.color) ? body.color : '#2563eb';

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

  // Update folder (rename, move, color, star, trash/restore)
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
        starred?: unknown;
        trashed?: unknown;
      };
      const patch: Partial<Pick<CloudFolder, 'name' | 'parentId' | 'color' | 'starred' | 'trashedAt'>> = {};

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
          res.status(400).json({ ok: false, error: 'Não é possível mover uma pasta para dentro dela mesma.' });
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
      if (typeof body.starred === 'boolean') {
        patch.starred = body.starred;
      }
      if (typeof body.trashed === 'boolean') {
        const now = body.trashed ? Date.now() : null;
        patch.trashedAt = now;
        // Cascade trash/restore to descendant folders & files inside
        const subFolderIds = collectDescendantFolderIds(allFolders, folderId);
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

  // Permanently delete folder + descendants + disk blobs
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
      const idsToDelete = collectDescendantFolderIds(allFolders, folderId);
      const idSet = new Set(idsToDelete);
      const files = await listUserFiles(userId);
      const filesToDelete = files.filter((f) => f.folderId && idSet.has(f.folderId));
      await deleteFilesInDb(
        filesToDelete.map((f) => f.id),
        userId
      );
      await deleteFoldersInDb(idsToDelete, userId);
      await Promise.all(filesToDelete.map((f) => unlinkBlobQuietly(deps.cloudDir, f.storageName)));
      deps.notifyUserUpdated(userId);
      res.json({ ok: true, deletedFolders: idsToDelete.length, deletedFiles: filesToDelete.length });
    } catch (error) {
      console.error('[Cloud] delete folder failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível excluir a pasta.' });
    }
  });

  // Create inline note / text / markdown / csv / json document
  app.post('/api/cloud/notes', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const body = (req.body || {}) as {
      name?: unknown;
      content?: unknown;
      extension?: unknown;
      folderId?: unknown;
      description?: unknown;
    };
    const allowedExts = new Set(['txt', 'md', 'json', 'csv']);
    const ext =
      typeof body.extension === 'string' && allowedExts.has(body.extension.toLowerCase())
        ? body.extension.toLowerCase()
        : 'md';
    const rawName = sanitizeFileName(typeof body.name === 'string' ? body.name : 'Nova nota', 'Nova nota');
    const fileName = rawName.toLowerCase().endsWith(`.${ext}`) ? rawName : `${rawName}.${ext}`;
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
    const mimeType = mimeMap[ext] || 'text/plain';

    try {
      if (folderId) {
        const folder = await getFolderById(folderId);
        if (!folder || folder.ownerId !== userId) {
          res.status(404).json({ ok: false, error: 'Pasta de destino não encontrada.' });
          return;
        }
      }
      const fileId = `clf-${crypto.randomUUID()}`;
      const storageName = `${fileId}.${ext}`;
      await writeBlobAtomically(deps.cloudDir, storageName, buf);
      const now = Date.now();
      const file: CloudFile = {
        id: fileId,
        ownerId: userId,
        folderId,
        name: fileName,
        storageName,
        mimeType,
        category: 'text',
        extension: ext,
        sizeBytes: buf.length,
        sha256: computeSha256(buf),
        description: typeof body.description === 'string' ? body.description.slice(0, 500) : '',
        textPreview: content.slice(0, 2000),
        starred: false,
        trashedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await createFileInDb(file);
      deps.notifyUserUpdated(userId);
      res.status(201).json({ ok: true, file });
    } catch (error) {
      console.error('[Cloud] create note failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível criar o documento.' });
    }
  });

  // Update editable text file content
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
        res.status(400).json({ ok: false, error: 'Este tipo de arquivo não pode ser editado como texto.' });
        return;
      }
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      const buf = Buffer.from(content, 'utf8');
      if (buf.length > 10 * 1024 * 1024) {
        res.status(413).json({ ok: false, error: 'Conteúdo acima do limite de 10 MB.' });
        return;
      }
      await writeBlobAtomically(deps.cloudDir, existing.storageName, buf);
      const updated = await updateFileInDb(fileId, userId, {
        sizeBytes: buf.length,
        sha256: computeSha256(buf),
        textPreview: content.slice(0, 2000),
      });
      deps.notifyUserUpdated(userId);
      res.json({ ok: true, file: updated });
    } catch (error) {
      console.error('[Cloud] update file content failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível salvar as alterações.' });
    }
  });

  // Short-lived signed ticket so <video>, <audio>, and <iframe> PDFs never put session tokens in URLs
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

  // Download or preview file (supports Bearer header OR short-lived HMAC ticket + HTTP Range)
  app.get('/api/cloud/files/:id/download', async (req: Request, res: Response) => {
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
        res.status(403).json({ ok: false, error: 'Sem permissão para baixar este arquivo.' });
        return;
      }
      const filePath = resolveBlobPath(deps.cloudDir, file.storageName);
      if (!filePath) {
        res.status(400).json({ ok: false, error: 'Caminho inválido.' });
        return;
      }
      const forceDownload = req.query.inline !== '1';
      streamFileWithRange(req, res, filePath, file, forceDownload);
    } catch (error) {
      console.error('[Cloud] download failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao abrir arquivo.' });
    }
  });

  // Update file metadata (rename, move, description, star, trash/restore)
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
        starred?: unknown;
        trashed?: unknown;
      };
      const patch: Partial<
        Pick<CloudFile, 'name' | 'folderId' | 'description' | 'starred' | 'trashedAt'>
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
        patch.description = body.description.slice(0, 500);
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

  // Duplicate file (copies physical blob + DB metadata)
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
      const srcPath = resolveBlobPath(deps.cloudDir, existing.storageName);
      if (!srcPath || !fs.existsSync(srcPath)) {
        res.status(404).json({ ok: false, error: 'Arquivo físico ausente.' });
        return;
      }
      const newId = `clf-${crypto.randomUUID()}`;
      const newStorage = existing.extension ? `${newId}.${existing.extension}` : newId;
      const dstPath = resolveBlobPath(deps.cloudDir, newStorage);
      if (!dstPath) {
        res.status(500).json({ ok: false, error: 'Erro interno ao duplicar.' });
        return;
      }
      await fs.promises.copyFile(srcPath, dstPath);

      const dot = existing.name.lastIndexOf('.');
      const copyName =
        dot > 0
          ? `${existing.name.slice(0, dot)} (cópia)${existing.name.slice(dot)}`
          : `${existing.name} (cópia)`;
      const now = Date.now();
      const dup: CloudFile = {
        ...existing,
        id: newId,
        storageName: newStorage,
        name: sanitizeFileName(copyName, existing.name),
        starred: false,
        trashedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await createFileInDb(dup);
      deps.notifyUserUpdated(userId);
      res.status(201).json({ ok: true, file: dup });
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

  // Bulk actions on files/folders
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
      const allFolders = await listUserFolders(userId);
      const allFiles = await listUserFiles(userId);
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
        for (const did of folderIds) {
          await updateFolderInDb(did, userId, { trashedAt });
        }
      } else if (action === 'move') {
        if (targetFolderId && !allFolders.some((f) => f.id === targetFolderId)) {
          res.status(404).json({ ok: false, error: 'Pasta de destino não encontrada.' });
          return;
        }
        for (const fid of fileIds) {
          await updateFileInDb(fid, userId, { folderId: targetFolderId });
        }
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

  // Empty trash completely for current user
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
      res.json({ ok: true, deletedFiles: trashedFiles.length, deletedFolders: trashedFolders.length });
    } catch (error) {
      console.error('[Cloud] empty trash failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao esvaziar a lixeira.' });
    }
  });

  // Share file with another user (by unique ID USR-... or @handle) OR create revocable public link
  app.post('/api/cloud/shares', async (req: Request, res: Response) => {
    const userId = requireSession(req, res);
    if (!userId) return;
    const body = (req.body || {}) as {
      fileId?: string;
      mode?: 'user' | 'link';
      recipient?: string;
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

      if (body.mode === 'link') {
        const rawToken = crypto.randomBytes(24).toString('hex');
        const share = await createShareInDb({
          id: `cls-${crypto.randomUUID()}`,
          fileId,
          ownerId: userId,
          targetUserId: null,
          rawToken,
          accessLevel: 'download',
        });
        deps.notifyUserUpdated(userId);
        res.status(201).json({
          ok: true,
          share,
          shareUrl: `/api/cloud/public/${rawToken}`,
        });
        return;
      }

      const rawRecipient = String(body.recipient || '').trim().toLowerCase().replace(/^@/, '');
      if (!rawRecipient) {
        res.status(400).json({ ok: false, error: 'Informe o ID único (USR-...) ou @usuário.' });
        return;
      }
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
        fileId,
        ownerId: userId,
        targetUserId: target.id,
        accessLevel: 'download',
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
    } catch (error) {
      console.error('[Cloud] create share failed:', error);
      res.status(500).json({ ok: false, error: 'Não foi possível compartilhar o arquivo.' });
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

  // Public share link download (strictly hashed token lookup + nosniff + safe disposition)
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
      const filePath = resolveBlobPath(deps.cloudDir, found.file.storageName);
      if (!filePath) {
        res.status(404).json({ ok: false, error: 'Arquivo não encontrado.' });
        return;
      }
      streamFileWithRange(req, res, filePath, found.file, req.query.inline !== '1');
    } catch (error) {
      console.error('[Cloud] public link failed:', error);
      res.status(500).json({ ok: false, error: 'Erro ao abrir link compartilhado.' });
    }
  });
}

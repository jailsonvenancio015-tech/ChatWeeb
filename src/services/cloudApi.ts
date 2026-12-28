import type {
  CloudFile,
  CloudFolder,
  CloudOverviewPayload,
  CloudShareRecord,
  CloudUserAccount,
  PublicSharePayload,
  ShareAccessLevel,
  UserPreferences,
} from '../types/cloud';
import { DEFAULT_PREFERENCES, DEFAULT_QUOTA_BYTES } from '../utils/cloudUtils';

const SAVED_ACCOUNTS_META_KEY = 'pappo_nuvem_saved_accounts_v2';

// Session Bearer token kept strictly in JS memory (never persisted to Web Storage)
let memorySessionToken: string | null = null;

export interface SavedAccountMeta {
  id: string;
  appId: string;
  name: string;
  handle: string;
  avatarUrl: string;
  accentColor: string;
  lastUsedAt: number;
}

export function setSessionToken(token: string | null): void {
  memorySessionToken = token;
}

export function getSessionToken(): string | null {
  return memorySessionToken;
}

export function getSavedAccounts(): SavedAccountMeta[] {
  try {
    const raw = localStorage.getItem(SAVED_ACCOUNTS_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAccountMeta(user: CloudUserAccount): void {
  try {
    const existing = getSavedAccounts().filter((a) => a.id !== user.id);
    const next: SavedAccountMeta[] = [
      {
        id: user.id,
        appId: user.appId,
        name: user.name,
        handle: user.handle,
        avatarUrl: user.avatarUrl || '',
        accentColor: user.accentColor || '#2563EB',
        lastUsedAt: Date.now(),
      },
      ...existing,
    ].slice(0, 6);
    localStorage.setItem(SAVED_ACCOUNTS_META_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export function removeSavedAccountMeta(userId: string): void {
  try {
    const next = getSavedAccounts().filter((a) => a.id !== userId);
    localStorage.setItem(SAVED_ACCOUNTS_META_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

function mapServerAccountToCloudUser(account: {
  profile: {
    id: string;
    appId?: string;
    name: string;
    handle: string;
    bio?: string;
    avatarUrl?: string;
    accentColor?: string;
    joinedAt?: number;
  };
  settings?: Record<string, unknown>;
}): CloudUserAccount {
  const rawPrefs =
    account.settings &&
    typeof account.settings.__cloudPrefs === 'object' &&
    account.settings.__cloudPrefs
      ? (account.settings.__cloudPrefs as Partial<UserPreferences>)
      : {};
  const profile = account.profile;
  return {
    id: profile.id,
    appId: profile.appId || `USR-${profile.id.slice(-8).toUpperCase()}`,
    name: profile.name || profile.handle,
    handle: profile.handle,
    bio: profile.bio || '',
    avatarUrl: profile.avatarUrl || '',
    accentColor: rawPrefs.accentColor || profile.accentColor || '#2563EB',
    quotaBytes: DEFAULT_QUOTA_BYTES,
    joinedAt: profile.joinedAt || Date.now(),
    preferences: { ...DEFAULT_PREFERENCES, ...rawPrefs },
    isDemo: false,
  };
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'PappoNuvem',
    ...(extra || {}),
  };
  if (memorySessionToken) {
    headers.Authorization = `Bearer ${memorySessionToken}`;
  }
  return headers;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const hasJsonBody = init?.body && typeof init.body === 'string';
  const headers = buildHeaders(
    hasJsonBody ? { 'Content-Type': 'application/json' } : undefined
  );
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'Erro inesperado no servidor.' }));
  if (!res.ok || data?.ok === false) {
    throw new Error(data?.error || `Falha na solicitação (${res.status}).`);
  }
  return data as T;
}

// --- AUTH & ACCOUNT ---

export async function registerAccount(payload: {
  name: string;
  handle: string;
  password: string;
}): Promise<CloudUserAccount> {
  const data = await apiJson<{ ok: true; token: string; account: Parameters<typeof mapServerAccountToCloudUser>[0] }>(
    '/api/auth/register',
    {
      method: 'POST',
      body: JSON.stringify({
        name: payload.name,
        username: payload.handle,
        password: payload.password,
      }),
    }
  );
  setSessionToken(data.token);
  const user = mapServerAccountToCloudUser(data.account);
  saveAccountMeta(user);
  return user;
}

export async function loginAccount(payload: {
  handle: string;
  password: string;
}): Promise<CloudUserAccount> {
  const data = await apiJson<{ ok: true; token: string; account: Parameters<typeof mapServerAccountToCloudUser>[0] }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({
        username: payload.handle,
        password: payload.password,
      }),
    }
  );
  setSessionToken(data.token);
  const user = mapServerAccountToCloudUser(data.account);
  saveAccountMeta(user);
  return user;
}

export async function enterDemoAccount(): Promise<CloudUserAccount> {
  throw new Error('Crie ou entre na sua conta pessoal para acessar sua nuvem segura.');
}

export async function fetchMe(): Promise<CloudUserAccount | null> {
  try {
    const data = await apiJson<{
      ok: true;
      authenticated?: boolean;
      account?: Parameters<typeof mapServerAccountToCloudUser>[0];
    }>('/api/auth/session');
    if (!data.authenticated || !data.account) {
      setSessionToken(null);
      return null;
    }
    const user = mapServerAccountToCloudUser(data.account);
    saveAccountMeta(user);
    return user;
  } catch {
    setSessionToken(null);
    return null;
  }
}

export async function logoutAccount(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(),
    });
  } finally {
    setSessionToken(null);
    blobCache.clear();
    inFlightBlobs.clear();
  }
}

export interface AccountSessionsInfo {
  activeCount: number;
  currentStartedAt: number;
  oldestStartedAt: number;
}

export async function changeAccountPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await apiJson<{ ok: true }>('/api/auth/password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function fetchAccountSessions(): Promise<AccountSessionsInfo> {
  const data = await apiJson<{
    ok: true;
    activeCount: number;
    currentStartedAt: number;
    oldestStartedAt: number;
  }>('/api/account/sessions');
  return {
    activeCount: data.activeCount,
    currentStartedAt: data.currentStartedAt,
    oldestStartedAt: data.oldestStartedAt,
  };
}

export async function revokeOtherSessions(): Promise<{ revokedCount: number; activeCount: number }> {
  const data = await apiJson<{ ok: true; revokedCount: number; activeCount: number }>(
    '/api/account/sessions/revoke-others',
    { method: 'POST' }
  );
  return { revokedCount: data.revokedCount, activeCount: data.activeCount };
}

export async function updateProfile(payload: {
  name?: string;
  bio?: string;
  avatarUrl?: string;
  accentColor?: string;
}): Promise<CloudUserAccount> {
  const data = await apiJson<{ ok: true; account: Parameters<typeof mapServerAccountToCloudUser>[0] }>(
    '/api/account/profile',
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  const user = mapServerAccountToCloudUser(data.account);
  saveAccountMeta(user);
  return user;
}

export async function updatePreferences(
  patch: Partial<UserPreferences>
): Promise<CloudUserAccount> {
  const data = await apiJson<{ ok: true; account: Parameters<typeof mapServerAccountToCloudUser>[0] }>(
    '/api/account/preferences',
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
  const user = mapServerAccountToCloudUser(data.account);
  saveAccountMeta(user);
  return user;
}

// --- OVERVIEW & FOLDERS ---

export async function fetchOverview(): Promise<CloudOverviewPayload> {
  return apiJson<CloudOverviewPayload>('/api/cloud/overview');
}

export async function createFolder(payload: {
  name: string;
  parentId?: string | null;
  color?: string;
  iconName?: string;
  iconColor?: string;
  description?: string;
}): Promise<CloudFolder> {
  const data = await apiJson<{ ok: true; folder: CloudFolder }>('/api/cloud/folders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.folder;
}

export async function updateFolder(
  id: string,
  payload: Partial<{
    name: string;
    parentId: string | null;
    color: string;
    iconName: string;
    iconColor: string;
    description: string;
    starred: boolean;
    trashed: boolean;
  }>
): Promise<CloudFolder> {
  const data = await apiJson<{ ok: true; folder: CloudFolder }>(
    `/api/cloud/folders/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return data.folder;
}

export async function deleteFolderPermanent(id: string) {
  return apiJson(`/api/cloud/folders/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function ensureFolderPath(
  baseFolderId: string | null,
  segments: string[]
): Promise<{ folderId: string | null; createdFolders: CloudFolder[] }> {
  const data = await apiJson<{
    ok: true;
    folderId: string | null;
    createdFolders: CloudFolder[];
  }>('/api/cloud/folders/ensure-path', {
    method: 'POST',
    body: JSON.stringify({ baseFolderId: baseFolderId || 'root', segments }),
  });
  return {
    folderId: data.folderId,
    createdFolders: data.createdFolders || [],
  };
}

export async function downloadFolderAsZip(
  folderId: string | null,
  folderName: string
): Promise<void> {
  const targetId = folderId || 'root';
  const data = await apiJson<{ ok: true; ticket: string; downloadUrl: string }>(
    `/api/cloud/folders/${encodeURIComponent(targetId)}/zip-ticket`,
    { method: 'POST' }
  );
  const a = document.createElement('a');
  a.href = data.downloadUrl;
  a.download = `${folderName || 'Pappo-Nuvem-Completo'}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// --- FILES (direct binary upload + resumable chunked upload for heavy files!) ---

const CHUNKED_UPLOAD_THRESHOLD = 4 * 1024 * 1024;
const DEFAULT_UPLOAD_CHUNK_SIZE = 1024 * 1024;

export interface UploadCloudOptions {
  signal?: AbortSignal;
  description?: string;
  tags?: string[];
}

function uploadChunkWithRetry(
  uploadId: string,
  index: number,
  chunk: Blob,
  signal?: AbortSignal,
  onChunkProgress?: (loaded: number) => void
): Promise<void> {
  const maxAttempts = 3;
  const sendOnce = (attempt: number): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Envio cancelado.', 'AbortError'));
        return;
      }
      const xhr = new XMLHttpRequest();
      const onAbort = () => xhr.abort();
      signal?.addEventListener('abort', onAbort, { once: true });

      xhr.open(
        'PUT',
        `/api/cloud/uploads/${encodeURIComponent(uploadId)}/chunk/${index}`
      );
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'PappoNuvem');
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      if (memorySessionToken) {
        xhr.setRequestHeader('Authorization', `Bearer ${memorySessionToken}`);
      }

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onChunkProgress) {
          onChunkProgress(ev.loaded);
        }
      };

      const cleanup = () => signal?.removeEventListener('abort', onAbort);

      xhr.onload = () => {
        cleanup();
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else {
          let errMsg = `Erro no bloco ${index + 1} (${xhr.status}).`;
          try {
            const parsed = JSON.parse(xhr.responseText || '{}');
            if (parsed.error) errMsg = parsed.error;
          } catch {
            // ignore
          }
          if (attempt < maxAttempts && xhr.status >= 500) {
            setTimeout(
              () => sendOnce(attempt + 1).then(resolve, reject),
              500 * attempt
            );
          } else {
            reject(new Error(errMsg));
          }
        }
      };

      xhr.onerror = () => {
        cleanup();
        if (attempt < maxAttempts && !signal?.aborted) {
          setTimeout(
            () => sendOnce(attempt + 1).then(resolve, reject),
            600 * attempt
          );
        } else {
          reject(new Error('Falha de rede durante o envio do bloco.'));
        }
      };

      xhr.onabort = () => {
        cleanup();
        reject(new DOMException('Envio cancelado.', 'AbortError'));
      };

      xhr.send(chunk);
    });

  return sendOnce(1);
}

export async function uploadCloudFile(
  file: File,
  folderId: string | null,
  onProgress?: (pct: number, detail?: string) => void,
  options?: UploadCloudOptions
): Promise<CloudFile> {
  const signal = options?.signal;

  if (file.size <= CHUNKED_UPLOAD_THRESHOLD) {
    return new Promise<CloudFile>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Envio cancelado.', 'AbortError'));
        return;
      }
      const xhr = new XMLHttpRequest();
      const onAbort = () => xhr.abort();
      signal?.addEventListener('abort', onAbort, { once: true });

      xhr.open('POST', '/api/cloud/upload');
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'PappoNuvem');
      if (memorySessionToken) {
        xhr.setRequestHeader('Authorization', `Bearer ${memorySessionToken}`);
      }
      xhr.setRequestHeader('x-file-name', encodeURIComponent(file.name || 'arquivo'));
      xhr.setRequestHeader('x-file-type', file.type || 'application/octet-stream');
      xhr.setRequestHeader('x-folder-id', folderId || 'root');

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          const pct = Math.min(95, Math.round((ev.loaded / ev.total) * 95));
          onProgress(pct, 'Enviando e verificando...');
        }
      };
      const cleanup = () => signal?.removeEventListener('abort', onAbort);
      xhr.onload = () => {
        cleanup();
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300 && parsed.ok && parsed.file) {
            onProgress?.(100, 'Preservado');
            resolve(parsed.file as CloudFile);
          } else {
            reject(new Error(parsed.error || `Erro no envio (${xhr.status}).`));
          }
        } catch {
          reject(new Error('Resposta inválida ao enviar arquivo.'));
        }
      };
      xhr.onerror = () => {
        cleanup();
        reject(new Error('Falha de rede durante o envio.'));
      };
      xhr.onabort = () => {
        cleanup();
        reject(new DOMException('Envio cancelado.', 'AbortError'));
      };
      xhr.send(file);
    });
  }

  // Resumable chunked upload for heavy videos, long audios, and large photos
  const initData = await apiJson<{
    ok: true;
    uploadId: string;
    chunkSizeBytes: number;
    totalChunks: number;
  }>('/api/cloud/uploads/init', {
    method: 'POST',
    signal,
    body: JSON.stringify({
      fileName: file.name || 'arquivo',
      mimeType: file.type || 'application/octet-stream',
      totalSizeBytes: file.size,
      chunkSizeBytes: DEFAULT_UPLOAD_CHUNK_SIZE,
      folderId: folderId || 'root',
      description: options?.description || '',
      tags: options?.tags || [],
    }),
  });

  const { uploadId, chunkSizeBytes, totalChunks } = initData;
  const startedAt = Date.now();
  let completedBytes = 0;

  try {
    for (let index = 0; index < totalChunks; index++) {
      if (signal?.aborted) {
        throw new DOMException('Envio cancelado.', 'AbortError');
      }
      const start = index * chunkSizeBytes;
      const end = Math.min(file.size, start + chunkSizeBytes);
      const slice = file.slice(start, end);

      await uploadChunkWithRetry(uploadId, index, slice, signal, (loaded) => {
        if (!onProgress) return;
        const sent = completedBytes + loaded;
        const pct = Math.min(96, Math.round((sent / file.size) * 96));
        const elapsedSec = Math.max(0.25, (Date.now() - startedAt) / 1000);
        const speedMb = sent / (1024 * 1024) / elapsedSec;
        onProgress(
          pct,
          `Bloco ${index + 1}/${totalChunks} · ${speedMb.toFixed(1).replace('.', ',')} MB/s`
        );
      });

      completedBytes += slice.size;
      if (onProgress) {
        const pct = Math.min(96, Math.round((completedBytes / file.size) * 96));
        const elapsedSec = Math.max(0.25, (Date.now() - startedAt) / 1000);
        const speedMb = completedBytes / (1024 * 1024) / elapsedSec;
        onProgress(
          pct,
          `Bloco ${index + 1}/${totalChunks} · ${speedMb.toFixed(1).replace('.', ',')} MB/s`
        );
      }
    }

    onProgress?.(98, 'Finalizando e verificando integridade...');
    const done = await apiJson<{ ok: true; file: CloudFile }>(
      `/api/cloud/uploads/${encodeURIComponent(uploadId)}/complete`,
      { method: 'POST', signal }
    );
    onProgress?.(100, 'Preservado');
    return done.file;
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      void fetch(`/api/cloud/uploads/${encodeURIComponent(uploadId)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: buildHeaders(),
      }).catch(() => {});
    }
    throw err;
  }
}

export async function createNote(payload: {
  title: string;
  format: 'md' | 'txt';
  content: string;
  folderId: string | null;
  description?: string;
  tags?: string[];
  starred?: boolean;
}) {
  const data = await apiJson<{ ok: true; file: CloudFile }>('/api/cloud/notes', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.file;
}

export async function updateFileContent(id: string, content: string) {
  const data = await apiJson<{ ok: true; file: CloudFile }>(
    `/api/cloud/files/${encodeURIComponent(id)}/content`,
    {
      method: 'PUT',
      body: JSON.stringify({ content }),
    }
  );
  invalidateFileBlobCache(id);
  return data.file;
}

export async function updateFileMeta(
  id: string,
  payload: Partial<{
    name: string;
    description: string;
    tags: string[];
    starred: boolean;
    folderId: string | null;
    trashed: boolean;
  }>
) {
  const data = await apiJson<{ ok: true; file: CloudFile }>(
    `/api/cloud/files/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return data.file;
}

export async function duplicateFile(id: string) {
  const data = await apiJson<{ ok: true; file: CloudFile }>(
    `/api/cloud/files/${encodeURIComponent(id)}/duplicate`,
    { method: 'POST' }
  );
  return data.file;
}

export async function deleteFilePermanent(id: string) {
  invalidateFileBlobCache(id);
  return apiJson(`/api/cloud/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function emptyTrash() {
  blobCache.clear();
  return apiJson<{ ok: true; deletedFiles: number }>('/api/cloud/trash/empty', { method: 'POST' });
}

export async function runBulkAction(payload: {
  action: 'trash' | 'restore' | 'star' | 'unstar' | 'move' | 'delete';
  fileIds: string[];
  folderIds: string[];
  targetFolderId?: string | null;
}) {
  return apiJson('/api/cloud/bulk', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface FileIntegrityInfo {
  verified: boolean;
  version: string;
  codec: 'b64' | 'gz64' | 'raw';
  checksumFnv1a: string;
  sha256: string;
  originalSize: number;
  encodedLength: number;
  chunkCount: number;
  compressionRatio: number;
  packetPreviewHeader: string;
  storedInCloudSql?: boolean;
}

export async function fetchFileIntegrity(id: string): Promise<FileIntegrityInfo> {
  const data = await apiJson<{ ok: true; integrity: FileIntegrityInfo }>(
    `/api/cloud/files/${encodeURIComponent(id)}/integrity`
  );
  return data.integrity;
}

const MAX_BLOB_CACHE = 24;
const blobCache = new Map<string, Blob>();
const inFlightBlobs = new Map<string, Promise<Blob>>();

export function invalidateFileBlobCache(id: string): void {
  blobCache.delete(id);
  inFlightBlobs.delete(id);
}

function storeCachedBlob(id: string, blob: Blob): void {
  if (blob.size > 8 * 1024 * 1024) return;
  if (blobCache.has(id)) {
    blobCache.delete(id);
  } else if (blobCache.size >= MAX_BLOB_CACHE) {
    const oldestKey = blobCache.keys().next().value;
    if (oldestKey) blobCache.delete(oldestKey);
  }
  blobCache.set(id, blob);
}

export async function fetchFileTicketUrl(
  fileId: string
): Promise<{ ticket: string; previewUrl: string; downloadUrl: string }> {
  const data = await apiJson<{
    ok: true;
    ticket: string;
    previewUrl: string;
    downloadUrl: string;
  }>(`/api/cloud/files/${encodeURIComponent(fileId)}/ticket`, {
    method: 'POST',
  });
  return {
    ticket: data.ticket,
    previewUrl: data.previewUrl,
    downloadUrl: data.downloadUrl,
  };
}

export async function fetchFileBlob(id: string, download = false): Promise<Blob> {
  if (!download) {
    const cached = blobCache.get(id);
    if (cached) {
      blobCache.delete(id);
      blobCache.set(id, cached);
      return cached;
    }
    const pending = inFlightBlobs.get(id);
    if (pending) return pending;
  }
  const req = (async () => {
    const res = await fetch(
      `/api/cloud/files/${encodeURIComponent(id)}/raw${download ? '?download=1' : ''}`,
      {
        credentials: 'include',
        headers: buildHeaders(),
      }
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Não foi possível abrir o arquivo.' }));
      throw new Error(err.error || 'Não foi possível abrir o arquivo.');
    }
    const blob = await res.blob();
    if (!download) {
      storeCachedBlob(id, blob);
    }
    return blob;
  })();
  if (!download) {
    inFlightBlobs.set(id, req);
    req.finally(() => inFlightBlobs.delete(id));
  }
  return req;
}

export function prefetchFileBlob(id: string): void {
  if (blobCache.has(id) || inFlightBlobs.has(id)) return;
  void fetchFileBlob(id, false).catch(() => {});
}

export async function downloadOwnerFile(file: CloudFile): Promise<void> {
  // Use signed ticket URL so the browser streams large files directly to disk with zero RAM spike
  try {
    const { downloadUrl } = await fetchFileTicketUrl(file.id);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  } catch {
    const blob = await fetchFileBlob(file.id, true);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

// --- SHARES (link AND direct user USR-... ID!) ---

export async function createShareLink(payload: {
  fileId: string;
  label: string;
  recipientHint?: string;
  allowedRecipients?: string[];
  accessLevel: ShareAccessLevel;
  stylePreset?: 'minimal' | 'card' | 'immersive';
  accentColor?: string;
  welcomeMessage?: string;
  requireVisitorName?: boolean;
  expiresInHours?: number;
  expiresAt?: number | null;
  maxViews?: number | null;
  mode?: 'user' | 'link';
  recipient?: string;
}) {
  const data = await apiJson<{ ok: true; share: CloudShareRecord }>('/api/cloud/shares', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.share;
}

export async function updateShareLink(
  id: string,
  payload: Partial<{
    accessLevel: ShareAccessLevel;
    stylePreset: 'minimal' | 'card' | 'immersive';
    accentColor: string;
    welcomeMessage: string;
    requireVisitorName: boolean;
    active: boolean;
    label: string;
    recipientHint: string;
    allowedRecipients: string[];
    expiresInHours: number;
    expiresAt: number | null;
    maxViews: number | null;
  }>
) {
  const data = await apiJson<{ ok: true; share: CloudShareRecord }>(
    `/api/cloud/shares/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return data.share;
}

export async function deleteShareLink(id: string) {
  return apiJson(`/api/cloud/shares/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// --- PUBLIC SHARE ---

export async function fetchPublicShare(token: string): Promise<PublicSharePayload> {
  const res = await fetch(`/api/public/share/${encodeURIComponent(token)}`);
  const data = await res.json().catch(() => ({ ok: false, error: 'Erro ao carregar link.' }));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || 'Link indisponível.');
  }
  return data as PublicSharePayload;
}

export async function logPublicShareAccess(
  token: string,
  payload: { viewerName: string; viewerEmail?: string; action: 'view' | 'download' }
) {
  const res = await fetch(`/api/public/share/${encodeURIComponent(token)}/access`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({ ok: false }));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || 'Acesso negado.');
  }
  return data as { ok: true; logId: string; accessedAt: number; grantToken?: string };
}

export async function fetchPublicShareBlob(
  token: string,
  download = false,
  grantToken?: string
): Promise<Blob> {
  const params = new URLSearchParams();
  if (download) params.set('download', '1');
  if (grantToken) params.set('grant', grantToken);
  const qs = params.toString();
  const res = await fetch(
    `/api/public/share/${encodeURIComponent(token)}/file${qs ? `?${qs}` : ''}`
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Não foi possível carregar o arquivo.' }));
    throw new Error(err.error || 'Não foi possível carregar o arquivo.');
  }
  return res.blob();
}

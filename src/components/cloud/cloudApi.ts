import type {
  CloudFile,
  CloudFolder,
  CloudOverviewPayload,
  CloudShareRecord,
  CloudUserAccount,
} from '../../types/cloud';

const TOKEN_STORAGE_KEY = 'pappo-cloud-token';
const SAVED_ACCOUNTS_KEY = 'pappo-cloud-saved-accounts';

export interface SavedCloudAccountEntry {
  id: string;
  appId: string;
  name: string;
  handle: string;
  token: string;
  avatarUrl?: string;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem('pulso-auth-token');
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getSavedAccounts(): SavedCloudAccountEntry[] {
  try {
    const raw = localStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function rememberSavedAccount(entry: SavedCloudAccountEntry): void {
  try {
    const prev = getSavedAccounts().filter((a) => a.id !== entry.id);
    const next = [entry, ...prev].slice(0, 6);
    localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function removeSavedAccount(userId: string): void {
  try {
    const next = getSavedAccounts().filter((a) => a.id !== userId);
    localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

async function apiJson<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Erro ao comunicar com o servidor.');
  }
  return data;
}

export async function fetchAuthMe(token: string): Promise<CloudUserAccount> {
  const res = await fetch('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    account?: { profile: CloudUserAccount };
  };
  if (!res.ok || !data.ok || !data.account?.profile) {
    throw new Error(data.error || 'Sessão expirada.');
  }
  return data.account.profile;
}

export async function loginAccount(username: string, password: string): Promise<{
  token: string;
  profile: CloudUserAccount;
}> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    token?: string;
    account?: { profile: CloudUserAccount };
  };
  if (!res.ok || !data.ok || !data.token || !data.account?.profile) {
    throw new Error(data.error || 'Usuário ou senha inválidos.');
  }
  return { token: data.token, profile: data.account.profile };
}

export async function registerAccount(params: {
  name: string;
  username: string;
  password: string;
}): Promise<{ token: string; profile: CloudUserAccount }> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: params.name,
      username: params.username,
      password: params.password,
      bio: 'Espaço pessoal Pappo Nuvem (2 TB).',
      accentColor: '#2563eb',
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    token?: string;
    account?: { profile: CloudUserAccount };
  };
  if (!res.ok || !data.ok || !data.token || !data.account?.profile) {
    throw new Error(data.error || 'Não foi possível criar a conta.');
  }
  return { token: data.token, profile: data.account.profile };
}

export async function updateAccountProfile(
  token: string,
  profilePatch: Partial<Pick<CloudUserAccount, 'name' | 'bio' | 'handle'>>
): Promise<CloudUserAccount> {
  const data = await apiJson<{ ok: boolean; account: { profile: CloudUserAccount } }>(
    '/api/auth/account',
    token,
    { method: 'PUT', body: JSON.stringify({ profile: profilePatch }) }
  );
  return data.account.profile;
}

export async function changeAccountPassword(
  token: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await apiJson<{ ok: boolean }>('/api/auth/password', token, {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function fetchCloudOverview(token: string): Promise<CloudOverviewPayload> {
  return apiJson<CloudOverviewPayload>('/api/cloud/overview', token);
}

export async function createCloudFolder(
  token: string,
  params: { name: string; parentId: string | null; color?: string }
): Promise<CloudFolder> {
  const data = await apiJson<{ ok: boolean; folder: CloudFolder }>('/api/cloud/folders', token, {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return data.folder;
}

export async function updateCloudFolder(
  token: string,
  folderId: string,
  patch: {
    name?: string;
    parentId?: string | null;
    color?: string;
    starred?: boolean;
    trashed?: boolean;
  }
): Promise<CloudFolder> {
  const data = await apiJson<{ ok: boolean; folder: CloudFolder }>(
    `/api/cloud/folders/${encodeURIComponent(folderId)}`,
    token,
    { method: 'PATCH', body: JSON.stringify(patch) }
  );
  return data.folder;
}

export async function deleteCloudFolderPermanent(token: string, folderId: string): Promise<void> {
  await apiJson<{ ok: boolean }>(`/api/cloud/folders/${encodeURIComponent(folderId)}`, token, {
    method: 'DELETE',
  });
}

export async function createCloudNote(
  token: string,
  params: { name: string; content: string; extension: 'txt' | 'md' | 'json' | 'csv'; folderId: string | null; description?: string }
): Promise<CloudFile> {
  const data = await apiJson<{ ok: boolean; file: CloudFile }>('/api/cloud/notes', token, {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return data.file;
}

export async function updateCloudFileContent(
  token: string,
  fileId: string,
  content: string
): Promise<CloudFile> {
  const data = await apiJson<{ ok: boolean; file: CloudFile }>(
    `/api/cloud/files/${encodeURIComponent(fileId)}/content`,
    token,
    { method: 'PUT', body: JSON.stringify({ content }) }
  );
  return data.file;
}

export async function updateCloudFile(
  token: string,
  fileId: string,
  patch: {
    name?: string;
    folderId?: string | null;
    description?: string;
    starred?: boolean;
    trashed?: boolean;
  }
): Promise<CloudFile> {
  const data = await apiJson<{ ok: boolean; file: CloudFile }>(
    `/api/cloud/files/${encodeURIComponent(fileId)}`,
    token,
    { method: 'PATCH', body: JSON.stringify(patch) }
  );
  return data.file;
}

export async function duplicateCloudFile(token: string, fileId: string): Promise<CloudFile> {
  const data = await apiJson<{ ok: boolean; file: CloudFile }>(
    `/api/cloud/files/${encodeURIComponent(fileId)}/duplicate`,
    token,
    { method: 'POST' }
  );
  return data.file;
}

export async function deleteCloudFilePermanent(token: string, fileId: string): Promise<void> {
  await apiJson<{ ok: boolean }>(`/api/cloud/files/${encodeURIComponent(fileId)}`, token, {
    method: 'DELETE',
  });
}

export async function runBulkCloudAction(
  token: string,
  params: {
    action: 'star' | 'unstar' | 'move' | 'trash' | 'restore' | 'delete';
    fileIds: string[];
    folderIds: string[];
    targetFolderId?: string | null;
  }
): Promise<void> {
  await apiJson<{ ok: boolean }>('/api/cloud/bulk', token, {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function emptyCloudTrash(token: string): Promise<void> {
  await apiJson<{ ok: boolean }>('/api/cloud/trash/empty', token, { method: 'POST' });
}

export async function getCloudFileTicket(
  token: string,
  fileId: string
): Promise<{ previewUrl: string; downloadUrl: string }> {
  return apiJson<{ ok: boolean; previewUrl: string; downloadUrl: string }>(
    `/api/cloud/files/${encodeURIComponent(fileId)}/ticket`,
    token,
    { method: 'POST' }
  );
}

export async function createCloudShare(
  token: string,
  params: { fileId: string; mode: 'user' | 'link'; recipient?: string }
): Promise<{ share: CloudShareRecord; shareUrl?: string }> {
  return apiJson<{ ok: boolean; share: CloudShareRecord; shareUrl?: string }>(
    '/api/cloud/shares',
    token,
    { method: 'POST', body: JSON.stringify(params) }
  );
}

export async function revokeCloudShare(token: string, shareId: string): Promise<void> {
  await apiJson<{ ok: boolean }>(`/api/cloud/shares/${encodeURIComponent(shareId)}`, token, {
    method: 'DELETE',
  });
}

export function uploadFileWithProgress(params: {
  token: string;
  file: File;
  folderId: string | null;
  onProgress?: (percent: number) => void;
}): Promise<CloudFile> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/cloud/upload');
    xhr.setRequestHeader('Authorization', `Bearer ${params.token}`);
    // Send raw binary as octet-stream so express.json() never intercepts .json uploads
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(params.file.name || 'arquivo'));
    xhr.setRequestHeader('X-File-Type', params.file.type || 'application/octet-stream');
    if (params.folderId) {
      xhr.setRequestHeader('X-Folder-Id', params.folderId);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && params.onProgress) {
        params.onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}') as {
          ok?: boolean;
          error?: string;
          file?: CloudFile;
        };
        if (xhr.status >= 200 && xhr.status < 300 && data.ok && data.file) {
          resolve(data.file);
        } else {
          reject(new Error(data.error || 'Falha ao enviar arquivo.'));
        }
      } catch {
        reject(new Error('Resposta inválida ao enviar arquivo.'));
      }
    };
    xhr.onerror = () => reject(new Error('Erro de conexão durante o envio.'));
    xhr.send(params.file);
  });
}

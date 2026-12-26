import type {
  AccountSettings,
  ChatMessage,
  FollowRelation,
  GroupConfig,
  HighlightCollection,
  NotificationItem,
  SocialPost,
  StickerItem,
  StoryItem,
  UnreadRoomInfo,
  UserProfile,
} from '../types/app';
import { MAX_ACCOUNTS_PER_DEVICE } from './meshProtocol';
import type { PappoBubbleStyleConfig, PappoWallpaperConfig } from './pappoTools';

export interface PappoVisualsState {
  wallpapers: Record<string, PappoWallpaperConfig>;
  bubbleStyles: Record<string, PappoBubbleStyleConfig>;
  updatedAt: number;
}

export interface LocalAppSnapshot {
  currentUser: UserProfile;
  authToken?: string;
  settings: AccountSettings;
  activeRoomCode: string | null;
  groups: Record<string, GroupConfig>;
  messagesByRoom: Record<string, ChatMessage[]>;
  profiles: Record<string, UserProfile>;
  posts: SocialPost[];
  stories: StoryItem[];
  highlights: HighlightCollection[];
  followRelations: FollowRelation[];
  notifications?: NotificationItem[];
  stickers: StickerItem[];
  likedPostIds: string[];
  unreadByRoom: Record<string, UnreadRoomInfo>;
  updatedAt: number;
}

export interface DeviceVault {
  activeAccountId: string;
  accounts: Record<string, LocalAppSnapshot>;
  updatedAt: number;
}

const DB_NAME = 'pulso_device_db';
const DB_VERSION = 3;
const STORE_NAME = 'app_state';
const STORE_MEDIA_BLOBS = 'media_blobs';
const STATE_KEY = 'primary_snapshot';
const VAULT_KEY = 'device_vault_v2';
const PAPPO_VISUALS_KEY = 'pappo_visuals_v1';
const LS_FALLBACK_KEY = 'pulso_device_snapshot_v1';
const LS_VAULT_KEY = 'pulso_device_vault_v2';
const LS_VISUALS_WALLPAPERS_KEY = 'pappo-wallpapers';
const LS_VISUALS_BUBBLES_KEY = 'pappo-bubble-styles';
const MAX_LS_MIRROR_CHARS = 350_000;
const MAX_LS_VISUALS_CHARS = 300_000;

export interface StoredMediaBlobRecord {
  url: string;
  blob: Blob;
  mimeType: string;
  fileName: string;
  size: number;
  savedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('IndexedDB open timeout'));
      }
    }, 2500);
    const finishResolve = (db: IDBDatabase) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(db);
    };
    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA_BLOBS)) {
          db.createObjectStore(STORE_MEDIA_BLOBS, { keyPath: 'url' });
        }
      };
      req.onsuccess = () => finishResolve(req.result);
      req.onerror = () => finishReject(req.error);
      req.onblocked = () => finishReject(new Error('IndexedDB blocked'));
    } catch (err) {
      finishReject(err);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbPut<T>(key: string, val: T): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(val, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback handled by localStorage mirror
  }
}

async function idbDelete(key: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function loadDeviceVault(): Promise<DeviceVault | null> {
  const fromIdb = await idbGet<DeviceVault>(VAULT_KEY);
  if (fromIdb && fromIdb.accounts && Object.keys(fromIdb.accounts).length > 0) {
    return fromIdb;
  }

  try {
    const rawVault = localStorage.getItem(LS_VAULT_KEY);
    if (rawVault) {
      const parsed = JSON.parse(rawVault) as DeviceVault;
      if (parsed && parsed.accounts && Object.keys(parsed.accounts).length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }

  // Legacy migration from single-account snapshot
  const legacy = await loadLocalSnapshot();
  if (legacy) {
    const migrated: DeviceVault = {
      activeAccountId: legacy.currentUser.id,
      accounts: { [legacy.currentUser.id]: legacy },
      updatedAt: Date.now(),
    };
    return migrated;
  }

  return null;
}

export async function saveDeviceVault(vault: DeviceVault): Promise<void> {
  const keys = Object.keys(vault.accounts).slice(0, MAX_ACCOUNTS_PER_DEVICE);
  const trimmedAccounts: Record<string, LocalAppSnapshot> = {};
  for (const k of keys) {
    trimmedAccounts[k] = vault.accounts[k];
  }
  const payload: DeviceVault = {
    activeAccountId: trimmedAccounts[vault.activeAccountId]
      ? vault.activeAccountId
      : keys[0],
    accounts: trimmedAccounts,
    updatedAt: Date.now(),
  };

  await idbPut(VAULT_KEY, payload);

  try {
    const serialized = JSON.stringify(payload);
    if (serialized.length <= MAX_LS_MIRROR_CHARS) {
      localStorage.setItem(LS_VAULT_KEY, serialized);
    } else {
      // Remove stale smaller mirror so IndexedDB always wins cleanly on reload
      localStorage.removeItem(LS_VAULT_KEY);
    }
  } catch {
    // Ignore localStorage quota limits when media is large; IndexedDB has full data
  }
}

export function flushDeviceVaultNow(vault: DeviceVault): void {
  const keys = Object.keys(vault.accounts)
    .filter((k) => k !== 'user-draft')
    .slice(0, MAX_ACCOUNTS_PER_DEVICE);
  if (keys.length === 0) return;
  const trimmedAccounts: Record<string, LocalAppSnapshot> = {};
  for (const k of keys) {
    trimmedAccounts[k] = vault.accounts[k];
  }
  const payload: DeviceVault = {
    activeAccountId: trimmedAccounts[vault.activeAccountId]
      ? vault.activeAccountId
      : keys[0],
    accounts: trimmedAccounts,
    updatedAt: Date.now(),
  };

  try {
    const serialized = JSON.stringify(payload);
    if (serialized.length <= MAX_LS_MIRROR_CHARS) {
      localStorage.setItem(LS_VAULT_KEY, serialized);
    } else {
      localStorage.removeItem(LS_VAULT_KEY);
    }
  } catch {
    // Ignore quota limits; IndexedDB mirror runs right below
  }
  void idbPut(VAULT_KEY, payload);
}

export async function loadPappoVisuals(): Promise<PappoVisualsState | null> {
  const fromIdb = await idbGet<PappoVisualsState>(PAPPO_VISUALS_KEY);
  if (fromIdb && typeof fromIdb === 'object') {
    return {
      wallpapers:
        fromIdb.wallpapers && typeof fromIdb.wallpapers === 'object' ? fromIdb.wallpapers : {},
      bubbleStyles:
        fromIdb.bubbleStyles && typeof fromIdb.bubbleStyles === 'object'
          ? fromIdb.bubbleStyles
          : {},
      updatedAt: typeof fromIdb.updatedAt === 'number' ? fromIdb.updatedAt : Date.now(),
    };
  }
  return null;
}

function mirrorVisualsToLocalStorage(payload: PappoVisualsState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const wpJson = JSON.stringify(payload.wallpapers);
    if (wpJson.length <= MAX_LS_VISUALS_CHARS) {
      localStorage.setItem(LS_VISUALS_WALLPAPERS_KEY, wpJson);
    } else {
      // Drop stale small copy so reload never flashes/reverts to an older wallpaper
      localStorage.removeItem(LS_VISUALS_WALLPAPERS_KEY);
    }
    const bsJson = JSON.stringify(payload.bubbleStyles);
    if (bsJson.length <= MAX_LS_VISUALS_CHARS) {
      localStorage.setItem(LS_VISUALS_BUBBLES_KEY, bsJson);
    } else {
      localStorage.removeItem(LS_VISUALS_BUBBLES_KEY);
    }
  } catch {
    // Quota reached; IndexedDB holds authoritative visuals
  }
}

export async function savePappoVisuals(
  wallpapers: Record<string, PappoWallpaperConfig>,
  bubbleStyles: Record<string, PappoBubbleStyleConfig>
): Promise<void> {
  const payload: PappoVisualsState = {
    wallpapers: wallpapers || {},
    bubbleStyles: bubbleStyles || {},
    updatedAt: Date.now(),
  };
  await idbPut(PAPPO_VISUALS_KEY, payload);
  mirrorVisualsToLocalStorage(payload);
}

export function flushPappoVisualsNow(
  wallpapers: Record<string, PappoWallpaperConfig>,
  bubbleStyles: Record<string, PappoBubbleStyleConfig>
): void {
  const payload: PappoVisualsState = {
    wallpapers: wallpapers || {},
    bubbleStyles: bubbleStyles || {},
    updatedAt: Date.now(),
  };
  mirrorVisualsToLocalStorage(payload);
  void idbPut(PAPPO_VISUALS_KEY, payload);
}

export async function loadLocalSnapshot(): Promise<LocalAppSnapshot | null> {
  const fromIdb = await idbGet<LocalAppSnapshot>(STATE_KEY);
  if (fromIdb) return fromIdb;
  return loadFromLocalStorage();
}

export async function saveLocalSnapshot(snapshot: LocalAppSnapshot): Promise<void> {
  const payload: LocalAppSnapshot = {
    ...snapshot,
    updatedAt: Date.now(),
  };
  await idbPut(STATE_KEY, payload);
  try {
    const serialized = JSON.stringify(payload);
    if (serialized.length <= MAX_LS_MIRROR_CHARS) {
      localStorage.setItem(LS_FALLBACK_KEY, serialized);
    } else {
      localStorage.removeItem(LS_FALLBACK_KEY);
    }
  } catch {
    // ignore
  }
}

function loadFromLocalStorage(): LocalAppSnapshot | null {
  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as LocalAppSnapshot;
  } catch {
    return null;
  }
}

export async function clearLocalSnapshot(): Promise<void> {
  try {
    localStorage.removeItem(LS_FALLBACK_KEY);
    localStorage.removeItem(LS_VAULT_KEY);
  } catch {
    // ignore
  }
  await idbDelete(STATE_KEY);
  await idbDelete(VAULT_KEY);
}

export async function saveMediaBlob(
  url: string,
  blob: Blob,
  mimeType = blob.type || 'application/octet-stream',
  fileName = 'media'
): Promise<void> {
  if (!url || !blob || blob.size === 0) return;
  try {
    const db = await openDatabase();
    const record: StoredMediaBlobRecord = {
      url,
      blob,
      mimeType,
      fileName,
      size: blob.size,
      savedAt: Date.now(),
    };
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_MEDIA_BLOBS, 'readwrite');
      const store = tx.objectStore(STORE_MEDIA_BLOBS);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // Ignore IndexedDB quota errors silently
  }
}

export async function getMediaBlob(url: string): Promise<StoredMediaBlobRecord | null> {
  if (!url) return null;
  try {
    const db = await openDatabase();
    return await new Promise<StoredMediaBlobRecord | null>((resolve) => {
      const tx = db.transaction(STORE_MEDIA_BLOBS, 'readonly');
      const store = tx.objectStore(STORE_MEDIA_BLOBS);
      const req = store.get(url);
      req.onsuccess = () => resolve((req.result as StoredMediaBlobRecord) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function getMediaBlobStats(): Promise<{ count: number; totalBytes: number }> {
  try {
    const db = await openDatabase();
    return await new Promise<{ count: number; totalBytes: number }>((resolve) => {
      const tx = db.transaction(STORE_MEDIA_BLOBS, 'readonly');
      const store = tx.objectStore(STORE_MEDIA_BLOBS);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredMediaBlobRecord[]) || [];
        const totalBytes = rows.reduce((acc, r) => acc + (r?.size || 0), 0);
        resolve({ count: rows.length, totalBytes });
      };
      req.onerror = () => resolve({ count: 0, totalBytes: 0 });
    });
  } catch {
    return { count: 0, totalBytes: 0 };
  }
}

export async function clearMediaBlobs(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_MEDIA_BLOBS, 'readwrite');
      const store = tx.objectStore(STORE_MEDIA_BLOBS);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}


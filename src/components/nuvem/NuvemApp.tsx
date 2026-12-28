import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownUp,
  ArrowLeft,
  ArrowUp,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Cloud,
  Columns,
  Copy,
  Download,
  Eye,
  FilePlus2,
  FolderInput,
  FolderKanban,
  FolderPlus,
  FolderUp,
  GalleryHorizontal,
  Grid2x2,
  Grid3x3,
  HardDrive,
  LayoutGrid,
  List,
  Loader2,
  LogOut,
  Moon,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Replace,
  RotateCcw,
  Rows3,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type {
  CloudFile,
  CloudFileCategory,
  CloudFolder,
  CloudOverviewPayload,
  CloudSection,
  CloudSortDirection,
  CloudSortField,
  CloudUserAccount,
  CloudViewMode,
  UserPreferences,
} from '../../types/cloud';
import {
  buildBreadcrumbs,
  collectDescendantFolderIds,
  contrastTextForHex,
  filterAndSortItems,
  formatBytes,
  VIEW_MODE_OPTIONS,
} from '../../utils/cloudUtils';
import {
  createFolder,
  createNote,
  deleteFilePermanent,
  deleteFolderPermanent,
  deleteShareLink,
  downloadFolderAsZip,
  downloadOwnerFile,
  duplicateFile,
  emptyTrash,
  ensureFolderPath,
  fetchMe,
  fetchOverview,
  logoutAccount,
  runBulkAction,
  updateFileMeta,
  updateFolder,
  updatePreferences,
  updateProfile,
  updateShareLink,
  uploadCloudFile,
} from '../../services/cloudApi';
import { AuthScreen } from './AuthScreen';
import { FolderCustomizerModal } from './FolderCustomizerModal';
import { AvatarCropperModal } from './AvatarCropperModal';
import { FilePreviewModal } from './FilePreviewModal';
import { ShareModal } from './ShareModal';
import { PublicShareView } from './PublicShareView';
import { FileViews } from './FileViews';
import {
  ConfirmDeleteModal,
  MoveModal,
  NewNoteModal,
  RenameModal,
} from './CloudModals';
import {
  ActivityAuditView,
  SharedLinksView,
  StorageOverviewView,
} from './SharesAndAuditViews';
import { SettingsView, type SettingsTab } from './SettingsView';
import {
  CommandPaletteModal,
  exportCatalogCsv,
  exportCatalogJson,
  VaultDiagnosticsModal,
} from './FloatingTools';
import { ToolsSuiteModal, type ToolsTab } from './ToolsSuiteModal';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallBanner } from './PWAInstallPanel';

interface UploadTask {
  id: string;
  name: string;
  progress: number;
  status: 'uploading' | 'done' | 'error';
  detail?: string;
  sizeBytes?: number;
  onCancel?: () => void;
}

function parseShareTokenFromHash(): string | null {
  const hash = window.location.hash || '';
  const match = hash.match(/^#\/share\/([a-zA-Z0-9_-]{8,80})/);
  return match ? match[1] : null;
}

function viewModeIcon(mode: CloudViewMode) {
  switch (mode) {
    case 'grid-compact':
      return Grid3x3;
    case 'grid-standard':
      return LayoutGrid;
    case 'grid-large':
      return Grid2x2;
    case 'list-detailed':
      return List;
    case 'list-compact':
      return Rows3;
    case 'gallery':
      return GalleryHorizontal;
    case 'columns':
      return Columns;
  }
}

export default function NuvemApp() {
  const [shareToken, setShareToken] = useState<string | null>(() => parseShareTokenFromHash());
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<CloudUserAccount | null>(null);
  const [overview, setOverview] = useState<CloudOverviewPayload | null>(null);

  const [section, setSection] = useState<CloudSection>('drive');
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('customize');
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<CloudViewMode>('grid-standard');
  const [sortField, setSortField] = useState<CloudSortField>('updatedAt');
  const [sortDirection, setSortDirection] = useState<CloudSortDirection>('desc');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'folders' | CloudFileCategory>('all');

  const [selectedFolderIds, setSelectedFolderIds] = useState<Set<string>>(new Set());
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());

  // Floating Popovers & Modals
  const [showViewMenu, setShowViewMenu] = useState(false);
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showMenuBubble, setShowMenuBubble] = useState(false);
  const [showCreateSheet, setShowCreateSheet] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [toolsSuite, setToolsSuite] = useState<{ open: boolean; tab: ToolsTab }>({
    open: false,
    tab: 'organize',
  });

  const [folderModal, setFolderModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    folder: CloudFolder | null;
  }>({
    open: false,
    mode: 'create',
    folder: null,
  });
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<CloudFile | null>(null);
  const [shareModalFile, setShareModalFile] = useState<CloudFile | null>(null);
  const [renameTarget, setRenameTarget] = useState<{ type: 'file'; item: CloudFile } | null>(null);
  const [moveTarget, setMoveTarget] = useState<{
    fileIds: string[];
    folderIds: string[];
    excludeFolderIds: Set<string>;
  } | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [avatarCropFile, setAvatarCropFile] = useState<File | null>(null);

  const [uploads, setUploads] = useState<UploadTask[]>([]);
  const [draggingOverApp, setDraggingOverApp] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Global mouse integration: right-click context menu & marquee/lasso selection
  const [contextMenu, setContextMenu] = useState<{
    open: boolean;
    x: number;
    y: number;
    targetType: 'workspace' | 'folder' | 'file';
    targetId: string | null;
  }>({
    open: false,
    x: 0,
    y: 0,
    targetType: 'workspace',
    targetId: null,
  });
  const [lassoRect, setLassoRect] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  // Internal navigation history stack for mouse thumb Back (3) / Forward (4)
  const navHistoryRef = useRef<Array<{ section: CloudSection; folderId: string | null }>>([
    { section: 'drive', folderId: null },
  ]);
  const navIndexRef = useRef(0);
  const isPoppingHistoryRef = useRef(false);
  const workspaceMainRef = useRef<HTMLElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Set non-standard webkitdirectory attribute via DOM ref for full TS compatibility
  useEffect(() => {
    const el = folderInputRef.current;
    if (!el) return;
    el.setAttribute('webkitdirectory', '');
    el.setAttribute('directory', '');
  }, [user]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const closeAllMenus = useCallback(() => {
    setShowViewMenu(false);
    setShowSortMenu(false);
    setShowToolsMenu(false);
    setShowAccountMenu(false);
    setShowMenuBubble(false);
    setContextMenu((prev) => (prev.open ? { ...prev, open: false } : prev));
  }, []);

  // Listen for hash changes (#/share/:token)
  useEffect(() => {
    const onHash = () => setShareToken(parseShareTokenFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Global keyboard shortcuts (Ctrl/Cmd+K, N, U, Escape)
  useEffect(() => {
    if (!user || shareToken) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        closeAllMenus();
        setCommandPaletteOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        closeAllMenus();
        setShowCreateSheet(false);
        setCommandPaletteOpen(false);
        setDiagnosticsOpen(false);
        setToolsSuite((prev) => ({ ...prev, open: false }));
        if (!isTyping) {
          setSelectedFileIds(new Set());
          setSelectedFolderIds(new Set());
        }
        return;
      }
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setNoteModalOpen(true);
      } else if (e.key.toLowerCase() === 'u') {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        closeAllMenus();
        setToolsSuite({ open: true, tab: 'organize' });
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setShowViewMenu(false);
        setShowSortMenu(false);
        setShowToolsMenu(false);
        setShowAccountMenu(false);
        setShowMenuBubble((v) => !v);
      }
    };
    const onAltBack = (e: KeyboardEvent) => {
      if (!e.altKey || e.key !== 'ArrowLeft') return;
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (typing) return;
      if (section === 'drive' && currentFolderId !== null) {
        e.preventDefault();
        const current = (overview?.folders || []).find((f) => f.id === currentFolderId);
        setCurrentFolderId(current?.parentId ?? null);
        setSelectedFileIds(new Set());
        setSelectedFolderIds(new Set());
      }
    };
    const combined = (e: KeyboardEvent) => {
      onKey(e);
      onAltBack(e);
    };
    window.addEventListener('keydown', combined);
    return () => window.removeEventListener('keydown', combined);
  }, [user, shareToken, closeAllMenus, section, currentFolderId, overview]);

  // Record section/folder navigation into internal history for mouse thumb buttons
  useEffect(() => {
    if (!user || shareToken) return;
    if (isPoppingHistoryRef.current) {
      isPoppingHistoryRef.current = false;
      return;
    }
    const hist = navHistoryRef.current;
    const cur = hist[navIndexRef.current];
    if (cur && cur.section === section && cur.folderId === currentFolderId) return;
    const trimmed = hist.slice(0, navIndexRef.current + 1);
    trimmed.push({ section, folderId: currentFolderId });
    if (trimmed.length > 40) trimmed.shift();
    navHistoryRef.current = trimmed;
    navIndexRef.current = trimmed.length - 1;
  }, [section, currentFolderId, user, shareToken]);

  // Global mouse thumb Back (button 3) and Forward (button 4) buttons
  useEffect(() => {
    if (!user || shareToken) return;
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 3) {
        // Mouse Back button: close active overlay/preview/menu first, then navigate history back
        if (contextMenu.open) {
          e.preventDefault();
          setContextMenu((prev) => ({ ...prev, open: false }));
          return;
        }
        if (previewFile) {
          e.preventDefault();
          setPreviewFile(null);
          return;
        }
        if (shareModalFile) {
          e.preventDefault();
          setShareModalFile(null);
          return;
        }
        if (folderModal.open) {
          e.preventDefault();
          setFolderModal((prev) => ({ ...prev, open: false }));
          return;
        }
        if (noteModalOpen) {
          e.preventDefault();
          setNoteModalOpen(false);
          return;
        }
        if (toolsSuite.open) {
          e.preventDefault();
          setToolsSuite((prev) => ({ ...prev, open: false }));
          return;
        }
        if (commandPaletteOpen) {
          e.preventDefault();
          setCommandPaletteOpen(false);
          return;
        }
        if (showMenuBubble) {
          e.preventDefault();
          setShowMenuBubble(false);
          return;
        }
        if (navIndexRef.current > 0) {
          e.preventDefault();
          navIndexRef.current -= 1;
          const prev = navHistoryRef.current[navIndexRef.current];
          isPoppingHistoryRef.current = true;
          setSection(prev.section);
          setCurrentFolderId(prev.folderId);
          setSelectedFileIds(new Set());
          setSelectedFolderIds(new Set());
        } else if (section === 'drive' && currentFolderId !== null) {
          e.preventDefault();
          const current = (overview?.folders || []).find((f) => f.id === currentFolderId);
          setCurrentFolderId(current?.parentId ?? null);
          setSelectedFileIds(new Set());
          setSelectedFolderIds(new Set());
        }
      } else if (e.button === 4) {
        // Mouse Forward button
        if (navIndexRef.current < navHistoryRef.current.length - 1) {
          e.preventDefault();
          navIndexRef.current += 1;
          const next = navHistoryRef.current[navIndexRef.current];
          isPoppingHistoryRef.current = true;
          setSection(next.section);
          setCurrentFolderId(next.folderId);
          setSelectedFileIds(new Set());
          setSelectedFolderIds(new Set());
        }
      }
    };
    window.addEventListener('mouseup', onMouseUp);
    return () => window.removeEventListener('mouseup', onMouseUp);
  }, [
    user,
    shareToken,
    contextMenu.open,
    previewFile,
    shareModalFile,
    folderModal.open,
    noteModalOpen,
    toolsSuite.open,
    commandPaletteOpen,
    showMenuBubble,
    section,
    currentFolderId,
    overview,
  ]);

  // Apply theme, accent, contrast, density, font, radius, surface, glass & motion to <html>
  useEffect(() => {
    const root = document.documentElement;
    const prefs = user?.preferences;
    const theme = prefs?.theme || 'light';

    const applyTheme = () => {
      const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      const useDark = theme === 'dark' || theme === 'amoled' || (theme === 'system' && systemDark);
      root.classList.toggle('dark', useDark);
      root.classList.toggle('amoled', theme === 'amoled');
    };
    applyTheme();

    root.setAttribute('data-density', prefs?.density || 'standard');
    root.setAttribute('data-font', prefs?.fontChoice || 'jakarta');
    root.setAttribute('data-radius', prefs?.cornerStyle || 'rounded');
    root.setAttribute('data-surface', prefs?.surfaceStyle || 'clean');
    root.setAttribute('data-glass', prefs?.glassEffects === false ? 'off' : 'on');
    root.setAttribute('data-motion', prefs?.reducedMotion ? 'reduced' : 'smooth');

    const accent = prefs?.accentColor || '#2563EB';
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-hover', `color-mix(in srgb, ${accent} 86%, #000000)`);
    root.style.setProperty('--accent-soft', `${accent}1A`);
    root.style.setProperty('--accent-ink', contrastTextForHex(accent));

    if (theme === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener?.('change', applyTheme);
      return () => mq.removeEventListener?.('change', applyTheme);
    }
    return undefined;
  }, [user?.preferences]);

  const refreshOverview = useCallback(async () => {
    const data = await fetchOverview();
    setOverview(data);
  }, []);

  // Initial auth bootstrap
  useEffect(() => {
    let alive = true;
    const init = async () => {
      const current = await fetchMe();
      if (!alive) return;
      if (current) {
        setUser(current);
        setViewMode(current.preferences.defaultViewMode);
        setSortField(current.preferences.defaultSortField);
        setSortDirection(current.preferences.defaultSortDirection);
        await fetchOverview()
          .then((ov) => alive && setOverview(ov))
          .catch(() => null);
      }
      if (alive) setBooting(false);
    };
    void init();
    return () => {
      alive = false;
    };
  }, []);

  // Close floating menus on outside click
  useEffect(() => {
    if (!showViewMenu && !showSortMenu && !showToolsMenu && !showAccountMenu) return;
    const handleOutside = () => closeAllMenus();
    window.addEventListener('click', handleOutside);
    return () => window.removeEventListener('click', handleOutside);
  }, [showViewMenu, showSortMenu, showToolsMenu, showAccountMenu, closeAllMenus]);

  const handleAuthenticated = async (authedUser: CloudUserAccount) => {
    setUser(authedUser);
    setViewMode(authedUser.preferences.defaultViewMode);
    setSortField(authedUser.preferences.defaultSortField);
    setSortDirection(authedUser.preferences.defaultSortDirection);
    setSection('drive');
    setCurrentFolderId(null);
    await refreshOverview();
  };

  const handleUpdatePreferences = async (patch: Partial<UserPreferences>) => {
    if (!user) return;
    const prevUser = user;
    const prevViewMode = viewMode;
    const optimistic: CloudUserAccount = {
      ...user,
      preferences: { ...user.preferences, ...patch },
    };
    setUser(optimistic);
    if (patch.defaultViewMode) setViewMode(patch.defaultViewMode);
    try {
      const updated = await updatePreferences(patch);
      setUser(updated);
    } catch (err) {
      setUser(prevUser);
      setViewMode(prevViewMode);
      showToast(err instanceof Error && err.message.trim() ? err.message : 'Erro ao salvar preferência.');
    }
  };

  const handleManualRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await refreshOverview();
      showToast('Nuvem atualizada — tudo sincronizado.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Não foi possível atualizar agora.');
    } finally {
      setTimeout(() => setIsRefreshing(false), 350);
    }
  };

  const handleDownloadFolderZip = async (folderId: string | null, folderName: string) => {
    try {
      showToast(`Preparando download de “${folderName}” (.zip)...`);
      await downloadFolderAsZip(folderId, folderName);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Não foi possível baixar a pasta.');
    }
  };

  const uploadSingleFileTask = async (
    file: File,
    targetFolderId: string | null,
    suppressSuccessToast = false
  ): Promise<boolean> => {
    const taskId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const controller = new AbortController();
    setUploads((prev) => [
      {
        id: taskId,
        name: file.name,
        progress: 2,
        status: 'uploading',
        detail: file.size > 4 * 1024 * 1024 ? 'Preparando envio em blocos...' : 'Enviando...',
        sizeBytes: file.size,
        onCancel: () => controller.abort(),
      },
      ...prev,
    ]);
    try {
      await uploadCloudFile(
        file,
        targetFolderId,
        (pct, detail) => {
          setUploads((prev) =>
            prev.map((u) =>
              u.id === taskId ? { ...u, progress: pct, detail: detail ?? u.detail } : u
            )
          );
        },
        { signal: controller.signal }
      );
      setUploads((prev) =>
        prev.map((u) =>
          u.id === taskId
            ? { ...u, progress: 100, status: 'done', detail: 'Preservado', onCancel: undefined }
            : u
        )
      );
      if (!suppressSuccessToast) {
        showToast(`“${file.name}” preservado na sua nuvem.`);
      }
      setTimeout(() => {
        setUploads((prev) => prev.filter((u) => u.id !== taskId));
      }, 2500);
      return true;
    } catch (err) {
      const aborted =
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError');
      if (aborted) {
        setUploads((prev) => prev.filter((u) => u.id !== taskId));
        if (!suppressSuccessToast) showToast(`Envio de “${file.name}” cancelado.`);
        return false;
      }
      setUploads((prev) =>
        prev.map((u) =>
          u.id === taskId
            ? {
                ...u,
                status: 'error',
                detail: err instanceof Error ? err.message : 'Erro no envio',
                onCancel: undefined,
              }
            : u
        )
      );
      if (!suppressSuccessToast) {
        showToast(err instanceof Error ? err.message : 'Erro ao enviar arquivo.');
      }
      return false;
    }
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const items = Array.from(fileList);
    if (items.length === 0) return;
    const baseFolderId = section === 'drive' ? currentFolderId : null;
    for (const file of items) {
      const ok = await uploadSingleFileTask(file, baseFolderId, false);
      if (ok) {
        await refreshOverview();
      }
    }
  };

  const handleUploadEntriesWithPaths = async (
    entries: Array<{ file: File; relativePath: string }>
  ) => {
    if (entries.length === 0) return;
    const baseFolderId = section === 'drive' ? currentFolderId : null;
    const pathCache = new Map<string, string | null>();
    let savedCount = 0;

    showToast(`Enviando pasta com ${entries.length} arquivo(s)...`);
    for (const { file, relativePath } of entries) {
      const parts = relativePath.split('/').filter(Boolean);
      const dirSegments = parts.length > 1 ? parts.slice(0, -1) : [];
      let targetFolderId = baseFolderId;

      if (dirSegments.length > 0) {
        const key = dirSegments.map((s) => s.toLowerCase()).join('/');
        if (pathCache.has(key)) {
          targetFolderId = pathCache.get(key) ?? baseFolderId;
        } else {
          try {
            const resolved = await ensureFolderPath(baseFolderId, dirSegments);
            targetFolderId = resolved.folderId;
            pathCache.set(key, targetFolderId);
          } catch (err) {
            showToast(
              err instanceof Error ? err.message : 'Erro ao criar subpasta.'
            );
            continue;
          }
        }
      }

      const ok = await uploadSingleFileTask(file, targetFolderId, true);
      if (ok) savedCount += 1;
    }

    await refreshOverview();
    if (savedCount > 0) {
      showToast(`Pasta enviada: ${savedCount} arquivo(s) preservado(s) com segurança.`);
    }
  };

  const handleUploadFolder = async (fileList: FileList | File[]) => {
    const entries = Array.from(fileList).map((file) => ({
      file,
      relativePath:
        (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
        file.name,
    }));
    await handleUploadEntriesWithPaths(entries);
  };

  const clearSelection = () => {
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
  };

  const allFolders = overview?.folders || [];
  const allFiles = overview?.files || [];
  const allShares = overview?.shares || [];
  const allLogs = overview?.accessLogs || [];
  const summary = overview?.summary;

  const breadcrumbs = useMemo(
    () => buildBreadcrumbs(allFolders, currentFolderId),
    [allFolders, currentFolderId]
  );

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 420);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const visibleData = useMemo(() => {
    const q = deferredSearchQuery.trim();
    let folders: CloudFolder[] = [];
    let files: CloudFile[] = [];

    if (section === 'trash') {
      folders = allFolders.filter((f) => f.trashedAt !== null);
      files = allFiles.filter((f) => f.trashedAt !== null);
    } else if (section === 'starred') {
      folders = allFolders.filter((f) => f.trashedAt === null && f.starred);
      files = allFiles.filter((f) => f.trashedAt === null && f.starred);
    } else if (section === 'recent') {
      folders = [];
      files = allFiles
        .filter((f) => f.trashedAt === null)
        .sort(
          (a, b) =>
            Math.max(b.lastViewedAt || 0, b.updatedAt) -
            Math.max(a.lastViewedAt || 0, a.updatedAt)
        )
        .slice(0, 30);
    } else if (q) {
      folders = allFolders.filter((f) => f.trashedAt === null);
      files = allFiles.filter((f) => f.trashedAt === null);
    } else {
      folders = allFolders.filter(
        (f) => f.trashedAt === null && f.parentId === currentFolderId
      );
      files = allFiles.filter(
        (f) => f.trashedAt === null && f.folderId === currentFolderId
      );
    }

    if (categoryFilter === 'folders') {
      files = [];
    } else if (categoryFilter !== 'all') {
      folders = [];
      files = files.filter((f) => f.category === categoryFilter);
    }

    const sortedFolders = filterAndSortItems(folders, {
      search: q,
      sortField: sortField === 'sizeBytes' || sortField === 'category' ? 'name' : sortField,
      sortDirection,
      getSearchText: (f) => `${f.name} ${f.description}`,
    });

    const sortedFiles =
      section === 'recent' && !q
        ? files
        : filterAndSortItems(files, {
            search: q,
            sortField,
            sortDirection,
            getSize: (f) => f.sizeBytes,
            getCategory: (f) => f.category,
            getSearchText: (f) => `${f.name} ${f.description} ${f.tags.join(' ')}`,
          });

    return { folders: sortedFolders, files: sortedFiles };
  }, [allFolders, allFiles, section, currentFolderId, deferredSearchQuery, categoryFilter, sortField, sortDirection]);

  const handleExportCatalog = useCallback(() => {
    if (!user) return;
    exportCatalogJson({
      ownerHandle: user.handle,
      folders: allFolders,
      files: allFiles,
      shares: allShares,
    });
    showToast('Catálogo exportado com segurança.');
  }, [user, allFolders, allFiles, allShares, showToast]);

  const handleExportCsv = useCallback(() => {
    exportCatalogCsv({ folders: allFolders, files: allFiles });
    showToast('Relatório CSV exportado.');
  }, [allFolders, allFiles, showToast]);

  const handleSelectAllVisible = () => {
    const totalVisible = visibleData.folders.length + visibleData.files.length;
    const totalSelected = selectedFolderIds.size + selectedFileIds.size;
    if (totalVisible > 0 && totalSelected === totalVisible) {
      clearSelection();
      showToast('Seleção limpa.');
    } else {
      setSelectedFolderIds(new Set(visibleData.folders.map((f) => f.id)));
      setSelectedFileIds(new Set(visibleData.files.map((f) => f.id)));
    }
  };

  // Dedicated recipient public share portal
  if (shareToken) {
    return (
      <PublicShareView
        token={shareToken}
        onExit={() => {
          window.location.hash = '';
          setShareToken(null);
        }}
      />
    );
  }

  if (booting) {
    return (
      <div
        className="min-h-dvh flex items-center justify-center"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-muted)' }}
      >
        <div className="floating-panel rounded-3xl px-7 py-5 flex items-center gap-3">
          <Loader2 size={22} className="animate-spin" style={{ color: 'var(--accent)' }} />
          <p className="text-sm font-medium">Carregando Pappo Cloud...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-dvh flex flex-col">
        <PWAInstallBanner onNotice={showToast} />
        <div className="flex-1 flex flex-col">
          <AuthScreen onAuthenticated={(u) => void handleAuthenticated(u)} />
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  const prefs = user.preferences;
  const selectionCount = selectedFileIds.size + selectedFolderIds.size;
  const CurrentViewIcon = viewModeIcon(viewMode);
  const currentViewMeta = VIEW_MODE_OPTIONS.find((v) => v.id === viewMode)!;

  const navGroups: Array<{
    title: string;
    items: Array<{
      id: CloudSection;
      label: string;
      icon: React.ComponentType<{ size?: number }>;
      badge?: number;
    }>;
  }> = [
    {
      title: 'Espaço',
      items: [
        { id: 'drive', label: 'Meu Drive', icon: Cloud },
        { id: 'recent', label: 'Recentes', icon: Clock },
        { id: 'starred', label: 'Favoritos', icon: Star },
      ],
    },
    {
      title: 'Envios',
      items: [
        { id: 'shared', label: 'Compartilhados', icon: Share2, badge: summary?.shareCount },
        { id: 'activity', label: 'Acessos', icon: Activity },
      ],
    },
    {
      title: 'Sistema',
      items: [
        { id: 'storage', label: 'Armazenamento', icon: HardDrive },
        { id: 'trash', label: 'Lixeira', icon: Trash2, badge: summary?.trashCount },
      ],
    },
  ];

  const isFileBrowseSection = ['drive', 'recent', 'starred', 'trash'].includes(section);
  const isDark = prefs.theme === 'dark' || prefs.theme === 'amoled';
  const hasActiveFilter = categoryFilter !== 'all' || searchQuery.trim().length > 0;

  const activeSectionLabel =
    section === 'drive'
      ? 'Meu Drive'
      : section === 'recent'
      ? 'Recentes'
      : section === 'starred'
      ? 'Favoritos'
      : section === 'shared'
      ? 'Compartilhados'
      : section === 'activity'
      ? 'Acessos'
      : section === 'storage'
      ? 'Espaço'
      : section === 'trash'
      ? 'Lixeira'
      : 'Configurações';

  const handleWorkspaceContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    // Preserve native menu on text inputs, selects, and editable elements
    if (
      target.closest('input, textarea, select, [contenteditable="true"]')
    ) {
      return;
    }
    e.preventDefault();
    closeAllMenus();

    const folderEl = target.closest('[data-folder-id]') as HTMLElement | null;
    if (folderEl) {
      const folderId = folderEl.getAttribute('data-folder-id');
      if (folderId) {
        setContextMenu({
          open: true,
          x: e.clientX,
          y: e.clientY,
          targetType: 'folder',
          targetId: folderId,
        });
        return;
      }
    }

    const fileEl = target.closest('[data-file-id]') as HTMLElement | null;
    if (fileEl) {
      const fileId = fileEl.getAttribute('data-file-id');
      if (fileId) {
        setContextMenu({
          open: true,
          x: e.clientX,
          y: e.clientY,
          targetType: 'file',
          targetId: fileId,
        });
        return;
      }
    }

    setContextMenu({
      open: true,
      x: e.clientX,
      y: e.clientY,
      targetType: 'workspace',
      targetId: null,
    });
  };

  const handleMarqueeMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || !isFileBrowseSection) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    // Only start lasso selection on empty workspace canvas (not buttons, inputs, cards, popovers)
    if (
      target.closest(
        'button, a, input, textarea, select, [role="dialog"], [role="menu"], [data-folder-id], [data-file-id]'
      )
    ) {
      return;
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const baseFolders = additive ? new Set(selectedFolderIds) : new Set<string>();
    const baseFiles = additive ? new Set(selectedFileIds) : new Set<string>();
    let moved = false;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 8) return;
      moved = true;
      moveEvent.preventDefault();

      const left = Math.min(startX, moveEvent.clientX);
      const top = Math.min(startY, moveEvent.clientY);
      const width = Math.abs(dx);
      const height = Math.abs(dy);
      setLassoRect({ x: left, y: top, w: width, h: height });

      const container = workspaceMainRef.current;
      if (!container) return;

      const nextFolders = new Set(baseFolders);
      const nextFiles = new Set(baseFiles);

      container.querySelectorAll<HTMLElement>('[data-folder-id]').forEach((el) => {
        const id = el.getAttribute('data-folder-id');
        if (!id) return;
        const r = el.getBoundingClientRect();
        const intersects =
          r.left < left + width &&
          r.right > left &&
          r.top < top + height &&
          r.bottom > top;
        if (intersects) nextFolders.add(id);
      });

      container.querySelectorAll<HTMLElement>('[data-file-id]').forEach((el) => {
        const id = el.getAttribute('data-file-id');
        if (!id) return;
        const r = el.getBoundingClientRect();
        const intersects =
          r.left < left + width &&
          r.right > left &&
          r.top < top + height &&
          r.bottom > top;
        if (intersects) nextFiles.add(id);
      });

      setSelectedFolderIds(nextFolders);
      setSelectedFileIds(nextFiles);
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      setLassoRect(null);
      if (!moved && !additive) {
        setSelectedFolderIds(new Set());
        setSelectedFileIds(new Set());
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const contextMenuTitle =
    contextMenu.targetType === 'folder'
      ? allFolders.find((f) => f.id === contextMenu.targetId)?.name || 'Pasta'
      : contextMenu.targetType === 'file'
      ? allFiles.find((f) => f.id === contextMenu.targetId)?.name || 'Arquivo'
      : activeSectionLabel;

  const contextMenuItems: ContextMenuItem[] = (() => {
    const isTrashSection = section === 'trash';
    if (contextMenu.targetType === 'folder') {
      const folder = allFolders.find((f) => f.id === contextMenu.targetId);
      if (!folder) return [];
      if (isTrashSection) {
        return [
          {
            id: 'fld-restore',
            label: 'Restaurar pasta',
            icon: RotateCcw,
            onSelect: async () => {
              await updateFolder(folder.id, { trashed: false });
              await refreshOverview();
              showToast(`Pasta “${folder.name}” restaurada.`);
            },
          },
          { id: 'fld-div-1', divider: true },
          {
            id: 'fld-delete',
            label: 'Excluir definitivamente',
            icon: Trash2,
            danger: true,
            onSelect: () =>
              setConfirmTarget({
                title: 'Excluir pasta definitivamente?',
                message: `A pasta “${folder.name}” e todos os arquivos dentro dela serão apagados para sempre.`,
                confirmLabel: 'Excluir para sempre',
                onConfirm: async () => {
                  await deleteFolderPermanent(folder.id);
                  await refreshOverview();
                  showToast('Pasta excluída.');
                },
              }),
          },
        ];
      }
      return [
        {
          id: 'fld-open',
          label: 'Abrir pasta',
          icon: FolderKanban,
          onSelect: () => {
            setSection('drive');
            setCurrentFolderId(folder.id);
            clearSelection();
          },
        },
        {
          id: 'fld-zip',
          label: 'Baixar pasta (.zip)',
          icon: Download,
          onSelect: () => void handleDownloadFolderZip(folder.id, folder.name),
        },
        {
          id: 'fld-style',
          label: 'Personalizar cor e ícone',
          icon: Palette,
          onSelect: () => setFolderModal({ open: true, mode: 'edit', folder }),
        },
        {
          id: 'fld-star',
          label: folder.starred ? 'Remover favorito' : 'Favoritar pasta',
          icon: Star,
          onSelect: async () => {
            await updateFolder(folder.id, { starred: !folder.starred });
            await refreshOverview();
          },
        },
        {
          id: 'fld-move',
          label: 'Mover pasta',
          icon: FolderInput,
          onSelect: () =>
            setMoveTarget({
              fileIds: [],
              folderIds: [folder.id],
              excludeFolderIds: collectDescendantFolderIds(allFolders, folder.id),
            }),
        },
        { id: 'fld-div', divider: true },
        {
          id: 'fld-trash',
          label: 'Mover para lixeira',
          icon: Trash2,
          danger: true,
          onSelect: async () => {
            await updateFolder(folder.id, { trashed: true });
            await refreshOverview();
            showToast(`Pasta “${folder.name}” movida para a lixeira.`);
          },
        },
      ];
    }

    if (contextMenu.targetType === 'file') {
      const file = allFiles.find((f) => f.id === contextMenu.targetId);
      if (!file) return [];
      if (isTrashSection) {
        return [
          {
            id: 'fil-restore',
            label: 'Restaurar arquivo',
            icon: RotateCcw,
            onSelect: async () => {
              await updateFileMeta(file.id, { trashed: false });
              await refreshOverview();
              showToast(`“${file.name}” restaurado.`);
            },
          },
          { id: 'fil-div-1', divider: true },
          {
            id: 'fil-delete',
            label: 'Excluir definitivamente',
            icon: Trash2,
            danger: true,
            onSelect: () =>
              setConfirmTarget({
                title: 'Excluir arquivo definitivamente?',
                message: `“${file.name}” será removido permanentemente do cofre.`,
                confirmLabel: 'Excluir para sempre',
                onConfirm: async () => {
                  await deleteFilePermanent(file.id);
                  await refreshOverview();
                  showToast('Arquivo excluído.');
                },
              }),
          },
        ];
      }
      return [
        {
          id: 'fil-open',
          label: 'Visualizar arquivo',
          icon: Eye,
          onSelect: () => setPreviewFile(file),
        },
        {
          id: 'fil-share',
          label: 'Compartilhar e acessos',
          icon: Share2,
          onSelect: () => setShareModalFile(file),
        },
        {
          id: 'fil-download',
          label: 'Baixar original',
          icon: Download,
          onSelect: () => void downloadOwnerFile(file),
        },
        { id: 'fil-div-a', divider: true },
        {
          id: 'fil-star',
          label: file.starred ? 'Remover favorito' : 'Favoritar arquivo',
          icon: Star,
          onSelect: async () => {
            await updateFileMeta(file.id, { starred: !file.starred });
            await refreshOverview();
          },
        },
        {
          id: 'fil-rename',
          label: 'Renomear',
          icon: Pencil,
          onSelect: () => setRenameTarget({ type: 'file', item: file }),
        },
        {
          id: 'fil-duplicate',
          label: 'Duplicar arquivo',
          icon: Copy,
          onSelect: async () => {
            try {
              const copy = await duplicateFile(file.id);
              await refreshOverview();
              showToast(`Cópia “${copy.name}” criada.`);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Erro ao duplicar arquivo.');
            }
          },
        },
        {
          id: 'fil-move',
          label: 'Mover para pasta',
          icon: FolderInput,
          onSelect: () =>
            setMoveTarget({
              fileIds: [file.id],
              folderIds: [],
              excludeFolderIds: new Set(),
            }),
        },
        { id: 'fil-div-b', divider: true },
        {
          id: 'fil-trash',
          label: 'Mover para lixeira',
          icon: Trash2,
          danger: true,
          onSelect: async () => {
            await updateFileMeta(file.id, { trashed: true });
            await refreshOverview();
            showToast(`“${file.name}” movido para a lixeira.`);
          },
        },
      ];
    }

    // Empty workspace context menu
    return [
      {
        id: 'ws-upload',
        label: 'Enviar arquivos',
        icon: Upload,
        shortcut: 'U',
        onSelect: () => fileInputRef.current?.click(),
      },
      {
        id: 'ws-upload-folder',
        label: 'Enviar pasta completa',
        icon: FolderUp,
        onSelect: () => folderInputRef.current?.click(),
      },
      {
        id: 'ws-folder',
        label: 'Nova pasta',
        icon: FolderPlus,
        onSelect: () => setFolderModal({ open: true, mode: 'create', folder: null }),
      },
      {
        id: 'ws-note',
        label: 'Nova nota',
        icon: FilePlus2,
        shortcut: 'N',
        onSelect: () => setNoteModalOpen(true),
      },
      ...(section === 'drive' && (allFiles.length > 0 || allFolders.length > 0)
        ? [
            {
              id: 'ws-zip',
              label:
                currentFolderId !== null
                  ? 'Baixar esta pasta (.zip)'
                  : 'Baixar nuvem completa (.zip)',
              icon: Download,
              onSelect: () =>
                void handleDownloadFolderZip(
                  currentFolderId,
                  breadcrumbs[breadcrumbs.length - 1]?.name || 'Pappo-Nuvem-Completo'
                ),
            },
          ]
        : []),
      { id: 'ws-div-1', divider: true },
      ...(isFileBrowseSection
        ? [
            {
              id: 'ws-select-all',
              label: 'Selecionar / limpar tudo',
              icon: CheckSquare,
              onSelect: handleSelectAllVisible,
            },
            {
              id: 'ws-view',
              label: 'Trocar visualização',
              icon: LayoutGrid,
              onSelect: () => {
                const idx = VIEW_MODE_OPTIONS.findIndex((o) => o.id === viewMode);
                const next = VIEW_MODE_OPTIONS[(idx + 1) % VIEW_MODE_OPTIONS.length];
                setViewMode(next.id);
                showToast(`Visualização: ${next.label}`);
              },
            },
          ]
        : []),
      {
        id: 'ws-tools',
        label: 'Abrir ferramentas',
        icon: Wrench,
        shortcut: 'T',
        onSelect: () => setToolsSuite({ open: true, tab: 'organize' }),
      },
      {
        id: 'ws-storage',
        label: 'Armazenamento (2 TB)',
        icon: HardDrive,
        onSelect: () => {
          setSection('storage');
          clearSelection();
        },
      },
    ];
  })();

  return (
    <div
      className="min-h-dvh w-full flex flex-col"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
      onContextMenu={handleWorkspaceContextMenu}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDraggingOverApp(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDraggingOverApp(false);
      }}
      onDrop={async (e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDraggingOverApp(false);

        const dtItems = e.dataTransfer.items ? Array.from(e.dataTransfer.items) : [];
        const hasEntryApi = dtItems.some(
          (item) => typeof (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry === 'function'
        );

        if (hasEntryApi) {
          const collected: Array<{ file: File; relativePath: string }> = [];
          const hasAnyDirectory = dtItems.some((item) => {
            const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.();
            return entry?.isDirectory;
          });
          if (hasAnyDirectory) {
            const readEntry = (entry: FileSystemEntry, prefix: string): Promise<void> =>
              new Promise((resolve) => {
                if (entry.isFile) {
                  (entry as FileSystemFileEntry).file(
                    (f) => {
                      collected.push({ file: f, relativePath: `${prefix}${f.name}` });
                      resolve();
                    },
                    () => resolve()
                  );
                } else if (entry.isDirectory) {
                  const reader = (entry as FileSystemDirectoryEntry).createReader();
                  const readAll = () => {
                    reader.readEntries(
                      async (batch) => {
                        if (!batch.length) {
                          resolve();
                          return;
                        }
                        for (const child of batch) {
                          await readEntry(child, `${prefix}${entry.name}/`);
                        }
                        readAll();
                      },
                      () => resolve()
                    );
                  };
                  readAll();
                } else {
                  resolve();
                }
              });

            for (const item of dtItems) {
              const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.();
              if (entry) {
                await readEntry(entry, '');
              }
            }
            if (collected.length > 0) {
              await handleUploadEntriesWithPaths(collected);
              return;
            }
          }
        }

        if (e.dataTransfer.files?.length) {
          void handleUploadFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Fast top-level install bar when opened via ?install=pwa outside iframe */}
      <PWAInstallBanner onNotice={showToast} />

      {/* Hidden global file upload input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleUploadFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Hidden global folder upload input (preserves nested subfolder hierarchy) */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleUploadFolder(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Full-viewport drag-drop overlay */}
      {draggingOverApp && (
        <div className="fixed inset-0 z-50 bg-blue-600/15 backdrop-blur-sm border-4 border-dashed border-[var(--accent)] flex items-center justify-center pointer-events-none">
          <div className="floating-popover px-8 py-6 rounded-3xl text-center space-y-2">
            <Upload size={30} className="mx-auto" style={{ color: 'var(--accent)' }} />
            <p className="text-base font-bold">Solte para preservar na nuvem</p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Salvo na pasta atual com verificação automática.
            </p>
          </div>
        </div>
      )}

      {/* Mobile soft scrim when Menu Bubble is open */}
      {showMenuBubble && (
        <div
          className="md:hidden fixed inset-0 z-30 bg-black/25 backdrop-blur-[1px] animate-fade-in"
          onClick={() => setShowMenuBubble(false)}
          aria-hidden="true"
        />
      )}

      {/* ================= AIRY FLOATING TOP ROW (3 CALM BUBBLES) ================= */}
      {/* Mobile sticky height: top-2.5 (10px) + h-[44px] = 54px */}
      <header className="sticky top-2.5 md:top-5 z-40 w-full max-w-[1200px] mx-auto px-3 sm:px-6 md:px-10 flex items-center justify-between gap-2.5 md:gap-4 shrink-0 pointer-events-none">
        {/* LEFT BUBBLE: Compact Expandable Navigation Menu Bubble */}
        <div className="relative shrink-0 pointer-events-auto" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => {
              const next = !showMenuBubble;
              closeAllMenus();
              setShowMenuBubble(next);
            }}
            aria-label={showMenuBubble ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={showMenuBubble}
            title="Menu (M)"
            className="h-[44px] pl-1.5 pr-1.5 md:pr-3.5 rounded-full floating-bubble flex items-center gap-2 transition-all active:scale-95 hover:border-[var(--border-strong)]"
            style={{
              borderColor: showMenuBubble ? 'var(--accent)' : undefined,
            }}
          >
            <span className="w-8 h-8 rounded-full btn-accent flex items-center justify-center shrink-0 shadow-sm">
              <Cloud size={15} strokeWidth={2.2} />
            </span>
            <span
              className="hidden md:inline text-[13px] font-semibold whitespace-nowrap tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              {activeSectionLabel}
            </span>
            <ChevronDown
              size={14}
              className={`hidden md:block transition-transform duration-200 ${
                showMenuBubble ? 'rotate-180' : ''
              }`}
              style={{ color: 'var(--text-muted)' }}
            />
          </button>

          {showMenuBubble && (
            <div
              role="dialog"
              aria-label="Menu de navegação"
              className="fixed md:absolute left-3 right-3 sm:right-auto sm:left-0 top-[62px] md:top-[54px] z-50 sm:w-[276px] rounded-[28px] floating-popover p-3 space-y-2.5 animate-bubble-open"
            >
              {/* Bubble Header */}
              <div className="flex items-center justify-between px-2 pt-0.5 pb-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[14px] font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    Pappo Cloud
                  </span>
                  <kbd
                    className="hidden md:inline text-[10px] font-mono px-1.5 py-0.5 rounded-md"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                  >
                    M
                  </kbd>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMenuBubble(false)}
                  aria-label="Fechar menu"
                  className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={14} />
                </button>
              </div>

              {/* Semantic Navigation Groups */}
              <nav className="space-y-3 max-h-[60vh] overflow-y-auto no-scrollbar" aria-label="Navegação principal">
                {navGroups.map((group) => (
                  <div key={group.title} className="space-y-0.5">
                    <p
                      className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {group.title}
                    </p>
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = section === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSection(item.id);
                            clearSelection();
                            setShowMenuBubble(false);
                          }}
                          className={`w-full h-10 px-3 rounded-2xl flex items-center justify-between gap-2 text-[13px] transition-all ${
                            active ? 'font-semibold' : 'font-medium hover:bg-[var(--bg-hover)]'
                          }`}
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                            color: active ? 'var(--accent)' : 'var(--text-secondary)',
                          }}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon size={16} />
                            <span className="truncate whitespace-nowrap">{item.label}</span>
                          </span>
                          {item.badge !== undefined && item.badge > 0 && (
                            <span
                              className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-full"
                              style={{
                                backgroundColor: active ? 'var(--bg-surface)' : 'var(--bg-subtle)',
                                color: active ? 'var(--accent)' : 'var(--text-muted)',
                              }}
                            >
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>

              {/* Bubble Footer: Settings + Compact Integrity Pill + Mobile Theme */}
              <div className="pt-2 space-y-1.5" style={{ borderTop: '1px solid var(--border-color)' }}>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsInitialTab('app');
                    setSection('settings');
                    clearSelection();
                    setShowMenuBubble(false);
                  }}
                  className="w-full h-10 px-3 rounded-2xl flex items-center gap-2.5 text-[13px] font-medium hover:bg-[var(--bg-hover)] transition-all"
                  style={{ color: 'var(--accent)' }}
                >
                  <Smartphone size={16} />
                  <span>Instalar app (Edge / PWA)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettingsInitialTab('customize');
                    setSection('settings');
                    clearSelection();
                    setShowMenuBubble(false);
                  }}
                  className={`w-full h-10 px-3 rounded-2xl flex items-center gap-2.5 text-[13px] transition-all ${
                    section === 'settings' ? 'font-semibold' : 'font-medium hover:bg-[var(--bg-hover)]'
                  }`}
                  style={{
                    backgroundColor: section === 'settings' ? 'var(--accent-soft)' : 'transparent',
                    color: section === 'settings' ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  <Settings size={16} />
                  <span>Personalizar e ajustes</span>
                </button>

                <div className="flex items-center gap-1.5">
                  {summary && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMenuBubble(false);
                        setToolsSuite({ open: true, tab: 'data' });
                      }}
                      className="flex-1 h-9 px-3 rounded-full flex items-center justify-between gap-2 text-[11px] hover:bg-[var(--bg-hover)] transition-colors"
                      style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                      title="Abrir verificação e dados"
                    >
                      <span className="flex items-center gap-1.5 font-semibold truncate">
                        <ShieldCheck size={13} className="text-emerald-600 shrink-0" />
                        <span>Cofre íntegro</span>
                      </span>
                      <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {summary.usedPercent}%
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleUpdatePreferences({ theme: isDark ? 'light' : 'dark' })}
                    aria-label={isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
                    className="md:hidden w-9 h-9 rounded-full flex items-center justify-center shrink-0 hover:bg-[var(--bg-hover)] transition-colors"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                  >
                    {isDark ? <Sun size={15} /> : <Moon size={15} />}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* CENTER BUBBLE: Airy Minimal Search Pill */}
        <div className="flex-1 max-w-[380px] mx-auto pointer-events-auto">
          <div className="relative h-[44px] rounded-full floating-bubble flex items-center">
            <Search
              size={15}
              className="absolute left-3.5 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar..."
              aria-label="Buscar arquivos e pastas"
              className="w-full h-full pl-10 pr-3.5 md:pr-14 rounded-full bg-transparent text-sm outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Abrir busca e comandos rápidos"
              title="Comandos rápidos (Ctrl+K)"
              className="hidden md:flex absolute right-2 h-6 px-2 rounded-full items-center text-[10px] font-mono font-semibold hover:bg-[var(--bg-hover)] transition-colors"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              ⌘K
            </button>
          </div>
        </div>

        {/* RIGHT BUBBLE: Refresh + Theme (desktop) + Avatar Pill */}
        <div className="relative shrink-0 pointer-events-auto" onClick={(e) => e.stopPropagation()}>
          <div className="h-[44px] p-1 rounded-full floating-bubble flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={isRefreshing}
              aria-label="Atualizar nuvem"
              title="Atualizar e buscar novidades"
              className="flex w-8 h-8 rounded-full items-center justify-center hover:bg-[var(--bg-hover)] active:scale-95 transition-all disabled:opacity-70"
              style={{ color: isRefreshing ? 'var(--accent)' : 'var(--text-secondary)' }}
            >
              <RefreshCw size={15} className={isRefreshing ? 'animate-spin' : ''} />
            </button>

            <button
              type="button"
              onClick={() =>
                void handleUpdatePreferences({ theme: isDark ? 'light' : 'dark' })
              }
              aria-label={isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              title={isDark ? 'Tema claro' : 'Tema escuro'}
              className="hidden md:flex w-8 h-8 rounded-full items-center justify-center hover:bg-[var(--bg-hover)] transition-colors"
              style={{ color: 'var(--text-secondary)' }}
            >
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !showAccountMenu;
                closeAllMenus();
                setShowAccountMenu(next);
              }}
              aria-label="Menu da conta"
              title={user.name}
              className="flex items-center gap-2 pr-0 md:pr-2.5 h-8 rounded-full hover:bg-[var(--bg-hover)] transition-colors shrink-0"
            >
              <div
                className="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center text-white text-xs font-bold shrink-0"
                style={{ backgroundColor: prefs.accentColor || user.accentColor || '#2563EB' }}
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  user.name.slice(0, 1).toUpperCase()
                )}
              </div>
              <span
                className="hidden md:inline text-xs font-semibold max-w-[96px] truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {user.name.split(' ')[0]}
              </span>
            </button>
          </div>

          {showAccountMenu && (
            <div className="absolute right-0 top-[54px] z-50 w-60 rounded-[24px] floating-popover p-2 animate-fade-in">
              <div className="px-3 py-2.5">
                <p className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                  {user.name}
                </p>
                <p className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                  @{user.handle}
                </p>
                {summary && (
                  <div className="mt-2.5 space-y-1">
                    <div className="flex justify-between text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                      <span>{formatBytes(summary.usedBytes)}</span>
                      <span>{summary.usedPercent}%</span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.max(4, summary.usedPercent)}%`, backgroundColor: 'var(--accent)' }}
                      />
                    </div>
                  </div>
                )}
              </div>
              <div className="h-px my-1" style={{ backgroundColor: 'var(--border-color)' }} />
              <button
                type="button"
                onClick={() => {
                  closeAllMenus();
                  setSettingsInitialTab('account');
                  setSection('settings');
                }}
                className="w-full h-9 px-3 rounded-2xl text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-primary)' }}
              >
                <ShieldCheck size={15} style={{ color: 'var(--accent)' }} />
                <span>Gerenciar conta</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  closeAllMenus();
                  await logoutAccount();
                  setUser(null);
                  setOverview(null);
                }}
                className="w-full h-9 px-3 rounded-2xl text-xs font-semibold flex items-center gap-2.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                <LogOut size={15} />
                <span>Sair da conta</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* ================= AIRY SCROLLABLE CONTENT WITH BREATHING ROOM ================= */}
      <div className="flex-1 flex flex-col min-w-0">
        <main
          ref={workspaceMainRef}
          onMouseDown={handleMarqueeMouseDown}
          className="flex-1 px-4 sm:px-6 md:px-10 pt-6 md:pt-9 pb-28 md:pb-32 max-w-[1200px] w-full mx-auto space-y-6 md:space-y-7 select-none sm:select-auto"
        >
          {section === 'shared' ? (
            <SharedLinksView
              shares={allShares}
              onRefresh={refreshOverview}
              onOpenPublicPreview={(token) => {
                window.location.hash = `/share/${token}`;
                setShareToken(token);
              }}
            />
          ) : section === 'activity' && summary ? (
            <ActivityAuditView logs={allLogs} summary={summary} />
          ) : section === 'storage' && summary ? (
            <StorageOverviewView summary={summary} />
          ) : section === 'settings' ? (
            <SettingsView
              user={user}
              initialTab={settingsInitialTab}
              onUserUpdated={setUser}
              onUpdatePreferences={handleUpdatePreferences}
              onPickAvatarFile={(file) => setAvatarCropFile(file)}
              onExportJson={handleExportCatalog}
              onExportCsv={handleExportCsv}
              onOpenTools={(tab) => setToolsSuite({ open: true, tab: tab || 'cleanup' })}
              onNotice={showToast}
              onLogout={async () => {
                await logoutAccount();
                setUser(null);
                setOverview(null);
              }}
            />
          ) : (
            <>
              {/* Calm Single-Row Workspace Header */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
                  {section === 'drive' && currentFolderId !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        const parentId =
                          breadcrumbs.length > 1
                            ? breadcrumbs[breadcrumbs.length - 2].id
                            : null;
                        setCurrentFolderId(parentId);
                        clearSelection();
                      }}
                      aria-label="Voltar para pasta anterior"
                      title={`Voltar para ${breadcrumbs[breadcrumbs.length - 2]?.name || 'Meu Drive'}`}
                      className="h-9 w-9 sm:w-auto sm:px-3.5 rounded-full floating-bubble flex items-center justify-center gap-1.5 text-xs font-semibold shrink-0 hover:bg-[var(--bg-hover)] active:scale-95 transition-all"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <ArrowLeft size={15} />
                      <span className="hidden sm:inline">Voltar</span>
                    </button>
                  )}

                  {section === 'drive' && currentFolderId !== null ? (
                    <>
                      {/* Mobile: compact current folder title only (no mid-word breadcrumb clipping) */}
                      <h1
                        className="sm:hidden text-lg font-bold tracking-tight truncate min-w-0"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {breadcrumbs[breadcrumbs.length - 1]?.name}
                      </h1>

                      {/* Desktop: full interactive breadcrumb trail */}
                      <div className="hidden sm:flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
                        {breadcrumbs.map((crumb, idx) => (
                          <React.Fragment key={crumb.id || 'root'}>
                            {idx > 0 && (
                              <ChevronRight size={16} style={{ color: 'var(--text-muted)' }} className="shrink-0" />
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setCurrentFolderId(crumb.id);
                                clearSelection();
                              }}
                              className={`px-1.5 py-1 rounded-xl text-[26px] tracking-tight whitespace-nowrap transition-colors hover:bg-[var(--bg-hover)] ${
                                idx === breadcrumbs.length - 1 ? 'font-bold' : 'opacity-50 font-semibold'
                              }`}
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {crumb.name}
                            </button>
                          </React.Fragment>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
                      <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                        {section === 'drive'
                          ? 'Meu Drive'
                          : section === 'recent'
                          ? 'Recentes'
                          : section === 'starred'
                          ? 'Favoritos'
                          : 'Lixeira'}
                      </h1>
                    </div>
                  )}
                </div>

                {/* Right: Folder ZIP OR Trash empty CTA OR Sort + View Mode popovers */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {section === 'drive' && currentFolderId !== null && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadFolderZip(
                          currentFolderId,
                          breadcrumbs[breadcrumbs.length - 1]?.name || 'pasta'
                        )
                      }
                      aria-label="Baixar pasta completa em ZIP"
                      title="Baixar tudo nesta pasta em um único arquivo .zip"
                      className="h-9 w-9 sm:w-auto sm:px-3.5 rounded-full floating-panel text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[var(--bg-hover)] whitespace-nowrap transition-colors"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Download size={14} />
                      <span className="hidden sm:inline">Baixar .zip</span>
                    </button>
                  )}

                  {section === 'trash' && summary && summary.trashCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmTarget({
                          title: 'Esvaziar lixeira?',
                          message:
                            'Todos os arquivos e pastas na lixeira serão excluídos permanentemente.',
                          confirmLabel: 'Esvaziar',
                          onConfirm: async () => {
                            await emptyTrash();
                            await refreshOverview();
                            showToast('Lixeira esvaziada.');
                          },
                        })
                      }
                      className="h-9 px-3.5 rounded-full text-xs font-semibold bg-red-600 hover:bg-red-700 text-white whitespace-nowrap flex items-center gap-1.5"
                    >
                      <Trash2 size={14} />
                      <span>Esvaziar</span>
                    </button>
                  )}

                  {/* Sort floating popover */}
                  <div className="relative" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showSortMenu;
                        closeAllMenus();
                        setShowSortMenu(next);
                      }}
                      aria-label="Ordenar arquivos"
                      title="Ordenar"
                      className="h-9 w-9 sm:w-auto sm:px-3.5 rounded-full floating-panel text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[var(--bg-hover)] whitespace-nowrap transition-colors"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <ArrowDownUp size={14} />
                      <span className="hidden sm:inline">Ordenar</span>
                    </button>
                    {showSortMenu && (
                      <div className="absolute right-0 top-11 z-30 w-52 rounded-2xl floating-popover py-1.5 animate-fade-in">
                        {(
                          [
                            { f: 'updatedAt', label: 'Mais recentes' },
                            { f: 'name', label: 'Nome (A–Z)' },
                            { f: 'sizeBytes', label: 'Tamanho' },
                            { f: 'category', label: 'Categoria' },
                          ] as Array<{ f: CloudSortField; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.f}
                            type="button"
                            onClick={() => {
                              if (sortField === opt.f) {
                                setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
                              } else {
                                setSortField(opt.f);
                                setSortDirection(opt.f === 'name' ? 'asc' : 'desc');
                              }
                              setShowSortMenu(false);
                            }}
                            className="w-full px-3.5 py-2.5 text-xs font-medium flex items-center justify-between hover:bg-[var(--bg-hover)]"
                            style={{
                              color: sortField === opt.f ? 'var(--accent)' : 'var(--text-primary)',
                            }}
                          >
                            <span>{opt.label}</span>
                            {sortField === opt.f && (
                              <span className="font-mono text-[10px]">
                                {sortDirection === 'asc' ? '↑' : '↓'}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 7-Mode View floating popover */}
                  <div className="relative" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showViewMenu;
                        closeAllMenus();
                        setShowViewMenu(next);
                      }}
                      aria-label="Mudar formato da grade"
                      title="Formato da grade"
                      className="h-9 px-3.5 rounded-full floating-panel text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--bg-hover)] whitespace-nowrap transition-colors"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <CurrentViewIcon size={14} />
                      <span>{currentViewMeta.shortLabel}</span>
                    </button>
                    {showViewMenu && (
                      <div className="absolute right-0 top-11 z-30 w-60 rounded-3xl floating-popover p-1.5 animate-fade-in">
                        <p className="px-3 py-1.5 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                          Formato de visualização
                        </p>
                        {VIEW_MODE_OPTIONS.map((opt) => {
                          const Icon = viewModeIcon(opt.id);
                          const active = viewMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setViewMode(opt.id);
                                setShowViewMenu(false);
                                void handleUpdatePreferences({ defaultViewMode: opt.id });
                              }}
                              className="w-full px-2.5 py-2 rounded-2xl flex items-center gap-2.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                              style={{
                                backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                                color: active ? 'var(--accent)' : 'var(--text-primary)',
                              }}
                            >
                              <Icon size={15} />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold">{opt.label}</p>
                                <p className="text-[11px] opacity-70">{opt.description}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Airy Category Quick-Filter Bar + Clear Filter */}
              {isFileBrowseSection && section !== 'trash' && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'folders', label: 'Pastas' },
                      { id: 'image', label: 'Imagens' },
                      { id: 'video', label: 'Vídeos' },
                      { id: 'pdf', label: 'PDFs' },
                      { id: 'text', label: 'Documentos' },
                      { id: 'code', label: 'Código' },
                      { id: 'audio', label: 'Áudios' },
                      { id: 'archive', label: 'Compactados' },
                    ] as Array<{ id: 'all' | 'folders' | CloudFileCategory; label: string }>
                  ).map((item) => {
                    const active = categoryFilter === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setCategoryFilter(item.id)}
                        className={`h-8 px-3.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                          active ? 'font-semibold shadow-sm' : 'hover:bg-[var(--bg-hover)]'
                        }`}
                        style={{
                          backgroundColor: active ? 'var(--accent)' : 'var(--bg-subtle)',
                          color: active ? '#FFFFFF' : 'var(--text-secondary)',
                        }}
                      >
                        {item.label}
                      </button>
                    );
                  })}

                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setCategoryFilter('all');
                        setSearchQuery('');
                      }}
                      className="h-8 px-2.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 flex items-center gap-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <X size={12} />
                      <span>Limpar</span>
                    </button>
                  )}
                </div>
              )}

              {/* Empty state OR 7-Mode File Views */}
              {isFileBrowseSection &&
              visibleData.folders.length === 0 &&
              visibleData.files.length === 0 ? (
                <div className="floating-panel rounded-[28px] p-14 md:p-20 text-center space-y-4">
                  <div
                    className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <Cloud size={26} />
                  </div>
                  <div className="space-y-1 max-w-sm mx-auto">
                    <p className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                      {hasActiveFilter
                        ? 'Nenhum item neste filtro'
                        : section === 'trash'
                        ? 'A lixeira está vazia'
                        : section === 'starred'
                        ? 'Nenhum favorito ainda'
                        : 'Esta pasta está vazia'}
                    </p>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {hasActiveFilter
                        ? 'Limpe a busca ou troque a categoria acima.'
                        : section === 'drive'
                        ? 'Use a barra flutuante abaixo para enviar arquivos ou criar pastas.'
                        : 'Os itens aparecerão aqui automaticamente.'}
                    </p>
                  </div>
                </div>
              ) : (
                <FileViews
                  viewMode={viewMode}
                  folders={visibleData.folders}
                  allFolders={allFolders}
                  files={visibleData.files}
                  allFiles={allFiles}
                  currentFolderId={currentFolderId}
                  folderStyle={prefs.folderStyle}
                  folderSize={prefs.folderSize}
                  showFolderCounts={prefs.showFolderCounts}
                  showFolderStar={prefs.showFolderStar}
                  fileThumbRatio={prefs.fileThumbRatio}
                  showExtensions={prefs.showFileExtensions}
                  showFileDate={prefs.showFileDate}
                  showFileSize={prefs.showFileSize}
                  showFileCategoryBadge={prefs.showFileCategoryBadge}
                  showCodeIntegrityBadge={prefs.showCodeIntegrityBadge}
                  isTrash={section === 'trash'}
                  selectedFolderIds={selectedFolderIds}
                  selectedFileIds={selectedFileIds}
                  onToggleSelectFolder={(id) =>
                    setSelectedFolderIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    })
                  }
                  onToggleSelectFile={(id) =>
                    setSelectedFileIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    })
                  }
                  onOpenFolder={(folder) => {
                    if (section === 'trash') return;
                    setSection('drive');
                    setCurrentFolderId(folder.id);
                    clearSelection();
                  }}
                  onOpenFile={(file) => setPreviewFile(file)}
                  onEditFolder={(folder) =>
                    setFolderModal({ open: true, mode: 'edit', folder })
                  }
                  onDownloadFolderZip={(folder) =>
                    void handleDownloadFolderZip(folder.id, folder.name)
                  }
                  onShareFile={(file) => setShareModalFile(file)}
                  onDownloadFile={(file) => void downloadOwnerFile(file)}
                  onToggleStarFolder={async (folder) => {
                    await updateFolder(folder.id, { starred: !folder.starred });
                    await refreshOverview();
                  }}
                  onToggleStarFile={async (file) => {
                    await updateFileMeta(file.id, { starred: !file.starred });
                    await refreshOverview();
                  }}
                  onMoveFolder={(folder) =>
                    setMoveTarget({
                      fileIds: [],
                      folderIds: [folder.id],
                      excludeFolderIds: collectDescendantFolderIds(allFolders, folder.id),
                    })
                  }
                  onMoveFile={(file) =>
                    setMoveTarget({
                      fileIds: [file.id],
                      folderIds: [],
                      excludeFolderIds: new Set(),
                    })
                  }
                  onRenameFile={(file) => setRenameTarget({ type: 'file', item: file })}
                  onDuplicateFile={async (file) => {
                    try {
                      const copy = await duplicateFile(file.id);
                      await refreshOverview();
                      showToast(`Cópia “${copy.name}” criada.`);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Erro ao duplicar arquivo.');
                    }
                  }}
                  onTrashFolder={async (folder) => {
                    await updateFolder(folder.id, { trashed: true });
                    await refreshOverview();
                    showToast(`Pasta “${folder.name}” movida para a lixeira.`);
                  }}
                  onTrashFile={async (file) => {
                    await updateFileMeta(file.id, { trashed: true });
                    await refreshOverview();
                    showToast(`“${file.name}” movido para a lixeira.`);
                  }}
                  onRestoreFolder={async (folder) => {
                    await updateFolder(folder.id, { trashed: false });
                    await refreshOverview();
                    showToast(`Pasta “${folder.name}” restaurada.`);
                  }}
                  onRestoreFile={async (file) => {
                    await updateFileMeta(file.id, { trashed: false });
                    await refreshOverview();
                    showToast(`“${file.name}” restaurado.`);
                  }}
                  onDeleteFolderForever={(folder) =>
                    setConfirmTarget({
                      title: 'Excluir pasta definitivamente?',
                      message: `A pasta “${folder.name}” e todos os arquivos dentro dela serão apagados para sempre.`,
                      confirmLabel: 'Excluir para sempre',
                      onConfirm: async () => {
                        await deleteFolderPermanent(folder.id);
                        await refreshOverview();
                        showToast('Pasta excluída.');
                      },
                    })
                  }
                  onDeleteFileForever={(file) =>
                    setConfirmTarget({
                      title: 'Excluir arquivo definitivamente?',
                      message: `“${file.name}” será removido permanentemente do cofre.`,
                      confirmLabel: 'Excluir para sempre',
                      onConfirm: async () => {
                        await deleteFilePermanent(file.id);
                        await refreshOverview();
                        showToast('Arquivo excluído.');
                      },
                    })
                  }
                  onDropFileOnFolder={async (fileId, folderId) => {
                    await updateFileMeta(fileId, { folderId });
                    await refreshOverview();
                    showToast('Arquivo movido para a pasta.');
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* ================= FLOATING BULK SELECTION BAR ================= */}
      {selectionCount > 0 && (
        <div
          role="region"
          aria-label="Ações em lote"
          className="fixed bottom-[78px] md:bottom-[74px] left-1/2 -translate-x-1/2 z-40 px-2 py-1.5 rounded-full floating-dock flex items-center gap-1.5 animate-sheet-up whitespace-nowrap"
        >
          <span className="pl-2.5 pr-1 text-xs font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
            {selectionCount} {selectionCount === 1 ? 'item' : 'itens'}
          </span>
          {section === 'trash' ? (
            <button
              type="button"
              onClick={async () => {
                await runBulkAction({
                  action: 'restore',
                  fileIds: Array.from(selectedFileIds),
                  folderIds: Array.from(selectedFolderIds),
                });
                clearSelection();
                await refreshOverview();
                showToast('Itens restaurados.');
              }}
              className="h-8 px-3 rounded-full text-xs font-semibold btn-accent"
            >
              Restaurar
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  const exclude = new Set<string>();
                  for (const fid of selectedFolderIds) {
                    for (const d of collectDescendantFolderIds(allFolders, fid)) {
                      exclude.add(d);
                    }
                  }
                  setMoveTarget({
                    fileIds: Array.from(selectedFileIds),
                    folderIds: Array.from(selectedFolderIds),
                    excludeFolderIds: exclude,
                  });
                }}
                aria-label="Mover selecionados"
                title="Mover"
                className="h-8 px-3 rounded-full text-xs font-semibold flex items-center gap-1 hover:bg-[var(--bg-hover)]"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
              >
                <FolderInput size={13} />
                <span>Mover</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await runBulkAction({
                    action: 'trash',
                    fileIds: Array.from(selectedFileIds),
                    folderIds: Array.from(selectedFolderIds),
                  });
                  clearSelection();
                  await refreshOverview();
                  showToast('Movidos para a lixeira.');
                }}
                aria-label="Excluir selecionados"
                title="Mover para lixeira"
                className="h-8 px-3 rounded-full text-xs font-semibold bg-red-600 text-white"
              >
                Excluir
              </button>
            </>
          )}
          <button
            type="button"
            onClick={clearSelection}
            aria-label="Limpar seleção"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* ================= DESKTOP SINGLE FLOATING CREATION & TOOLS DOCK ================= */}
      {/* ZERO duplicated buttons: Upload, New Folder, New Note & Tools live EXCLUSIVELY here */}
      <div
        aria-label="Barra flutuante de criação e ferramentas"
        className="hidden md:flex fixed bottom-6 left-1/2 -translate-x-1/2 z-30 items-center gap-1.5 p-1.5 rounded-full floating-dock"
      >
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Enviar arquivo (U)"
          aria-label="Enviar arquivo"
          className="h-10 px-4 rounded-full btn-accent text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition-transform whitespace-nowrap"
        >
          <Upload size={15} />
          <span>Enviar</span>
        </button>

        <button
          type="button"
          onClick={() => folderInputRef.current?.click()}
          title="Enviar pasta completa"
          aria-label="Enviar pasta completa"
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)] active:scale-95 transition-all"
          style={{ color: 'var(--text-primary)' }}
        >
          <FolderUp size={17} />
        </button>

        <button
          type="button"
          onClick={() => setFolderModal({ open: true, mode: 'create', folder: null })}
          title="Nova pasta personalizada"
          aria-label="Nova pasta"
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)] active:scale-95 transition-all"
          style={{ color: 'var(--text-primary)' }}
        >
          <FolderPlus size={17} />
        </button>

        <button
          type="button"
          onClick={() => setNoteModalOpen(true)}
          title="Nova nota (N)"
          aria-label="Nova nota"
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)] active:scale-95 transition-all"
          style={{ color: 'var(--text-primary)' }}
        >
          <FilePlus2 size={17} />
        </button>

        <div className="w-px h-5 mx-0.5" style={{ backgroundColor: 'var(--border-color)' }} />

        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => {
              const next = !showToolsMenu;
              closeAllMenus();
              setShowToolsMenu(next);
            }}
            title="Ferramentas"
            aria-label="Abrir ferramentas"
            className="h-10 px-3.5 rounded-full flex items-center gap-1.5 text-xs font-semibold hover:bg-[var(--bg-hover)] active:scale-95 transition-all whitespace-nowrap"
            style={{
              backgroundColor: showToolsMenu ? 'var(--accent-soft)' : 'transparent',
              color: showToolsMenu ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            <Wrench size={15} />
            <span>Ferramentas</span>
          </button>

          {showToolsMenu && (
            <div className="absolute right-0 bottom-14 z-40 w-64 rounded-3xl floating-popover p-2 space-y-0.5 animate-sheet-up">
              <p
                className="px-3 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Ações rápidas
              </p>
              <ToolMenuItem
                icon={FolderKanban}
                label="Auto-organizar por tipo"
                onClick={() => {
                  setShowToolsMenu(false);
                  setToolsSuite({ open: true, tab: 'organize' });
                }}
              />
              <ToolMenuItem
                icon={Replace}
                label="Renomear em lote"
                onClick={() => {
                  setShowToolsMenu(false);
                  setToolsSuite({ open: true, tab: 'batch' });
                }}
              />
              <ToolMenuItem
                icon={Copy}
                label="Duplicados e limpeza"
                onClick={() => {
                  setShowToolsMenu(false);
                  setToolsSuite({ open: true, tab: 'cleanup' });
                }}
              />
              <ToolMenuItem
                icon={Share2}
                label="Saúde dos links"
                onClick={() => {
                  setShowToolsMenu(false);
                  setToolsSuite({ open: true, tab: 'links' });
                }}
              />
              {isFileBrowseSection && (
                <ToolMenuItem
                  icon={CheckSquare}
                  label="Selecionar tudo na tela"
                  onClick={() => {
                    setShowToolsMenu(false);
                    handleSelectAllVisible();
                  }}
                />
              )}
              <div className="h-px my-1" style={{ backgroundColor: 'var(--border-color)' }} />
              <ToolMenuItem
                icon={Sparkles}
                label="Central de Ferramentas"
                shortcut="T"
                onClick={() => {
                  setShowToolsMenu(false);
                  setToolsSuite({ open: true, tab: 'organize' });
                }}
              />
              <ToolMenuItem
                icon={Search}
                label="Busca rápida"
                shortcut="⌘K"
                onClick={() => {
                  setShowToolsMenu(false);
                  setCommandPaletteOpen(true);
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* ================= MOBILE FLOATING CAPSULE NAVIGATION (58px + 10px gap) ================= */}
      {/* Combined mobile chrome: (8 + 46 = 54px) + (10 + 58 = 68px) = 122px (14.4% of 844px <= 15%) */}
      <nav
        aria-label="Navegação móvel"
        className="md:hidden fixed bottom-2.5 left-4 right-4 z-40 h-[58px] px-2 rounded-full floating-dock grid grid-cols-5 items-center"
      >
        <MobileTab
          icon={Cloud}
          label="Drive"
          active={section === 'drive'}
          onClick={() => {
            setSection('drive');
            clearSelection();
          }}
        />
        <MobileTab
          icon={Share2}
          label="Links"
          active={section === 'shared'}
          onClick={() => setSection('shared')}
        />
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={() => setShowCreateSheet(true)}
            aria-label="Ações e ferramentas"
            className="w-11 h-11 rounded-full btn-accent flex items-center justify-center shadow-md active:scale-95 transition-transform"
          >
            <Plus size={21} strokeWidth={2.4} />
          </button>
        </div>
        <MobileTab
          icon={Activity}
          label="Acessos"
          active={section === 'activity'}
          onClick={() => setSection('activity')}
        />
        <MobileTab
          icon={Settings}
          label="Ajustes"
          active={section === 'settings'}
          onClick={() => setSection('settings')}
        />
      </nav>

      {/* Mobile Floating Actions, Navigation & Tools Sheet */}
      {showCreateSheet && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end p-2.5 animate-fade-in"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowCreateSheet(false);
          }}
        >
          <div className="w-full rounded-3xl floating-popover p-4 pb-5 space-y-3 animate-sheet-up max-h-[82dvh] overflow-y-auto">
            <div className="flex items-center justify-between px-1">
              <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Criar e ferramentas
              </p>
              <button
                type="button"
                onClick={() => setShowCreateSheet(false)}
                aria-label="Fechar"
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
              >
                <X size={15} />
              </button>
            </div>

            {/* Primary creation grid */}
            <div className="grid grid-cols-4 gap-1.5">
              <SheetGridAction
                icon={Upload}
                label="Arquivos"
                accent
                onClick={() => {
                  setShowCreateSheet(false);
                  fileInputRef.current?.click();
                }}
              />
              <SheetGridAction
                icon={FolderUp}
                label="Pasta"
                onClick={() => {
                  setShowCreateSheet(false);
                  folderInputRef.current?.click();
                }}
              />
              <SheetGridAction
                icon={FolderPlus}
                label="Criar"
                onClick={() => {
                  setShowCreateSheet(false);
                  setFolderModal({ open: true, mode: 'create', folder: null });
                }}
              />
              <SheetGridAction
                icon={FilePlus2}
                label="Nota"
                onClick={() => {
                  setShowCreateSheet(false);
                  setNoteModalOpen(true);
                }}
              />
            </div>

            {/* Secondary sections not on bottom capsule */}
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {[
                { id: 'recent' as const, label: 'Recentes', icon: Clock },
                { id: 'starred' as const, label: 'Favoritos', icon: Star },
                { id: 'storage' as const, label: 'Espaço', icon: HardDrive },
                { id: 'trash' as const, label: 'Lixeira', icon: Trash2 },
              ].map((nav) => {
                const Icon = nav.icon;
                return (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => {
                      setShowCreateSheet(false);
                      setSection(nav.id);
                      clearSelection();
                    }}
                    className="py-2.5 rounded-2xl flex flex-col items-center gap-1 hover:bg-[var(--bg-hover)]"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
                  >
                    <Icon size={16} />
                    <span className="text-[11px] font-medium">{nav.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Useful floating tools */}
            <div className="space-y-1 pt-1" style={{ borderTop: '1px solid var(--border-color)' }}>
              <ToolMenuItem
                icon={FolderKanban}
                label="Auto-organizar arquivos por tipo"
                onClick={() => {
                  setShowCreateSheet(false);
                  setToolsSuite({ open: true, tab: 'organize' });
                }}
              />
              <ToolMenuItem
                icon={Replace}
                label="Renomear arquivos em lote"
                onClick={() => {
                  setShowCreateSheet(false);
                  setToolsSuite({ open: true, tab: 'batch' });
                }}
              />
              <ToolMenuItem
                icon={Copy}
                label="Detector de duplicados e limpeza"
                onClick={() => {
                  setShowCreateSheet(false);
                  setToolsSuite({ open: true, tab: 'cleanup' });
                }}
              />
              <ToolMenuItem
                icon={Search}
                label="Busca rápida de arquivos e comandos"
                onClick={() => {
                  setShowCreateSheet(false);
                  setCommandPaletteOpen(true);
                }}
              />
              <ToolMenuItem
                icon={Sparkles}
                label="Abrir Central de Ferramentas"
                onClick={() => {
                  setShowCreateSheet(false);
                  setToolsSuite({ open: true, tab: 'data' });
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Upload Progress Queue */}
      {uploads.length > 0 && (
        <div className="fixed bottom-20 md:bottom-20 right-4 z-40 w-80 max-w-[calc(100vw-2rem)] space-y-2">
          {uploads.map((u) => (
            <div key={u.id} className="floating-popover rounded-2xl p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold truncate flex-1">{u.name}</span>
                <span className="font-mono tabular-nums shrink-0" style={{ color: u.status === 'done' ? '#10B981' : u.status === 'error' ? '#EF4444' : 'var(--text-muted)' }}>
                  {u.status === 'done' ? 'Salvo' : u.status === 'error' ? 'Erro' : `${u.progress}%`}
                </span>
                {u.status === 'uploading' && u.onCancel && (
                  <button
                    type="button"
                    onClick={u.onCancel}
                    aria-label={`Cancelar envio de ${u.name}`}
                    className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)] shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              <div className="h-1.5 rounded-full overflow-hidden surface-subtle">
                <div
                  className={`h-full transition-all ${
                    u.status === 'error' ? 'bg-red-500' : u.status === 'done' ? 'bg-emerald-500' : ''
                  }`}
                  style={{
                    width: `${u.progress}%`,
                    backgroundColor: u.status === 'uploading' ? 'var(--accent)' : undefined,
                  }}
                />
              </div>
              {(u.detail || u.sizeBytes !== undefined) && (
                <div className="flex items-center justify-between gap-2 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  <span className="truncate">{u.detail || ''}</span>
                  {u.sizeBytes !== undefined && (
                    <span className="font-mono tabular-nums shrink-0">
                      {formatBytes(u.sizeBytes)}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-[78px] md:bottom-[76px] left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold shadow-xl animate-fade-in whitespace-nowrap"
        >
          {toast}
        </div>
      )}

      {/* ================= FLOATING MODALS & TOOLS ================= */}
      <CommandPaletteModal
        open={commandPaletteOpen}
        folders={allFolders}
        files={allFiles}
        isDark={isDark}
        onClose={() => setCommandPaletteOpen(false)}
        onNavigateSection={(sec) => {
          setSection(sec);
          clearSelection();
        }}
        onOpenFolder={(folder) => {
          setSection('drive');
          setCurrentFolderId(folder.id);
          clearSelection();
        }}
        onOpenFile={(file) => setPreviewFile(file)}
        onSetViewMode={(mode) => {
          setViewMode(mode);
          void handleUpdatePreferences({ defaultViewMode: mode });
        }}
        onToggleTheme={() =>
          void handleUpdatePreferences({ theme: isDark ? 'light' : 'dark' })
        }
        onUpload={() => fileInputRef.current?.click()}
        onNewFolder={() => setFolderModal({ open: true, mode: 'create', folder: null })}
        onNewNote={() => setNoteModalOpen(true)}
        onExportCatalog={handleExportCatalog}
        onOpenDiagnostics={() => setDiagnosticsOpen(true)}
      />

      <VaultDiagnosticsModal
        open={diagnosticsOpen}
        files={allFiles}
        folders={allFolders}
        shares={allShares}
        summary={summary}
        onClose={() => setDiagnosticsOpen(false)}
        onOpenSection={(sec) => setSection(sec)}
        onExportCatalog={handleExportCatalog}
      />

      <ToolsSuiteModal
        open={toolsSuite.open}
        initialTab={toolsSuite.tab}
        folders={allFolders}
        files={allFiles}
        shares={allShares}
        currentFolderId={section === 'drive' ? currentFolderId : null}
        selectedFileIds={selectedFileIds}
        visibleFiles={visibleData.files}
        visibleFolders={visibleData.folders}
        summary={summary}
        onClose={() => setToolsSuite((prev) => ({ ...prev, open: false }))}
        onOpenFile={(file) => setPreviewFile(file)}
        onNavigateSection={(sec) => {
          setSection(sec);
          clearSelection();
        }}
        onSelectIds={(folderIds, fileIds) => {
          setSelectedFolderIds(folderIds);
          setSelectedFileIds(fileIds);
        }}
        onCreateFolder={createFolder}
        onCreateNote={async (payload) => {
          const isTxt = payload.name.toLowerCase().endsWith('.txt');
          const cleanTitle = payload.name.replace(/\.(md|txt)$/i, '');
          await createNote({
            title: cleanTitle || payload.name,
            format: isTxt ? 'txt' : 'md',
            content: payload.content,
            folderId: payload.folderId,
          });
        }}
        onUpdateFile={async (id, patch) => {
          await updateFileMeta(id, patch);
        }}
        onUpdateShare={async (id, patch) => {
          await updateShareLink(id, patch);
        }}
        onDeleteShare={async (id) => {
          await deleteShareLink(id);
        }}
        onEmptyTrash={async () => {
          await emptyTrash();
        }}
        onExportJson={handleExportCatalog}
        onExportCsv={handleExportCsv}
        onRefresh={refreshOverview}
        onToast={showToast}
      />

      <FolderCustomizerModal
        open={folderModal.open}
        mode={folderModal.mode}
        initialFolder={folderModal.folder}
        folderStyle={prefs.folderStyle}
        onClose={() => setFolderModal({ open: false, mode: 'create', folder: null })}
        onSave={async (payload) => {
          if (folderModal.mode === 'create') {
            await createFolder({ ...payload, parentId: currentFolderId });
            showToast(`Pasta “${payload.name}” criada.`);
          } else if (folderModal.folder) {
            await updateFolder(folderModal.folder.id, payload);
            showToast(`Pasta “${payload.name}” atualizada.`);
          }
          await refreshOverview();
        }}
      />

      <NewNoteModal
        open={noteModalOpen}
        folders={allFolders}
        defaultFolderId={section === 'drive' ? currentFolderId : null}
        onClose={() => setNoteModalOpen(false)}
        onCreate={async (payload) => {
          const targetFolderId =
            payload.folderId !== undefined
              ? payload.folderId
              : section === 'drive'
              ? currentFolderId
              : null;
          await createNote({
            ...payload,
            folderId: targetFolderId,
          });
          await refreshOverview();
          showToast(
            payload.tags?.includes('link')
              ? 'Link salvo e preservado na sua nuvem.'
              : 'Nota preservada na sua nuvem.'
          );
        }}
      />

      <FilePreviewModal
        file={previewFile}
        siblingFiles={visibleData.files}
        onNavigateFile={(next) => setPreviewFile(next)}
        onClose={() => setPreviewFile(null)}
        onShare={(f) => {
          setPreviewFile(null);
          setShareModalFile(f);
        }}
        onToggleStar={async (f) => {
          const updated = await updateFileMeta(f.id, { starred: !f.starred });
          setPreviewFile(updated);
          await refreshOverview();
        }}
        onFileUpdated={(updated) => {
          setPreviewFile(updated);
          void refreshOverview();
          showToast('Alterações salvas e verificadas.');
        }}
      />

      <ShareModal
        file={shareModalFile}
        shares={allShares}
        accessLogs={allLogs}
        ownerPreferences={user.preferences}
        onClose={() => setShareModalFile(null)}
        onChanged={refreshOverview}
        onOpenPublicPreview={(token) => {
          setShareModalFile(null);
          window.location.hash = `/share/${token}`;
          setShareToken(token);
        }}
      />

      <RenameModal
        open={Boolean(renameTarget)}
        itemLabel="arquivo"
        initialName={renameTarget?.item.name || ''}
        initialDescription={renameTarget?.item.description || ''}
        onClose={() => setRenameTarget(null)}
        onSave={async (name, description) => {
          if (!renameTarget) return;
          await updateFileMeta(renameTarget.item.id, { name, description });
          await refreshOverview();
          showToast('Arquivo atualizado.');
        }}
      />

      <MoveModal
        open={Boolean(moveTarget)}
        folders={allFolders}
        excludeFolderIds={moveTarget?.excludeFolderIds}
        folderStyle={prefs.folderStyle}
        onClose={() => setMoveTarget(null)}
        onMove={async (targetFolderId) => {
          if (!moveTarget) return;
          await runBulkAction({
            action: 'move',
            fileIds: moveTarget.fileIds,
            folderIds: moveTarget.folderIds,
            targetFolderId,
          });
          clearSelection();
          await refreshOverview();
          showToast('Itens movidos com sucesso.');
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(confirmTarget)}
        title={confirmTarget?.title || ''}
        message={confirmTarget?.message || ''}
        confirmLabel={confirmTarget?.confirmLabel}
        onClose={() => setConfirmTarget(null)}
        onConfirm={async () => {
          if (confirmTarget) await confirmTarget.onConfirm();
        }}
      />

      <AvatarCropperModal
        open={Boolean(avatarCropFile)}
        file={avatarCropFile}
        onClose={() => setAvatarCropFile(null)}
        onConfirm={async (dataUrl) => {
          const updated = await updateProfile({ avatarUrl: dataUrl });
          setUser(updated);
          showToast('Foto de perfil atualizada!');
        }}
      />

      {/* Desktop Marquee / Lasso selection rectangle */}
      {lassoRect && lassoRect.w > 4 && lassoRect.h > 4 && (
        <div
          aria-hidden="true"
          className="fixed z-40 pointer-events-none rounded-lg"
          style={{
            left: `${lassoRect.x}px`,
            top: `${lassoRect.y}px`,
            width: `${lassoRect.w}px`,
            height: `${lassoRect.h}px`,
            backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)',
            border: '1.5px solid var(--accent)',
          }}
        />
      )}

      {/* Global Right-Click Floating Context Menu */}
      <ContextMenu
        open={contextMenu.open}
        x={contextMenu.x}
        y={contextMenu.y}
        title={contextMenuTitle}
        items={contextMenuItems}
        onClose={() => setContextMenu((prev) => ({ ...prev, open: false }))}
      />
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: prefs.reducedMotion ? 'auto' : 'smooth' })}
          aria-label="Voltar ao topo"
          title="Voltar ao topo"
          className="fixed right-4 bottom-24 md:bottom-8 z-30 w-10 h-10 rounded-full floating-bubble flex items-center justify-center transition-transform active:scale-95 hover:border-[var(--border-strong)] cursor-pointer"
          style={{ color: 'var(--text-primary)' }}
        >
          <ArrowUp size={17} />
        </button>
      )}
      <OfflineIndicator />
    </div>
  );
}

const MobileTab: React.FC<{
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  active: boolean;
  onClick: () => void;
}> = ({ icon: Icon, label, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex flex-col items-center justify-center min-h-[44px] gap-0.5 transition-colors"
    style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
  >
    <Icon size={19} />
    <span className="text-[10px] font-semibold tracking-tight">{label}</span>
  </button>
);

const ToolMenuItem: React.FC<{
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  shortcut?: string;
  onClick: () => void;
}> = ({ icon: Icon, label, shortcut, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full h-10 px-3 rounded-2xl flex items-center justify-between gap-2.5 text-left text-xs font-medium hover:bg-[var(--bg-hover)] transition-colors"
    style={{ color: 'var(--text-primary)' }}
  >
    <span className="flex items-center gap-2.5 min-w-0">
      <Icon size={15} />
      <span className="truncate">{label}</span>
    </span>
    {shortcut && (
      <kbd
        className="text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0"
        style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
      >
        {shortcut}
      </kbd>
    )}
  </button>
);

const SheetGridAction: React.FC<{
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  accent?: boolean;
  onClick: () => void;
}> = ({ icon: Icon, label, accent, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`py-3.5 rounded-2xl flex flex-col items-center justify-center gap-1.5 text-xs font-semibold active:scale-95 transition-transform ${
      accent ? 'btn-accent shadow-sm' : 'hover:bg-[var(--bg-hover)]'
    }`}
    style={accent ? undefined : { backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
  >
    <Icon size={18} />
    <span>{label}</span>
  </button>
);

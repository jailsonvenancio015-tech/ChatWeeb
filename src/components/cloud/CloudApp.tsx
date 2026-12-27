import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  ChevronRight,
  Clock,
  Cloud,
  Copy,
  Download,
  File,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Folder,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List,
  Loader2,
  Menu,
  Moon,
  MoreHorizontal,
  Move,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Star,
  Sun,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import type {
  CloudFile,
  CloudFileCategory,
  CloudFolder,
  CloudSection,
  CloudShareRecord,
  CloudSortDirection,
  CloudSortField,
  CloudStorageSummary,
  CloudUserAccount,
} from '../../types/cloud';
import {
  buildBreadcrumbs,
  CLOUD_CATEGORY_COLORS,
  CLOUD_CATEGORY_LABELS,
  CLOUD_QUOTA_BYTES,
  computeStorageSummary,
  filterAndSortFiles,
  formatBytes,
  formatRelativePtBr,
  isDangerousInlineMime,
} from '../../utils/cloudStorage';
import {
  createCloudFolder,
  createCloudNote,
  deleteCloudFilePermanent,
  deleteCloudFolderPermanent,
  duplicateCloudFile,
  emptyCloudTrash,
  fetchAuthMe,
  fetchCloudOverview,
  getCloudFileTicket,
  getStoredToken,
  rememberSavedAccount,
  runBulkCloudAction,
  setStoredToken,
  updateCloudFile,
  updateCloudFolder,
  uploadFileWithProgress,
} from './cloudApi';
import { CloudAuthScreen } from './CloudAuthScreen';
import {
  AccountModal,
  ConfirmDeleteModal,
  MoveModal,
  NewFolderModal,
  NewNoteModal,
  RenameModal,
  ShareModal,
} from './CloudModals';
import { CloudPreviewModal } from './CloudPreviewModal';

interface UploadTask {
  id: string;
  name: string;
  progress: number;
  status: 'uploading' | 'done' | 'error';
  error?: string;
}

const PREFS_KEY = 'pappo-cloud-prefs';

function loadThemePref(): 'light' | 'dark' {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') as { theme?: string };
    return raw.theme === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function applyThemeDom(theme: 'light' | 'dark'): void {
  document.documentElement.setAttribute('data-theme', theme);
  if (theme === 'dark') document.documentElement.classList.add('dark');
  else document.documentElement.classList.remove('dark');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'dark' ? '#0f172a' : '#ffffff');
  }
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ theme }));
  } catch {
    // ignore
  }
}

function CategoryIcon({
  category,
  className = 'h-5 w-5',
}: {
  category: CloudFileCategory;
  className?: string;
}) {
  switch (category) {
    case 'image':
      return <FileImage className={className} style={{ color: CLOUD_CATEGORY_COLORS.image }} />;
    case 'video':
      return <FileVideo className={className} style={{ color: CLOUD_CATEGORY_COLORS.video }} />;
    case 'pdf':
      return <FileText className={className} style={{ color: CLOUD_CATEGORY_COLORS.pdf }} />;
    case 'text':
      return <FileText className={className} style={{ color: CLOUD_CATEGORY_COLORS.text }} />;
    case 'audio':
      return <FileAudio className={className} style={{ color: CLOUD_CATEGORY_COLORS.audio }} />;
    case 'archive':
      return <Archive className={className} style={{ color: CLOUD_CATEGORY_COLORS.archive }} />;
    default:
      return <File className={className} style={{ color: CLOUD_CATEGORY_COLORS.other }} />;
  }
}

const CloudImageThumb: React.FC<{
  token: string;
  file: CloudFile;
}> = ({ token, file }) => {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    if (file.category !== 'image' || isDangerousInlineMime(file.mimeType, file.name)) {
      return;
    }
    void getCloudFileTicket(token, file.id)
      .then((res) => {
        if (active) setSrc(res.previewUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [token, file.id, file.category, file.mimeType, file.name]);

  if (file.category === 'image' && src && !failed) {
    return (
      <img
        src={src}
        alt={file.name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    );
  }

  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-slate-50 dark:bg-slate-800/70">
      <CategoryIcon category={file.category} className="h-8 w-8" />
      <span className="font-mono text-[11px] font-medium uppercase text-slate-400">
        {file.extension || CLOUD_CATEGORY_LABELS[file.category]}
      </span>
    </div>
  );
};

export const CloudApp: React.FC = () => {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [account, setAccount] = useState<CloudUserAccount | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(() => Boolean(getStoredToken()));

  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadThemePref());
  const [section, setSection] = useState<CloudSection>('drive');
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [categoryFilter, setCategoryFilter] = useState<CloudFileCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<CloudSortField>('updatedAt');
  const [sortDir, setSortDir] = useState<CloudSortDirection>('desc');

  const [folders, setFolders] = useState<CloudFolder[]>([]);
  const [files, setFiles] = useState<CloudFile[]>([]);
  const [sharesSent, setSharesSent] = useState<CloudShareRecord[]>([]);
  const [sharedWithMe, setSharedWithMe] = useState<
    Array<{ share: CloudShareRecord; file: CloudFile }>
  >([]);
  const [summary, setSummary] = useState<CloudStorageSummary>(() =>
    computeStorageSummary([], [], CLOUD_QUOTA_BYTES)
  );
  const [dataLoading, setDataLoading] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone?: 'ok' | 'error' } | null>(null);

  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [selectedFolderIds, setSelectedFolderIds] = useState<Set<string>>(new Set());
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileFabOpen, setMobileFabOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [uploads, setUploads] = useState<UploadTask[]>([]);

  // Modals
  const [previewTarget, setPreviewTarget] = useState<{ file: CloudFile; isOwner: boolean } | null>(
    null
  );
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [showNewNote, setShowNewNote] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [renameTarget, setRenameTarget] = useState<
    | { kind: 'file'; item: CloudFile }
    | { kind: 'folder'; item: CloudFolder }
    | null
  >(null);
  const [moveTarget, setMoveTarget] = useState<{
    fileIds: string[];
    folderIds: string[];
  } | null>(null);
  const [shareTarget, setShareTarget] = useState<CloudFile | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    description: string;
    confirmLabel?: string;
    action: () => Promise<void>;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);

  const showToast = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  }, []);

  useEffect(() => {
    applyThemeDom(theme);
  }, [theme]);

  useEffect(() => {
    const closeMenu = () => setMenuOpenId(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  useEffect(() => {
    const isTouch =
      window.matchMedia?.('(pointer: coarse)').matches ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0;
    document.documentElement.setAttribute('data-touch', isTouch ? 'true' : 'false');
  }, []);

  const loadOverview = useCallback(
    async (activeToken: string, silent = false) => {
      if (!silent) setDataLoading(true);
      try {
        const data = await fetchCloudOverview(activeToken);
        setFolders(data.folders);
        setFiles(data.files);
        setSharesSent(data.sharesSent);
        setSharedWithMe(data.sharedWithMe);
        setSummary(data.summary);
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Erro ao carregar arquivos.', 'error');
        }
      } finally {
        if (!silent) setDataLoading(false);
      }
    },
    [showToast]
  );

  // Verify stored session on boot
  useEffect(() => {
    if (!token) {
      setAuthChecking(false);
      return;
    }
    let cancelled = false;
    void fetchAuthMe(token)
      .then((profile) => {
        if (cancelled) return;
        setAccount(profile);
        rememberSavedAccount({
          id: profile.id,
          appId: profile.appId,
          name: profile.name,
          handle: profile.handle,
          token,
          avatarUrl: profile.avatarUrl,
        });
        return loadOverview(token);
      })
      .catch(() => {
        if (cancelled) return;
        setStoredToken(null);
        setToken(null);
        setAccount(null);
      })
      .finally(() => {
        if (!cancelled) setAuthChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, loadOverview]);

  // Real-time WebSocket updates for multi-tab / multi-device sync
  useEffect(() => {
    if (!token || !account) return;
    let ws: WebSocket | null = null;
    let closed = false;
    let retryTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      ws.onopen = () => {
        ws?.send(JSON.stringify({ type: 'user:subscribe', token, skipSync: true }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            event?: { kind?: string };
          };
          if (msg.type === 'social:push' && msg.event?.kind === 'cloud:updated') {
            void loadOverview(token, true);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!closed) {
          retryTimer = window.setTimeout(connect, 4000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, [token, account, loadOverview]);

  const handleAuthenticated = (newToken: string, profile: CloudUserAccount) => {
    setStoredToken(newToken);
    setToken(newToken);
    setAccount(profile);
    setCurrentFolderId(null);
    setSection('drive');
    rememberSavedAccount({
      id: profile.id,
      appId: profile.appId,
      name: profile.name,
      handle: profile.handle,
      token: newToken,
      avatarUrl: profile.avatarUrl,
    });
  };

  const handleSignOut = () => {
    setStoredToken(null);
    setToken(null);
    setAccount(null);
    setFolders([]);
    setFiles([]);
    setSharesSent([]);
    setSharedWithMe([]);
    setShowAccount(false);
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
  };

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      if (!token) return;
      const incoming = Array.from(fileList);
      if (incoming.length === 0) return;

      const targetFolderId = section === 'drive' ? currentFolderId : null;
      const newTasks: UploadTask[] = incoming.map((f, i) => ({
        id: `up-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        name: f.name,
        progress: 0,
        status: 'uploading',
      }));
      setUploads((prev) => [...newTasks, ...prev].slice(0, 12));

      let succeeded = 0;
      await Promise.all(
        incoming.map(async (file, idx) => {
          const taskId = newTasks[idx].id;
          try {
            await uploadFileWithProgress({
              token,
              file,
              folderId: targetFolderId,
              onProgress: (percent) => {
                setUploads((prev) =>
                  prev.map((t) => (t.id === taskId ? { ...t, progress: percent } : t))
                );
              },
            });
            succeeded += 1;
            setUploads((prev) =>
              prev.map((t) => (t.id === taskId ? { ...t, progress: 100, status: 'done' } : t))
            );
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Erro no envio';
            setUploads((prev) =>
              prev.map((t) => (t.id === taskId ? { ...t, status: 'error', error: msg } : t))
            );
          }
        })
      );

      await loadOverview(token, true);
      if (succeeded > 0) {
        showToast(
          succeeded === 1 ? 'Arquivo salvo na sua nuvem.' : `${succeeded} arquivos salvos na sua nuvem.`
        );
      }
      window.setTimeout(() => {
        setUploads((prev) => prev.filter((t) => t.status === 'uploading' || t.status === 'error'));
      }, 3500);
    },
    [token, section, currentFolderId, loadOverview, showToast]
  );

  // Drag & drop handlers
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current += 1;
    if (e.dataTransfer?.types?.includes('Files')) {
      setDragActive(true);
    }
  };
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setDragActive(false);
    }
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setDragActive(false);
    if (e.dataTransfer?.files?.length) {
      void handleUploadFiles(e.dataTransfer.files);
    }
  };

  const breadcrumbs = useMemo(
    () => (section === 'drive' ? buildBreadcrumbs(folders, currentFolderId) : []),
    [section, folders, currentFolderId]
  );

  const visibleFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let base: CloudFolder[] = [];
    if (section === 'drive') {
      base = q
        ? folders.filter((f) => !f.trashedAt && f.name.toLowerCase().includes(q))
        : folders.filter((f) => !f.trashedAt && f.parentId === currentFolderId);
    } else if (section === 'starred') {
      base = folders.filter((f) => !f.trashedAt && f.starred);
      if (q) base = base.filter((f) => f.name.toLowerCase().includes(q));
    } else if (section === 'trash') {
      base = folders.filter((f) => Boolean(f.trashedAt));
      if (q) base = base.filter((f) => f.name.toLowerCase().includes(q));
    }
    return [...base].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [folders, section, currentFolderId, searchQuery]);

  const visibleFiles = useMemo(() => {
    const q = searchQuery.trim();
    let pool: CloudFile[] = [];
    if (section === 'drive') {
      pool = q
        ? files.filter((f) => !f.trashedAt)
        : files.filter((f) => !f.trashedAt && f.folderId === currentFolderId);
    } else if (section === 'recent') {
      pool = files.filter((f) => !f.trashedAt);
    } else if (section === 'starred') {
      pool = files.filter((f) => !f.trashedAt && f.starred);
    } else if (section === 'trash') {
      pool = files.filter((f) => Boolean(f.trashedAt));
    }
    return filterAndSortFiles({
      files: pool,
      query: q,
      category: categoryFilter,
      sortBy: section === 'recent' && !q ? 'updatedAt' : sortBy,
      direction: section === 'recent' && !q ? 'desc' : sortDir,
    });
  }, [files, section, currentFolderId, searchQuery, categoryFilter, sortBy, sortDir]);

  const totalSelected = selectedFileIds.size + selectedFolderIds.size;
  const clearSelection = () => {
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
  };

  const toggleSelectFile = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectFolder = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDownloadDirect = async (file: CloudFile) => {
    if (!token) return;
    try {
      const { downloadUrl } = await getCloudFileTicket(token, file.id);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao baixar arquivo.', 'error');
    }
  };

  const handleExportBackupIndex = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      account,
      summary,
      folders,
      files,
      sharesSent,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pappo-nuvem-indice-${account?.appId || 'conta'}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Índice JSON exportado.');
  };

  const handleBulkAction = async (
    action: 'star' | 'unstar' | 'trash' | 'restore' | 'delete'
  ) => {
    if (!token || totalSelected === 0) return;
    const fIds = Array.from(selectedFileIds);
    const dIds = Array.from(selectedFolderIds);
    if (action === 'delete') {
      setConfirmDelete({
        title: `Excluir ${totalSelected} ${totalSelected === 1 ? 'item' : 'itens'}?`,
        description: 'Os arquivos selecionados serão removidos definitivamente da sua nuvem.',
        action: async () => {
          await runBulkCloudAction(token, { action: 'delete', fileIds: fIds, folderIds: dIds });
          clearSelection();
          await loadOverview(token, true);
          showToast('Itens excluídos definitivamente.');
        },
      });
      return;
    }
    await runBulkCloudAction(token, { action, fileIds: fIds, folderIds: dIds });
    clearSelection();
    await loadOverview(token, true);
    showToast(
      action === 'trash'
        ? 'Movido para a lixeira.'
        : action === 'restore'
          ? 'Itens restaurados.'
          : 'Itens atualizados.'
    );
  };

  const switchSection = (next: CloudSection) => {
    setSection(next);
    if (next !== 'drive') setCurrentFolderId(null);
    setCategoryFilter('all');
    clearSelection();
    setMobileMenuOpen(false);
  };

  const toggleSort = (field: CloudSortField) => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'name' ? 'asc' : 'desc');
    }
  };

  if (authChecking) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          Abrindo sua nuvem...
        </div>
      </div>
    );
  }

  if (!token || !account) {
    return <CloudAuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const totalOccupied = summary.usedBytes + summary.trashBytes;
  const quotaPercentDisplay =
    summary.usedPercent > 0 && summary.usedPercent < 0.1
      ? '<0,1%'
      : `${summary.usedPercent.toFixed(1).replace('.', ',')}%`;

  const navItems: Array<{
    id: CloudSection;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    { id: 'drive', label: 'Minha nuvem', icon: <HardDrive className="h-4 w-4" /> },
    { id: 'recent', label: 'Recentes', icon: <Clock className="h-4 w-4" /> },
    { id: 'starred', label: 'Favoritos', icon: <Star className="h-4 w-4" /> },
    {
      id: 'shared',
      label: 'Compartilhados',
      icon: <Users className="h-4 w-4" />,
      count: sharedWithMe.length > 0 ? sharedWithMe.length : undefined,
    },
    {
      id: 'trash',
      label: 'Lixeira',
      icon: <Trash2 className="h-4 w-4" />,
      count: summary.trashCount > 0 ? summary.trashCount : undefined,
    },
    { id: 'storage', label: 'Armazenamento', icon: <Cloud className="h-4 w-4" /> },
  ];

  const sectionTitleMap: Record<CloudSection, string> = {
    drive: 'Minha nuvem',
    recent: 'Recentes',
    starred: 'Favoritos',
    shared: 'Compartilhados',
    trash: 'Lixeira',
    storage: 'Armazenamento',
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shrink-0">
          <Cloud className="h-4 w-4" strokeWidth={2.2} />
        </div>
        <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
          Pappo Nuvem
        </span>
      </div>

      {/* Primary actions */}
      <div className="p-4 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            fileInputRef.current?.click();
            setMobileMenuOpen(false);
          }}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
        >
          <Upload className="h-4 w-4" />
          Enviar arquivos
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setShowNewFolder(true);
              setMobileMenuOpen(false);
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Pasta
          </button>
          <button
            type="button"
            onClick={() => {
              setShowNewNote(true);
              setMobileMenuOpen(false);
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            Texto
          </button>
        </div>
      </div>

      {/* Nav links */}
      <nav className="flex-1 overflow-y-auto px-3 space-y-0.5">
        {navItems.map((item) => {
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => switchSection(item.id)}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                {item.icon}
                {item.label}
              </span>
              {item.count !== undefined && (
                <span className="text-xs font-mono tabular-nums text-slate-400">{item.count}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* 2 TB quota footer */}
      <button
        type="button"
        onClick={() => switchSection('storage')}
        className="m-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
      >
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="font-semibold text-slate-800 dark:text-slate-200">Armazenamento</span>
          <span className="font-mono tabular-nums text-slate-500">{quotaPercentDisplay}</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
          <div
            className="h-full rounded-full bg-blue-600 transition-all"
            style={{ width: `${Math.max(summary.usedPercent, totalOccupied > 0 ? 1.5 : 0)}%` }}
          />
        </div>
        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {formatBytes(totalOccupied)} de 2,00 TB usados
        </div>
      </button>
    </div>
  );

  return (
    <div
      className="flex h-dvh w-full overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden multi-file uploader */}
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
      {/* Hidden mobile camera/gallery uploader */}
      <input
        ref={mediaInputRef}
        type="file"
        multiple
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleUploadFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Drag & drop overlay */}
      {dragActive && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-blue-600/15 backdrop-blur-[2px]">
          <div className="rounded-2xl border-2 border-dashed border-blue-600 bg-white dark:bg-slate-900 px-10 py-8 text-center shadow-xl">
            <Upload className="h-9 w-9 text-blue-600 mx-auto mb-2" />
            <div className="text-base font-semibold text-slate-900 dark:text-white">
              Solte seus arquivos para salvar
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Imagens, vídeos, PDFs, textos e qualquer outro arquivo (até 120 MB por envio).
            </div>
          </div>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-60 lg:w-64 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[84vw] flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-2xl safe-top safe-bottom">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-2 sm:gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-6 min-h-14 pt-[env(safe-area-inset-top)] shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="md:hidden flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 cursor-pointer shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setCurrentFolderId(null)}
                className="text-sm font-semibold text-slate-900 dark:text-white whitespace-nowrap hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer shrink-0"
              >
                {sectionTitleMap[section]}
              </button>
              {breadcrumbs.map((crumb) => (
                <React.Fragment key={crumb.id}>
                  <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                  <button
                    type="button"
                    onClick={() => setCurrentFolderId(crumb.id)}
                    className="text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white truncate max-w-[140px] whitespace-nowrap cursor-pointer"
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative hidden sm:block w-56 lg:w-72">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar arquivos e notas..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 pl-9 pr-3 py-1.5 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
              />
            </div>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label="Alternar tema"
              title="Alternar tema"
              className="flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl sm:rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setShowAccount(true)}
              title={`Conta ${account.appId}`}
              className="flex items-center gap-2 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 h-10 sm:h-9 px-2 lg:pr-2.5 active:scale-95 cursor-pointer"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-xs font-semibold text-white">
                {account.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden lg:inline text-xs font-medium text-slate-700 dark:text-slate-200 max-w-[110px] truncate">
                {account.name}
              </span>
            </button>
          </div>
        </header>

        {/* Mobile Search Bar */}
        {section !== 'storage' && (
          <div className="sm:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 shrink-0">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar arquivos e notas..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 pl-10 pr-3.5 h-10 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
              />
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-4 sm:py-5 pb-mobile-nav md:pb-8">
          {/* Bulk Selection Toolbar */}
          {totalSelected > 0 && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 px-4 py-2.5">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={clearSelection}
                  className="p-1 rounded hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
                <span className="text-sm font-semibold text-blue-900 dark:text-blue-200 tabular-nums">
                  {totalSelected} {totalSelected === 1 ? 'selecionado' : 'selecionados'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {section !== 'trash' ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setMoveTarget({
                          fileIds: Array.from(selectedFileIds),
                          folderIds: Array.from(selectedFolderIds),
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      <Move className="h-3.5 w-3.5" /> Mover
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBulkAction('star')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      <Star className="h-3.5 w-3.5" /> Favoritar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBulkAction('trash')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Lixeira
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleBulkAction('restore')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Restaurar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBulkAction('delete')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Excluir
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* STORAGE ANALYTICS VIEW */}
          {section === 'storage' && (
            <div className="max-w-4xl space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Seu espaço de 2,00 TB
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatBytes(summary.usedBytes)} em arquivos ativos ·{' '}
                  {formatBytes(summary.trashBytes)} na lixeira · {formatBytes(summary.freeBytes)}{' '}
                  livres
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <div className="flex items-end justify-between mb-3">
                  <div className="text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                    {formatBytes(totalOccupied)}
                  </div>
                  <div className="text-xs font-medium tabular-nums text-slate-500">
                    de 2,00 TB ({quotaPercentDisplay})
                  </div>
                </div>
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  {(Object.keys(CLOUD_CATEGORY_LABELS) as CloudFileCategory[]).map((cat) => {
                    const bytes = summary.byCategory[cat].bytes;
                    if (bytes <= 0) return null;
                    const pct = Math.max(0.5, (bytes / summary.quotaBytes) * 100);
                    return (
                      <div
                        key={cat}
                        title={`${CLOUD_CATEGORY_LABELS[cat]}: ${formatBytes(bytes)}`}
                        style={{ width: `${pct}%`, backgroundColor: CLOUD_CATEGORY_COLORS[cat] }}
                      />
                    );
                  })}
                  {summary.trashBytes > 0 && (
                    <div
                      title={`Lixeira: ${formatBytes(summary.trashBytes)}`}
                      style={{
                        width: `${Math.max(0.5, (summary.trashBytes / summary.quotaBytes) * 100)}%`,
                      }}
                      className="bg-red-500"
                    />
                  )}
                </div>

                <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-slate-100 dark:border-slate-800">
                  {(Object.keys(CLOUD_CATEGORY_LABELS) as CloudFileCategory[]).map((cat) => {
                    const info = summary.byCategory[cat];
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setSection('recent');
                          setCategoryFilter(cat);
                        }}
                        className="text-left rounded-xl p-2.5 -m-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span
                            className="h-2.5 w-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: CLOUD_CATEGORY_COLORS[cat] }}
                          />
                          {CLOUD_CATEGORY_LABELS[cat]}
                        </div>
                        <div className="mt-1 text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                          {formatBytes(info.bytes)}
                        </div>
                        <div className="text-xs text-slate-400 tabular-nums">
                          {info.count} {info.count === 1 ? 'arquivo' : 'arquivos'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Maiores arquivos ativos
                  </h2>
                  <button
                    type="button"
                    onClick={handleExportBackupIndex}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> Exportar índice JSON
                  </button>
                </div>
                {files.filter((f) => !f.trashedAt).length === 0 ? (
                  <p className="text-sm text-slate-500">Nenhum arquivo enviado ainda.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[...files]
                      .filter((f) => !f.trashedAt)
                      .sort((a, b) => b.sizeBytes - a.sizeBytes)
                      .slice(0, 8)
                      .map((file) => (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() => setPreviewTarget({ file, isOwner: true })}
                          className="w-full flex items-center justify-between gap-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg px-2 -mx-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <CategoryIcon category={file.category} className="h-4 w-4 shrink-0" />
                            <span className="text-sm text-slate-900 dark:text-white truncate">
                              {file.name}
                            </span>
                          </div>
                          <span className="text-xs font-medium tabular-nums text-slate-500 shrink-0">
                            {formatBytes(file.sizeBytes)}
                          </span>
                        </button>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SHARED VIEW */}
          {section === 'shared' && (
            <div className="space-y-8">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  Recebidos de outras contas ({sharedWithMe.length})
                </h2>
                {sharedWithMe.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
                    <Users className="h-8 w-8 text-slate-400 mx-auto mb-2" />
                    <div className="text-sm font-medium text-slate-900 dark:text-white">
                      Nenhum arquivo compartilhado com você
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Envie seu ID único (<span className="font-mono">{account.appId}</span>) para
                      receber arquivos com segurança.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                    {sharedWithMe.map(({ share, file }) => (
                      <div
                        key={share.id}
                        className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewTarget({ file, isOwner: false })}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <CategoryIcon category={file.category} className="h-5 w-5 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                              {file.name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                              De {file.ownerName} (@{file.ownerHandle}) ·{' '}
                              {formatBytes(file.sizeBytes)}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadDirect(file)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                        >
                          <Download className="h-3.5 w-3.5" /> Baixar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  Compartilhados por você ({sharesSent.length})
                </h2>
                {sharesSent.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Você ainda não compartilhou nenhum arquivo.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                    {sharesSent.map((share) => {
                      const targetFile = files.find((f) => f.id === share.fileId);
                      return (
                        <div
                          key={share.id}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                              {targetFile?.name || 'Arquivo'}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {share.targetUserId
                                ? `Para ${share.targetName || 'Usuário'} (@${share.targetHandle || ''})`
                                : `Link ativo (${share.shareTokenPreview || 'token'})`}
                            </div>
                          </div>
                          {targetFile && (
                            <button
                              type="button"
                              onClick={() => setShareTarget(targetFile)}
                              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                            >
                              Gerenciar
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* DRIVE / RECENT / STARRED / TRASH */}
          {section !== 'storage' && section !== 'shared' && (
            <div className="space-y-5">
              {/* Trash notice */}
              {section === 'trash' && (summary.trashCount > 0 || visibleFolders.length > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3">
                  <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
                    Itens na lixeira continuam protegidos até você excluí-los definitivamente.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDelete({
                        title: 'Esvaziar lixeira?',
                        description:
                          'Todos os arquivos e pastas na lixeira serão excluídos definitivamente e liberarão espaço na sua cota de 2 TB.',
                        confirmLabel: 'Esvaziar lixeira',
                        action: async () => {
                          await emptyCloudTrash(token);
                          await loadOverview(token, true);
                          showToast('Lixeira esvaziada.');
                        },
                      })
                    }
                    className="rounded-lg bg-red-600 hover:bg-red-700 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
                  >
                    Esvaziar lixeira
                  </button>
                </div>
              )}

              {/* Filters & view toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-1 rounded-xl bg-slate-100 dark:bg-slate-800/70 max-w-full">
                  {(
                    [
                      ['all', 'Todos'],
                      ['image', 'Imagens'],
                      ['video', 'Vídeos'],
                      ['pdf', 'PDF'],
                      ['text', 'Textos'],
                      ['audio', 'Áudio'],
                      ['other', 'Outros'],
                    ] as Array<[CloudFileCategory | 'all', string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCategoryFilter(id)}
                      className={`px-3.5 md:px-3 py-2 md:py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 active:scale-95 cursor-pointer ${
                        categoryFilter === id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as CloudSortField)}
                    aria-label="Ordenar por"
                    className="h-10 md:h-8 rounded-xl md:rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 md:px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none"
                  >
                    <option value="updatedAt">Data</option>
                    <option value="name">Nome</option>
                    <option value="sizeBytes">Tamanho</option>
                    <option value="category">Tipo</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                    title={sortDir === 'asc' ? 'Crescente' : 'Decrescente'}
                    className="flex h-10 w-10 md:h-8 md:w-8 items-center justify-center rounded-xl md:rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95 cursor-pointer"
                  >
                    {sortDir === 'asc' ? (
                      <ArrowUp className="h-4 w-4 md:h-3.5 md:w-3.5" />
                    ) : (
                      <ArrowDown className="h-4 w-4 md:h-3.5 md:w-3.5" />
                    )}
                  </button>
                  <div className="flex items-center p-0.5 rounded-xl md:rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      aria-label="Visualizar em grade"
                      className={`flex h-9 w-9 md:h-7 md:w-7 items-center justify-center rounded-lg md:rounded-md active:scale-95 cursor-pointer ${
                        viewMode === 'grid'
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                          : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      <LayoutGrid className="h-4 w-4 md:h-3.5 md:w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      aria-label="Visualizar em lista"
                      className={`flex h-9 w-9 md:h-7 md:w-7 items-center justify-center rounded-lg md:rounded-md active:scale-95 cursor-pointer ${
                        viewMode === 'list'
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                          : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      <List className="h-4 w-4 md:h-3.5 md:w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {dataLoading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
                    />
                  ))}
                </div>
              ) : visibleFolders.length === 0 && visibleFiles.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-16 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 mb-3">
                    {section === 'trash' ? (
                      <Trash2 className="h-6 w-6" />
                    ) : (
                      <Upload className="h-6 w-6" />
                    )}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {searchQuery
                      ? 'Nenhum resultado encontrado'
                      : section === 'trash'
                        ? 'A lixeira está vazia'
                        : section === 'starred'
                          ? 'Nenhum favorito ainda'
                          : 'Sua nuvem está pronta'}
                  </h3>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-sm">
                    {searchQuery
                      ? 'Tente buscar por outro termo ou limpe o filtro de categoria.'
                      : section === 'trash'
                        ? 'Arquivos excluídos ficam guardados aqui caso você queira restaurá-los.'
                        : 'Arraste imagens, vídeos, PDFs ou arquivos para cá, ou crie uma pasta para organizar tudo.'}
                  </p>
                  {!searchQuery && section === 'drive' && (
                    <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
                      >
                        <Upload className="h-4 w-4" /> Enviar arquivos
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowNewFolder(true)}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <FolderPlus className="h-4 w-4" /> Nova pasta
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* Folders Section */}
                  {visibleFolders.length > 0 && (
                    <section>
                      <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2.5">
                        Pastas ({visibleFolders.length})
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                        {visibleFolders.map((folder) => {
                          const isSelected = selectedFolderIds.has(folder.id);
                          const isMenuOpen = menuOpenId === `fld-${folder.id}`;
                          return (
                            <div
                              key={folder.id}
                              onClick={() => {
                                if (!folder.trashedAt) {
                                  setSection('drive');
                                  setCurrentFolderId(folder.id);
                                  clearSelection();
                                }
                              }}
                                className={`touch-card group relative flex items-center justify-between gap-2 rounded-xl border pl-3.5 pr-1.5 py-2.5 md:py-3 md:px-3.5 min-h-[54px] transition-all active:scale-[0.99] cursor-pointer ${
                                  isSelected
                                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <button
                                    type="button"
                                    onClick={(e) => toggleSelectFolder(folder.id, e)}
                                    aria-label="Selecionar pasta"
                                    className={`${
                                      isSelected || totalSelected > 0 ? 'flex' : 'hidden md:flex'
                                    } h-6 w-6 md:h-5 md:w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                                      isSelected
                                        ? 'border-blue-600 bg-blue-600 text-white'
                                        : 'border-slate-300 dark:border-slate-600 md:opacity-0 md:group-hover:opacity-100'
                                    }`}
                                  >
                                    {isSelected && <Check className="h-3.5 w-3.5 md:h-3 md:w-3" />}
                                  </button>
                                  <Folder
                                    className="h-5 w-5 shrink-0"
                                    style={{ color: folder.color }}
                                    fill={folder.color}
                                    fillOpacity={0.18}
                                  />
                                  <div className="min-w-0">
                                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                                      <span className="truncate">{folder.name}</span>
                                      {folder.starred && (
                                        <Star className="h-3 w-3 fill-amber-400 text-amber-400 shrink-0" />
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div
                                  className="relative shrink-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setMenuOpenId(isMenuOpen ? null : `fld-${folder.id}`)
                                    }
                                    aria-label="Opções da pasta"
                                    className="flex h-10 w-10 md:h-8 md:w-8 items-center justify-center rounded-xl md:rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 active:scale-95 cursor-pointer"
                                  >
                                    <MoreHorizontal className="h-5 w-5 md:h-4 md:w-4" />
                                  </button>
                                  {isMenuOpen && (
                                    <FolderActionMenu
                                      folder={folder}
                                      onClose={() => setMenuOpenId(null)}
                                      onSelect={() => {
                                        setSelectedFolderIds((prev) => {
                                          const next = new Set(prev);
                                          if (next.has(folder.id)) next.delete(folder.id);
                                          else next.add(folder.id);
                                          return next;
                                        });
                                      }}
                                      onToggleStar={async () => {
                                        await updateCloudFolder(token, folder.id, {
                                          starred: !folder.starred,
                                        });
                                        await loadOverview(token, true);
                                      }}
                                      onRename={() =>
                                        setRenameTarget({ kind: 'folder', item: folder })
                                      }
                                      onMove={() =>
                                        setMoveTarget({ fileIds: [], folderIds: [folder.id] })
                                      }
                                      onTrash={async () => {
                                        await updateCloudFolder(token, folder.id, {
                                          trashed: true,
                                        });
                                        await loadOverview(token, true);
                                        showToast('Pasta movida para a lixeira.');
                                      }}
                                      onRestore={async () => {
                                        await updateCloudFolder(token, folder.id, {
                                          trashed: false,
                                        });
                                        await loadOverview(token, true);
                                        showToast('Pasta restaurada.');
                                      }}
                                      onDelete={() =>
                                        setConfirmDelete({
                                          title: `Excluir "${folder.name}"?`,
                                          description:
                                            'A pasta e todos os arquivos dentro dela serão apagados definitivamente.',
                                          action: async () => {
                                            await deleteCloudFolderPermanent(token, folder.id);
                                            await loadOverview(token, true);
                                            showToast('Pasta excluída.');
                                          },
                                        })
                                      }
                                    />
                                  )}
                                </div>
                              </div>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Files Section */}
                  {visibleFiles.length > 0 && (
                    <section>
                      <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2.5">
                        Arquivos ({visibleFiles.length})
                      </h2>

                      {viewMode === 'grid' ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
                          {visibleFiles.map((file) => {
                            const isSelected = selectedFileIds.has(file.id);
                            const isMenuOpen = menuOpenId === `fil-${file.id}`;
                            return (
                              <div
                                key={file.id}
                                onClick={() => setPreviewTarget({ file, isOwner: true })}
                                className={`touch-card group relative flex flex-col rounded-xl border transition-all active:scale-[0.99] cursor-pointer ${
                                  isSelected
                                    ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/30'
                                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                                }`}
                              >
                                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-t-[11px] border-b border-slate-100 dark:border-slate-800">
                                  <CloudImageThumb token={token} file={file} />
                                  <button
                                    type="button"
                                    onClick={(e) => toggleSelectFile(file.id, e)}
                                    aria-label="Selecionar arquivo"
                                    className={`absolute left-2 top-2 flex h-7 w-7 md:h-5 md:w-5 items-center justify-center rounded-md md:rounded border transition-opacity cursor-pointer ${
                                      isSelected
                                        ? 'border-blue-600 bg-blue-600 text-white opacity-100'
                                        : totalSelected > 0
                                          ? 'border-slate-300 bg-white/95 text-transparent opacity-100'
                                          : 'border-slate-300 bg-white/90 text-transparent opacity-0 md:group-hover:opacity-100'
                                    }`}
                                  >
                                    <Check className="h-3.5 w-3.5 md:h-3 md:w-3" />
                                  </button>
                                  {file.starred && (
                                    <Star className="absolute right-2 top-2 h-4 w-4 fill-amber-400 text-amber-400 drop-shadow" />
                                  )}
                                </div>

                                <div className="flex items-start justify-between gap-1.5 pl-3 pr-1 py-2.5 sm:p-3">
                                  <div className="min-w-0 flex-1">
                                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                      {file.name}
                                    </div>
                                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                                      {formatBytes(file.sizeBytes)} ·{' '}
                                      {formatRelativePtBr(file.updatedAt)}
                                    </div>
                                  </div>

                                  <div
                                    className="relative shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setMenuOpenId(isMenuOpen ? null : `fil-${file.id}`)
                                      }
                                      aria-label="Opções do arquivo"
                                      className="flex h-9 w-9 md:h-7 md:w-7 items-center justify-center rounded-xl md:rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 active:scale-95 cursor-pointer"
                                    >
                                      <MoreHorizontal className="h-5 w-5 md:h-4 md:w-4" />
                                    </button>
                                    {isMenuOpen && (
                                      <FileActionMenu
                                        file={file}
                                        onClose={() => setMenuOpenId(null)}
                                        onSelect={() => {
                                          setSelectedFileIds((prev) => {
                                            const next = new Set(prev);
                                            if (next.has(file.id)) next.delete(file.id);
                                            else next.add(file.id);
                                            return next;
                                          });
                                        }}
                                        onDownload={() => void handleDownloadDirect(file)}
                                        onShare={() => setShareTarget(file)}
                                        onRename={() =>
                                          setRenameTarget({ kind: 'file', item: file })
                                        }
                                        onMove={() =>
                                          setMoveTarget({ fileIds: [file.id], folderIds: [] })
                                        }
                                        onDuplicate={async () => {
                                          await duplicateCloudFile(token, file.id);
                                          await loadOverview(token, true);
                                          showToast('Cópia criada.');
                                        }}
                                        onToggleStar={async () => {
                                          await updateCloudFile(token, file.id, {
                                            starred: !file.starred,
                                          });
                                          await loadOverview(token, true);
                                        }}
                                        onTrash={async () => {
                                          await updateCloudFile(token, file.id, { trashed: true });
                                          await loadOverview(token, true);
                                          showToast('Arquivo movido para a lixeira.');
                                        }}
                                        onRestore={async () => {
                                          await updateCloudFile(token, file.id, { trashed: false });
                                          await loadOverview(token, true);
                                          showToast('Arquivo restaurado.');
                                        }}
                                        onDelete={() =>
                                          setConfirmDelete({
                                            title: `Excluir "${file.name}"?`,
                                            description:
                                              'Este arquivo será removido definitivamente da sua nuvem.',
                                            action: async () => {
                                              await deleteCloudFilePermanent(token, file.id);
                                              await loadOverview(token, true);
                                              showToast('Arquivo excluído.');
                                            },
                                          })
                                        }
                                      />
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                          <table className="w-full text-left text-sm">
                            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                              <tr>
                                <th className="w-10 px-4 py-2.5" />
                                <th className="px-3 py-2.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleSort('name')}
                                    className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                  >
                                    Nome
                                  </button>
                                </th>
                                <th className="hidden sm:table-cell px-3 py-2.5">Tipo</th>
                                <th className="hidden md:table-cell px-3 py-2.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleSort('updatedAt')}
                                    className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                  >
                                    Atualizado
                                  </button>
                                </th>
                                <th className="px-3 py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => toggleSort('sizeBytes')}
                                    className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                  >
                                    Tamanho
                                  </button>
                                </th>
                                <th className="w-12 px-3 py-2.5" />
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {visibleFiles.map((file) => {
                                const isSelected = selectedFileIds.has(file.id);
                                const isMenuOpen = menuOpenId === `row-${file.id}`;
                                return (
                                  <tr
                                    key={file.id}
                                    onClick={() => setPreviewTarget({ file, isOwner: true })}
                                    className={`transition-colors cursor-pointer ${
                                      isSelected
                                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                                    }`}
                                  >
                                    <td
                                      className="px-4 py-2.5"
                                      onClick={(e) => toggleSelectFile(file.id, e)}
                                    >
                                      <span
                                        className={`flex h-4 w-4 items-center justify-center rounded border ${
                                          isSelected
                                            ? 'border-blue-600 bg-blue-600 text-white'
                                            : 'border-slate-300 dark:border-slate-600'
                                        }`}
                                      >
                                        {isSelected && <Check className="h-3 w-3" />}
                                      </span>
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <div className="flex items-center gap-2.5 min-w-0 max-w-[260px] sm:max-w-sm">
                                        <CategoryIcon
                                          category={file.category}
                                          className="h-4 w-4 shrink-0"
                                        />
                                        <span className="font-medium text-slate-900 dark:text-white truncate">
                                          {file.name}
                                        </span>
                                        {file.starred && (
                                          <Star className="h-3 w-3 fill-amber-400 text-amber-400 shrink-0" />
                                        )}
                                      </div>
                                    </td>
                                    <td className="hidden sm:table-cell px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                                      {CLOUD_CATEGORY_LABELS[file.category]}
                                    </td>
                                    <td className="hidden md:table-cell px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                      {formatRelativePtBr(file.updatedAt)}
                                    </td>
                                    <td className="px-3 py-2.5 text-right text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                      {formatBytes(file.sizeBytes)}
                                    </td>
                                    <td
                                      className="relative px-3 py-2.5 text-right"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setMenuOpenId(isMenuOpen ? null : `row-${file.id}`)
                                          }
                                          aria-label="Opções do arquivo"
                                          className="flex h-10 w-10 md:h-8 md:w-8 ml-auto items-center justify-center rounded-xl md:rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-95 cursor-pointer"
                                        >
                                          <MoreHorizontal className="h-5 w-5 md:h-4 md:w-4" />
                                        </button>
                                        {isMenuOpen && (
                                          <FileActionMenu
                                            file={file}
                                            onClose={() => setMenuOpenId(null)}
                                            onSelect={() => {
                                              setSelectedFileIds((prev) => {
                                                const next = new Set(prev);
                                                if (next.has(file.id)) next.delete(file.id);
                                                else next.add(file.id);
                                                return next;
                                              });
                                            }}
                                            onDownload={() => void handleDownloadDirect(file)}
                                            onShare={() => setShareTarget(file)}
                                            onRename={() =>
                                              setRenameTarget({ kind: 'file', item: file })
                                            }
                                            onMove={() =>
                                              setMoveTarget({ fileIds: [file.id], folderIds: [] })
                                            }
                                          onDuplicate={async () => {
                                            await duplicateCloudFile(token, file.id);
                                            await loadOverview(token, true);
                                            showToast('Cópia criada.');
                                          }}
                                          onToggleStar={async () => {
                                            await updateCloudFile(token, file.id, {
                                              starred: !file.starred,
                                            });
                                            await loadOverview(token, true);
                                          }}
                                          onTrash={async () => {
                                            await updateCloudFile(token, file.id, {
                                              trashed: true,
                                            });
                                            await loadOverview(token, true);
                                            showToast('Arquivo movido para a lixeira.');
                                          }}
                                          onRestore={async () => {
                                            await updateCloudFile(token, file.id, {
                                              trashed: false,
                                            });
                                            await loadOverview(token, true);
                                            showToast('Arquivo restaurado.');
                                          }}
                                          onDelete={() =>
                                            setConfirmDelete({
                                              title: `Excluir "${file.name}"?`,
                                              description:
                                                'Este arquivo será removido definitivamente da sua nuvem.',
                                              action: async () => {
                                                await deleteCloudFilePermanent(token, file.id);
                                                await loadOverview(token, true);
                                                showToast('Arquivo excluído.');
                                              },
                                            })
                                          }
                                        />
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </section>
                  )}
                </>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Mobile Floating Action Button (FAB) for instant thumb-zone upload/create */}
      {section !== 'trash' && (
        <button
          type="button"
          onClick={() => setMobileFabOpen(true)}
          aria-label="Adicionar à nuvem"
          className="md:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/30 hover:bg-blue-700 active:scale-95 transition-transform animate-fab-pop cursor-pointer"
        >
          <Plus className="h-6 w-6" strokeWidth={2.4} />
        </button>
      )}

      {/* Mobile FAB Quick-Create Action Sheet */}
      {mobileFabOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex items-end justify-center">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => setMobileFabOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Adicionar à nuvem"
            className="relative z-10 w-full rounded-t-3xl border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl animate-sheet-up"
          >
            <div className="flex justify-center mb-3">
              <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="px-2 pb-2 text-sm font-semibold text-slate-900 dark:text-white">
              Adicionar à nuvem
            </div>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  setMobileFabOpen(false);
                  mediaInputRef.current?.click();
                }}
                className="w-full flex items-center gap-3.5 rounded-2xl px-3 py-3 text-left hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 cursor-pointer"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 shrink-0">
                  <Camera className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Fotos e vídeos
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Escolher da galeria ou câmera
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileFabOpen(false);
                  fileInputRef.current?.click();
                }}
                className="w-full flex items-center gap-3.5 rounded-2xl px-3 py-3 text-left hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 cursor-pointer"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 shrink-0">
                  <Upload className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Enviar arquivos
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    PDF, áudio, documentos e outros (até 120 MB)
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileFabOpen(false);
                  setShowNewFolder(true);
                }}
                className="w-full flex items-center gap-3.5 rounded-2xl px-3 py-3 text-left hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 cursor-pointer"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 shrink-0">
                  <FolderPlus className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Nova pasta
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Organize seus arquivos por assunto
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileFabOpen(false);
                  setShowNewNote(true);
                }}
                className="w-full flex items-center gap-3.5 rounded-2xl px-3 py-3 text-left hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 cursor-pointer"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 shrink-0">
                  <FileText className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Novo texto ou nota
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Crie arquivos .md, .txt, .csv ou .json
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compact Mobile Bottom Navigation (≤15% viewport height, safe-area aware) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] px-1">
        {(
          [
            ['drive', 'Nuvem', HardDrive],
            ['recent', 'Recentes', Clock],
            ['starred', 'Favoritos', Star],
            ['trash', 'Lixeira', Trash2],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => switchSection(id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-w-[60px] min-h-[48px] rounded-xl text-[10px] font-medium active:scale-95 transition-transform cursor-pointer ${
                active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <span
                className={`flex items-center justify-center h-7 w-11 rounded-full transition-colors ${
                  active ? 'bg-blue-50 dark:bg-blue-950/60' : ''
                }`}
              >
                <Icon className="h-[19px] w-[19px]" />
              </span>
              <span>{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setShowAccount(true)}
          className="flex flex-col items-center justify-center gap-0.5 min-w-[60px] min-h-[48px] rounded-xl text-[10px] font-medium text-slate-500 dark:text-slate-400 active:scale-95 transition-transform cursor-pointer"
        >
          <span className="flex items-center justify-center h-7 w-11 rounded-full">
            <User className="h-[19px] w-[19px]" />
          </span>
          <span>Conta</span>
        </button>
      </nav>

      {/* Upload Progress Queue */}
      {uploads.length > 0 && (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4 left-3 right-3 md:left-auto md:right-4 z-40 md:w-80 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-4 py-2.5">
            <span className="text-xs font-semibold text-slate-900 dark:text-white">
              Envios ({uploads.length})
            </span>
            <button
              type="button"
              onClick={() => setUploads([])}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {uploads.map((u) => (
              <div key={u.id} className="px-4 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                    {u.name}
                  </span>
                  <span className="font-medium tabular-nums text-slate-500 shrink-0">
                    {u.status === 'error' ? 'Erro' : `${u.progress}%`}
                  </span>
                </div>
                {u.status === 'error' ? (
                  <p className="text-red-600 dark:text-red-400">{u.error}</p>
                ) : (
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        u.status === 'done' ? 'bg-emerald-500' : 'bg-blue-600'
                      }`}
                      style={{ width: `${u.progress}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Toast Notice */}
      {toast && (
        <div
          className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 left-4 right-20 md:left-auto md:right-5 z-50 rounded-xl px-4 py-3 md:py-2.5 text-xs font-medium shadow-lg animate-pop-in ${
            toast.tone === 'error'
              ? 'bg-red-600 text-white'
              : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Modals */}
      {previewTarget && (
        <CloudPreviewModal
          token={token}
          file={previewTarget.file}
          isOwner={previewTarget.isOwner}
          onClose={() => setPreviewTarget(null)}
          onToggleStar={async (f) => {
            const updated = await updateCloudFile(token, f.id, { starred: !f.starred });
            setPreviewTarget((prev) => (prev ? { ...prev, file: updated } : null));
            await loadOverview(token, true);
          }}
          onShare={(f) => setShareTarget(f)}
          onTrash={async (f) => {
            await updateCloudFile(token, f.id, { trashed: true });
            await loadOverview(token, true);
            showToast('Arquivo movido para a lixeira.');
          }}
          onFileUpdated={(updated) => {
            setPreviewTarget((prev) => (prev ? { ...prev, file: updated } : null));
            void loadOverview(token, true);
          }}
        />
      )}

      {showNewFolder && (
        <NewFolderModal
          onClose={() => setShowNewFolder(false)}
          onSubmit={async (name, color) => {
            await createCloudFolder(token, {
              name,
              parentId: section === 'drive' ? currentFolderId : null,
              color,
            });
            await loadOverview(token, true);
            showToast('Pasta criada.');
          }}
        />
      )}

      {showNewNote && (
        <NewNoteModal
          onClose={() => setShowNewNote(false)}
          onSubmit={async (params) => {
            await createCloudNote(token, {
              ...params,
              folderId: section === 'drive' ? currentFolderId : null,
            });
            await loadOverview(token, true);
            showToast('Documento salvo na nuvem.');
          }}
        />
      )}

      {renameTarget && (
        <RenameModal
          initialName={renameTarget.item.name}
          initialDescription={renameTarget.kind === 'file' ? renameTarget.item.description : ''}
          showDescription={renameTarget.kind === 'file'}
          onClose={() => setRenameTarget(null)}
          onSubmit={async (name, description) => {
            if (renameTarget.kind === 'folder') {
              await updateCloudFolder(token, renameTarget.item.id, { name });
            } else {
              await updateCloudFile(token, renameTarget.item.id, { name, description });
            }
            await loadOverview(token, true);
            showToast('Alterações salvas.');
          }}
        />
      )}

      {moveTarget && (
        <MoveModal
          folders={folders}
          movingFolderIds={moveTarget.folderIds}
          onClose={() => setMoveTarget(null)}
          onMove={async (targetFolderId) => {
            await runBulkCloudAction(token, {
              action: 'move',
              fileIds: moveTarget.fileIds,
              folderIds: moveTarget.folderIds,
              targetFolderId,
            });
            clearSelection();
            await loadOverview(token, true);
            showToast('Itens movidos.');
          }}
        />
      )}

      {shareTarget && (
        <ShareModal
          token={token}
          file={shareTarget}
          shares={sharesSent}
          onClose={() => setShareTarget(null)}
          onRefresh={() => loadOverview(token, true)}
        />
      )}

      {confirmDelete && (
        <ConfirmDeleteModal
          title={confirmDelete.title}
          description={confirmDelete.description}
          confirmLabel={confirmDelete.confirmLabel}
          onClose={() => setConfirmDelete(null)}
          onConfirm={confirmDelete.action}
        />
      )}

      {showAccount && (
        <AccountModal
          token={token}
          account={account}
          summary={summary}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onProfileUpdated={(updated) => {
            setAccount(updated);
            rememberSavedAccount({
              id: updated.id,
              appId: updated.appId,
              name: updated.name,
              handle: updated.handle,
              token,
              avatarUrl: updated.avatarUrl,
            });
          }}
          onExportBackup={handleExportBackupIndex}
          onSignOut={handleSignOut}
          onClose={() => setShowAccount(false)}
        />
      )}
    </div>
  );
};

const FolderActionMenu: React.FC<{
  folder: CloudFolder;
  onClose: () => void;
  onSelect: () => void;
  onToggleStar: () => Promise<void>;
  onRename: () => void;
  onMove: () => void;
  onTrash: () => Promise<void>;
  onRestore: () => Promise<void>;
  onDelete: () => void;
}> = ({
  folder,
  onClose,
  onSelect,
  onToggleStar,
  onRename,
  onMove,
  onTrash,
  onRestore,
  onDelete,
}) => (
  <>
    <div
      className="md:hidden fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-[2px]"
      onClick={onClose}
    />
    <div className="fixed md:absolute bottom-0 left-0 right-0 md:bottom-auto md:left-auto md:right-0 md:top-10 z-50 md:z-30 w-full md:w-48 rounded-t-3xl md:rounded-xl border-t md:border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl md:shadow-lg px-3 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:p-0 md:py-1 text-sm md:text-xs text-slate-700 dark:text-slate-200 text-left animate-sheet-up md:animate-none">
      <div className="md:hidden flex justify-center mb-2.5">
        <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
      </div>
      <div className="md:hidden flex items-center gap-2.5 px-2 pb-3 mb-1.5 border-b border-slate-100 dark:border-slate-800">
        <Folder
          className="h-5 w-5 shrink-0"
          style={{ color: folder.color }}
          fill={folder.color}
          fillOpacity={0.18}
        />
        <span className="font-semibold text-slate-900 dark:text-white truncate">
          {folder.name}
        </span>
      </div>

      <button
        type="button"
        onClick={() => {
          onClose();
          onSelect();
        }}
        className="md:hidden w-full flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 cursor-pointer"
      >
        <Check className="h-4 w-4" /> Selecionar
      </button>

      {!folder.trashedAt ? (
        <>
          <button
            type="button"
            onClick={() => {
              onClose();
              void onToggleStar();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Star className="h-4 w-4 md:h-3.5 md:w-3.5" />
            {folder.starred ? 'Remover favorito' : 'Favoritar'}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onRename();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Pencil className="h-4 w-4 md:h-3.5 md:w-3.5" /> Renomear
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onMove();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Move className="h-4 w-4 md:h-3.5 md:w-3.5" /> Mover
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              void onTrash();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
          >
            <Trash2 className="h-4 w-4 md:h-3.5 md:w-3.5" /> Mover para lixeira
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              onClose();
              void onRestore();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4 md:h-3.5 md:w-3.5" /> Restaurar
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onDelete();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
          >
            <Trash2 className="h-4 w-4 md:h-3.5 md:w-3.5" /> Excluir definitivo
          </button>
        </>
      )}
    </div>
  </>
);

const FileActionMenu: React.FC<{
  file: CloudFile;
  onClose: () => void;
  onSelect: () => void;
  onDownload: () => void;
  onShare: () => void;
  onRename: () => void;
  onMove: () => void;
  onDuplicate: () => Promise<void>;
  onToggleStar: () => Promise<void>;
  onTrash: () => Promise<void>;
  onRestore: () => Promise<void>;
  onDelete: () => void;
}> = ({
  file,
  onClose,
  onSelect,
  onDownload,
  onShare,
  onRename,
  onMove,
  onDuplicate,
  onToggleStar,
  onTrash,
  onRestore,
  onDelete,
}) => (
  <>
    <div
      className="md:hidden fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-[2px]"
      onClick={onClose}
    />
    <div className="fixed md:absolute bottom-0 left-0 right-0 md:bottom-auto md:left-auto md:right-0 md:top-9 z-50 md:z-30 w-full md:w-52 rounded-t-3xl md:rounded-xl border-t md:border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl md:shadow-lg px-3 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:p-0 md:py-1 text-sm md:text-xs text-slate-700 dark:text-slate-200 text-left animate-sheet-up md:animate-none max-h-[82dvh] overflow-y-auto">
      <div className="md:hidden flex justify-center mb-2.5">
        <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
      </div>
      <div className="md:hidden flex items-center gap-2.5 px-2 pb-3 mb-1.5 border-b border-slate-100 dark:border-slate-800">
        <CategoryIcon category={file.category} className="h-5 w-5 shrink-0" />
        <div className="min-w-0">
          <div className="font-semibold text-slate-900 dark:text-white truncate">{file.name}</div>
          <div className="text-xs text-slate-500 tabular-nums">
            {formatBytes(file.sizeBytes)} · {formatRelativePtBr(file.updatedAt)}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          onClose();
          onSelect();
        }}
        className="md:hidden w-full flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 cursor-pointer"
      >
        <Check className="h-4 w-4" /> Selecionar
      </button>

      <button
        type="button"
        onClick={() => {
          onClose();
          onDownload();
        }}
        className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
      >
        <Download className="h-4 w-4 md:h-3.5 md:w-3.5" /> Baixar
      </button>
      {!file.trashedAt ? (
        <>
          <button
            type="button"
            onClick={() => {
              onClose();
              onShare();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Share2 className="h-4 w-4 md:h-3.5 md:w-3.5" /> Compartilhar
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              void onToggleStar();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Star className="h-4 w-4 md:h-3.5 md:w-3.5" />{' '}
            {file.starred ? 'Remover favorito' : 'Favoritar'}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onRename();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Pencil className="h-4 w-4 md:h-3.5 md:w-3.5" /> Renomear e descrição
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onMove();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Move className="h-4 w-4 md:h-3.5 md:w-3.5" /> Mover para pasta
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              void onDuplicate();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Copy className="h-4 w-4 md:h-3.5 md:w-3.5" /> Duplicar
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              void onTrash();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
          >
            <Trash2 className="h-4 w-4 md:h-3.5 md:w-3.5" /> Mover para lixeira
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              onClose();
              void onRestore();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4 md:h-3.5 md:w-3.5" /> Restaurar
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onDelete();
            }}
            className="w-full flex items-center gap-3 md:gap-2 rounded-xl md:rounded-none px-3 py-3 md:py-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
          >
            <Trash2 className="h-4 w-4 md:h-3.5 md:w-3.5" /> Excluir definitivo
          </button>
        </>
      )}
    </div>
  </>
);

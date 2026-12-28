import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronRight,
  Copy,
  Download,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileText,
  FileVideo,
  FolderInput,
  MoreHorizontal,
  Palette,
  Pencil,
  RotateCcw,
  Share2,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import type {
  CloudFile,
  CloudFolder,
  CloudViewMode,
  FileThumbRatio,
  FolderCardStyle,
  FolderSize,
} from '../../types/cloud';
import {
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  formatBytes,
  formatRelativePtBr,
  stripExtension,
} from '../../utils/cloudUtils';
import { fetchFileBlob, prefetchFileBlob } from '../../services/cloudApi';
import { FolderGlyph } from './FolderIcon';

function safePrefetch(file: CloudFile): void {
  if (file.category === 'video' || file.category === 'audio' || file.category === 'pdf') return;
  if (file.sizeBytes > 8 * 1024 * 1024) return;
  prefetchFileBlob(file.id);
}

// Shared in-memory thumbnail URL cache + in-flight deduplication so scrolling/switching view modes is instantaneous
const thumbnailCache = new Map<string, string>();
const inFlightThumbnails = new Map<string, Promise<string>>();

function loadThumbnailUrl(fileId: string): Promise<string> {
  const cached = thumbnailCache.get(fileId);
  if (cached) return Promise.resolve(cached);
  const existing = inFlightThumbnails.get(fileId);
  if (existing) return existing;
  const req = fetchFileBlob(fileId, false)
    .then((blob) => {
      const url = URL.createObjectURL(blob);
      thumbnailCache.set(fileId, url);
      inFlightThumbnails.delete(fileId);
      return url;
    })
    .catch((err) => {
      inFlightThumbnails.delete(fileId);
      throw err;
    });
  inFlightThumbnails.set(fileId, req);
  return req;
}

const FileThumbnail: React.FC<{ file: CloudFile; className?: string }> = React.memo(({
  file,
  className = 'w-full h-full object-cover',
}) => {
  const [src, setSrc] = useState<string | null>(() => thumbnailCache.get(file.id) || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (file.category !== 'image') return;
    const cached = thumbnailCache.get(file.id);
    if (cached) {
      setSrc(cached);
      return;
    }
    let alive = true;
    loadThumbnailUrl(file.id)
      .then((url) => {
        if (alive) setSrc(url);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [file.id, file.category]);

  if (file.category === 'image' && src && !failed) {
    return (
      <img
        src={src}
        alt={file.name}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

  const color = CATEGORY_COLORS[file.category] || '#64748B';
  const Icon =
    file.category === 'image'
      ? FileImage
      : file.category === 'video'
      ? FileVideo
      : file.category === 'audio'
      ? FileAudio
      : file.category === 'code'
      ? FileCode2
      : file.category === 'archive'
      ? FileArchive
      : FileText;

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center p-3 gap-1.5"
      style={{ backgroundColor: `${color}14`, color }}
    >
      <Icon size={28} strokeWidth={1.7} />
      {file.extension && (
        <span className="text-[10px] font-mono font-semibold uppercase tracking-wide opacity-80">
          {file.extension}
        </span>
      )}
    </div>
  );
});

interface FileViewsProps {
  viewMode: CloudViewMode;
  folders: CloudFolder[];
  allFolders: CloudFolder[];
  files: CloudFile[];
  allFiles: CloudFile[];
  currentFolderId: string | null;
  folderStyle: FolderCardStyle;
  folderSize?: FolderSize;
  showFolderCounts?: boolean;
  showFolderStar?: boolean;
  fileThumbRatio?: FileThumbRatio;
  showExtensions: boolean;
  showFileDate?: boolean;
  showFileSize?: boolean;
  showFileCategoryBadge?: boolean;
  showCodeIntegrityBadge?: boolean;
  isTrash?: boolean;
  selectedFolderIds: Set<string>;
  selectedFileIds: Set<string>;
  onToggleSelectFolder: (id: string) => void;
  onToggleSelectFile: (id: string) => void;
  onOpenFolder: (folder: CloudFolder) => void;
  onOpenFile: (file: CloudFile) => void;
  onEditFolder: (folder: CloudFolder) => void;
  onDownloadFolderZip?: (folder: CloudFolder) => void;
  onShareFile: (file: CloudFile) => void;
  onDownloadFile: (file: CloudFile) => void;
  onToggleStarFolder: (folder: CloudFolder) => void;
  onToggleStarFile: (file: CloudFile) => void;
  onMoveFolder: (folder: CloudFolder) => void;
  onMoveFile: (file: CloudFile) => void;
  onRenameFile: (file: CloudFile) => void;
  onDuplicateFile?: (file: CloudFile) => void;
  onTrashFolder: (folder: CloudFolder) => void;
  onTrashFile: (file: CloudFile) => void;
  onRestoreFolder: (folder: CloudFolder) => void;
  onRestoreFile: (file: CloudFile) => void;
  onDeleteFolderForever: (folder: CloudFolder) => void;
  onDeleteFileForever: (file: CloudFile) => void;
  onDropFileOnFolder: (fileId: string, folderId: string) => void;
}

const FileViewsInner: React.FC<FileViewsProps> = ({
  viewMode,
  folders,
  allFolders,
  files,
  allFiles,
  folderStyle,
  folderSize = 'standard',
  showFolderCounts = true,
  showFolderStar = true,
  fileThumbRatio = 'landscape',
  showExtensions,
  showFileDate = true,
  showFileSize = true,
  showFileCategoryBadge = false,
  showCodeIntegrityBadge = true,
  isTrash = false,
  selectedFolderIds,
  selectedFileIds,
  onToggleSelectFolder,
  onToggleSelectFile,
  onOpenFolder,
  onOpenFile,
  onEditFolder,
  onDownloadFolderZip,
  onShareFile,
  onDownloadFile,
  onToggleStarFolder,
  onToggleStarFile,
  onMoveFolder,
  onMoveFile,
  onRenameFile,
  onDuplicateFile,
  onTrashFolder,
  onTrashFile,
  onRestoreFolder,
  onRestoreFile,
  onDeleteFolderForever,
  onDeleteFileForever,
  onDropFileOnFolder,
}) => {
  type OpenMenuState = {
    key: string;
    type: 'folder' | 'file';
    id: string;
    left: number;
    top: number;
    triggerRect: { left: number; right: number; top: number; bottom: number };
  };

  const [openMenu, setOpenMenu] = useState<OpenMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [columnPath, setColumnPath] = useState<string[]>([]);

  const computeMenuCoords = (
    rect: { left: number; right: number; top: number; bottom: number },
    menuW: number,
    menuH: number
  ) => {
    const pad = 10;
    const gap = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(pad, Math.min(rect.right - menuW, vw - menuW - pad));
    const fitsBelow = rect.bottom + gap + menuH <= vh - pad;
    const top = fitsBelow
      ? rect.bottom + gap
      : Math.max(pad, Math.min(rect.top - menuH - gap, vh - menuH - pad));
    return { left, top };
  };

  const toggleItemMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    type: 'folder' | 'file',
    id: string
  ) => {
    e.stopPropagation();
    const key = `${type === 'folder' ? 'fld' : 'fil'}-${id}`;
    if (openMenu?.key === key) {
      setOpenMenu(null);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const triggerRect = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    const estH = isTrash ? 104 : type === 'folder' ? 196 : 268;
    const { left, top } = computeMenuCoords(triggerRect, 224, estH);
    setOpenMenu({ key, type, id, left, top, triggerRect });
  };

  useLayoutEffect(() => {
    if (!openMenu || !menuRef.current) return;
    const el = menuRef.current;
    const { left, top } = computeMenuCoords(
      openMenu.triggerRect,
      el.offsetWidth || 224,
      el.offsetHeight || 200
    );
    if (Math.abs(left - openMenu.left) > 1 || Math.abs(top - openMenu.top) > 1) {
      setOpenMenu((prev) => (prev && prev.key === openMenu.key ? { ...prev, left, top } : prev));
    }
  }, [openMenu]);

  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      if (menuRef.current && menuRef.current.contains(target)) return;
      if (target.closest(`[data-menu-trigger="${openMenu.key}"]`)) return;
      setOpenMenu(null);
    };
    const close = () => setOpenMenu(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', handleKey);
    };
  }, [openMenu]);

  const folderCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of allFiles) {
      if (f.trashedAt === null && f.folderId) {
        map.set(f.folderId, (map.get(f.folderId) || 0) + 1);
      }
    }
    for (const sub of allFolders) {
      if (sub.trashedAt === null && sub.parentId) {
        map.set(sub.parentId, (map.get(sub.parentId) || 0) + 1);
      }
    }
    return map;
  }, [allFiles, allFolders]);

  const displayName = (file: CloudFile) =>
    showExtensions ? file.name : stripExtension(file.name);

  const fileMetaLine = (file: CloudFile) => {
    const parts: string[] = [];
    if (showFileSize) parts.push(formatBytes(file.sizeBytes));
    if (showFileDate) parts.push(formatRelativePtBr(file.updatedAt));
    if (file.starred) parts.push('★');
    return parts.join(' · ');
  };

  const renderActiveMenuPortal = () => {
    if (!openMenu || typeof document === 'undefined') return null;
    const folder =
      openMenu.type === 'folder'
        ? folders.find((f) => f.id === openMenu.id) || allFolders.find((f) => f.id === openMenu.id)
        : null;
    const file =
      openMenu.type === 'file'
        ? files.find((f) => f.id === openMenu.id) || allFiles.find((f) => f.id === openMenu.id)
        : null;
    if (openMenu.type === 'folder' && !folder) return null;
    if (openMenu.type === 'file' && !file) return null;

    const title = folder ? folder.name : file ? file.name : '';

    return createPortal(
      <div
        ref={menuRef}
        role="menu"
        aria-label={`Opções de ${title}`}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        className="fixed z-[90] w-56 rounded-2xl p-1.5 floating-popover animate-bubble-open select-none"
        style={{
          left: `${openMenu.left}px`,
          top: `${openMenu.top}px`,
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          boxShadow: '0 14px 36px -10px rgba(15, 23, 42, 0.24), 0 4px 12px -4px rgba(15, 23, 42, 0.1)',
        }}
      >
        <div
          className="px-2.5 pt-1 pb-1.5 mb-0.5 text-[11px] font-semibold truncate"
          style={{
            color: 'var(--text-muted)',
            borderBottom: '1px solid var(--border-color)',
          }}
        >
          {title}
        </div>
        <div className="space-y-0.5">
          {folder &&
            (isTrash ? (
              <>
                <MenuBtn icon={RotateCcw} label="Restaurar pasta" onClick={() => { setOpenMenu(null); onRestoreFolder(folder); }} />
                <MenuBtn icon={Trash2} label="Excluir definitivamente" danger onClick={() => { setOpenMenu(null); onDeleteFolderForever(folder); }} />
              </>
            ) : (
              <>
                {onDownloadFolderZip && (
                  <MenuBtn icon={Download} label="Baixar pasta (.zip)" onClick={() => { setOpenMenu(null); onDownloadFolderZip(folder); }} />
                )}
                <MenuBtn icon={Palette} label="Personalizar cor e ícone" onClick={() => { setOpenMenu(null); onEditFolder(folder); }} />
                <MenuBtn icon={Star} label={folder.starred ? 'Remover favorito' : 'Favoritar'} onClick={() => { setOpenMenu(null); onToggleStarFolder(folder); }} />
                <MenuBtn icon={FolderInput} label="Mover pasta" onClick={() => { setOpenMenu(null); onMoveFolder(folder); }} />
                <div className="my-1 h-px" style={{ backgroundColor: 'var(--border-color)' }} />
                <MenuBtn icon={Trash2} label="Mover para lixeira" danger onClick={() => { setOpenMenu(null); onTrashFolder(folder); }} />
              </>
            ))}
          {file &&
            (isTrash ? (
              <>
                <MenuBtn icon={RotateCcw} label="Restaurar arquivo" onClick={() => { setOpenMenu(null); onRestoreFile(file); }} />
                <MenuBtn icon={Trash2} label="Excluir definitivamente" danger onClick={() => { setOpenMenu(null); onDeleteFileForever(file); }} />
              </>
            ) : (
              <>
                <MenuBtn icon={Share2} label="Compartilhar e acessos" onClick={() => { setOpenMenu(null); onShareFile(file); }} />
                <MenuBtn icon={Download} label="Baixar original" onClick={() => { setOpenMenu(null); onDownloadFile(file); }} />
                <MenuBtn icon={Star} label={file.starred ? 'Remover favorito' : 'Favoritar'} onClick={() => { setOpenMenu(null); onToggleStarFile(file); }} />
                <MenuBtn icon={Pencil} label="Renomear" onClick={() => { setOpenMenu(null); onRenameFile(file); }} />
                {onDuplicateFile && (
                  <MenuBtn icon={Copy} label="Duplicar arquivo" onClick={() => { setOpenMenu(null); onDuplicateFile(file); }} />
                )}
                <MenuBtn icon={FolderInput} label="Mover para pasta" onClick={() => { setOpenMenu(null); onMoveFile(file); }} />
                <div className="my-1 h-px" style={{ backgroundColor: 'var(--border-color)' }} />
                <MenuBtn icon={Trash2} label="Mover para lixeira" danger onClick={() => { setOpenMenu(null); onTrashFile(file); }} />
              </>
            ))}
        </div>
      </div>,
      document.body
    );
  };

  const handleDragStartFile = (e: React.DragEvent, file: CloudFile) => {
    e.dataTransfer.setData('text/pappo-file-id', file.id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const folderDropProps = (folder: CloudFolder) => ({
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes('text/pappo-file-id')) {
        e.preventDefault();
        setDragOverFolderId(folder.id);
      }
    },
    onDragLeave: () => setDragOverFolderId(null),
    onDrop: (e: React.DragEvent) => {
      const fileId = e.dataTransfer.getData('text/pappo-file-id');
      setDragOverFolderId(null);
      if (fileId) {
        e.preventDefault();
        e.stopPropagation();
        onDropFileOnFolder(fileId, folder.id);
      }
    },
  });

  /* === 1. COLUMNS (MILLER TREE BROWSER) === */
  if (viewMode === 'columns') {
    const colRoots = [null, ...columnPath];
    return (
      <div className="surface-card overflow-x-auto flex divide-x min-h-[420px]" style={{ borderColor: 'var(--border-color)' }}>
        {colRoots.map((parentId, colIdx) => {
          const colFolders = allFolders.filter(
            (f) => f.trashedAt === null && f.parentId === parentId
          );
          const colFiles = allFiles.filter(
            (f) => f.trashedAt === null && f.folderId === parentId
          );
          const activeFolderId = columnPath[colIdx];
          return (
            <div key={parentId || 'root'} className="w-64 sm:w-72 shrink-0 p-2 space-y-0.5 max-h-[65vh] overflow-y-auto">
              {colFolders.length === 0 && colFiles.length === 0 ? (
                <p className="text-xs p-4 text-center" style={{ color: 'var(--text-muted)' }}>
                  Pasta vazia
                </p>
              ) : (
                <>
                  {colFolders.map((folder) => {
                    const isSelected = activeFolderId === folder.id;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        data-folder-id={folder.id}
                        onClick={() => setColumnPath((prev) => [...prev.slice(0, colIdx), folder.id])}
                        onDoubleClick={() => onOpenFolder(folder)}
                        onAuxClick={(e) => {
                          if (e.button === 1) {
                            e.preventDefault();
                            onOpenFolder(folder);
                          }
                        }}
                        className="w-full min-h-[44px] px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{
                          backgroundColor: isSelected ? 'var(--accent-soft)' : 'transparent',
                        }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FolderGlyph
                            color={folder.color}
                            iconName={folder.iconName}
                            iconColor={folder.iconColor}
                            size="xs"
                            folderStyle={folderStyle}
                          />
                          <span className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                            {folder.name}
                          </span>
                        </div>
                        <ChevronRight size={15} style={{ color: 'var(--text-muted)' }} className="shrink-0" />
                      </button>
                    );
                  })}
                  {colFiles.map((file) => (
                    <button
                      key={file.id}
                      type="button"
                      data-file-id={file.id}
                      onMouseEnter={() => safePrefetch(file)}
                      onClick={() => onOpenFile(file)}
                      onAuxClick={(e) => {
                        if (e.button === 1) {
                          e.preventDefault();
                          onOpenFile(file);
                        }
                      }}
                      className="w-full min-h-[44px] px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    >
                      <div className="w-6 h-6 rounded-md overflow-hidden shrink-0">
                        <FileThumbnail file={file} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm truncate" style={{ color: 'var(--text-primary)' }}>
                          {displayName(file)}
                        </p>
                        <p className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {formatBytes(file.sizeBytes)}
                        </p>
                      </div>
                    </button>
                  ))}
                </>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  /* === 2. LIST DETAILED & 3. LIST COMPACT === */
  if (viewMode === 'list-detailed' || viewMode === 'list-compact') {
    const compact = viewMode === 'list-compact';
    return (
      <div className="surface-card overflow-visible">
        <div
          className={`hidden md:grid grid-cols-[minmax(0,1fr)_110px_110px_130px_84px] gap-3 px-4 py-2.5 text-xs font-semibold`}
          style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border-color)' }}
        >
          <span>Nome</span>
          <span>Tipo</span>
          <span className="text-right">Tamanho</span>
          <span className="text-right">Modificado</span>
          <span className="text-right">Ações</span>
        </div>

        <div className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
          {folders.map((folder) => {
            const selected = selectedFolderIds.has(folder.id);
            const dropActive = dragOverFolderId === folder.id;
            return (
              <div
                key={folder.id}
                data-folder-id={folder.id}
                {...folderDropProps(folder)}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    onOpenFolder(folder);
                  }
                }}
                className={`relative grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_110px_110px_130px_84px] items-center gap-3 px-3 sm:px-4 transition-colors cursor-pointer ${
                  compact ? 'min-h-[46px] py-1.5' : 'min-h-[58px] py-2.5'
                } hover:bg-[var(--bg-hover)]`}
                style={{
                  backgroundColor: dropActive
                    ? 'var(--accent-soft)'
                    : selected
                    ? 'var(--accent-soft)'
                    : undefined,
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    aria-label={selected ? `Desselecionar ${folder.name}` : `Selecionar ${folder.name}`}
                    onClick={() => onToggleSelectFolder(folder.id)}
                    className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors border ${
                      selected
                        ? 'btn-accent border-transparent'
                        : 'border-[var(--border-strong)] bg-transparent'
                    }`}
                  >
                    {selected && <Check size={13} strokeWidth={2.8} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenFolder(folder)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <FolderGlyph
                      color={folder.color}
                      iconName={folder.iconName}
                      iconColor={folder.iconColor}
                      size={compact ? 'xs' : 'sm'}
                      folderStyle={folderStyle}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                        {folder.name}
                      </p>
                      <p className="text-xs md:hidden tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {folderCounts.get(folder.id) || 0} itens · {formatRelativePtBr(folder.updatedAt)}
                      </p>
                    </div>
                  </button>
                </div>
                <span className="hidden md:inline text-xs" style={{ color: 'var(--text-muted)' }}>
                  Pasta
                </span>
                <span className="hidden md:inline text-xs text-right font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {(() => {
                    const count = folderCounts.get(folder.id) || 0;
                    return count === 1 ? '1 item' : `${count} itens`;
                  })()}
                </span>
                <span className="hidden md:inline text-xs text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {formatRelativePtBr(folder.updatedAt)}
                </span>
                <div className="flex items-center justify-end gap-0.5">
                  <button
                    type="button"
                    aria-label={`Favoritar pasta ${folder.name}`}
                    onClick={() => onToggleStarFolder(folder)}
                    className="w-9 h-9 rounded-lg hidden sm:flex items-center justify-center hover:bg-[var(--bg-subtle)]"
                  >
                    <Star
                      size={15}
                      className={folder.starred ? 'fill-amber-400 text-amber-400' : 'text-[var(--text-muted)]'}
                    />
                  </button>
                  <button
                    type="button"
                    aria-label={`Opções de ${folder.name}`}
                    aria-haspopup="menu"
                    aria-expanded={openMenu?.key === `fld-${folder.id}`}
                    data-menu-trigger={`fld-${folder.id}`}
                    onClick={(e) => toggleItemMenu(e, 'folder', folder.id)}
                    className="w-10 h-10 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <MoreHorizontal size={17} />
                  </button>
                </div>
              </div>
            );
          })}

          {files.map((file) => {
            const selected = selectedFileIds.has(file.id);
            return (
              <div
                key={file.id}
                data-file-id={file.id}
                onMouseEnter={() => safePrefetch(file)}
                draggable={!isTrash}
                onDragStart={(e) => handleDragStartFile(e, file)}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    onOpenFile(file);
                  }
                }}
                className={`relative grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_110px_110px_130px_84px] items-center gap-3 px-3 sm:px-4 transition-colors cursor-pointer ${
                  compact ? 'min-h-[46px] py-1.5' : 'min-h-[58px] py-2.5'
                } hover:bg-[var(--bg-hover)]`}
                style={{
                  backgroundColor: selected ? 'var(--accent-soft)' : undefined,
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    aria-label={selected ? `Desselecionar ${file.name}` : `Selecionar ${file.name}`}
                    onClick={() => onToggleSelectFile(file.id)}
                    className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors border ${
                      selected
                        ? 'btn-accent border-transparent'
                        : 'border-[var(--border-strong)] bg-transparent'
                    }`}
                  >
                    {selected && <Check size={13} strokeWidth={2.8} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenFile(file)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <div className={`${compact ? 'w-7 h-7' : 'w-9 h-9'} rounded-lg overflow-hidden shrink-0 border border-black/5`}>
                      <FileThumbnail file={file} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                        {displayName(file)}
                      </p>
                      <p className="text-xs md:hidden tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {formatBytes(file.sizeBytes)} · {formatRelativePtBr(file.updatedAt)}
                      </p>
                    </div>
                  </button>
                </div>
                <span className="hidden md:inline text-xs" style={{ color: 'var(--text-muted)' }}>
                  {CATEGORY_LABELS[file.category]}
                </span>
                <span className="hidden md:inline text-xs text-right font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {formatBytes(file.sizeBytes)}
                </span>
                <span className="hidden md:inline text-xs text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {formatRelativePtBr(file.updatedAt)}
                </span>
                <div className="flex items-center justify-end gap-0.5">
                  <button
                    type="button"
                    aria-label={`Compartilhar ${file.name}`}
                    onClick={() => onShareFile(file)}
                    className="w-9 h-9 rounded-lg hidden sm:flex items-center justify-center hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Share2 size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Opções de ${file.name}`}
                    aria-haspopup="menu"
                    aria-expanded={openMenu?.key === `fil-${file.id}`}
                    data-menu-trigger={`fil-${file.id}`}
                    onClick={(e) => toggleItemMenu(e, 'file', file.id)}
                    className="w-10 h-10 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <MoreHorizontal size={17} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        {renderActiveMenuPortal()}
      </div>
    );
  }

  /* === 4. GALLERY (VISUAL SHOWCASE) === */
  if (viewMode === 'gallery') {
    return (
      <div className="space-y-6">
        {folders.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {folders.map((folder) => (
              <div
                key={folder.id}
                data-folder-id={folder.id}
                {...folderDropProps(folder)}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    onOpenFolder(folder);
                  }
                }}
                className="relative surface-card p-3 flex items-center gap-3 hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                style={{
                  borderColor: dragOverFolderId === folder.id ? 'var(--accent)' : undefined,
                }}
              >
                <button
                  type="button"
                  onClick={() => onOpenFolder(folder)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left"
                >
                  <FolderGlyph
                    color={folder.color}
                    iconName={folder.iconName}
                    iconColor={folder.iconColor}
                    size="sm"
                    folderStyle={folderStyle}
                  />
                  <span className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                    {folder.name}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Opções de ${folder.name}`}
                  aria-haspopup="menu"
                  aria-expanded={openMenu?.key === `fld-${folder.id}`}
                  data-menu-trigger={`fld-${folder.id}`}
                  onClick={(e) => toggleItemMenu(e, 'folder', folder.id)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <MoreHorizontal size={16} />
                </button>
              </div>
            ))}
          </div>
        )}

        {files.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {files.map((file) => (
              <div
                key={file.id}
                data-file-id={file.id}
                onMouseEnter={() => safePrefetch(file)}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    onOpenFile(file);
                  }
                }}
                className="relative group rounded-2xl overflow-hidden aspect-[4/3] surface-card cursor-pointer"
              >
                <button
                  type="button"
                  onClick={() => onOpenFile(file)}
                  className="w-full h-full block text-left"
                >
                  <FileThumbnail file={file} className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                  <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/80 via-black/35 to-transparent text-white">
                    <p className="text-sm font-semibold truncate">{displayName(file)}</p>
                    <p className="text-xs text-slate-200 tabular-nums">
                      {CATEGORY_LABELS[file.category]} · {formatBytes(file.sizeBytes)}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Opções de ${file.name}`}
                  aria-haspopup="menu"
                  aria-expanded={openMenu?.key === `fil-${file.id}`}
                  data-menu-trigger={`fil-${file.id}`}
                  onClick={(e) => toggleItemMenu(e, 'file', file.id)}
                  className="absolute top-3 right-3 w-9 h-9 rounded-xl bg-black/50 text-white flex items-center justify-center backdrop-blur-sm hover:bg-black/70"
                >
                  <MoreHorizontal size={17} />
                </button>
              </div>
            ))}
          </div>
        )}
        {renderActiveMenuPortal()}
      </div>
    );
  }

  /* === 5. GRID COMPACT, 6. GRID STANDARD, 7. GRID LARGE === */
  const effectiveFolderSize =
    viewMode === 'grid-compact'
      ? 'compact'
      : viewMode === 'grid-large'
      ? 'large'
      : folderSize;

  const folderGridCls =
    effectiveFolderSize === 'compact'
      ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2.5'
      : effectiveFolderSize === 'large'
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
      : 'grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-3.5';

  const fileGridCls =
    viewMode === 'grid-compact'
      ? 'grid-cols-2 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7 gap-3'
      : viewMode === 'grid-large'
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5'
      : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4';

  const thumbAspect =
    fileThumbRatio === 'square'
      ? 'aspect-square'
      : fileThumbRatio === 'compact'
      ? 'aspect-[16/9]'
      : viewMode === 'grid-compact'
      ? 'aspect-square'
      : 'aspect-[4/3]';

  return (
    <div className="space-y-6">
      {folders.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold tracking-wide px-0.5" style={{ color: 'var(--text-muted)' }}>
            Pastas ({folders.length})
          </h3>
          <div className={`grid ${folderGridCls}`}>
            {folders.map((folder) => {
              const selected = selectedFolderIds.has(folder.id);
              const dropActive = dragOverFolderId === folder.id;
              return (
                <div
                  key={folder.id}
                  data-folder-id={folder.id}
                  {...folderDropProps(folder)}
                  onAuxClick={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      onOpenFolder(folder);
                    }
                  }}
                  className={`relative surface-card cv-item transition-colors duration-150 hover:border-[var(--border-strong)] group cursor-pointer ${
                    effectiveFolderSize === 'compact' ? 'p-2.5' : effectiveFolderSize === 'large' ? 'p-5' : 'p-3.5'
                  }`}
                  style={{
                    borderColor:
                      dropActive || selected ? 'var(--accent)' : 'var(--border-color)',
                    backgroundColor:
                      dropActive || selected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onOpenFolder(folder)}
                    className={`w-full text-left flex ${
                      effectiveFolderSize === 'large'
                        ? 'flex-col items-start gap-3.5'
                        : effectiveFolderSize === 'compact'
                        ? 'flex-col sm:flex-row items-start sm:items-center gap-2'
                        : 'flex-col sm:flex-row items-start sm:items-center gap-3'
                    }`}
                  >
                    <FolderGlyph
                      color={folder.color}
                      iconName={folder.iconName}
                      iconColor={folder.iconColor}
                      size={effectiveFolderSize === 'compact' ? 'sm' : effectiveFolderSize === 'large' ? 'lg' : 'md'}
                      folderStyle={folderStyle}
                    />
                    <div className="min-w-0 flex-1 w-full sm:pr-7">
                      <p className={`${effectiveFolderSize === 'compact' ? 'text-xs' : 'text-sm'} font-semibold truncate`} style={{ color: 'var(--text-primary)' }}>
                        {folder.name}
                      </p>
                      {(showFolderCounts || (showFolderStar && folder.starred)) && (
                        <p className="text-[11px] mt-0.5 tabular-nums truncate flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                          {showFolderCounts && (
                            <span>
                              {(() => {
                                const count = folderCounts.get(folder.id) || 0;
                                return count === 1 ? '1 item' : `${count} itens`;
                              })()}
                            </span>
                          )}
                          {showFolderStar && folder.starred && (
                            <Star size={11} className="fill-amber-400 text-amber-400 shrink-0" aria-label="Favorita" />
                          )}
                        </p>
                      )}
                      {effectiveFolderSize === 'large' && folder.description && (
                        <p className="text-xs mt-1.5 line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                          {folder.description}
                        </p>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-label={`Opções de ${folder.name}`}
                    aria-haspopup="menu"
                    aria-expanded={openMenu?.key === `fld-${folder.id}`}
                    data-menu-trigger={`fld-${folder.id}`}
                    onClick={(e) => toggleItemMenu(e, 'folder', folder.id)}
                    className="absolute top-2.5 right-2 w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {files.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold tracking-wide px-0.5" style={{ color: 'var(--text-muted)' }}>
            Arquivos ({files.length})
          </h3>
          <div className={`grid ${fileGridCls}`}>
            {files.map((file) => {
              const selected = selectedFileIds.has(file.id);
              const meta = fileMetaLine(file);
              return (
                <div
                  key={file.id}
                  data-file-id={file.id}
                  onMouseEnter={() => safePrefetch(file)}
                  draggable={!isTrash}
                  onDragStart={(e) => handleDragStartFile(e, file)}
                  onAuxClick={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      onOpenFile(file);
                    }
                  }}
                  className="relative surface-card cv-item overflow-visible flex flex-col transition-colors duration-150 hover:border-[var(--border-strong)] group cursor-pointer"
                  style={{
                    borderColor: selected ? 'var(--accent)' : 'var(--border-color)',
                    backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onOpenFile(file)}
                    className={`w-full ${thumbAspect} overflow-hidden rounded-t-[calc(var(--radius-card)-1px)] block relative`}
                    style={{ backgroundColor: 'var(--bg-subtle)' }}
                  >
                    <FileThumbnail file={file} />
                    {showFileCategoryBadge && (
                      <span
                        className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-black/65 text-white backdrop-blur-[2px]"
                      >
                        {CATEGORY_LABELS[file.category]}
                      </span>
                    )}
                  </button>

                  {/* Select checkbox — clean on mobile photos unless selected or hovered */}
                  <button
                    type="button"
                    aria-label={selected ? `Desselecionar ${file.name}` : `Selecionar ${file.name}`}
                    onClick={() => onToggleSelectFile(file.id)}
                    className={`absolute top-2 left-2 w-7 h-7 rounded-full flex items-center justify-center transition-opacity border ${
                      selected
                        ? 'opacity-100 btn-accent border-transparent'
                        : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 bg-white/90 dark:bg-slate-900/90 border-black/15 dark:border-white/20 text-transparent'
                    }`}
                  >
                    <Check size={14} strokeWidth={2.8} />
                  </button>

                  {/* Menu button */}
                  <button
                    type="button"
                    aria-label={`Opções de ${file.name}`}
                    aria-haspopup="menu"
                    aria-expanded={openMenu?.key === `fil-${file.id}`}
                    data-menu-trigger={`fil-${file.id}`}
                    onClick={(e) => toggleItemMenu(e, 'file', file.id)}
                    className="absolute top-2 right-2 w-8 h-8 rounded-full flex items-center justify-center bg-white/92 dark:bg-slate-900/88 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 shadow-sm transition-colors"
                  >
                    <MoreHorizontal size={15} />
                  </button>

                  {/* Metadata */}
                  <button
                    type="button"
                    onClick={() => onOpenFile(file)}
                    className={`w-full text-left flex-1 ${
                      viewMode === 'grid-compact' ? 'p-2.5' : 'p-3'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p
                        className={`${
                          viewMode === 'grid-compact' ? 'text-xs' : 'text-sm'
                        } font-semibold truncate flex-1`}
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {displayName(file)}
                      </p>
                      {showCodeIntegrityBadge && (
                        <ShieldCheck
                          size={13}
                          className="text-emerald-600 dark:text-emerald-400 shrink-0"
                          aria-label="Integridade verificada"
                        />
                      )}
                    </div>
                    {meta && (
                      <p className="text-[11px] mt-0.5 tabular-nums truncate" style={{ color: 'var(--text-muted)' }}>
                        {meta}
                      </p>
                    )}
                    {viewMode === 'grid-large' && file.description && (
                      <p className="text-xs mt-1.5 line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                        {file.description}
                      </p>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {renderActiveMenuPortal()}
    </div>
  );
};

export const FileViews = React.memo(FileViewsInner);

const MenuBtn: React.FC<{
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  danger?: boolean;
  onClick: () => void;
}> = ({ icon: Icon, label, danger, onClick }) => (
  <button
    type="button"
    role="menuitem"
    onClick={onClick}
    className={`w-full h-9 px-2.5 rounded-xl text-[13px] font-medium flex items-center gap-2.5 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer ${
      danger ? 'text-red-600 dark:text-red-400' : ''
    }`}
    style={danger ? undefined : { color: 'var(--text-primary)' }}
  >
    <Icon size={15} />
    <span className="truncate">{label}</span>
  </button>
);

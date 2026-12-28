import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Link2,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CloudFile,
  CloudFolder,
  CloudSection,
  CloudShareRecord,
  CloudStorageSummary,
  CloudViewMode,
} from '../../types/cloud';
import {
  CATEGORY_LABELS,
  formatBytes,
  VIEW_MODE_OPTIONS,
} from '../../utils/cloudUtils';

export function exportCatalogJson(params: {
  ownerHandle: string;
  folders: CloudFolder[];
  files: CloudFile[];
  shares: CloudShareRecord[];
}): void {
  const safeCatalog = {
    exportedAt: new Date().toISOString(),
    owner: params.ownerHandle,
    totals: {
      folders: params.folders.filter((f) => f.trashedAt === null).length,
      files: params.files.filter((f) => f.trashedAt === null).length,
      trashed:
        params.folders.filter((f) => f.trashedAt !== null).length +
        params.files.filter((f) => f.trashedAt !== null).length,
      activeLinks: params.shares.filter((s) => s.active).length,
    },
    folders: params.folders.map((f) => ({
      name: f.name,
      color: f.color,
      iconName: f.iconName,
      starred: f.starred,
      trashed: f.trashedAt !== null,
      updatedAt: new Date(f.updatedAt).toISOString(),
    })),
    files: params.files.map((f) => ({
      name: f.name,
      category: f.category,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      codec: f.codec,
      checksumFnv1a: f.checksumFnv1a,
      codeVersion: f.codeVersion,
      starred: f.starred,
      trashed: f.trashedAt !== null,
      updatedAt: new Date(f.updatedAt).toISOString(),
    })),
    sharesSummary: params.shares.map((s) => ({
      label: s.label,
      fileName: s.fileName,
      accessLevel: s.accessLevel,
      stylePreset: s.stylePreset || 'card',
      active: s.active,
      expiresAt: s.expiresAt ? new Date(s.expiresAt).toISOString() : null,
      viewsCount: s.viewsCount,
      downloadsCount: s.downloadsCount,
    })),
  };

  const blob = new Blob([JSON.stringify(safeCatalog, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pappo-catalogo-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value ?? '');
  if (/[",\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportCatalogCsv(params: {
  folders: CloudFolder[];
  files: CloudFile[];
}): void {
  const folderById = new Map(params.folders.map((f) => [f.id, f.name]));
  const header = [
    'Nome',
    'Categoria',
    'Pasta',
    'Tamanho (bytes)',
    'Tamanho legivel',
    'Tipo MIME',
    'Checksum',
    'Favorito',
    'Lixeira',
    'Atualizado em',
  ];
  const rows = params.files.map((f) => [
    f.name,
    CATEGORY_LABELS[f.category],
    f.folderId ? folderById.get(f.folderId) || 'Pasta' : 'Meu Drive',
    f.sizeBytes,
    formatBytes(f.sizeBytes),
    f.mimeType,
    f.checksumFnv1a,
    f.starred ? 'Sim' : 'Não',
    f.trashedAt !== null ? 'Sim' : 'Não',
    new Date(f.updatedAt).toISOString(),
  ]);
  const csv = [header, ...rows]
    .map((line) => line.map(escapeCsvCell).join(';'))
    .join('\n');

  const blob = new Blob([`\uFEFF${csv}`], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pappo-relatorio-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

interface CommandItem {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  shortcut?: string;
  icon: React.ComponentType<{ size?: number }>;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  folders: CloudFolder[];
  files: CloudFile[];
  isDark: boolean;
  onClose: () => void;
  onNavigateSection: (section: CloudSection) => void;
  onOpenFolder: (folder: CloudFolder) => void;
  onOpenFile: (file: CloudFile) => void;
  onSetViewMode: (mode: CloudViewMode) => void;
  onToggleTheme: () => void;
  onUpload: () => void;
  onNewFolder: () => void;
  onNewNote: () => void;
  onExportCatalog: () => void;
  onOpenDiagnostics: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  folders,
  files,
  isDark,
  onClose,
  onNavigateSection,
  onOpenFolder,
  onOpenFile,
  onSetViewMode,
  onToggleTheme,
  onUpload,
  onNewFolder,
  onNewNote,
  onExportCatalog,
  onOpenDiagnostics,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const actions: CommandItem[] = [
      { id: 'act-upload', group: 'Ações', label: 'Enviar arquivo', shortcut: 'U', icon: Upload, onSelect: onUpload },
      { id: 'act-folder', group: 'Ações', label: 'Nova pasta personalizada', icon: FolderPlus, onSelect: onNewFolder },
      { id: 'act-note', group: 'Ações', label: 'Nova nota de texto', shortcut: 'N', icon: FilePlus2, onSelect: onNewNote },
      { id: 'act-diag', group: 'Ferramentas', label: 'Verificar integridade e resumo', icon: ShieldCheck, onSelect: onOpenDiagnostics },
      { id: 'act-export', group: 'Ferramentas', label: 'Exportar catálogo (.json)', icon: Download, onSelect: onExportCatalog },
      {
        id: 'act-theme',
        group: 'Ferramentas',
        label: isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro',
        icon: isDark ? Sun : Moon,
        onSelect: onToggleTheme,
      },
      { id: 'nav-drive', group: 'Navegar', label: 'Meu Drive', icon: Cloud, onSelect: () => onNavigateSection('drive') },
      { id: 'nav-recent', group: 'Navegar', label: 'Recentes', icon: Clock, onSelect: () => onNavigateSection('recent') },
      { id: 'nav-starred', group: 'Navegar', label: 'Favoritos', icon: Star, onSelect: () => onNavigateSection('starred') },
      { id: 'nav-shared', group: 'Navegar', label: 'Links compartilhados', icon: Link2, onSelect: () => onNavigateSection('shared') },
      { id: 'nav-activity', group: 'Navegar', label: 'Registro de acessos', icon: Activity, onSelect: () => onNavigateSection('activity') },
      { id: 'nav-storage', group: 'Navegar', label: 'Armazenamento', icon: HardDrive, onSelect: () => onNavigateSection('storage') },
      { id: 'nav-trash', group: 'Navegar', label: 'Lixeira', icon: Trash2, onSelect: () => onNavigateSection('trash') },
      { id: 'nav-settings', group: 'Navegar', label: 'Configurações', icon: Settings, onSelect: () => onNavigateSection('settings') },
    ];

    const folderItems: CommandItem[] = folders
      .filter((f) => f.trashedAt === null)
      .slice(0, 20)
      .map((f) => ({
        id: `fld-${f.id}`,
        group: 'Pastas',
        label: f.name,
        icon: Folder,
        onSelect: () => onOpenFolder(f),
      }));

    const fileItems: CommandItem[] = files
      .filter((f) => f.trashedAt === null)
      .slice(0, 30)
      .map((f) => ({
        id: `fil-${f.id}`,
        group: 'Arquivos',
        label: f.name,
        subtitle: `${CATEGORY_LABELS[f.category]} · ${formatBytes(f.sizeBytes)}`,
        icon: FileText,
        onSelect: () => onOpenFile(f),
      }));

    const viewItems: CommandItem[] = VIEW_MODE_OPTIONS.map((v) => ({
      id: `vw-${v.id}`,
      group: 'Visualização',
      label: `Modo: ${v.label}`,
      subtitle: v.description,
      icon: Cloud,
      onSelect: () => onSetViewMode(v.id),
    }));

    const q = query.trim().toLowerCase();
    const all = [...actions, ...folderItems, ...fileItems, ...viewItems];
    if (!q) return all.slice(0, 14);
    return all
      .filter(
        (i) =>
          i.label.toLowerCase().includes(q) ||
          i.group.toLowerCase().includes(q) ||
          (i.subtitle || '').toLowerCase().includes(q)
      )
      .slice(0, 18);
  }, [
    query,
    folders,
    files,
    isDark,
    onUpload,
    onNewFolder,
    onNewNote,
    onOpenDiagnostics,
    onExportCatalog,
    onToggleTheme,
    onNavigateSection,
    onOpenFolder,
    onOpenFile,
    onSetViewMode,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const runItem = (item: CommandItem) => {
    onClose();
    item.onSelect();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] sm:pt-[14vh] px-3 bg-black/45 backdrop-blur-[3px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Busca e comandos rápidos"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-3xl floating-popover overflow-hidden animate-sheet-up">
        <div
          className="flex items-center gap-3 px-4 h-14"
          style={{ borderBottom: '1px solid var(--border-color)' }}
        >
          <Search size={18} style={{ color: 'var(--text-muted)' }} className="shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && items[activeIndex]) {
                e.preventDefault();
                runItem(items[activeIndex]);
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
            placeholder="Buscar arquivos, pastas ou comandos..."
            className="flex-1 bg-transparent text-sm outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar busca rápida"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[56dvh] overflow-y-auto p-2 space-y-0.5">
          {items.length === 0 ? (
            <p className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Nenhum comando ou item encontrado.
            </p>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => runItem(item)}
                  className="w-full px-3 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: active ? 'var(--bg-surface)' : 'var(--bg-subtle)',
                        color: active ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      <Icon size={15} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{item.label}</p>
                      <p className="text-[11px] truncate opacity-70">
                        {item.subtitle || item.group}
                      </p>
                    </div>
                  </div>
                  {item.shortcut && (
                    <kbd
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded-md shrink-0"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {item.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

interface VaultDiagnosticsModalProps {
  open: boolean;
  files: CloudFile[];
  folders: CloudFolder[];
  shares: CloudShareRecord[];
  summary?: CloudStorageSummary;
  onClose: () => void;
  onOpenSection: (section: CloudSection) => void;
  onExportCatalog: () => void;
}

export const VaultDiagnosticsModal: React.FC<VaultDiagnosticsModalProps> = ({
  open,
  files,
  folders,
  shares,
  summary,
  onClose,
  onOpenSection,
  onExportCatalog,
}) => {
  const stats = useMemo(() => {
    const activeFiles = files.filter((f) => f.trashedAt === null);
    const verified = activeFiles.filter((f) => Boolean(f.checksumFnv1a && f.codeVersion)).length;
    const compressed = activeFiles.filter((f) => f.codec === 'gz64').length;
    const now = Date.now();
    const expiredLinks = shares.filter((s) => s.active && s.expiresAt !== null && s.expiresAt <= now).length;
    const pausedLinks = shares.filter((s) => !s.active).length;
    const topFiles = activeFiles
      .slice()
      .sort((a, b) => b.sizeBytes - a.sizeBytes)
      .slice(0, 4);
    return { activeFiles, verified, compressed, expiredLinks, pausedLinks, topFiles };
  }, [files, shares]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 backdrop-blur-[3px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Integridade e ferramentas do cofre"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl floating-popover overflow-hidden animate-sheet-up">
        <div
          className="px-5 py-4 flex items-center justify-between gap-3"
          style={{ borderBottom: '1px solid var(--border-color)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <ShieldCheck size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Resumo e integridade
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Verificação dos arquivos preservados na sua conta
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Status line */}
          <div
            className="p-3.5 rounded-2xl flex items-center gap-3"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <CheckCircle2 size={20} className="text-emerald-600 shrink-0" />
            <div className="text-xs">
              <p className="font-bold" style={{ color: 'var(--text-primary)' }}>
                {stats.verified} de {stats.activeFiles.length} arquivos verificados
              </p>
              <p className="mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {folders.filter((f) => f.trashedAt === null).length} pastas · {stats.compressed} compactados ·{' '}
                {summary ? `${summary.usedPercent}% da cota` : ''}
              </p>
            </div>
          </div>

          {/* Metrics grid */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-2xl text-center" style={{ backgroundColor: 'var(--bg-subtle)' }}>
              <p className="text-lg font-bold font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {stats.expiredLinks}
              </p>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Links vencidos
              </p>
            </div>
            <div className="p-3 rounded-2xl text-center" style={{ backgroundColor: 'var(--bg-subtle)' }}>
              <p className="text-lg font-bold font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {stats.pausedLinks}
              </p>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Pausados
              </p>
            </div>
            <div className="p-3 rounded-2xl text-center" style={{ backgroundColor: 'var(--bg-subtle)' }}>
              <p className="text-lg font-bold font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {summary?.trashCount ?? 0}
              </p>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Na lixeira
              </p>
            </div>
          </div>

          {/* Largest files */}
          {stats.topFiles.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold px-1" style={{ color: 'var(--text-secondary)' }}>
                Maiores arquivos
              </p>
              <div className="rounded-2xl divide-y overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-color)' }}>
                {stats.topFiles.map((file) => (
                  <div key={file.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                      {file.name}
                    </span>
                    <span className="font-mono tabular-nums shrink-0" style={{ color: 'var(--text-muted)' }}>
                      {formatBytes(file.sizeBytes)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick tool buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onExportCatalog}
              className="flex-1 h-10 px-4 rounded-full text-xs font-semibold btn-accent flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Download size={14} />
              <span>Exportar catálogo</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSection('shared');
              }}
              className="h-10 px-4 rounded-full text-xs font-semibold hover:bg-[var(--bg-hover)] whitespace-nowrap"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
            >
              Ver links
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSection('trash');
              }}
              className="h-10 px-4 rounded-full text-xs font-semibold hover:bg-[var(--bg-hover)] whitespace-nowrap"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
            >
              Lixeira
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  Download,
  FilePlus2,
  FileSpreadsheet,
  FolderKanban,
  Keyboard,
  Link2,
  Pause,
  Play,
  Replace,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CloudFile,
  CloudFileCategory,
  CloudFolder,
  CloudSection,
  CloudShareRecord,
  CloudStorageSummary,
} from '../../types/cloud';
import {
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  formatBytes,
  formatTimeRemainingPtBr,
} from '../../utils/cloudUtils';

export type ToolsTab = 'organize' | 'cleanup' | 'batch' | 'links' | 'data';

const CATEGORY_ICON_MAP: Record<CloudFileCategory, string> = {
  image: 'Image',
  video: 'Video',
  pdf: 'FileText',
  text: 'FileCode2',
  audio: 'Music',
  code: 'Code2',
  archive: 'FileArchive',
  other: 'Folder',
};

const NOTE_TEMPLATES: Array<{
  id: string;
  title: string;
  fileName: string;
  content: string;
}> = [
  {
    id: 'tasks',
    title: 'Lista de tarefas',
    fileName: 'Lista-de-Tarefas.md',
    content: '# Lista de tarefas\n\n- [ ] Prioridade 1\n- [ ] Prioridade 2\n- [ ] Prioridade 3\n\n## Observações\n',
  },
  {
    id: 'meeting',
    title: 'Resumo de reunião',
    fileName: 'Resumo-Reuniao.md',
    content: `# Resumo de reunião\n\n**Data:** ${new Date().toLocaleDateString('pt-BR')}\n**Participantes:**\n\n## Principais decisões\n- \n\n## Próximos passos\n- [ ] \n`,
  },
  {
    id: 'checklist',
    title: 'Checklist rápido',
    fileName: 'Checklist-Rapido.md',
    content: '# Checklist\n\n- [ ] Item essencial\n- [ ] Revisar documentos\n- [ ] Confirmar envio\n',
  },
  {
    id: 'brief',
    title: 'Briefing de projeto',
    fileName: 'Briefing-Projeto.md',
    content: '# Briefing de projeto\n\n## Objetivo\n\n## Público-alvo\n\n## Entregas e prazos\n- \n',
  },
];

interface ToolsSuiteModalProps {
  open: boolean;
  initialTab: ToolsTab;
  folders: CloudFolder[];
  files: CloudFile[];
  shares: CloudShareRecord[];
  currentFolderId: string | null;
  selectedFileIds: Set<string>;
  visibleFiles: CloudFile[];
  visibleFolders: CloudFolder[];
  summary?: CloudStorageSummary;
  onClose: () => void;
  onOpenFile: (file: CloudFile) => void;
  onNavigateSection: (section: CloudSection) => void;
  onSelectIds: (folderIds: Set<string>, fileIds: Set<string>) => void;
  onCreateFolder: (payload: {
    name: string;
    color: string;
    iconName: string;
    iconColor: string;
    parentId: string | null;
  }) => Promise<CloudFolder>;
  onCreateNote: (payload: { name: string; content: string; folderId: string | null }) => Promise<void>;
  onUpdateFile: (id: string, patch: { name?: string; folderId?: string | null; trashed?: boolean }) => Promise<void>;
  onUpdateShare: (id: string, patch: { active?: boolean; expiresAt?: number | null }) => Promise<void>;
  onDeleteShare: (id: string) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
  onExportJson: () => void;
  onExportCsv: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

const TOOL_TABS: Array<{
  id: ToolsTab;
  label: string;
  icon: React.ComponentType<{ size?: number }>;
}> = [
  { id: 'organize', label: 'Organizar', icon: FolderKanban },
  { id: 'cleanup', label: 'Limpeza', icon: Copy },
  { id: 'batch', label: 'Lote', icon: Replace },
  { id: 'links', label: 'Links', icon: Link2 },
  { id: 'data', label: 'Dados', icon: ShieldCheck },
];

export const ToolsSuiteModal: React.FC<ToolsSuiteModalProps> = ({
  open,
  initialTab,
  folders,
  files,
  shares,
  currentFolderId,
  selectedFileIds,
  visibleFiles,
  visibleFolders,
  summary,
  onClose,
  onOpenFile,
  onNavigateSection,
  onSelectIds,
  onCreateFolder,
  onCreateNote,
  onUpdateFile,
  onUpdateShare,
  onDeleteShare,
  onEmptyTrash,
  onExportJson,
  onExportCsv,
  onRefresh,
  onToast,
}) => {
  const [tab, setTab] = useState<ToolsTab>(initialTab);
  const [busy, setBusy] = useState(false);

  // Batch rename state
  const [prefix, setPrefix] = useState('');
  const [suffix, setSuffix] = useState('');
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');

  // Link filter
  const [linkFilter, setLinkFilter] = useState<'all' | 'expired' | 'paused'>('all');

  React.useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const activeFiles = useMemo(() => files.filter((f) => f.trashedAt === null), [files]);
  const activeFolders = useMemo(() => folders.filter((f) => f.trashedAt === null), [folders]);

  // Auto-organizer candidates (loose files in current folder)
  const looseByCategory = useMemo(() => {
    const loose = activeFiles.filter((f) => f.folderId === currentFolderId);
    const map = new Map<CloudFileCategory, CloudFile[]>();
    for (const f of loose) {
      const list = map.get(f.category) || [];
      list.push(f);
      map.set(f.category, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [activeFiles, currentFolderId]);

  // All tags across files
  const tagCounts = useMemo(() => {
    const counts = new Map<string, CloudFile[]>();
    for (const f of activeFiles) {
      for (const t of f.tags || []) {
        const clean = t.trim();
        if (!clean) continue;
        const arr = counts.get(clean) || [];
        arr.push(f);
        counts.set(clean, arr);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [activeFiles]);

  // Duplicate detector (checksumFnv1a + sizeBytes)
  const duplicateGroups = useMemo(() => {
    const buckets = new Map<string, CloudFile[]>();
    for (const f of activeFiles) {
      const key = `${f.sizeBytes}:${f.checksumFnv1a}`;
      const list = buckets.get(key) || [];
      list.push(f);
      buckets.set(key, list);
    }
    return Array.from(buckets.values()).filter((g) => g.length > 1);
  }, [activeFiles]);

  // Largest files
  const largestFiles = useMemo(
    () => activeFiles.slice().sort((a, b) => b.sizeBytes - a.sizeBytes).slice(0, 6),
    [activeFiles]
  );

  // Batch rename targets
  const batchTargets = useMemo(() => {
    if (selectedFileIds.size > 0) {
      return activeFiles.filter((f) => selectedFileIds.has(f.id));
    }
    return visibleFiles;
  }, [activeFiles, selectedFileIds, visibleFiles]);

  const computeRenamed = (original: string) => {
    const dot = original.lastIndexOf('.');
    const hasExt = dot > 0 && dot < original.length - 1;
    let base = hasExt ? original.slice(0, dot) : original;
    const ext = hasExt ? original.slice(dot) : '';
    if (findText) {
      base = base.split(findText).join(replaceText);
    }
    return `${prefix}${base}${suffix}${ext}`;
  };

  const renamePreview = useMemo(
    () =>
      batchTargets.map((f) => ({
        file: f,
        nextName: computeRenamed(f.name),
      })),
    [batchTargets, prefix, suffix, findText, replaceText]
  );

  const now = Date.now();
  const expiredShares = useMemo(
    () => shares.filter((s) => s.active && s.expiresAt !== null && s.expiresAt <= now),
    [shares, now]
  );
  const pausedShares = useMemo(() => shares.filter((s) => !s.active), [shares]);
  const filteredShares = useMemo(() => {
    if (linkFilter === 'expired') return expiredShares;
    if (linkFilter === 'paused') return pausedShares;
    return shares;
  }, [shares, expiredShares, pausedShares, linkFilter]);

  if (!open) return null;

  const handleAutoOrganize = async (category?: CloudFileCategory) => {
    const groups = category
      ? looseByCategory.filter(([cat]) => cat === category)
      : looseByCategory;
    if (groups.length === 0) return;

    setBusy(true);
    try {
      let movedCount = 0;
      for (const [cat, items] of groups) {
        const folderName = CATEGORY_LABELS[cat];
        let target = activeFolders.find(
          (f) =>
            f.parentId === currentFolderId &&
            f.name.toLowerCase() === folderName.toLowerCase()
        );
        if (!target) {
          target = await onCreateFolder({
            name: folderName,
            color: CATEGORY_COLORS[cat],
            iconName: CATEGORY_ICON_MAP[cat] || 'Folder',
            iconColor: '#FFFFFF',
            parentId: currentFolderId,
          });
        }
        for (const item of items) {
          await onUpdateFile(item.id, { folderId: target.id });
          movedCount += 1;
        }
      }
      await onRefresh();
      onToast(`${movedCount} ${movedCount === 1 ? 'arquivo organizado' : 'arquivos organizados'}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleApplyBatchRename = async () => {
    const changed = renamePreview.filter(
      (r) => r.nextName.trim() && r.nextName !== r.file.name
    );
    if (changed.length === 0) {
      onToast('Nenhuma alteração de nome para aplicar.');
      return;
    }
    setBusy(true);
    try {
      for (const row of changed) {
        await onUpdateFile(row.file.id, { name: row.nextName.trim() });
      }
      setPrefix('');
      setSuffix('');
      setFindText('');
      setReplaceText('');
      await onRefresh();
      onToast(`${changed.length} ${changed.length === 1 ? 'arquivo renomeado' : 'arquivos renomeados'}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveExpiredLinks = async () => {
    if (expiredShares.length === 0) return;
    setBusy(true);
    try {
      for (const s of expiredShares) {
        await onDeleteShare(s.id);
      }
      await onRefresh();
      onToast(`${expiredShares.length} links vencidos removidos.`);
    } finally {
      setBusy(false);
    }
  };

  const verifiedCount = activeFiles.filter((f) => Boolean(f.checksumFnv1a && f.codeVersion)).length;
  const compressedCount = activeFiles.filter((f) => f.codec === 'gz64').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 backdrop-blur-[3px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Central de Ferramentas"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-2xl max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl floating-popover overflow-hidden animate-sheet-up">
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Sparkles size={17} />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>
                Central de Ferramentas
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Organização, limpeza, renomeação em lote, links e relatórios
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar ferramentas"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)]"
            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
          >
            <X size={17} />
          </button>
        </div>

        {/* 5-Tab Bar */}
        <div className="px-5 pb-3 shrink-0" style={{ borderBottom: '1px solid var(--border-color)' }}>
          <div
            role="tablist"
            aria-label="Categorias de ferramentas"
            className="grid grid-cols-5 gap-1 p-1 rounded-2xl"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            {TOOL_TABS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`min-h-[40px] px-1.5 rounded-xl text-[10px] sm:text-xs font-semibold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap transition-all ${
                    active ? 'shadow-sm' : 'hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                  style={{
                    backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  <Icon size={14} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* ============ TAB: ORGANIZAR ============ */}
          {tab === 'organize' && (
            <>
              {/* Auto-organizer */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                      Organizar automaticamente por tipo
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Agrupa arquivos soltos da pasta atual em pastas coloridas com ícones.
                    </p>
                  </div>
                  {looseByCategory.length > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleAutoOrganize()}
                      className="h-9 px-3.5 rounded-full text-xs font-semibold btn-accent whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      Organizar tudo
                    </button>
                  )}
                </div>

                {looseByCategory.length === 0 ? (
                  <p
                    className="p-4 rounded-2xl text-xs text-center"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                  >
                    Nenhum arquivo solto nesta pasta para agrupar.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {looseByCategory.map(([cat, list]) => (
                      <div
                        key={cat}
                        className="p-3 rounded-2xl flex items-center justify-between gap-2"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: CATEGORY_COLORS[cat] }}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                              {CATEGORY_LABELS[cat]}
                            </p>
                            <p className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                              {list.length} {list.length === 1 ? 'arquivo' : 'arquivos'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAutoOrganize(cat)}
                          className="h-8 px-3 rounded-full text-[11px] font-semibold hover:bg-[var(--bg-hover)] whitespace-nowrap"
                          style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                        >
                          Agrupar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Note Templates */}
              <div className="space-y-2.5 pt-2" style={{ borderTop: '1px solid var(--border-color)' }}>
                <div>
                  <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    Modelos de nota rápida
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Cria um documento estruturado direto na pasta atual.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {NOTE_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onCreateNote({
                            name: tpl.fileName,
                            content: tpl.content,
                            folderId: currentFolderId,
                          });
                          await onRefresh();
                          onToast(`Nota “${tpl.title}” criada.`);
                          onClose();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="p-3 rounded-2xl text-left flex items-center gap-2.5 hover:bg-[var(--bg-hover)] transition-colors"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                    >
                      <FilePlus2 size={16} style={{ color: 'var(--accent)' }} className="shrink-0" />
                      <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                        {tpl.title}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Tag Explorer */}
              {tagCounts.length > 0 && (
                <div className="space-y-2 pt-2" style={{ borderTop: '1px solid var(--border-color)' }}>
                  <h3 className="text-sm font-bold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                    <Tag size={14} style={{ color: 'var(--accent)' }} />
                    <span>Etiquetas usadas ({tagCounts.length})</span>
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {tagCounts.map(([tag, list]) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          onSelectIds(new Set(), new Set(list.map((f) => f.id)));
                          onClose();
                          onToast(`${list.length} item(ns) com #${tag} selecionado(s).`);
                        }}
                        className="h-8 px-3 rounded-full text-xs font-medium hover:bg-[var(--bg-hover)] tabular-nums"
                        style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
                      >
                        #{tag} <span className="opacity-60">({list.length})</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* ============ TAB: LIMPEZA ============ */}
          {tab === 'cleanup' && (
            <>
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Detector de duplicados
                </h3>
                {duplicateGroups.length === 0 ? (
                  <div
                    className="p-4 rounded-2xl flex items-center gap-2.5 text-xs"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                  >
                    <CheckCircle2 size={17} className="text-emerald-600 shrink-0" />
                    <span>Nenhum arquivo duplicado encontrado no seu cofre.</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {duplicateGroups.map((group, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-2xl space-y-2"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                      >
                        <p className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {group.length} cópias idênticas · {formatBytes(group[0].sizeBytes)} cada
                        </p>
                        {group.map((f) => (
                          <div key={f.id} className="flex items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenFile(f);
                              }}
                              className="truncate font-medium hover:underline text-left"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {f.name}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await onUpdateFile(f.id, { trashed: true });
                                await onRefresh();
                                onToast(`“${f.name}” movido para a lixeira.`);
                              }}
                              className="h-7 px-2.5 rounded-full text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                            >
                              Remover
                            </button>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-2" style={{ borderTop: '1px solid var(--border-color)' }}>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    Maiores arquivos
                  </h3>
                  {summary && summary.trashCount > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onEmptyTrash();
                        await onRefresh();
                        onToast('Lixeira esvaziada.');
                      }}
                      className="text-xs font-semibold text-red-600 hover:underline flex items-center gap-1"
                    >
                      <Trash2 size={13} />
                      Esvaziar lixeira ({summary.trashCount})
                    </button>
                  )}
                </div>

                <div className="rounded-2xl divide-y overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-color)' }}>
                  {largestFiles.map((file) => (
                    <div key={file.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenFile(file);
                        }}
                        className="truncate font-medium hover:underline text-left min-w-0"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {file.name}
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {formatBytes(file.sizeBytes)}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await onUpdateFile(file.id, { trashed: true });
                            await onRefresh();
                            onToast(`“${file.name}” movido para a lixeira.`);
                          }}
                          aria-label={`Mover ${file.name} para lixeira`}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ============ TAB: LOTE ============ */}
          {tab === 'batch' && (
            <>
              {/* Quick Selection Helpers */}
              <div className="space-y-2">
                <h3 className="text-sm font-bold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                  <CheckSquare size={15} style={{ color: 'var(--accent)' }} />
                  <span>Seleção rápida na tela</span>
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectIds(
                        new Set(visibleFolders.map((f) => f.id)),
                        new Set(visibleFiles.map((f) => f.id))
                      );
                      onToast('Todos os itens selecionados.');
                    }}
                    className="h-8 px-3 rounded-full text-xs font-semibold hover:bg-[var(--bg-hover)]"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
                  >
                    Todos ({visibleFolders.length + visibleFiles.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectIds(new Set(visibleFolders.map((f) => f.id)), new Set());
                      onToast('Pastas selecionadas.');
                    }}
                    className="h-8 px-3 rounded-full text-xs font-semibold hover:bg-[var(--bg-hover)]"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
                  >
                    Só pastas ({visibleFolders.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectIds(new Set(), new Set(visibleFiles.map((f) => f.id)));
                      onToast('Arquivos selecionados.');
                    }}
                    className="h-8 px-3 rounded-full text-xs font-semibold hover:bg-[var(--bg-hover)]"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
                  >
                    Só arquivos ({visibleFiles.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectIds(new Set(), new Set());
                      onToast('Seleção limpa.');
                    }}
                    className="h-8 px-3 rounded-full text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    Limpar
                  </button>
                </div>
              </div>

              {/* Batch Rename */}
              <div className="space-y-3 pt-2" style={{ borderTop: '1px solid var(--border-color)' }}>
                <div>
                  <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    Renomear em lote ({batchTargets.length} arquivos)
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {selectedFileIds.size > 0
                      ? 'Aplicando apenas nos arquivos selecionados.'
                      : 'Aplicando nos arquivos visíveis desta pasta.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={prefix}
                    onChange={(e) => setPrefix(e.target.value)}
                    placeholder="Prefixo (ex: 2026-)"
                    aria-label="Prefixo"
                    className="h-10 px-3 rounded-xl text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <input
                    type="text"
                    value={suffix}
                    onChange={(e) => setSuffix(e.target.value)}
                    placeholder="Sufixo (ex: -final)"
                    aria-label="Sufixo"
                    className="h-10 px-3 rounded-xl text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <input
                    type="text"
                    value={findText}
                    onChange={(e) => setFindText(e.target.value)}
                    placeholder="Substituir texto..."
                    aria-label="Texto para buscar"
                    className="h-10 px-3 rounded-xl text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <input
                    type="text"
                    value={replaceText}
                    onChange={(e) => setReplaceText(e.target.value)}
                    placeholder="Por este texto..."
                    aria-label="Novo texto"
                    className="h-10 px-3 rounded-xl text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                {renamePreview.length > 0 && (
                  <div
                    className="rounded-2xl p-3 space-y-1.5 max-h-36 overflow-y-auto text-[11px] font-mono"
                    style={{ backgroundColor: 'var(--bg-subtle)' }}
                  >
                    {renamePreview.slice(0, 6).map((row) => (
                      <div key={row.file.id} className="truncate">
                        <span style={{ color: 'var(--text-muted)' }}>{row.file.name}</span>
                        <span className="mx-1.5" style={{ color: 'var(--accent)' }}>→</span>
                        <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {row.nextName}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  disabled={
                    busy ||
                    batchTargets.length === 0 ||
                    !renamePreview.some((r) => r.nextName !== r.file.name)
                  }
                  onClick={() => void handleApplyBatchRename()}
                  className="h-10 px-5 rounded-full text-xs font-semibold btn-accent disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {busy ? 'Renomeando...' : 'Aplicar novos nomes'}
                </button>
              </div>
            </>
          )}

          {/* ============ TAB: LINKS ============ */}
          {tab === 'links' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-1 rounded-full" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                  {[
                    { id: 'all' as const, label: `Todos (${shares.length})` },
                    { id: 'expired' as const, label: `Vencidos (${expiredShares.length})` },
                    { id: 'paused' as const, label: `Pausados (${pausedShares.length})` },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setLinkFilter(f.id)}
                      className={`h-7 px-3 rounded-full text-[11px] font-semibold transition-all ${
                        linkFilter === f.id ? 'shadow-sm' : ''
                      }`}
                      style={{
                        backgroundColor: linkFilter === f.id ? 'var(--bg-surface)' : 'transparent',
                        color: linkFilter === f.id ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                {expiredShares.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRemoveExpiredLinks()}
                    className="h-8 px-3 rounded-full text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    Remover vencidos
                  </button>
                )}
              </div>

              {filteredShares.length === 0 ? (
                <p
                  className="p-6 rounded-2xl text-xs text-center"
                  style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                >
                  Nenhum link neste filtro.
                </p>
              ) : (
                <div className="space-y-2">
                  {filteredShares.map((share) => (
                    <div
                      key={share.id}
                      className="p-3 rounded-2xl flex items-center justify-between gap-2"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                          {share.fileName}
                        </p>
                        <p className="text-[11px] tabular-nums truncate" style={{ color: 'var(--text-muted)' }}>
                          {formatTimeRemainingPtBr(share.expiresAt, now)} · {share.viewsCount} vis.
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const base = Math.max(Date.now(), share.expiresAt || Date.now());
                            await onUpdateShare(share.id, {
                              active: true,
                              expiresAt: base + 7 * 86_400_000,
                            });
                            await onRefresh();
                            onToast('Prazo estendido em +7 dias.');
                          }}
                          title="Estender prazo em 7 dias"
                          className="h-8 px-2.5 rounded-full text-[11px] font-semibold flex items-center gap-1 hover:bg-[var(--bg-hover)]"
                          style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--accent)' }}
                        >
                          <Clock size={12} />
                          <span>+7d</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onUpdateShare(share.id, { active: !share.active });
                            await onRefresh();
                          }}
                          aria-label={share.active ? 'Pausar link' : 'Reativar link'}
                          className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)]"
                          style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                        >
                          {share.active ? <Pause size={13} /> : <Play size={13} />}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ============ TAB: DADOS ============ */}
          {tab === 'data' && (
            <div className="space-y-4">
              <div
                className="p-4 rounded-2xl flex items-center gap-3"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <CheckCircle2 size={22} className="text-emerald-600 shrink-0" />
                <div className="text-xs">
                  <p className="font-bold" style={{ color: 'var(--text-primary)' }}>
                    {verifiedCount} de {activeFiles.length} arquivos íntegros
                  </p>
                  <p className="mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {activeFolders.length} pastas · {compressedCount} compactados ·{' '}
                    {summary ? `${formatBytes(summary.usedBytes)} usados (${summary.usedPercent}%)` : ''}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onExportJson}
                  className="p-3.5 rounded-2xl text-left flex items-center gap-3 btn-accent"
                >
                  <Download size={18} className="shrink-0" />
                  <div>
                    <p className="text-xs font-bold">Exportar catálogo (.json)</p>
                    <p className="text-[11px] opacity-85">Backup estruturado da nuvem</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={onExportCsv}
                  className="p-3.5 rounded-2xl text-left flex items-center gap-3 hover:bg-[var(--bg-hover)]"
                  style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
                >
                  <FileSpreadsheet size={18} style={{ color: 'var(--accent)' }} className="shrink-0" />
                  <div>
                    <p className="text-xs font-bold">Exportar relatório (.csv)</p>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Abrir no Excel ou Planilhas
                    </p>
                  </div>
                </button>
              </div>

              <div className="space-y-2 pt-2" style={{ borderTop: '1px solid var(--border-color)' }}>
                <h3 className="text-xs font-bold flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                  <Keyboard size={14} />
                  <span>Atalhos rápidos no teclado</span>
                </h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    { k: 'Ctrl / ⌘ + K', v: 'Busca e comandos' },
                    { k: 'M', v: 'Abrir ou fechar menu' },
                    { k: 'T', v: 'Central de ferramentas' },
                    { k: 'U', v: 'Enviar arquivo' },
                    { k: 'N', v: 'Nova nota' },
                    { k: 'Esc', v: 'Fechar ou limpar' },
                  ].map((s) => (
                    <div
                      key={s.k}
                      className="px-3 py-2 rounded-xl flex items-center justify-between gap-2"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                    >
                      <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                        {s.v}
                      </span>
                      <kbd className="font-mono text-[10px] font-bold shrink-0" style={{ color: 'var(--text-primary)' }}>
                        {s.k}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateSection('settings');
                }}
                className="w-full h-10 rounded-full text-xs font-semibold hover:bg-[var(--bg-hover)]"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
              >
                Ir para Configurações completas
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

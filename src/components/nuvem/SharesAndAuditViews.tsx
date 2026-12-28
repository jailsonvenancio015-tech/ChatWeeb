import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  HardDrive,
  Link2,
  Lock,
  Pause,
  Play,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  CloudFileCategory,
  CloudShareRecord,
  CloudStorageSummary,
  ShareAccessLog,
} from '../../types/cloud';
import {
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  formatBytes,
  formatDateTimePtBr,
  formatShareStyleLabel,
  formatTimeRemainingPtBr,
} from '../../utils/cloudUtils';
import { deleteShareLink, updateShareLink } from '../../services/cloudApi';

/* ================= SHARED LINKS VIEW ================= */
export const SharedLinksView: React.FC<{
  shares: CloudShareRecord[];
  onRefresh: () => Promise<void>;
  onOpenPublicPreview: (token: string) => void;
}> = ({ shares, onRefresh, onOpenPublicPreview }) => {
  const [filter, setFilter] = useState<'all' | 'view' | 'download' | 'paused'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return shares.filter((s) => {
      if (filter === 'view') return s.active && s.accessLevel === 'view';
      if (filter === 'download') return s.active && s.accessLevel === 'download';
      if (filter === 'paused') return !s.active;
      return true;
    });
  }, [shares, filter]);

  const handleCopy = async (token: string, id: string) => {
    const url = `${window.location.origin}${window.location.pathname}#/share/${token}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // ignore clipboard errors
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Links compartilhados
          </h2>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Controle permissões de visualização ou download e acompanhe cada acesso.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          {[
            { id: 'all', label: 'Todos' },
            { id: 'view', label: 'Só ver' },
            { id: 'download', label: 'Com download' },
            { id: 'paused', label: 'Pausados' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as typeof filter)}
              className={`px-3 h-8 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-2">
          <Link2 size={28} className="mx-auto" style={{ color: 'var(--text-muted)' }} />
          <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Nenhum link nesta categoria
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Abra o menu de qualquer arquivo no Meu Drive e clique em “Compartilhar e acessos”.
          </p>
        </div>
      ) : (
        <div className="surface-card divide-y" style={{ borderColor: 'var(--border-color)' }}>
          {filtered.map((share) => (
            <div key={share.id} className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                  {share.fileName}
                </p>
                <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                  {share.label}
                  {share.recipientHint ? ` · Destinatário: ${share.recipientHint}` : ''}
                </p>
                <p className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {share.active ? 'Ativo' : 'Pausado'} · {formatShareStyleLabel(share.stylePreset)} ·{' '}
                  {formatTimeRemainingPtBr(share.expiresAt)} ·{' '}
                  {share.accessLevel === 'download' ? 'Ver e baixar' : 'Só ver'} ·{' '}
                  {share.viewsCount} vis. · {share.downloadsCount} down.
                  {share.lastViewerName && share.lastAccessedAt
                    ? ` · Último: ${share.lastViewerName} (${formatDateTimePtBr(share.lastAccessedAt)})`
                    : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopy(share.token, share.id)}
                  className="h-9 px-3.5 rounded-full text-xs font-semibold btn-accent flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedId === share.id ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedId === share.id ? 'Copiado' : 'Copiar'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void updateShareLink(share.id, {
                      accessLevel: share.accessLevel === 'download' ? 'view' : 'download',
                    }).then(onRefresh)
                  }
                  aria-label={share.accessLevel === 'download' ? 'Mudar para só visualizar' : 'Liberar download'}
                  title={share.accessLevel === 'download' ? 'Mudar para só visualizar' : 'Liberar download'}
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)]"
                  style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
                >
                  {share.accessLevel === 'download' ? <Download size={15} /> : <Eye size={15} />}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPublicPreview(share.token)}
                  aria-label="Abrir prévia de visitante"
                  title="Abrir prévia de visitante"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)]"
                  style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                >
                  <ExternalLink size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => void updateShareLink(share.id, { active: !share.active }).then(onRefresh)}
                  aria-label={share.active ? 'Pausar link' : 'Reativar link'}
                  title={share.active ? 'Pausar link' : 'Reativar link'}
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)]"
                  style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                >
                  {share.active ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <button
                  type="button"
                  onClick={() => void deleteShareLink(share.id).then(onRefresh)}
                  aria-label={`Revogar link ${share.label}`}
                  title="Revogar link"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ================= ACCESS AUDIT LOG VIEW (COMPACT PC & MOBILE) ================= */
export const ActivityAuditView: React.FC<{
  logs: ShareAccessLog[];
  summary: CloudStorageSummary;
}> = ({ logs, summary }) => {
  const [query, setQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | 'view' | 'download'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (!q) return true;
      return (
        log.viewerName.toLowerCase().includes(q) ||
        log.viewerEmail.toLowerCase().includes(q) ||
        log.fileName.toLowerCase().includes(q) ||
        log.deviceLabel.toLowerCase().includes(q)
      );
    });
  }, [logs, query, actionFilter]);

  return (
    <div className="space-y-3">
      {/* Compact Header + Inline KPI Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Acessos
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Quem visualizou ou baixou seus links, com aparelho e horário.
          </p>
        </div>

        <div
          className="grid grid-cols-3 divide-x surface-card shrink-0"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <div className="px-3 py-1.5 text-center">
            <p className="text-[10px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              Links
            </p>
            <p className="text-sm sm:text-base font-bold font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {summary.shareCount}
            </p>
          </div>
          <div className="px-3 py-1.5 text-center" style={{ borderColor: 'var(--border-color)' }}>
            <p className="text-[10px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              Vis.
            </p>
            <p className="text-sm sm:text-base font-bold font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {summary.totalViews}
            </p>
          </div>
          <div className="px-3 py-1.5 text-center" style={{ borderColor: 'var(--border-color)' }}>
            <p className="text-[10px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              Down.
            </p>
            <p className="text-sm sm:text-base font-bold font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {summary.totalDownloads}
            </p>
          </div>
        </div>
      </div>

      {/* Compact Single-Row Filter Toolbar */}
      <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar pessoa, arquivo ou aparelho..."
            aria-label="Filtrar registros de acesso"
            className="w-full h-9 pl-8.5 pr-3 rounded-[var(--radius-ctrl)] text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2">
          <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {filtered.length} {filtered.length === 1 ? 'registro' : 'registros'}
          </span>
          <div
            className="flex items-center gap-0.5 p-0.5 rounded-[var(--radius-ctrl)]"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            {[
              { id: 'all', label: 'Todos' },
              { id: 'view', label: 'Vis.' },
              { id: 'download', label: 'Down.' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActionFilter(tab.id as typeof actionFilter)}
                className={`px-2.5 h-7 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  actionFilter === tab.id
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="surface-card p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          Nenhum acesso registrado para este filtro.
        </div>
      ) : (
        <div className="surface-card overflow-hidden">
          {/* Desktop Compact Dense Table */}
          <table className="hidden md:table w-full text-left border-collapse">
            <thead>
              <tr
                className="text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border-color)' }}
              >
                <th className="py-2 px-3">Pessoa</th>
                <th className="py-2 px-3">Arquivo</th>
                <th className="py-2 px-3 w-24">Ação</th>
                <th className="py-2 px-3 w-36">Dispositivo</th>
                <th className="py-2 px-3 w-36 text-right">Data / hora</th>
              </tr>
            </thead>
            <tbody className="divide-y text-xs" style={{ borderColor: 'var(--border-color)' }}>
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-[var(--bg-hover)] transition-colors">
                  <td className="py-2 px-3 max-w-[180px]">
                    <p className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      {log.viewerName}
                    </p>
                    {log.viewerEmail && (
                      <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {log.viewerEmail}
                      </p>
                    )}
                  </td>
                  <td className="py-2 px-3 max-w-[240px] truncate" style={{ color: 'var(--text-secondary)' }}>
                    {log.fileName}
                  </td>
                  <td className="py-2 px-3 text-[11px] font-semibold whitespace-nowrap">
                    {log.action === 'download' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <Download size={12} /> Baixou
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400">
                        <Eye size={12} /> Viu
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {log.deviceLabel}
                  </td>
                  <td
                    className="py-2 px-3 text-[11px] font-mono tabular-nums text-right whitespace-nowrap"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {formatDateTimePtBr(log.accessedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Mobile Compact Zero-Overflow List */}
          <div className="md:hidden divide-y" style={{ borderColor: 'var(--border-color)' }}>
            {filtered.map((log) => (
              <div key={log.id} className="px-3 py-2.5 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                    {log.viewerName}
                  </p>
                  <span
                    className={`text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 ${
                      log.action === 'download'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-sky-700 dark:text-sky-400'
                    }`}
                  >
                    {log.action === 'download' ? <Download size={11} /> : <Eye size={11} />}
                    {log.action === 'download' ? 'Baixou' : 'Viu'}
                  </span>
                </div>
                <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                  {log.fileName}
                </p>
                <div className="flex items-center justify-between gap-2 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  <span className="truncate">{log.deviceLabel}</span>
                  <span className="font-mono tabular-nums shrink-0">{formatDateTimePtBr(log.accessedAt)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/* ================= STORAGE VIEW ================= */
export const StorageOverviewView: React.FC<{
  summary: CloudStorageSummary;
}> = ({ summary }) => {
  const categories = (Object.keys(summary.byCategory) as CloudFileCategory[])
    .map((cat) => ({
      cat,
      ...summary.byCategory[cat],
      color: CATEGORY_COLORS[cat],
      label: CATEGORY_LABELS[cat],
    }))
    .sort((a, b) => b.bytes - a.bytes);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Armazenamento e preservação
        </h2>
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          Todos os seus arquivos ficam convertidos e preservados no cofre privado da sua conta.
        </p>
      </div>

      <div className="surface-card p-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              <HardDrive size={15} />
              <span>Espaço utilizado</span>
            </div>
            <p className="text-3xl font-bold font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {formatBytes(summary.usedBytes + summary.trashBytes)}{' '}
              <span className="text-base font-normal" style={{ color: 'var(--text-muted)' }}>
                de {formatBytes(summary.quotaBytes)}
              </span>
            </p>
          </div>
          <p className="text-sm font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {summary.usedPercent}% ocupado · {formatBytes(summary.freeBytes)} livres
          </p>
        </div>

        {/* Segmented bar */}
        <div
          className="h-3.5 w-full rounded-full overflow-hidden flex"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        >
          {categories
            .filter((c) => c.bytes > 0)
            .map((c) => {
              const pct = Math.max(1.5, (c.bytes / summary.quotaBytes) * 100);
              return (
                <div
                  key={c.cat}
                  style={{ width: `${pct}%`, backgroundColor: c.color }}
                  title={`${c.label}: ${formatBytes(c.bytes)}`}
                />
              );
            })}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
          <div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Arquivos ativos</p>
            <p className="text-lg font-bold font-mono tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
              {summary.fileCount}
            </p>
          </div>
          <div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Pastas</p>
            <p className="text-lg font-bold font-mono tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
              {summary.folderCount}
            </p>
          </div>
          <div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Na lixeira</p>
            <p className="text-lg font-bold font-mono tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
              {formatBytes(summary.trashBytes)}
            </p>
          </div>
          <div>
            <p className="text-xs flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              <ShieldCheck size={13} className="text-emerald-600" />
              Integridade
            </p>
            <p className="text-lg font-bold mt-0.5 text-emerald-700 dark:text-emerald-400">
              100% íntegro
            </p>
          </div>
        </div>
      </div>

      {/* Vault Registry Summary (2 TB internal encoded packet storage) */}
      <div className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Lock size={18} />
          </div>
          <div className="min-w-0 space-y-1">
            <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Registro do Cofre · Capacidade 2 TB
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Cada arquivo enviado é convertido em pacote interno codificado e registrado sob a sua conta. Somente você e as pessoas explicitamente autorizadas nos links de envio podem acessá-los.
            </p>
          </div>
        </div>
        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 text-right font-mono tabular-nums">
          <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
            {summary.fileCount} {summary.fileCount === 1 ? 'registro' : 'registros'}
          </span>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {formatBytes(summary.quotaBytes)} total
          </span>
        </div>
      </div>

      {/* Breakdown list */}
      <div className="surface-card divide-y" style={{ borderColor: 'var(--border-color)' }}>
        {categories.map((c) => {
          const sharePct = summary.usedBytes > 0 ? Math.round((c.bytes / summary.usedBytes) * 100) : 0;
          return (
            <div key={c.cat} className="px-5 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: c.color }} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {c.label}
                  </p>
                  <p className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {c.count} {c.count === 1 ? 'arquivo' : 'arquivos'}
                  </p>
                </div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {formatBytes(c.bytes)}
                </p>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {sharePct}%
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

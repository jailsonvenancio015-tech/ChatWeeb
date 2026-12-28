import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Link2,
  Lock,
  Pause,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CloudFile,
  CloudShareRecord,
  ShareAccessLevel,
  ShareAccessLog,
  SharePageStyle,
  UserPreferences,
} from '../../types/cloud';
import {
  ACCENT_PRESETS,
  formatDateTimePtBr,
  formatShareStyleLabel,
  formatTimeRemainingPtBr,
  normalizeRecipientEntry,
  SHARE_DURATION_PRESETS,
  SHARE_STYLE_OPTIONS,
} from '../../utils/cloudUtils';
import {
  createShareLink,
  deleteShareLink,
  updateShareLink,
} from '../../services/cloudApi';

type ModalTab = 'create' | 'links' | 'logs';

interface ShareModalProps {
  file: CloudFile | null;
  shares: CloudShareRecord[];
  accessLogs: ShareAccessLog[];
  ownerPreferences?: UserPreferences;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onOpenPublicPreview: (token: string) => void;
}

function defaultCustomDateValue(): string {
  const d = new Date(Date.now() + 2 * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  file,
  shares,
  accessLogs,
  ownerPreferences,
  onClose,
  onChanged,
  onOpenPublicPreview,
}) => {
  const [tab, setTab] = useState<ModalTab>('create');
  const [label, setLabel] = useState('');
  const [recipientHint, setRecipientHint] = useState('');
  const [allowedInput, setAllowedInput] = useState('');
  const [allowedRecipients, setAllowedRecipients] = useState<string[]>([]);
  const [accessLevel, setAccessLevel] = useState<ShareAccessLevel>('view');
  const [stylePreset, setStylePreset] = useState<SharePageStyle>('card');
  const [accentColor, setAccentColor] = useState('#2563EB');
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [requireVisitorName, setRequireVisitorName] = useState(true);
  const [durationMode, setDurationMode] = useState<'preset' | 'custom'>('preset');
  const [expiresHours, setExpiresHours] = useState(168);
  const [customDateTime, setCustomDateTime] = useState(defaultCustomDateValue);
  const [maxViews, setMaxViews] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!file) return;
    setTab('create');
    setError(null);
    setLabel('');
    setRecipientHint('');
    setAllowedInput('');
    setAllowedRecipients([]);
    setMaxViews('');
    setAccessLevel(ownerPreferences?.defaultShareAccess || 'view');
    setStylePreset(ownerPreferences?.defaultShareStyle || 'card');
    setAccentColor(ownerPreferences?.accentColor || '#2563EB');
    setWelcomeMessage(ownerPreferences?.defaultShareWelcome || '');
    setRequireVisitorName(ownerPreferences?.defaultRequireVisitorName ?? true);
    setDurationMode('preset');
    setExpiresHours(ownerPreferences?.defaultShareHours ?? 168);
    setCustomDateTime(defaultCustomDateValue());
  }, [file?.id, ownerPreferences]);

  useEffect(() => {
    if (!file) return;
    const id = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [file]);

  const fileShares = useMemo(
    () => (file ? shares.filter((s) => s.fileId === file.id) : []),
    [file, shares]
  );

  const fileLogs = useMemo(
    () => (file ? accessLogs.filter((l) => l.fileId === file.id).slice(0, 30) : []),
    [file, accessLogs]
  );

  if (!file) return null;

  const buildShareUrl = (token: string) =>
    `${window.location.origin}${window.location.pathname}#/share/${token}`;

  const handleCopy = async (token: string, id: string) => {
    try {
      await navigator.clipboard.writeText(buildShareUrl(token));
    } catch {
      // ignore clipboard errors
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    let expiresAt: number | null | undefined = undefined;
    if (durationMode === 'custom') {
      const parsed = new Date(customDateTime).getTime();
      if (!Number.isFinite(parsed) || parsed <= Date.now()) {
        setError('Escolha uma data e horário no futuro.');
        return;
      }
      expiresAt = parsed;
    }

    const pendingNormalized = normalizeRecipientEntry(allowedInput);
    const finalAllowed =
      pendingNormalized && !allowedRecipients.includes(pendingNormalized)
        ? [...allowedRecipients, pendingNormalized]
        : allowedRecipients;

    setCreating(true);
    try {
      await createShareLink({
        fileId: file.id,
        label: label.trim() || `Link de ${file.name}`,
        recipientHint: recipientHint.trim(),
        allowedRecipients: finalAllowed,
        accessLevel,
        stylePreset,
        accentColor,
        welcomeMessage: welcomeMessage.trim(),
        requireVisitorName,
        ...(durationMode === 'custom'
          ? { expiresAt }
          : { expiresInHours: expiresHours }),
        maxViews: maxViews ? Number(maxViews) : null,
      });
      setLabel('');
      setRecipientHint('');
      setAllowedInput('');
      setAllowedRecipients([]);
      setMaxViews('');
      await onChanged();
      setTab('links');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar link.');
    } finally {
      setCreating(false);
    }
  };

  const handleAddAllowed = () => {
    const clean = normalizeRecipientEntry(allowedInput);
    if (!clean) return;
    if (!allowedRecipients.includes(clean)) {
      setAllowedRecipients((prev) => [...prev, clean]);
    }
    setAllowedInput('');
  };

  const handleToggleLevel = async (share: CloudShareRecord) => {
    const next: ShareAccessLevel = share.accessLevel === 'view' ? 'download' : 'view';
    await updateShareLink(share.id, { accessLevel: next });
    await onChanged();
  };

  const handleToggleActive = async (share: CloudShareRecord) => {
    await updateShareLink(share.id, { active: !share.active });
    await onChanged();
  };

  const handleDelete = async (share: CloudShareRecord) => {
    await deleteShareLink(share.id);
    await onChanged();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={`Compartilhar ${file.name}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-xl max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl overflow-hidden animate-sheet-up shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
        }}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="px-5 pt-3 pb-3 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold truncate" style={{ color: 'var(--text-primary)' }}>
              Compartilhar
            </h2>
            <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              {file.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)]"
            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Compact Segmented Tabs */}
        <div className="px-5 pb-3 shrink-0" style={{ borderBottom: '1px solid var(--border-color)' }}>
          <div
            role="tablist"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            {[
              { id: 'create' as const, label: 'Novo link', icon: Plus },
              { id: 'links' as const, label: `Links (${fileShares.length})`, icon: Link2 },
              { id: 'logs' as const, label: `Acessos (${fileLogs.length})`, icon: Clock },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
                    active ? 'shadow-sm' : ''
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
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === 'create' && (
            <form onSubmit={handleCreate} className="space-y-4">
              {/* Permission */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAccessLevel('view')}
                  className="h-11 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  style={{
                    backgroundColor:
                      accessLevel === 'view' ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                    border:
                      accessLevel === 'view'
                        ? '1.5px solid var(--accent)'
                        : '1px solid transparent',
                    color: accessLevel === 'view' ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  <Eye size={15} />
                  <span>Só visualizar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAccessLevel('download')}
                  className="h-11 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  style={{
                    backgroundColor:
                      accessLevel === 'download' ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                    border:
                      accessLevel === 'download'
                        ? '1.5px solid var(--accent)'
                        : '1px solid transparent',
                    color: accessLevel === 'download' ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  <Download size={15} />
                  <span>Ver e baixar</span>
                </button>
              </div>

              {/* Recipient Page Style */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Estilo da página de acesso
                  </span>
                  <div className="flex items-center gap-1.5">
                    {ACCENT_PRESETS.slice(0, 6).map((preset) => (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() => setAccentColor(preset.hex)}
                        aria-label={`Cor ${preset.name}`}
                        className="w-4 h-4 rounded-full transition-transform hover:scale-110"
                        style={{
                          backgroundColor: preset.hex,
                          outline:
                            accentColor.toLowerCase() === preset.hex.toLowerCase()
                              ? '2px solid var(--text-primary)'
                              : 'none',
                          outlineOffset: '1.5px',
                        }}
                      />
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {SHARE_STYLE_OPTIONS.map((opt) => {
                    const active = stylePreset === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStylePreset(opt.id)}
                        className="p-2 rounded-xl text-left transition-all space-y-1.5"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          border: active
                            ? '1.5px solid var(--accent)'
                            : '1px solid var(--border-color)',
                        }}
                      >
                        <div
                          className={`h-8 rounded-lg p-1.5 flex items-center justify-between ${
                            opt.id === 'immersive'
                              ? 'bg-slate-900'
                              : 'bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700'
                          }`}
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: accentColor }}
                          />
                          <span
                            className="h-2 w-8 rounded-full"
                            style={{ backgroundColor: accentColor, opacity: 0.75 }}
                          />
                        </div>
                        <p
                          className="text-[11px] font-bold truncate"
                          style={{ color: active ? 'var(--accent)' : 'var(--text-primary)' }}
                        >
                          {opt.label}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Access Duration */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Tempo de funcionamento
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDurationMode((m) => (m === 'preset' ? 'custom' : 'preset'))
                    }
                    className="text-[11px] font-semibold hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    {durationMode === 'preset' ? 'Escolher data/hora' : 'Usar atalhos'}
                  </button>
                </div>

                {durationMode === 'preset' ? (
                  <div className="grid grid-cols-3 gap-1.5">
                    {SHARE_DURATION_PRESETS.map((p) => {
                      const active = expiresHours === p.hours;
                      return (
                        <button
                          key={p.hours}
                          type="button"
                          onClick={() => setExpiresHours(p.hours)}
                          className="h-9 px-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap"
                          style={{
                            backgroundColor: active ? 'var(--accent)' : 'var(--bg-subtle)',
                            color: active ? '#FFFFFF' : 'var(--text-primary)',
                          }}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <input
                    type="datetime-local"
                    value={customDateTime}
                    onChange={(e) => setCustomDateTime(e.target.value)}
                    aria-label="Data e hora de expiração"
                    className="w-full h-10 px-3 rounded-xl text-sm outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  />
                )}
              </div>

              {/* Label + Recipient */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Nome do link (opcional)"
                  aria-label="Identificação do link"
                  className="w-full h-10 px-3 rounded-xl text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
                <input
                  type="text"
                  value={recipientHint}
                  onChange={(e) => setRecipientHint(e.target.value)}
                  placeholder="Destinatário (opcional)"
                  aria-label="Destinatário"
                  className="w-full h-10 px-3 rounded-xl text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Welcome message + Max views */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  maxLength={180}
                  value={welcomeMessage}
                  onChange={(e) => setWelcomeMessage(e.target.value)}
                  placeholder="Mensagem ao visitante (opcional)"
                  aria-label="Mensagem de boas-vindas"
                  className="sm:col-span-2 w-full h-10 px-3 rounded-xl text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={maxViews}
                  onChange={(e) => setMaxViews(e.target.value)}
                  placeholder="Limite acessos"
                  aria-label="Limite de acessos"
                  className="w-full h-10 px-3 rounded-xl text-sm outline-none tabular-nums"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Allowed recipients restriction */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-xs font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Lock size={13} style={{ color: 'var(--accent)' }} />
                    <span>Permitir somente (opcional)</span>
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {allowedRecipients.length === 0
                      ? 'Qualquer pessoa com o link'
                      : `${allowedRecipients.length} autorizado(s)`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={allowedInput}
                    onChange={(e) => setAllowedInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        handleAddAllowed();
                      }
                    }}
                    placeholder="Ex.: @joao ou maria@email.com"
                    aria-label="Adicionar pessoa permitida"
                    className="flex-1 h-10 px-3 rounded-xl text-sm outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleAddAllowed}
                    disabled={!allowedInput.trim()}
                    className="h-10 px-3.5 rounded-xl text-xs font-semibold shrink-0 disabled:opacity-45 hover:bg-[var(--bg-hover)] transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Adicionar
                  </button>
                </div>
                {allowedRecipients.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {allowedRecipients.map((entry) => (
                      <span
                        key={entry}
                        className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full text-[11px] font-semibold"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent)',
                        }}
                      >
                        <span className="max-w-[180px] truncate">{entry}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setAllowedRecipients((prev) => prev.filter((item) => item !== entry))
                          }
                          aria-label={`Remover ${entry}`}
                          className="w-4 h-4 rounded-full flex items-center justify-center hover:bg-black/10"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Visitor name requirement toggle */}
              <label className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Exigir nome do visitante antes de abrir
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={requireVisitorName}
                  onClick={() => setRequireVisitorName((v) => !v)}
                  className="w-10 h-5.5 rounded-full p-0.5 transition-colors shrink-0"
                  style={{ backgroundColor: requireVisitorName ? 'var(--accent)' : 'var(--border-strong)' }}
                >
                  <span
                    className={`block w-4.5 h-4.5 rounded-full bg-white shadow transition-transform duration-150 ${
                      requireVisitorName ? 'translate-x-4.5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </label>

              {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

              <button
                type="submit"
                disabled={creating}
                className="w-full h-11 rounded-xl text-sm font-semibold btn-accent flex items-center justify-center gap-2 disabled:opacity-60 active:scale-[0.99] transition-transform"
              >
                <Link2 size={16} />
                <span>{creating ? 'Gerando...' : 'Gerar link seguro'}</span>
              </button>
            </form>
          )}

          {tab === 'links' && (
            <div className="space-y-2.5">
              {fileShares.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Link2 size={24} className="mx-auto" style={{ color: 'var(--text-muted)' }} />
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Nenhum link criado ainda. Use a aba “Novo link”.
                  </p>
                </div>
              ) : (
                fileShares.map((share) => {
                  const expired = share.expiresAt !== null && share.expiresAt <= nowTick;
                  return (
                    <div
                      key={share.id}
                      className="p-3.5 rounded-2xl space-y-2.5"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: share.accentColor || 'var(--accent)' }}
                            />
                            <p className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                              {share.label}
                            </p>
                          </div>
                          <p
                            className="text-[11px] mt-1 tabular-nums"
                            style={{ color: expired ? '#DC2626' : 'var(--text-muted)' }}
                          >
                            {share.active ? (expired ? 'Expirado' : 'Ativo') : 'Pausado'} ·{' '}
                            {formatShareStyleLabel(share.stylePreset)} ·{' '}
                            {formatTimeRemainingPtBr(share.expiresAt, nowTick)}
                          </p>
                          <p className="text-[11px] tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5" style={{ color: 'var(--text-secondary)' }}>
                            <span>
                              {share.accessLevel === 'download' ? 'Ver e baixar' : 'Só ver'} ·{' '}
                              {share.viewsCount} vis. · {share.downloadsCount} down.
                            </span>
                            {share.allowedRecipients && share.allowedRecipients.length > 0 && (
                              <span
                                className="inline-flex items-center gap-1 font-semibold"
                                style={{ color: 'var(--accent)' }}
                              >
                                <Lock size={11} />
                                Restrito ({share.allowedRecipients.length})
                              </span>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopy(share.token, share.id)}
                          className="h-9 px-3 rounded-full text-xs font-semibold btn-accent flex items-center gap-1.5 whitespace-nowrap"
                        >
                          {copiedId === share.id ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copiedId === share.id ? 'Copiado' : 'Copiar'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPublicPreview(share.token)}
                          title="Abrir como visitante"
                          aria-label="Abrir como visitante"
                          className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)]"
                          style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                        >
                          <ExternalLink size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleLevel(share)}
                          title={
                            share.accessLevel === 'download'
                              ? 'Mudar para somente visualizar'
                              : 'Permitir download'
                          }
                          aria-label={
                            share.accessLevel === 'download'
                              ? 'Mudar para somente visualizar'
                              : 'Permitir download'
                          }
                          className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)]"
                          style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                        >
                          {share.accessLevel === 'download' ? <Download size={15} /> : <Eye size={15} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(share)}
                          title={share.active ? 'Pausar link' : 'Reativar link'}
                          aria-label={share.active ? 'Pausar link' : 'Reativar link'}
                          className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-hover)]"
                          style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                        >
                          {share.active ? <Pause size={15} /> : <Play size={15} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(share)}
                          title="Revogar link"
                          aria-label={`Revogar link ${share.label}`}
                          className="w-9 h-9 rounded-full flex items-center justify-center text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 ml-auto"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'logs' && (
            <div className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
              {fileLogs.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Clock size={24} className="mx-auto" style={{ color: 'var(--text-muted)' }} />
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Os acessos feitos pelos links aparecerão aqui com data e horário exato.
                  </p>
                </div>
              ) : (
                fileLogs.map((log) => (
                  <div key={log.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                        {log.viewerName}
                      </p>
                      <p className="mt-0.5 tabular-nums truncate" style={{ color: 'var(--text-muted)' }}>
                        {log.action === 'download' ? 'Baixou' : 'Visualizou'} · {log.deviceLabel}
                      </p>
                    </div>
                    <span
                      className="font-mono text-[11px] tabular-nums shrink-0"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {formatDateTimePtBr(log.accessedAt)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

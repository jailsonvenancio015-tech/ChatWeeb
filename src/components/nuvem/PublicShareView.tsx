import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Cloud,
  Download,
  Eye,
  FileArchive,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import type { PublicSharePayload } from '../../types/cloud';
import {
  CATEGORY_LABELS,
  contrastTextForHex,
  formatBytes,
  formatDateTimePtBr,
  formatTimeRemainingPtBr,
} from '../../utils/cloudUtils';
import {
  fetchPublicShare,
  fetchPublicShareBlob,
  logPublicShareAccess,
} from '../../services/cloudApi';

interface PublicShareViewProps {
  token: string;
  onExit: () => void;
}

export const PublicShareView: React.FC<PublicShareViewProps> = ({ token, onExit }) => {
  const [data, setData] = useState<PublicSharePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewerName, setViewerName] = useState('');
  const [viewerEmail, setViewerEmail] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [opening, setOpening] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [grantToken, setGrantToken] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchPublicShare(token)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Link indisponível.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  const stylePreset = data?.share.stylePreset || 'card';
  const accent = data?.share.accentColor || '#2563EB';
  const accentFg = contrastTextForHex(accent);
  const isImmersive = stylePreset === 'immersive';
  const isMinimal = stylePreset === 'minimal';
  const requireName = data?.share.requireVisitorName ?? true;
  const isRestricted = Boolean(data?.share.restrictedAccess);
  const expired = Boolean(data?.share.expiresAt !== null && data && data.share.expiresAt <= nowTick);

  const handleOpenFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    if (expired) {
      setError('Este link expirou.');
      return;
    }
    const cleanName = viewerName.trim();
    const cleanEmail = viewerEmail.trim();
    if (requireName && !cleanName) {
      setError('Informe seu nome para continuar.');
      return;
    }
    if (isRestricted && !cleanEmail) {
      setError('Informe seu e-mail ou @usuário autorizado para continuar.');
      return;
    }
    setError(null);
    setOpening(true);
    try {
      const accessRes = await logPublicShareAccess(token, {
        viewerName: cleanName || cleanEmail || 'Visitante',
        viewerEmail: cleanEmail,
        action: 'view',
      });
      const tokenPass = accessRes.grantToken || undefined;
      setGrantToken(tokenPass || null);
      const blob = await fetchPublicShareBlob(token, false, tokenPass);
      if (data.file.category === 'text' || data.file.category === 'code') {
        setTextContent(await blob.text());
      } else {
        setBlobUrl(URL.createObjectURL(blob));
      }
      setUnlocked(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao abrir arquivo.');
    } finally {
      setOpening(false);
    }
  };

  const handleDownload = async () => {
    if (!data || data.share.accessLevel !== 'download') return;
    setDownloading(true);
    try {
      const accessRes = await logPublicShareAccess(token, {
        viewerName: viewerName.trim() || viewerEmail.trim() || 'Visitante',
        viewerEmail: viewerEmail.trim(),
        action: 'download',
      });
      const tokenPass = accessRes.grantToken || grantToken || undefined;
      if (accessRes.grantToken) setGrantToken(accessRes.grantToken);
      const blob = await fetchPublicShareBlob(token, true, tokenPass);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = data.file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download não permitido.');
    } finally {
      setDownloading(false);
    }
  };

  // Visual palette driven directly by owner's configured share style
  const pageBg = isImmersive
    ? '#0A0D12'
    : isMinimal
    ? '#FFFFFF'
    : 'var(--bg-canvas)';
  const textMain = isImmersive ? '#F8FAFC' : isMinimal ? '#0F172A' : 'var(--text-primary)';
  const textMuted = isImmersive ? '#94A3B8' : isMinimal ? '#64748B' : 'var(--text-muted)';
  const cardBg = isImmersive
    ? '#11161F'
    : isMinimal
    ? 'transparent'
    : 'var(--bg-surface)';
  const cardBorder = isImmersive
    ? '1px solid rgba(255,255,255,0.1)'
    : isMinimal
    ? 'none'
    : '1px solid var(--border-color)';
  const inputBg = isImmersive
    ? 'rgba(255,255,255,0.06)'
    : isMinimal
    ? '#F8FAFC'
    : 'var(--bg-subtle)';
  const inputBorder = isImmersive
    ? '1px solid rgba(255,255,255,0.14)'
    : '1px solid #E2E8F0';

  return (
    <div
      className="min-h-dvh flex flex-col transition-colors"
      style={
        {
          backgroundColor: pageBg,
          color: textMain,
          '--accent': accent,
        } as React.CSSProperties
      }
    >
      {/* Floating compact top bar */}
      <header className="h-14 px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0">
        <button
          type="button"
          onClick={onExit}
          className="h-9 pl-2 pr-3 rounded-full flex items-center gap-2 text-xs font-semibold transition-opacity hover:opacity-80 whitespace-nowrap"
          style={{
            backgroundColor: isImmersive ? 'rgba(255,255,255,0.08)' : isMinimal ? '#F1F5F9' : 'var(--bg-surface)',
            color: textMain,
            border: isMinimal ? 'none' : cardBorder,
          }}
        >
          <ArrowLeft size={15} />
          <Cloud size={15} style={{ color: accent }} />
          <span>Pappo Cloud</span>
        </button>

        <div className="flex items-center gap-2">
          {data && (
            <span
              className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium px-3 h-8 rounded-full tabular-nums whitespace-nowrap"
              style={{
                backgroundColor: isImmersive ? 'rgba(255,255,255,0.07)' : isMinimal ? '#F8FAFC' : 'var(--bg-subtle)',
                color: expired ? '#EF4444' : textMuted,
              }}
            >
              <Clock size={12} />
              <span>{formatTimeRemainingPtBr(data.share.expiresAt, nowTick)}</span>
            </span>
          )}

          {unlocked && data?.share.accessLevel === 'download' && (
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="h-9 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shadow-sm active:scale-95 transition-transform"
              style={{ backgroundColor: accent, color: accentFg }}
            >
              <Download size={14} />
              <span>{downloading ? 'Baixando...' : 'Baixar'}</span>
            </button>
          )}

          {unlocked && data?.share.accessLevel === 'view' && (
            <span
              className="h-8 px-3 rounded-full text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap"
              style={{
                backgroundColor: isImmersive ? 'rgba(255,255,255,0.08)' : '#F1F5F9',
                color: textMuted,
              }}
            >
              <Lock size={12} />
              <span>Só ver</span>
            </span>
          )}
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-8">
        {loading ? (
          <div className="flex flex-col items-center gap-3" style={{ color: textMuted }}>
            <Loader2 size={26} className="animate-spin" style={{ color: accent }} />
            <p className="text-sm">Abrindo link...</p>
          </div>
        ) : !data ? (
          <div
            className="max-w-sm w-full rounded-3xl p-7 text-center space-y-4"
            style={{ backgroundColor: cardBg, border: cardBorder }}
          >
            <div className="w-12 h-12 rounded-2xl bg-red-500/10 mx-auto flex items-center justify-center text-red-500">
              <Lock size={22} />
            </div>
            <h1 className="text-lg font-bold">Link indisponível</h1>
            <p className="text-sm" style={{ color: textMuted }}>
              {error || 'Este link expirou ou foi desativado.'}
            </p>
            <button
              type="button"
              onClick={onExit}
              className="h-10 px-5 rounded-full text-sm font-semibold"
              style={{ backgroundColor: accent, color: accentFg }}
            >
              Voltar
            </button>
          </div>
        ) : !unlocked ? (
          <form
            onSubmit={handleOpenFile}
            className={`w-full space-y-5 animate-fade-in ${
              isMinimal ? 'max-w-sm px-2' : 'max-w-md rounded-3xl p-6 sm:p-8 shadow-sm'
            }`}
            style={{
              backgroundColor: cardBg,
              border: cardBorder,
            }}
          >
            {/* Owner identity */}
            <div className="flex items-center gap-3">
              <div
                className="w-11 h-11 rounded-full overflow-hidden flex items-center justify-center font-bold shrink-0"
                style={{ backgroundColor: accent, color: accentFg }}
              >
                {data.share.ownerAvatarUrl ? (
                  <img
                    src={data.share.ownerAvatarUrl}
                    alt={data.share.ownerName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  data.share.ownerName.slice(0, 1).toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs truncate" style={{ color: textMuted }}>
                  {data.share.ownerName}
                </p>
                <h1 className="text-base font-bold truncate" style={{ color: textMain }}>
                  {data.file.name}
                </h1>
              </div>
            </div>

            {data.share.welcomeMessage && (
              <p className="text-sm leading-relaxed" style={{ color: textMuted }}>
                {data.share.welcomeMessage}
              </p>
            )}

            {/* Minimal meta line */}
            <div
              className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums pb-4"
              style={{
                color: textMuted,
                borderBottom: isImmersive ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(148,163,184,0.22)',
              }}
            >
              <span>{CATEGORY_LABELS[data.file.category]}</span>
              <span>·</span>
              <span>{formatBytes(data.file.sizeBytes)}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1" style={{ color: accent }}>
                {data.share.accessLevel === 'download' ? <Download size={12} /> : <Eye size={12} />}
                {data.share.accessLevel === 'download' ? 'Ver e baixar' : 'Só visualizar'}
              </span>
            </div>

            {/* Countdown visible on mobile & desktop */}
            <div
              className="flex items-center gap-2 text-xs font-medium tabular-nums"
              style={{ color: expired ? '#EF4444' : textMuted }}
            >
              <Clock size={14} style={{ color: expired ? '#EF4444' : accent }} />
              <span>{formatTimeRemainingPtBr(data.share.expiresAt, nowTick)}</span>
              <span className="opacity-60">·</span>
              <span className="truncate opacity-80">{formatDateTimePtBr(data.file.updatedAt).split(' às ')[0]}</span>
            </div>

            {isRestricted && (
              <div
                className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium"
                style={{
                  backgroundColor: isImmersive ? 'rgba(255,255,255,0.08)' : `${accent}14`,
                  color: textMain,
                  border: isImmersive ? '1px solid rgba(255,255,255,0.12)' : `1px solid ${accent}33`,
                }}
              >
                <Lock size={14} style={{ color: accent }} className="shrink-0" />
                <span>Acesso restrito a pessoas permitidas pelo proprietário.</span>
              </div>
            )}

            {/* Visitor identity inputs */}
            <div className="space-y-2.5">
              {(requireName || isRestricted) && (
                <input
                  id="visitor-name"
                  type="text"
                  required={requireName}
                  value={viewerName}
                  onChange={(e) => setViewerName(e.target.value)}
                  placeholder={requireName ? 'Seu nome' : 'Seu nome (opcional)'}
                  aria-label="Seu nome"
                  autoFocus
                  className="w-full h-11 px-4 rounded-xl text-sm outline-none"
                  style={{
                    backgroundColor: inputBg,
                    border: inputBorder,
                    color: textMain,
                  }}
                />
              )}
              {!requireName && !isRestricted && (
                <input
                  id="visitor-name-optional"
                  type="text"
                  value={viewerName}
                  onChange={(e) => setViewerName(e.target.value)}
                  placeholder="Seu nome (opcional)"
                  aria-label="Seu nome opcional"
                  className="w-full h-11 px-4 rounded-xl text-sm outline-none"
                  style={{
                    backgroundColor: inputBg,
                    border: inputBorder,
                    color: textMain,
                  }}
                />
              )}
              {(requireName || isRestricted) && (
                <input
                  id="visitor-email"
                  type="text"
                  required={isRestricted}
                  value={viewerEmail}
                  onChange={(e) => setViewerEmail(e.target.value)}
                  placeholder={
                    isRestricted
                      ? 'Seu e-mail ou @usuário autorizado'
                      : 'Seu e-mail (opcional)'
                  }
                  aria-label={
                    isRestricted
                      ? 'Seu e-mail ou usuário autorizado'
                      : 'Seu e-mail'
                  }
                  className="w-full h-11 px-4 rounded-xl text-sm outline-none"
                  style={{
                    backgroundColor: inputBg,
                    border: inputBorder,
                    color: textMain,
                  }}
                />
              )}
            </div>

            {error && <p className="text-xs font-medium text-red-500">{error}</p>}

            <button
              type="submit"
              disabled={opening || expired}
              className="w-full h-12 rounded-full text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.98] transition-transform shadow-sm"
              style={{ backgroundColor: accent, color: accentFg }}
            >
              <ShieldCheck size={17} />
              <span>{expired ? 'Link expirado' : opening ? 'Abrindo...' : 'Abrir arquivo'}</span>
            </button>
          </form>
        ) : (
          <div className="w-full max-w-5xl space-y-4 animate-fade-in">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <h1 className="text-lg font-bold truncate" style={{ color: textMain }}>
                  {data.file.name}
                </h1>
                <p className="text-xs tabular-nums" style={{ color: textMuted }}>
                  {data.share.ownerName} · {CATEGORY_LABELS[data.file.category]} ·{' '}
                  {formatBytes(data.file.sizeBytes)}
                </p>
              </div>
            </div>

            <div
              className={`overflow-hidden p-4 sm:p-6 flex items-center justify-center min-h-[340px] ${
                isMinimal ? 'rounded-2xl bg-slate-50' : 'rounded-3xl'
              }`}
              style={{
                backgroundColor: isMinimal ? '#F8FAFC' : cardBg,
                border: isMinimal ? '1px solid #E2E8F0' : cardBorder,
              }}
            >
              {data.file.category === 'image' && blobUrl ? (
                <img
                  src={blobUrl}
                  alt={data.file.name}
                  referrerPolicy="no-referrer"
                  onContextMenu={data.share.accessLevel === 'view' ? (e) => e.preventDefault() : undefined}
                  className="max-h-[72vh] max-w-full object-contain rounded-xl select-none"
                />
              ) : data.file.category === 'video' && blobUrl ? (
                <video
                  src={blobUrl}
                  controls
                  controlsList={data.share.accessLevel === 'view' ? 'nodownload' : undefined}
                  className="max-h-[72vh] max-w-full rounded-xl bg-black"
                />
              ) : data.file.category === 'audio' && blobUrl ? (
                <audio
                  src={blobUrl}
                  controls
                  controlsList={data.share.accessLevel === 'view' ? 'nodownload' : undefined}
                  className="w-full max-w-md"
                />
              ) : data.file.category === 'pdf' && blobUrl ? (
                <iframe
                  src={`${blobUrl}${data.share.accessLevel === 'view' ? '#toolbar=0' : ''}`}
                  title={data.file.name}
                  className="w-full h-[72vh] rounded-xl bg-white"
                />
              ) : textContent !== null ? (
                <pre
                  className={`w-full max-h-[72vh] overflow-auto whitespace-pre-wrap leading-relaxed text-sm ${
                    data.file.category === 'code' ? 'font-mono text-xs sm:text-sm' : ''
                  }`}
                  style={{ color: textMain }}
                >
                  {textContent}
                </pre>
              ) : (
                <div className="text-center space-y-3 py-10">
                  <FileArchive size={36} className="mx-auto" style={{ color: textMuted }} />
                  <p className="text-sm font-medium" style={{ color: textMain }}>
                    {data.share.accessLevel === 'download'
                      ? 'Use o botão “Baixar” no topo para salvar este arquivo.'
                      : 'Prévia não disponível para este formato.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

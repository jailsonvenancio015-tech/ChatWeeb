import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Info,
  Loader2,
  Save,
  Share2,
  Star,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CloudFile } from '../../types/cloud';
import {
  CLOUD_CATEGORY_LABELS,
  formatBytes,
  formatRelativePtBr,
  isDangerousInlineMime,
  isEditableTextFile,
} from '../../utils/cloudStorage';
import { getCloudFileTicket, updateCloudFileContent } from './cloudApi';

interface CloudPreviewModalProps {
  token: string;
  file: CloudFile;
  isOwner: boolean;
  onClose: () => void;
  onToggleStar: (file: CloudFile) => void;
  onShare: (file: CloudFile) => void;
  onTrash: (file: CloudFile) => void;
  onFileUpdated: (file: CloudFile) => void;
}

export const CloudPreviewModal: React.FC<CloudPreviewModalProps> = ({
  token,
  file,
  isOwner,
  onClose,
  onToggleStar,
  onShare,
  onTrash,
  onFileUpdated,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [zoom, setZoom] = useState(1);

  const editableText = isEditableTextFile(file.mimeType, file.name);
  const dangerous = isDangerousInlineMime(file.mimeType, file.name);
  const [textContent, setTextContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setZoom(1);
    setDirty(false);

    void (async () => {
      try {
        const ticket = await getCloudFileTicket(token, file.id);
        if (cancelled) return;
        setPreviewUrl(ticket.previewUrl);
        setDownloadUrl(ticket.downloadUrl);

        if (editableText && !dangerous) {
          const res = await fetch(ticket.previewUrl);
          if (!res.ok) throw new Error('Falha ao carregar o conteúdo do texto.');
          const txt = await res.text();
          if (cancelled) return;
          setTextContent(txt);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Erro ao abrir arquivo.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token, file.id, editableText, dangerous]);

  const handleSaveText = async () => {
    if (!isOwner || saving) return;
    setSaving(true);
    try {
      const updated = await updateCloudFileContent(token, file.id, textContent);
      onFileUpdated(updated);
      setDirty(false);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyHash = () => {
    void navigator.clipboard?.writeText(file.sha256);
    setCopiedHash(true);
    window.setTimeout(() => setCopiedHash(false), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`Visualizar ${file.name}`}
    >
      {/* Top toolbar */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 border-b border-white/10 px-3 sm:px-6 py-2.5 sm:py-3 pt-[max(0.625rem,env(safe-area-inset-top))] shrink-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="sm:hidden flex h-10 w-10 items-center justify-center rounded-xl text-slate-200 hover:bg-white/10 active:scale-95 shrink-0 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-sm sm:text-base font-semibold truncate">{file.name}</div>
            <div className="text-xs text-slate-400 tabular-nums truncate">
              {CLOUD_CATEGORY_LABELS[file.category]} · {formatBytes(file.sizeBytes)} ·{' '}
              {formatRelativePtBr(file.updatedAt)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {file.category === 'image' && !dangerous && (
            <div className="hidden sm:flex items-center gap-1 mr-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
                title="Reduzir"
                className="p-2 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="text-xs font-mono tabular-nums w-11 text-center text-slate-300">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
                title="Ampliar"
                className="p-2 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </div>
          )}

          {editableText && isOwner && !dangerous && (
            <button
              type="button"
              onClick={handleSaveText}
              disabled={saving || (!dirty && !savedNotice)}
              className="inline-flex items-center gap-1.5 rounded-xl sm:rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-3.5 sm:px-3 h-10 sm:h-8 text-xs font-semibold text-white whitespace-nowrap active:scale-95 cursor-pointer"
            >
              {savedNotice ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Salvo
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" /> {saving ? 'Salvando...' : 'Salvar'}
                </>
              )}
            </button>
          )}

          {/* Desktop inline actions */}
          <div className="hidden sm:flex items-center gap-1.5">
            {isOwner && (
              <>
                <button
                  type="button"
                  onClick={() => onToggleStar(file)}
                  title={file.starred ? 'Remover dos favoritos' : 'Favoritar'}
                  className="p-2 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
                >
                  <Star
                    className={`h-4 w-4 ${file.starred ? 'fill-amber-400 text-amber-400' : ''}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onShare(file)}
                  title="Compartilhar"
                  className="p-2 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
                >
                  <Share2 className="h-4 w-4" />
                </button>
              </>
            )}

            {downloadUrl && (
              <a
                href={downloadUrl}
                download={file.name}
                title="Baixar arquivo"
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Baixar</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => setShowInfo((v) => !v)}
              title="Detalhes do arquivo"
              className={`p-2 rounded-lg cursor-pointer ${
                showInfo ? 'bg-white/20 text-white' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <Info className="h-4 w-4" />
            </button>

            {isOwner && !file.trashedAt && (
              <button
                type="button"
                onClick={() => {
                  onTrash(file);
                  onClose();
                }}
                title="Mover para lixeira"
                className="p-2 rounded-lg text-slate-300 hover:bg-red-500/20 hover:text-red-300 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              title="Fechar"
              className="p-2 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main preview area + optional metadata side drawer / mobile bottom sheet */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <div className="flex-1 flex items-center justify-center overflow-auto p-3 sm:p-6">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-300">
              <Loader2 className="h-5 w-5 animate-spin" />
              Carregando visualização...
            </div>
          ) : error ? (
            <div className="max-w-md rounded-xl border border-red-500/30 bg-red-950/40 p-5 text-center text-sm text-red-200">
              {error}
            </div>
          ) : dangerous ? (
            <div className="w-full max-w-md rounded-2xl border border-white/10 bg-slate-900 p-6 sm:p-8 text-center">
              <FileText className="h-10 w-10 text-slate-400 mx-auto mb-3" />
              <div className="text-base font-semibold">Pré-visualização desativada por segurança</div>
              <p className="mt-2 text-sm text-slate-400">
                Arquivos {file.extension.toUpperCase() || 'executáveis/HTML/SVG'} são baixados como
                anexo para proteger sua conta.
              </p>
              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={file.name}
                  className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-5 h-11 text-sm font-semibold text-white"
                >
                  <Download className="h-4 w-4" /> Baixar arquivo
                </a>
              )}
            </div>
          ) : file.category === 'image' && previewUrl ? (
            <div className="relative flex h-full w-full items-center justify-center overflow-auto">
              <img
                src={previewUrl}
                alt={file.name}
                referrerPolicy="no-referrer"
                onClick={() => setZoom((z) => (z === 1 ? 1.75 : 1))}
                style={{ transform: `scale(${zoom})`, transition: 'transform 160ms ease' }}
                className="max-h-full max-w-full object-contain rounded-lg shadow-2xl touch-pan-x touch-pan-y"
              />
              {/* Mobile floating zoom controls */}
              <div className="sm:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 rounded-full border border-white/15 bg-slate-900/90 px-2 py-1 backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
                  aria-label="Reduzir zoom"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 active:bg-white/15 cursor-pointer"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="text-xs font-medium tabular-nums w-11 text-center text-slate-200">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
                  aria-label="Ampliar zoom"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 active:bg-white/15 cursor-pointer"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : file.category === 'video' && previewUrl ? (
            <video
              src={previewUrl}
              controls
              playsInline
              className="max-h-full max-w-full rounded-xl bg-black shadow-2xl"
            />
          ) : file.category === 'audio' && previewUrl ? (
            <div className="w-full max-w-md rounded-2xl border border-white/10 bg-slate-900 p-6 sm:p-8 text-center">
              <div className="text-base font-semibold truncate mb-1">{file.name}</div>
              <div className="text-xs text-slate-400 mb-6 tabular-nums">
                {formatBytes(file.sizeBytes)}
              </div>
              <audio src={previewUrl} controls className="w-full" />
            </div>
          ) : file.category === 'pdf' && previewUrl ? (
            <iframe
              src={previewUrl}
              title={file.name}
              className="h-full w-full max-w-5xl rounded-xl bg-white"
            />
          ) : editableText ? (
            <div className="flex h-full w-full max-w-4xl flex-col rounded-xl border border-white/10 bg-slate-900 overflow-hidden">
              <textarea
                value={textContent}
                readOnly={!isOwner}
                onChange={(e) => {
                  setTextContent(e.target.value);
                  setDirty(true);
                }}
                spellCheck={false}
                className="flex-1 w-full resize-none bg-transparent p-4 sm:p-5 font-mono text-sm leading-relaxed text-slate-100 outline-none"
              />
            </div>
          ) : (
            <div className="w-full max-w-md rounded-2xl border border-white/10 bg-slate-900 p-6 sm:p-8 text-center">
              <FileText className="h-10 w-10 text-slate-400 mx-auto mb-3" />
              <div className="text-base font-semibold truncate">{file.name}</div>
              <p className="mt-2 text-sm text-slate-400 tabular-nums">
                {file.mimeType} · {formatBytes(file.sizeBytes)}
              </p>
              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={file.name}
                  className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-5 h-11 text-sm font-semibold text-white"
                >
                  <Download className="h-4 w-4" /> Baixar arquivo
                </a>
              )}
            </div>
          )}
        </div>

        {/* Desktop side drawer for file details */}
        {showInfo && (
          <>
            <div
              className="sm:hidden fixed inset-0 z-20 bg-black/50"
              onClick={() => setShowInfo(false)}
            />
            <aside className="fixed sm:static bottom-0 left-0 right-0 z-30 sm:z-auto w-full sm:w-80 max-h-[75dvh] sm:max-h-none rounded-t-3xl sm:rounded-none shrink-0 border-t sm:border-t-0 sm:border-l border-white/10 bg-slate-900 p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] overflow-y-auto animate-sheet-up sm:animate-none">
              <div className="sm:hidden flex justify-center mb-3">
                <div className="h-1 w-10 rounded-full bg-white/20" />
              </div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold">Detalhes do arquivo</h3>
                <button
                  type="button"
                  onClick={() => setShowInfo(false)}
                  aria-label="Fechar detalhes"
                  className="sm:hidden flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <dl className="space-y-4 text-xs">
                <div>
                  <dt className="text-slate-400 mb-1">Nome</dt>
                  <dd className="text-slate-100 break-all">{file.name}</dd>
                </div>
                <div>
                  <dt className="text-slate-400 mb-1">Tipo</dt>
                  <dd className="text-slate-100">
                    {CLOUD_CATEGORY_LABELS[file.category]} ({file.mimeType})
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400 mb-1">Tamanho</dt>
                  <dd className="text-slate-100 tabular-nums">
                    {formatBytes(file.sizeBytes)} ({file.sizeBytes.toLocaleString('pt-BR')} bytes)
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400 mb-1">Enviado em</dt>
                  <dd className="text-slate-100 tabular-nums">
                    {new Date(file.createdAt).toLocaleString('pt-BR')}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400 mb-1">Atualizado em</dt>
                  <dd className="text-slate-100 tabular-nums">
                    {new Date(file.updatedAt).toLocaleString('pt-BR')}
                  </dd>
                </div>
                {file.description && (
                  <div>
                    <dt className="text-slate-400 mb-1">Descrição</dt>
                    <dd className="text-slate-100 leading-relaxed">{file.description}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-slate-400 mb-1">Verificação SHA-256</dt>
                  <dd className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-300 truncate">
                      {file.sha256}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyHash}
                      title="Copiar SHA-256"
                      className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 shrink-0 cursor-pointer"
                    >
                      {copiedHash ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </dd>
                </div>
                {file.ownerHandle && (
                  <div>
                    <dt className="text-slate-400 mb-1">Proprietário</dt>
                    <dd className="text-slate-100">
                      {file.ownerName} (@{file.ownerHandle})
                      {file.ownerAppId ? ` · ${file.ownerAppId}` : ''}
                    </dd>
                  </div>
                )}
              </dl>
            </aside>
          </>
        )}
      </div>

      {/* Mobile thumb-zone bottom action bar */}
      <div className="sm:hidden flex items-center justify-around border-t border-white/10 bg-slate-950/95 backdrop-blur-md px-1 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shrink-0">
        {isOwner && (
          <button
            type="button"
            onClick={() => onToggleStar(file)}
            className="flex flex-col items-center justify-center gap-0.5 min-w-[58px] min-h-[48px] rounded-xl text-[11px] text-slate-300 active:bg-white/10 cursor-pointer"
          >
            <Star
              className={`h-5 w-5 ${file.starred ? 'fill-amber-400 text-amber-400' : ''}`}
            />
            <span>Favorito</span>
          </button>
        )}
        {isOwner && (
          <button
            type="button"
            onClick={() => onShare(file)}
            className="flex flex-col items-center justify-center gap-0.5 min-w-[58px] min-h-[48px] rounded-xl text-[11px] text-slate-300 active:bg-white/10 cursor-pointer"
          >
            <Share2 className="h-5 w-5" />
            <span>Enviar</span>
          </button>
        )}
        {downloadUrl && (
          <a
            href={downloadUrl}
            download={file.name}
            className="flex flex-col items-center justify-center gap-0.5 min-w-[58px] min-h-[48px] rounded-xl text-[11px] text-slate-300 active:bg-white/10"
          >
            <Download className="h-5 w-5" />
            <span>Baixar</span>
          </a>
        )}
        <button
          type="button"
          onClick={() => setShowInfo((v) => !v)}
          className={`flex flex-col items-center justify-center gap-0.5 min-w-[58px] min-h-[48px] rounded-xl text-[11px] active:bg-white/10 cursor-pointer ${
            showInfo ? 'text-blue-400' : 'text-slate-300'
          }`}
        >
          <Info className="h-5 w-5" />
          <span>Info</span>
        </button>
        {isOwner && !file.trashedAt && (
          <button
            type="button"
            onClick={() => {
              onTrash(file);
              onClose();
            }}
            className="flex flex-col items-center justify-center gap-0.5 min-w-[58px] min-h-[48px] rounded-xl text-[11px] text-red-400 active:bg-red-500/15 cursor-pointer"
          >
            <Trash2 className="h-5 w-5" />
            <span>Lixeira</span>
          </button>
        )}
      </div>
    </div>
  );
};

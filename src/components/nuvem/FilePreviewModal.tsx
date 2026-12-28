import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  FileText,
  Globe,
  Info,
  Loader2,
  RotateCw,
  Save,
  Share2,
  ShieldCheck,
  Star,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CloudFile } from '../../types/cloud';
import {
  CATEGORY_LABELS,
  formatBytes,
  formatDateTimePtBr,
} from '../../utils/cloudUtils';
import { parseSavedLinkMarkdown } from '../../utils/linkNoteParser';
import {
  downloadOwnerFile,
  fetchFileBlob,
  fetchFileIntegrity,
  fetchFileTicketUrl,
  prefetchFileBlob,
  updateFileContent,
  type FileIntegrityInfo,
} from '../../services/cloudApi';

interface FilePreviewModalProps {
  file: CloudFile | null;
  siblingFiles?: CloudFile[];
  onNavigateFile?: (file: CloudFile) => void;
  onClose: () => void;
  onShare: (file: CloudFile) => void;
  onToggleStar: (file: CloudFile) => void;
  onFileUpdated: (file: CloudFile) => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  file,
  siblingFiles = [],
  onNavigateFile,
  onClose,
  onShare,
  onToggleStar,
  onFileUpdated,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState('');
  const [initialText, setInitialText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [savingText, setSavingText] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [integrity, setIntegrity] = useState<FileIntegrityInfo | null>(null);
  const [integrityError, setIntegrityError] = useState<string | null>(null);
  const [checkingIntegrity, setCheckingIntegrity] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [linkViewMode, setLinkViewMode] = useState<'card' | 'edit'>('card');
  const imageStageRef = useRef<HTMLDivElement | null>(null);

  const isEditableText =
    file && (file.category === 'text' || file.category === 'code');

  const parsedLinkNote = useMemo(
    () => (isEditableText && textContent ? parseSavedLinkMarkdown(textContent) : null),
    [isEditableText, textContent]
  );

  const currentIndex = useMemo(
    () => (file ? siblingFiles.findIndex((f) => f.id === file.id) : -1),
    [file, siblingFiles]
  );
  const prevFile = currentIndex > 0 ? siblingFiles[currentIndex - 1] : null;
  const nextFile =
    currentIndex >= 0 && currentIndex < siblingFiles.length - 1
      ? siblingFiles[currentIndex + 1]
      : null;
  const canNavigate = Boolean(onNavigateFile && siblingFiles.length > 1 && currentIndex >= 0);

  const textStats = useMemo(() => {
    if (!isEditableText) return null;
    const lines = textContent ? textContent.split(/\r?\n/).length : 0;
    const words = textContent.trim() ? textContent.trim().split(/\s+/).length : 0;
    return { lines, words, chars: textContent.length };
  }, [isEditableText, textContent]);

  useEffect(() => {
    if (!file) return;
    let active = true;
    let currentUrl: string | null = null;
    setLoading(true);
    setError(null);
    setBlobUrl(null);
    setZoom(1);
    setRotation(0);
    setIntegrity(null);
    setIntegrityError(null);
    setSaveError(null);
    setShowInfo(false);
    setSavedFlag(false);
    setLinkViewMode('card');
    setCopiedLink(false);
    setTextContent('');
    setInitialText('');

    const useStreamingTicket =
      file.category === 'video' ||
      file.category === 'audio' ||
      file.category === 'pdf';

    if (useStreamingTicket) {
      fetchFileTicketUrl(file.id)
        .then(({ previewUrl }) => {
          if (!active) return;
          setBlobUrl(previewUrl);
        })
        .catch((err) => {
          if (active) {
            const msg =
              err instanceof Error && err.message.trim()
                ? err.message
                : 'Erro ao reconstruir arquivo para reprodução.';
            setError(msg);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      fetchFileBlob(file.id, false)
        .then(async (blob) => {
          if (!active) return;
          if (file.category === 'text' || file.category === 'code') {
            const text = await blob.text();
            if (!active) return;
            setTextContent(text);
            setInitialText(text);
          } else {
            currentUrl = URL.createObjectURL(blob);
            setBlobUrl(currentUrl);
          }
        })
        .catch((err) => {
          if (active) {
            const msg =
              err instanceof Error && err.message.trim()
                ? err.message
                : 'Erro ao abrir arquivo.';
            setError(msg);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
      if (currentUrl) {
        const toRevoke = currentUrl;
        setTimeout(() => URL.revokeObjectURL(toRevoke), 500);
      }
    };
  }, [file?.id]);

  // Prefetch adjacent lightweight files in the background so arrow navigation feels instantaneous
  useEffect(() => {
    if (!file) return;
    if (prevFile && prevFile.sizeBytes <= 8 * 1024 * 1024 && prevFile.category !== 'video' && prevFile.category !== 'audio') {
      prefetchFileBlob(prevFile.id);
    }
    if (nextFile && nextFile.sizeBytes <= 8 * 1024 * 1024 && nextFile.category !== 'video' && nextFile.category !== 'audio') {
      prefetchFileBlob(nextFile.id);
    }
  }, [file, prevFile, nextFile]);

  const handleSaveText = useCallback(async () => {
    if (!file || !isEditableText || textContent === initialText) return;
    setSavingText(true);
    setSaveError(null);
    try {
      const updated = await updateFileContent(file.id, textContent);
      setInitialText(textContent);
      onFileUpdated(updated);
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 2000);
    } catch (err) {
      setSaveError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Não foi possível salvar as alterações.'
      );
    } finally {
      setSavingText(false);
    }
  }, [file, isEditableText, textContent, initialText, onFileUpdated]);

  useEffect(() => {
    if (!file) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && isEditableText) {
        e.preventDefault();
        void handleSaveText();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft' && prevFile && onNavigateFile) {
        e.preventDefault();
        onNavigateFile(prevFile);
      } else if (e.key === 'ArrowRight' && nextFile && onNavigateFile) {
        e.preventDefault();
        onNavigateFile(nextFile);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [file, onClose, isEditableText, handleSaveText, prevFile, nextFile, onNavigateFile]);

  useEffect(() => {
    const el = imageStageRef.current;
    if (!el || !file || file.category !== 'image' || !blobUrl) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.2 : -0.2;
      setZoom((z) =>
        Math.max(0.5, Math.min(4, Number((z + delta).toFixed(2))))
      );
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [file, blobUrl]);

  if (!file) return null;

  const handleVerifyIntegrity = async () => {
    setCheckingIntegrity(true);
    setIntegrityError(null);
    try {
      const info = await fetchFileIntegrity(file.id);
      setIntegrity(info);
    } catch (err) {
      setIntegrity(null);
      setIntegrityError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Não foi possível verificar a integridade agora.'
      );
    } finally {
      setCheckingIntegrity(false);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(textContent);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  const handleCopyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  const hasUnsaved = isEditableText && textContent !== initialText;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/92 backdrop-blur-sm text-white animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={`Visualizando ${file.name}`}
    >
      {/* Top toolbar */}
      <div className="h-16 px-3 sm:px-5 flex items-center justify-between gap-2.5 border-b border-white/10 shrink-0 pt-safe">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Voltar"
            title="Voltar (Esc)"
            className="h-9 px-3 sm:px-3.5 rounded-full bg-white/12 hover:bg-white/22 border border-white/15 backdrop-blur-md text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 active:scale-95 transition-all"
          >
            <ArrowLeft size={15} />
            <span>Voltar</span>
          </button>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold truncate">{file.name}</h2>
            <p className="text-[11px] text-slate-300 truncate tabular-nums">
              {canNavigate ? `${currentIndex + 1} / ${siblingFiles.length} · ` : ''}
              {CATEGORY_LABELS[file.category]} · {formatBytes(file.sizeBytes)} · Preservado
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isEditableText && (
            <button
              type="button"
              onClick={handleSaveText}
              disabled={savingText || !hasUnsaved}
              className="h-9 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-45 bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap"
            >
              {savedFlag ? <Check size={14} /> : <Save size={14} />}
              <span className="hidden sm:inline">
                {savingText ? 'Salvando...' : savedFlag ? 'Salvo' : 'Salvar'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleStar(file)}
            aria-label={file.starred ? 'Remover dos favoritos' : 'Favoritar arquivo'}
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/12 transition-colors"
          >
            <Star
              size={17}
              className={file.starred ? 'fill-amber-400 text-amber-400' : 'text-white'}
            />
          </button>
          <button
            type="button"
            onClick={() => onShare(file)}
            aria-label="Compartilhar arquivo"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/12 transition-colors"
          >
            <Share2 size={17} />
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !showInfo;
              setShowInfo(next);
              if (next && !integrity) void handleVerifyIntegrity();
            }}
            aria-label="Detalhes e integridade"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
              showInfo ? 'bg-white/20 text-white' : 'hover:bg-white/12'
            }`}
          >
            <Info size={17} />
          </button>
          <button
            type="button"
            onClick={() => void downloadOwnerFile(file)}
            aria-label="Baixar arquivo"
            className="h-9 px-3.5 rounded-full bg-white text-slate-900 hover:bg-slate-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap active:scale-95 transition-all"
          >
            <Download size={15} />
            <span className="hidden sm:inline">Baixar</span>
          </button>
        </div>
      </div>

      {/* Main Content + Optional Details Drawer */}
      <div className="flex-1 flex overflow-hidden relative">
        <div className="flex-1 flex items-center justify-center overflow-auto p-4 sm:p-6 relative">
          {canNavigate && prevFile && (
            <button
              type="button"
              onClick={() => onNavigateFile?.(prevFile)}
              aria-label={`Arquivo anterior: ${prevFile.name}`}
              title={`Anterior: ${prevFile.name} (←)`}
              className="fixed sm:absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 border border-white/15 backdrop-blur-md text-white flex items-center justify-center transition-all active:scale-95 cursor-pointer"
            >
              <ChevronLeft size={20} />
            </button>
          )}
          {canNavigate && nextFile && (
            <button
              type="button"
              onClick={() => onNavigateFile?.(nextFile)}
              aria-label={`Próximo arquivo: ${nextFile.name}`}
              title={`Próximo: ${nextFile.name} (→)`}
              className="fixed sm:absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 border border-white/15 backdrop-blur-md text-white flex items-center justify-center transition-all active:scale-95 cursor-pointer"
            >
              <ChevronRight size={20} />
            </button>
          )}
          {loading ? (
            <div className="flex flex-col items-center gap-3 text-slate-300">
              <Loader2 size={28} className="animate-spin" />
              <p className="text-sm">Reconstruindo arquivo original...</p>
            </div>
          ) : error ? (
            <div className="text-center max-w-md space-y-2">
              <p className="text-base font-semibold text-red-400">Não foi possível abrir este arquivo</p>
              <p className="text-sm text-slate-300">{error}</p>
            </div>
          ) : file.category === 'image' && blobUrl ? (
            <div
              ref={imageStageRef}
              className="flex flex-col items-center gap-4 w-full h-full justify-center"
            >
              <img
                src={blobUrl}
                alt={file.name}
                referrerPolicy="no-referrer"
                title="Role o mouse para zoom · Duplo clique para alternar 100% / 200%"
                onDoubleClick={() => setZoom((z) => (z > 1.1 ? 1 : 2))}
                className={`max-h-[76vh] max-w-full object-contain rounded-lg transition-transform duration-150 shadow-2xl select-none ${
                  zoom > 1.1 ? 'cursor-zoom-out' : 'cursor-zoom-in'
                }`}
                style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
              />
              <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-full bg-black/55 border border-white/10 backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  aria-label="Diminuir zoom"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10 cursor-pointer"
                >
                  <ZoomOut size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  title="Redefinir zoom para 100%"
                  className="text-xs font-mono tabular-nums px-2 h-8 rounded-full hover:bg-white/10 cursor-pointer"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                  aria-label="Aumentar zoom"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10 cursor-pointer"
                >
                  <ZoomIn size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  aria-label="Girar imagem"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10 cursor-pointer"
                >
                  <RotateCw size={16} />
                </button>
              </div>
            </div>
          ) : file.category === 'video' && blobUrl ? (
            <video
              src={blobUrl}
              controls
              playsInline
              preload="metadata"
              className="max-h-[78vh] max-w-full rounded-xl shadow-2xl bg-black"
            />
          ) : file.category === 'audio' && blobUrl ? (
            <div className="p-8 rounded-2xl bg-white/5 border border-white/10 max-w-md w-full text-center space-y-5">
              <p className="text-lg font-semibold truncate">{file.name}</p>
              <audio src={blobUrl} controls preload="metadata" className="w-full" />
            </div>
          ) : file.category === 'pdf' && blobUrl ? (
            <iframe
              src={blobUrl}
              title={file.name}
              className="w-full h-full rounded-xl bg-white"
            />
          ) : isEditableText && parsedLinkNote && linkViewMode === 'card' ? (
            <div className="w-full max-w-xl rounded-3xl bg-slate-900 border border-white/10 overflow-hidden shadow-2xl">
              <div
                className="h-2 w-full"
                style={{ backgroundColor: parsedLinkNote.color }}
              />
              <div className="p-6 sm:p-7 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className="w-12 h-12 rounded-2xl shrink-0 flex items-center justify-center text-white shadow-md"
                      style={{ backgroundColor: parsedLinkNote.color }}
                    >
                      <Globe size={24} />
                    </div>
                    <div className="min-w-0">
                      <span
                        className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider text-white mb-1"
                        style={{ backgroundColor: parsedLinkNote.color }}
                      >
                        {parsedLinkNote.category}
                      </span>
                      <h3 className="text-lg sm:text-xl font-bold text-white leading-snug break-words">
                        {parsedLinkNote.title}
                      </h3>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {parsedLinkNote.domain}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLinkViewMode('edit')}
                    className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white shrink-0 cursor-pointer"
                  >
                    Editar
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-black/35 border border-white/10 flex items-center gap-2">
                  <span className="font-mono text-xs text-slate-200 truncate flex-1">
                    {parsedLinkNote.url}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(parsedLinkNote.url);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 1800);
                      } catch {
                        // ignore
                      }
                    }}
                    className="h-7 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedLink ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    <span>{copiedLink ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>

                {parsedLinkNote.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {parsedLinkNote.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/10 text-slate-200"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}

                {parsedLinkNote.notes && (
                  <div className="pt-3 border-t border-white/10">
                    <p className="text-[11px] font-semibold text-slate-400 mb-1.5">Notas</p>
                    <p className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {parsedLinkNote.notes}
                    </p>
                  </div>
                )}

                <a
                  href={parsedLinkNote.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-11 rounded-xl text-sm font-semibold text-white flex items-center justify-center gap-2 shadow-md transition-opacity hover:opacity-90"
                  style={{ backgroundColor: parsedLinkNote.color }}
                >
                  <ExternalLink size={16} />
                  <span>Abrir link em nova aba</span>
                </a>
              </div>
            </div>
          ) : isEditableText ? (
            <div className="w-full max-w-4xl h-full flex flex-col rounded-2xl overflow-hidden bg-slate-900 border border-white/10">
              <div className="px-4 py-2 flex items-center justify-between gap-2 border-b border-white/10 text-xs text-slate-300">
                <span className="flex items-center gap-2 min-w-0 truncate">
                  {parsedLinkNote ? (
                    <button
                      type="button"
                      onClick={() => setLinkViewMode('card')}
                      className="h-6 px-2 rounded-md bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Globe size={12} />
                      <span>Ver cartão</span>
                    </button>
                  ) : file.category === 'code' ? (
                    <FileCode2 size={14} className="shrink-0" />
                  ) : (
                    <FileText size={14} className="shrink-0" />
                  )}
                  <span className="truncate">
                    {file.extension ? `.${file.extension.toUpperCase()}` : 'TEXTO'} · Editável (Ctrl+S)
                  </span>
                </span>
                <div className="flex items-center gap-2.5 shrink-0">
                  {textStats && (
                    <span className="hidden sm:inline font-mono tabular-nums text-[11px] text-slate-400">
                      {textStats.lines} l · {textStats.words} pal · {textStats.chars.toLocaleString('pt-BR')} car
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopyText()}
                    className="h-7 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    {copiedText ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    <span>{copiedText ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>
              {saveError && (
                <div
                  role="alert"
                  className="px-4 py-2 text-xs text-red-200 bg-red-950/60 border-b border-red-800/60"
                >
                  {saveError}
                </div>
              )}
              <textarea
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                aria-label="Conteúdo do arquivo"
                className={`flex-1 w-full p-5 bg-transparent text-slate-100 outline-none resize-none leading-relaxed ${
                  file.category === 'code' ? 'font-mono text-xs sm:text-sm' : 'text-sm sm:text-base'
                }`}
              />
            </div>
          ) : (
            <div className="p-8 rounded-2xl bg-white/5 border border-white/10 max-w-md w-full text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-white/10 mx-auto flex items-center justify-center">
                <FileArchive size={30} />
              </div>
              <div>
                <p className="text-lg font-semibold break-all">{file.name}</p>
                <p className="text-sm text-slate-300 mt-1">
                  Prévia direta indisponível para este formato. O arquivo está preservado e pronto para download.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void downloadOwnerFile(file)}
                className="h-11 px-5 rounded-xl bg-white text-slate-900 font-semibold text-sm inline-flex items-center gap-2 hover:bg-slate-200"
              >
                <Download size={16} />
                <span>Baixar arquivo original</span>
              </button>
            </div>
          )}
        </div>

        {/* Details & Integrity Drawer */}
        {showInfo && (
          <aside className="absolute sm:static right-0 top-0 bottom-0 w-full sm:w-80 bg-slate-900 border-l border-white/10 p-5 overflow-y-auto space-y-5 animate-fade-in">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Informações do arquivo</h3>
              <button
                type="button"
                onClick={() => setShowInfo(false)}
                className="sm:hidden w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/10"
                aria-label="Fechar detalhes"
              >
                <X size={18} />
              </button>
            </div>

            <dl className="space-y-3 text-xs">
              <div>
                <dt className="text-slate-400">Categoria</dt>
                <dd className="text-white font-medium mt-0.5">{CATEGORY_LABELS[file.category]}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Tamanho original</dt>
                <dd className="text-white font-mono tabular-nums mt-0.5">{formatBytes(file.sizeBytes)}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Enviado em</dt>
                <dd className="text-white font-mono tabular-nums mt-0.5">{formatDateTimePtBr(file.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Última modificação</dt>
                <dd className="text-white font-mono tabular-nums mt-0.5">{formatDateTimePtBr(file.updatedAt)}</dd>
              </div>
              {file.description && (
                <div>
                  <dt className="text-slate-400">Descrição</dt>
                  <dd className="text-slate-200 mt-0.5 leading-relaxed">{file.description}</dd>
                </div>
              )}
            </dl>

            <div className="pt-4 border-t border-white/10 space-y-3">
              <div className="flex items-center gap-2 text-emerald-400">
                <ShieldCheck size={17} />
                <h4 className="text-xs font-bold">Preservação interna verificada</h4>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Este arquivo foi convertido e guardado como código íntegro no cofre privado da sua conta. Somente você pode acessá-lo.
              </p>

              {checkingIntegrity ? (
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Loader2 size={14} className="animate-spin" />
                  <span>Verificando assinatura...</span>
                </div>
              ) : integrity ? (
                <dl className="space-y-2 text-[11px] bg-black/30 rounded-xl p-3 border border-white/10">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">Formato</dt>
                    <dd className="font-mono text-white">{integrity.version}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">Compactação</dt>
                    <dd className="font-mono text-white">
                      {integrity.codec === 'gz64' ? 'Otimizada (gz64)' : 'Integral (b64)'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">Blocos</dt>
                    <dd className="font-mono tabular-nums text-white">{integrity.chunkCount}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">Checksum</dt>
                    <dd className="font-mono text-emerald-400">{integrity.checksumFnv1a}</dd>
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-400">SHA-256</dt>
                      <button
                        type="button"
                        onClick={() => void handleCopyHash(integrity.sha256)}
                        className="text-[10px] font-medium text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedHash ? <Check size={10} /> : <Copy size={10} />}
                        <span>{copiedHash ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                    <dd className="font-mono text-[10px] text-slate-300 break-all mt-0.5">
                      {integrity.sha256}
                    </dd>
                  </div>
                </dl>
              ) : (
                <div className="space-y-2">
                  {integrityError && (
                    <p role="alert" className="text-[11px] text-red-300">
                      {integrityError}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleVerifyIntegrity()}
                    className="w-full h-9 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium"
                  >
                    Verificar integridade agora
                  </button>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};

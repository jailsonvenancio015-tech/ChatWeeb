import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileText,
  Pencil,
  Play,
  RotateCw,
  Save,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  analyzeTextContent,
  buildSandboxedRunnerHtml,
  detectCodeLanguage,
  formatBytesCompact,
} from '../utils/pappoTools';

export interface PreviewImageItem {
  url: string;
  name: string;
}

export interface UniversalPreviewState {
  mode: 'image' | 'code' | 'pdf' | 'file';
  items?: PreviewImageItem[];
  index?: number;
  title: string;
  badge?: string;
  lang?: string;
  text?: string;
  msgId?: string;
  downloadUrl?: string;
  downloadName?: string;
}

interface UniversalPreviewModalProps {
  preview: UniversalPreviewState;
  codeFontSize?: number;
  codeWrapDefault?: boolean;
  codeLineNumbers?: boolean;
  onClose: () => void;
  onSaveCode?: (msgId: string, newCode: string, lang: string, title: string) => void;
  onNotify?: (text: string) => void;
}

export const UniversalPreviewModal: React.FC<UniversalPreviewModalProps> = ({
  preview,
  codeFontSize = 12.5,
  codeWrapDefault = true,
  codeLineNumbers = true,
  onClose,
  onSaveCode,
  onNotify,
}) => {
  const [index, setIndex] = useState(preview.index || 0);
  const [zoom, setZoom] = useState(1);
  const [rotate, setRotate] = useState(0);
  const [wrap, setWrap] = useState(codeWrapDefault);
  const [editing, setEditing] = useState(false);
  const [codeText, setCodeText] = useState(preview.text || '');
  const [showOutput, setShowOutput] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [runnerHtml, setRunnerHtml] = useState('');
  const [jsonResult, setJsonResult] = useState<{ level: 'info' | 'error'; text: string } | null>(null);

  const lang = useMemo(
    () => detectCodeLanguage(preview.title, preview.lang),
    [preview.title, preview.lang]
  );

  useEffect(() => {
    setIndex(preview.index || 0);
    setZoom(1);
    setRotate(0);
    setEditing(false);
    setCodeText(preview.text || '');
    setShowOutput(false);
    setShowAnalysis(false);
    setRunnerHtml('');
    setJsonResult(null);
  }, [preview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (preview.mode === 'image' && preview.items && preview.items.length > 1) {
        if (e.key === 'ArrowRight') {
          setIndex((i) => (i + 1) % preview.items!.length);
          setZoom(1);
          setRotate(0);
        } else if (e.key === 'ArrowLeft') {
          setIndex((i) => (i - 1 + preview.items!.length) % preview.items!.length);
          setZoom(1);
          setRotate(0);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, preview.mode, preview.items]);

  const codeDownloadUrl = useMemo(() => {
    if (preview.mode !== 'code') return preview.downloadUrl || '#';
    const blob = new Blob([codeText], { type: 'text/plain;charset=utf-8' });
    return URL.createObjectURL(blob);
  }, [preview.mode, preview.downloadUrl, codeText]);

  useEffect(() => {
    if (preview.mode !== 'code' || !codeDownloadUrl.startsWith('blob:')) return;
    return () => URL.revokeObjectURL(codeDownloadUrl);
  }, [preview.mode, codeDownloadUrl]);

  const analysis = useMemo(() => analyzeTextContent(codeText, lang), [codeText, lang]);

  const currentImage =
    preview.mode === 'image' && preview.items?.length
      ? preview.items[index] || preview.items[0]
      : null;

  const badgeText =
    preview.mode === 'image'
      ? 'Imagem'
      : preview.mode === 'pdf'
      ? 'PDF'
      : preview.mode === 'code'
      ? (lang || 'Código').toUpperCase()
      : (preview.badge || 'Arquivo').toUpperCase();

  const headerTitle =
    preview.mode === 'image' ? currentImage?.name || preview.title : preview.title;

  const downloadHref =
    preview.mode === 'image'
      ? currentImage?.url || '#'
      : preview.mode === 'code'
      ? codeDownloadUrl
      : preview.downloadUrl || '#';

  const downloadName =
    preview.mode === 'image'
      ? currentImage?.name || 'pappo-imagem.png'
      : preview.downloadName || preview.title || 'pappo-arquivo';

  const handleRunCode = () => {
    setShowOutput(true);
    setShowAnalysis(false);
    setJsonResult(null);
    if (lang === 'json') {
      try {
        const parsed = JSON.parse(codeText);
        setCodeText(JSON.stringify(parsed, null, 2));
        setRunnerHtml('');
        setJsonResult({
          level: 'info',
          text: `JSON válido e formatado! Tipo: ${Array.isArray(parsed) ? 'Array' : 'Objeto'} · Chaves raiz: ${
            typeof parsed === 'object' && parsed ? Object.keys(parsed).length : 0
          }`,
        });
      } catch (err) {
        setRunnerHtml('');
        setJsonResult({
          level: 'error',
          text: `JSON inválido: ${err instanceof Error ? err.message : 'erro de sintaxe'}`,
        });
      }
      return;
    }
    setRunnerHtml(buildSandboxedRunnerHtml(codeText, lang));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      onNotify?.('Conteúdo copiado!');
    } catch {
      onNotify?.('Não foi possível copiar.');
    }
  };

  const handleSave = () => {
    if (preview.msgId && onSaveCode) {
      onSaveCode(preview.msgId, codeText, lang, preview.title);
      setEditing(false);
      onNotify?.('Alterações salvas no chat!');
    }
  };

  const lines = codeText.split('\n');

  return (
    <div
      role="dialog"
      aria-label={`Pré-visualização: ${headerTitle}`}
      className="fixed inset-0 z-[80] bg-background/95 backdrop-blur-md flex flex-col"
    >
      <div className="px-4 py-3 flex items-center justify-between gap-2 shrink-0 border-b border-border bg-card/80 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="px-2.5 py-1 rounded-full bg-secondary text-foreground text-[10.5px] font-semibold uppercase tracking-wide shrink-0">
            {badgeText}
          </span>
          <p className="text-sm font-semibold truncate text-foreground">{headerTitle}</p>
          {preview.mode === 'image' && preview.items && preview.items.length > 1 && (
            <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
              {index + 1} / {preview.items.length}
            </span>
          )}
        </div>

        <div className="floating-pill rounded-full p-1 flex items-center gap-0.5 shrink-0 flex-wrap">
          {preview.mode === 'image' && preview.items && preview.items.length > 1 && (
            <>
              <button
                type="button"
                title="Anterior"
                onClick={() => {
                  setIndex((i) => (i - 1 + preview.items!.length) % preview.items!.length);
                  setZoom(1);
                  setRotate(0);
                }}
                className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Próxima"
                onClick={() => {
                  setIndex((i) => (i + 1) % preview.items!.length);
                  setZoom(1);
                  setRotate(0);
                }}
                className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}

          {preview.mode === 'image' && (
            <>
              <button
                type="button"
                title="Diminuir zoom"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Aumentar zoom"
                onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Girar 90°"
                onClick={() => setRotate((r) => (r + 90) % 360)}
                className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </>
          )}

          {preview.mode === 'code' && (
            <>
              <button
                type="button"
                onClick={handleRunCode}
                className="h-8 px-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Executar</span>
              </button>
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="h-8 px-2.5 rounded-full hover:bg-accent text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                {editing ? <Eye className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                <span>{editing ? 'Ver' : 'Editar'}</span>
              </button>
              {editing && preview.msgId && onSaveCode && (
                <button
                  type="button"
                  onClick={handleSave}
                  className="h-8 px-2.5 rounded-full bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Salvar</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowAnalysis((v) => !v);
                  setShowOutput(false);
                }}
                className="h-8 px-2.5 rounded-full hover:bg-accent text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Analisar</span>
              </button>
              <button
                type="button"
                onClick={() => setWrap((w) => !w)}
                className="h-8 px-2.5 rounded-full hover:bg-accent text-[11px] font-medium cursor-pointer"
              >
                {wrap ? 'Quebra' : 'Linha'}
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="h-8 px-2.5 rounded-full hover:bg-accent text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar</span>
              </button>
            </>
          )}

          <a
            href={downloadHref}
            download={downloadName}
            className="h-8 px-3 rounded-full bg-primary text-primary-foreground text-[11px] font-medium inline-flex items-center gap-1.5 hover:opacity-90"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Baixar</span>
          </a>
          <button
            type="button"
            title="Fechar (Esc)"
            onClick={onClose}
            className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto custom-scroll flex items-center justify-center p-4 sm:p-6">
        {preview.mode === 'image' && currentImage && (
          <img
            src={currentImage.url}
            alt={currentImage.name}
            className="max-w-full max-h-full rounded-2xl shadow-2xl object-contain transition-transform duration-150"
            style={{ transform: `scale(${zoom}) rotate(${rotate}deg)` }}
          />
        )}

        {preview.mode === 'code' && (
          <div className="w-full max-w-6xl h-[82vh] bg-card border border-border rounded-3xl shadow-xl overflow-hidden flex flex-col lg:flex-row">
            <div className="flex-1 min-h-0 min-w-0 font-mono leading-6">
              {editing ? (
                <textarea
                  value={codeText}
                  onChange={(e) => setCodeText(e.target.value)}
                  className="w-full h-full p-4 bg-transparent font-mono outline-none resize-none custom-scroll leading-6 text-foreground"
                  style={{ fontSize: `${codeFontSize}px` }}
                />
              ) : (
                <div className="flex h-full overflow-auto custom-scroll">
                  {codeLineNumbers && (
                    <div
                      className="line-nums py-4 px-3 border-r border-border bg-secondary/40 shrink-0"
                      style={{ fontSize: `${codeFontSize}px` }}
                    >
                      {lines.map((_, i) => (
                        <div key={i}>{i + 1}</div>
                      ))}
                    </div>
                  )}
                  <pre
                    className={`py-4 px-4 flex-1 text-foreground ${
                      wrap ? 'code-wrap-on' : 'code-wrap-off'
                    }`}
                    style={{ fontSize: `${codeFontSize}px` }}
                  >
                    {codeText}
                  </pre>
                </div>
              )}
            </div>

            {showOutput && (
              <div className="lg:w-[44%] border-t lg:border-t-0 lg:border-l border-border flex flex-col min-h-[200px] bg-card">
                <div className="px-3.5 py-2 border-b border-border text-[11px] font-semibold flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-emerald-500">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    <span>{jsonResult ? 'Resultado JSON' : 'Saída ao vivo'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowOutput(false)}
                    className="text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {jsonResult ? (
                  <div className="p-4 text-xs font-mono">
                    <div
                      className={`p-3 rounded-xl ${
                        jsonResult.level === 'error'
                          ? 'bg-rose-500/10 text-rose-500'
                          : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {jsonResult.text}
                    </div>
                  </div>
                ) : (
                  <iframe
                    title="Execução segura de código"
                    sandbox="allow-scripts"
                    srcDoc={runnerHtml}
                    className="flex-1 w-full bg-white border-0"
                  />
                )}
              </div>
            )}

            {showAnalysis && !showOutput && (
              <div className="lg:w-[340px] border-t lg:border-t-0 lg:border-l border-border bg-card flex flex-col shrink-0">
                <div className="px-4 py-2.5 border-b border-border text-xs font-semibold flex items-center justify-between">
                  <span>Análise do arquivo</span>
                  <button
                    type="button"
                    onClick={() => setShowAnalysis(false)}
                    className="text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="p-4 grid grid-cols-2 gap-2.5 text-xs overflow-auto">
                  <div className="p-3 rounded-2xl bg-secondary/60 border border-border">
                    <p className="text-[10.5px] text-muted-foreground">Linhas</p>
                    <p className="text-base font-bold mt-0.5 tabular-nums">{analysis.lines}</p>
                  </div>
                  <div className="p-3 rounded-2xl bg-secondary/60 border border-border">
                    <p className="text-[10.5px] text-muted-foreground">Não vazias</p>
                    <p className="text-base font-bold mt-0.5 tabular-nums">{analysis.nonEmpty}</p>
                  </div>
                  <div className="p-3 rounded-2xl bg-secondary/60 border border-border">
                    <p className="text-[10.5px] text-muted-foreground">Palavras</p>
                    <p className="text-base font-bold mt-0.5 tabular-nums">{analysis.words}</p>
                  </div>
                  <div className="p-3 rounded-2xl bg-secondary/60 border border-border">
                    <p className="text-[10.5px] text-muted-foreground">Tamanho</p>
                    <p className="text-base font-bold mt-0.5 tabular-nums">
                      {formatBytesCompact(analysis.bytes)}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-secondary/60 border border-border">
                    <p className="text-[10.5px] text-muted-foreground">Caracteres</p>
                    <p className="text-base font-bold mt-0.5 tabular-nums">{analysis.chars}</p>
                  </div>
                  <div className="p-3 rounded-2xl bg-secondary/60 border border-border">
                    <p className="text-[10.5px] text-muted-foreground">Funções / URLs</p>
                    <p className="text-base font-bold mt-0.5 tabular-nums">
                      {analysis.funcs} / {analysis.urls}
                    </p>
                  </div>
                  {analysis.jsonInfo && (
                    <div
                      className={`col-span-2 p-3 rounded-2xl border ${
                        analysis.jsonInfo.valid
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                      }`}
                    >
                      {analysis.jsonInfo.valid
                        ? `JSON válido (${analysis.jsonInfo.kind}, ${analysis.jsonInfo.keys} chaves)`
                        : `Erro JSON: ${analysis.jsonInfo.error}`}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {preview.mode === 'pdf' && preview.downloadUrl && (
          <iframe
            src={preview.downloadUrl}
            title={preview.title || 'Documento PDF'}
            className="w-full max-w-5xl h-[82vh] rounded-3xl border border-border bg-white shadow-xl"
          />
        )}

        {preview.mode === 'file' && (
          <div className="floating-pill rounded-3xl p-8 text-center max-w-sm">
            <FileText className="w-10 h-10 mx-auto mb-3 text-muted-foreground" />
            <p className="text-sm font-semibold mb-1">{preview.title}</p>
            <p className="text-xs text-muted-foreground mb-5">
              Pré-visualização direta indisponível para este formato.
            </p>
            <a
              href={downloadHref}
              download={downloadName}
              className="h-9 px-5 rounded-full bg-primary text-primary-foreground text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Baixar arquivo</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  FileText,
  FolderInput,
  Globe,
  Home,
  Link2,
  Plus,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { CloudFolder, FolderCardStyle } from '../../types/cloud';
import {
  buildSavedLinkMarkdown,
  buildSuggestedLinkTitle,
  extractDomain,
  LINK_CATEGORY_PRESETS,
  LINK_COLOR_PRESETS,
  normalizeSafeUrl,
  parseTagList,
} from '../../utils/linkNoteParser';
import { FolderGlyph } from './FolderIcon';

/* ---------------- ModalShell ---------------- */
const ModalShell: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, title, onClose, maxWidth = 'sm:max-w-md', children }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl overflow-hidden animate-sheet-up shadow-2xl`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
        }}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>
        <div
          className="px-5 py-3.5 flex items-center justify-between gap-2 shrink-0"
          style={{ borderBottom: '1px solid var(--border-color)' }}
        >
          <h2 className="text-base font-bold truncate" style={{ color: 'var(--text-primary)' }}>
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

/* ---------------- NewNoteModal ---------------- */
export const NewNoteModal: React.FC<{
  open: boolean;
  folders?: CloudFolder[];
  defaultFolderId?: string | null;
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    format: 'md' | 'txt';
    content: string;
    folderId?: string | null;
    description?: string;
    tags?: string[];
    starred?: boolean;
  }) => Promise<void>;
}> = ({ open, folders = [], defaultFolderId = null, onClose, onCreate }) => {
  const [mode, setMode] = useState<'note' | 'link'>('note');
  const [title, setTitle] = useState('');
  const [format, setFormat] = useState<'md' | 'txt'>('md');
  const [content, setContent] = useState('');
  const [folderId, setFolderId] = useState<string | null>(defaultFolderId);
  const [tagsRaw, setTagsRaw] = useState('');
  const [starred, setStarred] = useState(false);

  // Link-specific customizable fields
  const [linkUrl, setLinkUrl] = useState('');
  const [linkCategory, setLinkCategory] = useState<string>('Referência');
  const [customCategory, setCustomCategory] = useState('');
  const [linkColor, setLinkColor] = useState<string>(LINK_COLOR_PRESETS[0].hex);

  // Inline link helper for regular notes
  const [showInlineLink, setShowInlineLink] = useState(false);
  const [inlineLabel, setInlineLabel] = useState('');
  const [inlineUrl, setInlineUrl] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode('note');
      setTitle('');
      setFormat('md');
      setContent('');
      setFolderId(defaultFolderId);
      setTagsRaw('');
      setStarred(false);
      setLinkUrl('');
      setLinkCategory('Referência');
      setCustomCategory('');
      setLinkColor(LINK_COLOR_PRESETS[0].hex);
      setShowInlineLink(false);
      setInlineLabel('');
      setInlineUrl('');
      setError(null);
    }
  }, [open, defaultFolderId]);

  const activeFolders = useMemo(
    () => folders.filter((f) => f.trashedAt === null),
    [folders]
  );

  const parsedTags = useMemo(() => parseTagList(tagsRaw), [tagsRaw]);
  const safePreviewUrl = useMemo(() => normalizeSafeUrl(linkUrl), [linkUrl]);
  const previewDomain = useMemo(() => extractDomain(linkUrl), [linkUrl]);
  const effectiveCategory =
    linkCategory === 'Outro' && customCategory.trim()
      ? customCategory.trim()
      : linkCategory;

  const handleInsertInlineLink = () => {
    const safe = normalizeSafeUrl(inlineUrl);
    if (!safe) {
      setError('Informe uma URL válida para inserir (ex: https://exemplo.com).');
      return;
    }
    const label = inlineLabel.trim() || extractDomain(safe) || safe;
    const snippet = format === 'md' ? `[${label}](${safe})` : `${label}: ${safe}`;
    setContent((prev) => (prev ? `${prev}${prev.endsWith('\n') ? '' : '\n'}${snippet}` : snippet));
    setInlineLabel('');
    setInlineUrl('');
    setShowInlineLink(false);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'link') {
      const safe = normalizeSafeUrl(linkUrl);
      if (!safe) {
        setError('Informe um link válido (ex: https://site.com).');
        return;
      }
      const finalTitle =
        title.trim() || buildSuggestedLinkTitle(safe) || 'Link salvo';
      const markdown = buildSavedLinkMarkdown({
        title: finalTitle,
        url: safe,
        category: effectiveCategory,
        color: linkColor,
        tags: parsedTags,
        notes: content,
      });
      setSaving(true);
      try {
        await onCreate({
          title: finalTitle,
          format: 'md',
          content: markdown,
          folderId,
          description: `${effectiveCategory} · ${extractDomain(safe) || safe}`.slice(0, 260),
          tags: Array.from(new Set(['link', ...parsedTags])),
          starred,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao salvar link.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!title.trim()) {
      setError('Informe um título para a nota.');
      return;
    }
    setSaving(true);
    try {
      await onCreate({
        title: title.trim(),
        format,
        content,
        folderId,
        tags: parsedTags,
        starred,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar nota.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      open={open}
      title={mode === 'link' ? 'Salvar novo link' : 'Nova nota ou documento'}
      onClose={onClose}
      maxWidth="sm:max-w-xl"
    >
      <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {/* Segmented mode switcher: Nota | Link */}
          <div
            role="tablist"
            aria-label="Tipo de item"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl"
            style={{ backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-color)' }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'note'}
              onClick={() => { setMode('note'); setError(null); }}
              className="h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              style={{
                backgroundColor: mode === 'note' ? 'var(--bg-surface)' : 'transparent',
                color: mode === 'note' ? 'var(--accent)' : 'var(--text-secondary)',
                boxShadow: mode === 'note' ? '0 1px 3px rgba(0,0,0,0.08)' : undefined,
              }}
            >
              <FileText size={14} />
              <span>Nota / Texto</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'link'}
              onClick={() => { setMode('link'); setError(null); }}
              className="h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              style={{
                backgroundColor: mode === 'link' ? 'var(--bg-surface)' : 'transparent',
                color: mode === 'link' ? 'var(--accent)' : 'var(--text-secondary)',
                boxShadow: mode === 'link' ? '0 1px 3px rgba(0,0,0,0.08)' : undefined,
              }}
            >
              <Link2 size={14} />
              <span>Salvar Link</span>
            </button>
          </div>

          {mode === 'link' ? (
            <>
              {/* Live customizable Link Card Preview */}
              <div
                className="rounded-2xl p-3.5 flex items-center gap-3"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div
                  className="w-11 h-11 rounded-xl shrink-0 flex items-center justify-center text-white shadow-sm"
                  style={{ backgroundColor: linkColor }}
                >
                  <Globe size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      {title.trim() || buildSuggestedLinkTitle(linkUrl) || 'Prévia do link'}
                    </p>
                    {starred && <Star size={12} className="fill-amber-400 text-amber-400 shrink-0" />}
                  </div>
                  <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {previewDomain || 'cole um endereço abaixo'} · {effectiveCategory}
                  </p>
                </div>
                {safePreviewUrl && (
                  <ExternalLink size={14} className="shrink-0" style={{ color: linkColor }} />
                )}
              </div>

              {/* URL Input */}
              <div>
                <label htmlFor="link-url" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Endereço do link (URL)
                </label>
                <input
                  id="link-url"
                  type="text"
                  inputMode="url"
                  value={linkUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLinkUrl(val);
                    if (!title.trim()) {
                      const suggested = buildSuggestedLinkTitle(val);
                      if (suggested && normalizeSafeUrl(val)) {
                        // Only keep user title editable; placeholder reflects suggestion
                      }
                    }
                  }}
                  placeholder="https://exemplo.com/artigo"
                  autoFocus
                  className="w-full h-11 px-3.5 rounded-xl text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Title + Folder */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="note-title" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Título personalizado
                  </label>
                  <input
                    id="note-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={buildSuggestedLinkTitle(linkUrl) || 'Ex: Documentação oficial'}
                    className="w-full h-10 px-3 rounded-xl text-sm outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="note-folder" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Pasta de destino
                  </label>
                  <select
                    id="note-folder"
                    value={folderId || ''}
                    onChange={(e) => setFolderId(e.target.value || null)}
                    className="w-full h-10 px-3 rounded-xl text-sm outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="">Raiz do Drive</option>
                    {activeFolders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Category chips */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Categoria
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {LINK_CATEGORY_PRESETS.map((cat) => {
                    const active = linkCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setLinkCategory(cat)}
                        className="h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                        style={{
                          backgroundColor: active ? linkColor : 'var(--bg-subtle)',
                          color: active ? '#FFFFFF' : 'var(--text-secondary)',
                          border: active ? `1px solid ${linkColor}` : '1px solid var(--border-color)',
                        }}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
                {linkCategory === 'Outro' && (
                  <input
                    type="text"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    placeholder="Nome da categoria personalizada"
                    className="w-full h-9 px-3 rounded-xl text-xs outline-none mt-1.5"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  />
                )}
              </div>

              {/* Color swatches */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Cor do cartão
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {LINK_COLOR_PRESETS.map((preset) => {
                    const active = linkColor.toUpperCase() === preset.hex.toUpperCase();
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setLinkColor(preset.hex)}
                        aria-label={`Cor ${preset.label}`}
                        title={preset.label}
                        className="w-7 h-7 rounded-full transition-transform active:scale-90 cursor-pointer flex items-center justify-center"
                        style={{
                          backgroundColor: preset.hex,
                          boxShadow: active ? `0 0 0 2px var(--bg-surface), 0 0 0 4px ${preset.hex}` : undefined,
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Tags */}
              <div>
                <label htmlFor="link-tags" className="text-xs font-medium mb-1 flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
                  <Tag size={12} />
                  <span>Tags (separadas por vírgula)</span>
                </label>
                <input
                  id="link-tags"
                  type="text"
                  value={tagsRaw}
                  onChange={(e) => setTagsRaw(e.target.value)}
                  placeholder="Ex: estudo, favorito, referência"
                  className="w-full h-10 px-3 rounded-xl text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Notes */}
              <div>
                <label htmlFor="note-content" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Resumo ou anotação (opcional)
                </label>
                <textarea
                  id="note-content"
                  rows={3}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Por que você salvou este link? Ideias, trechos ou observações..."
                  className="w-full p-3 rounded-xl text-sm outline-none resize-y leading-relaxed"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </>
          ) : (
            <>
              <div className="flex gap-2.5">
                <div className="flex-1">
                  <label htmlFor="note-title" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Título
                  </label>
                  <input
                    id="note-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex: Ata da reunião"
                    autoFocus
                    className="w-full h-11 px-3.5 rounded-xl text-sm outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="w-24">
                  <label htmlFor="note-format" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Formato
                  </label>
                  <select
                    id="note-format"
                    value={format}
                    onChange={(e) => setFormat(e.target.value === 'txt' ? 'txt' : 'md')}
                    className="w-full h-11 px-3 rounded-xl text-sm outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="md">.md</option>
                    <option value="txt">.txt</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="note-folder-std" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Pasta
                  </label>
                  <select
                    id="note-folder-std"
                    value={folderId || ''}
                    onChange={(e) => setFolderId(e.target.value || null)}
                    className="w-full h-9 px-3 rounded-xl text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="">Raiz do Drive</option>
                    {activeFolders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="note-tags-std" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Tags (opcional)
                  </label>
                  <input
                    id="note-tags-std"
                    type="text"
                    value={tagsRaw}
                    onChange={(e) => setTagsRaw(e.target.value)}
                    placeholder="projeto, ideia"
                    className="w-full h-9 px-3 rounded-xl text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="note-content" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Conteúdo
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowInlineLink((v) => !v)}
                    className="h-6 px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    <Plus size={12} />
                    <span>Inserir link</span>
                  </button>
                </div>

                {showInlineLink && (
                  <div
                    className="mb-2 p-2.5 rounded-xl flex flex-col sm:flex-row gap-2"
                    style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-color)' }}
                  >
                    <input
                      type="text"
                      value={inlineLabel}
                      onChange={(e) => setInlineLabel(e.target.value)}
                      placeholder="Texto (opcional)"
                      className="h-8 px-2.5 rounded-lg text-xs outline-none sm:w-36"
                      style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                    />
                    <input
                      type="text"
                      inputMode="url"
                      value={inlineUrl}
                      onChange={(e) => setInlineUrl(e.target.value)}
                      placeholder="https://exemplo.com"
                      className="h-8 px-2.5 rounded-lg text-xs outline-none flex-1"
                      style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                    />
                    <button
                      type="button"
                      onClick={handleInsertInlineLink}
                      className="h-8 px-3 rounded-lg text-xs font-semibold btn-accent shrink-0 cursor-pointer"
                    >
                      Adicionar
                    </button>
                  </div>
                )}

                <textarea
                  id="note-content"
                  rows={6}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Escreva suas anotações, listas ou texto aqui..."
                  className="w-full p-3.5 rounded-xl text-sm outline-none resize-y leading-relaxed"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </>
          )}

          {/* Star toggle (shared across Nota and Link) */}
          <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer select-none">
            <span className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
              <Star size={14} className={starred ? 'fill-amber-400 text-amber-400' : ''} />
              <span>Favoritar ao salvar</span>
            </span>
            <input
              type="checkbox"
              checked={starred}
              onChange={(e) => setStarred(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
            />
          </label>

          {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
        </div>

        <div
          className="px-5 py-3.5 pb-safe flex justify-end gap-2.5"
          style={{ borderTop: '1px solid var(--border-color)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-4 rounded-xl text-sm font-medium hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-11 px-5 rounded-xl text-sm font-semibold btn-accent disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Salvando...' : mode === 'link' ? 'Salvar link' : 'Salvar nota'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

/* ---------------- RenameModal ---------------- */
export const RenameModal: React.FC<{
  open: boolean;
  itemLabel: string;
  initialName: string;
  initialDescription?: string;
  onClose: () => void;
  onSave: (name: string, description: string) => Promise<void>;
}> = ({ open, itemLabel, initialName, initialDescription = '', onClose, onSave }) => {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(initialName);
      setDescription(initialDescription);
    }
  }, [open, initialName, initialDescription]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave(name.trim(), description.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell open={open} title={`Renomear ${itemLabel}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        <div>
          <label htmlFor="rename-input" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            Nome
          </label>
          <input
            id="rename-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            className="w-full h-11 px-3.5 rounded-xl text-sm outline-none"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
        <div>
          <label htmlFor="rename-desc" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            Descrição opcional
          </label>
          <input
            id="rename-desc"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full h-10 px-3.5 rounded-xl text-sm outline-none"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
        <div className="flex justify-end gap-2.5 pt-2 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-4 rounded-xl text-sm font-medium hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="h-11 px-5 rounded-xl text-sm font-semibold btn-accent disabled:opacity-60"
          >
            {saving ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

/* ---------------- MoveModal ---------------- */
export const MoveModal: React.FC<{
  open: boolean;
  folders: CloudFolder[];
  excludeFolderIds?: Set<string>;
  folderStyle?: FolderCardStyle;
  title?: string;
  onClose: () => void;
  onMove: (targetFolderId: string | null) => Promise<void>;
}> = ({
  open,
  folders,
  excludeFolderIds = new Set(),
  folderStyle = 'tinted',
  title = 'Mover para pasta',
  onClose,
  onMove,
}) => {
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const available = folders.filter((f) => f.trashedAt === null && !excludeFolderIds.has(f.id));

  const handleConfirm = async () => {
    setSaving(true);
    try {
      await onMove(selected);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell open={open} title={title} onClose={onClose}>
      <div className="p-4 space-y-2 max-h-[55vh] overflow-y-auto">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="w-full min-h-[48px] px-3 py-2 rounded-xl flex items-center gap-3 text-left transition-colors"
          style={{
            backgroundColor: selected === null ? 'var(--accent-soft)' : 'transparent',
            border: selected === null ? '1px solid var(--accent)' : '1px solid transparent',
            color: 'var(--text-primary)',
          }}
        >
          <div className="w-9 h-9 rounded-lg flex items-center justify-center surface-subtle">
            <Home size={18} style={{ color: 'var(--accent)' }} />
          </div>
          <span className="text-sm font-semibold">Meu Drive (Raiz)</span>
        </button>

        {available.map((folder) => {
          const active = selected === folder.id;
          return (
            <button
              key={folder.id}
              type="button"
              onClick={() => setSelected(folder.id)}
              className="w-full min-h-[48px] px-3 py-2 rounded-xl flex items-center gap-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                border: active ? '1px solid var(--accent)' : '1px solid transparent',
                color: 'var(--text-primary)',
              }}
            >
              <FolderGlyph
                color={folder.color}
                iconName={folder.iconName}
                iconColor={folder.iconColor}
                size="sm"
                folderStyle={folderStyle}
              />
              <span className="text-sm font-medium truncate">{folder.name}</span>
            </button>
          );
        })}
      </div>
      <div
        className="px-5 py-3.5 pb-safe flex justify-end gap-2.5"
        style={{ borderTop: '1px solid var(--border-color)' }}
      >
        <button
          type="button"
          onClick={onClose}
          className="h-11 px-4 rounded-xl text-sm font-medium hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={handleConfirm}
          className="h-11 px-5 rounded-xl text-sm font-semibold btn-accent flex items-center gap-2 disabled:opacity-60"
        >
          <FolderInput size={16} />
          <span>{saving ? 'Movendo...' : 'Mover aqui'}</span>
        </button>
      </div>
    </ModalShell>
  );
};

/* ---------------- ConfirmDeleteModal ---------------- */
export const ConfirmDeleteModal: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}> = ({
  open,
  title,
  message,
  confirmLabel = 'Confirmar exclusão',
  danger = true,
  onClose,
  onConfirm,
}) => {
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell open={open} title={title} onClose={onClose} maxWidth="sm:max-w-sm">
      <div className="p-5 space-y-5 pb-safe">
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {message}
        </p>
        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-4 rounded-xl text-sm font-medium hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className={`h-11 px-5 rounded-xl text-sm font-semibold flex items-center gap-2 text-white disabled:opacity-60 ${
              danger ? 'bg-red-600 hover:bg-red-700' : 'btn-accent'
            }`}
          >
            {danger && <Trash2 size={16} />}
            <span>{busy ? 'Processando...' : confirmLabel}</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

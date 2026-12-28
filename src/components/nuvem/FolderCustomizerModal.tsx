import React, { useMemo, useState } from 'react';
import { Check, Search, Sparkles, X } from 'lucide-react';
import {
  contrastTextForHex,
  FOLDER_COLOR_SWATCHES,
  ICON_COLOR_SWATCHES,
} from '../../utils/cloudUtils';
import {
  getTotalIconCount,
  ICON_CATEGORIES,
  searchIconEntries,
  type IconCategoryId,
} from '../../utils/iconCatalog';
import { DynamicLucideIcon, FolderGlyph } from './FolderIcon';
import type { CloudFolder, FolderCardStyle } from '../../types/cloud';

interface FolderCustomizerModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialFolder?: CloudFolder | null;
  folderStyle?: FolderCardStyle;
  onClose: () => void;
  onSave: (payload: {
    name: string;
    description: string;
    color: string;
    iconName: string;
    iconColor: string;
  }) => Promise<void>;
}

const ICONS_PER_PAGE = 96;

export const FolderCustomizerModal: React.FC<FolderCustomizerModalProps> = ({
  open,
  mode,
  initialFolder,
  folderStyle = 'tinted',
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(initialFolder?.name || '');
  const [description, setDescription] = useState(initialFolder?.description || '');
  const [color, setColor] = useState(initialFolder?.color || '#2563EB');
  const [iconName, setIconName] = useState(initialFolder?.iconName || 'Folder');
  const [iconColor, setIconColor] = useState(initialFolder?.iconColor || '#FFFFFF');
  const [iconQuery, setIconQuery] = useState('');
  const [iconCategory, setIconCategory] = useState<IconCategoryId>('all');
  const [visibleLimit, setVisibleLimit] = useState(ICONS_PER_PAGE);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'icon' | 'colors'>('icon');

  React.useEffect(() => {
    if (open) {
      setName(initialFolder?.name || '');
      setDescription(initialFolder?.description || '');
      setColor(initialFolder?.color || '#2563EB');
      setIconName(initialFolder?.iconName || 'Folder');
      setIconColor(initialFolder?.iconColor || '#FFFFFF');
      setIconQuery('');
      setIconCategory('all');
      setVisibleLimit(ICONS_PER_PAGE);
      setError(null);
      setActiveTab('icon');
    }
  }, [open, initialFolder]);

  const totalIcons = useMemo(() => getTotalIconCount(), []);
  const matchingIcons = useMemo(
    () => searchIconEntries(iconQuery, iconCategory),
    [iconQuery, iconCategory]
  );

  const visibleIcons = useMemo(
    () => matchingIcons.slice(0, visibleLimit),
    [matchingIcons, visibleLimit]
  );

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError('Digite um nome para a pasta.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        name: clean,
        description: description.trim(),
        color,
        iconName,
        iconColor,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar pasta.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'create' ? 'Nova pasta personalizada' : 'Personalizar pasta'}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl overflow-hidden animate-sheet-up shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
        }}
      >
        {/* Mobile drag handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div
          className="px-5 py-3.5 flex items-center justify-between gap-3 shrink-0"
          style={{ borderBottom: '1px solid var(--border-color)' }}
        >
          <div className="min-w-0">
            <h2 className="text-base font-bold truncate" style={{ color: 'var(--text-primary)' }}>
              {mode === 'create' ? 'Nova pasta personalizada' : 'Personalizar pasta'}
            </h2>
            <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              {totalIcons.toLocaleString('pt-BR')} ícones disponíveis · escolha cor da pasta e do ícone
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Live Preview + Name */}
          <div className="flex flex-col sm:flex-row gap-4 items-stretch sm:items-center">
            <div
              className="flex items-center gap-3.5 p-3.5 rounded-2xl shrink-0 sm:w-60"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border-color)',
              }}
            >
              <FolderGlyph
                color={color}
                iconName={iconName}
                iconColor={iconColor}
                size="lg"
                folderStyle={folderStyle}
              />
              <div className="min-w-0">
                <p
                  className="text-sm font-semibold truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {name.trim() || 'Minha pasta'}
                </p>
                <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                  {iconName}
                </p>
                <div className="flex items-center gap-1.5 mt-1">
                  <span
                    className="w-3 h-3 rounded-full border border-black/10"
                    style={{ backgroundColor: color }}
                    title="Cor da pasta"
                  />
                  <span
                    className="w-3 h-3 rounded-full border border-black/15"
                    style={{ backgroundColor: iconColor }}
                    title="Cor do ícone"
                  />
                  <span className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                    Prévia
                  </span>
                </div>
              </div>
            </div>

            <div className="flex-1 space-y-2.5">
              <div>
                <label
                  htmlFor="folder-name-input"
                  className="block text-xs font-medium mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Nome da pasta
                </label>
                <input
                  id="folder-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Projetos 2026, Viagens, Contratos"
                  maxLength={100}
                  autoFocus
                  className="w-full h-11 px-3.5 rounded-xl text-sm outline-none transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label
                  htmlFor="folder-desc-input"
                  className="block text-xs font-medium mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Descrição opcional
                </label>
                <input
                  id="folder-desc-input"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="O que você guarda nesta pasta"
                  maxLength={260}
                  className="w-full h-10 px-3.5 rounded-xl text-sm outline-none transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Segmented Tabs: Ícones vs Cores */}
          <div
            className="grid grid-cols-2 p-1 rounded-xl"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setActiveTab('icon')}
              className={`h-10 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'icon'
                  ? 'bg-[var(--bg-surface)] shadow-sm text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Ícone ({totalIcons.toLocaleString('pt-BR')})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('colors')}
              className={`h-10 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'colors'
                  ? 'bg-[var(--bg-surface)] shadow-sm text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Cores da pasta e ícone
            </button>
          </div>

          {activeTab === 'colors' ? (
            <div className="space-y-5">
              {/* Folder Color */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Cor da pasta
                  </span>
                  <label className="flex items-center gap-2 text-xs font-mono cursor-pointer" style={{ color: 'var(--text-muted)' }}>
                    <span>{color.toUpperCase()}</span>
                    <input
                      type="color"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      className="w-7 h-7 rounded-md cursor-pointer border-0 bg-transparent p-0"
                      aria-label="Escolher cor personalizada da pasta"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-8 sm:grid-cols-12 gap-2">
                  {FOLDER_COLOR_SWATCHES.map((hex) => {
                    const selected = color.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setColor(hex)}
                        aria-label={`Cor da pasta ${hex}`}
                        className="h-9 w-full rounded-xl flex items-center justify-center transition-transform active:scale-95"
                        style={{
                          backgroundColor: hex,
                          border: selected ? '2px solid var(--text-primary)' : '1px solid rgba(0,0,0,0.08)',
                        }}
                      >
                        {selected && <Check size={15} color={contrastTextForHex(hex)} strokeWidth={2.6} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Icon Color */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Cor do ícone
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIconColor(contrastTextForHex(color))}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium transition-colors"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Contraste ideal
                    </button>
                    <label className="flex items-center gap-2 text-xs font-mono cursor-pointer" style={{ color: 'var(--text-muted)' }}>
                      <span>{iconColor.toUpperCase()}</span>
                      <input
                        type="color"
                        value={iconColor}
                        onChange={(e) => setIconColor(e.target.value)}
                        className="w-7 h-7 rounded-md cursor-pointer border-0 bg-transparent p-0"
                        aria-label="Escolher cor personalizada do ícone"
                      />
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-8 sm:grid-cols-12 gap-2">
                  {ICON_COLOR_SWATCHES.map((hex) => {
                    const selected = iconColor.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setIconColor(hex)}
                        aria-label={`Cor do ícone ${hex}`}
                        className="h-9 w-full rounded-xl flex items-center justify-center transition-transform active:scale-95"
                        style={{
                          backgroundColor: hex,
                          border: selected ? '2px solid var(--accent)' : '1px solid rgba(15,23,42,0.16)',
                        }}
                      >
                        {selected && <Check size={15} color={contrastTextForHex(hex)} strokeWidth={2.6} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Search icons */}
              <div className="relative">
                <Search
                  size={17}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="search"
                  value={iconQuery}
                  onChange={(e) => {
                    setIconQuery(e.target.value);
                    setVisibleLimit(ICONS_PER_PAGE);
                  }}
                  placeholder="Buscar entre 1.500+ ícones (ex: foto, dinheiro, casa, música, shield...)"
                  aria-label="Buscar ícones"
                  className="w-full h-11 pl-10 pr-4 rounded-xl text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Categories wrap cleanly on desktop, scroll smoothly on mobile */}
              <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap no-scrollbar pb-1">
                {ICON_CATEGORIES.map((cat) => {
                  const active = iconCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setIconCategory(cat.id);
                        setVisibleLimit(ICONS_PER_PAGE);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                        active ? 'btn-accent' : 'hover:bg-[var(--bg-hover)]'
                      }`}
                      style={
                        active
                          ? undefined
                          : {
                              backgroundColor: 'var(--bg-subtle)',
                              color: 'var(--text-secondary)',
                            }
                      }
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
                <span className="tabular-nums">
                  {matchingIcons.length.toLocaleString('pt-BR')} encontrados
                </span>
                <span>
                  Selecionado: <strong style={{ color: 'var(--text-primary)' }}>{iconName}</strong>
                </span>
              </div>

              {/* Icons grid with embedded load-more */}
              {visibleIcons.length === 0 ? (
                <div className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                  Nenhum ícone encontrado para “{iconQuery}”. Tente outra palavra.
                </div>
              ) : (
                <div className="max-h-[225px] overflow-y-auto pr-1 space-y-2.5">
                  <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-10 gap-1.5">
                    {visibleIcons.map((entry) => {
                      const selected = entry.name === iconName;
                      return (
                        <button
                          key={entry.name}
                          type="button"
                          onClick={() => setIconName(entry.name)}
                          title={entry.name}
                          aria-label={`Ícone ${entry.name}`}
                          aria-pressed={selected}
                          className="h-10 rounded-xl flex items-center justify-center transition-colors active:scale-95"
                          style={{
                            backgroundColor: selected ? color : 'var(--bg-subtle)',
                            color: selected ? contrastTextForHex(color) : 'var(--text-secondary)',
                            border: selected
                              ? `1px solid ${color}`
                              : '1px solid transparent',
                          }}
                        >
                          <DynamicLucideIcon name={entry.name} size={18} />
                        </button>
                      );
                    })}
                  </div>

                  {matchingIcons.length > visibleLimit && (
                    <div className="flex justify-center pt-1 pb-1">
                      <button
                        type="button"
                        onClick={() => setVisibleLimit((prev) => prev + 160)}
                        className="px-4 py-2 rounded-xl text-xs font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        Carregar mais ícones ({(matchingIcons.length - visibleLimit).toLocaleString('pt-BR')} restantes)
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Quick color strip cleanly padded */}
              <div
                className="pt-3 flex items-center gap-2 overflow-x-auto no-scrollbar"
                style={{ borderTop: '1px solid var(--border-color)' }}
              >
                <Sparkles size={14} style={{ color: 'var(--text-muted)' }} className="shrink-0" />
                {FOLDER_COLOR_SWATCHES.slice(0, 12).map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    aria-label={`Atalho de cor ${hex}`}
                    className="w-7 h-7 rounded-full shrink-0 transition-transform active:scale-90"
                    style={{
                      backgroundColor: hex,
                      outline: color.toLowerCase() === hex.toLowerCase() ? '2px solid var(--text-primary)' : 'none',
                      outlineOffset: '2px',
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3.5 pb-safe flex items-center justify-end gap-2.5 shrink-0"
          style={{ borderTop: '1px solid var(--border-color)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-4 rounded-xl text-sm font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-11 px-5 rounded-xl text-sm font-semibold btn-accent transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {saving
              ? 'Salvando...'
              : mode === 'create'
              ? 'Criar pasta'
              : 'Salvar alterações'}
          </button>
        </div>
      </form>
    </div>
  );
};

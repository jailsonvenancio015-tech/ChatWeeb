import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Database,
  Download,
  Eye,
  FileImage,
  FileSpreadsheet,
  Folder,
  Gauge,
  KeyRound,
  Keyboard,
  Laptop,
  Link2,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Star,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import type {
  CloudUserAccount,
  CornerStyle,
  FileThumbRatio,
  FolderCardStyle,
  FolderSize,
  FontChoice,
  ShareAccessLevel,
  SharePageStyle,
  SurfaceStyle,
  ThemeMode,
  UiDensity,
  UserPreferences,
} from '../../types/cloud';
import {
  ACCENT_PRESETS,
  contrastTextForHex,
  DEFAULT_PREFERENCES,
  PLATFORM_THEME_PRESETS,
  SHARE_DURATION_PRESETS,
  SHARE_STYLE_OPTIONS,
  VIEW_MODE_OPTIONS,
} from '../../utils/cloudUtils';
import {
  changeAccountPassword,
  fetchAccountSessions,
  getSavedAccounts,
  removeSavedAccountMeta,
  revokeOtherSessions,
  updateProfile,
  type AccountSessionsInfo,
  type SavedAccountMeta,
} from '../../services/cloudApi';
import { FolderGlyph } from './FolderIcon';
import { PWAInstallPanel } from './PWAInstallPanel';

export type SettingsTab = 'customize' | 'profile' | 'links' | 'data' | 'app' | 'account';
type CustomizeSection = 'appearance' | 'folders' | 'files' | 'performance';

interface SettingsViewProps {
  user: CloudUserAccount;
  initialTab?: SettingsTab;
  onUserUpdated: (user: CloudUserAccount) => void;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  onPickAvatarFile: (file: File) => void;
  onLogout: () => Promise<void>;
  onExportJson: () => void;
  onExportCsv: () => void;
  onOpenTools: (tab?: 'organize' | 'cleanup' | 'batch' | 'links' | 'data') => void;
  onNotice?: (message: string) => void;
}

const TABS: Array<{
  id: SettingsTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}> = [
  { id: 'customize', label: 'Personalizar', shortLabel: 'Visual', icon: Palette },
  { id: 'profile', label: 'Perfil', shortLabel: 'Perfil', icon: User },
  { id: 'links', label: 'Links', shortLabel: 'Links', icon: Link2 },
  { id: 'data', label: 'Backup', shortLabel: 'Dados', icon: Database },
  { id: 'app', label: 'App / PWA', shortLabel: 'App', icon: Smartphone },
  { id: 'account', label: 'Conta', shortLabel: 'Conta', icon: ShieldCheck },
];

const CUSTOMIZE_SUBTABS: Array<{
  id: CustomizeSection;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}> = [
  { id: 'appearance', label: 'Aparência', icon: Sparkles },
  { id: 'folders', label: 'Pastas', icon: Folder },
  { id: 'files', label: 'Arquivos', icon: FileImage },
  { id: 'performance', label: 'Velocidade', icon: Gauge },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  initialTab = 'customize',
  onUserUpdated,
  onUpdatePreferences,
  onPickAvatarFile,
  onLogout,
  onExportJson,
  onExportCsv,
  onOpenTools,
  onNotice,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [customSection, setCustomSection] = useState<CustomizeSection>('appearance');
  const [name, setName] = useState(user.name);
  const [bio, setBio] = useState(user.bio);
  const [welcomeDraft, setWelcomeDraft] = useState(user.preferences.defaultShareWelcome || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savedLinksNotice, setSavedLinksNotice] = useState(false);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [resetDone, setResetDone] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const prefs = { ...DEFAULT_PREFERENCES, ...user.preferences };

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const scrollActiveIntoView = () => {
      tabRefs.current[activeTab]?.scrollIntoView({
        behavior: 'auto',
        inline: 'center',
        block: 'nearest',
      });
    };
    scrollActiveIntoView();
    window.addEventListener('resize', scrollActiveIntoView);
    return () => window.removeEventListener('resize', scrollActiveIntoView);
  }, [activeTab]);

  useEffect(() => {
    setName(user.name);
    setBio(user.bio);
  }, [user.name, user.bio]);

  useEffect(() => {
    setWelcomeDraft(user.preferences.defaultShareWelcome || '');
  }, [user.preferences.defaultShareWelcome]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    if (name.trim().length < 2) {
      setProfileError('O nome de exibição precisa ter pelo menos 2 caracteres.');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await updateProfile({ name: name.trim(), bio: bio.trim() });
      onUserUpdated(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      setProfileError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Não foi possível salvar o perfil.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setProfileError(null);
    try {
      const updated = await updateProfile({ avatarUrl: '' });
      onUserUpdated(updated);
    } catch (err) {
      setProfileError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Não foi possível remover a foto.'
      );
    }
  };

  const handleSaveWelcome = async () => {
    setLinksError(null);
    try {
      await onUpdatePreferences({ defaultShareWelcome: welcomeDraft.trim().slice(0, 180) });
      setSavedLinksNotice(true);
      setTimeout(() => setSavedLinksNotice(false), 2000);
    } catch (err) {
      setLinksError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Não foi possível salvar a mensagem.'
      );
    }
  };

  const previewMeta = [
    prefs.showFileSize ? '2,4 MB' : null,
    prefs.showFileDate ? 'Agora' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="max-w-3xl mx-auto space-y-4 pb-28 sm:pb-24">
      {/* Compact Header */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Configurações
          </h2>
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Personalize aparência, pastas, arquivos e desempenho em um só lugar.
          </p>
        </div>
        {activeTab === 'customize' && (
          <button
            type="button"
            onClick={async () => {
              await onUpdatePreferences(DEFAULT_PREFERENCES);
              setResetDone(true);
              onNotice?.('Visual padrão restaurado.');
              setTimeout(() => setResetDone(false), 1800);
            }}
            className="h-8 px-3 rounded-[var(--radius-ctrl)] text-[11px] font-semibold flex items-center gap-1.5 shrink-0 hover:bg-[var(--bg-hover)] transition-colors"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            {resetDone ? <Check size={13} className="text-emerald-600" /> : <RotateCcw size={13} />}
            <span>{resetDone ? 'Restaurado' : 'Restaurar'}</span>
          </button>
        )}
      </div>

      {/* Streamlined 6-Tab Floating Bar */}
      <div
        role="tablist"
        aria-label="Seções de configuração"
        className="grid grid-cols-6 sm:flex items-center sm:justify-between gap-0.5 sm:gap-1 p-1 rounded-2xl floating-panel"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] sm:h-9 min-w-0 sm:flex-1 px-0.5 sm:px-3 py-1.5 sm:py-0 rounded-xl text-[10px] sm:text-xs font-semibold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap transition-colors ${
                active ? 'shadow-sm' : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
              style={{
                backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <Icon size={15} className="shrink-0" />
              <span className="sm:hidden truncate max-w-full">{tab.shortLabel}</span>
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== TAB: PERSONALIZAR (UNIFIED STUDIO) ==================== */}
      {activeTab === 'customize' && (
        <div className="space-y-4 animate-fade-in">
          {/* Live Interactive Preview Strip */}
          <div className="surface-card p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                <SlidersHorizontal size={13} style={{ color: 'var(--accent)' }} />
                <span>Prévia em tempo real</span>
              </p>
              <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {prefs.glassEffects ? 'Vidro' : 'Turbo'} · {prefs.cornerStyle === 'sharp' ? 'Reto' : prefs.cornerStyle === 'soft' ? 'Suave' : 'Arred.'}
              </span>
            </div>

            <div
              className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 rounded-[var(--radius-ctrl)]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                border: '1px solid var(--border-color)',
              }}
            >
              {/* Sample Folder Card */}
              <div
                className={`surface-card flex items-center gap-3 ${
                  prefs.folderSize === 'compact' ? 'p-2.5' : prefs.folderSize === 'large' ? 'p-4' : 'p-3'
                }`}
              >
                <FolderGlyph
                  color={prefs.accentColor}
                  iconName="FolderHeart"
                  iconColor="#FFFFFF"
                  size={prefs.folderSize === 'compact' ? 'sm' : prefs.folderSize === 'large' ? 'lg' : 'md'}
                  folderStyle={prefs.folderStyle}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                    Meus Projetos
                  </p>
                  {(prefs.showFolderCounts || prefs.showFolderStar) && (
                    <p className="text-[11px] flex items-center gap-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {prefs.showFolderCounts && <span>12 itens</span>}
                      {prefs.showFolderStar && (
                        <Star size={10} className="fill-amber-400 text-amber-400 shrink-0" />
                      )}
                    </p>
                  )}
                </div>
              </div>

              {/* Sample File Card */}
              <div className="surface-card flex items-center gap-3 p-2.5 overflow-hidden">
                <div
                  className={`relative shrink-0 overflow-hidden rounded-[calc(var(--radius-ctrl)-2px)] flex items-center justify-center ${
                    prefs.fileThumbRatio === 'square'
                      ? 'w-12 h-12'
                      : prefs.fileThumbRatio === 'compact'
                      ? 'w-14 h-9'
                      : 'w-14 h-11'
                  }`}
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--accent) 16%, transparent)',
                    color: 'var(--accent)',
                  }}
                >
                  <FileImage size={18} />
                  {prefs.showFileCategoryBadge && (
                    <span className="absolute bottom-0.5 left-0.5 px-1 rounded text-[8px] font-bold bg-black/70 text-white">
                      IMG
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <p className="text-xs sm:text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      {prefs.showFileExtensions ? 'capa-final.jpg' : 'capa-final'}
                    </p>
                    {prefs.showCodeIntegrityBadge && (
                      <ShieldCheck size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                  </div>
                  {previewMeta && (
                    <p className="text-[11px] tabular-nums truncate" style={{ color: 'var(--text-muted)' }}>
                      {previewMeta}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 1-Click Theme Presets */}
          <div className="surface-card p-4 space-y-2.5">
            <p className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
              Temas prontos (1 clique)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PLATFORM_THEME_PRESETS.map((preset) => {
                const isActive =
                  prefs.theme === preset.patch.theme &&
                  prefs.accentColor.toLowerCase() === preset.swatch.toLowerCase() &&
                  prefs.fontChoice === preset.patch.fontChoice;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      void onUpdatePreferences(preset.patch);
                      onNotice?.(`Tema “${preset.name}” aplicado.`);
                    }}
                    className="p-2.5 rounded-[var(--radius-ctrl)] text-left flex items-center gap-2.5 transition-colors"
                    style={{
                      backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                      border: isActive ? '1.5px solid var(--accent)' : '1px solid var(--border-color)',
                    }}
                  >
                    <span
                      className="w-7 h-7 rounded-lg shrink-0 flex items-center justify-center border border-black/10"
                      style={{ backgroundColor: preset.bgPreview }}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full"
                        style={{ backgroundColor: preset.swatch }}
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                        {preset.name}
                      </span>
                      <span className="block text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {preset.subtitle}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sub-section Selector (Appearance / Folders / Files / Speed) */}
          <div
            className="grid grid-cols-4 gap-1 p-1 rounded-[var(--radius-ctrl)]"
            style={{ backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-color)' }}
          >
            {CUSTOMIZE_SUBTABS.map((sub) => {
              const Icon = sub.icon;
              const active = customSection === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setCustomSection(sub.id)}
                  className="min-h-[44px] sm:h-9 min-w-0 px-1 sm:px-2 py-1 sm:py-0 rounded-lg text-[10px] sm:text-xs font-semibold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : undefined,
                  }}
                >
                  <Icon size={14} className="shrink-0" />
                  <span className="truncate max-w-full">{sub.label}</span>
                </button>
              );
            })}
          </div>

          {/* ---- Sub-section: APARÊNCIA ---- */}
          {customSection === 'appearance' && (
            <div className="surface-card p-4 sm:p-5 space-y-5">
              {/* Theme Mode */}
              <div className="space-y-2">
                <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Modo de cor
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'light', label: 'Claro', icon: Sun },
                      { id: 'dark', label: 'Escuro', icon: Moon },
                      { id: 'amoled', label: 'AMOLED', icon: Moon },
                      { id: 'system', label: 'Sistema', icon: Monitor },
                    ] as Array<{ id: ThemeMode; label: string; icon: React.ComponentType<{ size?: number }> }>
                  ).map((m) => {
                    const Icon = m.icon;
                    const active = prefs.theme === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void onUpdatePreferences({ theme: m.id })}
                        className="h-10 px-3 rounded-[var(--radius-ctrl)] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          color: active ? 'var(--accent)' : 'var(--text-primary)',
                          border: active ? '1.5px solid var(--accent)' : '1px solid transparent',
                        }}
                      >
                        <Icon size={14} />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent Color */}
              <div className="space-y-2">
                <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Cor de destaque
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {ACCENT_PRESETS.map((a) => {
                    const active = prefs.accentColor.toLowerCase() === a.hex.toLowerCase();
                    return (
                      <button
                        key={a.hex}
                        type="button"
                        onClick={() => void onUpdatePreferences({ accentColor: a.hex })}
                        aria-label={`Cor ${a.name}`}
                        title={a.name}
                        className="w-8 h-8 rounded-full flex items-center justify-center transition-transform hover:scale-105"
                        style={{
                          backgroundColor: a.hex,
                          boxShadow: active ? `0 0 0 2px var(--bg-surface), 0 0 0 4px ${a.hex}` : undefined,
                        }}
                      >
                        {active && <Check size={14} color={contrastTextForHex(a.hex)} strokeWidth={3} />}
                      </button>
                    );
                  })}
                  <label
                    title="Escolher cor personalizada"
                    className="h-8 px-2.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <input
                      type="color"
                      aria-label="Cor personalizada"
                      value={prefs.accentColor}
                      onChange={(e) => void onUpdatePreferences({ accentColor: e.target.value })}
                      className="w-4 h-4 rounded-full cursor-pointer border-0 bg-transparent p-0"
                    />
                    <span className="font-mono">{prefs.accentColor.toUpperCase()}</span>
                  </label>
                </div>
              </div>

              {/* Typography & Density */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Tipografia
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'jakarta', label: 'Jakarta' },
                        { id: 'dm', label: 'DM Sans' },
                        { id: 'system', label: 'Sistema' },
                        { id: 'mono', label: 'Código' },
                      ] as Array<{ id: FontChoice; label: string }>
                    ).map((f) => {
                      const active = prefs.fontChoice === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => void onUpdatePreferences({ fontChoice: f.id })}
                          className="h-9 rounded-[var(--radius-ctrl)] text-xs font-semibold transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                            color: active ? 'var(--accent)' : 'var(--text-primary)',
                            border: active ? '1.5px solid var(--accent)' : '1px solid transparent',
                          }}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Espaçamento
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'compact', label: 'Compacto' },
                        { id: 'standard', label: 'Padrão' },
                        { id: 'comfortable', label: 'Amplo' },
                      ] as Array<{ id: UiDensity; label: string }>
                    ).map((d) => {
                      const active = prefs.density === d.id;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => void onUpdatePreferences({ density: d.id })}
                          className="h-9 rounded-[var(--radius-ctrl)] text-xs font-semibold transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                            color: active ? 'var(--accent)' : 'var(--text-primary)',
                            border: active ? '1.5px solid var(--accent)' : '1px solid transparent',
                          }}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Corner Style & Background Surface */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Cantos dos cards
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'sharp', label: 'Retos' },
                        { id: 'soft', label: 'Suaves' },
                        { id: 'rounded', label: 'Redondos' },
                      ] as Array<{ id: CornerStyle; label: string }>
                    ).map((c) => {
                      const active = prefs.cornerStyle === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => void onUpdatePreferences({ cornerStyle: c.id })}
                          className="h-9 rounded-[var(--radius-ctrl)] text-xs font-semibold transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                            color: active ? 'var(--accent)' : 'var(--text-primary)',
                            border: active ? '1.5px solid var(--accent)' : '1px solid transparent',
                          }}
                        >
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Fundo da tela
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'clean', label: 'Sólido' },
                        { id: 'dots', label: 'Pontilhado' },
                        { id: 'grid', label: 'Grade' },
                        { id: 'gradient', label: 'Gradiente' },
                      ] as Array<{ id: SurfaceStyle; label: string }>
                    ).map((s) => {
                      const active = prefs.surfaceStyle === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => void onUpdatePreferences({ surfaceStyle: s.id })}
                          className="h-9 rounded-[var(--radius-ctrl)] text-xs font-semibold transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                            color: active ? 'var(--accent)' : 'var(--text-primary)',
                            border: active ? '1.5px solid var(--accent)' : '1px solid transparent',
                          }}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ---- Sub-section: PASTAS ---- */}
          {customSection === 'folders' && (
            <div className="surface-card p-4 sm:p-5 space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Estilo visual dos ícones de pasta
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'tinted', label: 'Tonalizado' },
                      { id: 'solid', label: 'Sólido' },
                      { id: 'minimal', label: 'Minimalista' },
                    ] as Array<{ id: FolderCardStyle; label: string }>
                  ).map((st) => {
                    const active = prefs.folderStyle === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => void onUpdatePreferences({ folderStyle: st.id })}
                        className="p-3 rounded-[var(--radius-ctrl)] flex flex-col items-center gap-2 transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          border: active ? '1.5px solid var(--accent)' : '1px solid transparent',
                        }}
                      >
                        <FolderGlyph
                          color={prefs.accentColor}
                          iconName="Folder"
                          iconColor="#FFFFFF"
                          size="sm"
                          folderStyle={st.id}
                        />
                        <span
                          className="text-xs font-semibold"
                          style={{ color: active ? 'var(--accent)' : 'var(--text-primary)' }}
                        >
                          {st.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Tamanho dos cards de pasta
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'compact', label: 'Compacto' },
                      { id: 'standard', label: 'Padrão' },
                      { id: 'large', label: 'Grande' },
                    ] as Array<{ id: FolderSize; label: string }>
                  ).map((sz) => {
                    const active = prefs.folderSize === sz.id;
                    return (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => void onUpdatePreferences({ folderSize: sz.id })}
                        className="h-9 rounded-[var(--radius-ctrl)] text-xs font-semibold transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          color: active ? 'var(--accent)' : 'var(--text-primary)',
                          border: active ? '1.5px solid var(--accent)' : '1px solid transparent',
                        }}
                      >
                        {sz.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
                <ToggleRow
                  label="Mostrar quantidade de itens dentro da pasta"
                  checked={prefs.showFolderCounts}
                  onChange={(v) => void onUpdatePreferences({ showFolderCounts: v })}
                />
                <ToggleRow
                  label="Mostrar estrela em pastas favoritas"
                  checked={prefs.showFolderStar}
                  onChange={(v) => void onUpdatePreferences({ showFolderStar: v })}
                />
              </div>
            </div>
          )}

          {/* ---- Sub-section: ARQUIVOS ---- */}
          {customSection === 'files' && (
            <div className="surface-card p-4 sm:p-5 space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Visualização padrão ao abrir o Drive
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {VIEW_MODE_OPTIONS.map((v) => {
                    const active = prefs.defaultViewMode === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => void onUpdatePreferences({ defaultViewMode: v.id })}
                        className="h-9 px-2.5 rounded-[var(--radius-ctrl)] text-xs font-semibold transition-colors truncate"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          color: active ? 'var(--accent)' : 'var(--text-primary)',
                          border: active ? '1.5px solid var(--accent)' : '1px solid transparent',
                        }}
                      >
                        {v.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Proporção das miniaturas
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'landscape', label: '4:3' },
                        { id: 'square', label: '1:1' },
                        { id: 'compact', label: '16:9' },
                      ] as Array<{ id: FileThumbRatio; label: string }>
                    ).map((r) => {
                      const active = prefs.fileThumbRatio === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => void onUpdatePreferences({ fileThumbRatio: r.id })}
                          className="h-9 rounded-[var(--radius-ctrl)] text-xs font-mono font-semibold transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                            color: active ? 'var(--accent)' : 'var(--text-primary)',
                            border: active ? '1.5px solid var(--accent)' : '1px solid transparent',
                          }}
                        >
                          {r.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Ordenação padrão
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Campo de ordenação padrão"
                      value={prefs.defaultSortField}
                      onChange={(e) =>
                        void onUpdatePreferences({
                          defaultSortField: e.target.value as UserPreferences['defaultSortField'],
                        })
                      }
                      className="h-9 px-2.5 rounded-[var(--radius-ctrl)] text-xs font-medium outline-none"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        border: '1px solid var(--border-color)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value="updatedAt">Data</option>
                      <option value="name">Nome</option>
                      <option value="sizeBytes">Tamanho</option>
                      <option value="category">Tipo</option>
                    </select>
                    <select
                      aria-label="Direção de ordenação padrão"
                      value={prefs.defaultSortDirection}
                      onChange={(e) =>
                        void onUpdatePreferences({
                          defaultSortDirection: e.target.value as UserPreferences['defaultSortDirection'],
                        })
                      }
                      className="h-9 px-2.5 rounded-[var(--radius-ctrl)] text-xs font-medium outline-none"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        border: '1px solid var(--border-color)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value="desc">Decrescente</option>
                      <option value="asc">Crescente</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
                <ToggleRow
                  label="Mostrar extensões (.jpg, .pdf, .md)"
                  checked={prefs.showFileExtensions}
                  onChange={(v) => void onUpdatePreferences({ showFileExtensions: v })}
                />
                <ToggleRow
                  label="Mostrar tamanho do arquivo no card"
                  checked={prefs.showFileSize}
                  onChange={(v) => void onUpdatePreferences({ showFileSize: v })}
                />
                <ToggleRow
                  label="Mostrar data de atualização no card"
                  checked={prefs.showFileDate}
                  onChange={(v) => void onUpdatePreferences({ showFileDate: v })}
                />
                <ToggleRow
                  label="Mostrar etiqueta de categoria na miniatura"
                  checked={prefs.showFileCategoryBadge}
                  onChange={(v) => void onUpdatePreferences({ showFileCategoryBadge: v })}
                />
                <ToggleRow
                  label="Mostrar selo de integridade verificada"
                  checked={prefs.showCodeIntegrityBadge}
                  onChange={(v) => void onUpdatePreferences({ showCodeIntegrityBadge: v })}
                />
              </div>
            </div>
          )}

          {/* ---- Sub-section: VELOCIDADE & COMPORTAMENTO ---- */}
          {customSection === 'performance' && (
            <div className="surface-card p-4 sm:p-5 space-y-2">
              <p className="text-xs leading-relaxed pb-1" style={{ color: 'var(--text-muted)' }}>
                Ajuste efeitos visuais e comportamento para deixar o sistema ainda mais leve e imediato no PC ou celular.
              </p>
              <div className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
                <ToggleRow
                  label="Efeitos de vidro translúcido (desative para modo turbo)"
                  checked={prefs.glassEffects}
                  onChange={(v) => void onUpdatePreferences({ glassEffects: v })}
                />
                <ToggleRow
                  label="Reduzir animações para resposta instantânea"
                  checked={prefs.reducedMotion}
                  onChange={(v) => void onUpdatePreferences({ reducedMotion: v })}
                />
                <ToggleRow
                  label="Confirmar antes de excluir arquivos definitivamente"
                  checked={prefs.confirmBeforeDelete}
                  onChange={(v) => void onUpdatePreferences({ confirmBeforeDelete: v })}
                />
                <ToggleRow
                  label="Lembrar última pasta aberta na sessão"
                  checked={prefs.rememberLastFolder}
                  onChange={(v) => void onUpdatePreferences({ rememberLastFolder: v })}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB: PERFIL ==================== */}
      {activeTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="surface-card p-5 space-y-5 animate-fade-in">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <div
                className="w-18 h-18 sm:w-20 sm:h-20 rounded-full overflow-hidden flex items-center justify-center text-white text-2xl font-bold"
                style={{
                  backgroundColor: prefs.accentColor || user.accentColor || '#2563EB',
                  border: '2px solid var(--border-color)',
                }}
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  user.name.slice(0, 1).toUpperCase()
                )}
              </div>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Alterar foto de perfil"
                className="absolute -bottom-1 -right-1 w-9 h-9 rounded-full btn-accent flex items-center justify-center shadow-md border-2 border-[var(--bg-surface)] active:scale-95 transition-transform"
              >
                <Camera size={15} />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) onPickAvatarFile(file);
                }}
              />
            </div>

            <div className="min-w-0 space-y-1">
              <h3 className="text-base font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                {user.name}
              </h3>
              <p className="text-xs font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                @{user.handle}
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="h-8 px-3 rounded-lg text-xs font-semibold hover:bg-[var(--bg-hover)] whitespace-nowrap"
                  style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
                >
                  Trocar foto
                </button>
                {user.avatarUrl && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveAvatar()}
                    aria-label="Remover foto de perfil"
                    className="h-8 w-8 rounded-lg flex items-center justify-center text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    title="Remover foto"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="profile-name"
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Nome de exibição
              </label>
              <input
                id="profile-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3.5 rounded-[var(--radius-ctrl)] text-sm outline-none"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
            <div>
              <label
                htmlFor="profile-bio"
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Descrição do espaço
              </label>
              <input
                id="profile-bio"
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Ex: Projetos e arquivos pessoais"
                className="w-full h-10 px-3.5 rounded-[var(--radius-ctrl)] text-sm outline-none"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>

          {profileError && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {profileError}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="h-10 px-5 rounded-[var(--radius-ctrl)] text-sm font-semibold btn-accent flex items-center gap-2 disabled:opacity-60"
            >
              {savedNotice && <Check size={16} />}
              <span>{savingProfile ? 'Salvando...' : savedNotice ? 'Salvo' : 'Salvar perfil'}</span>
            </button>
          </div>
        </form>
      )}

      {/* ==================== TAB: LINKS ==================== */}
      {activeTab === 'links' && (
        <div className="surface-card p-5 space-y-5 animate-fade-in">
          <div className="space-y-2">
            <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Estilo padrão da página de envio
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {SHARE_STYLE_OPTIONS.map((opt) => {
                const active = prefs.defaultShareStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      void onUpdatePreferences({ defaultShareStyle: opt.id as SharePageStyle })
                    }
                    className="p-3 rounded-[var(--radius-ctrl)] text-left transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                      border: active ? '1.5px solid var(--accent)' : '1px solid transparent',
                    }}
                  >
                    <p
                      className="text-xs font-bold"
                      style={{ color: active ? 'var(--accent)' : 'var(--text-primary)' }}
                    >
                      {opt.label}
                    </p>
                    <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Permissão inicial
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'view', label: 'Só visualizar', icon: Eye },
                    { id: 'download', label: 'Ver e baixar', icon: Download },
                  ] as Array<{ id: ShareAccessLevel; label: string; icon: React.ComponentType<{ size?: number }> }>
                ).map((perm) => {
                  const Icon = perm.icon;
                  const active = prefs.defaultShareAccess === perm.id;
                  return (
                    <button
                      key={perm.id}
                      type="button"
                      onClick={() => void onUpdatePreferences({ defaultShareAccess: perm.id })}
                      className="h-10 px-2.5 rounded-[var(--radius-ctrl)] text-xs font-semibold flex items-center justify-center gap-1.5"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                        color: active ? 'var(--accent)' : 'var(--text-primary)',
                        border: active ? '1.5px solid var(--accent)' : '1px solid transparent',
                      }}
                    >
                      <Icon size={14} />
                      <span>{perm.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Validade padrão
              </p>
              <select
                aria-label="Validade padrão de links"
                value={String(prefs.defaultShareHours)}
                onChange={(e) =>
                  void onUpdatePreferences({ defaultShareHours: Number(e.target.value) })
                }
                className="w-full h-10 px-3 rounded-[var(--radius-ctrl)] text-xs font-medium outline-none"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              >
                {SHARE_DURATION_PRESETS.map((p) => (
                  <option key={p.hours} value={p.hours}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <ToggleRow
            label="Pedir nome do visitante antes de abrir o arquivo"
            checked={prefs.defaultRequireVisitorName}
            onChange={(v) => void onUpdatePreferences({ defaultRequireVisitorName: v })}
          />

          <div className="space-y-2">
            <label
              htmlFor="default-share-welcome"
              className="block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Mensagem de boas-vindas padrão
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="default-share-welcome"
                type="text"
                value={welcomeDraft}
                onChange={(e) => setWelcomeDraft(e.target.value)}
                maxLength={180}
                className="flex-1 h-10 px-3.5 rounded-[var(--radius-ctrl)] text-sm outline-none"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                onClick={() => void handleSaveWelcome()}
                className="h-10 px-4 rounded-[var(--radius-ctrl)] text-xs font-semibold btn-accent flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {savedLinksNotice && <Check size={14} />}
                <span>{savedLinksNotice ? 'Salvo' : 'Salvar'}</span>
              </button>
            </div>
            {linksError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {linksError}
              </p>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB: BACKUP & DADOS ==================== */}
      {activeTab === 'data' && (
        <div className="surface-card p-5 space-y-4 animate-fade-in">
          <div>
            <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Backup, relatórios e manutenção
            </p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Exporte seus registros, instale o app no dispositivo ou abra diagnósticos.
            </p>
          </div>

          <PWAInstallPanel compact onNotice={onNotice} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onExportJson}
              className="p-3.5 rounded-[var(--radius-ctrl)] text-left flex items-center gap-3 btn-accent"
            >
              <Download size={18} className="shrink-0" />
              <div>
                <p className="text-xs font-bold">Exportar catálogo (.json)</p>
                <p className="text-[11px] opacity-85">Lista estruturada com verificações</p>
              </div>
            </button>
            <button
              type="button"
              onClick={onExportCsv}
              className="p-3.5 rounded-[var(--radius-ctrl)] text-left flex items-center gap-3 hover:bg-[var(--bg-hover)]"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
            >
              <FileSpreadsheet size={18} style={{ color: 'var(--accent)' }} className="shrink-0" />
              <div>
                <p className="text-xs font-bold">Exportar planilha (.csv)</p>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Compatível com Excel e Planilhas
                </p>
              </div>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenTools('cleanup')}
              className="h-10 px-4 rounded-[var(--radius-ctrl)] text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[var(--bg-hover)]"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
            >
              <ShieldCheck size={15} style={{ color: 'var(--accent)' }} />
              <span>Limpeza e integridade</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await onUpdatePreferences(DEFAULT_PREFERENCES);
                setResetDone(true);
                setTimeout(() => setResetDone(false), 2000);
              }}
              className="h-10 px-4 rounded-[var(--radius-ctrl)] text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[var(--bg-hover)]"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
            >
              {resetDone ? <Check size={15} className="text-emerald-600" /> : <RotateCcw size={15} />}
              <span>{resetDone ? 'Padrões restaurados' : 'Restaurar padrões visuais'}</span>
            </button>
          </div>

          <div className="space-y-2 pt-2" style={{ borderTop: '1px solid var(--border-color)' }}>
            <p className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
              <Keyboard size={14} />
              <span>Atalhos de teclado</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
              {[
                { k: 'Ctrl / ⌘ + K', v: 'Busca rápida' },
                { k: 'M', v: 'Menu principal' },
                { k: 'T', v: 'Ferramentas' },
                { k: 'U', v: 'Enviar arquivo' },
                { k: 'N', v: 'Nova nota' },
                { k: 'Esc', v: 'Fechar painéis' },
              ].map((s) => (
                <div
                  key={s.k}
                  className="px-3 py-1.5 rounded-lg flex items-center justify-between gap-2"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  <span style={{ color: 'var(--text-secondary)' }}>{s.v}</span>
                  <kbd className="font-mono text-[10px] font-bold shrink-0" style={{ color: 'var(--text-primary)' }}>
                    {s.k}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB: APP / PWA ==================== */}
      {activeTab === 'app' && <PWAInstallPanel onNotice={onNotice} />}

      {/* ==================== TAB: CONTA ==================== */}
      {activeTab === 'account' && (
        <AccountManagementPanel
          user={user}
          onLogout={onLogout}
          onNotice={onNotice}
        />
      )}
    </div>
  );
};

const AccountManagementPanel: React.FC<{
  user: CloudUserAccount;
  onLogout: () => Promise<void>;
  onNotice?: (message: string) => void;
}> = ({ user, onLogout, onNotice }) => {
  const [copiedId, setCopiedId] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountMeta[]>(() =>
    getSavedAccounts()
  );
  const [sessionsInfo, setSessionsInfo] = useState<AccountSessionsInfo | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [revoking, setRevoking] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSuccess, setPwdSuccess] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoadingSessions(true);
    fetchAccountSessions()
      .then((info) => {
        if (alive) setSessionsInfo(info);
      })
      .catch(() => {
        if (alive) setSessionsInfo(null);
      })
      .finally(() => {
        if (alive) setLoadingSessions(false);
      });
    return () => {
      alive = false;
    };
  }, [user.id]);

  const copyValue = async (value: string, kind: 'id' | 'handle') => {
    try {
      await navigator.clipboard.writeText(value);
      if (kind === 'id') {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 1800);
      } else {
        setCopiedHandle(true);
        setTimeout(() => setCopiedHandle(false), 1800);
      }
      onNotice?.(kind === 'id' ? 'ID único copiado.' : 'Usuário copiado.');
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRemoveSaved = (id: string) => {
    removeSavedAccountMeta(id);
    setSavedAccounts(getSavedAccounts());
    onNotice?.('Conta removida da lista deste dispositivo.');
  };

  const handleRevokeOthers = async () => {
    setRevoking(true);
    try {
      const res = await revokeOtherSessions();
      setSessionsInfo((prev) =>
        prev ? { ...prev, activeCount: res.activeCount } : prev
      );
      onNotice?.(
        res.revokedCount > 0
          ? `${res.revokedCount} outro(s) dispositivo(s) desconectado(s).`
          : 'Apenas este dispositivo está conectado.'
      );
    } catch (err) {
      onNotice?.(
        err instanceof Error ? err.message : 'Não foi possível encerrar outras sessões.'
      );
    } finally {
      setRevoking(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    setPwdSuccess(false);
    if (!currentPassword) {
      setPwdError('Informe sua senha atual.');
      return;
    }
    if (newPassword.length < 8) {
      setPwdError('A nova senha precisa ter pelo menos 8 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('A confirmação não coincide com a nova senha.');
      return;
    }
    setSavingPwd(true);
    try {
      await changeAccountPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdSuccess(true);
      onNotice?.('Senha atualizada com segurança.');
      setTimeout(() => setPwdSuccess(false), 2600);
    } catch (err) {
      setPwdError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Não foi possível atualizar a senha.'
      );
    } finally {
      setSavingPwd(false);
    }
  };

  const formatSessionDate = (ts: number) =>
    new Date(ts).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <div className="space-y-3 animate-fade-in">
      {/* Private Account Identity & Persistent Login Assurance */}
      <div className="surface-card p-5 space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Dados da conta privada
            </p>
            <p className="text-xs leading-relaxed mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Você permanece conectado automaticamente até clicar em Sair. Seus arquivos ficam preservados e nunca desaparecem.
            </p>
          </div>
          <ShieldCheck size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div
            className="p-3 rounded-[var(--radius-ctrl)] flex items-center justify-between gap-2"
            style={{ backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-color)' }}
          >
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                Usuário
              </p>
              <p className="text-xs font-mono font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                @{user.handle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyValue(`@${user.handle}`, 'handle')}
              aria-label="Copiar nome de usuário"
              className="h-8 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 hover:bg-[var(--bg-hover)] shrink-0"
              style={{ color: 'var(--accent)' }}
            >
              {copiedHandle ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedHandle ? 'Copiado' : 'Copiar'}</span>
            </button>
          </div>

          <div
            className="p-3 rounded-[var(--radius-ctrl)] flex items-center justify-between gap-2"
            style={{ backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-color)' }}
          >
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                ID único da conta
              </p>
              <p className="text-xs font-mono font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                {user.appId}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyValue(user.appId, 'id')}
              aria-label="Copiar ID único"
              className="h-8 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 hover:bg-[var(--bg-hover)] shrink-0"
              style={{ color: 'var(--accent)' }}
            >
              {copiedId ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedId ? 'Copiado' : 'Copiar'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Connected Devices / Active Sessions */}
      <div className="surface-card p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Laptop size={17} />
            </div>
            <div>
              <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Dispositivos conectados
              </p>
              {loadingSessions ? (
                <p className="text-xs flex items-center gap-1.5 mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  <Loader2 size={12} className="animate-spin" />
                  <span>Verificando sessões ativas...</span>
                </p>
              ) : sessionsInfo ? (
                <p className="text-xs mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {sessionsInfo.activeCount === 1
                    ? '1 dispositivo ativo (este aparelho)'
                    : `${sessionsInfo.activeCount} dispositivos ativos`}
                  {' · '}Conectado desde {formatSessionDate(sessionsInfo.currentStartedAt)}
                </p>
              ) : (
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Sessão ativa e persistente neste dispositivo.
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={revoking || !sessionsInfo || sessionsInfo.activeCount <= 1}
            onClick={() => void handleRevokeOthers()}
            className="h-9 px-3.5 rounded-[var(--radius-ctrl)] text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-45 hover:bg-[var(--bg-hover)] whitespace-nowrap"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          >
            {revoking ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
            <span>Encerrar outros</span>
          </button>
        </div>
      </div>

      {/* Saved Accounts on this Device */}
      {savedAccounts.length > 0 && (
        <div className="surface-card p-5 space-y-3">
          <div>
            <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Contas salvas neste dispositivo
            </p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Gerencie os perfis lembrados para acesso rápido neste aparelho.
            </p>
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
            {savedAccounts.map((acc) => {
              const isCurrent = acc.id === user.id;
              return (
                <div key={acc.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-full overflow-hidden flex items-center justify-center text-white text-xs font-bold shrink-0"
                      style={{ backgroundColor: acc.accentColor || '#2563EB' }}
                    >
                      {acc.avatarUrl ? (
                        <img
                          src={acc.avatarUrl}
                          alt={acc.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        acc.name.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                        {acc.name}
                        {isCurrent && (
                          <span className="ml-2 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            Em uso
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                        @{acc.handle} · {acc.appId}
                      </p>
                    </div>
                  </div>
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSaved(acc.id)}
                      aria-label={`Remover ${acc.name} da lista`}
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                      title="Remover deste dispositivo"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Change Password Form */}
      <form onSubmit={handlePasswordChange} className="surface-card p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <KeyRound size={16} style={{ color: 'var(--accent)' }} />
          <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
            Alterar senha
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Senha atual"
            autoComplete="current-password"
            aria-label="Senha atual"
            className="h-10 px-3 rounded-[var(--radius-ctrl)] text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Nova senha (8+ caracteres)"
            autoComplete="new-password"
            aria-label="Nova senha"
            className="h-10 px-3 rounded-[var(--radius-ctrl)] text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          />
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirmar nova senha"
            autoComplete="new-password"
            aria-label="Confirmar nova senha"
            className="h-10 px-3 rounded-[var(--radius-ctrl)] text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        {pwdError && (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {pwdError}
          </p>
        )}

        <div className="flex items-center justify-between gap-3">
          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Use letras maiúsculas, minúsculas e números para maior proteção.
          </p>
          <button
            type="submit"
            disabled={savingPwd}
            className="h-9 px-4 rounded-[var(--radius-ctrl)] text-xs font-semibold btn-accent flex items-center gap-1.5 shrink-0 disabled:opacity-60 whitespace-nowrap"
          >
            {pwdSuccess ? <Check size={14} /> : savingPwd ? <Loader2 size={14} className="animate-spin" /> : null}
            <span>{savingPwd ? 'Salvando...' : pwdSuccess ? 'Senha alterada' : 'Atualizar senha'}</span>
          </button>
        </div>
      </form>

      {/* Sign Out Card */}
      <div className="surface-card p-5 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
            Encerrar sessão
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Nenhum arquivo ou configuração é perdido ao sair.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onLogout()}
          className="h-10 px-4 rounded-[var(--radius-ctrl)] text-sm font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2 shrink-0 whitespace-nowrap"
        >
          <LogOut size={16} />
          <span>Sair</span>
        </button>
      </div>
    </div>
  );
};

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <label className="py-3 flex items-center justify-between gap-4 cursor-pointer select-none">
    <span className="text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>
      {label}
    </span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-11 h-6 rounded-full p-0.5 transition-colors shrink-0"
      style={{ backgroundColor: checked ? 'var(--accent)' : 'var(--border-strong)' }}
    >
      <span
        className={`block w-5 h-5 rounded-full bg-white shadow transition-transform duration-150 ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </label>
);

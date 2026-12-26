import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Bell,
  BellOff,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Crop,
  Database,
  Download,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  Monitor,
  Moon,
  Palette,
  Plus,
  Radio,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sticker,
  Sun,
  Trash2,
  Upload,
  User,
  UserPlus,
  Users,
  Video,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import type {
  AccentPresetId,
  AccountSettings,
  HostMigrationLogItem,
  NeuralOptimizationMode,
  PeerNode,
  QuickReplySnippet,
  StickerItem,
  UserProfile,
  VerifiedPalette,
} from '../types/app';
import { Avatar } from './Avatar';
import { AvatarCropperModal } from './AvatarCropperModal';
import { PWAInstallButton } from './PWAInstallButton';
import { StickerMakerModal } from './StickerMakerModal';
import { VerifiedBadge } from './VerifiedBadge';
import {
  MAX_ACCOUNTS_PER_DEVICE,
  VERIFIED_FOLLOWER_THRESHOLD,
  canCreateAccountOnDevice,
  canEditHandleOnce,
  isProfileVerified,
  validateStrongPassword,
  validateUniqueIdentity,
} from '../utils/meshProtocol';
import {
  type NeuralStoragePlan,
  type NeuralTopologyPlan,
  planNeuralMeshTopology,
} from '../utils/neuralMeshEngine';
import { clearMediaBlobs, getMediaBlobStats } from '../utils/localStore';

const PERSONAL_COLORS = [
  { hex: '#008069', label: 'Teal' },
  { hex: '#00a884', label: 'Esmeralda' },
  { hex: '#0284c7', label: 'Oceano' },
  { hex: '#059669', label: 'Pinho' },
  { hex: '#f59e0b', label: 'Âmbar' },
  { hex: '#475569', label: 'Slate' },
];

const ACCENT_PRESETS: { id: AccentPresetId; label: string; acc: string; acc2: string }[] = [
  { id: 'emerald', label: 'Esmeralda', acc: '#008069', acc2: '#00a884' },
  { id: 'blue', label: 'Oceano', acc: '#0284c7', acc2: '#0ea5e9' },
  { id: 'amber', label: 'Âmbar', acc: '#d97706', acc2: '#f59e0b' },
  { id: 'pink', label: 'Coral', acc: '#e11d48', acc2: '#f43f5e' },
  { id: 'violet', label: 'Grafite', acc: '#334155', acc2: '#008069' },
];

interface SettingsModalProps {
  currentUser: UserProfile;
  profiles: Record<string, UserProfile>;
  settings: AccountSettings;
  stickers: StickerItem[];
  vaultAccounts: UserProfile[];
  blockedUsers: UserProfile[];
  globalPeers?: PeerNode[];
  globalHostPeerId?: string | null;
  hostMigrationLog?: HostMigrationLogItem[];
  mutedNotificationUserIds?: string[];
  onToggleNotifyUser?: (userId: string) => void;
  connectionStatus: 'connecting' | 'connected' | 'reconnecting';
  latencyMs?: number;
  neuralPlan?: NeuralTopologyPlan | null;
  neuralStoragePlan?: NeuralStoragePlan | null;
  onRunNeuralOptimization?: () => void;
  initialTab?: SettingsTab;
  onClose: () => void;
  onUpdateProfile: (profile: UserProfile) => void;
  onUpdateSettings: (settings: AccountSettings) => void;
  onCreateSticker: (sticker: StickerItem) => void;
  onDeleteSticker: (stickerId: string) => void;
  onSwitchAccount: (userId: string) => void;
  onCreateAccount: (name: string, handle: string) => void;
  onDeleteAccount: (userId: string) => void;
  onSignOutToAuthGate: () => void;
  onToggleBlockUser: (userId: string) => void;
  onExportBackup: () => void;
  onImportBackup?: (data: unknown) => void;
  onResetLocalData: () => void;
  onChangePassword?: (currentPwd: string, newPwd: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteServerAccount?: () => Promise<{ ok: boolean; error?: string }>;
}

export type SettingsTab = 'profile' | 'appearance' | 'privacy' | 'chat' | 'stickers' | 'accounts';

interface CollapsibleCardProps {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  badge?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

const CollapsibleCard: React.FC<CollapsibleCardProps> = ({
  title,
  subtitle,
  icon,
  badge,
  defaultOpen = false,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-2xl bg-[var(--card2)]/75 border border-[var(--line)] overflow-hidden transition-colors">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-[var(--card)]/50 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-xl bg-[var(--card)] border border-[var(--line)] flex items-center justify-center shrink-0">
            {icon}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold truncate">{title}</p>
            {subtitle && (
              <p className="text-[11px] text-[var(--mut)] truncate">{subtitle}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {badge && (
            <span className="px-2 py-0.5 rounded-full bg-[var(--card)] border border-[var(--line)] text-[10px] font-semibold text-[var(--mut)]">
              {badge}
            </span>
          )}
          {open ? (
            <ChevronDown className="w-4 h-4 text-[var(--mut)]" />
          ) : (
            <ChevronRight className="w-4 h-4 text-[var(--mut)]" />
          )}
        </div>
      </button>
      {open && (
        <div className="px-3.5 pb-3.5 pt-2 border-t border-[var(--line)]/70 space-y-3">
          {children}
        </div>
      )}
    </div>
  );
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  currentUser,
  profiles,
  settings,
  stickers,
  vaultAccounts,
  blockedUsers,
  globalPeers = [],
  globalHostPeerId,
  hostMigrationLog = [],
  mutedNotificationUserIds = [],
  onToggleNotifyUser,
  connectionStatus,
  latencyMs,
  neuralPlan,
  neuralStoragePlan,
  onRunNeuralOptimization,
  initialTab = 'profile',
  onClose,
  onUpdateProfile,
  onUpdateSettings,
  onCreateSticker,
  onDeleteSticker,
  onSwitchAccount,
  onCreateAccount,
  onDeleteAccount,
  onSignOutToAuthGate,
  onToggleBlockUser,
  onExportBackup,
  onImportBackup,
  onResetLocalData,
  onChangePassword,
  onDeleteServerAccount,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [name, setName] = useState(currentUser.name);
  const [handle, setHandle] = useState(currentUser.handle);
  const [bio, setBio] = useState(currentUser.bio);
  const [avatarUrl, setAvatarUrl] = useState(currentUser.avatarUrl);
  const [accentColor, setAccentColor] = useState(currentUser.accentColor || '#00a884');
  const [isPrivate, setIsPrivate] = useState(currentUser.isPrivate);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [showStickerMaker, setShowStickerMaker] = useState(false);

  const [newShortcut, setNewShortcut] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newText, setNewText] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  // Multi-account creation & deletion
  const [newAccName, setNewAccName] = useState('');
  const [newAccHandle, setNewAccHandle] = useState('');
  const [accountError, setAccountError] = useState<string | null>(null);
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<string | null>(null);

  // Password change & server account deletion
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdStatus, setPwdStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [pwdSaving, setPwdSaving] = useState(false);
  const [confirmServerDelete, setConfirmServerDelete] = useState(false);
  const [serverDeleteBusy, setServerDeleteBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  // IndexedDB Media/Video Vault Stats
  const [mediaStats, setMediaStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });
  const [confirmClearMedia, setConfirmClearMedia] = useState(false);

  // Browser permissions status
  const [mediaPermState, setMediaPermState] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [notifPermState, setNotifPermState] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [persistPermState, setPersistPermState] = useState<'unknown' | 'granted' | 'standard'>('unknown');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const importBackupRef = useRef<HTMLInputElement>(null);

  const handleIsEditable = canEditHandleOnce(currentUser);
  const canAddAccount = canCreateAccountOnDevice(vaultAccounts.length);
  const newPwdStrength = useMemo(() => validateStrongPassword(newPwd), [newPwd]);

  useEffect(() => {
    setIsPrivate(currentUser.isPrivate);
  }, [currentUser.isPrivate]);

  useEffect(() => {
    let active = true;
    getMediaBlobStats()
      .then((stats) => {
        if (active) setMediaStats(stats);
      })
      .catch(() => {});

    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (!active) return;
          if (status.state === 'granted') setMediaPermState('granted');
          else if (status.state === 'denied') setMediaPermState('denied');
        })
        .catch(() => {});
    }
    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
      navigator.storage
        .persisted()
        .then((persisted) => {
          if (active) setPersistPermState(persisted ? 'granted' : 'standard');
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, []);

  const formatMb = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl) setCropSource(dataUrl);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onImportBackup) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        onImportBackup(parsed);
        setBackupNotice('Backup importado e restaurado neste dispositivo.');
      } catch {
        setBackupNotice('Arquivo JSON inválido.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateUniqueIdentity(
      name,
      handle,
      currentUser.id,
      profiles,
      currentUser.handle,
      currentUser.handleEditedCount ?? 0
    );
    if (!check.ok) {
      setIdentityError(check.error);
      return;
    }

    const handleChanged = check.cleanHandle !== currentUser.handle.trim().toLowerCase();
    const nextEditCount = handleChanged
      ? (currentUser.handleEditedCount ?? 0) + 1
      : currentUser.handleEditedCount ?? 0;

    setIdentityError(null);
    onUpdateProfile({
      ...currentUser,
      name: check.cleanName,
      handle: check.cleanHandle,
      handleEditedCount: nextEditCount,
      bio: bio.trim(),
      avatarUrl,
      accentColor,
      isPrivate,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onChangePassword) return;
    setPwdStatus(null);
    if (!currentPwd || !newPwdStrength.ok) {
      setPwdStatus({
        ok: false,
        msg: !currentPwd
          ? 'Informe sua senha atual.'
          : `Nova senha fraca. Falta: ${newPwdStrength.unmet.join(', ')}.`,
      });
      return;
    }
    setPwdSaving(true);
    try {
      const res = await onChangePassword(currentPwd, newPwd);
      if (res.ok) {
        setPwdStatus({ ok: true, msg: 'Senha atualizada com sucesso.' });
        setCurrentPwd('');
        setNewPwd('');
      } else {
        setPwdStatus({ ok: false, msg: res.error || 'Não foi possível alterar a senha.' });
      }
    } finally {
      setPwdSaving(false);
    }
  };

  const handleCreateNewAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAddAccount) {
      setAccountError(`Limite de ${MAX_ACCOUNTS_PER_DEVICE} contas neste dispositivo atingido.`);
      return;
    }

    const allProfilesForCheck: Record<string, UserProfile> = { ...profiles };
    for (const acc of vaultAccounts) {
      allProfilesForCheck[acc.id] = acc;
    }

    const check = validateUniqueIdentity(
      newAccName,
      newAccHandle,
      `new-acc-${Date.now()}`,
      allProfilesForCheck
    );
    if (!check.ok) {
      setAccountError(check.error);
      return;
    }

    setAccountError(null);
    setNewAccName('');
    setNewAccHandle('');
    onCreateAccount(check.cleanName, check.cleanHandle);
    onClose();
  };

  const requestMediaPermissions = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      stream.getTracks().forEach((t) => t.stop());
      setMediaPermState('granted');
    } catch {
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioOnly.getTracks().forEach((t) => t.stop());
        setMediaPermState('granted');
      } catch {
        setMediaPermState('denied');
      }
    }
  };

  const requestNotifPermission = async () => {
    if (typeof Notification === 'undefined') {
      setNotifPermState('unsupported');
      return;
    }
    try {
      const res = await Notification.requestPermission();
      setNotifPermState(res);
    } catch {
      setNotifPermState('denied');
    }
  };

  const requestPersistentStorage = async () => {
    if (!navigator.storage?.persist) return;
    try {
      const ok = await navigator.storage.persist();
      setPersistPermState(ok ? 'granted' : 'standard');
    } catch {
      // ignore
    }
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(currentUser.appId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore
    }
  };

  const addQuickReply = () => {
    if (!newLabel.trim() || !newText.trim()) return;
    const shortcut = newShortcut.trim() || `/${newLabel.trim().toLowerCase().slice(0, 5)}`;
    const item: QuickReplySnippet = {
      id: `qr-${Date.now()}`,
      shortcut: shortcut.startsWith('/') ? shortcut : `/${shortcut}`,
      label: newLabel.trim(),
      text: newText.trim(),
    };
    onUpdateSettings({
      ...settings,
      quickReplies: [...settings.quickReplies, item],
    });
    setNewShortcut('');
    setNewLabel('');
    setNewText('');
  };

  const removeQuickReply = (id: string) => {
    onUpdateSettings({
      ...settings,
      quickReplies: settings.quickReplies.filter((q) => q.id !== id),
    });
  };

  const tabs: { id: SettingsTab; label: string; short: string; icon: React.ReactNode }[] = [
    { id: 'profile', label: 'Perfil & ID', short: 'Perfil', icon: <User className="w-3.5 h-3.5" /> },
    { id: 'appearance', label: 'Aparência', short: 'Visual', icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'privacy', label: 'Privacidade', short: 'Privado', icon: <Lock className="w-3.5 h-3.5" /> },
    { id: 'chat', label: 'Chat & Atalhos', short: 'Chat', icon: <MessageSquare className="w-3.5 h-3.5" /> },
    { id: 'stickers', label: 'Figurinhas', short: 'Stickers', icon: <Sticker className="w-3.5 h-3.5" /> },
    { id: 'accounts', label: 'Contas & Rede', short: 'Sistema', icon: <Users className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      role="dialog"
      aria-label="Configurações da conta e sistema"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
    >
      <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-xl bg-[var(--card)] border border-[var(--line)] text-[var(--ink)] shadow-xl overflow-hidden">
        {/* Compact OpenBSP Header */}
        <div className="shrink-0 px-4 sm:px-6 py-3.5 border-b border-[var(--line)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar src={avatarUrl} name={name} size="sm" accentColor={accentColor} />
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold leading-tight truncate">
                Ajustes do Sistema
              </h2>
              <p className="text-[11px] text-[var(--mut)] truncate">
                @{currentUser.handle} · ID {currentUser.appId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="w-8 h-8 rounded-lg bg-[var(--card2)] border border-[var(--line)] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mobile Compact 3x2 Segmented Grid */}
        <div className="md:hidden shrink-0 px-3 py-2 grid grid-cols-3 gap-1.5 border-b border-[var(--line)] bg-[var(--card2)]/40">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#008069] dark:bg-[#00a884] text-white'
                  : 'bg-[var(--card)] border border-[var(--line)] text-[var(--mut)] hover:text-[var(--ink)]'
              }`}
            >
              {t.icon}
              <span className="truncate">{t.short}</span>
            </button>
          ))}
        </div>

        {/* Two-Column PC Layout / Single Scroll Area on Mobile */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Desktop Compact Sidebar Rail */}
          <aside className="hidden md:flex flex-col justify-between w-[206px] shrink-0 p-3 border-r border-[var(--line)] bg-[var(--card2)]/40">
            <div className="space-y-1">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`w-full px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2.5 transition-all cursor-pointer text-left ${
                    activeTab === t.id
                      ? 'bg-[#008069] dark:bg-[#00a884] text-white'
                      : 'text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--card)]'
                  }`}
                >
                  {t.icon}
                  <span className="truncate">{t.label}</span>
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-[var(--line)] space-y-2">
              <div className="px-2.5 py-2 rounded-2xl bg-[var(--card)]/70 border border-[var(--line)] text-[11px] space-y-0.5">
                <p className="font-semibold flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      connectionStatus === 'connected' ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                  />
                  <span>{connectionStatus === 'connected' ? 'Online ao vivo' : 'Conectando...'}</span>
                </p>
                <p className="text-[10px] text-[var(--mut)] font-mono">
                  {mediaStats.count} vídeos em cache · {formatMb(mediaStats.totalBytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSignOutToAuthGate();
                }}
                className="w-full px-3 py-2 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair / Trocar</span>
              </button>
            </div>
          </aside>

          {/* Main Tab Content Panel */}
          <div className="flex-1 min-w-0 min-h-0 overflow-y-auto p-3.5 pb-7 sm:p-5 space-y-3.5 scrollbar-thin">
            {activeTab === 'profile' && (
              <form onSubmit={handleSaveProfile} className="space-y-3.5">
                <div className="p-3 rounded-2xl bg-[var(--card2)]/80 border border-[var(--line)] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[var(--mut)]">
                      ID exclusivo no sistema
                    </p>
                    <p className="font-mono text-sm font-bold text-[var(--acc)] truncate">
                      {currentUser.appId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={copyId}
                    className="px-3 py-1.5 rounded-full ios27-glass-btn text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {copiedId ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3.5">
                  <div
                    className="rounded-full p-0.5 shrink-0"
                    style={{ boxShadow: `0 0 0 2px ${accentColor}` }}
                  >
                    <Avatar src={avatarUrl} name={name} size="lg" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-full ios27-glass-btn text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Trocar foto</span>
                    </button>
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={() => setCropSource(avatarUrl)}
                        className="px-3.5 py-2 rounded-full ios27-glass-btn text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Crop className="w-3.5 h-3.5" />
                        <span>Ajustar moldura</span>
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-semibold text-[var(--mut)] mb-1.5">
                    Cor pessoal nos grupos
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {PERSONAL_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setAccentColor(c.hex)}
                        aria-label={`Cor ${c.label}`}
                        title={c.label}
                        className={`w-7 h-7 rounded-full transition-transform cursor-pointer flex items-center justify-center ${
                          accentColor === c.hex
                            ? 'scale-110 ring-2 ring-offset-2 ring-[var(--ink)] ring-offset-[var(--card)]'
                            : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      >
                        {accentColor === c.hex && <Check className="w-3.5 h-3.5 text-white" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="prof-name" className="block text-[11px] font-medium text-[var(--mut)] mb-1">
                      Nome de exibição
                    </label>
                    <input
                      id="prof-name"
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        setIdentityError(null);
                      }}
                      className="w-full min-h-[40px] px-3.5 py-2 rounded-2xl bg-[var(--card2)] border border-[var(--line)] text-sm text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1 gap-1">
                      <label htmlFor="prof-handle" className="block text-[11px] font-medium text-[var(--mut)]">
                        @usuário único
                      </label>
                      <span
                        className={`text-[10px] font-semibold flex items-center gap-1 ${
                          handleIsEditable ? 'text-[var(--acc)]' : 'text-amber-500'
                        }`}
                      >
                        {!handleIsEditable && <Lock className="w-2.5 h-2.5" />}
                        {handleIsEditable ? 'Editável 1x' : 'Bloqueado'}
                      </span>
                    </div>
                    <input
                      id="prof-handle"
                      type="text"
                      value={handle}
                      disabled={!handleIsEditable}
                      onChange={(e) => {
                        setHandle(e.target.value);
                        setIdentityError(null);
                      }}
                      className={`w-full min-h-[40px] px-3.5 py-2 rounded-2xl border text-sm font-mono ${
                        handleIsEditable
                          ? 'bg-[var(--card2)] border-[var(--line)] text-[var(--ink)]'
                          : 'bg-[var(--card2)] border-[var(--line)] text-[var(--mut)] opacity-60 cursor-not-allowed'
                      }`}
                    />
                  </div>
                </div>

                {identityError && (
                  <p className="text-xs font-medium text-rose-500 bg-rose-500/10 border border-rose-500/30 px-3 py-2 rounded-xl">
                    {identityError}
                  </p>
                )}

                <div>
                  <label htmlFor="prof-bio" className="block text-[11px] font-medium text-[var(--mut)] mb-1">
                    Biografia curta
                  </label>
                  <textarea
                    id="prof-bio"
                    rows={2}
                    maxLength={160}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-2xl bg-[var(--card2)] border border-[var(--line)] text-sm text-[var(--ink)]"
                  />
                </div>

                <div className="p-3 rounded-2xl bg-[var(--card2)]/80 border border-[var(--line)] space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-xs font-bold">Visibilidade do Perfil</p>
                    <span className="text-[11px] font-medium text-[var(--mut)]">
                      {isPrivate ? 'Privada — só permitidos' : 'Pública — para todos'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsPrivate(false);
                        onUpdateProfile({ ...currentUser, isPrivate: false });
                      }}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        !isPrivate
                          ? 'pappo-grad text-white border-transparent shadow-sm'
                          : 'bg-[var(--card)] border-[var(--line)] text-[var(--mut)]'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Pública</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsPrivate(true);
                        onUpdateProfile({ ...currentUser, isPrivate: true });
                      }}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        isPrivate
                          ? 'pappo-grad text-white border-transparent shadow-sm'
                          : 'bg-[var(--card)] border-[var(--line)] text-[var(--mut)]'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Privada</span>
                    </button>
                  </div>
                </div>

                <CollapsibleCard
                  title="Modo Conta Verificada"
                  subtitle={
                    isProfileVerified(currentUser)
                      ? 'Selo colorido ativo em todo o app'
                      : `Automático em ${VERIFIED_FOLLOWER_THRESHOLD.toLocaleString('pt-BR')} seguidores`
                  }
                  badge={currentUser.isVerified ? 'Ativo' : 'Opcional'}
                  defaultOpen={isProfileVerified(currentUser)}
                  icon={
                    <VerifiedBadge
                      profile={{
                        ...currentUser,
                        isVerified: true,
                        verifiedPalette: currentUser.verifiedPalette || 'aurora',
                      }}
                      size="xs"
                    />
                  }
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs text-[var(--mut)]">
                      Personalize o estilo do seu selo verificado
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProfile({
                          ...currentUser,
                          isVerified: !currentUser.isVerified,
                          verifiedPalette: currentUser.verifiedPalette || 'aurora',
                        })
                      }
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                        isProfileVerified(currentUser)
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : 'pappo-grad text-white'
                      }`}
                    >
                      {currentUser.isVerified ? 'Desativar' : 'Ativar Verificado'}
                    </button>
                  </div>
                  {isProfileVerified(currentUser) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          ['aurora', 'Aurora'],
                          ['gold', 'Ouro'],
                          ['prism', 'Prisma'],
                          ['ocean', 'Oceano'],
                        ] as [VerifiedPalette, string][]
                      ).map(([pal, label]) => (
                        <button
                          key={pal}
                          type="button"
                          onClick={() =>
                            onUpdateProfile({
                              ...currentUser,
                              isVerified: true,
                              verifiedPalette: pal,
                            })
                          }
                          className={`px-3 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1.5 border cursor-pointer ${
                            (currentUser.verifiedPalette || 'aurora') === pal
                              ? 'border-[var(--acc)] bg-[var(--card)]'
                              : 'border-[var(--line)] bg-[var(--card)]/50 text-[var(--mut)]'
                          }`}
                        >
                          <VerifiedBadge
                            profile={{ ...currentUser, isVerified: true, verifiedPalette: pal }}
                            size="xs"
                          />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </CollapsibleCard>

                <div className="flex items-center justify-end gap-3 pt-1">
                  {savedNotice && (
                    <span className="text-xs font-semibold text-emerald-500 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      Identidade salva
                    </span>
                  )}
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-full pappo-grad text-white text-xs font-semibold cursor-pointer shadow-md"
                  >
                    Salvar identidade
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'appearance' && (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold text-[var(--mut)] mb-2">Tema do aplicativo</p>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-full bg-[var(--card2)] border border-[var(--line)]">
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, theme: 'auto' })}
                      className={`min-h-[38px] px-2 py-1.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        settings.theme === 'auto'
                          ? 'pappo-grad text-white shadow-sm'
                          : 'text-[var(--mut)]'
                      }`}
                    >
                      <Monitor className="w-3.5 h-3.5" />
                      <span>Auto</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, theme: 'dark' })}
                      className={`min-h-[38px] px-2 py-1.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        settings.theme === 'dark'
                          ? 'pappo-grad text-white shadow-sm'
                          : 'text-[var(--mut)]'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      <span>Escuro</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, theme: 'light' })}
                      className={`min-h-[38px] px-2 py-1.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        settings.theme === 'light'
                          ? 'pappo-grad text-white shadow-sm'
                          : 'text-[var(--mut)]'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>Claro</span>
                    </button>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-[var(--mut)] mb-2">Cor de destaque do sistema</p>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {ACCENT_PRESETS.map((preset) => {
                      const active = (settings.accentPreset || 'violet') === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onUpdateSettings({ ...settings, accentPreset: preset.id })}
                          className={`p-2 rounded-2xl border flex flex-col items-center gap-1.5 cursor-pointer transition-all ${
                            active
                              ? 'border-[var(--acc)] bg-[var(--card2)] ring-2 ring-[var(--acc)]/30'
                              : 'border-[var(--line)] bg-[var(--card2)]/60 hover:border-[var(--mut)]'
                          }`}
                        >
                          <span
                            className="w-6 h-6 rounded-full flex items-center justify-center shadow"
                            style={{ background: `linear-gradient(135deg, ${preset.acc}, ${preset.acc2})` }}
                          >
                            {active && <Check className="w-3 h-3 text-white" />}
                          </span>
                          <span className="text-[11px] font-semibold">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[var(--mut)] mb-1.5">Tela inicial</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          ['chat', 'Conversas'],
                          ['feed', 'Buscar'],
                          ['profile', 'Perfil'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onUpdateSettings({ ...settings, startView: id })}
                          className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                            (settings.startView || 'chat') === id
                              ? 'bg-[#008069] dark:bg-[#00a884] text-white'
                              : 'bg-[var(--card2)] border border-[var(--line)] text-[var(--mut)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-[var(--mut)] mb-1.5">Escala de texto</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          ['compact', 'Compacta'],
                          ['standard', 'Padrão'],
                          ['comfortable', 'Maior'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onUpdateSettings({ ...settings, fontScale: id })}
                          className={`py-2 rounded-full text-xs font-semibold cursor-pointer ${
                            settings.fontScale === id
                              ? 'pappo-grad text-white shadow-sm'
                              : 'bg-[var(--card2)] border border-[var(--line)] text-[var(--mut)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-[var(--mut)] mb-1.5">Acabamento da Interface</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, glassIntensity: 'liquid' })}
                      className={`py-2.5 rounded-full text-xs font-semibold cursor-pointer ${
                        settings.glassIntensity === 'liquid'
                          ? 'pappo-grad text-white shadow-sm'
                          : 'bg-[var(--card2)] border border-[var(--line)] text-[var(--mut)]'
                      }`}
                    >
                      Vidro Líquido
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, glassIntensity: 'subtle' })}
                      className={`py-2.5 rounded-full text-xs font-semibold cursor-pointer ${
                        settings.glassIntensity === 'subtle'
                          ? 'pappo-grad text-white shadow-sm'
                          : 'bg-[var(--card2)] border border-[var(--line)] text-[var(--mut)]'
                      }`}
                    >
                      Fosco Sólido
                    </button>
                  </div>
                </div>

                <label className="flex items-center justify-between p-3.5 rounded-2xl bg-[var(--card2)]/80 border border-[var(--line)] text-xs font-medium cursor-pointer">
                  <span>Mensagens compactas no chat</span>
                  <input
                    type="checkbox"
                    checked={settings.compactMessages}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, compactMessages: e.target.checked })
                    }
                    className="w-4 h-4 accent-[var(--acc)]"
                  />
                </label>
              </div>
            )}

            {activeTab === 'privacy' && (
              <div className="space-y-3">
                <div className="space-y-2">
                  <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--card2)]/80 border border-[var(--line)] text-xs font-medium cursor-pointer">
                    <span>Perfil privado (aprovar seguidores)</span>
                    <input
                      type="checkbox"
                      checked={isPrivate}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setIsPrivate(next);
                        onUpdateProfile({ ...currentUser, isPrivate: next });
                      }}
                      className="w-4 h-4 accent-[var(--acc)]"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--card2)]/80 border border-[var(--line)] text-xs font-medium cursor-pointer">
                    <span>Mostrar indicador de digitação</span>
                    <input
                      type="checkbox"
                      checked={settings.showTypingStatus}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, showTypingStatus: e.target.checked })
                      }
                      className="w-4 h-4 accent-[var(--acc)]"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--card2)]/80 border border-[var(--line)] text-xs font-medium cursor-pointer">
                    <span>Confirmações de leitura</span>
                    <input
                      type="checkbox"
                      checked={settings.showReadReceipts}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, showReadReceipts: e.target.checked })
                      }
                      className="w-4 h-4 accent-[var(--acc)]"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--card2)]/80 border border-[var(--line)] text-xs font-medium cursor-pointer">
                    <span>Revelar Tinta Invisível automaticamente</span>
                    <input
                      type="checkbox"
                      checked={settings.autoRevealInvisibleInk}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          autoRevealInvisibleInk: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-[var(--acc)]"
                    />
                  </label>
                </div>

                <div className="p-3 rounded-2xl bg-[var(--card2)]/80 border border-[var(--line)] space-y-2">
                  <p className="text-xs font-medium">Quem pode iniciar conversa privada (1-a-1)</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ ...settings, allowPrivateMessagesFrom: 'everyone' })
                      }
                      className={`py-2 rounded-full text-xs font-semibold cursor-pointer ${
                        settings.allowPrivateMessagesFrom === 'everyone'
                          ? 'pappo-grad text-white'
                          : 'bg-[var(--card)] border border-[var(--line)] text-[var(--mut)]'
                      }`}
                    >
                      Membros do grupo
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ ...settings, allowPrivateMessagesFrom: 'followers' })
                      }
                      className={`py-2 rounded-full text-xs font-semibold cursor-pointer ${
                        settings.allowPrivateMessagesFrom === 'followers'
                          ? 'pappo-grad text-white'
                          : 'bg-[var(--card)] border border-[var(--line)] text-[var(--mut)]'
                      }`}
                    >
                      Apenas seguidores
                    </button>
                  </div>
                </div>

                {onToggleNotifyUser && (
                  <CollapsibleCard
                    title="Notificações por Perfil"
                    subtitle="Silencie ou libere avisos por usuário"
                    badge={`${Object.values(profiles).filter((p) => p.id !== currentUser.id).length}`}
                    icon={<Bell className="w-3.5 h-3.5 text-[var(--acc)]" />}
                  >
                    {Object.values(profiles).filter((p) => p.id !== currentUser.id).length === 0 ? (
                      <p className="text-xs text-[var(--mut)]">
                        Quando outros perfis interagirem com você, controle os avisos aqui.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto scrollbar-thin">
                        {Object.values(profiles)
                          .filter((p) => p.id !== currentUser.id)
                          .map((prof) => {
                            const isMuted = mutedNotificationUserIds.includes(prof.id);
                            return (
                              <div
                                key={prof.id}
                                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--card)] border border-[var(--line)]"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Avatar src={prof.avatarUrl} name={prof.name} size="xs" />
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold truncate flex items-center gap-1">
                                      <span className="truncate">{prof.name}</span>
                                      <VerifiedBadge profile={prof} size="xs" />
                                    </p>
                                    <p className="text-[10px] text-[var(--mut)] truncate">
                                      @{prof.handle}
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onToggleNotifyUser(prof.id)}
                                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                                    isMuted
                                      ? 'bg-[var(--card2)] border border-[var(--line)] text-[var(--mut)]'
                                      : 'bg-[var(--acc)]/15 text-[var(--acc)]'
                                  }`}
                                >
                                  {isMuted ? (
                                    <>
                                      <BellOff className="w-3 h-3" />
                                      <span>Silenciado</span>
                                    </>
                                  ) : (
                                    <>
                                      <Bell className="w-3 h-3" />
                                      <span>Ativo</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </CollapsibleCard>
                )}

                <CollapsibleCard
                  title="Usuários Bloqueados"
                  subtitle="Gerenciar bloqueios de mensagens e perfis"
                  badge={`${blockedUsers.length}`}
                  icon={<Ban className="w-3.5 h-3.5 text-rose-500" />}
                >
                  {blockedUsers.length === 0 ? (
                    <p className="text-xs text-[var(--mut)]">
                      Nenhum usuário bloqueado no momento.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {blockedUsers.map((bu) => (
                        <div
                          key={bu.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--card)] border border-[var(--line)]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Avatar src={bu.avatarUrl} name={bu.name} size="xs" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{bu.name}</p>
                              <p className="text-[10px] text-[var(--mut)] truncate">@{bu.handle}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleBlockUser(bu.id)}
                            className="px-3 py-1 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-500 text-xs font-semibold cursor-pointer shrink-0"
                          >
                            Desbloquear
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </CollapsibleCard>
              </div>
            )}

            {activeTab === 'chat' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--card2)]/80 border border-[var(--line)] text-xs font-medium cursor-pointer">
                    <span>Sons sutis de mensagens</span>
                    <input
                      type="checkbox"
                      checked={settings.soundEnabled}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, soundEnabled: e.target.checked })
                      }
                      className="w-4 h-4 accent-[var(--acc)]"
                    />
                  </label>
                  <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--card2)]/80 border border-[var(--line)] text-xs font-medium cursor-pointer">
                    <span>Não perturbe (DND)</span>
                    <input
                      type="checkbox"
                      checked={settings.dndMode}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, dndMode: e.target.checked })
                      }
                      className="w-4 h-4 accent-[var(--acc)]"
                    />
                  </label>
                </div>

                <div className="p-3.5 rounded-2xl bg-[var(--card2)]/75 border border-[var(--line)] space-y-3">
                  <div>
                    <h3 className="text-xs font-bold">Respostas rápidas (digite / no chat)</h3>
                    <p className="text-[11px] text-[var(--mut)]">
                      Digite <span className="font-mono text-[var(--acc)]">/</span> no campo de mensagem para inserir com 1 toque.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    {settings.quickReplies.map((qr) => (
                      <div
                        key={qr.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--card)] border border-[var(--line)] text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-[var(--acc)] mr-1.5">
                            {qr.shortcut}
                          </span>
                          <span className="font-semibold mr-1.5">{qr.label}:</span>
                          <span className="text-[var(--mut)] break-words">{qr.text}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeQuickReply(qr.id)}
                          aria-label={`Remover atalho ${qr.label}`}
                          className="p-1 text-[var(--mut)] hover:text-rose-500 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={newShortcut}
                      onChange={(e) => setNewShortcut(e.target.value)}
                      placeholder="/atalho"
                      className="sm:col-span-3 px-3 py-2 rounded-full bg-[var(--card)] border border-[var(--line)] text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      placeholder="Título"
                      className="sm:col-span-3 px-3 py-2 rounded-full bg-[var(--card)] border border-[var(--line)] text-xs"
                    />
                    <input
                      type="text"
                      value={newText}
                      onChange={(e) => setNewText(e.target.value)}
                      placeholder="Texto rápido..."
                      className="sm:col-span-4 px-3 py-2 rounded-full bg-[var(--card)] border border-[var(--line)] text-xs"
                    />
                    <button
                      type="button"
                      onClick={addQuickReply}
                      className="sm:col-span-2 px-3 py-2 rounded-full pappo-grad text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Criar</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'stickers' && (
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--card2)]/80 border border-[var(--line)]">
                  <div>
                    <h3 className="text-xs font-bold flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[var(--acc)]" />
                      <span>Minhas Figurinhas ({stickers.length})</span>
                    </h3>
                    <p className="text-[11px] text-[var(--mut)]">
                      Crie figurinhas a partir de imagens para usar nos chats.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowStickerMaker(true)}
                    className="px-4 py-2 rounded-full pappo-grad text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nova figurinha</span>
                  </button>
                </div>

                {stickers.length === 0 ? (
                  <div className="py-10 text-center space-y-2 rounded-2xl bg-[var(--card2)]/60 border border-dashed border-[var(--line)]">
                    <Sticker className="w-8 h-8 mx-auto text-[var(--mut)]" />
                    <p className="text-xs font-medium text-[var(--mut)]">
                      Você ainda não criou figurinhas personalizadas.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {stickers.map((stk) => (
                      <div
                        key={stk.id}
                        className="relative group rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-2 flex flex-col items-center gap-1"
                      >
                        <img
                          src={stk.dataUrl}
                          alt={stk.name}
                          className="w-16 h-16 object-contain"
                        />
                        <p className="text-[11px] font-medium truncate w-full text-center">
                          {stk.name}
                        </p>
                        <button
                          type="button"
                          onClick={() => onDeleteSticker(stk.id)}
                          aria-label={`Excluir figurinha ${stk.name}`}
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600/90 text-white flex items-center justify-center shadow-sm cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'accounts' && (
              <div className="space-y-3">
                {/* Permanent Video & Local Media Cache Status Card */}
                <div className="p-3.5 rounded-2xl bg-[var(--card2)]/85 border border-[var(--line)] space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <span className="w-8 h-8 rounded-xl pappo-grad text-white flex items-center justify-center shrink-0">
                        <Video className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold">Armazenamento Permanente de Vídeos</p>
                        <p className="text-[11px] text-[var(--mut)]">
                          Vídeos salvos no servidor e espelhados no dispositivo até você excluir
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 text-[10px] font-bold shrink-0">
                      Ativo
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <span className="font-mono text-[11px] text-[var(--mut)]">
                      {mediaStats.count} arquivo(s) protegidos · {formatMb(mediaStats.totalBytes)}
                    </span>
                    {mediaStats.count > 0 && (
                      confirmClearMedia ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await clearMediaBlobs();
                              setMediaStats({ count: 0, totalBytes: 0 });
                              setConfirmClearMedia(false);
                            }}
                            className="px-3 py-1 rounded-full bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Confirmar limpeza
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearMedia(false)}
                            className="px-2.5 py-1 rounded-full bg-[var(--card)] border border-[var(--line)] text-[11px] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmClearMedia(true)}
                          className="px-3 py-1 rounded-full bg-[var(--card)] border border-[var(--line)] hover:text-rose-500 text-[11px] font-semibold cursor-pointer"
                        >
                          Limpar cópia offline
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Multi-Account Device Vault */}
                <CollapsibleCard
                  title="Contas neste dispositivo"
                  subtitle="Alterne ou crie perfis locais rápidos"
                  badge={`${vaultAccounts.length}/${MAX_ACCOUNTS_PER_DEVICE}`}
                  defaultOpen
                  icon={<Users className="w-3.5 h-3.5 text-[var(--acc)]" />}
                >
                  <div className="space-y-2">
                    {vaultAccounts.map((acc) => {
                      const isActive = acc.id === currentUser.id;
                      const confirmingDel = confirmDeleteAccountId === acc.id;
                      return (
                        <div
                          key={acc.id}
                          className={`p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                            isActive
                              ? 'bg-[var(--acc)]/10 border-[var(--acc)]/40'
                              : 'bg-[var(--card)] border-[var(--line)]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Avatar src={acc.avatarUrl} name={acc.name} size="sm" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate flex items-center gap-1.5">
                                <span>{acc.name}</span>
                                {isActive && (
                                  <span className="px-1.5 py-0.5 rounded-full pappo-grad text-white text-[9px]">
                                    Ativa
                                  </span>
                                )}
                              </p>
                              <p className="text-[10px] text-[var(--mut)] truncate font-mono">
                                @{acc.handle} · {acc.appId}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {!isActive && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSwitchAccount(acc.id);
                                  onClose();
                                }}
                                className="px-3 py-1 rounded-full pappo-grad text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Entrar
                              </button>
                            )}
                            {confirmingDel ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteAccount(acc.id);
                                    setConfirmDeleteAccountId(null);
                                  }}
                                  className="px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAccountId(null)}
                                  className="px-2 py-1 rounded-full bg-[var(--card2)] text-[11px] cursor-pointer"
                                >
                                  Não
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAccountId(acc.id)}
                                aria-label={`Apagar conta ${acc.name}`}
                                className="px-2.5 py-1 rounded-full bg-[var(--card2)] border border-[var(--line)] hover:text-rose-500 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Remover</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {canAddAccount ? (
                    <form
                      onSubmit={handleCreateNewAccount}
                      className="p-3 rounded-xl bg-[var(--card)] border border-[var(--line)] space-y-2.5"
                    >
                      <p className="text-[11px] font-semibold flex items-center gap-1.5">
                        <UserPlus className="w-3.5 h-3.5 text-[var(--acc)]" />
                        <span>Criar novo perfil local</span>
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={newAccName}
                          onChange={(e) => {
                            setNewAccName(e.target.value);
                            setAccountError(null);
                          }}
                          placeholder="Nome (ex: Lucas Lima)"
                          className="px-3 py-2 rounded-full bg-[var(--card2)] border border-[var(--line)] text-xs"
                        />
                        <input
                          type="text"
                          value={newAccHandle}
                          onChange={(e) => {
                            setNewAccHandle(e.target.value);
                            setAccountError(null);
                          }}
                          placeholder="@usuário (ex: lucaslima)"
                          className="px-3 py-2 rounded-full bg-[var(--card2)] border border-[var(--line)] text-xs font-mono"
                        />
                      </div>
                      {accountError && (
                        <p className="text-xs text-rose-500 font-medium">{accountError}</p>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          className="px-4 py-1.5 rounded-full pappo-grad text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Criar e entrar</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className="text-xs text-amber-500 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>Limite de {MAX_ACCOUNTS_PER_DEVICE} contas atingido.</span>
                    </p>
                  )}
                </CollapsibleCard>

                {/* Password Change Accordion */}
                {onChangePassword && (
                  <CollapsibleCard
                    title="Segurança & Alterar Senha"
                    subtitle="Atualize sua senha de acesso ao servidor"
                    icon={<KeyRound className="w-3.5 h-3.5 text-[var(--acc)]" />}
                  >
                    <form onSubmit={handlePasswordSubmit} className="space-y-2.5">
                      {newPwd && (
                        <p
                          className={`text-[11px] font-semibold ${
                            newPwdStrength.ok ? 'text-emerald-500' : 'text-amber-500'
                          }`}
                        >
                          Força da senha: {newPwdStrength.label}
                        </p>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="password"
                          value={currentPwd}
                          onChange={(e) => setCurrentPwd(e.target.value)}
                          placeholder="Senha atual"
                          className="px-3.5 py-2 rounded-full bg-[var(--card)] border border-[var(--line)] text-xs"
                        />
                        <input
                          type="password"
                          value={newPwd}
                          onChange={(e) => setNewPwd(e.target.value)}
                          placeholder="Nova senha forte"
                          className="px-3.5 py-2 rounded-full bg-[var(--card)] border border-[var(--line)] text-xs"
                        />
                      </div>
                      {pwdStatus && (
                        <p
                          className={`text-xs font-medium ${
                            pwdStatus.ok ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {pwdStatus.msg}
                        </p>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={pwdSaving}
                          className="px-4 py-1.5 rounded-full pappo-grad text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {pwdSaving ? 'Atualizando...' : 'Atualizar senha'}
                        </button>
                      </div>
                    </form>
                  </CollapsibleCard>
                )}

                {/* Neural Mesh & Device Permissions Accordion */}
                <CollapsibleCard
                  title="Rede Neural, PWA & Permissões"
                  subtitle={
                    connectionStatus === 'connected'
                      ? `Conectado${typeof latencyMs === 'number' ? ` · ${latencyMs} ms` : ''}`
                      : 'Reconectando...'
                  }
                  badge={`${globalPeers.length || 1} nó(s)`}
                  icon={<Wifi className="w-3.5 h-3.5 text-emerald-500" />}
                >
                  {(() => {
                    const activeMode: NeuralOptimizationMode =
                      settings.neuralOptimizationMode || 'auto-neural';
                    const computedPlan =
                      neuralPlan ||
                      planNeuralMeshTopology(globalPeers, globalHostPeerId ?? null, activeMode);
                    return (
                      <div className="p-3 rounded-xl bg-[var(--card)] border border-[var(--line)] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Cpu className="w-4 h-4 text-[var(--acc)]" />
                            <div>
                              <p className="text-xs font-bold">Sistema Neural P2P</p>
                              <p className="text-[10px] text-[var(--mut)]">{computedPlan.summaryLabel}</p>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-[10px] font-bold">
                            Saúde {computedPlan.networkHealthScore}/100
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              ['auto-neural', 'Auto'],
                              ['max-speed', 'Velocidade'],
                              ['eco-battery', 'Economia'],
                            ] as [NeuralOptimizationMode, string][]
                          ).map(([mId, mLabel]) => (
                            <button
                              key={mId}
                              type="button"
                              onClick={() =>
                                onUpdateSettings({ ...settings, neuralOptimizationMode: mId })
                              }
                              className={`py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                                activeMode === mId
                                  ? 'pappo-grad text-white border-transparent'
                                  : 'bg-[var(--card2)] border-[var(--line)] text-[var(--mut)]'
                              }`}
                            >
                              {mLabel}
                            </button>
                          ))}
                        </div>

                        {computedPlan.rankedNodes.length > 0 && (
                          <div className="space-y-1">
                            {computedPlan.rankedNodes.slice(0, 4).map((node) => (
                              <div
                                key={node.peerId}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--card2)] text-[11px]"
                              >
                                <span className="truncate font-medium">
                                  {node.name} · {node.predictedLatencyMs}ms
                                </span>
                                <span className="font-mono text-[10px] font-bold text-[var(--acc)] shrink-0">
                                  {node.role === 'primary-host'
                                    ? 'Anfitrião'
                                    : node.role === 'warm-standby'
                                    ? 'Reserva'
                                    : 'Nó'}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {onRunNeuralOptimization && (
                          <button
                            type="button"
                            onClick={onRunNeuralOptimization}
                            className="w-full py-2 rounded-xl bg-[var(--card2)] border border-[var(--line)] hover:border-[var(--acc)] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Zap className="w-3.5 h-3.5 text-[var(--acc)]" />
                            <span>
                              Otimizar pré-carregamento
                              {neuralStoragePlan && neuralStoragePlan.estimatedSavedItems > 0
                                ? ` (${neuralStoragePlan.estimatedSavedItems})`
                                : ''}
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })()}

                  {hostMigrationLog.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-[var(--card)] border border-[var(--line)] space-y-1">
                      <p className="text-[10px] font-semibold text-[var(--mut)]">
                        Eventos de anfitrião recentes
                      </p>
                      {hostMigrationLog.slice(0, 2).map((entry) => (
                        <div key={entry.id} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate">{entry.text}</span>
                          <span className="font-mono text-[10px] text-[var(--mut)] shrink-0">
                            {new Date(entry.timestamp).toLocaleTimeString('pt-BR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <PWAInstallButton alwaysShowGuideFallback />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={requestMediaPermissions}
                      className="p-2.5 rounded-xl bg-[var(--card)] border border-[var(--line)] hover:border-[var(--acc)] text-left space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 text-[var(--acc)]">
                          <Camera className="w-3.5 h-3.5" />
                          <Mic className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-[10px] font-semibold text-[var(--mut)]">
                          {mediaPermState === 'granted'
                            ? 'Liberado'
                            : mediaPermState === 'denied'
                            ? 'Bloqueado'
                            : 'Testar'}
                        </span>
                      </div>
                      <p className="text-[11px] font-medium">Câmera e Mic</p>
                    </button>

                    <button
                      type="button"
                      onClick={requestNotifPermission}
                      className="p-2.5 rounded-xl bg-[var(--card)] border border-[var(--line)] hover:border-[var(--acc)] text-left space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <ShieldCheck className="w-3.5 h-3.5 text-[var(--acc)]" />
                        <span className="text-[10px] font-semibold text-[var(--mut)]">
                          {notifPermState === 'granted'
                            ? 'Ativas'
                            : notifPermState === 'denied'
                            ? 'Bloqueadas'
                            : 'Permitir'}
                        </span>
                      </div>
                      <p className="text-[11px] font-medium">Notificações</p>
                    </button>

                    <button
                      type="button"
                      onClick={requestPersistentStorage}
                      className="p-2.5 rounded-xl bg-[var(--card)] border border-[var(--line)] hover:border-[var(--acc)] text-left space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <Database className="w-3.5 h-3.5 text-[var(--acc)]" />
                        <span className="text-[10px] font-semibold text-[var(--mut)]">
                          {persistPermState === 'granted' ? 'Persistente' : 'Ativar'}
                        </span>
                      </div>
                      <p className="text-[11px] font-medium">Armazenamento</p>
                    </button>
                  </div>
                </CollapsibleCard>

                {/* Backup & Account Removal Accordion */}
                <CollapsibleCard
                  title="Backup JSON, Sair & Conta"
                  subtitle="Exportar, restaurar ou encerrar acesso"
                  icon={<Radio className="w-3.5 h-3.5 text-[var(--mut)]" />}
                >
                  {backupNotice && (
                    <p className="text-xs font-medium text-[var(--acc)]">{backupNotice}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSignOutToAuthGate();
                      }}
                      className="px-3.5 py-2 rounded-full bg-[var(--acc)]/15 text-[var(--acc)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sair / Trocar conta</span>
                    </button>
                    <button
                      type="button"
                      onClick={onExportBackup}
                      className="px-3.5 py-2 rounded-full bg-[var(--card)] border border-[var(--line)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Exportar JSON</span>
                    </button>
                    {onImportBackup && (
                      <>
                        <input
                          ref={importBackupRef}
                          type="file"
                          accept=".json,application/json"
                          onChange={handleImportJsonFile}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => importBackupRef.current?.click()}
                          className="px-3.5 py-2 rounded-full bg-[var(--card)] border border-[var(--line)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Importar JSON</span>
                        </button>
                      </>
                    )}
                    {confirmReset ? (
                      <button
                        type="button"
                        onClick={() => {
                          onResetLocalData();
                          setConfirmReset(false);
                        }}
                        className="px-3.5 py-2 rounded-full bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Confirmar limpeza
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="px-3.5 py-2 rounded-full bg-[var(--card)] border border-[var(--line)] hover:text-rose-500 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Limpar dispositivo</span>
                      </button>
                    )}
                  </div>

                  {onDeleteServerAccount && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-rose-500">Excluir conta do servidor</p>
                        <p className="text-[10px] text-[var(--mut)]">
                          Remove definitivamente @{currentUser.handle} e suas publicações.
                        </p>
                      </div>
                      {confirmServerDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={serverDeleteBusy}
                            onClick={async () => {
                              setServerDeleteBusy(true);
                              try {
                                await onDeleteServerAccount();
                              } finally {
                                setServerDeleteBusy(false);
                                setConfirmServerDelete(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-full bg-rose-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {serverDeleteBusy ? 'Excluindo...' : 'Confirmar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmServerDelete(false)}
                            className="px-2.5 py-1.5 rounded-full bg-[var(--card)] border border-[var(--line)] text-[11px] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmServerDelete(true)}
                          className="px-3 py-1.5 rounded-full bg-rose-600/20 hover:bg-rose-600 hover:text-white text-rose-500 text-xs font-semibold cursor-pointer transition-colors"
                        >
                          Apagar conta
                        </button>
                      )}
                    </div>
                  )}
                </CollapsibleCard>
              </div>
            )}
          </div>
        </div>
      </div>

      {cropSource && (
        <AvatarCropperModal
          imageSrc={cropSource}
          onCancel={() => setCropSource(null)}
          onApply={(cropped) => {
            setAvatarUrl(cropped);
            setCropSource(null);
            onUpdateProfile({
              ...currentUser,
              avatarUrl: cropped,
            });
          }}
        />
      )}

      {showStickerMaker && (
        <StickerMakerModal
          ownerId={currentUser.id}
          onClose={() => setShowStickerMaker(false)}
          onSaveSticker={(stk) => {
            onCreateSticker(stk);
            setShowStickerMaker(false);
          }}
        />
      )}
    </div>
  );
};

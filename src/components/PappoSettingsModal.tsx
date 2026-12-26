import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlignLeft,
  ArrowDownToLine,
  Bell,
  BellRing,
  Check,
  CheckCheck,
  CircleUserRound,
  Clock,
  Contrast,
  Copy,
  CornerDownLeft,
  Database,
  Eye,
  EyeOff,
  Hash,
  Layers,
  ListOrdered,
  LogOut,
  MessageCircle,
  Monitor,
  MoreHorizontal,
  Palette,
  PanelLeftClose,
  Play,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sticker,
  Terminal,
  Trash2,
  Type,
  UserPlus,
  Users,
  Volume2,
  Wifi,
  WrapText,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { StickerItem, UserProfile } from '../types/app';
import {
  PAPPO_ACCENTS,
  PAPPO_DEFAULT_SETTINGS,
  PAPPO_THEMES,
  analyzeTextContent,
  convertUnitValue,
  generateSecureToken,
  playPappoChime,
  safeEvaluateExpression,
  type PappoLayoutMode,
  type PappoSnippet,
  type PappoUiSettings,
  type PappoUnitConversion,
} from '../utils/pappoTools';
import {
  MAX_ACCOUNTS_PER_DEVICE,
  validateStrongPassword,
  validateUniqueIdentity,
} from '../utils/meshProtocol';
import {
  formatRouteBadgeShort,
  validateManualLanEndpoint,
  type NetworkDiagnostics,
} from '../utils/routeOptimizer';
import type { AuthRecoveredPayload } from './AccessGate';
import { Avatar } from './Avatar';
import { StickerMakerModal } from './StickerMakerModal';
import {
  getDevicePushState,
  sendTestDeviceNotification,
  subscribeDevicePush,
  unsubscribeDevicePush,
  type DevicePushStatus,
} from '../services/pushClient';

export type PappoSettingsTab =
  | 'appearance'
  | 'accounts'
  | 'connection'
  | 'messaging'
  | 'code'
  | 'tools'
  | 'privacy'
  | 'sound'
  | 'data'
  | 'about';

export type PappoToolTab = 'snippets' | 'calc' | 'analyzer' | 'gen' | 'conv' | 'notes';

interface PappoSettingsModalProps {
  uiSettings: PappoUiSettings;
  snippets: PappoSnippet[];
  scratchNote: string;
  draftText?: string;
  totalChats: number;
  totalMessages: number;
  customWallpapersCount: number;
  blockedUsers: UserProfile[];
  stickers: StickerItem[];
  currentUser: UserProfile;
  vaultProfiles?: UserProfile[];
  allProfiles?: Record<string, UserProfile>;
  networkDiagnostics?: NetworkDiagnostics | null;
  initialTab?: PappoSettingsTab;
  initialToolTab?: PappoToolTab;
  effectiveLayoutMode?: 'desktop' | 'mobile';
  onClose: () => void;
  onUpdateUiSettings: (patch: Partial<PappoUiSettings>) => void;
  onResetAppearance: () => void;
  onUpdateSnippets: (snippets: PappoSnippet[]) => void;
  onUpdateScratchNote: (note: string) => void;
  onInsertIntoComposer: (text: string) => void;
  onToggleBlockUser: (userId: string) => void;
  onCreateSticker: (sticker: StickerItem) => void;
  onDeleteSticker: (id: string) => void;
  onSelectDeviceAccount?: (userId: string) => void;
  onRemoveDeviceAccount?: (userId: string) => void;
  onAddAccountSuccess?: (payload: AuthRecoveredPayload) => void;
  onOpenProfileEditor?: () => void;
  onOptimizeNetwork?: () => Promise<NetworkDiagnostics | null>;
  onRefreshNetworkDiagnostics?: () => Promise<NetworkDiagnostics | null>;
  onExportBackup: () => void;
  onImportBackup: (parsed: unknown) => void;
  onResetLocalData: () => void;
  onSignOut: () => void;
  onNotify?: (msg: string) => void;
  authToken?: string | null;
}

const SwitchPill: React.FC<{ active: boolean }> = ({ active }) => (
  <span
    className={`w-9 h-5 rounded-full p-0.5 flex items-center shrink-0 transition-all ${
      active ? 'bg-primary justify-end' : 'bg-muted-foreground/30 justify-start'
    }`}
  >
    <span className="w-4 h-4 rounded-full bg-card shadow-sm" />
  </span>
);

const ToggleRow: React.FC<{
  active: boolean;
  icon: React.ReactNode;
  title: string;
  desc: string;
  onToggle: () => void;
}> = ({ active, icon, title, desc, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-accent/40 text-left transition-colors cursor-pointer"
  >
    <div className="flex items-center gap-3 min-w-0">
      <span className="h-8 w-8 rounded-xl bg-secondary flex items-center justify-center text-muted-foreground shrink-0">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[13px] font-medium leading-tight text-foreground">{title}</p>
        <p className="text-[11px] text-muted-foreground truncate mt-0.5">{desc}</p>
      </div>
    </div>
    <SwitchPill active={active} />
  </button>
);

export const PappoSettingsModal: React.FC<PappoSettingsModalProps> = ({
  uiSettings,
  snippets,
  scratchNote,
  draftText = '',
  totalChats,
  totalMessages,
  customWallpapersCount,
  blockedUsers,
  stickers,
  currentUser,
  vaultProfiles = [],
  allProfiles = {},
  networkDiagnostics: initialDiagnostics = null,
  initialTab = 'appearance',
  initialToolTab = 'snippets',
  effectiveLayoutMode = 'desktop',
  onClose,
  onUpdateUiSettings,
  onResetAppearance,
  onUpdateSnippets,
  onUpdateScratchNote,
  onInsertIntoComposer,
  onToggleBlockUser,
  onCreateSticker,
  onDeleteSticker,
  onSelectDeviceAccount,
  onRemoveDeviceAccount,
  onAddAccountSuccess,
  onOpenProfileEditor,
  onOptimizeNetwork,
  onRefreshNetworkDiagnostics,
  onExportBackup,
  onImportBackup,
  onResetLocalData,
  onSignOut,
  onNotify,
  authToken = null,
}) => {
  const isMobileSheet = effectiveLayoutMode === 'mobile';
  const [pushStatus, setPushStatus] = useState<DevicePushStatus>('default');
  const [pushBusy, setPushBusy] = useState(false);
  const [tab, setTab] = useState<PappoSettingsTab>(initialTab);
  const [toolTab, setToolTab] = useState<PappoToolTab>(initialToolTab);
  const [newSnLabel, setNewSnLabel] = useState('');
  const [newSnText, setNewSnText] = useState('');
  const [calcExpr, setCalcExpr] = useState('');
  const [genValue, setGenValue] = useState('Clique em gerar');
  const [convType, setConvType] = useState<PappoUnitConversion>('pxrem');
  const [convValue, setConvValue] = useState('16');
  const [confirmResetData, setConfirmResetData] = useState(false);
  const [showStickerMaker, setShowStickerMaker] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  // Saved accounts manager state (up to 5 accounts)
  const [showAddAccountForm, setShowAddAccountForm] = useState(false);
  const [addAccMode, setAddAccMode] = useState<'login' | 'register'>('login');
  const [addAccName, setAddAccName] = useState('');
  const [addAccHandle, setAddAccHandle] = useState('');
  const [addAccPassword, setAddAccPassword] = useState('');
  const [addAccShowPwd, setAddAccShowPwd] = useState(false);
  const [addAccBusy, setAddAccBusy] = useState(false);
  const [addAccError, setAddAccError] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  // Live network / Wi-Fi IP state
  const [diag, setDiag] = useState<NetworkDiagnostics | null>(initialDiagnostics);
  const [probingNet, setProbingNet] = useState(false);
  const [lanInfo, setLanInfo] = useState<Array<{ interfaceName: string; ip: string; url: string }>>([]);
  const [lanDraft, setLanDraft] = useState(uiSettings.manualLanHost || '');
  const [lanMsg, setLanMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const calcResult = useMemo(() => {
    const res = safeEvaluateExpression(calcExpr);
    return res === null ? (calcExpr.trim() ? '—' : '0') : String(res);
  }, [calcExpr]);

  const draftStats = useMemo(() => analyzeTextContent(draftText, 'text'), [draftText]);
  const convResult = useMemo(
    () => convertUnitValue(parseFloat(convValue) || 0, convType),
    [convValue, convType]
  );

  const toggle = (key: keyof PappoUiSettings) => {
    onUpdateUiSettings({ [key]: !uiSettings[key] } as Partial<PappoUiSettings>);
  };

  React.useEffect(() => {
    if (tab !== 'sound') return;
    let active = true;
    void getDevicePushState().then((st) => {
      if (active) setPushStatus(st.status);
    });
    return () => {
      active = false;
    };
  }, [tab]);

  React.useEffect(() => {
    if (tab !== 'connection') return;
    let active = true;
    fetch('/api/network/info')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { lanAddresses?: Array<{ interfaceName: string; ip: string; url: string }> } | null) => {
        if (active && Array.isArray(d?.lanAddresses)) {
          setLanInfo(d.lanAddresses);
        }
      })
      .catch(() => {});
    if (onRefreshNetworkDiagnostics) {
      void onRefreshNetworkDiagnostics().then((res) => {
        if (active && res) setDiag(res);
      });
    }
    return () => {
      active = false;
    };
  }, [tab, onRefreshNetworkDiagnostics]);

  React.useEffect(() => {
    if (initialDiagnostics) setDiag(initialDiagnostics);
  }, [initialDiagnostics]);

  const savedAccounts = vaultProfiles.length > 0 ? vaultProfiles : [currentUser];
  const canAddMoreAccounts = savedAccounts.length < MAX_ACCOUNTS_PER_DEVICE;

  const handleAddAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddAccError(null);
    if (!canAddMoreAccounts) {
      setAddAccError(`Limite de ${MAX_ACCOUNTS_PER_DEVICE} contas atingido. Desconecte uma antes.`);
      return;
    }
    if (addAccMode === 'login') {
      const cleanUser = addAccHandle.trim().toLowerCase().replace(/^@/, '');
      if (!cleanUser || !addAccPassword) {
        setAddAccError('Informe seu @usuário e senha.');
        return;
      }
      setAddAccBusy(true);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: cleanUser, password: addAccPassword }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          error?: string;
          token?: string;
          account?: Omit<AuthRecoveredPayload, 'token' | 'roomCode' | 'createGroupName'>;
        };
        if (!res.ok || !data.ok || !data.token || !data.account) {
          setAddAccError(data.error || 'Usuário ou senha inválidos.');
          return;
        }
        onAddAccountSuccess?.({
          token: data.token,
          profile: data.account.profile,
          profiles: data.account.profiles || [],
          stickers: data.account.stickers || [],
          likedPostIds: data.account.likedPostIds || [],
          settings: data.account.settings,
          posts: data.account.posts || [],
          stories: data.account.stories || [],
          followRelations: data.account.followRelations || [],
          notifications: data.account.notifications || [],
          groups: data.account.groups,
          messagesByRoom: data.account.messagesByRoom,
          roomCode: '',
        });
        setShowAddAccountForm(false);
        setAddAccName('');
        setAddAccHandle('');
        setAddAccPassword('');
        onNotify?.(`Conta @${data.account.profile.handle} adicionada e ativada!`);
      } catch {
        setAddAccError('Não foi possível conectar ao servidor.');
      } finally {
        setAddAccBusy(false);
      }
      return;
    }

    // Register mode
    const identityCheck = validateUniqueIdentity(
      addAccName,
      addAccHandle,
      `reg-${Date.now()}`,
      allProfiles
    );
    if (!identityCheck.ok) {
      setAddAccError(identityCheck.error);
      return;
    }
    const strength = validateStrongPassword(addAccPassword);
    if (!strength.ok) {
      setAddAccError(`Senha fraca. Falta: ${strength.unmet.join(', ')}.`);
      return;
    }
    setAddAccBusy(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: identityCheck.cleanName,
          username: identityCheck.cleanHandle,
          password: addAccPassword,
          accentColor: '#18181b',
          isPrivate: false,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        error?: string;
        token?: string;
        account?: Omit<AuthRecoveredPayload, 'token' | 'roomCode' | 'createGroupName'>;
      };
      if (!res.ok || !data.ok || !data.token || !data.account) {
        setAddAccError(data.error || 'Não foi possível criar a conta.');
        return;
      }
      onAddAccountSuccess?.({
        token: data.token,
        profile: data.account.profile,
        profiles: data.account.profiles || [],
        stickers: data.account.stickers || [],
        likedPostIds: data.account.likedPostIds || [],
        settings: data.account.settings,
        posts: data.account.posts || [],
        stories: data.account.stories || [],
        followRelations: data.account.followRelations || [],
        notifications: data.account.notifications || [],
        groups: data.account.groups,
        messagesByRoom: data.account.messagesByRoom,
        roomCode: '',
      });
      setShowAddAccountForm(false);
      setAddAccName('');
      setAddAccHandle('');
      setAddAccPassword('');
      onNotify?.(`Conta @${data.account.profile.handle} criada e salva!`);
    } catch {
      setAddAccError('Não foi possível conectar ao servidor.');
    } finally {
      setAddAccBusy(false);
    }
  };

  const navItems: { id: PappoSettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'appearance', label: 'Aparência', icon: <Palette className="w-4 h-4" /> },
    { id: 'accounts', label: 'Contas', icon: <Users className="w-4 h-4" /> },
    { id: 'connection', label: 'Conexão', icon: <Wifi className="w-4 h-4" /> },
    { id: 'messaging', label: 'Conversas', icon: <MessageCircle className="w-4 h-4" /> },
    { id: 'code', label: 'Código e Prévia', icon: <Terminal className="w-4 h-4" /> },
    { id: 'tools', label: 'Ferramentas', icon: <Wrench className="w-4 h-4" /> },
    { id: 'privacy', label: 'Privacidade', icon: <Shield className="w-4 h-4" /> },
    { id: 'sound', label: 'Sons e Avisos', icon: <Bell className="w-4 h-4" /> },
    { id: 'data', label: 'Dados', icon: <Database className="w-4 h-4" /> },
    { id: 'about', label: 'Atalhos e Sobre', icon: <Sparkles className="w-4 h-4" /> },
  ];

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        onImportBackup(parsed);
        onNotify?.('Backup restaurado!');
      } catch {
        onNotify?.('Arquivo JSON inválido.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <>
      <div
        role="dialog"
        aria-label="Configurações do Pappo®"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
          className={`fixed inset-0 z-50 bg-black/55 backdrop-blur-[4px] flex ${
            isMobileSheet ? 'items-end justify-center p-0' : 'items-end sm:items-center justify-center p-0 sm:p-5'
          }`}
        >
          <div
            className={`w-full bg-card border border-border shadow-2xl flex flex-col overflow-hidden ${
              isMobileSheet
                ? 'h-[92dvh] max-h-[92dvh] rounded-t-[28px] rounded-b-none border-b-0 animate-sheet-up'
                : 'max-w-[780px] h-[92dvh] sm:h-[84dvh] sm:max-h-[690px] rounded-t-[28px] sm:rounded-[28px] animate-pop-in'
            }`}
          >
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-border flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-2xl bg-secondary border border-border flex items-center justify-center text-foreground shrink-0">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold tracking-tight leading-tight text-foreground">
                    Configurações do Pappo®
                  </h3>
                  <p className="text-[11.5px] text-muted-foreground truncate">
                    Aparência, modo PC/Mobile, mensagens e ferramentas
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar configurações"
                className="h-9 w-9 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className={`flex-1 min-h-0 flex flex-col ${isMobileSheet ? '' : 'sm:flex-row'}`}>
              <nav
                className={`border-b border-border p-2 flex gap-1 overflow-x-auto no-scrollbar shrink-0 bg-card ${
                  isMobileSheet ? 'flex-row' : 'sm:w-[206px] sm:border-b-0 sm:border-r sm:p-2.5 sm:flex-col'
                }`}
              >
                {navItems.map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`px-3 py-2 rounded-2xl text-[12.5px] sm:text-[13px] font-medium flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                        active
                          ? 'bg-accent text-foreground'
                          : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                      }`}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-6 space-y-5 bg-background/40 pappo-mobile-safe-bottom">
                {tab === 'appearance' && (
                  <>
                    {/* Interface Mode Selector: Auto / PC / Mobile */}
                    <div className="rounded-3xl border border-border bg-card p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Modo da interface (PC / Mobile)
                          </p>
                          <p className="text-[11.5px] text-muted-foreground mt-0.5 leading-snug">
                            {(uiSettings.layoutMode || 'auto') === 'auto'
                              ? 'Detectado automaticamente como '
                              : 'Modo selecionado manualmente: '}
                            <span className="font-semibold text-foreground">
                              {effectiveLayoutMode === 'mobile' ? 'Mobile (Celular)' : 'PC (Desktop)'}
                            </span>
                            . Use abaixo se quiser forçar um formato.
                          </p>
                        </div>
                        <span className="shrink-0 h-7 px-2.5 rounded-full bg-secondary border border-border text-[10.5px] font-semibold inline-flex items-center gap-1 text-foreground">
                          {effectiveLayoutMode === 'mobile' ? (
                            <Smartphone className="w-3 h-3" />
                          ) : (
                            <Monitor className="w-3 h-3" />
                          )}
                          <span>{effectiveLayoutMode === 'mobile' ? 'Mobile' : 'PC'}</span>
                        </span>
                      </div>

                      <div className={isMobileSheet ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-3 gap-2'}>
                        {(
                          [
                            {
                              id: 'auto' as PappoLayoutMode,
                              label: 'Automático',
                              desc: 'Reconhece tela e toque',
                              icon: <Sparkles className="w-4 h-4" />,
                            },
                            {
                              id: 'desktop' as PappoLayoutMode,
                              label: 'Modo PC',
                              desc: 'Painel duplo amplo',
                              icon: <Monitor className="w-4 h-4" />,
                            },
                            {
                              id: 'mobile' as PappoLayoutMode,
                              label: 'Modo Mobile',
                              desc: 'Layout compacto para celular',
                              icon: <Smartphone className="w-4 h-4" />,
                            },
                          ] as const
                        ).map((opt) => {
                          const selected = (uiSettings.layoutMode || 'auto') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                onUpdateUiSettings({ layoutMode: opt.id });
                                onNotify?.(
                                  opt.id === 'mobile'
                                    ? 'Modo Mobile ativado.'
                                    : opt.id === 'desktop'
                                    ? 'Modo PC ativado.'
                                    : 'Detecção automática ativada.'
                                );
                              }}
                              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                                isMobileSheet
                                  ? 'flex items-center gap-3 min-h-[52px]'
                                  : 'flex flex-col gap-1.5 min-h-[76px]'
                              } ${
                                selected
                                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                                  : 'bg-secondary/60 hover:bg-accent border-border text-foreground'
                              }`}
                            >
                              <span
                                className={`shrink-0 ${
                                  isMobileSheet
                                    ? `h-9 w-9 rounded-xl flex items-center justify-center ${
                                        selected ? 'bg-white/15' : 'bg-card border border-border'
                                      }`
                                    : ''
                                }`}
                              >
                                {opt.icon}
                              </span>
                              <div className="min-w-0 flex-1">
                                <span className="block text-[12.5px] font-semibold leading-tight">
                                  {opt.label}
                                </span>
                                <span
                                  className={`block text-[11px] leading-tight mt-0.5 ${
                                    selected ? 'text-primary-foreground/75' : 'text-muted-foreground'
                                  }`}
                                >
                                  {opt.desc}
                                </span>
                              </div>
                              {isMobileSheet && selected && (
                                <Check className="w-4 h-4 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2.5 px-1">
                        Temas (incluindo 4 escuros aperfeiçoados)
                    </p>
                    <div className={isMobileSheet ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-2 sm:grid-cols-5 gap-2'}>
                      {PAPPO_THEMES.map((t, idx) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onUpdateUiSettings({ theme: t.id })}
                          style={{ background: t.card, color: t.dot }}
                          className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                            isMobileSheet && idx === PAPPO_THEMES.length - 1 ? 'col-span-2' : ''
                          } ${
                            uiSettings.theme === t.id
                              ? 'border-primary ring-2 ring-primary/25'
                              : 'border-border hover:opacity-95'
                          }`}
                        >
                          <span
                            className="block h-8 rounded-xl mb-2 border border-white/10"
                            style={{ background: t.bg }}
                          >
                            <span
                              className="block w-5 h-2 rounded-full m-1.5"
                              style={{ background: t.dot, opacity: 0.85 }}
                            />
                          </span>
                          <span className="block text-xs font-semibold leading-tight">{t.label}</span>
                          <span className="block text-[10px] opacity-65 mt-0.5">{t.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2.5 px-1">
                      Cor de destaque
                    </p>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {PAPPO_ACCENTS.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => onUpdateUiSettings({ accent: a.id })}
                          className={`p-2 rounded-2xl border bg-card text-center cursor-pointer ${
                            uiSettings.accent === a.id
                              ? 'border-primary ring-2 ring-primary/25'
                              : 'border-border hover:bg-accent/40'
                          }`}
                        >
                          <span
                            className="h-5 w-5 rounded-full mx-auto block mb-1"
                            style={{ background: a.color }}
                          />
                          <span className="text-[11px] font-medium text-foreground">{a.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-3xl border border-border bg-card p-4 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <div className="flex justify-between text-xs font-medium mb-1.5">
                          <span>Tamanho da fonte</span>
                          <span className="font-mono">{uiSettings.fontSize}px</span>
                        </div>
                        <input
                          type="range"
                          min={12}
                          max={18}
                          value={uiSettings.fontSize}
                          onChange={(e) => onUpdateUiSettings({ fontSize: Number(e.target.value) })}
                          className="ui-range w-full"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-xs font-medium mb-1.5">
                          <span>Arredondamento dos balões</span>
                          <span className="font-mono">{uiSettings.bubbleRadius}px</span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={28}
                          value={uiSettings.bubbleRadius}
                          onChange={(e) =>
                            onUpdateUiSettings({ bubbleRadius: Number(e.target.value) })
                          }
                          className="ui-range w-full"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs font-medium mb-1.5">Fonte</p>
                        <div className="grid grid-cols-3 gap-1">
                          {(['Inter', 'System', 'Mono'] as const).map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => onUpdateUiSettings({ fontFamily: f })}
                              className={`py-1.5 rounded-full text-[11px] font-medium border cursor-pointer ${
                                uiSettings.fontFamily === f
                                  ? 'bg-primary text-primary-foreground border-primary'
                                  : 'bg-secondary border-transparent'
                              }`}
                            >
                              {f}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-medium mb-1.5">Densidade</p>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['compact', 'Compacta'],
                              ['comfortable', 'Padrão'],
                              ['spacious', 'Ampla'],
                            ] as const
                          ).map(([v, l]) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => onUpdateUiSettings({ density: v })}
                              className={`py-1.5 rounded-full text-[11px] font-medium border cursor-pointer ${
                                uiSettings.density === v
                                  ? 'bg-primary text-primary-foreground border-primary'
                                  : 'bg-secondary border-transparent'
                              }`}
                            >
                              {l}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-3xl border border-border bg-card overflow-hidden divide-y divide-border">
                    <ToggleRow
                      active={uiSettings.glassEffect}
                      icon={<Layers className="w-4 h-4" />}
                      title="Botões flutuantes translúcidos"
                      desc="Efeito de vidro suave (blur) nos menus e barras"
                      onToggle={() => toggle('glassEffect')}
                    />
                    <ToggleRow
                      active={uiSettings.smoothMotion}
                      icon={<Sparkles className="w-4 h-4" />}
                      title="Animações suaves"
                      desc="Transições delicadas ao enviar e abrir menus"
                      onToggle={() => toggle('smoothMotion')}
                    />
                    <ToggleRow
                      active={uiSettings.compactSidebar}
                      icon={<PanelLeftClose className="w-4 h-4" />}
                      title="Barra lateral compacta"
                      desc="Reduz a largura da lista de conversas no PC"
                      onToggle={() => toggle('compactSidebar')}
                    />
                    <ToggleRow
                      active={uiSettings.highContrast}
                      icon={<Contrast className="w-4 h-4" />}
                      title="Alto contraste"
                      desc="Reforça a legibilidade de textos e bordas"
                      onToggle={() => toggle('highContrast')}
                    />
                    <ToggleRow
                      active={uiSettings.showCharCounter}
                      icon={<Hash className="w-4 h-4" />}
                      title="Contador de caracteres"
                      desc="Mostra total de letras no campo de envio"
                      onToggle={() => toggle('showCharCounter')}
                    />
                    <ToggleRow
                      active={uiSettings.showSidebarAvatars}
                      icon={<CircleUserRound className="w-4 h-4" />}
                      title="Avatares na lista lateral"
                      desc="Ocultar para um visual ultra minimalista"
                      onToggle={() => toggle('showSidebarAvatars')}
                    />
                  </div>

                  <div className="rounded-3xl border border-border bg-card p-4">
                    <p className="text-xs font-medium mb-2">Escala da interface</p>
                    <div className="grid grid-cols-5 gap-1">
                      {[90, 95, 100, 105, 110].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => onUpdateUiSettings({ uiScale: v })}
                          className={`py-1.5 rounded-full text-[11px] font-medium border cursor-pointer ${
                            (uiSettings.uiScale || 100) === v
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-secondary border-transparent'
                          }`}
                        >
                          {v}%
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-3xl border border-border bg-card p-4">
                    <p className="text-xs font-medium mb-2">Largura da conversa no PC</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateUiSettings({ chatWidth: 'normal' })}
                        className={`py-1.5 rounded-full text-xs font-medium border cursor-pointer ${
                          uiSettings.chatWidth !== 'wide'
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-secondary border-transparent'
                        }`}
                      >
                        Padrão
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateUiSettings({ chatWidth: 'wide' })}
                        className={`py-1.5 rounded-full text-xs font-medium border cursor-pointer ${
                          uiSettings.chatWidth === 'wide'
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-secondary border-transparent'
                        }`}
                      >
                        Ampla
                      </button>
                    </div>
                  </div>
                </>
              )}

              {tab === 'accounts' && (
                <div className="space-y-4">
                  {/* Slots Header */}
                  <div className="rounded-3xl border border-border bg-card p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Contas salvas neste aparelho
                        </p>
                        <p className="text-[11.5px] text-muted-foreground mt-0.5 leading-snug">
                          Salve até {MAX_ACCOUNTS_PER_DEVICE} contas e alterne instantaneamente sem digitar senha.
                        </p>
                      </div>
                      <span className="shrink-0 h-7 px-2.5 rounded-full bg-secondary border border-border text-[11px] font-mono font-semibold inline-flex items-center text-foreground">
                        {savedAccounts.length}/{MAX_ACCOUNTS_PER_DEVICE}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {Array.from({ length: MAX_ACCOUNTS_PER_DEVICE }).map((_, idx) => (
                        <div
                          key={idx}
                          className={`h-1.5 rounded-full transition-colors ${
                            idx < savedAccounts.length ? 'bg-primary' : 'bg-secondary'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Account List */}
                  <div className="rounded-3xl border border-border bg-card overflow-hidden divide-y divide-border">
                    {savedAccounts.map((acc) => {
                      const isActive = acc.id === currentUser.id;
                      const confirming = confirmRemoveId === acc.id;
                      return (
                        <div
                          key={acc.id}
                          className={`p-3.5 sm:px-4 flex items-center justify-between gap-2.5 ${
                            isActive ? 'bg-accent/35' : ''
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar src={acc.avatarUrl} name={acc.name} size="sm" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="text-[13px] font-semibold truncate text-foreground">
                                  {acc.name}
                                </p>
                                {isActive && (
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary text-primary-foreground shrink-0">
                                    Ativa
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-muted-foreground truncate">
                                @{acc.handle} · <span className="font-mono">{acc.appId}</span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isActive ? (
                              onOpenProfileEditor && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onOpenProfileEditor();
                                  }}
                                  className="h-8 px-3 rounded-full bg-secondary hover:bg-accent text-[11px] font-medium cursor-pointer"
                                >
                                  Perfil
                                </button>
                              )
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectDeviceAccount?.(acc.id);
                                  onNotify?.(`Alternado para @${acc.handle}`);
                                }}
                                className="h-8 px-3.5 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold cursor-pointer"
                              >
                                Usar
                              </button>
                            )}
                            {onRemoveDeviceAccount && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!confirming) {
                                    setConfirmRemoveId(acc.id);
                                    return;
                                  }
                                  setConfirmRemoveId(null);
                                  onRemoveDeviceAccount(acc.id);
                                }}
                                aria-label={`Desconectar ${acc.name}`}
                                className={`h-8 px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                  confirming
                                    ? 'bg-rose-500 text-white'
                                    : 'bg-rose-500/10 text-rose-500 hover:bg-rose-500/20'
                                }`}
                              >
                                {confirming ? (
                                  <span>Remover</span>
                                ) : (
                                  <LogOut className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Add Account CTA or Inline Form */}
                  {!showAddAccountForm ? (
                    <div className={isMobileSheet ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-2 gap-2'}>
                      <button
                        type="button"
                        disabled={!canAddMoreAccounts}
                        onClick={() => {
                          setAddAccError(null);
                          setShowAddAccountForm(true);
                        }}
                        className="h-10 px-4 rounded-2xl bg-primary text-primary-foreground disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        <span>
                          {canAddMoreAccounts
                            ? 'Adicionar conta'
                            : `Limite de ${MAX_ACCOUNTS_PER_DEVICE} atingido`}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={onSignOut}
                        className="h-10 px-4 rounded-2xl bg-card border border-border hover:bg-accent text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Tela de login</span>
                      </button>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleAddAccountSubmit}
                      className="rounded-3xl border border-border bg-card p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-full bg-secondary text-[11px] flex-1 max-w-[240px]">
                          <button
                            type="button"
                            onClick={() => {
                              setAddAccMode('login');
                              setAddAccError(null);
                            }}
                            className={`h-7 rounded-full font-semibold cursor-pointer ${
                              addAccMode === 'login' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
                            }`}
                          >
                            Entrar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAddAccMode('register');
                              setAddAccError(null);
                            }}
                            className={`h-7 rounded-full font-semibold cursor-pointer ${
                              addAccMode === 'register' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
                            }`}
                          >
                            Criar nova
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowAddAccountForm(false)}
                          className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {addAccMode === 'register' && (
                        <input
                          type="text"
                          value={addAccName}
                          onChange={(e) => setAddAccName(e.target.value)}
                          placeholder="Nome de exibição (ex: Ana Souza)"
                          className="w-full h-10 px-3.5 rounded-2xl bg-secondary border border-border text-[16px] sm:text-xs outline-none focus:ring-2 focus:ring-primary/25"
                        />
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          autoCapitalize="none"
                          autoCorrect="off"
                          value={addAccHandle}
                          onChange={(e) => setAddAccHandle(e.target.value)}
                          placeholder="@usuario"
                          className="w-full h-10 px-3.5 rounded-2xl bg-secondary border border-border font-mono text-[16px] sm:text-xs outline-none focus:ring-2 focus:ring-primary/25"
                        />
                        <div className="relative">
                          <input
                            type={addAccShowPwd ? 'text' : 'password'}
                            value={addAccPassword}
                            onChange={(e) => setAddAccPassword(e.target.value)}
                            placeholder="Senha"
                            className="w-full h-10 pl-3.5 pr-9 rounded-2xl bg-secondary border border-border text-[16px] sm:text-xs outline-none focus:ring-2 focus:ring-primary/25"
                          />
                          <button
                            type="button"
                            onClick={() => setAddAccShowPwd((v) => !v)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full flex items-center justify-center text-muted-foreground cursor-pointer"
                          >
                            {addAccShowPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>

                      {addAccError && (
                        <p className="text-[11px] font-medium text-rose-500 bg-rose-500/10 px-3 py-2 rounded-xl">
                          {addAccError}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={addAccBusy}
                        className="w-full h-10 rounded-full bg-primary text-primary-foreground disabled:opacity-60 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          {addAccBusy
                            ? 'Conectando...'
                            : addAccMode === 'login'
                            ? 'Salvar e entrar na conta'
                            : 'Criar e salvar conta'}
                        </span>
                      </button>
                    </form>
                  )}
                </div>
              )}

              {tab === 'connection' && (
                <div className="space-y-4">
                  {/* Live Active Route Card */}
                  <div className="rounded-3xl border border-border bg-card p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-2xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center shrink-0">
                          <Wifi className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-[13.5px] font-semibold text-foreground leading-tight">
                              {diag?.routeLabel || 'WebSocket Tempo Real'}
                            </p>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-secondary border border-border text-foreground">
                              {formatRouteBadgeShort(diag?.activeRoute || 'relay-ws')}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                            {diag?.routeDescription || 'Seleciona automaticamente o caminho mais rápido entre os usuários.'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={probingNet}
                        onClick={() => {
                          if (!onOptimizeNetwork) return;
                          setProbingNet(true);
                          void onOptimizeNetwork()
                            .then((res) => {
                              if (res) setDiag(res);
                              onNotify?.('Rota testada e otimizada!');
                            })
                            .finally(() => setProbingNet(false));
                        }}
                        className="h-8 px-3 rounded-full bg-primary text-primary-foreground disabled:opacity-60 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <RefreshCw className={`w-3 h-3 ${probingNet ? 'animate-spin' : ''}`} />
                        <span>{probingNet ? 'Testando' : 'Otimizar'}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center pt-1">
                      <div className="p-2.5 rounded-2xl bg-secondary/60">
                        <p className="text-[10px] text-muted-foreground">Latência</p>
                        <p className="text-sm font-bold font-mono tabular-nums mt-0.5">
                          {diag?.wsLatencyMs != null ? `${diag.wsLatencyMs}ms` : '—'}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-2xl bg-secondary/60">
                        <p className="text-[10px] text-muted-foreground">P2P Ativos</p>
                        <p className="text-sm font-bold font-mono tabular-nums mt-0.5">
                          {diag?.openDataChannels ?? 0}/{diag?.totalRtcPeers ?? 0}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-2xl bg-secondary/60">
                        <p className="text-[10px] text-muted-foreground">Mesmo Wi-Fi</p>
                        <p className="text-sm font-bold font-mono tabular-nums mt-0.5">
                          {diag?.sameWifiPeersCount ?? 0}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Mode Selection */}
                  <div className="rounded-3xl border border-border bg-card p-4 space-y-2.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Prioridade de conexão
                    </p>
                    <div className={isMobileSheet ? 'grid grid-cols-2 gap-1.5' : 'grid grid-cols-4 gap-1.5'}>
                      {(
                        [
                          ['auto', 'Automático', 'Melhor rota'],
                          ['wifi-p2p', 'Wi-Fi / P2P', 'IP direto'],
                          ['low-latency', 'Turbo', 'Menor atraso'],
                          ['stability', 'Estável', 'Menos quedas'],
                        ] as const
                      ).map(([id, lbl, sub]) => {
                        const active = (uiSettings.networkMode || 'auto') === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              onUpdateUiSettings({
                                networkMode: id,
                                preferWifiP2P: id !== 'stability',
                              });
                              onNotify?.(`Modo de conexão: ${lbl}.`);
                            }}
                            className={`p-2.5 rounded-2xl border text-left cursor-pointer transition-all ${
                              active
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-secondary/60 hover:bg-accent border-border text-foreground'
                            }`}
                          >
                            <span className="block text-xs font-semibold leading-tight">{lbl}</span>
                            <span
                              className={`block text-[10px] mt-0.5 ${
                                active ? 'text-primary-foreground/75' : 'text-muted-foreground'
                              }`}
                            >
                              {sub}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Wi-Fi / Direct LAN IP Toggles & Server LAN Addresses */}
                  <div className="rounded-3xl border border-border bg-card overflow-hidden divide-y divide-border">
                    <ToggleRow
                      active={uiSettings.preferWifiP2P !== false}
                      icon={<Wifi className="w-4 h-4" />}
                      title="Usar Wi-Fi local / IP direto (P2P)"
                      desc="Prioriza troca direta entre aparelhos na mesma rede via WebRTC"
                      onToggle={() => toggle('preferWifiP2P')}
                    />
                    <div className="p-4 space-y-2.5">
                      <p className="text-[12.5px] font-semibold">Endereços na rede Wi-Fi local</p>
                      {lanInfo.length > 0 ? (
                        <div className="space-y-1.5">
                          {lanInfo.map((addr) => (
                            <div
                              key={addr.url}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-secondary/70 border border-border"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-mono font-semibold truncate">{addr.url}</p>
                                <p className="text-[10px] text-muted-foreground truncate">
                                  Interface: {addr.interfaceName}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(addr.url);
                                    onNotify?.('Endereço Wi-Fi copiado!');
                                  } catch {
                                    onNotify?.('Copie manualmente o endereço acima.');
                                  }
                                }}
                                className="h-7 px-2.5 rounded-full bg-card border border-border text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                <Copy className="w-3 h-3" />
                                <span>Copiar</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">
                          Usando conexão direta pela internet (WebRTC + WebSocket). Quando dois aparelhos entram na mesma rede Wi-Fi, o navegador tenta ligar os dois diretamente.
                        </p>
                      )}
                    </div>
                    <div className="p-4 space-y-2">
                      <p className="text-[12.5px] font-semibold">Testar IP / Host local manual (opcional)</p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={lanDraft}
                          onChange={(e) => {
                            setLanDraft(e.target.value);
                            setLanMsg(null);
                          }}
                          placeholder="Ex: 192.168.1.25:3000"
                          className="flex-1 min-w-0 h-9 px-3 rounded-2xl bg-secondary border border-border font-mono text-[16px] sm:text-xs outline-none"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const check = validateManualLanEndpoint(lanDraft);
                            if (!check.ok) {
                              setLanMsg({ ok: false, text: check.error });
                              return;
                            }
                            onUpdateUiSettings({ manualLanHost: check.normalized });
                            setLanMsg({
                              ok: true,
                              text: `Endereço salvo (${check.normalized}). Testando resposta local...`,
                            });
                            try {
                              const t0 = performance.now();
                              const ctrl = new AbortController();
                              const timer = window.setTimeout(() => ctrl.abort(), 2200);
                              const resp = await fetch(`${check.normalized}/api/network/info`, {
                                signal: ctrl.signal,
                              });
                              window.clearTimeout(timer);
                              if (resp.ok) {
                                const ms = Math.max(1, Math.round(performance.now() - t0));
                                setLanMsg({
                                  ok: true,
                                  text: `Host local acessível em ${ms}ms!`,
                                });
                              } else {
                                setLanMsg({
                                  ok: false,
                                  text: 'Host respondeu, mas sem serviço Pappo® ativo.',
                                });
                              }
                            } catch {
                              setLanMsg({
                                ok: false,
                                text: 'Endereço salvo, mas indisponível neste navegador (HTTPS/CORS ou fora da mesma rede).',
                              });
                            }
                          }}
                          className="h-9 px-3.5 rounded-full bg-primary text-primary-foreground text-xs font-medium shrink-0 cursor-pointer"
                        >
                          Salvar
                        </button>
                      </div>
                      {lanMsg && (
                        <p
                          className={`text-[11px] font-medium ${
                            lanMsg.ok ? 'text-emerald-500' : 'text-amber-500'
                          }`}
                        >
                          {lanMsg.text}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {tab === 'messaging' && (
                <>
                  <div className="rounded-3xl border border-border bg-card overflow-hidden divide-y divide-border">
                    <ToggleRow
                      active={uiSettings.enterToSend}
                      icon={<CornerDownLeft className="w-4 h-4" />}
                      title="Enviar com Enter"
                      desc="Shift+Enter adiciona nova linha"
                      onToggle={() => toggle('enterToSend')}
                    />
                    <ToggleRow
                      active={uiSettings.markdownFormat}
                      icon={<Type className="w-4 h-4" />}
                      title="Formatação de texto"
                      desc="Suporta *negrito*, _itálico_, ~tachado~ e `código`"
                      onToggle={() => toggle('markdownFormat')}
                    />
                    <ToggleRow
                      active={uiSettings.quickReplies}
                      icon={<Zap className="w-4 h-4" />}
                      title="Sugestões rápidas"
                      desc="Pílulas de resposta acima do campo de envio"
                      onToggle={() => toggle('quickReplies')}
                    />
                    <ToggleRow
                      active={uiSettings.groupMessages}
                      icon={<AlignLeft className="w-4 h-4" />}
                      title="Agrupar mensagens"
                      desc="Aproxima mensagens seguidas do mesmo remetente"
                      onToggle={() => toggle('groupMessages')}
                    />
                    <ToggleRow
                      active={uiSettings.showTimestamps}
                      icon={<Clock className="w-4 h-4" />}
                      title="Mostrar horário nos balões"
                      desc="Exibe hora e confirmações dentro da mensagem"
                      onToggle={() => toggle('showTimestamps')}
                    />
                    <ToggleRow
                      active={uiSettings.readReceipts}
                      icon={<CheckCheck className="w-4 h-4" />}
                      title="Confirmações de leitura"
                      desc="Check simples e duplo azul"
                      onToggle={() => toggle('readReceipts')}
                    />
                    <ToggleRow
                      active={uiSettings.typingIndicators}
                      icon={<MoreHorizontal className="w-4 h-4" />}
                      title="Indicador de digitação"
                      desc="Animação quando o contato estiver escrevendo"
                      onToggle={() => toggle('typingIndicators')}
                    />
                    <ToggleRow
                      active={uiSettings.autoScroll}
                      icon={<ArrowDownToLine className="w-4 h-4" />}
                      title="Rolagem automática"
                      desc="Desce para a última mensagem ao receber"
                      onToggle={() => toggle('autoScroll')}
                    />
                    <ToggleRow
                      active={uiSettings.showTypingInSidebar}
                      icon={<Activity className="w-4 h-4" />}
                      title='Mostrar "Digitando..." na lista'
                      desc="Exibe o status ao lado do contato"
                      onToggle={() => toggle('showTypingInSidebar')}
                    />
                  </div>

                  <div className="rounded-3xl border border-border bg-card p-4 space-y-3">
                    <div>
                      <p className="text-xs font-medium mb-1.5">Ordem das conversas</p>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['recent', 'Recentes'],
                            ['unread', 'Não lidas'],
                            ['az', 'A–Z'],
                          ] as const
                        ).map(([v, l]) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => onUpdateUiSettings({ chatSort: v })}
                            className={`py-1.5 rounded-full text-[11px] font-medium border cursor-pointer ${
                              uiSettings.chatSort === v
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-secondary border-transparent'
                            }`}
                          >
                            {l}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-medium mb-1.5">Formato de hora</p>
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            ['24h', '24 horas'],
                            ['12h', '12 horas (AM/PM)'],
                          ] as const
                        ).map(([v, l]) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => onUpdateUiSettings({ timeFormat: v })}
                            className={`py-1.5 rounded-full text-[11px] font-medium border cursor-pointer ${
                              uiSettings.timeFormat === v
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-secondary border-transparent'
                            }`}
                          >
                            {l}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-3xl border border-border bg-card p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold flex items-center gap-1.5">
                        <Sticker className="w-4 h-4 text-muted-foreground" />
                        <span>Minhas figurinhas ({stickers.length})</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowStickerMaker(true)}
                        className="h-7 px-3 rounded-full bg-primary text-primary-foreground text-[11px] font-medium cursor-pointer"
                      >
                        Nova figurinha
                      </button>
                    </div>
                    {stickers.length > 0 && (
                      <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                        {stickers.map((st) => (
                          <div
                            key={st.id}
                            className="relative group rounded-2xl bg-secondary p-1.5 border border-border"
                          >
                            <img
                              src={st.dataUrl}
                              alt={st.name}
                              className="w-full h-12 object-contain"
                            />
                            <button
                              type="button"
                              onClick={() => onDeleteSticker(st.id)}
                              aria-label="Excluir figurinha"
                              className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-rose-500 text-white hidden group-hover:flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {tab === 'code' && (
                <>
                  <div className="rounded-3xl border border-border bg-card p-4 space-y-3">
                    <div>
                      <div className="flex justify-between text-xs font-medium mb-1.5">
                        <span>Tamanho da fonte do código</span>
                        <span className="font-mono">{uiSettings.codeFontSize || 12.5}px</span>
                      </div>
                      <input
                        type="range"
                        min={11}
                        max={17}
                        step={0.5}
                        value={uiSettings.codeFontSize || 12.5}
                        onChange={(e) =>
                          onUpdateUiSettings({ codeFontSize: Number(e.target.value) })
                        }
                        className="ui-range w-full"
                      />
                    </div>
                  </div>
                  <div className="rounded-3xl border border-border bg-card overflow-hidden divide-y divide-border">
                    <ToggleRow
                      active={uiSettings.codeWrapDefault}
                      icon={<WrapText className="w-4 h-4" />}
                      title="Quebra de linha padrão"
                      desc="Evita rolagem horizontal em códigos longos"
                      onToggle={() => toggle('codeWrapDefault')}
                    />
                    <ToggleRow
                      active={uiSettings.codeLineNumbers}
                      icon={<ListOrdered className="w-4 h-4" />}
                      title="Mostrar números de linha"
                      desc="Exibe a numeração na pré-visualização de código"
                      onToggle={() => toggle('codeLineNumbers')}
                    />
                  </div>
                </>
              )}

              {tab === 'tools' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['snippets', 'Snippets'],
                        ['calc', 'Calculadora'],
                        ['analyzer', 'Analisador'],
                        ['gen', 'Gerador'],
                        ['conv', 'Conversor'],
                        ['notes', 'Bloco'],
                      ] as const
                    ).map(([id, lbl]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setToolTab(id)}
                        className={`px-3 py-1.5 rounded-full text-[11.5px] font-medium border transition-colors cursor-pointer ${
                          toolTab === id
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-card border-border hover:bg-accent'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="rounded-3xl border border-border bg-card p-4 space-y-3">
                    {toolTab === 'snippets' && (
                      <>
                        <div className="space-y-1.5">
                          {snippets.map((sn, i) => (
                            <div
                              key={sn.id}
                              className="p-2.5 rounded-2xl bg-secondary/60 flex items-start gap-2"
                            >
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold text-foreground">{sn.label}</p>
                                <p className="text-[11px] text-muted-foreground line-clamp-2">
                                  {sn.text}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  onInsertIntoComposer(sn.text);
                                  onClose();
                                }}
                                className="h-7 px-2.5 rounded-full bg-primary text-primary-foreground text-[10.5px] cursor-pointer shrink-0"
                              >
                                Inserir
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateSnippets(snippets.filter((_, idx) => idx !== i))
                                }
                                aria-label="Remover snippet"
                                className="h-7 w-7 rounded-full hover:bg-rose-500/15 text-rose-500 flex items-center justify-center cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!newSnLabel.trim() || !newSnText.trim()) return;
                            onUpdateSnippets([
                              ...snippets,
                              {
                                id: `sn-${Date.now()}`,
                                label: newSnLabel.trim(),
                                text: newSnText.trim(),
                              },
                            ]);
                            setNewSnLabel('');
                            setNewSnText('');
                            onNotify?.('Snippet salvo!');
                          }}
                          className="pt-2 border-t border-border flex flex-col sm:flex-row gap-2"
                        >
                          <input
                            required
                            value={newSnLabel}
                            onChange={(e) => setNewSnLabel(e.target.value)}
                            placeholder="Nome"
                            className="sm:w-32 h-9 px-3 rounded-2xl bg-secondary text-xs outline-none"
                          />
                          <input
                            required
                            value={newSnText}
                            onChange={(e) => setNewSnText(e.target.value)}
                            placeholder="Texto do snippet"
                            className="flex-1 h-9 px-3 rounded-2xl bg-secondary text-xs outline-none"
                          />
                          <button
                            type="submit"
                            className="h-9 px-4 rounded-full bg-primary text-primary-foreground text-xs font-medium shrink-0 cursor-pointer"
                          >
                            Salvar
                          </button>
                        </form>
                      </>
                    )}

                    {toolTab === 'calc' && (
                      <>
                        <input
                          value={calcExpr}
                          onChange={(e) => setCalcExpr(e.target.value)}
                          placeholder="Ex.: (1250 * 0.15) + 40"
                          className="w-full h-10 px-4 rounded-2xl bg-secondary font-mono text-sm outline-none"
                        />
                        <div className="flex items-center justify-between p-3 rounded-2xl bg-secondary/60">
                          <div>
                            <p className="text-[10.5px] text-muted-foreground">Resultado</p>
                            <p className="text-xl font-bold font-mono tabular-nums">{calcResult}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (!calcExpr.trim() || calcResult === '—') return;
                              onInsertIntoComposer(`${calcExpr.trim()} = ${calcResult}`);
                              onClose();
                            }}
                            className="h-8 px-4 rounded-full bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
                          >
                            Inserir no chat
                          </button>
                        </div>
                      </>
                    )}

                    {toolTab === 'analyzer' && (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-center">
                          <div className="p-3 rounded-2xl bg-secondary/60">
                            <p className="text-[10px] text-muted-foreground">Palavras</p>
                            <p className="text-lg font-bold tabular-nums">{draftStats.words}</p>
                          </div>
                          <div className="p-3 rounded-2xl bg-secondary/60">
                            <p className="text-[10px] text-muted-foreground">Caracteres</p>
                            <p className="text-lg font-bold tabular-nums">{draftStats.chars}</p>
                          </div>
                          <div className="p-3 rounded-2xl bg-secondary/60">
                            <p className="text-[10px] text-muted-foreground">Linhas</p>
                            <p className="text-lg font-bold tabular-nums">{draftStats.lines}</p>
                          </div>
                          <div className="p-3 rounded-2xl bg-secondary/60">
                            <p className="text-[10px] text-muted-foreground">Bytes</p>
                            <p className="text-lg font-bold tabular-nums">{draftStats.bytes}</p>
                          </div>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Analisa o texto digitado no campo de mensagem atual.
                        </p>
                      </>
                    )}

                    {toolTab === 'gen' && (
                      <>
                        <div className="p-3 rounded-2xl bg-secondary/60 flex items-center justify-between gap-2">
                          <code className="text-xs font-mono truncate">{genValue}</code>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(genValue);
                                onNotify?.('Copiado!');
                              } catch {
                                // ignore
                              }
                            }}
                            className="h-7 px-3 rounded-full bg-card border border-border text-[11px] cursor-pointer shrink-0"
                          >
                            Copiar
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => setGenValue(generateSecureToken('uuid'))}
                            className="h-8 rounded-full bg-primary text-primary-foreground text-xs cursor-pointer"
                          >
                            UUID
                          </button>
                          <button
                            type="button"
                            onClick={() => setGenValue(generateSecureToken('password'))}
                            className="h-8 rounded-full bg-secondary hover:bg-accent text-xs cursor-pointer"
                          >
                            Senha (16)
                          </button>
                          <button
                            type="button"
                            onClick={() => setGenValue(generateSecureToken('pin'))}
                            className="h-8 rounded-full bg-secondary hover:bg-accent text-xs cursor-pointer"
                          >
                            PIN (6)
                          </button>
                        </div>
                      </>
                    )}

                    {toolTab === 'conv' && (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <select
                            value={convType}
                            onChange={(e) => setConvType(e.target.value as PappoUnitConversion)}
                            className="h-9 px-3 rounded-2xl bg-secondary text-xs outline-none"
                          >
                            <option value="pxrem">px → rem (base 16)</option>
                            <option value="rempx">rem → px (base 16)</option>
                            <option value="cf">°C → °F</option>
                            <option value="fc">°F → °C</option>
                            <option value="mbkb">MB → KB</option>
                            <option value="gbmb">GB → MB</option>
                          </select>
                          <input
                            type="number"
                            step="any"
                            value={convValue}
                            onChange={(e) => setConvValue(e.target.value)}
                            className="h-9 px-3 rounded-2xl bg-secondary text-xs font-mono outline-none"
                          />
                        </div>
                        <div className="p-3 rounded-2xl bg-secondary/60 flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">Resultado</span>
                          <strong className="font-mono text-sm">{convResult}</strong>
                        </div>
                      </>
                    )}

                    {toolTab === 'notes' && (
                      <>
                        <p className="text-[11px] text-muted-foreground">
                          Bloco de notas pessoal (salvo automaticamente neste navegador)
                        </p>
                        <textarea
                          rows={5}
                          value={scratchNote}
                          onChange={(e) => onUpdateScratchNote(e.target.value)}
                          className="w-full p-3 rounded-2xl bg-secondary text-xs outline-none resize-none custom-scroll"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!scratchNote.trim()) return;
                            onInsertIntoComposer(scratchNote);
                            onClose();
                          }}
                          className="h-8 px-4 rounded-full bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
                        >
                          Enviar para o chat
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {tab === 'privacy' && (
                <>
                  <div className="rounded-3xl border border-border bg-card overflow-hidden divide-y divide-border">
                    <ToggleRow
                      active={uiSettings.hideLastSeen}
                      icon={<EyeOff className="w-4 h-4" />}
                      title="Ocultar visto por último"
                      desc="Não exibe o horário da última atividade"
                      onToggle={() => toggle('hideLastSeen')}
                    />
                    <ToggleRow
                      active={uiSettings.blurPreviews}
                      icon={<ShieldAlert className="w-4 h-4" />}
                      title="Desfocar prévias na lista"
                      desc="Borra mensagens na barra lateral até passar o mouse"
                      onToggle={() => toggle('blurPreviews')}
                    />
                    <ToggleRow
                      active={uiSettings.confirmClear}
                      icon={<AlertCircle className="w-4 h-4" />}
                      title="Confirmar antes de limpar"
                      desc="Exige confirmação ao apagar o histórico de um chat"
                      onToggle={() => toggle('confirmClear')}
                    />
                  </div>

                  {blockedUsers.length > 0 && (
                    <div className="rounded-3xl border border-border bg-card p-4 space-y-2.5">
                      <p className="text-xs font-semibold">
                        Usuários bloqueados ({blockedUsers.length})
                      </p>
                      <div className="space-y-1.5">
                        {blockedUsers.map((u) => (
                          <div
                            key={u.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-secondary/60 text-xs"
                          >
                            <span className="font-medium truncate">
                              {u.name} <span className="text-muted-foreground">@{u.handle}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => onToggleBlockUser(u.id)}
                              className="px-3 py-1 rounded-full bg-card border border-border hover:bg-accent text-[11px] font-medium cursor-pointer"
                            >
                              Desbloquear
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="rounded-3xl border border-border bg-card p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold">Sessão atual</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        Conectado como {currentUser.name} (@{currentUser.handle})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="h-8 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sair</span>
                    </button>
                  </div>
                </>
              )}

              {tab === 'sound' && (
                <>
                  <div className="rounded-3xl border border-border bg-card p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="h-9 w-9 rounded-2xl bg-secondary flex items-center justify-center text-foreground shrink-0">
                          <Bell className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-foreground">
                            Notificações no dispositivo
                          </p>
                          <p className="text-[11.5px] text-muted-foreground mt-0.5 leading-snug">
                            {pushStatus === 'subscribed'
                              ? 'Ativadas — exibe foto do remetente e prévia mesmo fora do app.'
                              : pushStatus === 'denied'
                              ? 'Bloqueadas nas configurações do navegador.'
                              : pushStatus === 'ios-needs-install'
                              ? 'No iOS, adicione o Pappo® à Tela de Início para receber alertas.'
                              : pushStatus === 'unsupported'
                              ? 'Este navegador não suporta notificações push.'
                              : 'Ative para receber foto e prévia das mensagens mesmo com o app fechado.'}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {pushStatus === 'subscribed' ? (
                        <button
                          type="button"
                          disabled={pushBusy}
                          onClick={async () => {
                            setPushBusy(true);
                            await unsubscribeDevicePush(authToken);
                            const st = await getDevicePushState();
                            setPushStatus(st.status === 'subscribed' ? 'granted-not-subscribed' : st.status);
                            setPushBusy(false);
                            onNotify?.('Alertas push desativados neste dispositivo.');
                          }}
                          className="h-9 px-4 rounded-full bg-secondary hover:bg-accent border border-border text-xs font-medium cursor-pointer disabled:opacity-60"
                        >
                          Desativar neste dispositivo
                        </button>
                      ) : (
                        pushStatus !== 'unsupported' &&
                        pushStatus !== 'denied' && (
                          <button
                            type="button"
                            disabled={pushBusy}
                            onClick={async () => {
                              setPushBusy(true);
                              const res = await subscribeDevicePush(authToken);
                              setPushStatus(res.status);
                              setPushBusy(false);
                              if (res.ok) {
                                onNotify?.('Notificações ativadas com foto e prévia!');
                              } else if (res.error) {
                                onNotify?.(res.error);
                              }
                            }}
                            className="h-9 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold cursor-pointer disabled:opacity-60"
                          >
                            {pushBusy ? 'Ativando…' : 'Ativar alertas'}
                          </button>
                        )
                      )}

                      {(pushStatus === 'subscribed' || pushStatus === 'granted-not-subscribed') && (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await sendTestDeviceNotification({
                              authToken,
                              userId: currentUser.id,
                              userName: currentUser.name,
                            });
                            onNotify?.(
                              ok
                                ? 'Notificação de teste enviada.'
                                : 'Não foi possível exibir a notificação de teste.'
                            );
                          }}
                          className="h-9 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <BellRing className="w-3.5 h-3.5" />
                          <span>Testar alerta</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-3xl border border-border bg-card overflow-hidden divide-y divide-border">
                    <ToggleRow
                      active={uiSettings.soundEnabled}
                      icon={<Volume2 className="w-4 h-4" />}
                      title="Sons de notificação"
                      desc="Toca um aviso discreto ao receber mensagens"
                      onToggle={() => toggle('soundEnabled')}
                    />
                    <ToggleRow
                      active={uiSettings.toastOnIncoming}
                      icon={<BellRing className="w-4 h-4" />}
                      title="Avisos flutuantes"
                      desc="Exibe pílula discreta no canto superior"
                      onToggle={() => toggle('toastOnIncoming')}
                    />
                  </div>
                  <div className="rounded-3xl border border-border bg-card p-4 space-y-4">
                    <div>
                      <p className="text-xs font-medium mb-2">Tom da notificação</p>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            ['soft', 'Suave'],
                            ['crystal', 'Cristal'],
                            ['pop', 'Pop'],
                          ] as const
                        ).map(([v, l]) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => {
                              onUpdateUiSettings({ soundTone: v });
                              playPappoChime(v, uiSettings.soundVolume);
                            }}
                            className={`py-2 rounded-2xl border text-xs font-medium cursor-pointer ${
                              uiSettings.soundTone === v
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-secondary border-transparent'
                            }`}
                          >
                            {l}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs font-medium mb-1.5">
                        <span>Volume</span>
                        <span className="tabular-nums">{uiSettings.soundVolume}%</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={uiSettings.soundVolume}
                        onChange={(e) =>
                          onUpdateUiSettings({ soundVolume: Number(e.target.value) })
                        }
                        className="ui-range w-full"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => playPappoChime(uiSettings.soundTone, uiSettings.soundVolume)}
                      className="h-9 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Testar som</span>
                    </button>
                  </div>
                </>
              )}

              {tab === 'data' && (
                <>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-2xl border border-border bg-card p-3.5 text-center">
                      <p className="text-xl font-bold tabular-nums">{totalChats}</p>
                      <p className="text-[11px] text-muted-foreground">Conversas</p>
                    </div>
                    <div className="rounded-2xl border border-border bg-card p-3.5 text-center">
                      <p className="text-xl font-bold tabular-nums">{totalMessages}</p>
                      <p className="text-[11px] text-muted-foreground">Mensagens</p>
                    </div>
                    <div className="rounded-2xl border border-border bg-card p-3.5 text-center">
                      <p className="text-xl font-bold tabular-nums">{customWallpapersCount}</p>
                      <p className="text-[11px] text-muted-foreground">Fundos</p>
                    </div>
                  </div>
                  <div className="rounded-3xl border border-border bg-card overflow-hidden divide-y divide-border">
                    <div className="p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[13px] font-semibold">Backup completo</p>
                        <p className="text-[11px] text-muted-foreground">
                          Baixar perfil, configurações, fundos e mensagens em JSON
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={onExportBackup}
                        className="h-8 px-4 rounded-full bg-primary text-primary-foreground text-xs font-medium shrink-0 cursor-pointer"
                      >
                        Exportar
                      </button>
                    </div>
                    <div className="p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[13px] font-semibold">Importar backup</p>
                        <p className="text-[11px] text-muted-foreground">
                          Restaurar perfil, temas e conversas de um arquivo JSON
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => importRef.current?.click()}
                        className="h-8 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium shrink-0 cursor-pointer"
                      >
                        Importar
                      </button>
                      <input
                        ref={importRef}
                        type="file"
                        accept="application/json"
                        onChange={handleImportFile}
                        className="hidden"
                      />
                    </div>
                    <div className="p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[13px] font-semibold">Restaurar aparência</p>
                        <p className="text-[11px] text-muted-foreground">
                          Voltar temas, fonte e fundos para o padrão do Pappo®
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateUiSettings(PAPPO_DEFAULT_SETTINGS);
                          onResetAppearance();
                          onNotify?.('Padrões restaurados!');
                        }}
                        className="h-8 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium shrink-0 cursor-pointer"
                      >
                        Restaurar
                      </button>
                    </div>
                    <div className="p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[13px] font-semibold text-rose-500">
                          Limpar dados locais
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Reinicia cache local deste dispositivo
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!confirmResetData) {
                            setConfirmResetData(true);
                            return;
                          }
                          setConfirmResetData(false);
                          onResetLocalData();
                        }}
                        className="h-8 px-4 rounded-full bg-rose-500/12 text-rose-500 hover:bg-rose-500/20 text-xs font-medium shrink-0 cursor-pointer"
                      >
                        {confirmResetData ? 'Confirmar' : 'Limpar'}
                      </button>
                    </div>
                  </div>
                </>
              )}

              {tab === 'about' && (
                <>
                  <div className="rounded-3xl border border-border bg-card p-5 text-center">
                    <div className="h-12 w-12 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center mx-auto mb-2.5">
                      <svg
                        viewBox="0 0 24 24"
                        className="w-6 h-6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
                        <path d="M9.5 11.5h.01M14.5 11.5h.01" />
                      </svg>
                    </div>
                    <h4 className="text-base font-bold">Pappo®</h4>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Versão 2.0 • Mensagens minimalistas, rápidas e completas
                    </p>
                  </div>
                  <div className="rounded-3xl border border-border bg-card overflow-hidden divide-y divide-border text-xs">
                    {[
                      ['Ctrl + K', 'Buscar conversas'],
                      ['Enter', 'Enviar mensagem'],
                      ['Shift + Enter', 'Nova linha'],
                      ['Esc', 'Fechar modais ou cancelar'],
                    ].map(([k, d]) => (
                      <div key={k} className="px-4 py-3 flex justify-between items-center">
                        <span>{d}</span>
                        <kbd className="px-2.5 py-1 rounded-full bg-secondary border border-border font-mono text-[10.5px]">
                          {k}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {showStickerMaker && (
        <StickerMakerModal
          ownerId={currentUser.id}
          onClose={() => setShowStickerMaker(false)}
          onSaveSticker={(st) => {
            onCreateSticker(st);
            setShowStickerMaker(false);
          }}
        />
      )}
    </>
  );
};

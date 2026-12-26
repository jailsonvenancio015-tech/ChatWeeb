import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  Server,
  ShieldCheck,
  Sparkles,
  Upload,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AccountSettings,
  ChatMessage,
  FollowRelation,
  GroupConfig,
  NotificationItem,
  SocialPost,
  StickerItem,
  StoryItem,
  UserProfile,
} from '../types/app';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';
import {
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  validateStrongPassword,
  validateUniqueIdentity,
} from '../utils/meshProtocol';

const PERSONAL_COLORS = [
  { hex: '#18181b', label: 'Esmeralda' },
  { hex: '#2563eb', label: 'Teal' },
  { hex: '#3b82f6', label: 'Azul' },
  { hex: '#f43f5e', label: 'Rosa' },
  { hex: '#f59e0b', label: 'Âmbar' },
  { hex: '#6366f1', label: 'Índigo' },
];

export interface AuthRecoveredPayload {
  token: string;
  profile: UserProfile;
  profiles?: UserProfile[];
  stickers: StickerItem[];
  likedPostIds: string[];
  settings?: Partial<AccountSettings>;
  posts?: SocialPost[];
  stories?: StoryItem[];
  followRelations?: FollowRelation[];
  notifications?: NotificationItem[];
  groups?: Record<string, GroupConfig>;
  messagesByRoom?: Record<string, ChatMessage[]>;
  roomCode: string;
  createGroupName?: string;
}

interface AccessGateProps {
  defaultCode: string;
  userName: string;
  userHandle: string;
  userAppId: string;
  currentUserId: string;
  profiles: Record<string, UserProfile>;
  hasSavedDeviceAccount?: boolean;
  vaultProfiles?: UserProfile[];
  maxAccounts?: number;
  isMobileLayout?: boolean;
  onAuthSuccess: (payload: AuthRecoveredPayload) => void;
  onQuickContinueLocal?: (roomCode: string, displayName: string) => void;
  onSelectDeviceAccount?: (userId: string) => void;
  onImportBackupJson?: (parsed: unknown) => void;
}

export const AccessGate: React.FC<AccessGateProps> = ({
  defaultCode,
  userName,
  userHandle,
  userAppId,
  currentUserId,
  profiles,
  hasSavedDeviceAccount = false,
  vaultProfiles = [],
  maxAccounts = 5,
  isMobileLayout = false,
  onAuthSuccess,
  onQuickContinueLocal,
  onSelectDeviceAccount,
  onImportBackupJson,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [accentColor, setAccentColor] = useState('#18181b');
  const [isPrivate, setIsPrivate] = useState(false);

  const [roomAction, setRoomAction] = useState<'profile' | 'join' | 'create'>('profile');
  const [codeInput, setCodeInput] = useState(defaultCode);
  const [groupName, setGroupName] = useState('');
  const [generatedCode, setGeneratedCode] = useState(() => generateRoomCode('PLS'));

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const pwdStrength = useMemo(() => validateStrongPassword(password), [password]);

  const resolveRoomCode = ():
    | { ok: true; roomCode: string; createGroupName?: string }
    | { ok: false; error: string } => {
    if (roomAction === 'profile') {
      return { ok: true, roomCode: '' };
    }
    if (roomAction === 'join') {
      const normalized = normalizeRoomCode(codeInput);
      if (!isValidRoomCode(normalized)) {
        return { ok: false, error: 'Código de acesso inválido. Exemplo: PLS-2026-AR' };
      }
      return { ok: true, roomCode: normalized };
    }
    const cleanGroup = groupName.trim();
    if (!cleanGroup) {
      return { ok: false, error: 'Escolha um nome para o novo grupo.' };
    }
    return { ok: true, roomCode: generatedCode, createGroupName: cleanGroup };
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onImportBackupJson) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        onImportBackupJson(parsed);
        setImportNotice('Backup importado com sucesso.');
        setError(null);
      } catch {
        setError('Arquivo JSON inválido. Verifique o arquivo de backup exportado pelo Pappo®.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const roomCheck = resolveRoomCode();
    if (!roomCheck.ok) {
      setError(roomCheck.error);
      return;
    }

    if (mode === 'login') {
      const cleanUser = username.trim().toLowerCase().replace(/^@/, '');
      if (!cleanUser || !password) {
        setError('Informe seu @usuário e sua senha para recuperar seu perfil.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: cleanUser, password }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          error?: string;
          token?: string;
          account?: {
            profile: UserProfile;
            profiles?: UserProfile[];
            stickers: StickerItem[];
            likedPostIds: string[];
            settings?: Partial<AccountSettings>;
            posts?: SocialPost[];
            stories?: StoryItem[];
            followRelations?: FollowRelation[];
            notifications?: NotificationItem[];
            groups?: Record<string, GroupConfig>;
            messagesByRoom?: Record<string, ChatMessage[]>;
          };
        };
        if (!res.ok || !data.ok || !data.token || !data.account) {
          setError(data.error || 'Usuário ou senha inválidos.');
          setSubmitting(false);
          return;
        }
        onAuthSuccess({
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
          roomCode: roomCheck.roomCode,
          createGroupName: roomCheck.createGroupName,
        });
      } catch {
        setError('Falha ao conectar com o servidor do aplicativo.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Registration mode
    const identityCheck = validateUniqueIdentity(
      displayName,
      username,
      `reg-${Date.now()}`,
      profiles
    );
    if (!identityCheck.ok) {
      setError(identityCheck.error);
      return;
    }
    if (!pwdStrength.ok) {
      setError(`Crie uma senha forte. Falta: ${pwdStrength.unmet.join(', ')}.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: identityCheck.cleanName,
          username: identityCheck.cleanHandle,
          password,
          accentColor,
          isPrivate,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        error?: string;
        token?: string;
        account?: {
          profile: UserProfile;
          profiles?: UserProfile[];
          stickers: StickerItem[];
          likedPostIds: string[];
          settings?: Partial<AccountSettings>;
          posts?: SocialPost[];
          stories?: StoryItem[];
          followRelations?: FollowRelation[];
          notifications?: NotificationItem[];
          groups?: Record<string, GroupConfig>;
          messagesByRoom?: Record<string, ChatMessage[]>;
        };
      };
      if (!res.ok || !data.ok || !data.token || !data.account) {
        setError(data.error || 'Não foi possível criar sua conta.');
        setSubmitting(false);
        return;
      }
      onAuthSuccess({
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
        roomCode: roomCheck.roomCode,
        createGroupName: roomCheck.createGroupName,
      });
    } catch {
      setError('Falha ao conectar com o servidor do aplicativo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`min-h-[100dvh] w-full bg-background chat-pattern-dots text-foreground flex relative overflow-y-auto overflow-x-hidden ${
        isMobileLayout
          ? 'flex-col justify-start px-3.5 pt-[calc(0.875rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]'
          : 'items-start sm:items-center justify-center px-3.5 sm:p-8 pt-[calc(0.875rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]'
      }`}
    >
      <div
        className={`relative z-10 w-full items-stretch ${
          isMobileLayout
            ? 'max-w-[440px] mx-auto flex flex-col gap-3.5'
            : 'max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 my-2 sm:my-4'
        }`}
      >
        {/* Compact Mobile Brand Bar (above the fold on phones & forced mobile mode) */}
        <div
          className={`${
            isMobileLayout ? 'flex' : 'flex lg:hidden'
          } items-center justify-between gap-2.5 px-4 py-3 rounded-3xl bg-card/95 backdrop-blur-xl border border-border shadow-sm`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center font-bold text-base shadow-sm shrink-0">
              P
            </div>
            <div className="min-w-0">
              <span className="font-display text-lg font-bold tracking-tight block leading-none">
                Pappo®
              </span>
              <span className="text-[11px] text-muted-foreground block mt-0.5 truncate">
                Mensagens em tempo real
              </span>
            </div>
          </div>
          <span className="font-mono text-[10.5px] px-2.5 py-1 rounded-full bg-secondary border border-border text-muted-foreground whitespace-nowrap shrink-0">
            {vaultProfiles.length > 0
              ? `${vaultProfiles.length}/${maxAccounts} contas`
              : userAppId && userAppId !== 'USR-0000-0'
              ? userAppId
              : 'Wi-Fi · P2P'}
          </span>
        </div>

        {/* Editorial Left Column (desktop primary, compact footer card on mobile) */}
        <div
          className={`${
            isMobileLayout
              ? 'order-2 p-4 rounded-3xl'
              : 'order-2 lg:order-1 lg:col-span-5 p-5 sm:p-8 rounded-3xl'
          } flex flex-col justify-between bg-card border border-border shadow-lg`}
        >
          <div className={isMobileLayout ? 'hidden' : 'hidden lg:block'}>
            <div className="flex items-center justify-between gap-3 mb-7">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center font-bold text-lg shadow-sm">
                  P
                </div>
                <div>
                  <span className="font-display text-xl font-bold tracking-tight block leading-none">
                    Pappo®
                  </span>
                  <span className="text-[11px] text-muted-foreground block mt-0.5">
                    Mensagens em tempo real
                  </span>
                </div>
              </div>
              <span className="font-mono text-[11px] px-2.5 py-1 rounded-md bg-[var(--card2)] border border-[var(--line)] text-[var(--mut)] whitespace-nowrap shrink-0">
                {userAppId && userAppId !== 'USR-0000-0' ? userAppId : 'Mesh P2P'}
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance leading-tight mb-3">
              Conversas ao vivo, chamadas, busca de usuários e perfil completo.
            </h1>
            <p className="text-sm text-[var(--mut)] leading-relaxed mb-6">
              Entre com seu @usuário único e senha forte. O app busca automaticamente a rota mais rápida — Wi-Fi local, P2P direto ou WebSocket.
            </p>
          </div>

          <div className={isMobileLayout ? 'space-y-3' : 'space-y-4'}>
            <div
              className={`space-y-3 ${
                isMobileLayout ? '' : 'lg:pt-5 lg:border-t lg:border-[var(--line)]'
              }`}
            >
              <div className="flex items-start gap-3">
                <Server className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--acc)] shrink-0 mt-0.5" strokeWidth={1.75} />
                <div>
                  <p className="text-[13px] sm:text-sm font-semibold">Conexão inteligente em tempo real</p>
                  <p className="text-[11.5px] sm:text-xs text-[var(--mut)]">
                    Wi-Fi local / IP direto via WebRTC com troca automática e instantânea para WebSocket.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--acc)] shrink-0 mt-0.5" strokeWidth={1.75} />
                <div>
                  <p className="text-[13px] sm:text-sm font-semibold">Até {maxAccounts} contas salvas no app</p>
                  <p className="text-[11.5px] sm:text-xs text-[var(--mut)]">
                    Alterne entre seus perfis em um toque sem perder conversas, fundos ou configurações.
                  </p>
                </div>
              </div>
            </div>

            <PWAInstallButton compact />
          </div>
        </div>

        {/* Auth Form Right Column (first on mobile so it's immediately usable!) */}
        <div
          className={`${
            isMobileLayout
              ? 'order-1 p-4 rounded-3xl'
              : 'order-1 lg:order-2 lg:col-span-7 p-4 sm:p-8 rounded-3xl'
          } bg-card border border-border shadow-lg flex flex-col justify-center`}
        >
          {/* 1-Click Saved Device Accounts */}
          {vaultProfiles.length > 0 && onSelectDeviceAccount && (
            <div className="mb-4 p-3 rounded-2xl bg-[var(--card2)] border border-[var(--line)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--mut)]">
                  Contas salvas neste aparelho
                </p>
                <span className="text-[10.5px] font-mono font-semibold text-muted-foreground">
                  {vaultProfiles.length}/{maxAccounts}
                </span>
              </div>
              <div className={isMobileLayout ? 'space-y-1.5' : 'grid grid-cols-1 sm:grid-cols-2 gap-1.5'}>
                {vaultProfiles.map((prof) => (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => onSelectDeviceAccount(prof.id)}
                    className="w-full min-h-[48px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-2xl bg-[var(--card)] border border-[var(--line)] hover:border-[var(--acc)] active:scale-[0.99] text-left transition-all cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={prof.avatarUrl} name={prof.name} size="xs" />
                      <div className="min-w-0">
                        <span className="block text-[12.5px] font-semibold truncate leading-tight">
                          {prof.name}
                        </span>
                        <span className="block text-[10.5px] text-[var(--mut)] truncate">
                          @{prof.handle}
                        </span>
                      </div>
                    </div>
                    <span className="text-[10.5px] font-semibold px-2.5 py-1 rounded-full bg-secondary text-foreground shrink-0">
                      Entrar
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--card2)] rounded-2xl mb-4 border border-[var(--line)]">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer flex items-center justify-center gap-1.5 ${
                mode === 'register'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-[var(--mut)] hover:text-[var(--ink)]'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>Criar conta</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer flex items-center justify-center gap-1.5 ${
                mode === 'login'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-[var(--mut)] hover:text-[var(--ink)]'
              }`}
            >
              <Lock className="w-4 h-4" />
              <span>Entrar no seu perfil</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="access-display-name"
                  className="block text-xs font-medium text-[var(--mut)] mb-1"
                >
                  Seu nome único de exibição
                </label>
                <input
                  id="access-display-name"
                  type="text"
                  autoComplete="name"
                  enterKeyHint="next"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ex: Marina Duarte"
                  className="w-full min-h-[46px] px-4 py-2 rounded-2xl bg-[var(--card2)] border border-[var(--line)] text-[16px] sm:text-sm text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--acc)]"
                />
              </div>
            )}

            <div className={isMobileLayout ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 sm:grid-cols-2 gap-3'}>
              <div>
                <label
                  htmlFor="access-username"
                  className="block text-xs font-medium text-[var(--mut)] mb-1"
                >
                  @usuário único
                </label>
                <input
                  id="access-username"
                  type="text"
                  autoComplete="username"
                  enterKeyHint="next"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="@marina.duarte"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full min-h-[46px] px-4 py-2 rounded-2xl bg-[var(--card2)] border border-[var(--line)] font-mono text-[16px] sm:text-sm text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--acc)]"
                />
              </div>

              <div>
                <label
                  htmlFor="access-password"
                  className="block text-xs font-medium text-[var(--mut)] mb-1"
                >
                  {mode === 'register' ? 'Crie uma senha forte' : 'Sua senha'}
                </label>
                <div className="relative">
                  <input
                    id="access-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    enterKeyHint="done"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[46px] pl-4 pr-11 py-2 rounded-2xl bg-[var(--card2)] border border-[var(--line)] text-[16px] sm:text-sm text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--acc)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full flex items-center justify-center text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {mode === 'register' && (
              <div className="p-3.5 rounded-2xl bg-[var(--card2)] border border-[var(--line)] space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[var(--mut)]">Força da senha</span>
                  <span
                    className={`font-semibold ${
                      pwdStrength.ok
                        ? 'text-emerald-500'
                        : pwdStrength.score >= 3
                        ? 'text-amber-500'
                        : 'text-rose-500'
                    }`}
                  >
                    {pwdStrength.label}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <div
                      key={lvl}
                      className={`h-1.5 rounded-full transition-colors ${
                        pwdStrength.score >= lvl
                          ? pwdStrength.ok
                            ? 'bg-emerald-500'
                            : 'bg-amber-500'
                          : 'bg-[var(--line)]'
                      }`}
                    />
                  ))}
                </div>
                {pwdStrength.unmet.length > 0 && (
                  <p className="text-[11px] text-[var(--mut)]">
                    Falta: {pwdStrength.unmet.join(' · ')}
                  </p>
                )}

                <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-medium text-[var(--mut)]">Sua cor no chat:</span>
                  <div className="flex items-center gap-1.5">
                    {PERSONAL_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setAccentColor(c.hex)}
                        aria-label={`Cor ${c.label}`}
                        style={{ backgroundColor: c.hex }}
                        className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                          accentColor === c.hex
                            ? 'scale-110 ring-2 ring-offset-2 ring-[var(--ink)] ring-offset-[var(--card2)]'
                            : ''
                        }`}
                      >
                        {accentColor === c.hex && <Check className="w-3 h-3 text-white" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-1.5 border-t border-[var(--line)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <Lock className="w-3.5 h-3.5 text-[var(--acc)]" />
                    <span className="font-medium">
                      {isPrivate ? 'Conta Privada (aprovar seguidores)' : 'Conta Pública (aberta)'}
                    </span>
                  </div>
                  <div className="inline-flex p-0.5 rounded-full bg-[var(--card)] border border-[var(--line)] text-[10px]">
                    <button
                      type="button"
                      onClick={() => setIsPrivate(true)}
                      className={`px-2.5 py-1 rounded-full font-semibold cursor-pointer ${
                        isPrivate ? 'pappo-grad text-white' : 'text-[var(--mut)]'
                      }`}
                    >
                      Privada
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPrivate(false)}
                      className={`px-2.5 py-1 rounded-full font-semibold cursor-pointer ${
                        !isPrivate ? 'pappo-grad text-white' : 'text-[var(--mut)]'
                      }`}
                    >
                      Pública
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Initial Entry / Room Connection Selector */}
            <div className="pt-1 space-y-2.5">
              <div className={isMobileLayout ? 'space-y-1.5' : 'flex flex-wrap items-center justify-between gap-2'}>
                <span className="text-xs font-medium text-[var(--mut)] block">
                  Destino inicial
                </span>
                <div
                  className={`p-0.5 rounded-full bg-[var(--card2)] border border-[var(--line)] text-[11px] ${
                    isMobileLayout ? 'grid grid-cols-3 w-full' : 'inline-flex'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setRoomAction('profile')}
                    className={`min-h-[34px] px-2.5 py-1 rounded-full font-semibold cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${
                      roomAction === 'profile'
                        ? 'bg-[var(--card)] text-[var(--ink)] shadow-sm'
                        : 'text-[var(--mut)]'
                    }`}
                  >
                    <User className="w-3 h-3 shrink-0" />
                    <span>Perfil</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomAction('join')}
                    className={`min-h-[34px] px-2.5 py-1 rounded-full font-semibold cursor-pointer whitespace-nowrap ${
                      roomAction === 'join'
                        ? 'bg-[var(--card)] text-[var(--ink)] shadow-sm'
                        : 'text-[var(--mut)]'
                    }`}
                  >
                    Por código
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomAction('create')}
                    className={`min-h-[34px] px-2.5 py-1 rounded-full font-semibold cursor-pointer whitespace-nowrap ${
                      roomAction === 'create'
                        ? 'bg-[var(--card)] text-[var(--ink)] shadow-sm'
                        : 'text-[var(--mut)]'
                    }`}
                  >
                    Criar grupo
                  </button>
                </div>
              </div>

              {roomAction === 'join' && (
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[var(--mut)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="access-room-code"
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="PLS-2026-AR"
                    className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-2xl bg-[var(--card2)] border border-[var(--line)] font-mono text-sm tracking-wider text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--acc)]"
                  />
                </div>
              )}

              {roomAction === 'create' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="relative">
                    <Users className="w-4 h-4 text-[var(--mut)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="create-group-name"
                      type="text"
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      placeholder="Nome do novo grupo"
                      className="w-full min-h-[42px] pl-10 pr-3 py-2 rounded-2xl bg-[var(--card2)] border border-[var(--line)] text-sm text-[var(--ink)]"
                    />
                  </div>
                  <div className="px-3 py-2 rounded-2xl bg-[var(--card2)] border border-[var(--line)] flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[var(--acc)]">
                      {generatedCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => setGeneratedCode(generateRoomCode('PLS'))}
                      className="text-[11px] font-semibold text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
                    >
                      Outro
                    </button>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <p className="text-xs font-medium text-rose-500 bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 rounded-2xl">
                {error}
              </p>
            )}

            {importNotice && (
              <p className="text-xs font-medium text-emerald-500 bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 rounded-2xl">
                {importNotice}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] px-5 py-3 rounded-full bg-primary hover:opacity-90 disabled:opacity-60 text-primary-foreground text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
            >
              {mode === 'login' ? (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{submitting ? 'Recuperando perfil...' : 'Entrar e recuperar conta'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>{submitting ? 'Criando perfil...' : 'Criar conta e continuar'}</span>
                </>
              )}
            </button>

            {onImportBackupJson && (
              <div className="flex items-center justify-center pt-1">
                <input
                  ref={backupInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => backupInputRef.current?.click()}
                  className="text-xs font-medium text-[var(--mut)] hover:text-[var(--ink)] flex items-center gap-1.5 py-1 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importar backup JSON do dispositivo</span>
                </button>
              </div>
            )}

            {hasSavedDeviceAccount && onQuickContinueLocal && (
              <button
                type="button"
                onClick={() => {
                  const clean = normalizeRoomCode(codeInput) || defaultCode;
                  onQuickContinueLocal(clean, userName || `@${userHandle}` || currentUserId);
                }}
                className="w-full py-1.5 text-xs font-medium text-[var(--mut)] hover:text-[var(--ink)] transition-colors cursor-pointer"
              >
                Continuar com perfil salvo neste dispositivo ({userName})
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};

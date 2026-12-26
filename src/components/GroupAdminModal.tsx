import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Camera,
  Check,
  Clock,
  Copy,
  Crown,
  Download,
  ImagePlus,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  MessageCircle,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  User,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  GroupConfig,
  GroupCustomWallpaper,
  PeerNode,
  UserProfile,
} from '../types/app';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';
import { generateRoomCode } from '../utils/meshProtocol';
import { planNeuralMeshTopology } from '../utils/neuralMeshEngine';
import {
  GROUP_CATEGORY_SUGGESTIONS,
  GROUP_COVER_PRESETS,
  MAX_MEMBER_OPTIONS,
  SLOW_MODE_OPTIONS,
  buildGroupInviteCard,
  canAddMembersToGroup,
  canEditGroupInfo,
  filterGroupMembers,
  getActiveGroupMemberIds,
  getGroupAdminsList,
  getGroupCoverStyle,
  getGroupProtectionSummary,
  isGroupCreator,
  sanitizeGroupCustomWallpaper,
  sanitizeGroupTags,
  uploadGroupImageFile,
  type GroupMemberFilter,
} from '../utils/groupManager';
import { PAPPO_WALLPAPERS } from '../utils/pappoTools';

interface GroupAdminModalProps {
  group: GroupConfig;
  peers: PeerNode[];
  globalPeers?: PeerNode[];
  globalHostPeerId?: string | null;
  profiles: Record<string, UserProfile>;
  currentUserId: string;
  currentPeerId: string;
  isCurrentUserAdmin: boolean;
  connectionStatus: 'connecting' | 'connected' | 'reconnecting';
  initialTab?: GroupStudioTab;
  onClose: () => void;
  onUpdateGroup: (updated: GroupConfig) => void;
  onTransferHost: (targetPeerId: string) => void;
  onSwitchRoomCode: (newCode: string) => void;
  onOpenRoomSwitcher: () => void;
  onStartPrivateChat: (userId: string) => void;
  onOpenProfile: (userId: string) => void;
  onLeaveGroup: (roomCode: string) => void;
  onDeleteGroup: (roomCode: string) => void;
}

export type GroupStudioTab = 'overview' | 'members' | 'visual' | 'tools' | 'network';

const ACCENT_OPTIONS: { id: GroupConfig['accentColor']; label: string; swatch: string }[] = [
  { id: 'emerald', label: 'Esmeralda', swatch: 'bg-emerald-600' },
  { id: 'blue', label: 'Azul', swatch: 'bg-blue-600' },
  { id: 'indigo', label: 'Índigo', swatch: 'bg-indigo-600' },
  { id: 'rose', label: 'Rosa', swatch: 'bg-rose-600' },
  { id: 'amber', label: 'Âmbar', swatch: 'bg-amber-600' },
  { id: 'zinc', label: 'Grafite', swatch: 'bg-zinc-700' },
];

const THEME_EMOJIS = ['💬', '✨', '🔥', '🎨', '🎮', '🎧', '📸', '🚀', '🏆', '☕', '📚', '💼'];

const DISAPPEAR_OPTIONS: { label: string; sec: number }[] = [
  { label: 'Desativado', sec: 0 },
  { label: '24 horas', sec: 86400 },
  { label: '7 dias', sec: 604800 },
];

const COLOR_SWATCHES = ['#0f172a', '#064e3b', '#1e1b4b', '#4c0519', '#1c1917', '#0c4a6e', '#f1f5f9', '#fef3c7'];

export const GroupAdminModal: React.FC<GroupAdminModalProps> = ({
  group,
  peers,
  globalPeers = [],
  globalHostPeerId,
  profiles,
  currentUserId,
  currentPeerId,
  isCurrentUserAdmin,
  connectionStatus,
  initialTab = 'overview',
  onClose,
  onUpdateGroup,
  onTransferHost,
  onSwitchRoomCode,
  onOpenRoomSwitcher,
  onStartPrivateChat,
  onOpenProfile,
  onLeaveGroup,
  onDeleteGroup,
}) => {
  const isGroup = group.kind === 'group';
  const isCreator = isGroupCreator(group, currentUserId);
  const canEditInfo = canEditGroupInfo(group, currentUserId);
  const canAddMembers = canAddMembersToGroup(group, currentUserId);

  const [tab, setTab] = useState<GroupStudioTab>(initialTab);
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description);
  const [rules, setRules] = useState(group.rules || '');
  const [pinnedAnnouncement, setPinnedAnnouncement] = useState(group.pinnedAnnouncement || '');
  const [themeEmoji, setThemeEmoji] = useState(group.themeEmoji || '💬');
  const [avatarUrl, setAvatarUrl] = useState(group.avatarUrl || '');
  const [coverUrl, setCoverUrl] = useState(group.coverUrl || '');
  const [coverPreset, setCoverPreset] = useState(group.coverPreset || GROUP_COVER_PRESETS[0].id);
  const [accentColor, setAccentColor] = useState<GroupConfig['accentColor']>(group.accentColor);
  const [tags, setTags] = useState<string[]>(group.tags || []);
  const [customTagInput, setCustomTagInput] = useState('');

  const [customWallpaper, setCustomWallpaper] = useState<GroupCustomWallpaper>(
    group.customWallpaper || {
      type: 'preset',
      presetId: 'default',
      pattern: 'none',
      dim: 0,
      blur: 0,
      fit: 'cover',
    }
  );

  const [allowMedia, setAllowMedia] = useState(group.allowMedia);
  const [allowCalls, setAllowCalls] = useState(group.allowCalls);
  const [adminOnly, setAdminOnly] = useState(Boolean(group.adminOnly));
  const [onlyAdminsEditInfo, setOnlyAdminsEditInfo] = useState(group.onlyAdminsEditInfo !== false);
  const [onlyAdminsAddMembers, setOnlyAdminsAddMembers] = useState(Boolean(group.onlyAdminsAddMembers));
  const [inviteLocked, setInviteLocked] = useState(Boolean(group.inviteLocked));
  const [slowModeSec, setSlowModeSec] = useState(group.slowModeSec || 0);
  const [maxMembers, setMaxMembers] = useState(group.maxMembers || 0);
  const [disappearSec, setDisappearSec] = useState(group.disappearSec || 0);

  const [creatorId, setCreatorId] = useState(group.creatorId);
  const [adminIds, setAdminIds] = useState<string[]>(group.adminIds || []);
  const [memberIds, setMemberIds] = useState<string[]>(() => getActiveGroupMemberIds(group));
  const [removedMemberIds, setRemovedMemberIds] = useState<string[]>(group.removedMemberIds || []);
  const [memberNicknames, setMemberNicknames] = useState<Record<string, string>>(
    group.memberNicknames || {}
  );
  const [editingNickId, setEditingNickId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberFilter, setMemberFilter] = useState<GroupMemberFilter>('all');
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [confirmKickId, setConfirmKickId] = useState<string | null>(null);
  const [confirmTransferId, setConfirmTransferId] = useState<string | null>(null);

  const [uploading, setUploading] = useState<'avatar' | 'cover' | 'wallpaper' | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | 'card' | null>(null);
  const [confirmGroupAction, setConfirmGroupAction] = useState<'leave' | 'delete' | null>(null);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const wpInputRef = useRef<HTMLInputElement>(null);

  const isDeviceHost = peers.find((p) => p.peerId === currentPeerId)?.isHost ?? false;
  const dmPartnerId =
    group.kind === 'dm'
      ? group.dmParticipantIds?.find((id) => id !== currentUserId)
      : undefined;
  const dmPartnerProfile = dmPartnerId ? profiles[dmPartnerId] : undefined;
  const dmDisplayTitle = dmPartnerProfile?.name || group.name;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const draftGroupForHelpers = useMemo<GroupConfig>(
    () => ({
      ...group,
      creatorId,
      adminIds,
      memberIds,
      removedMemberIds,
    }),
    [group, creatorId, adminIds, memberIds, removedMemberIds]
  );

  const adminsList = useMemo(
    () => getGroupAdminsList(draftGroupForHelpers, profiles),
    [draftGroupForHelpers, profiles]
  );

  const onlineUserIds = useMemo(() => {
    const set = new Set<string>([currentUserId]);
    for (const p of peers) if (p.userId) set.add(p.userId);
    for (const p of globalPeers) if (p.userId) set.add(p.userId);
    return set;
  }, [currentUserId, peers, globalPeers]);

  const visibleMemberProfiles = useMemo(
    () =>
      filterGroupMembers({
        memberIds,
        creatorId,
        adminIds,
        profiles,
        onlineUserIds,
        memberNicknames,
        query: memberSearch,
        filter: memberFilter,
      }),
    [memberIds, creatorId, adminIds, profiles, onlineUserIds, memberNicknames, memberSearch, memberFilter]
  );

  const onlineMembersCount = useMemo(
    () => memberIds.filter((uid) => onlineUserIds.has(uid)).length,
    [memberIds, onlineUserIds]
  );

  const protectionBadges = useMemo(
    () =>
      getGroupProtectionSummary({
        ...group,
        adminOnly,
        onlyAdminsEditInfo,
        onlyAdminsAddMembers,
        inviteLocked,
        slowModeSec,
        maxMembers,
        allowMedia,
        allowCalls,
        disappearSec,
      }),
    [
      group,
      adminOnly,
      onlyAdminsEditInfo,
      onlyAdminsAddMembers,
      inviteLocked,
      slowModeSec,
      maxMembers,
      allowMedia,
      allowCalls,
      disappearSec,
    ]
  );

  const addableContacts = useMemo(() => {
    const activeSet = new Set(memberIds);
    const q = memberSearch.trim().toLowerCase();
    return Object.values(profiles).filter((prof) => {
      if (activeSet.has(prof.id)) return false;
      if (!q) return true;
      return (
        prof.name.toLowerCase().includes(q) ||
        prof.handle.toLowerCase().includes(q) ||
        prof.appId.toLowerCase().includes(q)
      );
    });
  }, [profiles, memberIds, memberSearch]);

  const buildUpdatedGroup = (): GroupConfig => {
    const cleanNicknames: Record<string, string> = {};
    for (const [uid, nick] of Object.entries(memberNicknames)) {
      const trimmed = nick.trim();
      if (trimmed) cleanNicknames[uid] = trimmed.slice(0, 32);
    }
    const sanitizedWp = sanitizeGroupCustomWallpaper(customWallpaper);
    const hasCustomWp =
      sanitizedWp &&
      ((sanitizedWp.type === 'image' && Boolean(sanitizedWp.image)) ||
        (sanitizedWp.type === 'color' && Boolean(sanitizedWp.color)) ||
        (sanitizedWp.type === 'preset' && sanitizedWp.presetId !== 'default') ||
        (sanitizedWp.pattern && sanitizedWp.pattern !== 'none'));
    return {
      ...group,
      name: name.trim().slice(0, 64) || group.name,
      description: description.trim().slice(0, 280),
      rules: rules.trim().slice(0, 1000),
      pinnedAnnouncement: pinnedAnnouncement.trim().slice(0, 240),
      themeEmoji,
      avatarUrl,
      coverUrl,
      coverPreset,
      accentColor,
      tags: sanitizeGroupTags(tags),
      customWallpaper: hasCustomWp ? sanitizedWp : undefined,
      allowMedia,
      allowCalls,
      adminOnly,
      onlyAdminsEditInfo,
      onlyAdminsAddMembers,
      inviteLocked,
      slowModeSec,
      maxMembers,
      disappearSec: disappearSec > 0 ? disappearSec : undefined,
      creatorId,
      adminIds: Array.from(new Set([creatorId, ...adminIds])).filter(Boolean),
      memberIds: Array.from(new Set([creatorId, ...memberIds])).filter(Boolean),
      removedMemberIds: removedMemberIds.filter((id) => id !== creatorId),
      memberNicknames: cleanNicknames,
      updatedAt: Date.now(),
    };
  };

  const handleSave = (closeAfter: boolean = true) => {
    if (!canEditInfo && !isCurrentUserAdmin && !canAddMembers) {
      if (closeAfter) onClose();
      return;
    }
    onUpdateGroup(buildUpdatedGroup());
    if (closeAfter) onClose();
  };

  const copyAccess = async (type: 'code' | 'link' | 'card') => {
    const value =
      type === 'code'
        ? group.roomCode
        : type === 'link'
        ? `${window.location.origin}/?code=${encodeURIComponent(group.roomCode)}`
        : buildGroupInviteCard(buildUpdatedGroup(), window.location.origin);
    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleImagePick = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'avatar' | 'cover' | 'wallpaper'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canEditInfo) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Selecione uma imagem válida (PNG, JPG ou WebP).');
      return;
    }
    setUploadError('');
    setUploading(kind);
    try {
      const url = await uploadGroupImageFile(file, kind);
      if (kind === 'avatar') setAvatarUrl(url);
      else if (kind === 'cover') setCoverUrl(url);
      else {
        setCustomWallpaper((prev) => ({
          ...prev,
          type: 'image',
          image: url,
          dim: prev.dim || 24,
        }));
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Erro ao enviar imagem.');
    } finally {
      setUploading(null);
    }
  };

  const toggleCoAdmin = (uid: string) => {
    if (!isCreator || uid === creatorId) return;
    setAdminIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const addMember = (uid: string) => {
    if (!canAddMembers || !uid) return;
    if (maxMembers > 0 && memberIds.length >= maxMembers && !memberIds.includes(uid)) return;
    setMemberIds((prev) => (prev.includes(uid) ? prev : [...prev, uid]));
    setRemovedMemberIds((prev) => prev.filter((id) => id !== uid));
  };

  const removeMember = (uid: string) => {
    if (!isCurrentUserAdmin || uid === creatorId) return;
    setMemberIds((prev) => prev.filter((id) => id !== uid));
    setAdminIds((prev) => prev.filter((id) => id !== uid));
    setRemovedMemberIds((prev) => (prev.includes(uid) ? prev : [...prev, uid]));
    setConfirmKickId(null);
  };

  const transferOwnership = (uid: string) => {
    if (!isCreator || uid === creatorId || !memberIds.includes(uid)) return;
    setCreatorId(uid);
    setAdminIds((prev) => Array.from(new Set([...prev, uid, currentUserId])));
    setConfirmTransferId(null);
  };

  const toggleTag = (tag: string) => {
    if (!canEditInfo) return;
    setTags((prev) => {
      const exists = prev.some((t) => t.toLowerCase() === tag.toLowerCase());
      if (exists) return prev.filter((t) => t.toLowerCase() !== tag.toLowerCase());
      if (prev.length >= 6) return prev;
      return [...prev, tag];
    });
  };

  const addCustomTag = () => {
    if (!canEditInfo) return;
    const cleaned = customTagInput.trim();
    if (!cleaned) return;
    setTags((prev) => sanitizeGroupTags([...prev, cleaned]));
    setCustomTagInput('');
  };

  const handleExportGroupJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      group: {
        ...buildUpdatedGroup(),
        admins: adminsList.map((a) => ({
          userId: a.userId,
          name: a.profile?.name || a.userId,
          role: a.isCreator ? 'creator' : 'admin',
        })),
      },
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `pappo-grupo-${group.roomCode.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const coverBgStyle: React.CSSProperties =
    isGroup && coverUrl
      ? {
          backgroundImage: `linear-gradient(to top, rgba(0,0,0,0.72), rgba(0,0,0,0.18)), url("${coverUrl}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : {
          background: getGroupCoverStyle({ coverUrl, coverPreset, accentColor }),
        };

  const wpPreviewStyle: React.CSSProperties = (() => {
    const st: React.CSSProperties = {};
    if (customWallpaper.type === 'image' && customWallpaper.image) {
      st.backgroundImage = `url("${customWallpaper.image}")`;
      st.backgroundSize =
        customWallpaper.fit === 'tile'
          ? '120px auto'
          : customWallpaper.fit === 'contain'
          ? 'contain'
          : 'cover';
      st.backgroundRepeat = customWallpaper.fit === 'tile' ? 'repeat' : 'no-repeat';
      st.backgroundPosition = 'center';
    } else if (customWallpaper.type === 'color' && customWallpaper.color) {
      st.backgroundColor = customWallpaper.color;
    } else {
      const preset =
        PAPPO_WALLPAPERS.find((p) => p.id === customWallpaper.presetId) || PAPPO_WALLPAPERS[0];
      if (preset.css) st.background = preset.css;
      else st.backgroundColor = 'var(--bg)';
    }
    return st;
  })();

  const hasEditablePrivileges = canEditInfo || isCurrentUserAdmin || canAddMembers;

  return (
    <div
      role="dialog"
      aria-label="Perfil e gestão do grupo"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full h-full sm:h-auto sm:max-w-2xl sm:max-h-[90vh] flex flex-col sm:rounded-[28px] bg-[var(--card)] border-0 sm:border border-[var(--line)] text-[var(--ink)] shadow-2xl overflow-hidden">
        {/* Hidden image pickers */}
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => void handleImagePick(e, 'avatar')}
        />
        <input
          ref={coverInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => void handleImagePick(e, 'cover')}
        />
        <input
          ref={wpInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => void handleImagePick(e, 'wallpaper')}
        />

        {/* HERO COVER BANNER + PROFILE PHOTO */}
        <div className="shrink-0 relative">
          <div className="h-32 sm:h-36 p-3.5 sm:p-4 flex items-start justify-between" style={coverBgStyle}>
            <div className="flex items-center gap-1.5">
              {canEditInfo && isGroup && (
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  disabled={uploading === 'cover'}
                  className="h-8 px-3 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md text-white text-[11px] font-semibold flex items-center gap-1.5 border border-white/20 cursor-pointer"
                >
                  {uploading === 'cover' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" />
                  )}
                  <span>{coverUrl ? 'Trocar capa' : 'Alterar capa'}</span>
                </button>
              )}
              {isGroup && inviteLocked && (
                <span className="h-8 px-2.5 rounded-full bg-amber-500/85 text-white text-[10.5px] font-bold flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  <span>Convite trancado</span>
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar perfil do grupo"
              className="w-9 h-9 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-md text-white border border-white/20 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-4 sm:px-6 pb-3 -mt-9 flex items-end justify-between gap-3">
            <div className="flex items-end gap-3 min-w-0">
              <div className="relative shrink-0">
                <div className="rounded-full ring-4 ring-[var(--card)] shadow-lg">
                  <Avatar
                    src={isGroup ? avatarUrl : dmPartnerProfile?.avatarUrl || avatarUrl}
                    name={isGroup ? name : dmDisplayTitle}
                    size="xl"
                  />
                </div>
                {canEditInfo && isGroup && (
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={uploading === 'avatar'}
                    aria-label="Alterar foto do grupo"
                    title="Alterar foto de perfil do grupo"
                    className="absolute bottom-0 right-0 h-8 w-8 rounded-full bg-primary text-primary-foreground border-2 border-[var(--card)] shadow flex items-center justify-center cursor-pointer hover:opacity-90"
                  >
                    {uploading === 'avatar' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
              <div className="min-w-0 pb-0.5">
                <h2 className="font-display text-base sm:text-lg font-bold truncate flex items-center gap-1.5">
                  {isGroup && <span>{themeEmoji}</span>}
                  <span>{isGroup ? name : dmDisplayTitle}</span>
                </h2>
                <p className="text-[11px] text-[var(--mut)] truncate flex items-center gap-1.5 flex-wrap">
                  <span>
                    {isGroup
                      ? `${memberIds.length} ${memberIds.length === 1 ? 'membro' : 'membros'} · ${adminsList.length} ${adminsList.length === 1 ? 'admin' : 'admins'}`
                      : connectionStatus === 'connected'
                      ? 'Conectado em tempo real'
                      : 'Sincronizando...'}
                  </span>
                  {isGroup && isCreator && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold">
                      Você é o Criador
                    </span>
                  )}
                  {isGroup && !isCreator && isCurrentUserAdmin && (
                    <span className="px-1.5 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold">
                      Você é Admin
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="px-4 sm:px-6 pb-2.5 border-b border-[var(--line)] flex flex-wrap items-center gap-1.5">
            {([
              { id: 'overview', label: 'Visão Geral', icon: Sparkles },
              { id: 'members', label: `Membros (${memberIds.length})`, icon: Users },
              { id: 'visual', label: 'Visual', icon: Palette },
              { id: 'tools', label: 'Ferramentas', icon: Shield },
              { id: 'network', label: 'Conexão', icon: Server },
            ] as const).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`h-8 px-2.5 sm:px-3 rounded-full text-[11px] sm:text-[11.5px] font-semibold flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-[var(--card2)] text-[var(--mut)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4 scrollbar-thin">
          {uploadError && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
              {uploadError}
            </div>
          )}

          {/* TAB 1: OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-4">
              {/* Admins Highlight Strip (VISIBLE TO EVERYONE) */}
              {isGroup && adminsList.length > 0 && (
                <section className="rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-3.5 space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--mut)] flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-amber-500" />
                    <span>Administradores do grupo</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {adminsList.map(({ userId, profile, isCreator: isCr }) => {
                      const label = profile?.name || `Usuário ${userId.slice(0, 6)}`;
                      return (
                        <button
                          key={userId}
                          type="button"
                          onClick={() => {
                            onOpenProfile(userId);
                            onClose();
                          }}
                          className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full bg-[var(--card)] border border-[var(--line)] hover:border-primary/60 text-xs cursor-pointer transition-colors"
                        >
                          <Avatar src={profile?.avatarUrl || ''} name={label} size="xs" />
                          <span className="font-semibold">{label}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold flex items-center gap-0.5 ${
                              isCr
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-primary/15 text-primary'
                            }`}
                          >
                            {isCr ? <Crown className="w-2.5 h-2.5" /> : <ShieldCheck className="w-2.5 h-2.5" />}
                            <span>{isCr ? 'Criador' : 'Admin'}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Pinned Announcement */}
              {(pinnedAnnouncement || isCurrentUserAdmin) && isGroup && (
                <section className="rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold flex items-center gap-1.5 text-amber-500">
                      <Megaphone className="w-3.5 h-3.5" />
                      <span>Aviso fixado do grupo</span>
                    </p>
                    {isCurrentUserAdmin && pinnedAnnouncement && (
                      <button
                        type="button"
                        onClick={() => setPinnedAnnouncement('')}
                        className="text-[11px] font-medium text-rose-500 hover:underline cursor-pointer"
                      >
                        Limpar aviso
                      </button>
                    )}
                  </div>
                  {isCurrentUserAdmin ? (
                    <input
                      type="text"
                      maxLength={240}
                      value={pinnedAnnouncement}
                      onChange={(e) => setPinnedAnnouncement(e.target.value)}
                      placeholder="Ex: Reunião hoje às 20h · Sem links externos..."
                      className="w-full h-10 px-3 rounded-xl bg-[var(--card)] border border-[var(--line)] text-xs focus:outline-none focus:border-primary"
                    />
                  ) : (
                    <p className="text-xs text-[var(--ink)] leading-relaxed">{pinnedAnnouncement}</p>
                  )}
                </section>
              )}

              {/* Name, Description, Emoji, Rules */}
              <section className="rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--mut)]">
                    Informações do grupo
                  </h3>
                  {!canEditInfo && (
                    <span className="text-[11px] text-[var(--mut)]">Somente admins editam</span>
                  )}
                </div>

                <div className="space-y-2.5">
                  <div>
                    <label htmlFor="grp-name" className="block text-[11px] font-medium text-[var(--mut)] mb-1">
                      Nome
                    </label>
                    <input
                      id="grp-name"
                      type="text"
                      maxLength={64}
                      disabled={!canEditInfo}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[var(--card)] border border-[var(--line)] text-sm disabled:opacity-65 focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="grp-desc" className="block text-[11px] font-medium text-[var(--mut)] mb-1">
                      Descrição
                    </label>
                    <textarea
                      id="grp-desc"
                      rows={2}
                      maxLength={280}
                      disabled={!canEditInfo}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--card)] border border-[var(--line)] text-sm disabled:opacity-65 focus:outline-none focus:border-primary resize-none"
                    />
                  </div>
                </div>

                {isGroup && (
                  <>
                    <div>
                      <p className="text-[11px] font-medium text-[var(--mut)] mb-1.5">Ícone tema</p>
                      <div className="flex flex-wrap gap-1.5">
                        {THEME_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            disabled={!canEditInfo}
                            onClick={() => setThemeEmoji(em)}
                            className={`w-8 h-8 rounded-full text-sm flex items-center justify-center border cursor-pointer disabled:opacity-60 ${
                              themeEmoji === em
                                ? 'border-primary bg-primary/15 scale-110'
                                : 'border-[var(--line)] bg-[var(--card)]'
                            }`}
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="grp-rules" className="block text-[11px] font-medium text-[var(--mut)] mb-1">
                        Regras do grupo
                      </label>
                      <textarea
                        id="grp-rules"
                        rows={3}
                        maxLength={1000}
                        disabled={!canEditInfo}
                        value={rules}
                        onChange={(e) => setRules(e.target.value)}
                        placeholder="Ex: Respeito mútuo, evitar spam, avisar antes de ligar..."
                        className="w-full px-3 py-2 rounded-xl bg-[var(--card)] border border-[var(--line)] text-xs disabled:opacity-65 focus:outline-none focus:border-primary resize-none"
                      />
                    </div>

                    {/* Tags */}
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-[var(--mut)]">
                        Tags ({tags.length}/6)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {(canEditInfo ? GROUP_CATEGORY_SUGGESTIONS : tags).map((cat) => {
                          const active = tags.some((t) => t.toLowerCase() === cat.toLowerCase());
                          return (
                            <button
                              key={cat}
                              type="button"
                              disabled={!canEditInfo}
                              onClick={() => toggleTag(cat)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer disabled:cursor-default ${
                                active
                                  ? 'bg-primary text-primary-foreground border-transparent'
                                  : 'bg-[var(--card)] border-[var(--line)] text-[var(--mut)]'
                              }`}
                            >
                              {cat}
                            </button>
                          );
                        })}
                      </div>
                      {canEditInfo && (
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <input
                            type="text"
                            maxLength={20}
                            value={customTagInput}
                            onChange={(e) => setCustomTagInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addCustomTag();
                              }
                            }}
                            placeholder="Nova tag..."
                            className="flex-1 h-8 px-3 rounded-xl bg-[var(--card)] border border-[var(--line)] text-xs focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={addCustomTag}
                            className="h-8 px-3 rounded-xl bg-[var(--card)] border border-[var(--line)] text-xs font-semibold flex items-center gap-1 cursor-pointer hover:border-primary"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </section>

              {/* Access Code & Invite Card */}
              <section className="rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-medium text-[var(--mut)] flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Código de acesso ao chat</span>
                    </p>
                    <p className="font-mono text-xl font-bold tracking-wider text-primary mt-0.5">
                      {group.roomCode}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void copyAccess('code')}
                      className="h-9 px-3 rounded-full bg-[var(--card)] border border-[var(--line)] text-xs font-semibold flex items-center gap-1.5 hover:border-primary cursor-pointer"
                    >
                      {copiedType === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedType === 'code' ? 'Copiado' : 'Código'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyAccess('link')}
                      className="h-9 px-3 rounded-full bg-[var(--card)] border border-[var(--line)] text-xs font-semibold flex items-center gap-1.5 hover:border-primary cursor-pointer"
                    >
                      {copiedType === 'link' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Link2 className="w-3.5 h-3.5" />}
                      <span>{copiedType === 'link' ? 'Copiado' : 'Link'}</span>
                    </button>
                    {isGroup && (
                      <button
                        type="button"
                        onClick={() => void copyAccess('card')}
                        className="h-9 px-3 rounded-full bg-[var(--card)] border border-[var(--line)] text-xs font-semibold flex items-center gap-1.5 hover:border-primary cursor-pointer"
                      >
                        {copiedType === 'card' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedType === 'card' ? 'Convite copiado' : 'Convite completo'}</span>
                      </button>
                    )}
                    {isCurrentUserAdmin && (
                      <button
                        type="button"
                        onClick={() => onSwitchRoomCode(generateRoomCode('PLS'))}
                        className="h-9 px-3 rounded-full bg-[var(--card)] border border-[var(--line)] text-xs font-semibold flex items-center gap-1.5 hover:border-primary cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Novo código</span>
                      </button>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: MEMBERS */}
          {tab === 'members' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-[var(--mut)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Buscar membros..."
                    className="w-full h-9 pl-9 pr-3 rounded-full bg-[var(--card2)] border border-[var(--line)] text-xs focus:outline-none focus:border-primary"
                  />
                </div>
                {isGroup && canAddMembers && (
                  <button
                    type="button"
                    onClick={() => setShowAddMembers((v) => !v)}
                    className={`h-9 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                      showAddMembers
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-[var(--card2)] border border-[var(--line)] hover:border-primary'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{showAddMembers ? 'Fechar lista' : 'Adicionar'}</span>
                  </button>
                )}
              </div>

              {isGroup && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {([
                    { id: 'all', label: `Todos (${memberIds.length})` },
                    { id: 'admins', label: `Admins (${adminsList.length})` },
                    { id: 'online', label: `Online (${onlineMembersCount})` },
                  ] as const).map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setMemberFilter(chip.id)}
                      className={`h-7 px-3 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                        memberFilter === chip.id
                          ? 'bg-primary text-primary-foreground border-transparent'
                          : 'bg-[var(--card2)] border-[var(--line)] text-[var(--mut)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}

              {showAddMembers && isGroup && canAddMembers && (
                <div className="rounded-2xl bg-[var(--card2)] border border-primary/30 p-3 space-y-2">
                  <p className="text-[11px] font-semibold text-primary">
                    Adicionar contatos ao grupo
                    {maxMembers > 0 ? ` (${memberIds.length}/${maxMembers})` : ''}
                  </p>
                  {addableContacts.length === 0 ? (
                    <p className="text-xs text-[var(--mut)]">
                      Todos os contatos salvos já estão no grupo. Compartilhe o código{' '}
                      <span className="font-mono font-semibold">{group.roomCode}</span> para convidar mais pessoas.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto scrollbar-thin">
                      {addableContacts.map((prof) => (
                        <div
                          key={prof.id}
                          className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--card)] border border-[var(--line)]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar src={prof.avatarUrl} name={prof.name} size="sm" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{prof.name}</p>
                              <p className="text-[10.5px] text-[var(--mut)] truncate">@{prof.handle}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={maxMembers > 0 && memberIds.length >= maxMembers}
                            onClick={() => addMember(prof.id)}
                            className="h-7 px-3 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold disabled:opacity-50 cursor-pointer shrink-0"
                          >
                            Adicionar
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                {visibleMemberProfiles.map(({ id: memberId, profile }) => {
                  const isMe = memberId === currentUserId;
                  const livePeer = peers.find((p) => p.userId === memberId);
                  const memberName = profile?.name || `Usuário ${memberId.slice(0, 6)}`;
                  const memberHandle = profile?.handle || 'membro';
                  const memberIsCreator = memberId === creatorId;
                  const memberIsAdmin = memberIsCreator || adminIds.includes(memberId);
                  const nick = memberNicknames[memberId];

                  return (
                    <div
                      key={memberId}
                      className="p-3 rounded-2xl bg-[var(--card2)] border border-[var(--line)] space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="relative shrink-0">
                            <Avatar
                              src={profile?.avatarUrl || ''}
                              name={memberName}
                              size="sm"
                              isHost={Boolean(livePeer?.isHost)}
                              frameStyle={profile?.avatarFrame}
                              accentColor={profile?.accentColor}
                            />
                            {livePeer && (
                              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--card2)]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold truncate flex items-center gap-1.5 flex-wrap">
                              <span>
                                {nick ? `${nick} (${memberName})` : memberName}{' '}
                                {isMe ? '(Você)' : ''}
                              </span>
                              {profile && <VerifiedBadge profile={profile} size="xs" />}
                              {isGroup && memberIsCreator && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold inline-flex items-center gap-0.5">
                                  <Crown className="w-2.5 h-2.5" />
                                  <span>Criador</span>
                                </span>
                              )}
                              {isGroup && !memberIsCreator && memberIsAdmin && (
                                <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold inline-flex items-center gap-0.5">
                                  <ShieldCheck className="w-2.5 h-2.5" />
                                  <span>Admin</span>
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-[var(--mut)] truncate">
                              @{memberHandle}
                              {livePeer ? ' · Online agora' : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {isCurrentUserAdmin && isGroup && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingNickId((cur) => (cur === memberId ? null : memberId))
                              }
                              title="Apelido no grupo"
                              className="h-7 px-2.5 rounded-full bg-[var(--card)] border border-[var(--line)] text-[11px] font-medium flex items-center gap-1 cursor-pointer hover:border-primary"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Apelido</span>
                            </button>
                          )}
                          {isCreator && !memberIsCreator && isGroup && (
                            <button
                              type="button"
                              onClick={() => toggleCoAdmin(memberId)}
                              className={`h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                                memberIsAdmin
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-[var(--card)] border border-[var(--line)] hover:border-primary'
                              }`}
                            >
                              {memberIsAdmin ? 'Tirar Admin' : 'Promover Admin'}
                            </button>
                          )}
                          {isCreator && !memberIsCreator && isGroup && (
                            confirmTransferId === memberId ? (
                              <button
                                type="button"
                                onClick={() => transferOwnership(memberId)}
                                className="h-7 px-2.5 rounded-full bg-amber-600 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Confirmar Criador
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmTransferId(memberId)}
                                title="Transferir propriedade do grupo"
                                className="h-7 w-7 rounded-full bg-[var(--card)] border border-[var(--line)] hover:border-amber-500 text-amber-500 flex items-center justify-center cursor-pointer"
                              >
                                <Crown className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                          {isCurrentUserAdmin && !memberIsCreator && !isMe && isGroup && (
                            confirmKickId === memberId ? (
                              <button
                                type="button"
                                onClick={() => removeMember(memberId)}
                                className="h-7 px-2.5 rounded-full bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Confirmar remoção
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmKickId(memberId)}
                                title="Remover do grupo"
                                aria-label={`Remover ${memberName}`}
                                className="h-7 w-7 rounded-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 flex items-center justify-center cursor-pointer"
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              onOpenProfile(memberId);
                              onClose();
                            }}
                            className="h-7 px-2.5 rounded-full bg-[var(--card)] border border-[var(--line)] hover:border-primary text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <User className="w-3 h-3" />
                            <span>Perfil</span>
                          </button>
                          {!isMe && (
                            <button
                              type="button"
                              onClick={() => {
                                onStartPrivateChat(memberId);
                                onClose();
                              }}
                              className="h-7 px-2.5 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>PV</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {editingNickId === memberId && (
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="text"
                            maxLength={32}
                            value={memberNicknames[memberId] || ''}
                            onChange={(e) =>
                              setMemberNicknames((prev) => ({
                                ...prev,
                                [memberId]: e.target.value,
                              }))
                            }
                            placeholder={`Apelido de ${memberName} no grupo`}
                            className="flex-1 h-8 px-3 rounded-xl bg-[var(--card)] border border-[var(--line)] text-xs focus:outline-none focus:border-primary"
                          />
                          <button
                            type="button"
                            onClick={() => setEditingNickId(null)}
                            className="h-8 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
                          >
                            OK
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: VISUAL (Cover, Avatar, Shared Chat Background & Accent) */}
          {tab === 'visual' && (
            <div className="space-y-4">
              {!canEditInfo && (
                <div className="px-3 py-2 rounded-xl bg-[var(--card2)] border border-[var(--line)] text-xs text-[var(--mut)]">
                  Somente administradores podem alterar a foto, capa e fundo compartilhado deste grupo.
                </div>
              )}

              {/* Cover Banner Editor */}
              {isGroup && (
                <section className="rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold">Capa do grupo (visível para todos)</p>
                    {canEditInfo && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => coverInputRef.current?.click()}
                          disabled={uploading === 'cover'}
                          className="h-8 px-3 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          {uploading === 'cover' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                          <span>{coverUrl ? 'Trocar foto' : 'Enviar capa'}</span>
                        </button>
                        {coverUrl && (
                          <button
                            type="button"
                            onClick={() => setCoverUrl('')}
                            className="h-8 px-2.5 rounded-full bg-[var(--card)] border border-[var(--line)] text-[11px] text-rose-500 cursor-pointer"
                          >
                            Remover
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="h-24 rounded-xl border border-[var(--line)] overflow-hidden" style={coverBgStyle} />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {GROUP_COVER_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={!canEditInfo}
                        onClick={() => {
                          setCoverUrl('');
                          setCoverPreset(preset.id);
                        }}
                        className={`h-7 px-2.5 rounded-full text-[11px] font-semibold text-white shrink-0 border-2 cursor-pointer disabled:opacity-60 ${
                          !coverUrl && coverPreset === preset.id
                            ? 'border-[var(--ink)]'
                            : 'border-transparent opacity-85 hover:opacity-100'
                        }`}
                        style={{ background: preset.css }}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Shared Group Chat Background */}
              <section className="rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold">Fundo da conversa (sincronizado para todos)</p>
                    <p className="text-[11px] text-[var(--mut)]">
                      Todos os membros verão este fundo ao abrir o grupo
                    </p>
                  </div>
                  {canEditInfo && (
                    <button
                      type="button"
                      onClick={() => wpInputRef.current?.click()}
                      disabled={uploading === 'wallpaper'}
                      className="h-8 px-3 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      {uploading === 'wallpaper' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                      <span>Enviar imagem</span>
                    </button>
                  )}
                </div>

                {/* Live Chat Background Preview */}
                <div
                  className="relative h-28 rounded-xl border border-[var(--line)] overflow-hidden p-3 flex flex-col justify-end gap-1.5"
                  style={wpPreviewStyle}
                >
                  {customWallpaper.dim ? (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{ backgroundColor: `rgba(0,0,0,${Math.min(0.75, customWallpaper.dim / 100)})` }}
                    />
                  ) : null}
                  <div className="relative z-10 max-w-[70%] px-3 py-1.5 rounded-2xl rounded-bl-sm bg-[var(--card)]/92 text-[var(--ink)] text-[11px] shadow">
                    Ficou ótimo o novo visual do grupo!
                  </div>
                  <div className="relative z-10 self-end max-w-[70%] px-3 py-1.5 rounded-2xl rounded-br-sm bg-primary text-primary-foreground text-[11px] shadow">
                    Todo mundo vê em tempo real ✨
                  </div>
                </div>

                {/* Presets */}
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                  {PAPPO_WALLPAPERS.slice(0, 8).map((wp) => {
                    const active =
                      customWallpaper.type === 'preset' && customWallpaper.presetId === wp.id;
                    return (
                      <button
                        key={wp.id}
                        type="button"
                        disabled={!canEditInfo}
                        onClick={() =>
                          setCustomWallpaper((prev) => ({
                            ...prev,
                            type: 'preset',
                            presetId: wp.id,
                            image: undefined,
                          }))
                        }
                        className={`h-10 rounded-xl border text-[10.5px] font-medium flex items-center justify-center p-1 cursor-pointer disabled:opacity-60 ${
                          active ? 'border-primary ring-2 ring-primary/30' : 'border-[var(--line)]'
                        }`}
                        style={wp.css ? { background: wp.css } : undefined}
                      >
                        <span className="px-1.5 py-0.5 rounded bg-black/45 text-white truncate max-w-full">
                          {wp.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Solid Color Swatches */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-[var(--mut)]">Cor sólida:</span>
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      disabled={!canEditInfo}
                      onClick={() =>
                        setCustomWallpaper((prev) => ({
                          ...prev,
                          type: 'color',
                          color: hex,
                          image: undefined,
                        }))
                      }
                      aria-label={`Cor ${hex}`}
                      className={`w-6 h-6 rounded-full border-2 cursor-pointer disabled:opacity-60 ${
                        customWallpaper.type === 'color' && customWallpaper.color === hex
                          ? 'border-primary scale-110'
                          : 'border-white/30'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  {canEditInfo && (
                    <button
                      type="button"
                      onClick={() =>
                        setCustomWallpaper({
                          type: 'preset',
                          presetId: 'default',
                          pattern: 'none',
                          dim: 0,
                          blur: 0,
                          fit: 'cover',
                        })
                      }
                      className="text-[11px] text-[var(--mut)] hover:text-[var(--ink)] underline ml-auto cursor-pointer"
                    >
                      Padrão
                    </button>
                  )}
                </div>

                {/* Pattern + Blur + Dim */}
                {canEditInfo && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <p className="text-[11px] text-[var(--mut)] mb-1">Padrão</p>
                      <div className="flex gap-1">
                        {(['none', 'dots', 'grid', 'diagonal'] as const).map((pt) => (
                          <button
                            key={pt}
                            type="button"
                            onClick={() => setCustomWallpaper((prev) => ({ ...prev, pattern: pt }))}
                            className={`flex-1 py-1 rounded-lg text-[10px] font-medium border cursor-pointer ${
                              (customWallpaper.pattern || 'none') === pt
                                ? 'border-primary bg-primary/15 text-primary'
                                : 'border-[var(--line)] bg-[var(--card)]'
                            }`}
                          >
                            {pt === 'none' ? 'Limpo' : pt === 'dots' ? 'Pontos' : pt === 'grid' ? 'Grade' : 'Diag.'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--mut)] mb-1">
                        Escurecer ({customWallpaper.dim || 0}%)
                      </p>
                      <input
                        type="range"
                        min={0}
                        max={75}
                        value={customWallpaper.dim || 0}
                        onChange={(e) =>
                          setCustomWallpaper((prev) => ({ ...prev, dim: Number(e.target.value) }))
                        }
                        className="w-full accent-primary"
                      />
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--mut)] mb-1">
                        Desfoque ({customWallpaper.blur || 0}px)
                      </p>
                      <input
                        type="range"
                        min={0}
                        max={20}
                        value={customWallpaper.blur || 0}
                        onChange={(e) =>
                          setCustomWallpaper((prev) => ({ ...prev, blur: Number(e.target.value) }))
                        }
                        className="w-full accent-primary"
                      />
                    </div>
                  </div>
                )}
              </section>

              {/* Accent Color */}
              <section className="rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-4 space-y-2">
                <p className="text-xs font-semibold">Cor de destaque do grupo</p>
                <div className="flex flex-wrap gap-2">
                  {ACCENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!canEditInfo}
                      onClick={() => setAccentColor(opt.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-2 border cursor-pointer disabled:opacity-60 ${
                        accentColor === opt.id
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-[var(--line)] bg-[var(--card)]'
                      }`}
                    >
                      <span className={`w-3 h-3 rounded-full ${opt.swatch}`} />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: TOOLS & MODERATION */}
          {tab === 'tools' && (
            <div className="space-y-4">
              {isGroup && (
                <section className="rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-4 space-y-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-[var(--card)] border border-[var(--line)] p-2.5 text-center">
                      <p className="text-sm font-bold tabular-nums">{memberIds.length}</p>
                      <p className="text-[10px] text-[var(--mut)]">{memberIds.length === 1 ? 'Membro' : 'Membros'}</p>
                    </div>
                    <div className="rounded-xl bg-[var(--card)] border border-[var(--line)] p-2.5 text-center">
                      <p className="text-sm font-bold tabular-nums text-amber-500">{adminsList.length}</p>
                      <p className="text-[10px] text-[var(--mut)]">{adminsList.length === 1 ? 'Admin' : 'Admins'}</p>
                    </div>
                    <div className="rounded-xl bg-[var(--card)] border border-[var(--line)] p-2.5 text-center">
                      <p className="text-sm font-bold tabular-nums text-emerald-500">{onlineMembersCount}</p>
                      <p className="text-[10px] text-[var(--mut)]">Online</p>
                    </div>
                  </div>
                  {protectionBadges.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {protectionBadges.map((b) => (
                        <span
                          key={b}
                          className="px-2.5 py-0.5 rounded-full bg-[var(--card)] border border-[var(--line)] text-[10px] font-semibold text-[var(--mut)]"
                        >
                          {b}
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {isGroup && (
                <section className="rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-4 space-y-2.5">
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-primary" />
                    <span>Permissões e moderação</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--card)] border border-[var(--line)] text-xs font-medium cursor-pointer">
                      <span className="flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-primary" />
                        <span>Somente admins enviam msg</span>
                      </span>
                      <input
                        type="checkbox"
                        disabled={!isCurrentUserAdmin}
                        checked={adminOnly}
                        onChange={(e) => setAdminOnly(e.target.checked)}
                        className="w-4 h-4 accent-primary"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--card)] border border-[var(--line)] text-xs font-medium cursor-pointer">
                      <span>Somente admins editam info</span>
                      <input
                        type="checkbox"
                        disabled={!isCurrentUserAdmin}
                        checked={onlyAdminsEditInfo}
                        onChange={(e) => setOnlyAdminsEditInfo(e.target.checked)}
                        className="w-4 h-4 accent-primary"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--card)] border border-[var(--line)] text-xs font-medium cursor-pointer">
                      <span>Somente admins adicionam</span>
                      <input
                        type="checkbox"
                        disabled={!isCurrentUserAdmin}
                        checked={onlyAdminsAddMembers}
                        onChange={(e) => setOnlyAdminsAddMembers(e.target.checked)}
                        className="w-4 h-4 accent-primary"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--card)] border border-[var(--line)] text-xs font-medium cursor-pointer">
                      <span className="flex items-center gap-1.5">
                        {inviteLocked ? <Lock className="w-3.5 h-3.5 text-amber-500" /> : <Unlock className="w-3.5 h-3.5 text-emerald-500" />}
                        <span>Trancar código de convite</span>
                      </span>
                      <input
                        type="checkbox"
                        disabled={!isCurrentUserAdmin}
                        checked={inviteLocked}
                        onChange={(e) => setInviteLocked(e.target.checked)}
                        className="w-4 h-4 accent-primary"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--card)] border border-[var(--line)] text-xs font-medium cursor-pointer">
                      <span>Permitir anexos de mídia</span>
                      <input
                        type="checkbox"
                        disabled={!isCurrentUserAdmin}
                        checked={allowMedia}
                        onChange={(e) => setAllowMedia(e.target.checked)}
                        className="w-4 h-4 accent-primary"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--card)] border border-[var(--line)] text-xs font-medium cursor-pointer">
                      <span>Permitir chamadas áudio/vídeo</span>
                      <input
                        type="checkbox"
                        disabled={!isCurrentUserAdmin}
                        checked={allowCalls}
                        onChange={(e) => setAllowCalls(e.target.checked)}
                        className="w-4 h-4 accent-primary"
                      />
                    </label>
                  </div>
                </section>
              )}

              {/* Slow Mode & Member Cap */}
              {isGroup && (
                <section className="rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-4 space-y-3">
                  <div>
                    <p className="text-xs font-semibold flex items-center gap-1.5 mb-2">
                      <Clock className="w-3.5 h-3.5 text-amber-500" />
                      <span>Modo lento (intervalo por mensagem para membros)</span>
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {SLOW_MODE_OPTIONS.map((opt) => (
                        <button
                          key={opt.sec}
                          type="button"
                          disabled={!isCurrentUserAdmin}
                          onClick={() => setSlowModeSec(opt.sec)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer disabled:opacity-60 ${
                            slowModeSec === opt.sec
                              ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'border-[var(--line)] bg-[var(--card)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold mb-2">Limite máximo de membros</p>
                    <div className="flex flex-wrap gap-1.5">
                      {MAX_MEMBER_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={!isCurrentUserAdmin}
                          onClick={() => setMaxMembers(opt.value)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer disabled:opacity-60 ${
                            maxMembers === opt.value
                              ? 'border-primary bg-primary/15 text-primary'
                              : 'border-[var(--line)] bg-[var(--card)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* Disappearing messages */}
              <section className="rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-4 space-y-2">
                <p className="text-xs font-semibold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-sky-500" />
                  <span>Mensagens temporárias padrão</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {DISAPPEAR_OPTIONS.map((opt) => (
                    <button
                      key={opt.sec}
                      type="button"
                      disabled={!isCurrentUserAdmin}
                      onClick={() => setDisappearSec(opt.sec)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer disabled:opacity-60 ${
                        disappearSec === opt.sec
                          ? 'border-sky-500 bg-sky-500/15 text-sky-500'
                          : 'border-[var(--line)] bg-[var(--card)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </section>

              {/* Extra Group Utilities */}
              <section className="rounded-2xl bg-[var(--card2)] border border-[var(--line)] p-4 space-y-2.5">
                <p className="text-xs font-semibold">Utilitários do grupo</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onOpenRoomSwitcher}
                    className="h-9 px-3.5 rounded-full bg-[var(--card)] border border-[var(--line)] hover:border-primary text-xs font-semibold cursor-pointer"
                  >
                    Trocar ou criar grupo
                  </button>
                  <button
                    type="button"
                    onClick={handleExportGroupJson}
                    className="h-9 px-3.5 rounded-full bg-[var(--card)] border border-[var(--line)] hover:border-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Exportar ficha (.json)</span>
                  </button>
                  {confirmGroupAction === 'leave' ? (
                    <button
                      type="button"
                      onClick={() => {
                        onLeaveGroup(group.roomCode);
                        onClose();
                      }}
                      className="h-9 px-3.5 rounded-full bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Confirmar saída
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmGroupAction('leave')}
                      className="h-9 px-3.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{isGroup ? 'Sair do grupo' : 'Sair do PV'}</span>
                    </button>
                  )}
                  {isCurrentUserAdmin &&
                    (confirmGroupAction === 'delete' ? (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteGroup(group.roomCode);
                          onClose();
                        }}
                        className="h-9 px-3.5 rounded-full bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Confirmar exclusão
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmGroupAction('delete')}
                        className="h-9 px-3.5 rounded-full bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Excluir {isGroup ? 'grupo' : 'conversa'}</span>
                      </button>
                    ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 5: NETWORK */}
          {tab === 'network' && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Server className="w-4 h-4 text-primary" />
                  <span>
                    {group.kind === 'dm'
                      ? `Servidor do PV (${peers.length})`
                      : `Dispositivos na sala (${peers.length})`}
                  </span>
                </h3>
                <span className="text-[11px] font-medium text-emerald-500">
                  Eleição automática pela melhor conexão
                </span>
              </div>

              {globalPeers.length > 0 && (
                <div className="p-3 rounded-2xl bg-primary/10 border border-primary/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-primary">
                      Rede Global ({globalPeers.length}{' '}
                      {globalPeers.length === 1 ? 'dispositivo' : 'dispositivos'})
                    </p>
                    <p className="text-[11px] text-[var(--mut)] truncate">
                      Host principal:{' '}
                      {(() => {
                        const gHost =
                          globalPeers.find((p) => p.peerId === globalHostPeerId) ||
                          globalPeers.find((p) => p.isHost);
                        if (!gHost) return 'Sincronizando...';
                        return gHost.peerId === currentPeerId
                          ? `${gHost.name} (Este dispositivo)`
                          : `${gHost.name} · ${gHost.latencyMs ?? 12}ms`;
                      })()}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 text-[10px] font-bold">
                    P2P Ativo
                  </span>
                </div>
              )}

              {(() => {
                const roomNeuralPlan = planNeuralMeshTopology(
                  peers,
                  peers.find((p) => p.isHost)?.peerId ?? null,
                  'auto-neural'
                );
                const metricsByPeer = new Map(
                  roomNeuralPlan.rankedNodes.map((n) => [n.peerId, n])
                );
                return (
                  <div className="space-y-2">
                    <p className="text-[11px] text-[var(--mut)]">{roomNeuralPlan.summaryLabel}</p>
                    {peers.map((peer, idx) => {
                      const isMe = peer.peerId === currentPeerId;
                      const metric = metricsByPeer.get(peer.peerId);
                      const score = metric?.neuralScore ?? peer.connectionScore ?? 80;
                      const roleLabel =
                        metric?.role === 'primary-host' || peer.isHost
                          ? 'Host principal'
                          : metric?.role === 'warm-standby'
                          ? 'Reserva imediata'
                          : `Nó #${idx + 1}`;
                      return (
                        <div
                          key={peer.peerId}
                          className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[var(--card2)] border border-[var(--line)]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar
                              src={peer.avatarUrl}
                              name={peer.name}
                              size="sm"
                              isHost={peer.isHost}
                            />
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-semibold truncate flex items-center gap-1.5 flex-wrap">
                                <span>
                                  {peer.name} {isMe ? '(Este dispositivo)' : ''}
                                </span>
                                {(peer.isHost || metric?.role === 'primary-host') && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-[10px] font-bold">
                                    Host ativo
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-[var(--mut)] truncate">
                                {peer.deviceLabel} ·{' '}
                                {metric
                                  ? `${metric.predictedLatencyMs}ms`
                                  : typeof peer.latencyMs === 'number'
                                  ? `${peer.latencyMs}ms`
                                  : ''}{' '}
                                · Neural {score}/100 · {roleLabel}
                              </p>
                            </div>
                          </div>
                          {isDeviceHost && !peer.isHost && (
                            <button
                              type="button"
                              onClick={() => onTransferHost(peer.peerId)}
                              className="px-3 py-1.5 rounded-full bg-[var(--card)] border border-[var(--line)] hover:border-primary text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>Tornar Host</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </section>
          )}
        </div>

        {/* FOOTER ACTIONS */}
        <div className="shrink-0 px-4 sm:px-6 py-3 border-t border-[var(--line)] bg-[var(--card)] flex items-center justify-between gap-2 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-full text-xs font-medium bg-[var(--card2)] border border-[var(--line)] cursor-pointer hover:opacity-90"
          >
            Fechar
          </button>
          {hasEditablePrivileges && (
            <button
              type="button"
              disabled={uploading !== null}
              onClick={() => handleSave(true)}
              className="h-9 px-5 rounded-full text-xs font-semibold bg-primary text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              Salvar alterações
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

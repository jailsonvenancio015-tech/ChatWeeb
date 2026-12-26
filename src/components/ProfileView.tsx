import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Bell,
  BellOff,
  Check,
  Code2,
  Copy,
  ExternalLink,
  ImagePlus,
  Link2,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  QrCode,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AvatarFrameStyle,
  FollowRelation,
  HighlightCollection,
  SocialPost,
  StoryItem,
  ThoughtBubble,
  UserProfile,
} from '../types/app';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';
import { getFollowStatus, shouldNotifyFromUser } from '../utils/meshProtocol';
import { buildDeterministicQrMatrix } from '../utils/profileDirectory';
import { PAPPO_STATUS_META, compressWallpaperDataUrl } from '../utils/pappoTools';
import {
  MAX_PROFILE_BIO_LENGTH,
  PROFILE_ACCENT_SWATCHES,
  PROFILE_BIO_TEMPLATES,
  PROFILE_COVER_PRESETS,
  decodeProfileCodePacket,
  encodeProfileToCodePacket,
  normalizeProfileLinks,
  resolveProfileCoverBackground,
} from '../utils/profileCode';

interface ProfileViewProps {
  profile: UserProfile;
  currentUser: UserProfile;
  profiles: Record<string, UserProfile>;
  posts: SocialPost[];
  stories: StoryItem[];
  highlights: HighlightCollection[];
  followRelations: FollowRelation[];
  isBlocked: boolean;
  likedPostIds: string[];
  isLoadingProfilePosts?: boolean;
  mutedNotificationUserIds: string[];
  onToggleNotifyUser: (userId: string) => void;
  onRemoveFollower: (userId: string) => void;
  onRequestFollow: (targetUserId: string) => void;
  onRespondFollow: (fromUserId: string, accept: boolean) => void;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onUpdateAvatar: (dataUrl: string) => void;
  onUpdateProfile: (updated: UserProfile) => void;
  onCreateHighlight?: (hl: Omit<HighlightCollection, 'id'>) => void;
  onOpenViewer?: (post: SocialPost) => void;
  onOpenComposer?: (mode: 'media' | 'text' | 'poll' | 'story') => void;
  onVotePoll?: (postId: string, optionId: string) => void;
  onToggleSavePost?: (postId: string) => void;
  onAddComment?: (postId: string, text: string) => void;
  onToggleLikePost?: (postId: string) => void;
  onToggleRepost?: (postId: string) => void;
  onEditPost?: (postId: string, patch: Partial<SocialPost>) => void;
  onDeletePost?: (postId: string) => void;
  onDeleteStory?: (storyId: string) => void;
  onMarkStoryViewed?: (storyId: string) => void;
  onPinStoryToHighlight?: (storyId: string, highlightTitle: string) => void;
  onReplyToStory?: (authorId: string, replyText: string, story: StoryItem) => void;
  onUpdateThoughtBubble: (bubble: ThoughtBubble | null) => void;
  onStartPrivateChat: (userId: string) => void;
  onToggleBlockUser: (userId: string) => void;
  onOpenProfile: (userId: string) => void;
}

type ProfileTab = 'about' | 'customize' | 'tools';

const FRAME_OPTIONS: { id: AvatarFrameStyle; label: string }[] = [
  { id: 'circle', label: 'Círculo' },
  { id: 'squircle', label: 'Suave' },
  { id: 'ring-glow', label: 'Destaque' },
];

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  currentUser,
  followRelations,
  isBlocked,
  mutedNotificationUserIds,
  onToggleNotifyUser,
  onRequestFollow,
  onRespondFollow,
  onOpenSettings,
  onOpenSearch,
  onUpdateProfile,
  onStartPrivateChat,
  onToggleBlockUser,
}) => {
  const isSelf = profile.id === currentUser.id;
  const [activeTab, setActiveTab] = useState<ProfileTab>('about');
  const [copiedId, setCopiedId] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState('');

  // Inline Cover & Bio editor state (own profile)
  const [draftBio, setDraftBio] = useState(profile.bio || '');
  const [draftQuickStatus, setDraftQuickStatus] = useState(profile.quickStatus || '');
  const [draftStatus, setDraftStatus] = useState<'online' | 'away' | 'busy' | 'offline'>(
    profile.status || 'online'
  );
  const [draftCoverUrl, setDraftCoverUrl] = useState(profile.coverUrl || '');
  const [draftCoverPreset, setDraftCoverPreset] = useState(profile.coverPreset || 'graphite-mono');
  const [draftCoverPosY, setDraftCoverPosY] = useState(profile.coverPositionY ?? 50);
  const [draftAccent, setDraftAccent] = useState(profile.accentColor || '#18181b');
  const [draftFrame, setDraftFrame] = useState<AvatarFrameStyle>(profile.avatarFrame || 'circle');
  const [uploadingCover, setUploadingCover] = useState(false);

  // Import code state
  const [importCode, setImportCode] = useState('');
  const [importError, setImportError] = useState('');
  const [importSuccess, setImportSuccess] = useState('');

  const coverFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftBio(profile.bio || '');
    setDraftQuickStatus(profile.quickStatus || '');
    setDraftStatus(profile.status || 'online');
    setDraftCoverUrl(profile.coverUrl || '');
    setDraftCoverPreset(profile.coverPreset || 'graphite-mono');
    setDraftCoverPosY(profile.coverPositionY ?? 50);
    setDraftAccent(profile.accentColor || '#18181b');
    setDraftFrame(profile.avatarFrame || 'circle');
  }, [profile]);

  useEffect(() => {
    if (!isSelf && activeTab === 'customize') {
      setActiveTab('about');
    }
  }, [isSelf, activeTab]);

  const followStatus = getFollowStatus(currentUser.id, profile.id, followRelations);
  const incomingRequest = followRelations.find(
    (r) => r.fromUserId === profile.id && r.toUserId === currentUser.id && r.status === 'pending'
  );
  const notifyEnabled = shouldNotifyFromUser(mutedNotificationUserIds, profile.id);
  const statusInfo = PAPPO_STATUS_META[profile.status || 'online'];
  const safeLinks = useMemo(() => normalizeProfileLinks(profile.links), [profile.links]);
  const qrMatrix = useMemo(
    () => buildDeterministicQrMatrix(`pappo:${profile.appId || profile.id}:${profile.handle}`),
    [profile.appId, profile.id, profile.handle]
  );

  const profileCodePacket = useMemo(
    () => encodeProfileToCodePacket(profile),
    [profile]
  );

  const activeCover = useMemo(
    () =>
      resolveProfileCoverBackground(
        isSelf && activeTab === 'customize'
          ? {
              coverUrl: draftCoverUrl,
              coverPreset: draftCoverPreset,
              accentColor: draftAccent,
            }
          : profile
      ),
    [isSelf, activeTab, draftCoverUrl, draftCoverPreset, draftAccent, profile]
  );

  const coverPosY = isSelf && activeTab === 'customize' ? draftCoverPosY : profile.coverPositionY ?? 50;

  const copyText = (val: string, kind: 'id' | 'handle' | 'code') => {
    try {
      void navigator.clipboard.writeText(val);
      if (kind === 'id') {
        setCopiedId(true);
        window.setTimeout(() => setCopiedId(false), 1600);
      } else if (kind === 'handle') {
        setCopiedHandle(true);
        window.setTimeout(() => setCopiedHandle(false), 1600);
      } else {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1600);
      }
    } catch {
      // ignore
    }
  };

  const handleCoverFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler imagem'));
        reader.readAsDataURL(file);
      });
      const compressed = await compressWallpaperDataUrl(dataUrl, 1280, 0.8);
      setDraftCoverUrl(compressed);
      setDraftCoverPosY(50);
    } catch {
      // ignore
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleSaveCustomize = () => {
    onUpdateProfile({
      ...profile,
      bio: draftBio.trim().slice(0, MAX_PROFILE_BIO_LENGTH),
      quickStatus: draftQuickStatus.trim().slice(0, 80),
      status: draftStatus,
      coverUrl: draftCoverUrl,
      coverPreset: draftCoverPreset,
      coverPositionY: draftCoverPosY,
      accentColor: draftAccent,
      avatarFrame: draftFrame,
    });
    setSavedFeedback('Perfil atualizado em tempo real.');
    window.setTimeout(() => setSavedFeedback(''), 2200);
  };

  const handleApplyProfileCode = () => {
    setImportError('');
    setImportSuccess('');
    const decoded = decodeProfileCodePacket(importCode);
    if (!decoded.ok) {
      setImportError(decoded.error);
      return;
    }
    const p = decoded.payload;
    onUpdateProfile({
      ...profile,
      bio: p.bio,
      status: p.status,
      quickStatus: p.quickStatus,
      accentColor: p.accentColor,
      avatarFrame: p.avatarFrame || profile.avatarFrame,
      coverPreset: p.coverPreset || profile.coverPreset,
      coverPositionY: p.coverPositionY ?? profile.coverPositionY,
      location: p.location ?? profile.location,
      email: p.email ?? profile.email,
      phone: p.phone ?? profile.phone,
      links: p.links ?? profile.links,
    });
    setImportCode('');
    setImportSuccess(`Código verificado (#${decoded.checksum}) aplicado em tempo real.`);
    window.setTimeout(() => setImportSuccess(''), 3000);
  };

  return (
    <div className="max-w-2xl mx-auto py-3 sm:py-6 px-3 sm:px-6 pb-28 space-y-4">
      {/* Main Profile Hero Card with Cover */}
      <section className="rounded-3xl bg-card border border-border overflow-hidden shadow-sm">
        {/* Cover Banner */}
        <div
          className="relative h-36 sm:h-48 w-full overflow-hidden"
          style={{ background: activeCover.gradientCss }}
        >
          {activeCover.imageUrl && (
            <img
              src={activeCover.imageUrl}
              alt={`Capa de ${profile.name}`}
              className="absolute inset-0 w-full h-full object-cover transition-all duration-200"
              style={{ objectPosition: `50% ${coverPosY}%` }}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/10 to-transparent pointer-events-none" />

          {isSelf && (
            <button
              type="button"
              onClick={() => setActiveTab('customize')}
              className="absolute top-3 right-3 h-8 px-3 rounded-full bg-black/45 hover:bg-black/60 backdrop-blur-md text-white text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{profile.coverUrl ? 'Editar capa' : 'Adicionar capa'}</span>
            </button>
          )}
        </div>

        {/* Identity Row */}
        <div className="px-4 sm:px-7 pb-5 sm:pb-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 -mt-12 sm:-mt-14 relative z-10">
            <div className="relative shrink-0 self-start">
              <div className="p-1 rounded-full bg-card shadow-md">
                <Avatar
                  src={profile.avatarUrl}
                  name={profile.name}
                  size="xl"
                  frameStyle={isSelf && activeTab === 'customize' ? draftFrame : profile.avatarFrame}
                  accentColor={isSelf && activeTab === 'customize' ? draftAccent : profile.accentColor}
                />
              </div>
              <span
                title={statusInfo.label}
                className={`absolute bottom-2 right-2 h-4 w-4 rounded-full ring-[3px] ring-card ${statusInfo.dot}`}
              />
            </div>

            {/* Primary Actions */}
            <div className="flex flex-wrap items-center gap-2 sm:pb-1">
              {isSelf ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="h-9 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Editar perfil</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSearch}
                    className="h-9 px-3.5 rounded-full bg-secondary hover:bg-accent border border-border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Pessoas</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onStartPrivateChat(profile.id)}
                    className="h-9 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Mensagem</span>
                  </button>

                  {incomingRequest ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onRespondFollow(profile.id, true)}
                        className="h-9 px-3.5 rounded-full bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Aceitar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRespondFollow(profile.id, false)}
                        className="h-9 px-3 rounded-full bg-secondary border border-border text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRequestFollow(profile.id)}
                      className="h-9 px-3.5 rounded-full bg-secondary hover:bg-accent border border-border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {followStatus === 'accepted' ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Salvo</span>
                        </>
                      ) : followStatus === 'pending' ? (
                        <span>Pendente</span>
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Adicionar</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleNotifyUser(profile.id)}
                    aria-label={notifyEnabled ? 'Silenciar notificações' : 'Ativar notificações'}
                    className="h-9 w-9 rounded-full bg-secondary hover:bg-accent border border-border flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {notifyEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleBlockUser(profile.id)}
                    aria-label={isBlocked ? 'Desbloquear' : 'Bloquear'}
                    className={`h-9 w-9 rounded-full border flex items-center justify-center cursor-pointer ${
                      isBlocked
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                        : 'bg-secondary border-border text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10'
                    }`}
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mt-3.5 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground truncate">
                {profile.name}
              </h1>
              <VerifiedBadge profile={profile} size="md" />
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
              <button
                type="button"
                onClick={() => copyText(`@${profile.handle}`, 'handle')}
                className="inline-flex items-center gap-1 font-mono hover:text-foreground transition-colors cursor-pointer"
              >
                <span>@{profile.handle}</span>
                {copiedHandle ? (
                  <Check className="w-3 h-3 text-emerald-500" />
                ) : (
                  <Copy className="w-3 h-3 opacity-60" />
                )}
              </button>
              <span aria-hidden="true" className="opacity-40">
                ·
              </span>
              <span>{statusInfo.label}</span>
              {profile.location && (
                <>
                  <span aria-hidden="true" className="opacity-40">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 opacity-70" />
                    <span>{profile.location}</span>
                  </span>
                </>
              )}
            </div>

            {profile.quickStatus && (
              <p className="text-[13.5px] font-medium text-foreground/85 pt-1.5">
                {profile.quickStatus}
              </p>
            )}
          </div>
        </div>

        {/* Separated Minimalist Tab Navigation */}
        <div
          role="tablist"
          aria-label="Seções do perfil"
          className="px-4 sm:px-7 border-t border-border/70 flex items-center gap-1 overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'about'}
            onClick={() => setActiveTab('about')}
            className={`px-3 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'about'
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            Sobre
          </button>
          {isSelf && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'customize'}
              onClick={() => setActiveTab('customize')}
              className={`px-3 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'customize'
                  ? 'border-foreground text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Capa & Bio</span>
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'tools'}
            onClick={() => setActiveTab('tools')}
            className={`px-3 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'tools'
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Ferramentas</span>
          </button>
        </div>
      </section>

      {/* TAB 1: SOBRE (Bio + Links + Details) */}
      {activeTab === 'about' && (
        <div className="space-y-4">
          {/* Organized Bio Section */}
          <section className="rounded-3xl bg-card border border-border p-5 sm:p-6 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Biografia
              </h2>
              {isSelf && (
                <button
                  type="button"
                  onClick={() => setActiveTab('customize')}
                  className="text-[11.5px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  Editar
                </button>
              )}
            </div>
            {profile.bio ? (
              <p className="text-[14px] text-foreground/90 leading-relaxed whitespace-pre-wrap break-words">
                {profile.bio}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {isSelf
                  ? 'Adicione uma bio para apresentar quem você é em tempo real.'
                  : 'Nenhuma biografia adicionada ainda.'}
              </p>
            )}
          </section>

          {/* Links Section */}
          {safeLinks.length > 0 && (
            <section className="rounded-3xl bg-card border border-border overflow-hidden divide-y divide-border/70">
              <div className="px-5 py-3">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Links
                </h2>
              </div>
              {safeLinks.map((lnk) => (
                <a
                  key={lnk.id}
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-secondary/60 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Link2 className="w-4 h-4 text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{lnk.title}</p>
                      <p className="text-[11.5px] text-muted-foreground truncate">
                        {lnk.url.replace(/^https?:\/\/(www\.)?/i, '')}
                      </p>
                    </div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                </a>
              ))}
            </section>
          )}

          {/* Details & Identity */}
          <section className="rounded-3xl bg-card border border-border divide-y divide-border/70 overflow-hidden">
            <div className="px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  ID Único Pappo®
                </p>
                <p className="font-mono text-sm font-semibold text-foreground mt-0.5 truncate">
                  {profile.appId || profile.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText(profile.appId || profile.id, 'id')}
                className="h-8 px-3 rounded-full bg-secondary hover:bg-accent border border-border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedId ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
            </div>

            {(profile.email || profile.phone || profile.location) && (
              <div className="px-5 py-4 space-y-2.5">
                {profile.location && (
                  <div className="flex items-center gap-2.5 text-sm text-foreground">
                    <MapPin className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span>{profile.location}</span>
                  </div>
                )}
                {profile.email && (
                  <div className="flex items-center gap-2.5 text-sm text-foreground">
                    <Mail className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span className="truncate">{profile.email}</span>
                  </div>
                )}
                {profile.phone && (
                  <div className="flex items-center gap-2.5 text-sm text-foreground">
                    <Phone className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span>{profile.phone}</span>
                  </div>
                )}
              </div>
            )}

            <div className="px-5 py-3.5 text-xs text-muted-foreground flex items-center justify-between">
              <span>Na rede desde</span>
              <span className="font-medium text-foreground">
                {profile.joinedAt
                  ? new Date(profile.joinedAt).toLocaleDateString('pt-BR', {
                      month: 'long',
                      year: 'numeric',
                    })
                  : 'Recente'}
              </span>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: CAPA & BIO (Self Customize) */}
      {isSelf && activeTab === 'customize' && (
        <div className="space-y-4">
          {/* Cover Photo & Presets */}
          <section className="rounded-3xl bg-card border border-border p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Capa de fundo do perfil
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => coverFileRef.current?.click()}
                  className="h-8 px-3 rounded-full bg-primary text-primary-foreground text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{uploadingCover ? 'Convertendo...' : 'Enviar foto'}</span>
                </button>
                {draftCoverUrl && (
                  <button
                    type="button"
                    onClick={() => setDraftCoverUrl('')}
                    aria-label="Remover foto de capa"
                    className="h-8 w-8 rounded-full bg-secondary hover:bg-rose-500/15 hover:text-rose-500 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <input
                ref={coverFileRef}
                type="file"
                accept="image/*"
                onChange={handleCoverFileSelected}
                className="hidden"
              />
            </div>

            {draftCoverUrl && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px] text-muted-foreground">
                  <span>Posição vertical da capa</span>
                  <span className="font-mono tabular-nums">{draftCoverPosY}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={draftCoverPosY}
                  onChange={(e) => setDraftCoverPosY(Number(e.target.value))}
                  className="w-full accent-primary cursor-pointer"
                />
              </div>
            )}

            <div className="space-y-2">
              <p className="text-[11.5px] text-muted-foreground">Fundos prontos</p>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                {PROFILE_COVER_PRESETS.map((preset) => {
                  const active = !draftCoverUrl && draftCoverPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.label}
                      onClick={() => {
                        setDraftCoverUrl('');
                        setDraftCoverPreset(preset.id);
                      }}
                      className={`h-9 rounded-xl transition-transform cursor-pointer ${
                        active ? 'ring-2 ring-offset-2 ring-foreground scale-105' : 'opacity-85 hover:opacity-100'
                      }`}
                      style={{ background: preset.css }}
                    />
                  );
                })}
              </div>
            </div>
          </section>

          {/* Bio & Status */}
          <section className="rounded-3xl bg-card border border-border p-5 space-y-4">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Biografia & presença
            </h2>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[11.5px] text-muted-foreground">
                <label htmlFor="profile-bio-input">Bio</label>
                <span className="tabular-nums">
                  {draftBio.length}/{MAX_PROFILE_BIO_LENGTH}
                </span>
              </div>
              <textarea
                id="profile-bio-input"
                rows={3}
                maxLength={MAX_PROFILE_BIO_LENGTH}
                value={draftBio}
                onChange={(e) => setDraftBio(e.target.value)}
                placeholder="Conte um pouco sobre você..."
                className="w-full p-3.5 rounded-2xl bg-secondary border border-border focus:bg-background text-[14px] outline-none resize-none custom-scroll"
              />
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                {PROFILE_BIO_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => setDraftBio(tpl.text)}
                    className="h-7 px-2.5 rounded-full bg-secondary hover:bg-accent border border-border text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11.5px] text-muted-foreground mb-1">Status</label>
                <select
                  value={draftStatus}
                  onChange={(e) =>
                    setDraftStatus(e.target.value as 'online' | 'away' | 'busy' | 'offline')
                  }
                  className="w-full h-10 px-3 rounded-2xl bg-secondary border border-border focus:bg-background text-[13.5px] outline-none"
                >
                  <option value="online">Online</option>
                  <option value="away">Ausente</option>
                  <option value="busy">Não perturbe</option>
                  <option value="offline">Invisível</option>
                </select>
              </div>
              <div>
                <label className="block text-[11.5px] text-muted-foreground mb-1">
                  Recado rápido
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={draftQuickStatus}
                  onChange={(e) => setDraftQuickStatus(e.target.value)}
                  placeholder="O que você está fazendo?"
                  className="w-full h-10 px-3.5 rounded-2xl bg-secondary border border-border focus:bg-background text-[13.5px] outline-none"
                />
              </div>
            </div>
          </section>

          {/* Visual Identity */}
          <section className="rounded-3xl bg-card border border-border p-5 space-y-4">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Estilo do perfil
            </h2>
            <div className="space-y-2">
              <p className="text-[11.5px] text-muted-foreground">Cor de destaque</p>
              <div className="flex flex-wrap gap-2">
                {PROFILE_ACCENT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Cor ${hex}`}
                    onClick={() => setDraftAccent(hex)}
                    className={`h-8 w-8 rounded-full transition-transform cursor-pointer ${
                      draftAccent === hex ? 'ring-2 ring-offset-2 ring-foreground scale-105' : ''
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11.5px] text-muted-foreground">Moldura da foto</p>
              <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-secondary border border-border">
                {FRAME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDraftFrame(opt.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                      draftFrame === opt.id
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Save Bar */}
          <div className="flex items-center justify-between gap-3 px-1">
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              {savedFeedback}
            </span>
            <button
              type="button"
              onClick={handleSaveCustomize}
              className="h-10 px-6 rounded-full bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer shrink-0"
            >
              Salvar e sincronizar
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: FERRAMENTAS (Separated minimalist profile tools) */}
      {activeTab === 'tools' && (
        <div className="space-y-4">
          {/* QR Code Tool */}
          <section className="rounded-3xl bg-card border border-border p-6 flex flex-col sm:flex-row items-center gap-5">
            <div className="p-3 rounded-2xl bg-white shadow-sm shrink-0">
              <div
                className="grid gap-[2px]"
                style={{
                  gridTemplateColumns: `repeat(${qrMatrix.length}, minmax(0, 1fr))`,
                  width: '132px',
                  height: '132px',
                }}
              >
                {qrMatrix.flatMap((row, rIdx) =>
                  row.map((cell, cIdx) => (
                    <span
                      key={`${rIdx}-${cIdx}`}
                      className={cell ? 'bg-slate-900 rounded-[1px]' : 'bg-transparent'}
                    />
                  ))
                )}
              </div>
            </div>
            <div className="text-center sm:text-left space-y-2 min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <QrCode className="w-3.5 h-3.5" />
                <span>QR Code de contato</span>
              </div>
              <p className="text-base font-bold text-foreground truncate">{profile.name}</p>
              <p className="text-xs font-mono text-muted-foreground">
                @{profile.handle} · {profile.appId || profile.id}
              </p>
              <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => copyText(`@${profile.handle}`, 'handle')}
                  className="h-8 px-3 rounded-full bg-secondary hover:bg-accent border border-border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedHandle ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedHandle ? 'Copiado' : 'Copiar @usuário'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyText(profile.appId || profile.id, 'id')}
                  className="h-8 px-3 rounded-full bg-secondary hover:bg-accent border border-border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId ? 'Copiado' : 'Copiar ID'}</span>
                </button>
              </div>
            </div>
          </section>

          {/* Live Profile Code-Packet Tool */}
          <section className="rounded-3xl bg-card border border-border p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Code2 className="w-4 h-4 text-muted-foreground shrink-0" />
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  Código do perfil
                </h2>
              </div>
              <span className="text-[11px] font-mono text-muted-foreground">
                #{profileCodePacket.checksum}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-secondary border border-border font-mono text-[11px] text-foreground/85 break-all max-h-24 overflow-y-auto custom-scroll select-all">
              {profileCodePacket.code}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => copyText(profileCodePacket.code, 'code')}
                className="h-8 px-3.5 rounded-full bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Código copiado' : 'Copiar código'}</span>
              </button>
              <span className="text-[11.5px] text-muted-foreground">
                Sincronizado em tempo real com todos os dispositivos
              </span>
            </div>

            {isSelf && (
              <div className="pt-3 mt-2 border-t border-border/70 space-y-2">
                <label className="block text-[11.5px] font-medium text-muted-foreground">
                  Aplicar código de perfil salvo
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={importCode}
                    onChange={(e) => {
                      setImportCode(e.target.value);
                      setImportError('');
                    }}
                    placeholder="Cole PAPPO-PROF-V1|..."
                    className="flex-1 h-9 px-3 rounded-2xl bg-secondary border border-border text-xs font-mono outline-none focus:bg-background"
                  />
                  <button
                    type="button"
                    disabled={!importCode.trim()}
                    onClick={handleApplyProfileCode}
                    className="h-9 px-4 rounded-full bg-secondary hover:bg-accent border border-border text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Aplicar
                  </button>
                </div>
                {importError && <p className="text-xs text-rose-500">{importError}</p>}
                {importSuccess && (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400">{importSuccess}</p>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

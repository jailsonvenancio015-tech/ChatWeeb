import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  ImagePlus,
  Loader2,
  Lock,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { GroupConfig, GroupCustomWallpaper, UserProfile } from '../types/app';
import { Avatar } from './Avatar';
import { generateRoomCode } from '../utils/meshProtocol';
import {
  GROUP_CATEGORY_SUGGESTIONS,
  GROUP_COVER_PRESETS,
  SLOW_MODE_OPTIONS,
  getGroupCoverStyle,
  sanitizeGroupTags,
  uploadGroupImageFile,
} from '../utils/groupManager';
import { PAPPO_WALLPAPERS } from '../utils/pappoTools';

interface CreateGroupModalProps {
  currentUser: UserProfile;
  contacts: UserProfile[];
  onlineUserIds?: Set<string>;
  currentPeerId: string;
  initialCode?: string;
  onCancel?: () => void;
  onCreate: (group: GroupConfig) => void;
  onNotify?: (msg: string) => void;
  embedded?: boolean;
}

const ACCENT_OPTIONS: { id: GroupConfig['accentColor']; label: string; swatch: string }[] = [
  { id: 'emerald', label: 'Esmeralda', swatch: 'bg-emerald-600' },
  { id: 'blue', label: 'Azul', swatch: 'bg-blue-600' },
  { id: 'indigo', label: 'Índigo', swatch: 'bg-indigo-600' },
  { id: 'rose', label: 'Rosa', swatch: 'bg-rose-600' },
  { id: 'amber', label: 'Âmbar', swatch: 'bg-amber-600' },
  { id: 'zinc', label: 'Grafite', swatch: 'bg-zinc-700' },
];

const THEME_EMOJIS = ['💬', '✨', '🔥', '🎨', '🎮', '🎧', '📸', '🚀', '🏆', '☕', '📚', '💼'];

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({
  currentUser,
  contacts,
  onlineUserIds,
  currentPeerId,
  initialCode,
  onCancel,
  onCreate,
  onNotify,
  embedded = false,
}) => {
  const [step, setStep] = useState<'identity' | 'members' | 'style'>('identity');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [rules, setRules] = useState('');
  const [themeEmoji, setThemeEmoji] = useState('💬');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [coverPreset, setCoverPreset] = useState(GROUP_COVER_PRESETS[0].id);
  const [accentColor, setAccentColor] = useState<GroupConfig['accentColor']>('emerald');
  const [roomCode, setRoomCode] = useState(initialCode || generateRoomCode('PLS'));
  const [copiedCode, setCopiedCode] = useState(false);

  const [tags, setTags] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState('');

  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');

  const [wpPresetId, setWpPresetId] = useState<string>('default');
  const [wpImageUrl, setWpImageUrl] = useState('');
  const [adminOnly, setAdminOnly] = useState(false);
  const [onlyAdminsEditInfo, setOnlyAdminsEditInfo] = useState(true);
  const [onlyAdminsAddMembers, setOnlyAdminsAddMembers] = useState(false);
  const [inviteLocked, setInviteLocked] = useState(false);
  const [allowMedia, setAllowMedia] = useState(true);
  const [allowCalls, setAllowCalls] = useState(true);
  const [slowModeSec, setSlowModeSec] = useState(0);

  const [uploading, setUploading] = useState<'avatar' | 'cover' | 'wallpaper' | null>(null);
  const [formError, setFormError] = useState('');

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const wpInputRef = useRef<HTMLInputElement>(null);

  const filteredContacts = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const base = contacts.filter((c) => c.id !== currentUser.id);
    if (!q) return base;
    return base.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.handle.toLowerCase().includes(q) ||
        c.appId.toLowerCase().includes(q)
    );
  }, [contacts, currentUser.id, memberSearch]);

  const handleImagePick = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'avatar' | 'cover' | 'wallpaper'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('Selecione um arquivo de imagem válido (PNG, JPG ou WebP).');
      return;
    }
    setFormError('');
    setUploading(kind);
    try {
      const url = await uploadGroupImageFile(file, kind);
      if (kind === 'avatar') setAvatarUrl(url);
      else if (kind === 'cover') setCoverUrl(url);
      else setWpImageUrl(url);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao enviar imagem.');
    } finally {
      setUploading(null);
    }
  };

  const toggleTag = (tag: string) => {
    setTags((prev) => {
      const exists = prev.some((t) => t.toLowerCase() === tag.toLowerCase());
      if (exists) return prev.filter((t) => t.toLowerCase() !== tag.toLowerCase());
      if (prev.length >= 6) return prev;
      return [...prev, tag];
    });
  };

  const addCustomTag = () => {
    const cleaned = customTagInput.trim();
    if (!cleaned) return;
    setTags((prev) => sanitizeGroupTags([...prev, cleaned]));
    setCustomTagInput('');
  };

  const toggleMember = (userId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleSubmit = () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Digite um nome para o grupo.');
      setStep('identity');
      return;
    }
    const customWallpaper: GroupCustomWallpaper | undefined = wpImageUrl
      ? {
          type: 'image',
          image: wpImageUrl,
          pattern: 'none',
          dim: 25,
          blur: 0,
          fit: 'cover',
        }
      : wpPresetId !== 'default'
      ? {
          type: 'preset',
          presetId: wpPresetId,
          pattern: 'none',
          dim: 12,
          blur: 0,
          fit: 'cover',
        }
      : undefined;

    const memberIds = Array.from(new Set([currentUser.id, ...selectedMemberIds]));
    const now = Date.now();
    const created: GroupConfig = {
      roomCode,
      kind: 'group',
      name: cleanName.slice(0, 64),
      description:
        description.trim().slice(0, 280) || 'Grupo criado no Pappo® com sincronização em tempo real.',
      rules: rules.trim().slice(0, 1000) || undefined,
      themeEmoji,
      avatarUrl,
      coverUrl: coverUrl || undefined,
      coverPreset,
      creatorId: currentUser.id,
      adminIds: [currentUser.id],
      memberIds,
      removedMemberIds: [],
      adminOnly,
      onlyAdminsEditInfo,
      onlyAdminsAddMembers,
      inviteLocked,
      slowModeSec,
      tags: sanitizeGroupTags(tags),
      hostPeerId: currentPeerId,
      accentColor,
      wallpaper: 'minimal',
      customWallpaper,
      allowMedia,
      allowCalls,
      requireApproval: false,
      createdAt: now,
      updatedAt: now,
    };
    onCreate(created);
    onNotify?.(`Grupo "${created.name}" criado!`);
  };

  const coverBgStyle: React.CSSProperties = coverUrl
    ? {
        backgroundImage: `linear-gradient(to top, rgba(0,0,0,0.68), rgba(0,0,0,0.16)), url("${coverUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : {
        background: getGroupCoverStyle({ coverUrl, coverPreset, accentColor }),
      };

  const content = (
    <div className={embedded ? 'space-y-4' : 'flex flex-col max-h-[88vh] overflow-hidden'}>
      {/* Stepper tabs */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg)] border border-[var(--line)] shrink-0">
        {([
          { id: 'identity', label: 'Identidade', icon: Sparkles },
          { id: 'members', label: `Membros (${selectedMemberIds.length})`, icon: Users },
          { id: 'style', label: 'Visual e Regras', icon: Palette },
        ] as const).map((t) => {
          const Icon = t.icon;
          const active = step === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setStep(t.id)}
              className={`py-2 px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[var(--card)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--mut)] hover:text-[var(--ink)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin space-y-4 pr-0.5 max-h-[56vh]">
        {/* Hidden file inputs */}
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

        {step === 'identity' && (
          <>
            {/* Live Group Card Preview (Cover + Overlapping Avatar) */}
            <div className="rounded-2xl overflow-hidden border border-[var(--line)] bg-[var(--bg)]">
              <div className="relative h-28 sm:h-32 p-3 flex items-start justify-end" style={coverBgStyle}>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => coverInputRef.current?.click()}
                    disabled={uploading === 'cover'}
                    className="h-8 px-2.5 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md text-white text-[11px] font-semibold flex items-center gap-1.5 border border-white/20 cursor-pointer"
                  >
                    {uploading === 'cover' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5" />
                    )}
                    <span>{coverUrl ? 'Trocar capa' : 'Foto de capa'}</span>
                  </button>
                  {coverUrl && (
                    <button
                      type="button"
                      onClick={() => setCoverUrl('')}
                      aria-label="Remover capa"
                      className="h-8 w-8 rounded-full bg-black/55 hover:bg-rose-600/85 text-white flex items-center justify-center border border-white/20 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="px-4 pb-3 pt-2 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="relative shrink-0 -mt-10">
                    <div className="rounded-full ring-4 ring-[var(--bg)] shadow-md">
                      <Avatar src={avatarUrl} name={name || 'Grupo'} size="lg" />
                    </div>
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={uploading === 'avatar'}
                      aria-label="Adicionar foto de perfil do grupo"
                      title="Foto de perfil do grupo"
                      className="absolute -bottom-0.5 -right-0.5 h-7 w-7 rounded-full bg-primary text-primary-foreground shadow flex items-center justify-center border-2 border-[var(--bg)] cursor-pointer hover:opacity-90"
                    >
                      {uploading === 'avatar' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Camera className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <div className="min-w-0 pt-0.5">
                    <p className="text-sm font-bold truncate flex items-center gap-1.5">
                      <span>{themeEmoji}</span>
                      <span>{name.trim() || 'Nome do grupo'}</span>
                    </p>
                    <p className="text-[11px] text-[var(--mut)] truncate">
                      Criador: {currentUser.name} · {selectedMemberIds.length + 1} membro
                      {selectedMemberIds.length === 0 ? '' : 's'}
                    </p>
                  </div>
                </div>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl('')}
                    className="text-[11px] text-rose-500 hover:underline shrink-0 cursor-pointer pt-1"
                  >
                    Remover foto
                  </button>
                )}
              </div>
            </div>

            {/* Cover Gradient Presets */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[var(--mut)]">Capas rápidas</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {GROUP_COVER_PRESETS.map((preset) => {
                  const active = !coverUrl && coverPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setCoverUrl('');
                        setCoverPreset(preset.id);
                      }}
                      title={preset.label}
                      className={`h-7 px-2.5 rounded-full text-[11px] font-semibold text-white shrink-0 border-2 transition-transform cursor-pointer ${
                        active ? 'border-[var(--ink)] scale-[1.03]' : 'border-transparent opacity-85 hover:opacity-100'
                      }`}
                      style={{ background: preset.css }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Name & Emoji */}
            <div className="space-y-2.5">
              <div>
                <label
                  htmlFor="create-group-name"
                  className="block text-xs font-medium text-[var(--mut)] mb-1"
                >
                  Nome do grupo *
                </label>
                <input
                  id="create-group-name"
                  type="text"
                  maxLength={64}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formError) setFormError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && name.trim()) {
                      e.preventDefault();
                      setStep('members');
                    }
                  }}
                  placeholder="Ex: Equipe Produto, Família, Design & Café..."
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>

              <div>
                <p className="text-[11px] font-medium text-[var(--mut)] mb-1.5">Ícone do grupo</p>
                <div className="flex flex-wrap gap-1.5">
                  {THEME_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setThemeEmoji(em)}
                      className={`w-8 h-8 rounded-full text-sm flex items-center justify-center border cursor-pointer transition-transform ${
                        themeEmoji === em
                          ? 'border-primary bg-primary/15 scale-110'
                          : 'border-[var(--line)] bg-[var(--bg)]'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="create-group-desc"
                  className="block text-xs font-medium text-[var(--mut)] mb-1"
                >
                  Descrição
                </label>
                <textarea
                  id="create-group-desc"
                  rows={2}
                  maxLength={280}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Qual é o objetivo deste grupo?"
                  className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
                />
              </div>

              {/* Categories / Tags */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-[var(--mut)]">
                  Tags ({tags.length}/6)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {GROUP_CATEGORY_SUGGESTIONS.map((cat) => {
                    const active = tags.some((t) => t.toLowerCase() === cat.toLowerCase());
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleTag(cat)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer transition-colors ${
                          active
                            ? 'bg-primary text-primary-foreground border-transparent'
                            : 'bg-[var(--bg)] border-[var(--line)] text-[var(--mut)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customTagInput}
                    maxLength={20}
                    onChange={(e) => setCustomTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomTag();
                      }
                    }}
                    placeholder="Adicionar tag personalizada..."
                    className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addCustomTag}
                    className="h-9 px-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] hover:border-primary text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar</span>
                  </button>
                </div>
              </div>

              {/* Room Code Card */}
              <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10.5px] text-[var(--mut)]">Código de convite</p>
                  <p className="font-mono text-sm font-bold tracking-wider">{roomCode}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="h-8 px-2.5 rounded-lg bg-[var(--card)] border border-[var(--line)] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Copiado' : 'Copiar'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomCode(generateRoomCode('PLS'))}
                    className="h-8 px-2.5 rounded-lg bg-[var(--card)] border border-[var(--line)] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Novo</span>
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {step === 'members' && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--mut)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Buscar contatos por nome ou @handle..."
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>

            {selectedMemberIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedMemberIds.map((uid) => {
                  const prof = contacts.find((c) => c.id === uid);
                  if (!prof) return null;
                  return (
                    <button
                      key={uid}
                      type="button"
                      onClick={() => toggleMember(uid)}
                      className="inline-flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full bg-primary/15 text-primary text-[11px] font-semibold cursor-pointer"
                    >
                      <Avatar src={prof.avatarUrl} name={prof.name} size="xs" />
                      <span>{prof.name}</span>
                      <X className="w-3 h-3" />
                    </button>
                  );
                })}
              </div>
            )}

            <div className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] flex items-center gap-2.5">
              <Avatar src={currentUser.avatarUrl} name={currentUser.name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold truncate">{currentUser.name} (Você)</p>
                <p className="text-[11px] text-[var(--mut)] truncate">@{currentUser.handle}</p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold">
                Criador & Admin
              </span>
            </div>

            <div className="space-y-1.5">
              {filteredContacts.length === 0 ? (
                <p className="text-xs text-[var(--mut)] text-center py-6">
                  Nenhum contato encontrado. Você também pode convidar depois pelo código{' '}
                  <span className="font-mono font-semibold">{roomCode}</span>.
                </p>
              ) : (
                filteredContacts.map((prof) => {
                  const selected = selectedMemberIds.includes(prof.id);
                  const isOnline = onlineUserIds?.has(prof.id);
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => toggleMember(prof.id)}
                      className={`w-full p-2.5 rounded-xl border flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-primary/10 border-primary/50'
                          : 'bg-[var(--bg)] border-[var(--line)] hover:border-[var(--mut)]/40'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0">
                          <Avatar src={prof.avatarUrl} name={prof.name} size="sm" />
                          {isOnline && (
                            <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--bg)]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{prof.name}</p>
                          <p className="text-[11px] text-[var(--mut)] truncate">
                            @{prof.handle} {isOnline ? '· Online' : ''}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-primary border-primary text-primary-foreground'
                            : 'border-[var(--line)]'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {step === 'style' && (
          <div className="space-y-4">
            {/* Chat Background for ALL members */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-primary" />
                  <span>Fundo da conversa (para todos)</span>
                </p>
                <button
                  type="button"
                  onClick={() => wpInputRef.current?.click()}
                  disabled={uploading === 'wallpaper'}
                  className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                >
                  {uploading === 'wallpaper' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" />
                  )}
                  <span>{wpImageUrl ? 'Trocar foto' : 'Enviar foto'}</span>
                </button>
              </div>
              {wpImageUrl && (
                <div className="relative h-20 rounded-xl overflow-hidden border border-[var(--line)]">
                  <img src={wpImageUrl} alt="Prévia do fundo" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setWpImageUrl('')}
                    className="absolute top-1.5 right-1.5 h-7 px-2 rounded-full bg-black/65 text-white text-[10.5px] font-semibold cursor-pointer"
                  >
                    Remover
                  </button>
                </div>
              )}
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                {PAPPO_WALLPAPERS.slice(0, 8).map((wp) => {
                  const active = !wpImageUrl && wpPresetId === wp.id;
                  return (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={() => {
                        setWpImageUrl('');
                        setWpPresetId(wp.id);
                      }}
                      className={`h-9 rounded-xl border text-[10.5px] font-medium flex flex-col items-center justify-center p-1 cursor-pointer transition-all ${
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
            </div>

            {/* Accent Color */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold">Cor de destaque</p>
              <div className="flex flex-wrap gap-1.5">
                {ACCENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAccentColor(opt.id)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-medium border flex items-center gap-1.5 cursor-pointer ${
                      accentColor === opt.id
                        ? 'border-primary bg-primary/15 text-primary'
                        : 'border-[var(--line)] bg-[var(--bg)]'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${opt.swatch}`} />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Rules */}
            <div>
              <label
                htmlFor="create-group-rules"
                className="block text-xs font-semibold mb-1"
              >
                Regras iniciais (opcional)
              </label>
              <textarea
                id="create-group-rules"
                rows={2}
                maxLength={1000}
                value={rules}
                onChange={(e) => setRules(e.target.value)}
                placeholder="Ex: Respeito mútuo, evitar spam..."
                className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs focus:outline-none resize-none"
              />
            </div>

            {/* Quick Permissions */}
            <div className="space-y-2">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-primary" />
                <span>Permissões iniciais</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {([
                  { label: 'Somente admins editam info', val: onlyAdminsEditInfo, set: setOnlyAdminsEditInfo },
                  { label: 'Somente admins adicionam', val: onlyAdminsAddMembers, set: setOnlyAdminsAddMembers },
                  { label: 'Somente admins enviam msg', val: adminOnly, set: setAdminOnly },
                  { label: 'Trancar convite por código', val: inviteLocked, set: setInviteLocked },
                  { label: 'Permitir anexos e mídia', val: allowMedia, set: setAllowMedia },
                  { label: 'Permitir chamadas', val: allowCalls, set: setAllowCalls },
                ] as const).map((item) => (
                  <label
                    key={item.label}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-[11.5px] font-medium cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      {item.label.includes('Trancar') && <Lock className="w-3 h-3 text-amber-500 shrink-0" />}
                      <span className="truncate">{item.label}</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={item.val}
                      onChange={(e) => item.set(e.target.checked)}
                      className="w-4 h-4 accent-primary shrink-0"
                    />
                  </label>
                ))}
              </div>
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-[var(--mut)]">Modo lento</p>
                <div className="flex flex-wrap gap-1.5">
                  {SLOW_MODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.sec}
                      type="button"
                      onClick={() => setSlowModeSec(opt.sec)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer ${
                        slowModeSec === opt.sec
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-[var(--line)] bg-[var(--bg)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Creation Summary Strip */}
            <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-8 h-8 rounded-full shrink-0 border border-white/30 flex items-center justify-center text-sm shadow-sm"
                  style={coverBgStyle}
                >
                  {themeEmoji}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">
                    {name.trim() || 'Defina um nome na aba Identidade'}
                  </p>
                  <p className="text-[10.5px] text-[var(--mut)] truncate">
                    {selectedMemberIds.length + 1}{' '}
                    {selectedMemberIds.length === 0 ? 'membro' : 'membros'} ·{' '}
                    {wpImageUrl
                      ? 'Fundo personalizado'
                      : wpPresetId !== 'default'
                      ? `Fundo ${PAPPO_WALLPAPERS.find((w) => w.id === wpPresetId)?.label || wpPresetId}`
                      : 'Fundo padrão'}
                    {slowModeSec > 0 ? ` · Lento ${slowModeSec}s` : ''}
                    {inviteLocked ? ' · Trancado' : ''}
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0">
                Você é o Criador
              </span>
            </div>
          </div>
        )}
      </div>

      {formError && (
        <p className="text-xs text-rose-500 font-medium px-1 shrink-0">{formError}</p>
      )}

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--line)] shrink-0">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--bg)] border border-[var(--line)] cursor-pointer hover:bg-[var(--card2)]"
          >
            Cancelar
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          {step !== 'identity' && (
            <button
              type="button"
              onClick={() => setStep(step === 'style' ? 'members' : 'identity')}
              className="px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--bg)] border border-[var(--line)] cursor-pointer"
            >
              Voltar
            </button>
          )}
          {step !== 'style' ? (
            <button
              type="button"
              onClick={() => setStep(step === 'identity' ? 'members' : 'style')}
              className="px-4 py-2 rounded-full text-xs font-semibold bg-[var(--card2)] border border-[var(--line)] cursor-pointer hover:border-primary"
            >
              Próximo
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleSubmit}
            disabled={uploading !== null}
            className="px-5 py-2 rounded-full text-xs font-semibold bg-primary text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            Criar grupo
          </button>
        </div>
      </div>
    </div>
  );

  if (embedded) return content;
  return content;
};

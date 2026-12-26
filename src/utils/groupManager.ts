import type { GroupConfig, GroupCustomWallpaper, UserProfile } from '../types/app';

export interface GroupCoverPreset {
  id: string;
  label: string;
  css: string;
}

export const GROUP_COVER_PRESETS: GroupCoverPreset[] = [
  {
    id: 'emerald-aurora',
    label: 'Esmeralda',
    css: 'linear-gradient(135deg, #064e3b 0%, #10b981 55%, #34d399 100%)',
  },
  {
    id: 'midnight-slate',
    label: 'Meia-Noite',
    css: 'linear-gradient(135deg, #090d16 0%, #1e293b 55%, #334155 100%)',
  },
  {
    id: 'ocean-deep',
    label: 'Oceano',
    css: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 55%, #38bdf8 100%)',
  },
  {
    id: 'indigo-cosmos',
    label: 'Cosmos',
    css: 'linear-gradient(135deg, #1e1b4b 0%, #4f46e5 55%, #818cf8 100%)',
  },
  {
    id: 'sunset-amber',
    label: 'Pôr do Sol',
    css: 'linear-gradient(135deg, #7c2d12 0%, #ea580c 52%, #fbbf24 100%)',
  },
  {
    id: 'rose-velvet',
    label: 'Rosa',
    css: 'linear-gradient(135deg, #4c0519 0%, #be123c 55%, #fb7185 100%)',
  },
  {
    id: 'forest-sage',
    label: 'Botânica',
    css: 'linear-gradient(135deg, #14532d 0%, #15803d 55%, #86efac 100%)',
  },
  {
    id: 'graphite-mono',
    label: 'Grafite',
    css: 'linear-gradient(135deg, #18181b 0%, #3f3f46 55%, #71717a 100%)',
  },
];

export const GROUP_CATEGORY_SUGGESTIONS: string[] = [
  'Amigos',
  'Equipe',
  'Família',
  'Estudos',
  'Design',
  'Jogos',
  'Música',
  'Projetos',
  'Avisos',
  'Esportes',
];

export const SLOW_MODE_OPTIONS: { sec: number; label: string }[] = [
  { sec: 0, label: 'Desativado' },
  { sec: 5, label: '5s' },
  { sec: 15, label: '15s' },
  { sec: 30, label: '30s' },
  { sec: 60, label: '1 min' },
  { sec: 300, label: '5 min' },
];

export const MAX_MEMBER_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Ilimitado' },
  { value: 10, label: '10' },
  { value: 25, label: '25' },
  { value: 50, label: '50' },
  { value: 100, label: '100' },
  { value: 250, label: '250' },
];

export function getGroupCoverStyle(
  group: Pick<GroupConfig, 'coverUrl' | 'coverPreset' | 'accentColor'>
): string {
  if (group.coverPreset) {
    const found = GROUP_COVER_PRESETS.find((p) => p.id === group.coverPreset);
    if (found) return found.css;
  }
  switch (group.accentColor) {
    case 'blue':
      return 'linear-gradient(135deg, #0c4a6e 0%, #2563eb 100%)';
    case 'indigo':
      return 'linear-gradient(135deg, #1e1b4b 0%, #4f46e5 100%)';
    case 'rose':
      return 'linear-gradient(135deg, #4c0519 0%, #e11d48 100%)';
    case 'amber':
      return 'linear-gradient(135deg, #78350f 0%, #d97706 100%)';
    case 'zinc':
      return 'linear-gradient(135deg, #18181b 0%, #52525b 100%)';
    case 'emerald':
    default:
      return GROUP_COVER_PRESETS[0].css;
  }
}

export function isSafeGroupImageUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 3_500_000) return false;
  if (/^\/api\/media\/[a-zA-Z0-9._-]+$/.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  if (/^https?:\/\/[^\s<>"']+$/i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }
  return false;
}

export function sanitizeGroupCustomWallpaper(raw: unknown): GroupCustomWallpaper | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const type = obj.type === 'color' || obj.type === 'image' ? obj.type : 'preset';
  const safeImage =
    type === 'image' && isSafeGroupImageUrl(obj.image) && String(obj.image || '').trim()
      ? String(obj.image).trim()
      : undefined;
  if (type === 'image' && !safeImage) {
    return {
      type: 'preset',
      presetId: 'default',
      pattern: 'none',
      dim: 0,
      blur: 0,
      fit: 'cover',
    };
  }
  const safeColor =
    typeof obj.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(obj.color.trim())
      ? obj.color.trim()
      : undefined;
  const safePattern =
    obj.pattern === 'dots' || obj.pattern === 'grid' || obj.pattern === 'diagonal'
      ? obj.pattern
      : 'none';
  const safeFit =
    obj.fit === 'contain' || obj.fit === 'tile' ? obj.fit : 'cover';
  const dim =
    typeof obj.dim === 'number' && Number.isFinite(obj.dim)
      ? Math.max(0, Math.min(75, Math.round(obj.dim)))
      : 0;
  const blur =
    typeof obj.blur === 'number' && Number.isFinite(obj.blur)
      ? Math.max(0, Math.min(24, Math.round(obj.blur)))
      : 0;

  return {
    type,
    presetId: typeof obj.presetId === 'string' ? obj.presetId.slice(0, 40) : 'default',
    color: safeColor,
    image: safeImage,
    pattern: safePattern,
    dim,
    blur,
    fit: safeFit,
  };
}

export function sanitizeGroupTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().replace(/\s+/g, ' ').slice(0, 20);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 6) break;
  }
  return out;
}

export function isGroupCreator(
  group: Partial<GroupConfig> | null | undefined,
  userId: string | null | undefined
): boolean {
  if (!group || !userId) return false;
  return Boolean(group.creatorId && group.creatorId === userId);
}

export function isGroupAdmin(
  group: Partial<GroupConfig> | null | undefined,
  userId: string | null | undefined
): boolean {
  if (!group || !userId) return false;
  if (group.kind === 'dm') return true;
  if (group.creatorId && group.creatorId === userId) return true;
  if (Array.isArray(group.adminIds) && group.adminIds.includes(userId)) return true;
  return false;
}

export function canEditGroupInfo(
  group: Partial<GroupConfig> | null | undefined,
  userId: string | null | undefined
): boolean {
  if (!group || !userId) return false;
  if (group.kind === 'dm') return true;
  if (isGroupAdmin(group, userId)) return true;
  // Default is true: only admins edit group info unless explicitly relaxed.
  return group.onlyAdminsEditInfo === false;
}

export function canAddMembersToGroup(
  group: Partial<GroupConfig> | null | undefined,
  userId: string | null | undefined
): boolean {
  if (!group || !userId) return false;
  if (group.kind === 'dm') return false;
  if (isGroupAdmin(group, userId)) return true;
  return group.onlyAdminsAddMembers !== true;
}

export function getActiveGroupMemberIds(group: Partial<GroupConfig> | null | undefined): string[] {
  if (!group) return [];
  const removed = new Set(group.removedMemberIds || []);
  const ids = new Set<string>();
  if (group.creatorId) ids.add(group.creatorId);
  for (const id of group.adminIds || []) {
    if (id && !removed.has(id)) ids.add(id);
  }
  for (const id of group.memberIds || []) {
    if (id && !removed.has(id)) ids.add(id);
  }
  if (group.creatorId) ids.add(group.creatorId);
  return Array.from(ids);
}

export function getGroupAdminsList(
  group: Partial<GroupConfig> | null | undefined,
  profiles: Record<string, UserProfile>
): Array<{ userId: string; profile?: UserProfile; isCreator: boolean }> {
  if (!group) return [];
  const out: Array<{ userId: string; profile?: UserProfile; isCreator: boolean }> = [];
  const seen = new Set<string>();
  if (group.creatorId) {
    seen.add(group.creatorId);
    out.push({
      userId: group.creatorId,
      profile: profiles[group.creatorId],
      isCreator: true,
    });
  }
  for (const uid of group.adminIds || []) {
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    out.push({
      userId: uid,
      profile: profiles[uid],
      isCreator: false,
    });
  }
  return out;
}

export function getSlowModeRemainingSec(
  group: Partial<GroupConfig> | null | undefined,
  userId: string | null | undefined,
  lastSentTimestamp: number | null | undefined,
  now: number = Date.now()
): number {
  if (!group || !userId || group.kind === 'dm') return 0;
  if (isGroupAdmin(group, userId)) return 0;
  const limit = Number(group.slowModeSec || 0);
  if (limit <= 0 || !lastSentTimestamp) return 0;
  const elapsedMs = now - lastSentTimestamp;
  const remainingMs = limit * 1000 - elapsedMs;
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / 1000);
}

export function describeGroupChanges(prev: GroupConfig, next: GroupConfig, actorName: string): string[] {
  const changes: string[] = [];
  if (prev.name !== next.name) {
    changes.push(`${actorName} alterou o nome do grupo para "${next.name}".`);
  }
  if ((prev.avatarUrl || '') !== (next.avatarUrl || '')) {
    changes.push(
      next.avatarUrl
        ? `${actorName} atualizou a foto de perfil do grupo.`
        : `${actorName} removeu a foto de perfil do grupo.`
    );
  }
  if ((prev.coverUrl || '') !== (next.coverUrl || '') || (prev.coverPreset || '') !== (next.coverPreset || '')) {
    changes.push(`${actorName} atualizou a capa do grupo.`);
  }
  if ((prev.description || '') !== (next.description || '')) {
    changes.push(`${actorName} atualizou a descrição do grupo.`);
  }
  if ((prev.rules || '') !== (next.rules || '')) {
    changes.push(`${actorName} atualizou as regras do grupo.`);
  }
  if ((prev.pinnedAnnouncement || '') !== (next.pinnedAnnouncement || '')) {
    changes.push(
      next.pinnedAnnouncement
        ? `${actorName} fixou um aviso: "${next.pinnedAnnouncement.slice(0, 80)}".`
        : `${actorName} removeu o aviso fixado do grupo.`
    );
  }
  if (JSON.stringify(prev.customWallpaper || null) !== JSON.stringify(next.customWallpaper || null)) {
    changes.push(`${actorName} alterou o fundo da conversa do grupo.`);
  }
  if (Boolean(prev.adminOnly) !== Boolean(next.adminOnly)) {
    changes.push(
      next.adminOnly
        ? `${actorName} ativou o modo "Somente administradores enviam mensagens".`
        : `${actorName} liberou o envio de mensagens para todos os membros.`
    );
  }
  if (Boolean(prev.inviteLocked) !== Boolean(next.inviteLocked)) {
    changes.push(
      next.inviteLocked
        ? `${actorName} trancou o código de convite do grupo.`
        : `${actorName} reabriu o código de convite do grupo.`
    );
  }
  if ((prev.slowModeSec || 0) !== (next.slowModeSec || 0)) {
    changes.push(
      next.slowModeSec
        ? `${actorName} ativou o modo lento (${next.slowModeSec}s).`
        : `${actorName} desativou o modo lento.`
    );
  }
  if (prev.creatorId !== next.creatorId) {
    changes.push(`${actorName} transferiu a propriedade do grupo.`);
  }
  const prevAdmins = new Set(prev.adminIds || []);
  const nextAdmins = new Set(next.adminIds || []);
  for (const uid of nextAdmins) {
    if (!prevAdmins.has(uid)) {
      changes.push(`${actorName} promoveu um membro a administrador.`);
      break;
    }
  }
  for (const uid of prevAdmins) {
    if (!nextAdmins.has(uid) && uid !== next.creatorId) {
      changes.push(`${actorName} removeu a permissão de administrador de um membro.`);
      break;
    }
  }
  const prevMembers = new Set(prev.memberIds || []);
  const nextMembers = new Set(next.memberIds || []);
  let added = 0;
  let removed = 0;
  for (const uid of nextMembers) if (!prevMembers.has(uid)) added += 1;
  for (const uid of prevMembers) if (!nextMembers.has(uid)) removed += 1;
  if (added > 0) {
    changes.push(`${actorName} adicionou ${added} ${added === 1 ? 'membro' : 'membros'} ao grupo.`);
  }
  if (removed > 0) {
    changes.push(`${actorName} removeu ${removed} ${removed === 1 ? 'membro' : 'membros'} do grupo.`);
  }
  return changes;
}

export function buildGroupInviteCard(group: GroupConfig, origin: string): string {
  const link = `${origin}/?code=${encodeURIComponent(group.roomCode)}`;
  const lines = [
    `${group.themeEmoji || '💬'} ${group.name}`,
    group.description ? group.description : '',
    `Código do grupo: ${group.roomCode}`,
    `Entrar pelo link: ${link}`,
  ].filter(Boolean);
  return lines.join('\n');
}

export async function compressImageForGroup(
  file: File,
  maxWidth: number = 960,
  quality: number = 0.82
): Promise<{ blob: Blob; dataUrl: string; mimeType: string }> {
  const readAsDataUrl = (): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
      reader.readAsDataURL(file);
    });

  const dataUrlRaw = await readAsDataUrl();
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Formato de imagem inválido.'));
    el.src = dataUrlRaw;
  });

  const scale = Math.min(1, maxWidth / Math.max(1, img.width));
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível processar a imagem.');
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const mimeType = file.type === 'image/png' && file.size < 250_000 ? 'image/png' : 'image/jpeg';
  const dataUrl = canvas.toDataURL(mimeType, quality);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Falha ao otimizar imagem.'))),
      mimeType,
      quality
    );
  });
  return { blob, dataUrl, mimeType };
}

export async function uploadGroupImageFile(
  file: File,
  kind: 'avatar' | 'cover' | 'wallpaper'
): Promise<string> {
  const maxWidth = kind === 'avatar' ? 512 : kind === 'cover' ? 1280 : 1440;
  const quality = kind === 'avatar' ? 0.85 : 0.8;
  const { blob, dataUrl, mimeType } = await compressImageForGroup(file, maxWidth, quality);
  try {
    const res = await fetch('/api/media/upload', {
      method: 'POST',
      headers: {
        'Content-Type': mimeType,
        'x-file-type': mimeType,
        'x-file-name': encodeURIComponent(`group-${kind}-${file.name || 'image.jpg'}`),
        'x-media-kind': 'image',
      },
      body: blob,
    });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; url?: string };
      if (data.ok && data.url && isSafeGroupImageUrl(data.url)) {
        return data.url;
      }
    }
  } catch {
    // Fallback to optimized inline dataUrl when offline
  }
  if (!isSafeGroupImageUrl(dataUrl)) {
    throw new Error('Não foi possível validar a imagem enviada.');
  }
  return dataUrl;
}

export type GroupMemberFilter = 'all' | 'admins' | 'online';

export interface FilteredGroupMember {
  id: string;
  profile?: UserProfile;
  isCreator: boolean;
  isAdmin: boolean;
  isOnline: boolean;
}

export function filterGroupMembers(params: {
  memberIds: string[];
  creatorId: string;
  adminIds: string[];
  profiles: Record<string, UserProfile>;
  onlineUserIds: Set<string>;
  memberNicknames?: Record<string, string>;
  query?: string;
  filter?: GroupMemberFilter;
}): FilteredGroupMember[] {
  const {
    memberIds,
    creatorId,
    adminIds,
    profiles,
    onlineUserIds,
    memberNicknames = {},
    query = '',
    filter = 'all',
  } = params;
  const adminSet = new Set(adminIds);
  const seen = new Set<string>();
  const list: FilteredGroupMember[] = [];
  for (const uid of memberIds) {
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    const isCreator = uid === creatorId;
    const isAdmin = isCreator || adminSet.has(uid);
    const isOnline = onlineUserIds.has(uid);
    list.push({
      id: uid,
      profile: profiles[uid],
      isCreator,
      isAdmin,
      isOnline,
    });
  }
  const sorted = list.sort((a, b) => {
    const aRank = a.isCreator ? 0 : a.isAdmin ? 1 : 2;
    const bRank = b.isCreator ? 0 : b.isAdmin ? 1 : 2;
    if (aRank !== bRank) return aRank - bRank;
    const aName = a.profile?.name || a.id;
    const bName = b.profile?.name || b.id;
    return aName.localeCompare(bName, 'pt-BR');
  });
  const q = query.trim().toLowerCase();
  return sorted.filter((item) => {
    if (filter === 'admins' && !item.isAdmin) return false;
    if (filter === 'online' && !item.isOnline) return false;
    if (!q) return true;
    const nick = memberNicknames[item.id] || '';
    return (
      nick.toLowerCase().includes(q) ||
      (item.profile?.name || '').toLowerCase().includes(q) ||
      (item.profile?.handle || '').toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q)
    );
  });
}

export function getGroupProtectionSummary(group: Partial<GroupConfig> | null | undefined): string[] {
  if (!group || group.kind === 'dm') return [];
  const badges: string[] = [];
  if (group.adminOnly) badges.push('Somente admins enviam');
  if (group.onlyAdminsEditInfo !== false) badges.push('Edição restrita');
  if (group.onlyAdminsAddMembers) badges.push('Convites por admin');
  if (group.inviteLocked) badges.push('Convite trancado');
  if ((group.slowModeSec || 0) > 0) badges.push(`Modo lento ${group.slowModeSec}s`);
  if ((group.maxMembers || 0) > 0) badges.push(`Limite ${group.maxMembers}`);
  if (group.allowMedia === false) badges.push('Mídia desativada');
  if (group.allowCalls === false) badges.push('Chamadas desativadas');
  if ((group.disappearSec || 0) > 0) {
    const label = group.disappearSec === 86400 ? '24h' : group.disappearSec === 604800 ? '7d' : `${group.disappearSec}s`;
    badges.push(`Temp. ${label}`);
  }
  return badges;
}

export function formatCompactGroupSubtitle(params: {
  memberCount: number;
  creatorName?: string;
  roomCode: string;
  isMobile: boolean;
  onlineCount?: number;
}): string {
  const { memberCount, creatorName, roomCode, isMobile, onlineCount = 0 } = params;
  const countText = `${memberCount} ${memberCount === 1 ? 'membro' : 'membros'}`;
  if (isMobile) {
    if (onlineCount > 1) return `${countText} · ${onlineCount} online`;
    return creatorName ? `${countText} · ${creatorName}` : `${countText} · ${roomCode}`;
  }
  const base = creatorName ? `${countText} · Admin: ${creatorName}` : `${countText} · ${roomCode}`;
  return onlineCount > 1 ? `${base} · ${onlineCount} online` : base;
}


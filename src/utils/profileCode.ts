import type { ProfileLinkItem, UserProfile } from '../types/app';
import { computeFnv1aHex } from './fileCodeEngine';

export const PAPPO_PROFILE_CODE_PREFIX = 'PAPPO-PROF-V1';
export const MAX_PROFILE_BIO_LENGTH = 240;
export const MAX_PROFILE_LINKS = 5;

export interface ProfileCoverPreset {
  id: string;
  label: string;
  css: string;
}

export const PROFILE_COVER_PRESETS: ProfileCoverPreset[] = [
  {
    id: 'graphite-mono',
    label: 'Grafite',
    css: 'linear-gradient(135deg, #111827 0%, #27272a 55%, #52525b 100%)',
  },
  {
    id: 'midnight-slate',
    label: 'Meia-Noite',
    css: 'linear-gradient(135deg, #090d16 0%, #1e293b 55%, #334155 100%)',
  },
  {
    id: 'ocean-deep',
    label: 'Oceano',
    css: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 52%, #38bdf8 100%)',
  },
  {
    id: 'emerald-aurora',
    label: 'Esmeralda',
    css: 'linear-gradient(135deg, #064e3b 0%, #059669 52%, #34d399 100%)',
  },
  {
    id: 'indigo-cosmos',
    label: 'Cosmos',
    css: 'linear-gradient(135deg, #1e1b4b 0%, #4f46e5 55%, #818cf8 100%)',
  },
  {
    id: 'sunset-amber',
    label: 'Âmbar',
    css: 'linear-gradient(135deg, #7c2d12 0%, #ea580c 52%, #fbbf24 100%)',
  },
  {
    id: 'rose-velvet',
    label: 'Rosa',
    css: 'linear-gradient(135deg, #4c0519 0%, #be123c 55%, #fb7185 100%)',
  },
  {
    id: 'soft-mist',
    label: 'Névoa',
    css: 'linear-gradient(135deg, #cbd5e1 0%, #94a3b8 50%, #475569 100%)',
  },
];

export const PROFILE_ACCENT_SWATCHES: string[] = [
  '#18181b',
  '#2563eb',
  '#059669',
  '#7c3aed',
  '#e11d48',
  '#ea580c',
  '#0891b2',
  '#4f46e5',
];

export const PROFILE_BIO_TEMPLATES: { label: string; text: string }[] = [
  { label: 'Disponível', text: 'Disponível para conversar e colaborar no Pappo®.' },
  { label: 'Criativo', text: 'Criando projetos, ideias e boas conexões todos os dias.' },
  { label: 'Minimalista', text: 'Menos ruído, mais conversas diretas e reais.' },
  { label: 'Trabalho', text: 'Focado no trabalho agora — respondo assim que puder.' },
  { label: 'Tech', text: 'Construindo produtos rápidos, simples e em tempo real.' },
];

export function isSafeProfileExternalUrl(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeProfileLinks(raw: unknown): ProfileLinkItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ProfileLinkItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { id?: unknown; title?: unknown; url?: unknown };
    const urlStr = typeof obj.url === 'string' ? obj.url.trim() : '';
    if (!urlStr) continue;
    const normalizedUrl = /^https?:\/\//i.test(urlStr) ? urlStr : `https://${urlStr}`;
    if (!isSafeProfileExternalUrl(normalizedUrl)) continue;
    const titleStr = typeof obj.title === 'string' ? obj.title.trim() : '';
    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 40)
          : `lnk-${out.length + 1}`,
      title: (titleStr || normalizedUrl.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0]).slice(0, 40),
      url: normalizedUrl.slice(0, 300),
    });
    if (out.length >= MAX_PROFILE_LINKS) break;
  }
  return out;
}

export function resolveProfileCoverBackground(
  profile: Pick<UserProfile, 'coverUrl' | 'coverPreset' | 'accentColor'>
): {
  imageUrl: string | null;
  gradientCss: string;
} {
  const url = String(profile.coverUrl || '').trim();
  const isSafeImage =
    Boolean(url) &&
    (url.startsWith('data:image/') ||
      url.startsWith('/api/media/') ||
      url.startsWith('https://') ||
      url.startsWith('http://'));
  const preset = PROFILE_COVER_PRESETS.find((p) => p.id === profile.coverPreset);
  const accent = profile.accentColor && /^#[0-9a-fA-F]{6}$/.test(profile.accentColor)
    ? profile.accentColor
    : '#18181b';
  const fallbackGradient =
    preset?.css ||
    `linear-gradient(135deg, ${accent} 0%, #18181b 65%, #334155 100%)`;

  return {
    imageUrl: isSafeImage ? url : null,
    gradientCss: fallbackGradient,
  };
}

function utf8ToBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let b64 = '';
  if (typeof Buffer !== 'undefined' && typeof btoa === 'undefined') {
    b64 = Buffer.from(bytes).toString('base64');
  } else {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    b64 = btoa(bin);
  }
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUtf8(b64url: string): string {
  const padLen = (4 - (b64url.length % 4)) % 4;
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  let bytes: Uint8Array;
  if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } else {
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
  }
  return new TextDecoder().decode(bytes);
}

export interface CompactProfileCodePayload {
  id: string;
  appId: string;
  name: string;
  handle: string;
  bio: string;
  status: 'online' | 'away' | 'busy' | 'offline';
  quickStatus: string;
  accentColor: string;
  avatarFrame?: UserProfile['avatarFrame'];
  coverPreset?: string;
  coverPositionY?: number;
  location?: string;
  email?: string;
  phone?: string;
  links?: ProfileLinkItem[];
  isPrivate: boolean;
  hasAvatar: boolean;
  hasCover: boolean;
  updatedAt: number;
}

export function encodeProfileToCodePacket(profile: UserProfile): {
  code: string;
  checksum: string;
  payload: CompactProfileCodePayload;
} {
  const payload: CompactProfileCodePayload = {
    id: profile.id,
    appId: profile.appId || profile.id,
    name: (profile.name || '').trim().slice(0, 60),
    handle: (profile.handle || '').trim().replace(/^@/, '').toLowerCase().slice(0, 32),
    bio: (profile.bio || '').trim().slice(0, MAX_PROFILE_BIO_LENGTH),
    status: profile.status || 'online',
    quickStatus: (profile.quickStatus || '').trim().slice(0, 80),
    accentColor: profile.accentColor || '#18181b',
    avatarFrame: profile.avatarFrame || 'circle',
    coverPreset: profile.coverPreset || 'graphite-mono',
    coverPositionY:
      typeof profile.coverPositionY === 'number'
        ? Math.max(0, Math.min(100, Math.round(profile.coverPositionY)))
        : 50,
    location: (profile.location || '').trim().slice(0, 80) || undefined,
    email: (profile.email || '').trim().slice(0, 120) || undefined,
    phone: (profile.phone || '').trim().slice(0, 40) || undefined,
    links: normalizeProfileLinks(profile.links),
    isPrivate: Boolean(profile.isPrivate),
    hasAvatar: Boolean(profile.avatarUrl),
    hasCover: Boolean(profile.coverUrl),
    updatedAt: Date.now(),
  };

  const json = JSON.stringify(payload);
  const encoded = utf8ToBase64Url(json);
  const checksum = computeFnv1aHex(new TextEncoder().encode(json));
  return {
    code: `${PAPPO_PROFILE_CODE_PREFIX}|${checksum}|${encoded}`,
    checksum,
    payload,
  };
}

export function decodeProfileCodePacket(rawCode: string):
  | { ok: true; checksum: string; payload: CompactProfileCodePayload }
  | { ok: false; error: string } {
  const trimmed = String(rawCode || '').trim();
  const parts = trimmed.split('|');
  if (parts.length !== 3 || parts[0] !== PAPPO_PROFILE_CODE_PREFIX) {
    return { ok: false, error: 'Formato de código de perfil inválido.' };
  }
  const [, expectedChecksum, encoded] = parts;
  if (!expectedChecksum || !encoded) {
    return { ok: false, error: 'Código de perfil incompleto.' };
  }
  try {
    const json = base64UrlToUtf8(encoded);
    const actualChecksum = computeFnv1aHex(new TextEncoder().encode(json));
    if (actualChecksum !== expectedChecksum) {
      return { ok: false, error: 'Código de perfil corrompido (verificação falhou).' };
    }
    const parsed = JSON.parse(json) as Partial<CompactProfileCodePayload>;
    if (!parsed || typeof parsed.name !== 'string' || typeof parsed.handle !== 'string') {
      return { ok: false, error: 'Dados do código de perfil inválidos.' };
    }
    const validStatus = new Set(['online', 'away', 'busy', 'offline']);
    const safeStatus =
      typeof parsed.status === 'string' && validStatus.has(parsed.status)
        ? (parsed.status as CompactProfileCodePayload['status'])
        : 'online';

    return {
      ok: true,
      checksum: actualChecksum,
      payload: {
        id: typeof parsed.id === 'string' ? parsed.id : '',
        appId: typeof parsed.appId === 'string' ? parsed.appId : '',
        name: parsed.name.trim().slice(0, 60),
        handle: parsed.handle.trim().replace(/^@/, '').toLowerCase().slice(0, 32),
        bio: typeof parsed.bio === 'string' ? parsed.bio.slice(0, MAX_PROFILE_BIO_LENGTH) : '',
        status: safeStatus,
        quickStatus: typeof parsed.quickStatus === 'string' ? parsed.quickStatus.slice(0, 80) : '',
        accentColor:
          typeof parsed.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accentColor)
            ? parsed.accentColor
            : '#18181b',
        avatarFrame:
          parsed.avatarFrame === 'squircle' || parsed.avatarFrame === 'ring-glow'
            ? parsed.avatarFrame
            : 'circle',
        coverPreset: typeof parsed.coverPreset === 'string' ? parsed.coverPreset : 'graphite-mono',
        coverPositionY:
          typeof parsed.coverPositionY === 'number'
            ? Math.max(0, Math.min(100, Math.round(parsed.coverPositionY)))
            : 50,
        location: typeof parsed.location === 'string' ? parsed.location.slice(0, 80) : undefined,
        email: typeof parsed.email === 'string' ? parsed.email.slice(0, 120) : undefined,
        phone: typeof parsed.phone === 'string' ? parsed.phone.slice(0, 40) : undefined,
        links: normalizeProfileLinks(parsed.links),
        isPrivate: Boolean(parsed.isPrivate),
        hasAvatar: Boolean(parsed.hasAvatar),
        hasCover: Boolean(parsed.hasCover),
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      },
    };
  } catch {
    return { ok: false, error: 'Não foi possível decodificar o código do perfil.' };
  }
}

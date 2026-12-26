import type {
  ChatMessage,
  ContactPreference,
  FollowRelation,
  GroupConfig,
  UserProfile,
} from '../types/app';
import {
  getFollowStatus,
  isUserBlocked,
  searchProfiles,
} from './meshProtocol';

export interface CallHistoryEntry {
  id: string;
  roomCode: string;
  peerUserId?: string;
  title: string;
  avatarUrl: string;
  isGroup: boolean;
  isOutgoing: boolean;
  mode: 'audio' | 'video';
  status: 'started' | 'ended' | 'missed' | 'rejected';
  durationSec?: number;
  timestamp: number;
}

export function extractCallHistoryEntries(
  groups: Record<string, GroupConfig>,
  messagesByRoom: Record<string, ChatMessage[]>,
  profiles: Record<string, UserProfile>,
  currentUserId: string,
  contactPrefs: Record<string, ContactPreference> = {}
): CallHistoryEntry[] {
  const entries: CallHistoryEntry[] = [];

  for (const [roomCode, msgs] of Object.entries(messagesByRoom || {})) {
    const grp = groups[roomCode];
    if (!grp) continue;
    const isDm = grp.kind === 'dm';
    const dmPartnerId = isDm
      ? grp.dmParticipantIds?.find((id) => id !== currentUserId)
      : undefined;
    const dmPartner = dmPartnerId ? profiles[dmPartnerId] : undefined;
    const pref = dmPartnerId ? contactPrefs[dmPartnerId] : undefined;
    const title = pref?.alias || dmPartner?.name || grp.name || roomCode;
    const avatarUrl = dmPartner?.avatarUrl || grp.avatarUrl || '';

    for (const msg of msgs || []) {
      if (!msg.callLog) continue;
      entries.push({
        id: msg.id,
        roomCode,
        peerUserId: dmPartnerId,
        title,
        avatarUrl,
        isGroup: !isDm,
        isOutgoing: msg.senderId === currentUserId,
        mode: msg.callLog.mode,
        status: msg.callLog.status,
        durationSec: msg.callLog.durationSec,
        timestamp: msg.timestamp,
      });
    }
  }

  return entries.sort((a, b) => b.timestamp - a.timestamp);
}

/**
 * Generates a deterministic 21x21 visual QR-style matrix for a profile card.
 */
export function buildDeterministicQrMatrix(seedText: string, size = 21): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (row0: number, col0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[row0 + r][col0 + c] = isBorder || isInner;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  let state = hash >>> 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      grid[r][c] = (state & 1) === 1 || ((r + c) % 7 === 0 && (state & 2) === 2);
    }
  }

  return grid;
}

export const WHATSAPP_QUICK_STATUSES = [
  'Disponível',
  'Ocupado',
  'No trabalho',
  'Na escola',
  'Em chamada',
  'Só mensagens',
  'Bateria quase acabando',
  'Dormindo',
];

export type DirectoryFilterTab = 'all' | 'online' | 'following' | 'blocked';

export function filterDirectoryUsers(params: {
  profiles: Record<string, UserProfile>;
  currentUserId: string;
  query: string;
  filter: DirectoryFilterTab;
  onlineUserIds: Set<string>;
  followRelations: FollowRelation[];
  blockedUserIds: string[];
}): UserProfile[] {
  const {
    profiles,
    currentUserId,
    query,
    filter,
    onlineUserIds,
    followRelations,
    blockedUserIds,
  } = params;

  const base = searchProfiles(profiles, query, currentUserId);
  const filtered = base.filter((prof) => {
    const blocked = isUserBlocked(prof.id, blockedUserIds);
    if (filter === 'blocked') return blocked;
    if (filter === 'online') return !blocked && onlineUserIds.has(prof.id);
    if (filter === 'following') {
      return !blocked && getFollowStatus(currentUserId, prof.id, followRelations) === 'accepted';
    }
    return true;
  });

  return filtered.sort((a, b) => {
    const aOnline = onlineUserIds.has(a.id) ? 1 : 0;
    const bOnline = onlineUserIds.has(b.id) ? 1 : 0;
    if (aOnline !== bOnline) return bOnline - aOnline;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

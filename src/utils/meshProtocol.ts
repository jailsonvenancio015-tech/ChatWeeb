import type {
  ChatGameSide,
  ChatMessage,
  FollowRelation,
  GroupConfig,
  PeerNode,
  PostComment,
  SocialPost,
  StickerItem,
  StoryItem,
  ThoughtBubble,
  UserProfile,
} from '../types/app';
import { applyChatGameAction, type RpsChoice } from './chatGames.ts';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const POST_EDIT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
export const MAX_ACCOUNTS_PER_DEVICE = 5;

/**
 * Generates a readable access code like PLS-7492-XK.
 */
export function generateRoomCode(prefix = 'PLS'): string {
  const part1 = Array.from({ length: 4 }, () =>
    CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  ).join('');
  const part2 = Array.from({ length: 2 }, () =>
    CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  ).join('');
  return `${prefix}-${part1}-${part2}`;
}

/**
 * Generates a permanent unique user identification code inside the app (e.g. USR-4920-K).
 */
export function generateAppUserId(): string {
  const digits = Array.from({ length: 4 }, () =>
    CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  ).join('');
  const suffix = CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return `USR-${digits}-${suffix}`;
}

/**
 * Generates a deterministic private 1-on-1 room code for two users.
 */
export function buildDmRoomCode(userIdA: string, userIdB: string): string {
  const sorted = [userIdA, userIdB].sort();
  const sanitize = (s: string) =>
    s
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(-6) || 'USER';
  return `DM-${sanitize(sorted[0])}-${sanitize(sorted[1])}`;
}

/**
 * Normalizes and validates an access code entered by a user.
 */
export function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
}

export function isValidRoomCode(raw: string): boolean {
  const normalized = normalizeRoomCode(raw);
  return /^[A-Z0-9]{2,6}-[A-Z0-9]{3,8}(-[A-Z0-9]{2,8})?$/.test(normalized);
}

export function isPrivateDmRoom(roomCode: string | null | undefined): boolean {
  if (!roomCode) return false;
  return normalizeRoomCode(roomCode).startsWith('DM-');
}

export function shouldAutoPromoteRoomHost(roomCode: string | null | undefined): boolean {
  if (!roomCode) return false;
  return !isPrivateDmRoom(roomCode);
}

export function shouldDeliverDirectDmEvent(eventKind: string): boolean {
  return (
    eventKind === 'chat:message' ||
    eventKind === 'chat:edit' ||
    eventKind === 'chat:code-update' ||
    eventKind === 'chat:delete' ||
    eventKind === 'chat:reaction' ||
    eventKind === 'chat:pin' ||
    eventKind === 'chat:once-opened' ||
    eventKind === 'chat:poll-vote' ||
    eventKind === 'chat:checklist-toggle' ||
    eventKind === 'chat:event-rsvp' ||
    eventKind === 'chat:mood-vote' ||
    eventKind === 'chat:game-move' ||
    eventKind === 'chat:delivery' ||
    eventKind === 'chat:read' ||
    eventKind === 'group:config'
  );
}

export function isChatMeshEventKind(eventKind: string): boolean {
  return shouldDeliverDirectDmEvent(eventKind);
}

/**
 * Returns true for every chat event that mutates existing messages in a room
 * (edits, code updates, deletes, reactions, pins, polls, checklists, RSVPs, mood checks, games, receipts).
 */
export function isChatMessageMutationEventKind(eventKind: string): boolean {
  return (
    isChatMeshEventKind(eventKind) &&
    eventKind !== 'chat:message' &&
    eventKind !== 'group:config'
  );
}

/**
 * Tracks recently deleted message IDs per room so offline/reconnecting devices
 * do not resurrect deleted messages during history merges.
 */
export function recordDeletedMessageId(
  existing: string[] | undefined,
  messageId: string,
  maxItems = 250
): string[] {
  const clean = typeof messageId === 'string' ? messageId.trim() : '';
  const list = Array.isArray(existing) ? existing : [];
  if (!clean) return list;
  const filtered = list.filter((id) => id !== clean);
  filtered.push(clean);
  return filtered.length > maxItems ? filtered.slice(-maxItems) : filtered;
}

/**
 * Removes messages matching authoritative server deletion tombstones while
 * preserving unsent or non-deleted local messages.
 */
export function pruneDeletedMessages(
  messages: ChatMessage[],
  deletedIds?: Iterable<string>
): ChatMessage[] {
  if (!Array.isArray(messages) || messages.length === 0 || !deletedIds) return messages;
  const blocked = deletedIds instanceof Set ? deletedIds : new Set(deletedIds);
  if (blocked.size === 0) return messages;
  let changed = false;
  const next: ChatMessage[] = [];
  for (const msg of messages) {
    if (blocked.has(msg.id)) {
      changed = true;
      continue;
    }
    next.push(msg);
  }
  return changed ? next : messages;
}

/**
 * Resolves the freshest sender display name across group nickname, local contact alias,
 * live synced profile, and historical message snapshot.
 */
export function resolveMessageSenderName(
  senderId: string,
  fallbackName: string,
  options?: {
    memberNicknames?: Record<string, string>;
    contactAliases?: Record<string, { alias?: string }>;
    profiles?: Record<string, Pick<UserProfile, 'name'>>;
  }
): string {
  const nickname = options?.memberNicknames?.[senderId]?.trim();
  if (nickname) return nickname;
  const alias = options?.contactAliases?.[senderId]?.alias?.trim();
  if (alias) return alias;
  const liveName = options?.profiles?.[senderId]?.name?.trim();
  if (liveName) return liveName;
  return fallbackName;
}

/**
 * Propagates a live profile update (name, @handle, avatar) into all DM room headers
 * belonging to that partner, preserving referential equality when nothing changed.
 */
export function applyProfileUpdateToGroups(
  groups: Record<string, GroupConfig>,
  incoming: Pick<UserProfile, 'id' | 'name' | 'handle' | 'avatarUrl'>,
  currentUserId: string
): Record<string, GroupConfig> {
  if (!incoming?.id || incoming.id === currentUserId) return groups;
  let patched = false;
  const nextGroups = { ...groups };
  const expectedDesc = incoming.handle
    ? `Conversa privada 1-a-1 com @${incoming.handle}`
    : undefined;
  for (const [code, grp] of Object.entries(nextGroups)) {
    if (grp.kind !== 'dm' || !grp.dmParticipantIds?.includes(incoming.id)) continue;
    const nextName = incoming.name || grp.name;
    const nextAvatar = incoming.avatarUrl ?? grp.avatarUrl;
    const nextDesc = expectedDesc || grp.description;
    if (grp.name !== nextName || grp.avatarUrl !== nextAvatar || grp.description !== nextDesc) {
      nextGroups[code] = {
        ...grp,
        name: nextName,
        avatarUrl: nextAvatar,
        description: nextDesc,
      };
      patched = true;
    }
  }
  return patched ? nextGroups : groups;
}

export function extractRoomCodeFromEvent(
  event: Record<string, unknown> | null | undefined,
  fallbackRoomCode?: string | null
): string | null {
  if (!event) {
    return fallbackRoomCode ? normalizeRoomCode(fallbackRoomCode) : null;
  }
  const msgObj = event.message as { roomCode?: unknown } | undefined;
  if (typeof msgObj?.roomCode === 'string' && msgObj.roomCode.trim()) {
    return normalizeRoomCode(msgObj.roomCode);
  }
  const cfgObj = event.config as { roomCode?: unknown } | undefined;
  if (typeof cfgObj?.roomCode === 'string' && cfgObj.roomCode.trim()) {
    return normalizeRoomCode(cfgObj.roomCode);
  }
  if (typeof event.roomCode === 'string' && event.roomCode.trim()) {
    return normalizeRoomCode(event.roomCode);
  }
  return fallbackRoomCode ? normalizeRoomCode(fallbackRoomCode) : null;
}

export function resolveChatEventRecipients(
  group: Partial<GroupConfig> | undefined,
  event: Record<string, unknown> | null | undefined,
  roomPeerUserIds: Iterable<string> = [],
  explicitTargetUserIds: string[] = []
): string[] {
  const ids = new Set<string>();
  const addId = (val: unknown) => {
    if (typeof val === 'string' && val.trim() && val !== 'system') {
      ids.add(val.trim());
    }
  };

  for (const uid of explicitTargetUserIds) addId(uid);
  for (const uid of roomPeerUserIds) addId(uid);
  if (group) {
    if (Array.isArray(group.dmParticipantIds)) {
      for (const uid of group.dmParticipantIds) addId(uid);
    }
    if (Array.isArray(group.memberIds)) {
      for (const uid of group.memberIds) addId(uid);
    }
    if (Array.isArray(group.adminIds)) {
      for (const uid of group.adminIds) addId(uid);
    }
    addId(group.creatorId);
  }
  const msgObj = event?.message as { senderId?: unknown } | undefined;
  addId(msgObj?.senderId);
  const cfgObj = event?.config as
    | { dmParticipantIds?: unknown[]; memberIds?: unknown[]; adminIds?: unknown[]; creatorId?: unknown }
    | undefined;
  if (cfgObj) {
    if (Array.isArray(cfgObj.dmParticipantIds)) {
      for (const uid of cfgObj.dmParticipantIds) addId(uid);
    }
    if (Array.isArray(cfgObj.memberIds)) {
      for (const uid of cfgObj.memberIds) addId(uid);
    }
    if (Array.isArray(cfgObj.adminIds)) {
      for (const uid of cfgObj.adminIds) addId(uid);
    }
    addId(cfgObj.creatorId);
  }

  return Array.from(ids);
}

export function resolveCallTargetUserIds(
  group: Partial<GroupConfig> | undefined,
  roomPeerUserIds: Iterable<string> = [],
  explicitTargetUserIds: string[] = [],
  excludeUserId?: string | null
): string[] {
  const ids = new Set<string>();
  const addId = (val: unknown) => {
    if (typeof val === 'string' && val.trim() && val !== 'system' && val !== excludeUserId) {
      ids.add(val.trim());
    }
  };
  for (const uid of explicitTargetUserIds) addId(uid);
  for (const uid of roomPeerUserIds) addId(uid);
  if (group) {
    if (Array.isArray(group.dmParticipantIds)) {
      for (const uid of group.dmParticipantIds) addId(uid);
    }
    if (Array.isArray(group.memberIds)) {
      for (const uid of group.memberIds) addId(uid);
    }
    if (Array.isArray(group.adminIds)) {
      for (const uid of group.adminIds) addId(uid);
    }
    addId(group.creatorId);
  }
  return Array.from(ids);
}

export function isUserOnlineInMesh(
  userId: string | null | undefined,
  globalPeers: PeerNode[] = [],
  roomPeers: PeerNode[] = []
): boolean {
  if (!userId) return false;
  return (
    globalPeers.some((p) => p.userId === userId) ||
    roomPeers.some((p) => p.userId === userId)
  );
}

export function mergeGroupConfigForUser(
  existing: GroupConfig | undefined,
  incoming: GroupConfig,
  currentUserId: string,
  profiles: Record<string, UserProfile>
): GroupConfig {
  const isDm =
    incoming.kind === 'dm' ||
    existing?.kind === 'dm' ||
    isPrivateDmRoom(incoming.roomCode);

  if (isDm) {
    const participants = Array.from(
      new Set([
        ...(existing?.dmParticipantIds || []),
        ...(incoming.dmParticipantIds || []),
      ])
    ).filter(Boolean);
    const mergedMembers = Array.from(
      new Set([
        ...(existing?.memberIds || []),
        ...(incoming.memberIds || []),
        ...participants,
      ])
    ).filter(Boolean);
    const partnerId = participants.find((id) => id !== currentUserId);
    const partner = partnerId ? profiles[partnerId] : undefined;
    return {
      ...(existing || {}),
      ...incoming,
      kind: 'dm',
      dmParticipantIds: participants.length > 0 ? participants : incoming.dmParticipantIds,
      memberIds: mergedMembers,
      name: partner?.name || existing?.name || incoming.name,
      avatarUrl: partner?.avatarUrl ?? existing?.avatarUrl ?? incoming.avatarUrl,
      description: partner
        ? `Conversa privada 1-a-1 com @${partner.handle}`
        : existing?.description || incoming.description,
    };
  }

  // Respect server-authoritative / newest-wins updates for group metadata & removals
  const existingUpdatedAt = existing?.updatedAt || 0;
  const incomingUpdatedAt = incoming.updatedAt || 0;
  const incomingIsNewer = !existing || incomingUpdatedAt >= existingUpdatedAt;
  const primary = incomingIsNewer ? incoming : existing;
  const secondary = incomingIsNewer ? existing : incoming;

  const creatorId =
    primary.creatorId || secondary?.creatorId || '';
  const removedList = Array.from(
    new Set(
      primary.removedMemberIds !== undefined
        ? primary.removedMemberIds
        : secondary?.removedMemberIds || []
    )
  ).filter((id) => id && id !== creatorId);
  const removedSet = new Set(removedList);

  const mergedMembers = Array.from(
    new Set([
      ...(secondary?.memberIds || []),
      ...(primary.memberIds || []),
      ...(primary.adminIds || []),
      ...(creatorId ? [creatorId] : []),
    ])
  ).filter((id) => id && !removedSet.has(id));

  const mergedAdmins = primary.adminIds !== undefined
    ? Array.from(new Set([...(creatorId ? [creatorId] : []), ...primary.adminIds])).filter(
        (id) => id && !removedSet.has(id)
      )
    : secondary?.adminIds !== undefined
    ? Array.from(new Set([...(creatorId ? [creatorId] : []), ...secondary.adminIds])).filter(
        (id) => id && !removedSet.has(id)
      )
    : creatorId
    ? [creatorId]
    : [];

  return {
    ...(secondary || {}),
    ...primary,
    kind: 'group',
    creatorId,
    adminIds: mergedAdmins,
    memberIds: mergedMembers,
    removedMemberIds: removedList,
    avatarUrl: primary.avatarUrl !== undefined ? primary.avatarUrl : secondary?.avatarUrl || '',
    coverUrl: primary.coverUrl !== undefined ? primary.coverUrl : secondary?.coverUrl,
    coverPreset: primary.coverPreset !== undefined ? primary.coverPreset : secondary?.coverPreset,
    pinnedAnnouncement:
      primary.pinnedAnnouncement !== undefined
        ? primary.pinnedAnnouncement
        : secondary?.pinnedAnnouncement,
    customWallpaper:
      primary.customWallpaper !== undefined
        ? primary.customWallpaper
        : secondary?.customWallpaper,
    updatedAt: Math.max(existingUpdatedAt, incomingUpdatedAt) || undefined,
  };
}

export function mergeChatDeliveryOrRead(
  messages: ChatMessage[],
  messageIds: string[],
  userId: string,
  kind: 'delivery' | 'read'
): ChatMessage[] {
  if (!userId || messageIds.length === 0) return messages;
  const targetSet = new Set(messageIds);
  let changed = false;
  const next = messages.map((m) => {
    if (!targetSet.has(m.id)) return m;
    const delivered = m.deliveredTo || [];
    const read = m.readBy || [];
    const hasDelivered = delivered.includes(userId);
    const hasRead = kind === 'delivery' ? true : read.includes(userId);
    if (hasDelivered && hasRead) return m;
    changed = true;
    return {
      ...m,
      deliveredTo: hasDelivered ? delivered : [...delivered, userId],
      readBy: kind === 'read' && !hasRead ? [...read, userId] : read,
    };
  });
  return changed ? next : messages;
}

export function applyChatEventToMessages(
  messages: ChatMessage[],
  event: Record<string, unknown>,
  targetRoomCode: string
): ChatMessage[] {
  const kind = typeof event.kind === 'string' ? event.kind : '';
  if (kind === 'chat:message') {
    const rawMsg = event.message as ChatMessage | undefined;
    if (!rawMsg || !rawMsg.id) return messages;
    const msg: ChatMessage = {
      ...rawMsg,
      roomCode: normalizeRoomCode(rawMsg.roomCode || targetRoomCode),
      reactions: rawMsg.reactions || {},
      attachments: Array.isArray(rawMsg.attachments) ? rawMsg.attachments : [],
      deliveredTo: Array.isArray(rawMsg.deliveredTo) ? rawMsg.deliveredTo : [],
      readBy: Array.isArray(rawMsg.readBy) ? rawMsg.readBy : [],
    };
    return mergeMessageHistory(messages, [msg]);
  }
  if (kind === 'chat:edit') {
    const messageId = typeof event.messageId === 'string' ? event.messageId : '';
    const newText = typeof event.newText === 'string' ? event.newText : '';
    const editedAt = typeof event.editedAt === 'number' ? event.editedAt : Date.now();
    return messages.map((m) =>
      m.id === messageId ? { ...m, text: newText, editedAt } : m
    );
  }
  if (kind === 'chat:code-update') {
    const messageId = typeof event.messageId === 'string' ? event.messageId : '';
    const newCode = typeof event.newCode === 'string' ? event.newCode : '';
    const language = typeof event.language === 'string' && event.language.trim() ? event.language.trim() : '';
    const title = typeof event.title === 'string' ? event.title : undefined;
    const editedAt = typeof event.editedAt === 'number' ? event.editedAt : Date.now();
    if (!messageId) return messages;
    return messages.map((m) =>
      m.id === messageId
        ? {
            ...m,
            codeBlock: {
              ...(m.codeBlock || { title: title || 'Código', language: language || 'txt', code: newCode }),
              language: language || m.codeBlock?.language || 'txt',
              title: title !== undefined ? title : m.codeBlock?.title || 'Código',
              code: newCode,
            },
            editedAt,
          }
        : m
    );
  }
  if (kind === 'chat:delete') {
    const messageId = typeof event.messageId === 'string' ? event.messageId : '';
    return messages.filter((m) => m.id !== messageId);
  }
  if (kind === 'chat:reaction') {
    const messageId = typeof event.messageId === 'string' ? event.messageId : '';
    const emoji = typeof event.emoji === 'string' ? event.emoji : '';
    const userId = typeof event.userId === 'string' ? event.userId : '';
    if (!emoji || !userId) return messages;
    return messages.map((m) => {
      if (m.id !== messageId) return m;
      const currentUsers = m.reactions[emoji] || [];
      const exists = currentUsers.includes(userId);
      const nextUsers = exists
        ? currentUsers.filter((id) => id !== userId)
        : [...currentUsers, userId];
      const nextReactions: Record<string, string[]> = { ...m.reactions };
      if (nextUsers.length === 0) {
        delete nextReactions[emoji];
      } else {
        nextReactions[emoji] = nextUsers;
      }
      return {
        ...m,
        reactions: nextReactions,
      };
    });
  }
  if (kind === 'chat:pin') {
    const messageId = typeof event.messageId === 'string' ? event.messageId : '';
    const pinned = Boolean(event.pinned);
    return messages.map((m) => (m.id === messageId ? { ...m, pinned } : m));
  }
  if (kind === 'chat:once-opened') {
    const messageId = typeof event.messageId === 'string' ? event.messageId : '';
    const userId = typeof event.userId === 'string' ? event.userId : '';
    if (!userId) return messages;
    return messages.map((m) => {
      if (m.id !== messageId) return m;
      const current = m.openedBy || [];
      if (current.includes(userId)) return m;
      return { ...m, openedBy: [...current, userId] };
    });
  }
  if (kind === 'chat:poll-vote') {
    const messageId = typeof event.messageId === 'string' ? event.messageId : '';
    const optionId = typeof event.optionId === 'string' ? event.optionId : '';
    const userId = typeof event.userId === 'string' ? event.userId : '';
    if (!optionId || !userId) return messages;
    return messages.map((m) => {
      if (m.id !== messageId || !m.poll) return m;
      return {
        ...m,
        poll: {
          ...m.poll,
          options: m.poll.options.map((opt) => {
            const cleaned = opt.voterIds.filter((id) => id !== userId);
            if (opt.id === optionId) {
              return { ...opt, voterIds: [...cleaned, userId] };
            }
            return { ...opt, voterIds: cleaned };
          }),
        },
      };
    });
  }
  if (kind === 'chat:checklist-toggle') {
    const messageId = typeof event.messageId === 'string' ? event.messageId : '';
    const itemId = typeof event.itemId === 'string' ? event.itemId : '';
    const userId = typeof event.userId === 'string' ? event.userId : '';
    return messages.map((m) =>
      m.id === messageId && m.checklist
        ? { ...m, checklist: toggleChecklistItem(m.checklist, itemId, userId) }
        : m
    );
  }
  if (kind === 'chat:event-rsvp') {
    const messageId = typeof event.messageId === 'string' ? event.messageId : '';
    const userId = typeof event.userId === 'string' ? event.userId : '';
    const status = event.status === 'going' || event.status === 'maybe' || event.status === 'declined'
      ? event.status
      : null;
    if (!messageId || !userId || !status) return messages;
    return messages.map((m) => {
      if (m.id !== messageId || !m.eventCard) return m;
      const current = m.eventCard.rsvp || { going: [], maybe: [], declined: [] };
      const alreadyIn = current[status].includes(userId);
      const next = {
        going: current.going.filter((id) => id !== userId),
        maybe: current.maybe.filter((id) => id !== userId),
        declined: current.declined.filter((id) => id !== userId),
      };
      if (!alreadyIn) next[status].push(userId);
      return { ...m, eventCard: { ...m.eventCard, rsvp: next } };
    });
  }
  if (kind === 'chat:mood-vote') {
    const messageId = typeof event.messageId === 'string' ? event.messageId : '';
    const optionId = typeof event.optionId === 'string' ? event.optionId : '';
    const userId = typeof event.userId === 'string' ? event.userId : '';
    if (!messageId || !optionId || !userId) return messages;
    return messages.map((m) => {
      if (m.id !== messageId || !m.moodCheck) return m;
      const options = m.moodCheck.options.map((opt) => {
        const cleaned = opt.voterIds.filter((id) => id !== userId);
        if (opt.id !== optionId) return { ...opt, voterIds: cleaned };
        const already = opt.voterIds.includes(userId);
        return { ...opt, voterIds: already ? cleaned : [...cleaned, userId] };
      });
      return { ...m, moodCheck: { ...m.moodCheck, options } };
    });
  }
  if (kind === 'chat:game-move') {
    const messageId = typeof event.messageId === 'string' ? event.messageId : '';
    const userId = typeof event.userId === 'string' ? event.userId : '';
    const actionRaw = typeof event.action === 'string' ? event.action : 'move';
    const action: 'move' | 'join-team' | 'rematch' =
      actionRaw === 'join-team' || actionRaw === 'rematch' ? actionRaw : 'move';
    if (!messageId || !userId) return messages;
    return messages.map((m) =>
      m.id === messageId && m.game
        ? {
            ...m,
            game: applyChatGameAction(m.game, {
              action,
              userId,
              userName: typeof event.userName === 'string' ? event.userName : undefined,
              cellIndex: typeof event.cellIndex === 'number' ? event.cellIndex : undefined,
              column: typeof event.column === 'number' ? event.column : undefined,
              rpsPick:
                event.rpsPick === 'rock' || event.rpsPick === 'paper' || event.rpsPick === 'scissors'
                  ? (event.rpsPick as RpsChoice)
                  : undefined,
              side:
                event.side === 'alfa' || event.side === 'omega'
                  ? (event.side as ChatGameSide)
                  : undefined,
              now: typeof event.now === 'number' ? event.now : Date.now(),
            }),
          }
        : m
    );
  }
  if (kind === 'chat:delivery' || kind === 'chat:read') {
    const messageIds = Array.isArray(event.messageIds)
      ? event.messageIds.filter((id): id is string => typeof id === 'string')
      : [];
    const userId = typeof event.userId === 'string' ? event.userId : '';
    return mergeChatDeliveryOrRead(
      messages,
      messageIds,
      userId,
      kind === 'chat:read' ? 'read' : 'delivery'
    );
  }
  return messages;
}

export function shouldBroadcastGloballyEvent(eventKind: string): boolean {
  return (
    eventKind === 'profile:update' ||
    eventKind === 'profile:thought' ||
    eventKind.startsWith('social:')
  );
}

/**
 * Enforces unique display name, unique @handle, and once-only @handle editing.
 */
export function validateUniqueIdentity(
  candidateName: string,
  candidateHandle: string,
  currentUserId: string,
  profiles: Record<string, UserProfile>,
  existingHandle?: string,
  handleEditedCount = 0
): { ok: true; cleanName: string; cleanHandle: string } | { ok: false; error: string } {
  const cleanName = candidateName.trim();
  const cleanHandle = candidateHandle
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^a-z0-9._]/g, '');

  if (cleanName.length < 2) {
    return { ok: false, error: 'O nome deve ter pelo menos 2 caracteres.' };
  }
  if (cleanHandle.length < 3) {
    return { ok: false, error: 'O @usuário deve ter pelo menos 3 caracteres.' };
  }

  if (
    existingHandle &&
    cleanHandle !== existingHandle.trim().toLowerCase() &&
    handleEditedCount >= 1
  ) {
    return {
      ok: false,
      error: 'O @usuário só pode ser editado uma única vez.',
    };
  }

  for (const prof of Object.values(profiles)) {
    if (prof.id === currentUserId) continue;
    if (prof.name.trim().toLowerCase() === cleanName.toLowerCase()) {
      return {
        ok: false,
        error: `O nome "${cleanName}" já está em uso por outro usuário.`,
      };
    }
    if (prof.handle.trim().toLowerCase() === cleanHandle) {
      return {
        ok: false,
        error: `O @${cleanHandle} já está em uso por outro usuário.`,
      };
    }
  }

  return { ok: true, cleanName, cleanHandle };
}

export function canEditHandleOnce(profile: UserProfile): boolean {
  return (profile.handleEditedCount ?? 0) < 1;
}

export function canCreateAccountOnDevice(accountCount: number): boolean {
  return accountCount < MAX_ACCOUNTS_PER_DEVICE;
}

/**
 * Posts can only be edited within 5 minutes of creation, by their author.
 */
export function canEditPost(
  post: SocialPost,
  userId: string,
  now = Date.now()
): boolean {
  if (post.authorId !== userId) return false;
  return now - post.timestamp <= POST_EDIT_WINDOW_MS;
}

export function getPostEditRemainingMs(
  post: SocialPost,
  now = Date.now()
): number {
  return Math.max(0, POST_EDIT_WINDOW_MS - (now - post.timestamp));
}

export function isUserBlocked(
  userId: string,
  blockedUserIds: string[] | undefined
): boolean {
  if (!blockedUserIds || blockedUserIds.length === 0) return false;
  return blockedUserIds.includes(userId);
}

/**
 * Searches profiles by display name, @handle, appId, or bio.
 */
export function searchProfiles(
  profiles: Record<string, UserProfile>,
  query: string,
  excludeUserId?: string
): UserProfile[] {
  const q = query.trim().toLowerCase().replace(/^@/, '');
  const list = Object.values(profiles).filter((p) => p.id !== excludeUserId);
  if (!q) return list.sort((a, b) => a.name.localeCompare(b.name));
  return list
    .filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.handle.toLowerCase().includes(q) ||
        p.appId.toLowerCase().includes(q) ||
        p.bio.toLowerCase().includes(q)
    )
    .sort((a, b) => {
      const aExact = a.handle.toLowerCase().startsWith(q) || a.name.toLowerCase().startsWith(q);
      const bExact = b.handle.toLowerCase().startsWith(q) || b.name.toLowerCase().startsWith(q);
      if (aExact !== bExact) return aExact ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

/**
 * Extracts @mentions from text (messages, captions, comments).
 */
export function extractMentions(text: string): string[] {
  const matches = text.match(/@([a-zA-Z0-9._]{2,30})/g) || [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase())));
}

export function isThoughtActive(
  thought: ThoughtBubble | null | undefined,
  now = Date.now()
): boolean {
  if (!thought) return false;
  return thought.expiresAt > now;
}

export function isPostActive(post: SocialPost, now = Date.now()): boolean {
  if (!post.expiresAt) return true;
  return post.expiresAt > now;
}

export function isMessageActive(msg: ChatMessage, now = Date.now()): boolean {
  if (!msg.expiresAt) return true;
  return msg.expiresAt > now;
}

export function isStoryActive(story: StoryItem, now = Date.now()): boolean {
  if (!story.expiresAt || story.expiresAt <= 0) return true;
  return story.expiresAt > now;
}

export function canDeleteStory(story: StoryItem, userId: string): boolean {
  return Boolean(userId) && story.authorId === userId;
}

export function removeSavedContact(
  removedContactIds: string[] | undefined,
  targetUserId: string,
  currentUserId?: string
): string[] {
  const existing = Array.isArray(removedContactIds) ? removedContactIds : [];
  if (!targetUserId || targetUserId === currentUserId) return existing;
  if (existing.includes(targetUserId)) return existing;
  return [...existing, targetUserId];
}

export function restoreSavedContact(
  removedContactIds: string[] | undefined,
  targetUserId: string
): string[] {
  const existing = Array.isArray(removedContactIds) ? removedContactIds : [];
  if (!existing.includes(targetUserId)) return existing;
  return existing.filter((id) => id !== targetUserId);
}

export function filterVisibleContacts(
  profiles: Record<string, UserProfile>,
  currentUserId: string,
  removedContactIds?: string[],
  blockedUserIds?: string[]
): UserProfile[] {
  const removed = new Set(removedContactIds || []);
  const blocked = new Set(blockedUserIds || []);
  return Object.values(profiles)
    .filter(
      (p) =>
        p &&
        p.id !== currentUserId &&
        !removed.has(p.id) &&
        !blocked.has(p.id)
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function leaveOrDeleteGroupFromState<TUnread>(
  groups: Record<string, GroupConfig>,
  messagesByRoom: Record<string, ChatMessage[]>,
  unreadByRoom: Record<string, TUnread>,
  activeRoomCode: string | null,
  targetRoomCode: string
): {
  groups: Record<string, GroupConfig>;
  messagesByRoom: Record<string, ChatMessage[]>;
  unreadByRoom: Record<string, TUnread>;
  activeRoomCode: string | null;
} {
  if (!groups[targetRoomCode]) {
    return { groups, messagesByRoom, unreadByRoom, activeRoomCode };
  }
  const nextGroups = { ...groups };
  delete nextGroups[targetRoomCode];

  const nextMessages = { ...messagesByRoom };
  delete nextMessages[targetRoomCode];

  const nextUnread = { ...unreadByRoom };
  delete nextUnread[targetRoomCode];

  const remainingCodes = Object.keys(nextGroups);
  const nextActive =
    activeRoomCode === targetRoomCode ? remainingCodes[0] ?? null : activeRoomCode;

  return {
    groups: nextGroups,
    messagesByRoom: nextMessages,
    unreadByRoom: nextUnread,
    activeRoomCode: nextActive,
  };
}

/**
 * Deterministic "best device" host election for shared server failover:
 * prioritizes peers with lower measured latency when available, then longest-standing peer.
 */
export function electNextHost(
  peers: PeerNode[],
  departedHostPeerId?: string
): PeerNode | null {
  const candidates = peers
    .filter((p) => p.peerId !== departedHostPeerId)
    .slice()
    .sort((a, b) => {
      const latA = typeof a.latencyMs === 'number' ? a.latencyMs : Number.MAX_SAFE_INTEGER;
      const latB = typeof b.latencyMs === 'number' ? b.latencyMs : Number.MAX_SAFE_INTEGER;
      // Only prefer latency if difference is meaningful (>25ms)
      if (Math.abs(latA - latB) > 25 && (latA < Number.MAX_SAFE_INTEGER || latB < Number.MAX_SAFE_INTEGER)) {
        return latA - latB;
      }
      if (a.joinedAt !== b.joinedAt) {
        return a.joinedAt - b.joinedAt;
      }
      return a.peerId.localeCompare(b.peerId);
    });

  return candidates.length > 0 ? candidates[0] : null;
}

export function applyHostElection(
  peers: PeerNode[],
  electedHostPeerId: string
): PeerNode[] {
  return peers.map((peer) => ({
    ...peer,
    isHost: peer.peerId === electedHostPeerId,
    connectionType:
      peer.peerId === electedHostPeerId
        ? 'host'
        : peer.connectionType === 'host'
        ? 'webrtc'
        : peer.connectionType,
  }));
}

export function mergeMessageHistory(
  localMessages: ChatMessage[],
  incomingMessages: ChatMessage[],
  options?: { authoritativeIncoming?: boolean }
): ChatMessage[] {
  const authoritative = Boolean(options?.authoritativeIncoming);
  const byId = new Map<string, ChatMessage>();

  for (const msg of localMessages) {
    byId.set(msg.id, msg);
  }

  for (const msg of incomingMessages) {
    const existing = byId.get(msg.id);
    if (!existing) {
      byId.set(msg.id, msg);
    } else {
      const mergedDelivered = Array.from(
        new Set([...existing.deliveredTo, ...msg.deliveredTo])
      );
      const mergedRead = Array.from(
        new Set([...existing.readBy, ...msg.readBy])
      );
      const latestGame =
        existing.game || msg.game
          ? (msg.game?.updatedAt ?? 0) >= (existing.game?.updatedAt ?? 0)
            ? msg.game || existing.game
            : existing.game
          : undefined;
      const mergedAttachments =
        existing.attachments?.length && msg.attachments?.length
          ? msg.attachments.map((incomingAtt) => {
              const prevAtt = existing.attachments.find((a) => a.id === incomingAtt.id);
              if (!prevAtt) return incomingAtt;
              const keepPrevMedia = Boolean(prevAtt.dataUrl) && !incomingAtt.dataUrl;
              const keepPrevCode = Boolean(prevAtt.codePacket) && !incomingAtt.codePacket;
              return {
                ...prevAtt,
                ...incomingAtt,
                ...(keepPrevMedia ? { dataUrl: prevAtt.dataUrl, transferProgress: 100 } : {}),
                ...(keepPrevCode ? { codePacket: prevAtt.codePacket } : {}),
                codeCodec: incomingAtt.codeCodec || prevAtt.codeCodec,
                codeChecksum: incomingAtt.codeChecksum || prevAtt.codeChecksum,
                codeLength: incomingAtt.codeLength || prevAtt.codeLength,
                codeRatio: incomingAtt.codeRatio ?? prevAtt.codeRatio,
                codeTransferId: incomingAtt.codeTransferId || prevAtt.codeTransferId,
                transferProgress:
                  keepPrevMedia || incomingAtt.dataUrl
                    ? 100
                    : Math.max(prevAtt.transferProgress ?? 0, incomingAtt.transferProgress ?? 0),
                transferError: keepPrevMedia ? undefined : incomingAtt.transferError,
              };
            })
          : msg.attachments?.length
          ? msg.attachments
          : existing.attachments;

      const existingEditedAt = typeof existing.editedAt === 'number' ? existing.editedAt : 0;
      const incomingEditedAt = typeof msg.editedAt === 'number' ? msg.editedAt : 0;
      const keepExistingEdit = existingEditedAt > incomingEditedAt;

      const mergedReactions = authoritative
        ? msg.reactions || {}
        : Object.keys(msg.reactions || {}).length >= Object.keys(existing.reactions || {}).length
        ? msg.reactions
        : existing.reactions;

      byId.set(msg.id, {
        ...existing,
        ...msg,
        ...(keepExistingEdit
          ? {
              text: existing.text,
              editedAt: existing.editedAt,
              codeBlock: existing.codeBlock,
            }
          : {}),
        attachments: mergedAttachments,
        ...(latestGame ? { game: latestGame } : {}),
        deliveredTo: mergedDelivered,
        readBy: mergedRead,
        reactions: mergedReactions,
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    if (a.timestamp !== b.timestamp) return a.timestamp - b.timestamp;
    return a.id.localeCompare(b.id);
  });
}

export function getFollowStatus(
  viewerId: string,
  targetUserId: string,
  relations: FollowRelation[]
): 'self' | 'none' | 'pending' | 'accepted' {
  if (viewerId === targetUserId) return 'self';
  const rel = relations.find(
    (r) => r.fromUserId === viewerId && r.toUserId === targetUserId
  );
  return rel ? rel.status : 'none';
}

export function canViewPrivateProfileContent(
  viewerId: string,
  targetProfile: UserProfile,
  relations: FollowRelation[]
): boolean {
  if (viewerId === targetProfile.id) return true;
  if (!targetProfile.isPrivate) return true;
  return getFollowStatus(viewerId, targetProfile.id, relations) === 'accepted';
}

export interface PasswordStrengthResult {
  ok: boolean;
  score: number; // 0..5
  label: 'Fraca' | 'Média' | 'Forte' | 'Excelente';
  unmet: string[];
}

/**
 * Enforces strong passwords for individual Pulso accounts:
 * minimum 8 chars, uppercase, lowercase, digit, and special character.
 */
export function validateStrongPassword(password: string): PasswordStrengthResult {
  const unmet: string[] = [];
  let score = 0;

  if (password.length >= 8) score += 1;
  else unmet.push('Mínimo de 8 caracteres');

  if (/[A-Z]/.test(password)) score += 1;
  else unmet.push('1 letra maiúscula');

  if (/[a-z]/.test(password)) score += 1;
  else unmet.push('1 letra minúscula');

  if (/[0-9]/.test(password)) score += 1;
  else unmet.push('1 número');

  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  else unmet.push('1 símbolo (!@#$...)');

  const label: PasswordStrengthResult['label'] =
    score >= 5 ? 'Excelente' : score >= 4 ? 'Forte' : score >= 3 ? 'Média' : 'Fraca';

  return {
    ok: unmet.length === 0,
    score,
    label,
    unmet,
  };
}

export function recordUnreadMessage(
  current: Record<string, {
    count: number;
    lastSenderId: string;
    lastSenderName: string;
    lastSenderColor?: string;
    lastSenderAvatar?: string;
    lastMessageAt: number;
  }>,
  msg: ChatMessage,
  currentUserId: string,
  activeRoomCode: string | null,
  isViewingChat: boolean
) {
  if (msg.systemEvent || msg.senderId === currentUserId) {
    return current;
  }
  if (isViewingChat && activeRoomCode === msg.roomCode) {
    return current;
  }
  const prev = current[msg.roomCode];
  return {
    ...current,
    [msg.roomCode]: {
      count: (prev?.count ?? 0) + 1,
      lastSenderId: msg.senderId,
      lastSenderName: msg.senderName,
      lastSenderColor: msg.senderColor,
      lastSenderAvatar: msg.senderAvatar,
      lastMessageAt: msg.timestamp,
    },
  };
}

export function clearRoomUnread<T extends Record<string, unknown>>(
  current: T,
  roomCode: string
): T {
  if (!(roomCode in current)) return current;
  const copy = { ...current };
  delete copy[roomCode];
  return copy;
}

/**
 * Evicts cached posts for other users' profiles when the viewer exits their profile,
 * preserving liked post IDs in account state.
 */
export function evictOtherProfileCache(
  cache: Record<string, SocialPost[]>,
  activeProfileId: string | null,
  currentUserId: string
): Record<string, SocialPost[]> {
  if (!activeProfileId || activeProfileId === currentUserId) {
    return {};
  }
  if (cache[activeProfileId]) {
    return { [activeProfileId]: cache[activeProfileId] };
  }
  return {};
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractHashtags(text: string): string[] {
  const matches = text.match(/#([a-zA-Z0-9_\u00C0-\u017F]{2,32})/g) || [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase())));
}

export function getVisibleFeedPosts(
  viewerId: string,
  posts: SocialPost[],
  profiles: Record<string, UserProfile>,
  relations: FollowRelation[],
  now = Date.now()
): SocialPost[] {
  return posts
    .filter((post) => {
      if (!isPostActive(post, now)) return false;
      if (post.authorId === viewerId) return true;
      const author = profiles[post.authorId];
      if (!author) return false;
      return canViewPrivateProfileContent(viewerId, author, relations);
    })
    .sort((a, b) => b.timestamp - a.timestamp);
}

export function sortProfileGridPosts(
  posts: SocialPost[],
  pinnedPostIds?: string[],
  postOrder?: string[],
  chronologicalOrder: 'oldest' | 'newest' = 'oldest'
): SocialPost[] {
  const pinnedSet = new Set((pinnedPostIds || []).slice(0, 3));
  const orderMap = new Map<string, number>();
  (postOrder || []).forEach((id, idx) => orderMap.set(id, idx));

  return posts.slice().sort((a, b) => {
    const aPinned = pinnedSet.has(a.id);
    const bPinned = pinnedSet.has(b.id);
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    if (aPinned && bPinned) {
      return (pinnedPostIds || []).indexOf(a.id) - (pinnedPostIds || []).indexOf(b.id);
    }
    const aOrd = orderMap.get(a.id);
    const bOrd = orderMap.get(b.id);
    if (aOrd !== undefined && bOrd !== undefined) return aOrd - bOrd;
    if (aOrd !== undefined) return -1;
    if (bOrd !== undefined) return 1;
    return chronologicalOrder === 'newest'
      ? b.timestamp - a.timestamp
      : a.timestamp - b.timestamp;
  });
}

export function canSendInGroup(group: GroupConfig, userId: string): boolean {
  if (!group.adminOnly) return true;
  if (group.creatorId === userId) return true;
  return Boolean(group.adminIds?.includes(userId));
}

export function recordSeenEventId(
  seen: Set<string>,
  eventId: string,
  maxSize = 600
): boolean {
  if (!eventId) return true;
  if (seen.has(eventId)) return false;
  seen.add(eventId);
  if (seen.size > maxSize) {
    const oldest = seen.values().next().value;
    if (oldest !== undefined) seen.delete(oldest);
  }
  return true;
}

export const VERIFIED_FOLLOWER_THRESHOLD = 10_000;

export function isProfileVerified(
  profile: UserProfile | null | undefined,
  followerCount = 0
): boolean {
  if (!profile) return false;
  return followerCount >= VERIFIED_FOLLOWER_THRESHOLD || Boolean(profile.isVerified);
}

export function shouldNotifyFromUser(
  mutedNotificationUserIds: string[] | undefined,
  fromUserId: string
): boolean {
  if (!fromUserId || !mutedNotificationUserIds || mutedNotificationUserIds.length === 0) {
    return true;
  }
  return !mutedNotificationUserIds.includes(fromUserId);
}

export function computeConnectionScore(
  latencyMs?: number,
  networkType?: string,
  now = Date.now(),
  joinedAt = now
): number {
  let score = 70;
  if (typeof latencyMs === 'number') {
    if (latencyMs <= 30) score = 98;
    else if (latencyMs <= 65) score = 92;
    else if (latencyMs <= 120) score = 82;
    else if (latencyMs <= 220) score = 65;
    else score = Math.max(20, 60 - Math.round((latencyMs - 220) / 15));
  }
  const net = (networkType || '').toLowerCase();
  if (net === 'ethernet' || net === 'wifi') score += 4;
  else if (net === '2g' || net === 'slow-2g') score -= 25;
  else if (net === '3g') score -= 10;

  const uptimeSec = Math.max(0, (now - joinedAt) / 1000);
  if (uptimeSec >= 30) score += 2;
  return Math.max(1, Math.min(100, score));
}

/**
 * Checks if another connected peer has a dramatically better connection than the current host
 * (e.g. current host latency degraded >= 180ms and challenger is >= 90ms faster) to migrate cleanly.
 */
export function shouldPromoteBetterHost(
  currentHost: PeerNode | null | undefined,
  peers: PeerNode[]
): PeerNode | null {
  if (!currentHost || peers.length < 2) return null;
  const hostLat = currentHost.latencyMs;
  if (typeof hostLat !== 'number' || hostLat < 180) return null;

  const best = electNextHost(peers, currentHost.peerId);
  if (!best || typeof best.latencyMs !== 'number') return null;
  if (best.latencyMs <= hostLat - 90) {
    return best;
  }
  return null;
}

export function paginateSlice<T>(
  items: T[],
  limit: number
): { visible: T[]; hasMore: boolean; remaining: number } {
  const safeLimit = Math.max(1, limit);
  if (items.length <= safeLimit) {
    return { visible: items, hasMore: false, remaining: 0 };
  }
  return {
    visible: items.slice(0, safeLimit),
    hasMore: true,
    remaining: items.length - safeLimit,
  };
}

export const MAX_PINNED_COMMENTS = 3;

export function toggleCommentLike(
  likedBy: string[] | undefined,
  userId: string
): string[] {
  const existing = Array.isArray(likedBy) ? likedBy : [];
  if (!userId) return existing;
  return existing.includes(userId)
    ? existing.filter((id) => id !== userId)
    : [...existing, userId];
}

export function togglePinCommentId(
  pinnedIds: string[] | undefined,
  commentId: string,
  maxPinned = MAX_PINNED_COMMENTS
): { pinnedIds: string[]; limitReached: boolean } {
  const current = Array.isArray(pinnedIds) ? pinnedIds.filter(Boolean) : [];
  if (!commentId) return { pinnedIds: current, limitReached: false };
  if (current.includes(commentId)) {
    return { pinnedIds: current.filter((id) => id !== commentId), limitReached: false };
  }
  if (current.length >= maxPinned) {
    return { pinnedIds: current, limitReached: true };
  }
  return { pinnedIds: [...current, commentId], limitReached: false };
}

export function didPostAuthorReplyToComment(
  comments: PostComment[],
  postAuthorId: string,
  commentId: string
): boolean {
  if (!postAuthorId || !commentId) return false;
  return comments.some(
    (c) => c.authorId === postAuthorId && c.replyToCommentId === commentId
  );
}

export function sortCommentsWithPinned(
  comments: PostComment[],
  pinnedIds?: string[]
): PostComment[] {
  const pinnedList = (pinnedIds || []).slice(0, MAX_PINNED_COMMENTS);
  const pinnedIndex = new Map<string, number>();
  pinnedList.forEach((id, idx) => pinnedIndex.set(id, idx));

  return comments.slice().sort((a, b) => {
    const aPin = pinnedIndex.get(a.id);
    const bPin = pinnedIndex.get(b.id);
    if (aPin !== undefined && bPin !== undefined) return aPin - bPin;
    if (aPin !== undefined) return -1;
    if (bPin !== undefined) return 1;
    return a.timestamp - b.timestamp;
  });
}

export function canDeletePostComment(
  post: SocialPost,
  comment: PostComment,
  requesterId: string
): boolean {
  if (!requesterId) return false;
  return post.authorId === requesterId || comment.authorId === requesterId;
}

export function removeFollowerRelation(
  relations: FollowRelation[],
  ownerUserId: string,
  followerUserId: string
): FollowRelation[] {
  return relations.filter(
    (r) => !(r.fromUserId === followerUserId && r.toUserId === ownerUserId)
  );
}

export function isSafeMediaUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^\/api\/media\/[a-zA-Z0-9._-]+$/.test(trimmed)) return true;
  if (/^data:(image|video|audio)\/[a-zA-Z0-9.+-]+(?:;[a-zA-Z0-9.=-]+)*;base64,/i.test(trimmed)) return true;
  if (/^data:application\/pdf(?:;[a-zA-Z0-9.=-]+)*;base64,/i.test(trimmed)) return true;
  if (/^data:text\/(plain|csv|markdown)(?:;[a-zA-Z0-9.=-]+)*;base64,/i.test(trimmed)) return true;
  return isSafeHttpUrl(trimmed);
}

export interface ChatWallpaperOption {
  id: GroupConfig['wallpaper'];
  label: string;
  previewBg: string;
}

export const CHAT_WALLPAPERS: ChatWallpaperOption[] = [
  { id: 'minimal', label: 'Minimalista', previewBg: 'linear-gradient(135deg, #f4f4f6, #e4e4ea)' },
  { id: 'gradient', label: 'Gradiente', previewBg: 'linear-gradient(135deg, #7c5cff, #ff5c93)' },
  { id: 'aurora-mesh', label: 'Aurora Mesh', previewBg: 'radial-gradient(circle at 20% 20%, #38bdf8, #7c5cff 55%, #ec4899)' },
  { id: 'cosmos', label: 'Cosmos', previewBg: 'radial-gradient(circle at 70% 25%, #6366f1, #090d1f 70%)' },
  { id: 'ocean-depth', label: 'Oceano', previewBg: 'linear-gradient(145deg, #0ea5e9, #0f172a)' },
  { id: 'botanical', label: 'Botânico', previewBg: 'linear-gradient(145deg, #10b981, #064e3b)' },
  { id: 'cyber-grid', label: 'Cyber Grade', previewBg: 'linear-gradient(135deg, #06b6d4, #6d28d9)' },
  { id: 'sunset-silk', label: 'Pôr do Sol', previewBg: 'linear-gradient(135deg, #f97316, #db2777)' },
  { id: 'obsidian-glass', label: 'Obsidiana', previewBg: 'linear-gradient(135deg, #27272a, #09090b)' },
  { id: 'sakura', label: 'Sakura', previewBg: 'linear-gradient(135deg, #fbcfe8, #f472b6)' },
  { id: 'grid', label: 'Pontilhado', previewBg: 'radial-gradient(#7c5cff 1.5px, #1e1e2b 1.5px)' },
  { id: 'midnight', label: 'Noturno', previewBg: 'linear-gradient(180deg, #0d0e1a, #1d1b38)' },
  { id: 'warm', label: 'Papel Quente', previewBg: 'linear-gradient(135deg, #fb923c, #f43f5e)' },
];

export function toggleOrCancelFollowRelation(
  relations: FollowRelation[],
  fromUserId: string,
  targetProfile: UserProfile,
  now = Date.now()
): { relations: FollowRelation[]; nextStatus: 'none' | 'pending' | 'accepted' } {
  if (!fromUserId || !targetProfile?.id || fromUserId === targetProfile.id) {
    return { relations, nextStatus: 'none' };
  }
  const existingIdx = relations.findIndex(
    (r) => r.fromUserId === fromUserId && r.toUserId === targetProfile.id
  );
  if (existingIdx >= 0) {
    return {
      relations: relations.filter((_, idx) => idx !== existingIdx),
      nextStatus: 'none',
    };
  }
  const nextStatus: 'pending' | 'accepted' = targetProfile.isPrivate ? 'pending' : 'accepted';
  return {
    relations: [
      ...relations,
      {
        fromUserId,
        toUserId: targetProfile.id,
        status: nextStatus,
        timestamp: now,
      },
    ],
    nextStatus,
  };
}

export function getVisibleReelsPosts(
  viewerId: string,
  posts: SocialPost[],
  profiles: Record<string, UserProfile>,
  relations: FollowRelation[],
  blockedUserIds: string[] = [],
  now = Date.now()
): SocialPost[] {
  return getVisibleFeedPosts(viewerId, posts, profiles, relations, now).filter(
    (p) => (p.isReel || p.mediaType === 'video') && !isUserBlocked(p.authorId, blockedUserIds)
  );
}

export function toggleChecklistItem(
  checklist: ChatMessage['checklist'],
  itemId: string,
  userId: string
): ChatMessage['checklist'] {
  if (!checklist || !userId) return checklist;
  return {
    ...checklist,
    items: checklist.items.map((item) => {
      if (item.id !== itemId) return item;
      const has = item.checkedBy.includes(userId);
      return {
        ...item,
        checkedBy: has
          ? item.checkedBy.filter((id) => id !== userId)
          : [...item.checkedBy, userId],
      };
    }),
  };
}

export function hasProfileChanged(
  existing: UserProfile | undefined,
  incoming: UserProfile
): boolean {
  if (!existing) return true;
  if (
    existing.name !== incoming.name ||
    existing.handle !== incoming.handle ||
    (existing.handleEditedCount ?? 0) !== (incoming.handleEditedCount ?? 0) ||
    existing.bio !== incoming.bio ||
    (existing.quickStatus || '') !== (incoming.quickStatus || '') ||
    (existing.status || 'online') !== (incoming.status || 'online') ||
    (existing.email || '') !== (incoming.email || '') ||
    (existing.phone || '') !== (incoming.phone || '') ||
    existing.avatarUrl !== incoming.avatarUrl ||
    existing.avatarFrame !== incoming.avatarFrame ||
    (existing.coverUrl || '') !== (incoming.coverUrl || '') ||
    (existing.coverPreset || '') !== (incoming.coverPreset || '') ||
    (existing.coverPositionY ?? 50) !== (incoming.coverPositionY ?? 50) ||
    (existing.location || '') !== (incoming.location || '') ||
    existing.accentColor !== incoming.accentColor ||
    Boolean(existing.isPrivate) !== Boolean(incoming.isPrivate) ||
    Boolean(existing.isVerified) !== Boolean(incoming.isVerified) ||
    existing.verifiedPalette !== incoming.verifiedPalette ||
    (existing.followerCount ?? 0) !== (incoming.followerCount ?? 0) ||
    existing.gridAspect !== incoming.gridAspect ||
    existing.profileLayout !== incoming.profileLayout
  ) {
    return true;
  }
  if (
    (existing.thoughtBubble?.text || '') !== (incoming.thoughtBubble?.text || '') ||
    (existing.thoughtBubble?.emoji || '') !== (incoming.thoughtBubble?.emoji || '') ||
    (existing.thoughtBubble?.expiresAt ?? 0) !== (incoming.thoughtBubble?.expiresAt ?? 0)
  ) {
    return true;
  }
  if (
    JSON.stringify(existing.links || []) !== JSON.stringify(incoming.links || []) ||
    JSON.stringify(existing.pinnedPostIds || []) !== JSON.stringify(incoming.pinnedPostIds || []) ||
    JSON.stringify(existing.postOrder || []) !== JSON.stringify(incoming.postOrder || []) ||
    JSON.stringify(existing.postCategories || {}) !== JSON.stringify(incoming.postCategories || {})
  ) {
    return true;
  }
  return false;
}

export interface CommentThread {
  root: PostComment;
  replies: PostComment[];
}

export function organizeCommentThreads(
  comments: PostComment[],
  pinnedIds?: string[]
): CommentThread[] {
  if (!Array.isArray(comments) || comments.length === 0) return [];
  const byId = new Map<string, PostComment>();
  for (const c of comments) {
    if (c && c.id) byId.set(c.id, c);
  }

  const resolveRootId = (comment: PostComment): string => {
    let curr = comment;
    const visited = new Set<string>([curr.id]);
    while (curr.replyToCommentId) {
      const parent = byId.get(curr.replyToCommentId);
      if (!parent || visited.has(parent.id)) break;
      visited.add(parent.id);
      curr = parent;
    }
    return curr.id;
  };

  const rootComments: PostComment[] = [];
  const repliesByRoot = new Map<string, PostComment[]>();

  for (const c of comments) {
    if (!c || !c.id) continue;
    const rootId = resolveRootId(c);
    if (rootId === c.id) {
      rootComments.push(c);
    } else {
      const list = repliesByRoot.get(rootId) || [];
      list.push(c);
      repliesByRoot.set(rootId, list);
    }
  }

  const sortedRoots = sortCommentsWithPinned(rootComments, pinnedIds);
  return sortedRoots.map((root) => ({
    root,
    replies: (repliesByRoot.get(root.id) || []).slice().sort((a, b) => a.timestamp - b.timestamp),
  }));
}

export function inferAttachmentKind(
  mimeType: string | undefined,
  fileName: string | undefined,
  forceMedia = false
): 'image' | 'video' | 'audio' | 'file' {
  const mime = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';

  const extMatch = (fileName || '').trim().toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  const ext = extMatch ? extMatch[1] : '';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'avif', 'bmp', 'tiff', 'svg', 'ico'].includes(ext)) {
    return 'image';
  }
  if (['mp4', 'mov', 'm4v', 'webm', 'mkv', '3gp', 'ogv', 'avi', 'mpeg', 'mpg', 'ts'].includes(ext)) {
    return 'video';
  }
  if (['mp3', 'm4a', 'wav', 'ogg', 'weba', 'aac', 'flac', 'opus'].includes(ext)) {
    return 'audio';
  }
  return forceMedia ? 'image' : 'file';
}

export function formatAttachmentPreviewLabel(
  msg:
    | Pick<
        ChatMessage,
        | 'text'
        | 'attachments'
        | 'location'
        | 'poll'
        | 'checklist'
        | 'sharedContact'
        | 'sharedPost'
        | 'highlightCard'
        | 'countdown'
        | 'game'
        | 'luckyDraw'
        | 'codeBlock'
        | 'eventCard'
        | 'moodCheck'
        | 'note'
        | 'reminder'
        | 'callLog'
      >
    | null
    | undefined
): string {
  if (!msg) return '';
  if (msg.callLog) {
    const kindLabel = msg.callLog.mode === 'video' ? 'Chamada de vídeo' : 'Chamada de áudio';
    if (msg.callLog.status === 'rejected') return `${kindLabel} recusada`;
    if (msg.callLog.status === 'missed') return `${kindLabel} não atendida`;
    return kindLabel;
  }
  if (msg.note) {
    return `Nota: ${msg.note.title}`;
  }
  if (msg.reminder) {
    return `Lembrete: ${msg.reminder.title}`;
  }
  if (msg.game) {
    return `Jogo: ${msg.game.title}`;
  }
  if (msg.luckyDraw) {
    return `Sorteio: ${msg.luckyDraw.winner}`;
  }
  if (msg.eventCard) {
    return `Evento: ${msg.eventCard.title}`;
  }
  if (msg.moodCheck) {
    return `Check-in: ${msg.moodCheck.prompt}`;
  }
  if (msg.codeBlock) {
    return `Código (${msg.codeBlock.language})${msg.codeBlock.title ? `: ${msg.codeBlock.title}` : ''}`;
  }
  if (msg.highlightCard) {
    const title = msg.highlightCard.title?.trim();
    const body = msg.text?.trim();
    return title ? `${title}${body ? `: ${body}` : ''}` : body || 'Cartão destacado';
  }
  if (msg.countdown) {
    return `Contagem: ${msg.countdown.title}`;
  }
  if (msg.text && msg.text.trim()) {
    return msg.text.replace(/\|\|[^|\n]+\|\|/g, '[spoiler]');
  }
  if (msg.location) return `Localização: ${msg.location.label}`;
  if (msg.poll) return `Enquete: ${msg.poll.question}`;
  if (msg.checklist) return `Lista: ${msg.checklist.title}`;
  if (msg.sharedContact) return `Contato: ${msg.sharedContact.name}`;
  if (msg.sharedPost) return `Publicação de @${msg.sharedPost.authorHandle}`;
  const first = Array.isArray(msg.attachments) ? msg.attachments[0] : undefined;
  if (!first) return 'Mensagem';
  switch (first.kind) {
    case 'image':
      return msg.attachments.length > 1 ? `${msg.attachments.length} fotos` : 'Foto';
    case 'video':
      return msg.attachments.length > 1 ? `${msg.attachments.length} vídeos` : 'Vídeo';
    case 'audio':
      return 'Mensagem de voz';
    case 'sticker':
      return 'Figurinha';
    default: {
      const isPdf =
        first.mimeType === 'application/pdf' || /\.pdf$/i.test(first.name || '');
      return isPdf ? `PDF: ${first.name || 'documento.pdf'}` : first.name || 'Arquivo';
    }
  }
}

export function isStickerAlreadySaved(
  stickers: StickerItem[] | undefined,
  dataUrl: string
): boolean {
  if (!dataUrl || !Array.isArray(stickers) || stickers.length === 0) return false;
  return stickers.some((s) => s.dataUrl === dataUrl);
}

export function mergeUniqueStickers(
  existing: StickerItem[] | undefined,
  incoming: StickerItem,
  maxStickers = 60
): StickerItem[] {
  const list = Array.isArray(existing) ? existing : [];
  if (!incoming || !incoming.dataUrl) return list;
  const filtered = list.filter(
    (s) => s.dataUrl !== incoming.dataUrl && s.id !== incoming.id
  );
  return [incoming, ...filtered].slice(0, maxStickers);
}

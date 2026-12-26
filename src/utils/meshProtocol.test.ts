import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POST_EDIT_WINDOW_MS,
  VERIFIED_FOLLOWER_THRESHOLD,
  applyProfileUpdateToGroups,
  buildDmRoomCode,
  canCreateAccountOnDevice,
  canDeleteStory,
  canEditHandleOnce,
  canEditPost,
  canViewPrivateProfileContent,
  clearRoomUnread,
  computeConnectionScore,
  electNextHost,
  evictOtherProfileCache,
  extractMentions,
  filterVisibleContacts,
  generateAppUserId,
  generateRoomCode,
  isChatMessageMutationEventKind,
  isMessageActive,
  isPostActive,
  isProfileVerified,
  isStoryActive,
  isThoughtActive,
  isUserBlocked,
  isUserOnlineInMesh,
  isValidRoomCode,
  leaveOrDeleteGroupFromState,
  mergeMessageHistory,
  paginateSlice,
  pruneDeletedMessages,
  recordDeletedMessageId,
  recordUnreadMessage,
  removeSavedContact,
  resolveCallTargetUserIds,
  resolveMessageSenderName,
  restoreSavedContact,
  searchProfiles,
  shouldNotifyFromUser,
  shouldPromoteBetterHost,
  validateStrongPassword,
  validateUniqueIdentity,
} from './meshProtocol.ts';
import type { ChatMessage, FollowRelation, GroupConfig, PeerNode, SocialPost, StoryItem, UserProfile } from '../types/app.ts';

test('generateRoomCode and generateAppUserId produce valid structured IDs', () => {
  const code = generateRoomCode('PLS');
  assert.equal(isValidRoomCode(code), true);
  assert.match(code, /^PLS-[A-Z0-9]{4}-[A-Z0-9]{2}$/);

  const uid = generateAppUserId();
  assert.match(uid, /^USR-[A-Z0-9]{4}-[A-Z0-9]$/);
});

test('buildDmRoomCode is order-independent and valid', () => {
  const ab = buildDmRoomCode('user-alpha', 'user-beta');
  const ba = buildDmRoomCode('user-beta', 'user-alpha');
  assert.equal(ab, ba);
  assert.equal(isValidRoomCode(ab), true);
});

test('validateUniqueIdentity enforces unique names, @handles, and once-only @handle editing', () => {
  const profiles: Record<string, UserProfile> = {
    'u-1': {
      id: 'u-1',
      appId: 'USR-1111-A',
      name: 'Clara Mendes',
      handle: 'clara.design',
      handleEditedCount: 0,
      bio: '',
      avatarUrl: '',
      accentColor: '#3b82f6',
      isPrivate: true,
      joinedAt: 1000,
    },
    'u-2': {
      id: 'u-2',
      appId: 'USR-2222-B',
      name: 'Rafael Costa',
      handle: 'rafael.studio',
      handleEditedCount: 1,
      bio: '',
      avatarUrl: '',
      accentColor: '#6366f1',
      isPrivate: true,
      joinedAt: 2000,
    },
  };

  const dupName = validateUniqueIdentity('clara mendes', 'rafael.studio', 'u-2', profiles);
  assert.equal(dupName.ok, false);

  const dupHandle = validateUniqueIdentity('Rafael Novo', '@CLARA.DESIGN', 'u-2', profiles);
  assert.equal(dupHandle.ok, false);

  const lockedHandle = validateUniqueIdentity(
    'Rafael Costa',
    'rafael.novo',
    'u-2',
    profiles,
    'rafael.studio',
    1
  );
  assert.equal(lockedHandle.ok, false);

  const firstHandleChange = validateUniqueIdentity(
    'Clara M.',
    'clara.foto',
    'u-1',
    profiles,
    'clara.design',
    0
  );
  assert.equal(firstHandleChange.ok, true);
});

test('canEditPost enforces 5-minute window and author ownership', () => {
  const now = 10_000_000;
  const post: SocialPost = {
    id: 'p1',
    authorId: 'u-1',
    kind: 'text',
    filterId: 'original',
    caption: 'Hello',
    timestamp: now - 60_000, // 1 min ago
    likedBy: [],
    savedBy: [],
    repostedBy: [],
    comments: [],
  };
  assert.equal(canEditPost(post, 'u-1', now), true);
  assert.equal(canEditPost(post, 'u-2', now), false);
  assert.equal(canEditPost(post, 'u-1', post.timestamp + POST_EDIT_WINDOW_MS + 1), false);
});

test('5-account device limit, handle edit once, block check, and profile search work accurately', () => {
  assert.equal(canCreateAccountOnDevice(4), true);
  assert.equal(canCreateAccountOnDevice(5), false);

  const profiles: Record<string, UserProfile> = {
    'u-1': {
      id: 'u-1',
      appId: 'USR-1027-A',
      name: 'Rafael Costa',
      handle: 'rafael.studio',
      handleEditedCount: 0,
      bio: 'Design e áudio',
      avatarUrl: '',
      accentColor: '#3b82f6',
      isPrivate: true,
      joinedAt: 1,
    },
    'u-2': {
      id: 'u-2',
      appId: 'USR-4481-C',
      name: 'Clara Mendes',
      handle: 'clara.design',
      handleEditedCount: 1,
      bio: 'Fotografia analógica',
      avatarUrl: '',
      accentColor: '#6366f1',
      isPrivate: true,
      joinedAt: 2,
    },
  };

  assert.equal(canEditHandleOnce(profiles['u-1']), true);
  assert.equal(canEditHandleOnce(profiles['u-2']), false);
  assert.equal(isUserBlocked('u-2', ['u-2']), true);
  assert.equal(isUserBlocked('u-1', ['u-2']), false);

  assert.equal(searchProfiles(profiles, 'USR-4481').length, 1);
  assert.equal(searchProfiles(profiles, '@clara')[0].id, 'u-2');
});

test('extractMentions and expiration helpers work deterministically', () => {
  const mentions = extractMentions('Oi @clara.design e @lucas.arq, olhem isso @clara.design');
  assert.deepEqual(mentions, ['clara.design', 'lucas.arq']);

  const now = 50000;
  assert.equal(isThoughtActive({ text: 'Oi', createdAt: 1, expiresAt: 60000, durationLabel: '1h' }, now), true);
  assert.equal(isThoughtActive({ text: 'Oi', createdAt: 1, expiresAt: 40000, durationLabel: '1h' }, now), false);

  const tempPost: SocialPost = {
    id: 'p1',
    authorId: 'u1',
    kind: 'text',
    filterId: 'original',
    caption: 'Temp',
    timestamp: 1000,
    expiresAt: 45000,
    likedBy: [],
    savedBy: [],
    repostedBy: [],
    comments: [],
  };
  assert.equal(isPostActive(tempPost, 46000), false);
  assert.equal(isPostActive(tempPost, 40000), true);

  const tempMsg: ChatMessage = {
    id: 'm1',
    roomCode: 'PLS-1',
    senderId: 'u1',
    senderName: 'A',
    senderHandle: 'a',
    senderAvatar: '',
    text: 'Segredo',
    timestamp: 1000,
    expiresAt: 55000,
    textStyle: 'normal',
    bubbleEffect: 'none',
    screenEffect: 'none',
    attachments: [],
    reactions: {},
    deliveredTo: [],
    readBy: [],
  };
  assert.equal(isMessageActive(tempMsg, 54000), true);
  assert.equal(isMessageActive(tempMsg, 56000), false);

  const permStory: StoryItem = {
    id: 'st-perm',
    authorId: 'u1',
    kind: 'video',
    mediaUrl: '/api/media/demo.mp4',
    filterId: 'original',
    timestamp: 1000,
    durationLabel: 'Permanente',
    viewedBy: [],
  };
  assert.equal(isStoryActive(permStory, 999_999_999), true);
  assert.equal(
    isStoryActive({ ...permStory, id: 'st-exp', expiresAt: 50000 }, 60000),
    false
  );
  assert.equal(
    isStoryActive({ ...permStory, id: 'st-ok', expiresAt: 70000 }, 60000),
    true
  );
});

test('electNextHost prefers lower-latency or longest-standing peer on host exit', () => {
  const peers: PeerNode[] = [
    {
      peerId: 'peer-host',
      userId: 'u1',
      name: 'Criador',
      handle: 'criador',
      avatarUrl: '',
      joinedAt: 1000,
      lastHeartbeat: 1000,
      latencyMs: 30,
      isHost: true,
      connectionType: 'host',
      deviceLabel: 'Mac',
    },
    {
      peerId: 'peer-2',
      userId: 'u2',
      name: 'Clara',
      handle: 'clara',
      avatarUrl: '',
      joinedAt: 2000,
      lastHeartbeat: 2000,
      latencyMs: 90,
      isHost: false,
      connectionType: 'webrtc',
      deviceLabel: 'iPhone',
    },
    {
      peerId: 'peer-3',
      userId: 'u3',
      name: 'Lucas',
      handle: 'lucas',
      avatarUrl: '',
      joinedAt: 3000,
      lastHeartbeat: 3000,
      latencyMs: 18,
      isHost: false,
      connectionType: 'webrtc',
      deviceLabel: 'Linux',
    },
  ];

  const nextHost = electNextHost(peers, 'peer-host');
  assert.equal(nextHost?.peerId, 'peer-3');
});

test('mergeMessageHistory merges idempotently without duplicates', () => {
  const baseMsg: ChatMessage = {
    id: 'm1',
    roomCode: 'PLS-2026-AR',
    senderId: 'u1',
    senderName: 'Clara',
    senderHandle: 'clara',
    senderAvatar: '',
    text: 'Olá',
    timestamp: 1000,
    textStyle: 'normal',
    bubbleEffect: 'none',
    screenEffect: 'none',
    attachments: [],
    reactions: {},
    deliveredTo: ['u1'],
    readBy: [],
  };
  const updatedMsg: ChatMessage = {
    ...baseMsg,
    reactions: { '❤️': ['u2'] },
    deliveredTo: ['u1', 'u2'],
    readBy: ['u2'],
  };
  const merged = mergeMessageHistory([baseMsg], [updatedMsg]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].reactions, { '❤️': ['u2'] });
});

test('private profile enforces follow permission before exposing content', () => {
  const target: UserProfile = {
    id: 'u-clara',
    appId: 'USR-4481-C',
    name: 'Clara',
    handle: 'clara',
    bio: 'Privada',
    avatarUrl: '',
    accentColor: '#3b82f6',
    isPrivate: true,
    joinedAt: 1000,
  };
  const pending: FollowRelation[] = [
    { fromUserId: 'u-rafael', toUserId: 'u-clara', status: 'pending', timestamp: 1200 },
  ];
  assert.equal(canViewPrivateProfileContent('u-rafael', target, pending), false);
  const accepted: FollowRelation[] = [
    { fromUserId: 'u-rafael', toUserId: 'u-clara', status: 'accepted', timestamp: 1200 },
  ];
  assert.equal(canViewPrivateProfileContent('u-rafael', target, accepted), true);
});

test('validateStrongPassword enforces all security criteria', () => {
  const weak = validateStrongPassword('abc');
  assert.equal(weak.ok, false);
  assert.equal(weak.unmet.length >= 3, true);

  const missingSymbol = validateStrongPassword('SenhaForte123');
  assert.equal(missingSymbol.ok, false);
  assert.equal(missingSymbol.unmet.includes('1 símbolo (!@#$...)'), true);

  const strong = validateStrongPassword('Pulso@2026!');
  assert.equal(strong.ok, true);
  assert.equal(strong.label, 'Excelente');
});

test('recordUnreadMessage tracks unread count + sender and clearRoomUnread resets it', () => {
  const msg: ChatMessage = {
    id: 'm-99',
    roomCode: 'PLS-ROOM-1',
    senderId: 'u-clara',
    senderName: 'Clara Mendes',
    senderHandle: 'clara',
    senderAvatar: '',
    senderColor: '#6366f1',
    text: 'Oi!',
    timestamp: 2000,
    textStyle: 'normal',
    bubbleEffect: 'none',
    screenEffect: 'none',
    attachments: [],
    reactions: {},
    deliveredTo: [],
    readBy: [],
  };

  // User is viewing profile, not chat -> records unread
  const step1 = recordUnreadMessage({}, msg, 'u-rafael', 'PLS-ROOM-1', false);
  assert.equal(step1['PLS-ROOM-1']?.count, 1);
  assert.equal(step1['PLS-ROOM-1']?.lastSenderName, 'Clara Mendes');
  assert.equal(step1['PLS-ROOM-1']?.lastSenderColor, '#6366f1');

  // Same room while actively viewing chat -> ignored
  const step2 = recordUnreadMessage(step1, msg, 'u-rafael', 'PLS-ROOM-1', true);
  assert.equal(step2['PLS-ROOM-1']?.count, 1);

  // Clear when opening room
  const cleared = clearRoomUnread(step1, 'PLS-ROOM-1');
  assert.equal(cleared['PLS-ROOM-1'], undefined);
});

test('evictOtherProfileCache clears other users posts on exit', () => {
  const post: SocialPost = {
    id: 'p-clara',
    authorId: 'u-clara',
    kind: 'text',
    filterId: 'original',
    caption: 'Foto',
    timestamp: 1000,
    likedBy: ['u-rafael'],
    savedBy: [],
    repostedBy: [],
    comments: [],
  };
  const cache = { 'u-clara': [post] };
  assert.equal(Object.keys(evictOtherProfileCache(cache, 'u-clara', 'u-rafael')).length, 1);
  assert.equal(Object.keys(evictOtherProfileCache(cache, 'u-rafael', 'u-rafael')).length, 0);
  assert.equal(Object.keys(evictOtherProfileCache(cache, null, 'u-rafael')).length, 0);
});

test('story expiration, author deletion permission, contact removal, and leaving groups work cleanly', () => {
  const now = 50_000;
  const story: StoryItem = {
    id: 'st-1',
    authorId: 'u-alice',
    kind: 'text',
    filterId: 'original',
    text: 'Bom dia',
    timestamp: 10_000,
    expiresAt: 60_000,
    viewedBy: [],
  };

  assert.equal(isStoryActive(story, now), true);
  assert.equal(isStoryActive(story, 65_000), false);
  assert.equal(canDeleteStory(story, 'u-alice'), true);
  assert.equal(canDeleteStory(story, 'u-bruno'), false);

  const removed1 = removeSavedContact([], 'u-bruno', 'u-alice');
  assert.deepEqual(removed1, ['u-bruno']);
  // Never remove self
  assert.deepEqual(removeSavedContact(removed1, 'u-alice', 'u-alice'), ['u-bruno']);

  const profiles: Record<string, UserProfile> = {
    'u-alice': {
      id: 'u-alice',
      appId: 'USR-1111-A',
      name: 'Alice',
      handle: 'alice',
      bio: '',
      avatarUrl: '',
      accentColor: '#3b82f6',
      isPrivate: true,
      joinedAt: 1,
    },
    'u-bruno': {
      id: 'u-bruno',
      appId: 'USR-2222-B',
      name: 'Bruno',
      handle: 'bruno',
      bio: '',
      avatarUrl: '',
      accentColor: '#10b981',
      isPrivate: true,
      joinedAt: 2,
    },
    'u-carla': {
      id: 'u-carla',
      appId: 'USR-3333-C',
      name: 'Carla',
      handle: 'carla',
      bio: '',
      avatarUrl: '',
      accentColor: '#6366f1',
      isPrivate: true,
      joinedAt: 3,
    },
  };
  assert.deepEqual(
    filterVisibleContacts(profiles, 'u-alice', removed1, []).map((p) => p.id),
    ['u-carla']
  );
  const restored = restoreSavedContact(removed1, 'u-bruno');
  assert.deepEqual(
    filterVisibleContacts(profiles, 'u-alice', restored, []).map((p) => p.id),
    ['u-bruno', 'u-carla']
  );

  const grp1: GroupConfig = {
    roomCode: 'PLS-1111-AA',
    kind: 'group',
    name: 'Sala 1',
    description: '',
    avatarUrl: '',
    creatorId: 'u-alice',
    hostPeerId: 'p1',
    accentColor: 'blue',
    wallpaper: 'minimal',
    allowMedia: true,
    allowCalls: true,
    requireApproval: false,
    createdAt: 100,
  };
  const afterLeave = leaveOrDeleteGroupFromState(
    { [grp1.roomCode]: grp1 },
    { [grp1.roomCode]: [] },
    { [grp1.roomCode]: { count: 2 } },
    grp1.roomCode,
    grp1.roomCode
  );
  assert.equal(Object.keys(afterLeave.groups).length, 0);
  assert.equal(afterLeave.activeRoomCode, null);
  assert.equal(afterLeave.messagesByRoom[grp1.roomCode], undefined);
  assert.equal(afterLeave.unreadByRoom[grp1.roomCode], undefined);
});

import {
  canSendInGroup,
  extractHashtags,
  getVisibleFeedPosts,
  isSafeHttpUrl,
  recordSeenEventId,
  sortProfileGridPosts,
} from './meshProtocol.ts';

test('isSafeHttpUrl, extractHashtags, getVisibleFeedPosts, sortProfileGridPosts, canSendInGroup, and recordSeenEventId', () => {
  assert.equal(isSafeHttpUrl('https://pulso.app/sobre'), true);
  assert.equal(isSafeHttpUrl('http://localhost:3000'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>'), false);

  assert.deepEqual(extractHashtags('Dia lindo #Fotografia #RioDeJaneiro #fotografia'), ['fotografia', 'riodejaneiro']);

  const profiles: Record<string, UserProfile> = {
    'u-a': {
      id: 'u-a',
      appId: 'USR-1',
      name: 'Alice',
      handle: 'alice',
      bio: '',
      avatarUrl: '',
      accentColor: '#7c5cff',
      isPrivate: true,
      joinedAt: 1,
    },
    'u-b': {
      id: 'u-b',
      appId: 'USR-2',
      name: 'Bruno',
      handle: 'bruno',
      bio: '',
      avatarUrl: '',
      accentColor: '#10b981',
      isPrivate: true,
      joinedAt: 2,
    },
    'u-c': {
      id: 'u-c',
      appId: 'USR-3',
      name: 'Carla',
      handle: 'carla',
      bio: '',
      avatarUrl: '',
      accentColor: '#ff5c93',
      isPrivate: false,
      joinedAt: 3,
    },
  };

  const posts: SocialPost[] = [
    { id: 'p1', authorId: 'u-a', kind: 'text', filterId: 'original', caption: 'Meu', timestamp: 100, likedBy: [], savedBy: [], repostedBy: [], comments: [] },
    { id: 'p2', authorId: 'u-b', kind: 'text', filterId: 'original', caption: 'Privado', timestamp: 200, likedBy: [], savedBy: [], repostedBy: [], comments: [] },
    { id: 'p3', authorId: 'u-c', kind: 'text', filterId: 'original', caption: 'Público', timestamp: 300, likedBy: [], savedBy: [], repostedBy: [], comments: [] },
  ];

  // u-a does not follow u-b yet -> sees p3 (public) and p1 (self), not p2 (private)
  assert.deepEqual(getVisibleFeedPosts('u-a', posts, profiles, [], 500).map((p) => p.id), ['p3', 'p1']);
  // Once accepted follow -> sees p2 as well
  const rels: FollowRelation[] = [{ fromUserId: 'u-a', toUserId: 'u-b', status: 'accepted', timestamp: 10 }];
  assert.deepEqual(getVisibleFeedPosts('u-a', posts, profiles, rels, 500).map((p) => p.id), ['p3', 'p2', 'p1']);

  const sortedGrid = sortProfileGridPosts(posts, ['p1'], ['p3', 'p2', 'p1']);
  assert.deepEqual(sortedGrid.map((p) => p.id), ['p1', 'p3', 'p2']);

  const adminGroup: GroupConfig = {
    roomCode: 'PLS-ADM-01',
    kind: 'group',
    name: 'Avisos',
    description: '',
    avatarUrl: '',
    creatorId: 'u-a',
    adminIds: ['u-b'],
    adminOnly: true,
    hostPeerId: 'p-1',
    accentColor: 'blue',
    wallpaper: 'minimal',
    allowMedia: true,
    allowCalls: true,
    requireApproval: false,
    createdAt: 1,
  };
  assert.equal(canSendInGroup(adminGroup, 'u-a'), true);
  assert.equal(canSendInGroup(adminGroup, 'u-b'), true);
  assert.equal(canSendInGroup(adminGroup, 'u-c'), false);

  const seen = new Set<string>();
  assert.equal(recordSeenEventId(seen, 'ev-1', 2), true);
  assert.equal(recordSeenEventId(seen, 'ev-1', 2), false);
  assert.equal(recordSeenEventId(seen, 'ev-2', 2), true);
  assert.equal(recordSeenEventId(seen, 'ev-3', 2), true);
  assert.equal(recordSeenEventId(seen, 'ev-1', 2), true); // ev-1 evicted by sliding cap 2
});

test('verified 10K threshold, notification muting, connection scoring, host promotion, and pagination work', () => {
  assert.equal(VERIFIED_FOLLOWER_THRESHOLD, 10_000);
  const baseProf: UserProfile = {
    id: 'u-1',
    appId: 'USR-1000-A',
    name: 'Marina',
    handle: 'marina',
    bio: '',
    avatarUrl: '',
    accentColor: '#7c5cff',
    isPrivate: false,
    joinedAt: 1000,
  };
  assert.equal(isProfileVerified(baseProf, 9999), false);
  assert.equal(isProfileVerified(baseProf, 10_000), true);
  assert.equal(isProfileVerified({ ...baseProf, isVerified: true }, 0), true);

  assert.equal(shouldNotifyFromUser(['u-muted'], 'u-muted'), false);
  assert.equal(shouldNotifyFromUser(['u-muted'], 'u-other'), true);

  assert.equal(computeConnectionScore(20, 'wifi', 60_000, 1000) > computeConnectionScore(280, '3g', 60_000, 1000), true);

  const slowHost: PeerNode = {
    peerId: 'p-host',
    userId: 'u-1',
    name: 'Host Lento',
    handle: 'host',
    avatarUrl: '',
    joinedAt: 1000,
    lastHeartbeat: 5000,
    latencyMs: 240,
    isHost: true,
    connectionType: 'host',
    deviceLabel: 'Web',
  };
  const fastPeer: PeerNode = {
    peerId: 'p-fast',
    userId: 'u-2',
    name: 'Peer Rápido',
    handle: 'fast',
    avatarUrl: '',
    joinedAt: 2000,
    lastHeartbeat: 5000,
    latencyMs: 22,
    isHost: false,
    connectionType: 'webrtc',
    deviceLabel: 'Desktop',
  };
  assert.equal(shouldPromoteBetterHost(slowHost, [slowHost, fastPeer])?.peerId, 'p-fast');
  assert.equal(shouldPromoteBetterHost({ ...slowHost, latencyMs: 60 }, [slowHost, fastPeer]), null);

  const page = paginateSlice([1, 2, 3, 4, 5], 3);
  assert.deepEqual(page.visible, [1, 2, 3]);
  assert.equal(page.hasMore, true);
  assert.equal(page.remaining, 2);
});

import {
  MAX_PINNED_COMMENTS,
  canDeletePostComment,
  didPostAuthorReplyToComment,
  isSafeMediaUrl,
  removeFollowerRelation,
  sortCommentsWithPinned,
  toggleCommentLike,
  togglePinCommentId,
} from './meshProtocol.ts';
import type { PostComment } from '../types/app.ts';

test('comment likes, pinning up to 3, sorting, author-replied detection, deletion, and follower removal work', () => {
  assert.equal(MAX_PINNED_COMMENTS, 3);

  const likes1 = toggleCommentLike([], 'u-2');
  assert.deepEqual(likes1, ['u-2']);
  assert.deepEqual(toggleCommentLike(likes1, 'u-2'), []);

  let pinned: string[] = [];
  for (const cid of ['c1', 'c2', 'c3']) {
    const res = togglePinCommentId(pinned, cid);
    assert.equal(res.limitReached, false);
    pinned = res.pinnedIds;
  }
  assert.deepEqual(pinned, ['c1', 'c2', 'c3']);

  // Attempting to pin a 4th comment stops at 3 and signals limitReached
  const fourth = togglePinCommentId(pinned, 'c4');
  assert.equal(fourth.limitReached, true);
  assert.deepEqual(fourth.pinnedIds, ['c1', 'c2', 'c3']);

  // Unpinning c2 allows pinning c4
  const unpin = togglePinCommentId(pinned, 'c2');
  assert.equal(unpin.limitReached, false);
  const pinFourth = togglePinCommentId(unpin.pinnedIds, 'c4');
  assert.deepEqual(pinFourth.pinnedIds, ['c1', 'c3', 'c4']);

  const comments: PostComment[] = [
    { id: 'c1', authorId: 'u-fan', authorName: 'Fan', authorHandle: 'fan', authorAvatar: '', text: 'Amei!', timestamp: 100 },
    { id: 'c2', authorId: 'u-other', authorName: 'Outro', authorHandle: 'outro', authorAvatar: '', text: 'Top', timestamp: 200 },
    { id: 'c3', authorId: 'u-owner', authorName: 'Autor', authorHandle: 'autor', authorAvatar: '', text: 'Obrigado!', timestamp: 300, replyToCommentId: 'c1' },
  ];

  assert.equal(didPostAuthorReplyToComment(comments, 'u-owner', 'c1'), true);
  assert.equal(didPostAuthorReplyToComment(comments, 'u-owner', 'c2'), false);

  const sorted = sortCommentsWithPinned(comments, ['c2']);
  assert.deepEqual(sorted.map((c) => c.id), ['c2', 'c1', 'c3']);

  const post: SocialPost = {
    id: 'p1',
    authorId: 'u-owner',
    kind: 'text',
    filterId: 'original',
    caption: 'Oi',
    timestamp: 10,
    likedBy: [],
    savedBy: [],
    repostedBy: [],
    comments,
  };
  assert.equal(canDeletePostComment(post, comments[0], 'u-owner'), true);
  assert.equal(canDeletePostComment(post, comments[0], 'u-fan'), true);
  assert.equal(canDeletePostComment(post, comments[0], 'u-other'), false);

  const rels: FollowRelation[] = [
    { fromUserId: 'u-fan', toUserId: 'u-owner', status: 'accepted', timestamp: 1 },
    { fromUserId: 'u-owner', toUserId: 'u-fan', status: 'accepted', timestamp: 2 },
  ];
  const afterRemove = removeFollowerRelation(rels, 'u-owner', 'u-fan');
  assert.equal(afterRemove.length, 1);
  assert.equal(afterRemove[0].fromUserId, 'u-owner');

  assert.equal(isSafeMediaUrl('/api/media/vid-123.mp4'), true);
  assert.equal(isSafeMediaUrl('/api/media/../secret'), false);
  assert.equal(isSafeMediaUrl('https://cdn.example.com/v.mp4'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
});

import {
  CHAT_WALLPAPERS,
  getVisibleReelsPosts,
  toggleChecklistItem,
  toggleOrCancelFollowRelation,
} from './meshProtocol.ts';

test('toggleOrCancelFollowRelation handles public unfollow and private request cancel offline/online', () => {
  const privateTarget: UserProfile = {
    id: 'u-priv',
    appId: 'USR-1',
    name: 'Privada',
    handle: 'privada',
    bio: '',
    avatarUrl: '',
    accentColor: '#3b82f6',
    isPrivate: true,
    joinedAt: 1000,
  };
  const publicTarget: UserProfile = {
    ...privateTarget,
    id: 'u-pub',
    handle: 'publica',
    isPrivate: false,
  };

  // Request private profile -> pending
  const req1 = toggleOrCancelFollowRelation([], 'u-me', privateTarget, 5000);
  assert.equal(req1.nextStatus, 'pending');
  assert.equal(req1.relations.length, 1);

  // Tap Solicitado again -> cancels request cleanly
  const cancel1 = toggleOrCancelFollowRelation(req1.relations, 'u-me', privateTarget, 6000);
  assert.equal(cancel1.nextStatus, 'none');
  assert.equal(cancel1.relations.length, 0);

  // Follow public profile -> accepted immediately, tap Seguindo again -> unfollow
  const reqPub = toggleOrCancelFollowRelation([], 'u-me', publicTarget, 7000);
  assert.equal(reqPub.nextStatus, 'accepted');
  const unfollowPub = toggleOrCancelFollowRelation(reqPub.relations, 'u-me', publicTarget, 8000);
  assert.equal(unfollowPub.nextStatus, 'none');
  assert.equal(unfollowPub.relations.length, 0);
});

test('getVisibleReelsPosts includes regular feed videos and respects privacy/blocks', () => {
  const profiles: Record<string, UserProfile> = {
    'u-me': { id: 'u-me', appId: 'U0', name: 'Eu', handle: 'eu', bio: '', avatarUrl: '', accentColor: '#111', isPrivate: false, joinedAt: 1 },
    'u-pub': { id: 'u-pub', appId: 'U1', name: 'Pub', handle: 'pub', bio: '', avatarUrl: '', accentColor: '#111', isPrivate: false, joinedAt: 2 },
    'u-priv': { id: 'u-priv', appId: 'U2', name: 'Priv', handle: 'priv', bio: '', avatarUrl: '', accentColor: '#111', isPrivate: true, joinedAt: 3 },
  };
  const posts: SocialPost[] = [
    { id: 'vid-feed', authorId: 'u-pub', kind: 'media', mediaType: 'video', isReel: false, mediaUrl: '/api/media/v1.mp4', filterId: 'original', caption: 'Video do feed', timestamp: 100, likedBy: [], savedBy: [], repostedBy: [], comments: [] },
    { id: 'img-feed', authorId: 'u-pub', kind: 'media', mediaType: 'image', mediaUrl: '/api/media/img.png', filterId: 'original', caption: 'Foto', timestamp: 200, likedBy: [], savedBy: [], repostedBy: [], comments: [] },
    { id: 'vid-priv', authorId: 'u-priv', kind: 'media', mediaType: 'video', isReel: true, mediaUrl: '/api/media/v2.mp4', filterId: 'original', caption: 'Privado', timestamp: 300, likedBy: [], savedBy: [], repostedBy: [], comments: [] },
  ];

  const visibleNoFollow = getVisibleReelsPosts('u-me', posts, profiles, [], [], 500);
  assert.deepEqual(visibleNoFollow.map((p) => p.id), ['vid-feed']);

  const visibleBlocked = getVisibleReelsPosts('u-me', posts, profiles, [], ['u-pub'], 500);
  assert.equal(visibleBlocked.length, 0);
});

test('CHAT_WALLPAPERS has 13 distinct wallpapers and toggleChecklistItem toggles user check state', () => {
  assert.equal(CHAT_WALLPAPERS.length, 13);
  assert.equal(new Set(CHAT_WALLPAPERS.map((w) => w.id)).size, 13);

  const checklist = {
    title: 'Lista da viagem',
    items: [
      { id: 'i1', text: 'Carregador', checkedBy: ['u1'] },
      { id: 'i2', text: 'Água', checkedBy: [] },
    ],
  };
  const step1 = toggleChecklistItem(checklist, 'i2', 'u1');
  assert.deepEqual(step1?.items[1].checkedBy, ['u1']);
  const step2 = toggleChecklistItem(step1, 'i2', 'u1');
  assert.deepEqual(step2?.items[1].checkedBy, []);
});

import {
  isPrivateDmRoom,
  shouldAutoPromoteRoomHost,
  shouldBroadcastGloballyEvent,
  shouldDeliverDirectDmEvent,
} from './meshProtocol.ts';

test('PV (DM-*) rooms lock host to initiator without latency hijacking and failover on exit', () => {
  const dmRoom = buildDmRoomCode('user-a', 'user-b');
  assert.equal(isPrivateDmRoom(dmRoom), true);
  assert.equal(shouldAutoPromoteRoomHost(dmRoom), false);

  assert.equal(isPrivateDmRoom('PLS-1234-AB'), false);
  assert.equal(shouldAutoPromoteRoomHost('PLS-1234-AB'), true);

  // Two-user PV: initiator leaves -> remaining participant automatically becomes host
  const initiator: PeerNode = {
    peerId: 'peer-initiator',
    userId: 'user-a',
    name: 'Alice',
    handle: 'alice',
    avatarUrl: '',
    joinedAt: 1000,
    lastHeartbeat: 1000,
    latencyMs: 40,
    isHost: true,
    connectionType: 'host',
    deviceLabel: 'Web',
  };
  const guest: PeerNode = {
    peerId: 'peer-guest',
    userId: 'user-b',
    name: 'Bruno',
    handle: 'bruno',
    avatarUrl: '',
    joinedAt: 2000,
    lastHeartbeat: 2000,
    latencyMs: 12,
    isHost: false,
    connectionType: 'webrtc',
    deviceLabel: 'Mobile',
  };
  const failoverHost = electNextHost([initiator, guest], 'peer-initiator');
  assert.equal(failoverHost?.peerId, 'peer-guest');

  // Event routing helpers
  assert.equal(shouldDeliverDirectDmEvent('chat:message'), true);
  assert.equal(shouldDeliverDirectDmEvent('chat:checklist-toggle'), true);
  assert.equal(shouldDeliverDirectDmEvent('chat:delivery'), true);
  assert.equal(shouldDeliverDirectDmEvent('chat:read'), true);
  assert.equal(shouldBroadcastGloballyEvent('profile:update'), true);
  assert.equal(shouldBroadcastGloballyEvent('social:post'), true);
  assert.equal(shouldBroadcastGloballyEvent('chat:message'), false);
});

import {
  applyChatEventToMessages,
  extractRoomCodeFromEvent,
  isChatMeshEventKind,
  mergeChatDeliveryOrRead,
  mergeGroupConfigForUser,
  resolveChatEventRecipients,
} from './meshProtocol.ts';

test('chat event room extraction, recipient resolution, reply preservation, and DM sync merge work reliably', () => {
  assert.equal(isChatMeshEventKind('chat:message'), true);
  assert.equal(isChatMeshEventKind('chat:read'), true);
  assert.equal(isChatMeshEventKind('social:post'), false);

  // Forwarding message into another room resolves destination roomCode, not active fallback roomCode
  const forwardedEvent = {
    kind: 'chat:message',
    message: {
      id: 'm-fwd',
      roomCode: 'pls-9999-zz',
      senderId: 'u-1',
      text: 'Encaminhada',
    },
  };
  assert.equal(extractRoomCodeFromEvent(forwardedEvent, 'DM-U1-U2'), 'PLS-9999-ZZ');
  assert.equal(
    extractRoomCodeFromEvent({ kind: 'chat:edit', roomCode: 'dm-u1-u2', messageId: 'm1', newText: 'ok' }, 'PLS-1'),
    'DM-U1-U2'
  );

  // Group recipient resolution includes creator, admins, members, and active room peers
  const grp: GroupConfig = {
    roomCode: 'PLS-7777-AB',
    kind: 'group',
    name: 'Equipe Design',
    description: '',
    avatarUrl: '',
    creatorId: 'u-1',
    adminIds: ['u-1', 'u-2'],
    memberIds: ['u-1', 'u-2', 'u-3'],
    hostPeerId: 'p1',
    accentColor: 'blue',
    wallpaper: 'minimal',
    allowMedia: true,
    allowCalls: true,
    requireApproval: false,
    createdAt: 1000,
  };
  const recipients = resolveChatEventRecipients(grp, { kind: 'chat:message', message: { senderId: 'u-3' } }, ['u-4']);
  assert.deepEqual(recipients.sort(), ['u-1', 'u-2', 'u-3', 'u-4']);

  // Merging DM group config preserves partner's name/avatar for recipient (never flips to sender's target name)
  const profiles: Record<string, UserProfile> = {
    'u-1': { id: 'u-1', appId: 'U1', name: 'Alice', handle: 'alice', bio: '', avatarUrl: 'alice.png', accentColor: '#111', isPrivate: false, joinedAt: 1 },
    'u-2': { id: 'u-2', appId: 'U2', name: 'Bruno', handle: 'bruno', bio: '', avatarUrl: 'bruno.png', accentColor: '#222', isPrivate: false, joinedAt: 2 },
  };
  const dmFromAlicePerspective: GroupConfig = {
    roomCode: 'DM-U1-U2',
    kind: 'dm',
    dmParticipantIds: ['u-1', 'u-2'],
    name: 'Bruno',
    description: 'PV com Bruno',
    avatarUrl: 'bruno.png',
    creatorId: 'u-1',
    hostPeerId: 'p-alice',
    accentColor: 'indigo',
    wallpaper: 'gradient',
    allowMedia: true,
    allowCalls: true,
    requireApproval: false,
    createdAt: 1000,
  };
  const mergedForBruno = mergeGroupConfigForUser(undefined, dmFromAlicePerspective, 'u-2', profiles);
  assert.equal(mergedForBruno.name, 'Alice');
  assert.equal(mergedForBruno.avatarUrl, 'alice.png');
  assert.deepEqual(mergedForBruno.memberIds?.sort(), ['u-1', 'u-2']);

  // applyChatEventToMessages preserves replyTo and updates delivery/read receipts cleanly
  const msgWithReply: ChatMessage = {
    id: 'm-rep-1',
    roomCode: 'DM-U1-U2',
    senderId: 'u-2',
    senderName: 'Bruno',
    senderHandle: 'bruno',
    senderAvatar: '',
    text: 'Com certeza!',
    timestamp: 2000,
    textStyle: 'normal',
    bubbleEffect: 'none',
    screenEffect: 'none',
    attachments: [],
    replyTo: {
      messageId: 'm-orig-1',
      senderName: 'Alice',
      textPreview: 'Vamos testar hoje?',
    },
    reactions: {},
    deliveredTo: ['u-2'],
    readBy: ['u-2'],
  };
  const afterInsert = applyChatEventToMessages([], { kind: 'chat:message', message: msgWithReply }, 'DM-U1-U2');
  assert.equal(afterInsert.length, 1);
  assert.equal(afterInsert[0].replyTo?.messageId, 'm-orig-1');
  assert.equal(afterInsert[0].replyTo?.senderName, 'Alice');

  const afterDelivery = mergeChatDeliveryOrRead(afterInsert, ['m-rep-1'], 'u-1', 'delivery');
  assert.deepEqual(afterDelivery[0].deliveredTo, ['u-2', 'u-1']);
  assert.deepEqual(afterDelivery[0].readBy, ['u-2']);

  const afterRead = applyChatEventToMessages(
    afterDelivery,
    { kind: 'chat:read', roomCode: 'DM-U1-U2', messageIds: ['m-rep-1'], userId: 'u-1' },
    'DM-U1-U2'
  );
  assert.deepEqual(afterRead[0].deliveredTo, ['u-2', 'u-1']);
  assert.deepEqual(afterRead[0].readBy, ['u-2', 'u-1']);
});

import { hasProfileChanged, organizeCommentThreads } from './meshProtocol.ts';

test('sortProfileGridPosts defaults oldest-to-newest, hasProfileChanged tracks cover/privacy/links, and organizeCommentThreads groups replies cleanly', () => {
  const posts: SocialPost[] = [
    { id: 'p-old', authorId: 'u-1', kind: 'text', filterId: 'original', caption: '1', timestamp: 100, likedBy: [], savedBy: [], repostedBy: [], comments: [] },
    { id: 'p-mid', authorId: 'u-1', kind: 'text', filterId: 'original', caption: '2', timestamp: 200, likedBy: [], savedBy: [], repostedBy: [], comments: [] },
    { id: 'p-new', authorId: 'u-1', kind: 'text', filterId: 'original', caption: '3', timestamp: 300, likedBy: [], savedBy: [], repostedBy: [], comments: [] },
  ];
  assert.deepEqual(sortProfileGridPosts(posts).map((p) => p.id), ['p-old', 'p-mid', 'p-new']);
  assert.deepEqual(sortProfileGridPosts(posts, [], [], 'newest').map((p) => p.id), ['p-new', 'p-mid', 'p-old']);

  const baseProfile: UserProfile = {
    id: 'u-1',
    appId: 'USR-1',
    name: 'Ana',
    handle: 'ana',
    bio: 'Bio',
    avatarUrl: '',
    coverPreset: 'grad-1',
    coverPositionY: 50,
    location: 'SP',
    links: [{ id: 'l1', title: 'Site', url: 'https://pulso.app' }],
    accentColor: '#7c5cff',
    isPrivate: false,
    joinedAt: 1000,
  };
  assert.equal(hasProfileChanged(baseProfile, { ...baseProfile }), false);
  assert.equal(hasProfileChanged(baseProfile, { ...baseProfile, coverPreset: 'grad-2' }), true);
  assert.equal(hasProfileChanged(baseProfile, { ...baseProfile, location: 'RJ' }), true);
  assert.equal(hasProfileChanged(baseProfile, { ...baseProfile, isPrivate: true }), true);
  assert.equal(hasProfileChanged(baseProfile, { ...baseProfile, links: [] }), true);

  const comments: PostComment[] = [
    { id: 'r1', authorId: 'u-1', authorName: 'Ana', authorHandle: 'ana', authorAvatar: '', text: 'Primeiro', timestamp: 100 },
    { id: 'r2', authorId: 'u-2', authorName: 'Bruno', authorHandle: 'bruno', authorAvatar: '', text: 'Segundo', timestamp: 200 },
    { id: 'c1', authorId: 'u-2', authorName: 'Bruno', authorHandle: 'bruno', authorAvatar: '', text: 'Resp 1', timestamp: 150, replyToCommentId: 'r1' },
    { id: 'c2', authorId: 'u-3', authorName: 'Carla', authorHandle: 'carla', authorAvatar: '', text: 'Resp aninhada', timestamp: 250, replyToCommentId: 'c1' },
    { id: 'orphan', authorId: 'u-3', authorName: 'Carla', authorHandle: 'carla', authorAvatar: '', text: 'Orfã', timestamp: 300, replyToCommentId: 'deleted-id' },
  ];
  const threads = organizeCommentThreads(comments, ['r2']);
  assert.deepEqual(threads.map((t) => t.root.id), ['r2', 'r1', 'orphan']);
  assert.deepEqual(threads[0].replies, []);
  assert.deepEqual(threads[1].replies.map((r) => r.id), ['c1', 'c2']);
  assert.deepEqual(threads[2].replies, []);
});

import {
  formatAttachmentPreviewLabel,
  inferAttachmentKind,
} from './meshProtocol.ts';

test('isSafeMediaUrl accepts codec-parameterized audio data URLs and server media URLs while blocking unsafe schemes', () => {
  assert.equal(isSafeMediaUrl('data:audio/webm;codecs=opus;base64,GkXfo59ChoEBQveBAULygQ=='), true);
  assert.equal(isSafeMediaUrl('data:audio/ogg;codecs=opus;base64,T2dnUw=='), true);
  assert.equal(isSafeMediaUrl('data:audio/mp4;base64,AAAA'), true);
  assert.equal(isSafeMediaUrl('/api/media/voice-123.webm'), true);
  assert.equal(isSafeMediaUrl('/api/media/m-photo-1.jpg'), true);
  assert.equal(isSafeMediaUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeMediaUrl('data:video/mp4;base64,AAAA'), true);
  assert.equal(isSafeMediaUrl('data:text/html;base64,PHNjcmlwdD4='), false);
});

test('inferAttachmentKind identifies photos and videos from MIME or filename extension even when MIME is blank', () => {
  assert.equal(inferAttachmentKind('image/jpeg', 'photo.jpg', false), 'image');
  assert.equal(inferAttachmentKind('', 'IMG_1024.HEIC', false), 'image');
  assert.equal(inferAttachmentKind('application/octet-stream', 'clip.MOV', true), 'video');
  assert.equal(inferAttachmentKind('video/mp4', 'video.mp4', false), 'video');
  assert.equal(inferAttachmentKind('', 'voice.m4a', false), 'audio');
  assert.equal(inferAttachmentKind('', 'manual.pdf', false), 'file');
  assert.equal(inferAttachmentKind('', 'unknown-media', true), 'image');
});

test('applyChatEventToMessages preserves photo and video attachments and formatAttachmentPreviewLabel formats summaries cleanly', () => {
  const photoMsg: ChatMessage = {
    id: 'm-photo-1',
    roomCode: 'DM-A-B',
    senderId: 'u-1',
    senderName: 'Ana',
    senderHandle: 'ana',
    senderAvatar: '',
    text: '',
    timestamp: 5000,
    textStyle: 'normal',
    bubbleEffect: 'none',
    screenEffect: 'none',
    attachments: [
      {
        id: 'att-1',
        kind: 'image',
        name: 'praia.jpg',
        mimeType: 'image/jpeg',
        size: 120000,
        dataUrl: '/api/media/m-praia.jpg',
      },
    ],
    reactions: {},
    deliveredTo: ['u-1'],
    readBy: [],
  };

  const after = applyChatEventToMessages([], { kind: 'chat:message', message: photoMsg }, 'dm-a-b');
  assert.equal(after.length, 1);
  assert.equal(after[0].attachments.length, 1);
  assert.equal(after[0].attachments[0].kind, 'image');
  assert.equal(after[0].attachments[0].dataUrl, '/api/media/m-praia.jpg');
  assert.equal(formatAttachmentPreviewLabel(after[0]), 'Foto');
  assert.equal(
    formatAttachmentPreviewLabel({
      text: '',
      attachments: [
        { id: 'v1', kind: 'video', name: 'clipe.mp4', mimeType: 'video/mp4', size: 1000, dataUrl: '/api/media/v.mp4' },
      ],
    }),
    'Vídeo'
  );
});

import {
  isStickerAlreadySaved,
  mergeUniqueStickers,
} from './meshProtocol.ts';
import { VOICE_EFFECTS } from './voiceEffects.ts';
import type { StickerItem } from '../types/app.ts';

test('saved sticker deduplication, profile cover diffing, highlightCard/countdown preview labels, and 12 voice effects', () => {
  const s1: StickerItem = {
    id: 'stk-1',
    ownerId: 'u-1',
    name: 'Raio',
    dataUrl: '/api/media/stk-1.png',
    createdAt: 100,
  };
  const s2: StickerItem = {
    id: 'stk-2',
    ownerId: 'u-2',
    name: 'Raio cópia',
    dataUrl: '/api/media/stk-1.png',
    createdAt: 200,
  };
  const s3: StickerItem = {
    id: 'stk-3',
    ownerId: 'u-1',
    name: 'Fogo',
    dataUrl: '/api/media/stk-3.png',
    createdAt: 300,
  };

  assert.equal(isStickerAlreadySaved([s1], '/api/media/stk-1.png'), true);
  assert.equal(isStickerAlreadySaved([s1], '/api/media/stk-other.png'), false);

  const merged = mergeUniqueStickers([s1], s2);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'stk-2');

  const mergedWithNew = mergeUniqueStickers(merged, s3, 2);
  assert.equal(mergedWithNew.length, 2);
  assert.equal(mergedWithNew[0].id, 'stk-3');

  const pBase: UserProfile = {
    id: 'u-cov',
    appId: 'USR-9999-X',
    name: 'Clara',
    handle: 'clara',
    bio: '',
    avatarUrl: '',
    coverUrl: '',
    coverPreset: 'grad-1',
    coverPositionY: 50,
    accentColor: '#7c5cff',
    isPrivate: false,
    joinedAt: 10,
  };
  assert.equal(hasProfileChanged(pBase, { ...pBase, coverUrl: '/api/media/cover.jpg' }), true);
  assert.equal(hasProfileChanged({ ...pBase, coverUrl: '/api/media/cover.jpg' }, { ...pBase, coverUrl: '' }), true);
  assert.equal(hasProfileChanged(pBase, { ...pBase, coverPositionY: 25 }), true);

  assert.equal(
    formatAttachmentPreviewLabel({
      text: 'Encontro às 20h',
      attachments: [],
      highlightCard: { title: 'Aviso', theme: 'aurora', emoji: '✨' },
    }),
    'Aviso: Encontro às 20h'
  );
  assert.equal(
    formatAttachmentPreviewLabel({
      text: '',
      attachments: [],
      countdown: { title: 'Live', targetTimestamp: Date.now() + 60_000 },
    }),
    'Contagem: Live'
  );

  assert.equal(VOICE_EFFECTS.length, 12);
  assert.equal(new Set(VOICE_EFFECTS.map((e) => e.id)).size, 12);
});

test('isSafeMediaUrl allows PDFs, chat:game-move mutates room messages, and preview labels format PDFs/games/luckyDraw', () => {
  assert.equal(isSafeMediaUrl('data:application/pdf;base64,JVBERi0xLjQK'), true);
  assert.equal(isSafeMediaUrl('data:text/csv;base64,YSxi'), true);
  assert.equal(isSafeMediaUrl('/api/media/m-123.pdf'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);

  assert.equal(shouldDeliverDirectDmEvent('chat:game-move'), true);
  assert.equal(isChatMeshEventKind('chat:game-move'), true);

  assert.equal(
    formatAttachmentPreviewLabel({
      text: '',
      attachments: [
        {
          id: 'att-pdf',
          kind: 'file',
          name: 'contrato.pdf',
          mimeType: 'application/pdf',
          size: 1024,
          dataUrl: '/api/media/contrato.pdf',
        },
      ],
    }),
    'PDF: contrato.pdf'
  );

  assert.equal(
    formatAttachmentPreviewLabel({
      text: '',
      attachments: [],
      luckyDraw: {
        title: 'Quem paga o café?',
        options: ['Ana', 'Bob'],
        winner: 'Bob',
        winnerIndex: 1,
        createdAt: 1000,
      },
    }),
    'Sorteio: Bob'
  );

  const gameMsg: ChatMessage = {
    id: 'msg-gm-1',
    roomCode: 'DM-U1-U2',
    senderId: 'u-1',
    senderName: 'Ana',
    senderHandle: 'ana',
    senderAvatar: '',
    text: 'Jogo da Velha',
    timestamp: 5000,
    textStyle: 'normal',
    bubbleEffect: 'none',
    screenEffect: 'none',
    attachments: [],
    reactions: {},
    deliveredTo: ['u-1'],
    readBy: [],
    game: {
      gameId: 'gm-1',
      type: 'tictactoe',
      mode: '1v1',
      title: 'Jogo da Velha',
      status: 'playing',
      teamAlfa: { name: 'Ana', playerIds: ['u-1'] },
      teamOmega: { name: 'Bob', playerIds: ['u-2'] },
      turnSide: 'alfa',
      scores: { alfa: 0, omega: 0 },
      round: 1,
      board: Array(9).fill(null),
      updatedAt: 5000,
    },
  };

  assert.equal(formatAttachmentPreviewLabel(gameMsg), 'Jogo: Jogo da Velha');

  const afterMove = applyChatEventToMessages(
    [gameMsg],
    {
      kind: 'chat:game-move',
      roomCode: 'DM-U1-U2',
      messageId: 'msg-gm-1',
      action: 'move',
      userId: 'u-1',
      cellIndex: 4,
      now: 5100,
    },
    'DM-U1-U2'
  );
  assert.equal(afterMove[0].game?.board?.[4], 'alfa');
  assert.equal(afterMove[0].game?.turnSide, 'omega');
});

test('resolveCallTargetUserIds, isUserOnlineInMesh, and callLog preview formatting work cross-room', () => {
  const dmGroup: GroupConfig = {
    roomCode: 'DM-U1-U2',
    name: 'Bob',
    description: '',
    avatarUrl: '',
    accentColor: 'emerald',
    wallpaper: 'minimal',
    creatorId: 'u-1',
    hostPeerId: '',
    createdAt: 1000,
    kind: 'dm',
    dmParticipantIds: ['u-1', 'u-2'],
    memberIds: ['u-1', 'u-2'],
    allowMedia: true,
    allowCalls: true,
    requireApproval: false,
  };

  const targets = resolveCallTargetUserIds(dmGroup, ['u-1', 'u-3'], ['u-4'], 'u-1');
  assert.deepEqual(targets.sort(), ['u-2', 'u-3', 'u-4']);

  const peerOnline: PeerNode = {
    peerId: 'p-2',
    userId: 'u-2',
    name: 'Bob',
    handle: 'bob',
    avatarUrl: '',
    accentColor: '#008069',
    joinedAt: 1000,
    lastHeartbeat: 1000,
    isHost: false,
    connectionType: 'webrtc',
    deviceLabel: 'Web',
  };
  assert.equal(isUserOnlineInMesh('u-2', [peerOnline], []), true);
  assert.equal(isUserOnlineInMesh('u-9', [peerOnline], []), false);
  assert.equal(isUserOnlineInMesh(null, [peerOnline], []), false);

  assert.equal(
    formatAttachmentPreviewLabel({
      text: '',
      attachments: [],
      callLog: { mode: 'video', status: 'ended', durationSec: 42 },
    }),
    'Chamada de vídeo'
  );
  assert.equal(
    formatAttachmentPreviewLabel({
      text: '',
      attachments: [],
      callLog: { mode: 'audio', status: 'missed' },
    }),
    'Chamada de áudio não atendida'
  );
  assert.equal(
    formatAttachmentPreviewLabel({
      text: '',
      attachments: [],
      callLog: { mode: 'video', status: 'rejected' },
    }),
    'Chamada de vídeo recusada'
  );
});

test('chat:event-rsvp, chat:mood-vote, and codeBlock preview labels sync cleanly', () => {
  assert.equal(shouldDeliverDirectDmEvent('chat:event-rsvp'), true);
  assert.equal(shouldDeliverDirectDmEvent('chat:mood-vote'), true);
  assert.equal(isChatMeshEventKind('chat:event-rsvp'), true);
  assert.equal(isChatMeshEventKind('chat:mood-vote'), true);

  assert.equal(
    formatAttachmentPreviewLabel({
      text: '',
      attachments: [],
      codeBlock: { title: 'Util', language: 'ts', code: 'export const x = 1;' },
    }),
    'Código (ts): Util'
  );

  const eventMsg: ChatMessage = {
    id: 'msg-ev-1',
    roomCode: 'DM-U1-U2',
    senderId: 'u-1',
    senderName: 'Ana',
    senderHandle: 'ana',
    senderAvatar: '',
    text: 'Reunião semanal',
    timestamp: 6000,
    textStyle: 'normal',
    bubbleEffect: 'none',
    screenEffect: 'none',
    attachments: [],
    reactions: {},
    deliveredTo: ['u-1'],
    readBy: [],
    eventCard: {
      title: 'Reunião semanal',
      dateTime: 'Sexta, 18:00',
      location: 'Sala Vídeo',
      rsvp: { going: ['u-1'], maybe: [], declined: [] },
    },
  };
  assert.equal(formatAttachmentPreviewLabel(eventMsg), 'Evento: Reunião semanal');

  const afterGoing = applyChatEventToMessages(
    [eventMsg],
    { kind: 'chat:event-rsvp', roomCode: 'DM-U1-U2', messageId: 'msg-ev-1', userId: 'u-2', status: 'going' },
    'DM-U1-U2'
  );
  assert.deepEqual(afterGoing[0].eventCard?.rsvp.going, ['u-1', 'u-2']);

  const afterMaybe = applyChatEventToMessages(
    afterGoing,
    { kind: 'chat:event-rsvp', roomCode: 'DM-U1-U2', messageId: 'msg-ev-1', userId: 'u-2', status: 'maybe' },
    'DM-U1-U2'
  );
  assert.deepEqual(afterMaybe[0].eventCard?.rsvp.going, ['u-1']);
  assert.deepEqual(afterMaybe[0].eventCard?.rsvp.maybe, ['u-2']);

  const moodMsg: ChatMessage = {
    id: 'msg-mood-1',
    roomCode: 'DM-U1-U2',
    senderId: 'u-1',
    senderName: 'Ana',
    senderHandle: 'ana',
    senderAvatar: '',
    text: 'Como você está?',
    timestamp: 7000,
    textStyle: 'normal',
    bubbleEffect: 'none',
    screenEffect: 'none',
    attachments: [],
    reactions: {},
    deliveredTo: ['u-1'],
    readBy: [],
    moodCheck: {
      prompt: 'Como você está?',
      options: [
        { id: 'great', emoji: '🔥', label: 'Ótimo', voterIds: ['u-1'] },
        { id: 'chill', emoji: '😌', label: 'Tranquilo', voterIds: [] },
      ],
    },
  };
  assert.equal(formatAttachmentPreviewLabel(moodMsg), 'Check-in: Como você está?');

  const afterMood1 = applyChatEventToMessages(
    [moodMsg],
    { kind: 'chat:mood-vote', roomCode: 'DM-U1-U2', messageId: 'msg-mood-1', optionId: 'chill', userId: 'u-1' },
    'DM-U1-U2'
  );
  assert.deepEqual(afterMood1[0].moodCheck?.options[0].voterIds, []);
  assert.deepEqual(afterMood1[0].moodCheck?.options[1].voterIds, ['u-1']);

  const afterMoodToggleOff = applyChatEventToMessages(
    afterMood1,
    { kind: 'chat:mood-vote', roomCode: 'DM-U1-U2', messageId: 'msg-mood-1', optionId: 'chill', userId: 'u-1' },
    'DM-U1-U2'
  );
  assert.deepEqual(afterMoodToggleOff[0].moodCheck?.options[1].voterIds, []);
});

test('isChatMessageMutationEventKind covers all mutating chat events including RSVP, mood, and code-update', () => {
  assert.equal(isChatMessageMutationEventKind('chat:message'), false);
  assert.equal(isChatMessageMutationEventKind('group:config'), false);
  assert.equal(isChatMessageMutationEventKind('profile:update'), false);

  for (const kind of [
    'chat:edit',
    'chat:code-update',
    'chat:delete',
    'chat:reaction',
    'chat:pin',
    'chat:once-opened',
    'chat:poll-vote',
    'chat:checklist-toggle',
    'chat:event-rsvp',
    'chat:mood-vote',
    'chat:game-move',
    'chat:delivery',
    'chat:read',
  ]) {
    assert.equal(isChatMessageMutationEventKind(kind), true, `${kind} must be handled as mutation`);
  }
});

test('chat:code-update updates codeBlock content, language, title, and editedAt', () => {
  const baseMsg: ChatMessage = {
    id: 'msg-code-1',
    roomCode: 'GRP-1',
    senderId: 'u-1',
    senderName: 'Ana',
    senderHandle: 'ana',
    senderAvatar: '',
    text: '',
    timestamp: 1000,
    textStyle: 'normal',
    bubbleEffect: 'none',
    screenEffect: 'none',
    attachments: [],
    reactions: {},
    deliveredTo: ['u-1'],
    readBy: [],
    codeBlock: { title: 'Snippet', language: 'js', code: 'const a = 1;' },
  };
  const updated = applyChatEventToMessages(
    [baseMsg],
    {
      kind: 'chat:code-update',
      roomCode: 'GRP-1',
      messageId: 'msg-code-1',
      newCode: 'export const a = 2;',
      language: 'ts',
      title: 'Snippet TS',
      editedAt: 2500,
    },
    'GRP-1'
  );
  assert.equal(updated[0].codeBlock?.code, 'export const a = 2;');
  assert.equal(updated[0].codeBlock?.language, 'ts');
  assert.equal(updated[0].codeBlock?.title, 'Snippet TS');
  assert.equal(updated[0].editedAt, 2500);
});

test('recordDeletedMessageId and pruneDeletedMessages prevent resurrection of deleted messages', () => {
  let deleted = recordDeletedMessageId(undefined, 'm-2', 3);
  deleted = recordDeletedMessageId(deleted, 'm-3', 3);
  deleted = recordDeletedMessageId(deleted, 'm-2', 3);
  assert.deepEqual(deleted, ['m-3', 'm-2']);

  deleted = recordDeletedMessageId(deleted, 'm-4', 3);
  deleted = recordDeletedMessageId(deleted, 'm-5', 3);
  assert.deepEqual(deleted, ['m-2', 'm-4', 'm-5']);

  const msgs = ['m-1', 'm-2', 'm-6'].map((id) => ({
    id,
    roomCode: 'PLS-1',
    senderId: 'u-1',
    senderName: 'Ana',
    senderHandle: 'ana',
    senderAvatar: '',
    text: id,
    timestamp: 1000,
    textStyle: 'normal' as const,
    bubbleEffect: 'none' as const,
    screenEffect: 'none' as const,
    attachments: [],
    reactions: {},
    deliveredTo: [],
    readBy: [],
  }));
  const pruned = pruneDeletedMessages(msgs, deleted);
  assert.deepEqual(pruned.map((m) => m.id), ['m-1', 'm-6']);
  assert.equal(pruneDeletedMessages(pruned, deleted), pruned);
});

test('resolveMessageSenderName and applyProfileUpdateToGroups reflect live profile changes', () => {
  assert.equal(
    resolveMessageSenderName('u-2', 'Antigo Nome', {
      memberNicknames: { 'u-2': 'Apelido Grupo' },
      contactAliases: { 'u-2': { alias: 'Alias Local' } },
      profiles: { 'u-2': { name: 'Novo Nome' } },
    }),
    'Apelido Grupo'
  );
  assert.equal(
    resolveMessageSenderName('u-2', 'Antigo Nome', {
      contactAliases: { 'u-2': { alias: 'Alias Local' } },
      profiles: { 'u-2': { name: 'Novo Nome' } },
    }),
    'Alias Local'
  );
  assert.equal(
    resolveMessageSenderName('u-2', 'Antigo Nome', {
      profiles: { 'u-2': { name: 'Novo Nome' } },
    }),
    'Novo Nome'
  );
  assert.equal(resolveMessageSenderName('u-2', 'Antigo Nome'), 'Antigo Nome');

  const dmGroups: Record<string, GroupConfig> = {
    'DM-U1-U2': {
      roomCode: 'DM-U1-U2',
      kind: 'dm',
      dmParticipantIds: ['u-1', 'u-2'],
      name: 'Antigo Nome',
      description: 'Conversa privada 1-a-1 com @antigo',
      avatarUrl: '',
      creatorId: 'u-1',
      memberIds: ['u-1', 'u-2'],
      hostPeerId: '',
      accentColor: 'emerald',
      wallpaper: 'minimal',
      allowMedia: true,
      allowCalls: true,
      requireApproval: false,
      createdAt: 1,
    },
  };
  const updated = applyProfileUpdateToGroups(
    dmGroups,
    { id: 'u-2', name: 'Novo Nome', handle: 'novo.handle', avatarUrl: 'https://img.example/a.png' },
    'u-1'
  );
  assert.equal(updated['DM-U1-U2'].name, 'Novo Nome');
  assert.equal(updated['DM-U1-U2'].avatarUrl, 'https://img.example/a.png');
  assert.equal(updated['DM-U1-U2'].description, 'Conversa privada 1-a-1 com @novo.handle');
  assert.equal(
    applyProfileUpdateToGroups(
      updated,
      { id: 'u-2', name: 'Novo Nome', handle: 'novo.handle', avatarUrl: 'https://img.example/a.png' },
      'u-1'
    ),
    updated
  );
});





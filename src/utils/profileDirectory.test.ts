import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeterministicQrMatrix,
  extractCallHistoryEntries,
  filterDirectoryUsers,
} from './profileDirectory';
import type { ChatMessage, FollowRelation, GroupConfig, UserProfile } from '../types/app';

test('extractCallHistoryEntries aggregates callLog messages newest-first with DM aliases', () => {
  const groups: Record<string, GroupConfig> = {
    'DM-U1-U2': {
      roomCode: 'DM-U1-U2',
      kind: 'dm',
      dmParticipantIds: ['u1', 'u2'],
      name: 'Contato',
      description: '',
      avatarUrl: '',
      creatorId: 'u1',
      hostPeerId: '',
      accentColor: 'emerald',
      wallpaper: 'minimal',
      allowMedia: true,
      allowCalls: true,
      requireApproval: false,
      createdAt: 1,
    },
  };
  const profiles: Record<string, UserProfile> = {
    u2: {
      id: 'u2',
      appId: 'USR-2',
      name: 'Marina',
      handle: 'marina',
      bio: '',
      avatarUrl: '',
      accentColor: '#00a884',
      isPrivate: false,
      joinedAt: 1,
    },
  };
  const messagesByRoom: Record<string, ChatMessage[]> = {
    'DM-U1-U2': [
      {
        id: 'call-1',
        roomCode: 'DM-U1-U2',
        senderId: 'u2',
        senderName: 'Marina',
        senderHandle: 'marina',
        senderAvatar: '',
        text: 'Chamada de vídeo perdida',
        timestamp: 500,
        textStyle: 'normal',
        bubbleEffect: 'none',
        screenEffect: 'none',
        attachments: [],
        reactions: {},
        callLog: { mode: 'video', status: 'missed' },
        deliveredTo: [],
        readBy: [],
      },
      {
        id: 'call-2',
        roomCode: 'DM-U1-U2',
        senderId: 'u1',
        senderName: 'Eu',
        senderHandle: 'eu',
        senderAvatar: '',
        text: 'Chamada de áudio · 1m 20s',
        timestamp: 900,
        textStyle: 'normal',
        bubbleEffect: 'none',
        screenEffect: 'none',
        attachments: [],
        reactions: {},
        callLog: { mode: 'audio', status: 'ended', durationSec: 80 },
        deliveredTo: [],
        readBy: [],
      },
    ],
  };

  const calls = extractCallHistoryEntries(groups, messagesByRoom, profiles, 'u1', {
    u2: { alias: 'Marina Trabalho' },
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].id, 'call-2');
  assert.equal(calls[0].title, 'Marina Trabalho');
  assert.equal(calls[0].isOutgoing, true);
  assert.equal(calls[1].status, 'missed');
});

test('buildDeterministicQrMatrix generates valid 21x21 finder patterns consistently', () => {
  const m1 = buildDeterministicQrMatrix('USR-1234:@teste');
  const m2 = buildDeterministicQrMatrix('USR-1234:@teste');
  assert.equal(m1.length, 21);
  assert.equal(m1[0].length, 21);
  assert.deepEqual(m1, m2);
  assert.equal(m1[0][0], true);
  assert.equal(m1[3][3], true);
  assert.equal(m1[1][1], false);
});

test('filterDirectoryUsers filters by online/following/blocked and sorts online users first', () => {
  const profiles: Record<string, UserProfile> = {
    me: {
      id: 'me',
      appId: 'USR-0',
      name: 'Eu',
      handle: 'eu',
      bio: '',
      avatarUrl: '',
      accentColor: '#008069',
      isPrivate: false,
      joinedAt: 1,
    },
    u1: {
      id: 'u1',
      appId: 'USR-1',
      name: 'Ana Offline',
      handle: 'ana',
      bio: '',
      avatarUrl: '',
      accentColor: '#008069',
      isPrivate: false,
      joinedAt: 1,
    },
    u2: {
      id: 'u2',
      appId: 'USR-2',
      name: 'Bruno Online',
      handle: 'bruno',
      bio: '',
      avatarUrl: '',
      accentColor: '#008069',
      isPrivate: false,
      joinedAt: 1,
    },
    u3: {
      id: 'u3',
      appId: 'USR-3',
      name: 'Carlos Bloqueado',
      handle: 'carlos',
      bio: '',
      avatarUrl: '',
      accentColor: '#008069',
      isPrivate: false,
      joinedAt: 1,
    },
  };
  const relations: FollowRelation[] = [
    { fromUserId: 'me', toUserId: 'u1', status: 'accepted', timestamp: 1 },
  ];
  const onlineIds = new Set(['u2']);
  const blockedIds = ['u3'];

  const all = filterDirectoryUsers({
    profiles,
    currentUserId: 'me',
    query: '',
    filter: 'all',
    onlineUserIds: onlineIds,
    followRelations: relations,
    blockedUserIds: blockedIds,
  });
  assert.equal(all.length, 3);
  assert.equal(all[0].id, 'u2');

  const following = filterDirectoryUsers({
    profiles,
    currentUserId: 'me',
    query: 'USR-1',
    filter: 'following',
    onlineUserIds: onlineIds,
    followRelations: relations,
    blockedUserIds: blockedIds,
  });
  assert.equal(following.length, 1);
  assert.equal(following[0].id, 'u1');

  const blocked = filterDirectoryUsers({
    profiles,
    currentUserId: 'me',
    query: '',
    filter: 'blocked',
    onlineUserIds: onlineIds,
    followRelations: relations,
    blockedUserIds: blockedIds,
  });
  assert.deepEqual(blocked.map((p) => p.id), ['u3']);
});

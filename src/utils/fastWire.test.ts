import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compactChatEventForWire,
  isKeepaliveSafe,
  pickAdaptiveSyncIntervalMs,
  shouldSendFullGroupConfig,
  shouldTriggerVersionGapSync,
  stripGroupForWire,
  stripMessageForWire,
} from './fastWire';
import type { ChatMessage, GroupConfig } from '../types/app';

const bigBase64 = 'data:image/jpeg;base64,' + 'A'.repeat(120_000);

function makeSampleMessage(senderAvatar: string): ChatMessage {
  return {
    id: 'm-1',
    roomCode: 'DM-A-B',
    senderId: 'u1',
    senderName: 'Alice',
    senderHandle: 'alice',
    senderAvatar,
    text: 'Oi!',
    timestamp: 1000,
    textStyle: 'normal',
    bubbleEffect: 'none',
    screenEffect: 'none',
    attachments: [],
    reactions: {},
    deliveredTo: ['u1'],
    readBy: ['u1'],
  };
}

function makeSampleGroup(): GroupConfig {
  return {
    roomCode: 'GRP-TEST01',
    kind: 'group',
    name: 'Amigos',
    description: 'Grupo de teste',
    avatarUrl: bigBase64,
    coverUrl: bigBase64,
    creatorId: 'u1',
    memberIds: ['u1', 'u2'],
    adminIds: ['u1'],
    hostPeerId: 'p1',
    accentColor: 'emerald',
    wallpaper: 'minimal',
    customWallpaper: {
      type: 'image',
      presetId: 'default',
      image: bigBase64,
      pattern: 'none',
      dim: 0,
      blur: 0,
      fit: 'cover',
    },
    allowMedia: true,
    allowCalls: true,
    requireApproval: false,
    createdAt: 1000,
  };
}

test('stripMessageForWire removes inline base64 senderAvatar but keeps URL avatars', () => {
  const withData = stripMessageForWire(makeSampleMessage(bigBase64));
  assert.equal(withData.senderAvatar, '');
  assert.equal(withData.text, 'Oi!');

  const withApiUrl = stripMessageForWire(makeSampleMessage('/api/avatar/u1'));
  assert.equal(withApiUrl.senderAvatar, '/api/avatar/u1');
});

test('stripGroupForWire removes heavy inline media while preserving metadata and members', () => {
  const grp = makeSampleGroup();
  const stripped = stripGroupForWire(grp);
  assert.ok(stripped);
  assert.equal(stripped.roomCode, 'GRP-TEST01');
  assert.equal(stripped.name, 'Amigos');
  assert.deepEqual(stripped.memberIds, ['u1', 'u2']);
  assert.equal('avatarUrl' in stripped, false);
  assert.equal('coverUrl' in stripped, false);
  assert.equal('customWallpaper' in stripped, false);
});

test('compactChatEventForWire shrinks chat:message drastically while keeping group:config intact', () => {
  const grp = makeSampleGroup();
  const msg = makeSampleMessage(bigBase64);

  const compact = compactChatEventForWire({ kind: 'chat:message', message: msg }, grp);
  const compactJson = JSON.stringify(compact);
  assert.ok(compactJson.length < 1500, `Expected compact payload < 1500 bytes, got ${compactJson.length}`);
  assert.equal(shouldSendFullGroupConfig('chat:message'), false);
  assert.equal(shouldSendFullGroupConfig('group:config'), true);

  const configPacket = compactChatEventForWire({ kind: 'group:config', config: grp }, grp);
  assert.equal(configPacket.roomGroup?.coverUrl, bigBase64);
});

test('isKeepaliveSafe guards against browser 64KB keepalive silent failures', () => {
  assert.equal(isKeepaliveSafe('{"ok":true}'), true);
  assert.equal(isKeepaliveSafe('x'.repeat(56_001)), false);
});

test('pickAdaptiveSyncIntervalMs stays calm when connected and recovers fast when disconnected', () => {
  assert.equal(pickAdaptiveSyncIntervalMs(true, true), 15000);
  assert.equal(pickAdaptiveSyncIntervalMs(true, false), 25000);
  assert.equal(pickAdaptiveSyncIntervalMs(false, true), 3000);
  assert.equal(pickAdaptiveSyncIntervalMs(false, false), 6000);
});

test('shouldTriggerVersionGapSync detects only genuine skipped room versions', () => {
  assert.equal(shouldTriggerVersionGapSync(0, 5), false);
  assert.equal(shouldTriggerVersionGapSync(3, 4), false);
  assert.equal(shouldTriggerVersionGapSync(3, 3), false);
  assert.equal(shouldTriggerVersionGapSync(3, 5), true);
});

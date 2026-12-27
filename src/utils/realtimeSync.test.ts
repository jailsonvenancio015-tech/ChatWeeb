import assert from 'node:assert/strict';
import test from 'node:test';
import { applyChatEventToMessages, mergeMessageHistory } from './meshProtocol.ts';
import type { ChatMessage } from '../types/app.ts';

function makeMsg(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: overrides.id ?? 'm-1',
    roomCode: overrides.roomCode ?? 'DM-A-B',
    senderId: overrides.senderId ?? 'u1',
    senderName: overrides.senderName ?? 'Alice',
    senderHandle: overrides.senderHandle ?? 'alice',
    senderAvatar: overrides.senderAvatar ?? '',
    text: overrides.text ?? 'Olá',
    timestamp: overrides.timestamp ?? 1000,
    textStyle: overrides.textStyle ?? 'normal',
    bubbleEffect: overrides.bubbleEffect ?? 'none',
    screenEffect: overrides.screenEffect ?? 'none',
    attachments: overrides.attachments ?? [],
    reactions: overrides.reactions ?? {},
    deliveredTo: overrides.deliveredTo ?? ['u1'],
    readBy: overrides.readBy ?? ['u1'],
    ...overrides,
  };
}

test('applyChatEventToMessages deletes empty reaction emoji key on un-react', () => {
  const initial = [makeMsg({ reactions: { '❤️': ['u1'] } })];
  const after = applyChatEventToMessages(
    initial,
    { kind: 'chat:reaction', messageId: 'm-1', emoji: '❤️', userId: 'u1' },
    'DM-A-B'
  );
  assert.deepEqual(after[0].reactions, {});
  assert.equal('❤️' in after[0].reactions, false);
});

test('applyChatEventToMessages preserves other users when one un-reacts', () => {
  const initial = [makeMsg({ reactions: { '🔥': ['u1', 'u2'] } })];
  const after = applyChatEventToMessages(
    initial,
    { kind: 'chat:reaction', messageId: 'm-1', emoji: '🔥', userId: 'u1' },
    'DM-A-B'
  );
  assert.deepEqual(after[0].reactions, { '🔥': ['u2'] });
});

test('mergeMessageHistory preserves newer editedAt text and codeBlock over stale snapshot', () => {
  const local = [
    makeMsg({
      text: 'Texto editado recente',
      editedAt: 2500,
      codeBlock: { language: 'ts', code: 'const v = 2;' },
    }),
  ];
  const staleIncoming = [
    makeMsg({
      text: 'Texto antigo',
      editedAt: 1500,
      codeBlock: { language: 'ts', code: 'const v = 1;' },
    }),
  ];
  const merged = mergeMessageHistory(local, staleIncoming);
  assert.equal(merged[0].text, 'Texto editado recente');
  assert.equal(merged[0].editedAt, 2500);
  assert.equal(merged[0].codeBlock?.code, 'const v = 2;');
});

test('mergeMessageHistory accepts newer incoming edit', () => {
  const local = [makeMsg({ text: 'Original', editedAt: 1000 })];
  const incoming = [makeMsg({ text: 'Atualizada', editedAt: 3000 })];
  const merged = mergeMessageHistory(local, incoming, { authoritativeIncoming: true });
  assert.equal(merged[0].text, 'Atualizada');
  assert.equal(merged[0].editedAt, 3000);
});

test('mergeMessageHistory authoritativeIncoming clears removed last reaction', () => {
  const local = [makeMsg({ reactions: { '❤️': ['u1'] } })];
  const server = [makeMsg({ reactions: {} })];

  const nonAuth = mergeMessageHistory(local, server);
  assert.deepEqual(nonAuth[0].reactions, { '❤️': ['u1'] });

  const auth = mergeMessageHistory(local, server, { authoritativeIncoming: true });
  assert.deepEqual(auth[0].reactions, {});
});

test('mergeMessageHistory authoritativeIncoming retains cached media dataUrl and codePacket', () => {
  const local = [
    makeMsg({
      attachments: [
        {
          id: 'att-1',
          kind: 'image',
          name: 'foto.png',
          size: 1200,
          mimeType: 'image/png',
          dataUrl: 'data:image/png;base64,AAAA',
          codePacket: 'PAPPO-CODE-123',
          transferProgress: 100,
        },
      ],
    }),
  ];
  const server = [
    makeMsg({
      attachments: [
        {
          id: 'att-1',
          kind: 'image',
          name: 'foto.png',
          size: 1200,
          mimeType: 'image/png',
          dataUrl: '',
          transferProgress: 0,
        },
      ],
    }),
  ];

  const merged = mergeMessageHistory(local, server, { authoritativeIncoming: true });
  assert.equal(merged[0].attachments[0].dataUrl, 'data:image/png;base64,AAAA');
  assert.equal(merged[0].attachments[0].codePacket, 'PAPPO-CODE-123');
  assert.equal(merged[0].attachments[0].transferProgress, 100);
});

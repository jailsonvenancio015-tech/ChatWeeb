import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMessageNotificationBody,
  buildPushNotificationPayload,
  isValidPushSubscriptionRecord,
  parseSafeImageDataUrl,
  resolveNotificationAssetUrl,
  resolveRoomCodeFromSearch,
  shouldRunHttpSaveFallback,
  truncateNotificationPreview,
  urlBase64ToUint8Array,
} from './pushNotifications';

test('truncateNotificationPreview collapses whitespace and clips with ellipsis', () => {
  assert.equal(truncateNotificationPreview('  oi   tudo\n\nbem?  ', 40), 'oi tudo bem?');
  const long = 'a'.repeat(120);
  const clipped = truncateNotificationPreview(long, 30);
  assert.equal(clipped.length, 30);
  assert.ok(clipped.endsWith('…'));
});

test('buildMessageNotificationBody handles text, images, files, and captions', () => {
  assert.equal(buildMessageNotificationBody({ text: 'Cheguei em casa!' }), 'Cheguei em casa!');
  assert.equal(
    buildMessageNotificationBody({
      text: '',
      attachments: [
        {
          id: 'a1',
          kind: 'image',
          name: 'foto.webp',
          mimeType: 'image/webp',
          size: 1000,
          dataUrl: '',
        },
      ],
    }),
    '📷 Foto'
  );
  assert.equal(
    buildMessageNotificationBody({
      text: 'Olha o pôr do sol',
      attachments: [
        {
          id: 'a1',
          kind: 'image',
          name: 'sol.jpg',
          mimeType: 'image/jpeg',
          size: 2048,
          dataUrl: '',
        },
      ],
    }),
    '📷 Foto · Olha o pôr do sol'
  );
  assert.equal(
    buildMessageNotificationBody({
      text: '',
      attachments: [
        { id: '1', kind: 'image', name: '1.jpg', mimeType: 'image/jpeg', size: 1, dataUrl: '' },
        { id: '2', kind: 'image', name: '2.jpg', mimeType: 'image/jpeg', size: 1, dataUrl: '' },
      ],
    }),
    '📎 2 arquivos'
  );
});

test('buildPushNotificationPayload includes sender photo icon, optional image preview, and room deep link', () => {
  const dm = buildPushNotificationPayload({
    message: { id: 'm1', text: 'Oi, te mandei uma foto!', timestamp: 12345 },
    roomCode: 'DM-U1-U2',
    senderName: 'Marina Silva',
    senderId: 'user-1',
    group: { kind: 'dm', name: 'Marina Silva' },
    imagePreviewUrl: '/api/media/m-push-tr1.webp',
  });
  assert.equal(dm.title, 'Marina Silva');
  assert.equal(dm.body, 'Oi, te mandei uma foto!');
  assert.equal(dm.icon, '/api/avatar/user-1');
  assert.equal(dm.image, '/api/media/m-push-tr1.webp');
  assert.equal(dm.tag, 'pappo-room-DM-U1-U2');
  assert.equal(dm.url, '/?room=DM-U1-U2');

  const grp = buildPushNotificationPayload({
    message: { id: 'm2', text: 'Bom dia pessoal', timestamp: 12346 },
    roomCode: 'GRP-EQUIPE',
    senderName: 'Carlos',
    senderId: 'user-2',
    group: { kind: 'group', name: 'Equipe Design' },
    imagePreviewUrl: 'javascript:alert(1)',
  });
  assert.equal(grp.title, 'Equipe Design · Carlos');
  assert.equal(grp.image, undefined);
});

test('parseSafeImageDataUrl accepts safe raster images and rejects SVG/HTML', () => {
  const onePxPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const parsed = parseSafeImageDataUrl(onePxPng);
  assert.ok(parsed);
  assert.equal(parsed.mimeType, 'image/png');
  assert.equal(parsed.ext, 'png');
  assert.ok(parsed.bytes.byteLength > 10);

  assert.equal(parseSafeImageDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), null);
  assert.equal(parseSafeImageDataUrl('data:text/html;base64,PHNjcmlwdD4='), null);
});

test('urlBase64ToUint8Array, resolveRoomCodeFromSearch, and subscription validation work', () => {
  const decoded = urlBase64ToUint8Array('AQIDBA');
  assert.deepEqual(Array.from(decoded), [1, 2, 3, 4]);

  assert.equal(resolveRoomCodeFromSearch('?room=DM-123-456'), 'DM-123-456');
  assert.equal(resolveRoomCodeFromSearch('?room=../evil'), null);
  assert.equal(resolveRoomCodeFromSearch(''), null);

  assert.equal(
    isValidPushSubscriptionRecord({
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
      keys: { p256dh: 'B'.repeat(24), auth: 'A'.repeat(16) },
    }),
    true
  );
  assert.equal(
    isValidPushSubscriptionRecord({
      endpoint: 'http://insecure.local/push',
      keys: { p256dh: 'B'.repeat(24), auth: 'A'.repeat(16) },
    }),
    false
  );
});

test('resolveNotificationAssetUrl resolves relative icons to absolute URLs safely', () => {
  assert.equal(
    resolveNotificationAssetUrl('/api/avatar/u-1', 'https://pappo.app/'),
    'https://pappo.app/api/avatar/u-1'
  );
  assert.equal(
    resolveNotificationAssetUrl('https://cdn.pappo.app/a.png', 'https://pappo.app'),
    'https://cdn.pappo.app/a.png'
  );
  assert.equal(
    resolveNotificationAssetUrl('', 'https://pappo.app'),
    'https://pappo.app/pwa-192x192.png'
  );
  assert.equal(
    resolveNotificationAssetUrl('javascript:alert(1)', 'https://pappo.app'),
    'https://pappo.app/pwa-192x192.png'
  );
});

test('shouldRunHttpSaveFallback triggers HTTP persistence only when WS is offline or unacked', () => {
  assert.equal(shouldRunHttpSaveFallback(false, false), true);
  assert.equal(shouldRunHttpSaveFallback(false, true), true);
  assert.equal(shouldRunHttpSaveFallback(true, false), true);
  assert.equal(shouldRunHttpSaveFallback(true, true), false);
});


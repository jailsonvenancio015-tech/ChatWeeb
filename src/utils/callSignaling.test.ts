import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPolitePeer,
  mergeUniquePeerIds,
  optimizeOpusSdp,
  sanitizeCallChatMessage,
  sanitizeCallReaction,
  shouldCloseWholeCall,
} from './callSignaling';

test('optimizeOpusSdp injects low-latency parameters into existing fmtp line', () => {
  const sdp = [
    'v=0',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111 0',
    'a=rtpmap:111 opus/48000/2',
    'a=fmtp:111 minptime=20;useinbandfec=0;cbr=1',
    'a=sendrecv',
  ].join('\r\n');

  const out = optimizeOpusSdp(sdp);
  assert.match(out, /a=fmtp:111 .*minptime=10/);
  assert.match(out, /useinbandfec=1/);
  assert.match(out, /usedtx=0/);
  assert.match(out, /maxaveragebitrate=48000/);
  assert.match(out, /cbr=1/);
});

test('optimizeOpusSdp adds fmtp line when opus rtpmap exists without fmtp', () => {
  const sdp = [
    'v=0',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111',
    'a=rtpmap:111 opus/48000/2',
  ].join('\r\n');

  const out = optimizeOpusSdp(sdp);
  assert.match(out, /a=fmtp:111 minptime=10;useinbandfec=1;usedtx=0;maxaveragebitrate=48000/);
});

test('shouldCloseWholeCall keeps group calls alive while other peers remain', () => {
  assert.equal(
    shouldCloseWholeCall({
      isDmRoom: true,
      remainingParticipantIds: ['u1', 'u2', 'u3'],
      localUserId: 'u1',
      remoteUserId: 'u2',
    }),
    true
  );

  assert.equal(
    shouldCloseWholeCall({
      isDmRoom: false,
      remainingParticipantIds: ['u1', 'u2', 'u3'],
      localUserId: 'u1',
      remoteUserId: 'u2',
    }),
    false
  );

  assert.equal(
    shouldCloseWholeCall({
      isDmRoom: false,
      remainingParticipantIds: ['u1', 'u2'],
      localUserId: 'u1',
      remoteUserId: 'u2',
    }),
    true
  );
});

test('sanitizeCallReaction and sanitizeCallChatMessage validate inputs cleanly', () => {
  assert.equal(sanitizeCallReaction({ callId: 'c1', emoji: '💣' }), null);
  const okReact = sanitizeCallReaction({ callId: 'c1', userName: 'Ana', emoji: '✋' });
  assert.ok(okReact);
  assert.equal(okReact.emoji, '✋');
  assert.equal(okReact.userName, 'Ana');

  assert.equal(sanitizeCallChatMessage({ callId: 'c1', text: '   ' }), null);
  const okMsg = sanitizeCallChatMessage({ callId: 'c1', userName: 'Lia', text: 'Oi, estão me ouvindo?' });
  assert.ok(okMsg);
  assert.equal(okMsg.text, 'Oi, estão me ouvindo?');
});

test('isPolitePeer is strictly asymmetric for any distinct pair', () => {
  assert.notEqual(isPolitePeer('peer-a', 'peer-b'), isPolitePeer('peer-b', 'peer-a'));
  assert.deepEqual(
    mergeUniquePeerIds(['p1', null, 'p2'], ['p2', 'p3', '']),
    ['p1', 'p2', 'p3']
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIVE_CODE_MAGIC,
  decodeLiveCallCodePacket,
  encodeAudioFrameCode,
  encodeVideoFrameCode,
  formatLivePacketSnippet,
  pcm16ToFloat32,
  shouldAcceptLiveSeq,
  shouldPlayCodeAudio,
  shouldRenderCodeVideo,
} from './liveCallCodeEngine';

test('encodes and decodes a live video frame code packet losslessly', () => {
  const sampleDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';
  const packet = encodeVideoFrameCode({
    seq: 42,
    ts: 1735000000000,
    width: 320,
    height: 240,
    dataUrl: sampleDataUrl,
  });
  assert.ok(packet);
  assert.ok(packet.startsWith(`${LIVE_CODE_MAGIC}|V|42|1735000000000|320x240|image/jpeg|`));

  const decoded = decodeLiveCallCodePacket(packet);
  assert.ok(decoded);
  assert.equal(decoded.kind, 'V');
  assert.equal(decoded.seq, 42);
  assert.equal(decoded.width, 320);
  assert.equal(decoded.height, 240);
  assert.equal(decoded.mimeType, 'image/jpeg');
  assert.equal(decoded.dataUrl, sampleDataUrl);
});

test('encodes and decodes a live PCM16 voice audio code packet accurately', () => {
  const sr = 48000;
  const samples = new Float32Array(960);
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = Math.sin((2 * Math.PI * 440 * i) / sr) * 0.5;
  }

  const encoded = encodeAudioFrameCode({
    seq: 7,
    ts: 1735000000100,
    samples,
    inputSampleRate: sr,
    targetSampleRate: 16000,
  });
  assert.ok(encoded);
  assert.ok(encoded.rms > 0.3 && encoded.rms < 0.4);
  assert.ok(encoded.packet.startsWith(`${LIVE_CODE_MAGIC}|A|7|1735000000100|16000|pcm16|`));

  const decoded = decodeLiveCallCodePacket(encoded.packet);
  assert.ok(decoded);
  assert.equal(decoded.kind, 'A');
  assert.equal(decoded.seq, 7);
  assert.equal(decoded.sampleRate, 16000);
  assert.equal(decoded.pcm16.length, 320);
  const restored = pcm16ToFloat32(decoded.pcm16);
  assert.ok(Math.abs(decoded.rms - encoded.rms) < 0.01);
  assert.ok(restored.some((v) => Math.abs(v) > 0.4));
});

test('rejects tampered checksums and invalid packets', () => {
  const packet = encodeVideoFrameCode({
    seq: 1,
    width: 160,
    height: 120,
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  });
  assert.ok(packet);
  const tampered = packet.slice(0, -1) + (packet.endsWith('=') ? 'A' : '=');
  assert.equal(decodeLiveCallCodePacket(tampered), null);
  assert.equal(decodeLiveCallCodePacket('BAD-HEADER|V|1|2|160x120|image/png|00000000|AAAA'), null);
  assert.equal(
    encodeVideoFrameCode({
      seq: 2,
      width: 160,
      height: 120,
      dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
    }),
    null
  );
});

test('drops stale out-of-order frames but accepts restarts', () => {
  assert.equal(shouldAcceptLiveSeq(undefined, 1), true);
  assert.equal(shouldAcceptLiveSeq(10, 11), true);
  assert.equal(shouldAcceptLiveSeq(10, 9), false);
  assert.equal(shouldAcceptLiveSeq(10, 10), false);
  assert.equal(shouldAcceptLiveSeq(200, 1), true);
});

test('arbitrates hybrid code/WebRTC audio and video without double echo', () => {
  assert.equal(
    shouldPlayCodeAudio({ transportMode: 'code', hasLiveWebRtcAudio: true, webrtcAudioHealthy: true }),
    true
  );
  assert.equal(
    shouldPlayCodeAudio({ transportMode: 'auto', hasLiveWebRtcAudio: true, webrtcAudioHealthy: true }),
    false
  );
  assert.equal(
    shouldPlayCodeAudio({ transportMode: 'auto', hasLiveWebRtcAudio: true, webrtcAudioHealthy: false }),
    true
  );
  assert.equal(
    shouldPlayCodeAudio({ transportMode: 'p2p', hasLiveWebRtcAudio: false, webrtcAudioHealthy: false }),
    true
  );
  assert.equal(
    shouldRenderCodeVideo({ transportMode: 'auto', hasCodeFrame: true, hasReadyWebRtcVideo: false }),
    true
  );
  assert.equal(
    shouldRenderCodeVideo({ transportMode: 'auto', hasCodeFrame: true, hasReadyWebRtcVideo: true }),
    false
  );
  assert.equal(
    shouldRenderCodeVideo({ transportMode: 'code', hasCodeFrame: true, hasReadyWebRtcVideo: true }),
    true
  );
  assert.ok(formatLivePacketSnippet('A'.repeat(200), 40).includes('200 chars'));
});

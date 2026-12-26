import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CodeChunkAssembler,
  PAPPO_CODE_PREFIX,
  computeFnv1aHex,
  decodeCodePacket,
  encodeBytesToCodePacket,
  isPappoCodePacket,
  isSafeInlineMime,
  splitCodeIntoChunks,
  summarizeCodePacket,
} from './fileCodeEngine';

test('encodeBytesToCodePacket and decodeCodePacket round-trip binary bytes losslessly', async () => {
  const sample = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 255, 42, 99, 128, 7]);
  const { code, summary } = await encodeBytesToCodePacket(sample, {
    mimeType: 'image/png',
    fileName: 'foto teste 🚀.png',
    preferGzip: false,
  });

  assert.equal(isPappoCodePacket(code), true);
  assert.equal(summary.version, PAPPO_CODE_PREFIX);
  assert.equal(summary.checksum, computeFnv1aHex(sample));
  assert.equal(summary.fileName, 'foto teste 🚀.png');

  const meta = summarizeCodePacket(code);
  assert.ok(meta);
  assert.equal(meta.originalSize, sample.byteLength);
  assert.equal(meta.mimeType, 'image/png');

  const decoded = await decodeCodePacket(code);
  assert.deepEqual(Array.from(decoded.bytes), Array.from(sample));
  assert.equal(decoded.safeInline, true);
  assert.ok(decoded.dataUrl.startsWith('data:image/png;base64,'));
});

test('decodeCodePacket compresses PDF/text when gzip is smaller and preserves integrity', async () => {
  const repeated = new TextEncoder().encode('%PDF-1.4\n' + 'PAPPO FAST TRANSFER '.repeat(200));
  const { code, summary } = await encodeBytesToCodePacket(repeated, {
    mimeType: 'application/pdf',
    fileName: 'relatorio.pdf',
    preferGzip: true,
  });

  assert.equal(summary.codec, 'gz64');
  assert.ok(summary.compressionRatio < 0.5);

  const decoded = await decodeCodePacket(code);
  assert.deepEqual(Array.from(decoded.bytes), Array.from(repeated));
  assert.equal(decoded.mimeType, 'application/pdf');
  assert.equal(decoded.safeInline, true);
});

test('decodeCodePacket rejects corrupted checksums and blocks unsafe inline HTML/SVG', async () => {
  const htmlBytes = new TextEncoder().encode('<script>alert(1)</script>');
  const { code } = await encodeBytesToCodePacket(htmlBytes, {
    mimeType: 'text/html',
    fileName: 'evil.html',
    preferGzip: false,
  });

  assert.equal(isSafeInlineMime('text/html'), false);
  assert.equal(isSafeInlineMime('image/svg+xml'), false);
  assert.equal(isSafeInlineMime('application/pdf'), true);
  assert.equal(isSafeInlineMime('image/webp'), true);
  assert.equal(isSafeInlineMime('video/mp4'), true);

  const decodedSafe = await decodeCodePacket(code);
  assert.equal(decodedSafe.safeInline, false);
  assert.ok(decodedSafe.dataUrl.startsWith('data:application/octet-stream;base64,'));

  // Tamper checksum
  const tampered = code.replace(/\|[0-9a-f]{8}\|/, '|deadbeef|');
  await assert.rejects(() => decodeCodePacket(tampered), /integridade/i);
});

test('splitCodeIntoChunks and CodeChunkAssembler reassemble out-of-order chunks accurately', () => {
  const payload = `${PAPPO_CODE_PREFIX}|b64|image/png|00000000|a.png|10|${'ABCD'.repeat(1000)}`;
  const chunks = splitCodeIntoChunks(payload, 'tx-1', 1024);
  assert.ok(chunks.length >= 4);

  const assembler = new CodeChunkAssembler();
  // Send in reverse order to verify out-of-order tolerance
  const reversed = [...chunks].reverse();
  let finalCode = '';
  for (let i = 0; i < reversed.length; i += 1) {
    const res = assembler.addChunk(reversed[i]);
    if (i < reversed.length - 1) {
      assert.equal(res.complete, false);
      assert.ok(res.progress > 0 && res.progress < 100);
    } else {
      assert.equal(res.complete, true);
      assert.equal(res.progress, 100);
      finalCode = res.code || '';
    }
  }
  assert.equal(finalCode, payload);
});

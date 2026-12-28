/**
 * Pappo Lossless Code-Packet Engine (PAPPO-CODE-V1)
 *
 * Converts any uploaded file (image, video, PDF, audio, document, archive, etc.)
 * into a deterministic, integrity-verified code packet ("PAPPO-CODE-V1|...").
 * - Compressible formats try native gzip ("gz64") and keep it only when smaller.
 * - Binary/compressed formats use fast lossless Base64 ("b64").
 * - Files remain preserved inside the owner's private vault and are decoded
 *   seamlessly into real viewable/downloadable files (never shown as raw code).
 */

export const PAPPO_CODE_PREFIX = 'PAPPO-CODE-V1';
export const DEFAULT_CODE_CHUNK_SIZE = 128 * 1024;
export const MAX_DECODED_BYTES = 25 * 1024 * 1024; // 25 MB safety ceiling

export type CodePacketCodec = 'b64' | 'gz64';

export interface CodePacketSummary {
  version: typeof PAPPO_CODE_PREFIX;
  codec: CodePacketCodec;
  mimeType: string;
  fileName: string;
  originalSize: number;
  encodedLength: number;
  checksum: string;
  chunkCount: number;
  compressionRatio: number;
}

export interface DecodedCodePacket extends CodePacketSummary {
  bytes: Uint8Array;
  safeInline: boolean;
}

const SAFE_INLINE_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
  'image/x-icon',
]);

const SAFE_INLINE_MEDIA_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
  'application/pdf',
]);

export function isSafeInlineMime(mimeType: string): boolean {
  const clean = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (SAFE_INLINE_IMAGE_MIMES.has(clean)) return true;
  if (SAFE_INLINE_MEDIA_MIMES.has(clean)) return true;
  return false;
}

export function shouldAttemptGzip(mimeType: string, byteLength: number): boolean {
  if (byteLength < 512) return false;
  const clean = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (
    clean.startsWith('text/') ||
    clean === 'application/json' ||
    clean === 'application/xml' ||
    clean === 'application/javascript' ||
    clean === 'application/pdf' ||
    clean === 'image/bmp' ||
    clean === 'image/svg+xml' ||
    clean === 'application/octet-stream'
  ) {
    return true;
  }
  return false;
}

export function computeFnv1aHex(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function sanitizeHeaderField(value: string, maxLen = 180): string {
  return (value || '').replace(/[|\r\n]/g, ' ').trim().slice(0, maxLen);
}

async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new CompressionStream('gzip');
    const writer = stream.writable.getWriter();
    await writer.write(new Uint8Array(bytes));
    await writer.close();
    const buf = await new Response(stream.readable).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function gunzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Descompressão gzip indisponível neste ambiente.');
  }
  const stream = new DecompressionStream('gzip');
  const writer = stream.writable.getWriter();
  await writer.write(new Uint8Array(bytes));
  await writer.close();
  const buf = await new Response(stream.readable).arrayBuffer();
  return new Uint8Array(buf);
}

export function isPappoCodePacket(input: string): boolean {
  return typeof input === 'string' && input.startsWith(`${PAPPO_CODE_PREFIX}|`);
}

export async function encodeBytesToCodePacket(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string
): Promise<{ packet: string; summary: CodePacketSummary }> {
  if (bytes.byteLength > MAX_DECODED_BYTES) {
    throw new Error('Arquivo excede o limite de segurança de 25 MB.');
  }

  const safeName = sanitizeHeaderField(fileName || 'arquivo');
  const safeMime = sanitizeHeaderField(mimeType || 'application/octet-stream', 120);
  const checksum = computeFnv1aHex(bytes);

  const rawBase64 = bytesToBase64(bytes);
  let codec: CodePacketCodec = 'b64';
  let payloadB64 = rawBase64;

  if (shouldAttemptGzip(safeMime, bytes.byteLength)) {
    const compressed = await gzipBytes(bytes);
    if (compressed) {
      const gzBase64 = bytesToBase64(compressed);
      if (gzBase64.length < rawBase64.length) {
        codec = 'gz64';
        payloadB64 = gzBase64;
      }
    }
  }

  const encodedName = encodeURIComponent(safeName);
  const packet = `${PAPPO_CODE_PREFIX}|${codec}|${safeMime}|${encodedName}|${bytes.byteLength}|${checksum}|${payloadB64}`;
  const chunkCount = Math.max(1, Math.ceil(packet.length / DEFAULT_CODE_CHUNK_SIZE));
  const ratio = rawBase64.length > 0 ? payloadB64.length / rawBase64.length : 1;

  return {
    packet,
    summary: {
      version: PAPPO_CODE_PREFIX,
      codec,
      mimeType: safeMime,
      fileName: safeName,
      originalSize: bytes.byteLength,
      encodedLength: packet.length,
      checksum,
      chunkCount,
      compressionRatio: Number(ratio.toFixed(3)),
    },
  };
}

export function summarizeCodePacket(rawCode: string): CodePacketSummary | null {
  if (!isPappoCodePacket(rawCode)) return null;
  const parts = rawCode.split('|', 7);
  if (parts.length < 7) return null;
  const [version, codecRaw, mimeType, encodedName, origSizeRaw, checksum, payload] = parts;
  if (version !== PAPPO_CODE_PREFIX) return null;
  if (codecRaw !== 'b64' && codecRaw !== 'gz64') return null;

  const originalSize = Number(origSizeRaw);
  if (!Number.isFinite(originalSize) || originalSize < 0) return null;

  let fileName = 'arquivo';
  try {
    fileName = decodeURIComponent(encodedName);
  } catch {
    fileName = encodedName;
  }

  const approxRawB64 = Math.ceil(originalSize / 3) * 4 || 1;
  return {
    version: PAPPO_CODE_PREFIX,
    codec: codecRaw,
    mimeType: mimeType || 'application/octet-stream',
    fileName,
    originalSize,
    encodedLength: rawCode.length,
    checksum,
    chunkCount: Math.max(1, Math.ceil(rawCode.length / DEFAULT_CODE_CHUNK_SIZE)),
    compressionRatio: Number((payload.length / approxRawB64).toFixed(3)),
  };
}

export async function decodeCodePacket(rawCode: string): Promise<DecodedCodePacket> {
  if (!isPappoCodePacket(rawCode)) {
    throw new Error('Pacote de código inválido.');
  }

  let cursor = 0;
  const fields: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    const nextSep = rawCode.indexOf('|', cursor);
    if (nextSep === -1) {
      throw new Error('Cabeçalho de pacote de código incompleto.');
    }
    fields.push(rawCode.slice(cursor, nextSep));
    cursor = nextSep + 1;
  }
  const payloadB64 = rawCode.slice(cursor);
  const [version, codecRaw, mimeType, encodedName, origSizeRaw, checksum] = fields;

  if (version !== PAPPO_CODE_PREFIX) {
    throw new Error('Versão de pacote não suportada.');
  }
  if (codecRaw !== 'b64' && codecRaw !== 'gz64') {
    throw new Error('Codec de pacote inválido.');
  }

  const expectedSize = Number(origSizeRaw);
  if (!Number.isFinite(expectedSize) || expectedSize < 0 || expectedSize > MAX_DECODED_BYTES) {
    throw new Error('Tamanho declarado inválido.');
  }

  const rawBytes = base64ToBytes(payloadB64);
  const bytes = codecRaw === 'gz64' ? await gunzipBytes(rawBytes) : rawBytes;

  if (bytes.byteLength !== expectedSize) {
    throw new Error('Falha de integridade: tamanho reconstruído divergente.');
  }

  const actualChecksum = computeFnv1aHex(bytes);
  if (actualChecksum !== checksum) {
    throw new Error('Falha de integridade: checksum FNV-1a divergente.');
  }

  let fileName = 'arquivo';
  try {
    fileName = decodeURIComponent(encodedName);
  } catch {
    fileName = encodedName;
  }

  const approxRawB64 = Math.ceil(expectedSize / 3) * 4 || 1;
  return {
    version: PAPPO_CODE_PREFIX,
    codec: codecRaw,
    mimeType: mimeType || 'application/octet-stream',
    fileName,
    originalSize: expectedSize,
    encodedLength: rawCode.length,
    checksum,
    chunkCount: Math.max(1, Math.ceil(rawCode.length / DEFAULT_CODE_CHUNK_SIZE)),
    compressionRatio: Number((payloadB64.length / approxRawB64).toFixed(3)),
    bytes,
    safeInline: isSafeInlineMime(mimeType),
  };
}

export function splitPacketIntoChunks(
  packet: string,
  chunkSize = DEFAULT_CODE_CHUNK_SIZE
): string[] {
  const safeSize = Math.max(1024, chunkSize);
  const chunks: string[] = [];
  for (let i = 0; i < packet.length; i += safeSize) {
    chunks.push(packet.slice(i, i + safeSize));
  }
  return chunks.length > 0 ? chunks : [''];
}

export function joinPacketChunks(chunks: string[]): string {
  return chunks.join('');
}

export async function fileToCodePacket(file: File): Promise<{
  packet: string;
  summary: CodePacketSummary;
}> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  return encodeBytesToCodePacket(bytes, file.name, file.type || 'application/octet-stream');
}

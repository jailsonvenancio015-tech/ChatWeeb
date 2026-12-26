/**
 * Pappo® Lossless Code-Packet Engine (PAPPO-CODE-V1)
 *
 * Converts any image, video, PDF, audio, or document into a deterministic,
 * integrity-verified written text code packet ("PAPPO-CODE-V1|...").
 * - Already-compressed formats (JPEG/WebP/MP4/WebM) use ultra-fast lossless Base64 ("b64").
 * - Compressible formats (PDF/TXT/JSON/BMP/CSV/etc.) automatically try native gzip ("gz64")
 *   when CompressionStream is available and keep it only if smaller.
 * - Large code packets stream in 64 KB indexed text chunks so regular chat messages
 *   never suffer head-of-line delay.
 * - Receivers verify the FNV-1a checksum and seamlessly reconstruct the exact original
 *   full-quality file / image / video / PDF.
 */

export const PAPPO_CODE_PREFIX = 'PAPPO-CODE-V1';
export const DEFAULT_CODE_CHUNK_SIZE = 64 * 1024;
export const MAX_DECODED_BYTES = 35 * 1024 * 1024; // 35 MB safety ceiling

export type CodePacketCodec = 'b64' | 'gz64';

export interface CodePacketSummary {
  version: typeof PAPPO_CODE_PREFIX;
  codec: CodePacketCodec;
  mimeType: string;
  fileName: string;
  originalSize: number;
  encodedLength: number;
  checksum: string;
  compressionRatio: number; // < 1 means smaller than raw base64
}

export interface DecodedCodePacket extends CodePacketSummary {
  bytes: Uint8Array;
  dataUrl: string;
  safeInline: boolean;
}

export interface FileCodeChunk {
  transferId: string;
  chunkIndex: number;
  totalChunks: number;
  data: string;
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

const SAFE_INLINE_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
]);

const ALREADY_COMPRESSED_PREFIXES = [
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/webm',
  'application/zip',
  'application/gzip',
  'application/x-rar',
  'application/x-7z',
];

export function isSafeInlineMime(mimeType: string): boolean {
  const clean = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (!clean) return false;
  if (SAFE_INLINE_IMAGE_MIMES.has(clean)) return true;
  if (SAFE_INLINE_VIDEO_MIMES.has(clean)) return true;
  if (clean.startsWith('audio/')) return true;
  if (clean === 'application/pdf') return true;
  return false;
}

export function shouldAttemptGzip(mimeType: string, byteLength: number): boolean {
  if (byteLength < 512) return false;
  const clean = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (!clean) return true;
  return !ALREADY_COMPRESSED_PREFIXES.some((prefix) => clean.startsWith(prefix));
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
  if (typeof Buffer !== 'undefined' && typeof btoa === 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    parts.push(String.fromCharCode.apply(null, Array.from(slice)));
  }
  return btoa(parts.join(''));
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') {
    const buf = Buffer.from(clean, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(clean);
  const len = binary.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('gzip');
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const stream = new Blob([copy]).stream().pipeThrough(cs);
    const ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  } catch {
    return null;
  }
}

async function gunzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Descompressão gzip indisponível neste navegador.');
  }
  const ds = new DecompressionStream('gzip');
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const stream = new Blob([copy]).stream().pipeThrough(ds);
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

export function isPappoCodePacket(input: string): boolean {
  return typeof input === 'string' && input.trimStart().startsWith(`${PAPPO_CODE_PREFIX}|`);
}

function sanitizePipeField(value: string): string {
  return String(value || '').replace(/\|/g, '_').trim();
}

export async function encodeBytesToCodePacket(
  bytes: Uint8Array,
  options: { mimeType: string; fileName: string; preferGzip?: boolean }
): Promise<{ code: string; summary: CodePacketSummary }> {
  if (bytes.byteLength > MAX_DECODED_BYTES) {
    throw new Error(`Arquivo excede o limite de ${Math.round(MAX_DECODED_BYTES / (1024 * 1024))} MB.`);
  }
  const mimeType = sanitizePipeField(options.mimeType || 'application/octet-stream');
  const fileName = options.fileName || 'arquivo';
  const encodedName = encodeURIComponent(fileName);
  const checksum = computeFnv1aHex(bytes);

  let codec: CodePacketCodec = 'b64';
  let payloadBytes = bytes;
  const rawB64Len = Math.ceil(bytes.byteLength / 3) * 4;

  const tryGzip = options.preferGzip ?? shouldAttemptGzip(mimeType, bytes.byteLength);
  if (tryGzip) {
    const compressed = await gzipBytes(bytes);
    if (compressed && compressed.byteLength < bytes.byteLength * 0.94) {
      codec = 'gz64';
      payloadBytes = compressed;
    }
  }

  const payload = bytesToBase64(payloadBytes);
  const code = `${PAPPO_CODE_PREFIX}|${codec}|${mimeType}|${checksum}|${encodedName}|${bytes.byteLength}|${payload}`;
  const compressionRatio = rawB64Len > 0 ? Number((payload.length / rawB64Len).toFixed(3)) : 1;

  return {
    code,
    summary: {
      version: PAPPO_CODE_PREFIX,
      codec,
      mimeType,
      fileName,
      originalSize: bytes.byteLength,
      encodedLength: code.length,
      checksum,
      compressionRatio,
    },
  };
}

export function summarizeCodePacket(rawCode: string): CodePacketSummary | null {
  if (!isPappoCodePacket(rawCode)) return null;
  const trimmed = rawCode.trim();
  const parts = trimmed.split('|');
  if (parts.length < 7) return null;
  const [version, codecRaw, mimeType, checksum, encodedName, origSizeRaw, payload] = parts;
  if (version !== PAPPO_CODE_PREFIX) return null;
  if (codecRaw !== 'b64' && codecRaw !== 'gz64') return null;
  const originalSize = Number(origSizeRaw);
  if (!Number.isFinite(originalSize) || originalSize < 0) return null;
  let fileName = 'arquivo';
  try {
    fileName = decodeURIComponent(encodedName || 'arquivo');
  } catch {
    fileName = encodedName || 'arquivo';
  }
  const rawB64Len = Math.ceil(originalSize / 3) * 4;
  return {
    version: PAPPO_CODE_PREFIX,
    codec: codecRaw,
    mimeType: mimeType || 'application/octet-stream',
    fileName,
    originalSize,
    encodedLength: trimmed.length,
    checksum: checksum || '',
    compressionRatio: rawB64Len > 0 ? Number((payload.length / rawB64Len).toFixed(3)) : 1,
  };
}

export async function decodeCodePacket(rawCode: string): Promise<DecodedCodePacket> {
  const trimmed = String(rawCode || '').trim();
  if (!isPappoCodePacket(trimmed)) {
    throw new Error('Código inválido. Deve começar com PAPPO-CODE-V1|');
  }
  const parts = trimmed.split('|');
  if (parts.length < 7) {
    throw new Error('Código incompleto ou corrompido.');
  }
  const [, codecRaw, mimeTypeRaw, checksum, encodedName, origSizeRaw, ...rest] = parts;
  const payload = rest.join('');
  if (codecRaw !== 'b64' && codecRaw !== 'gz64') {
    throw new Error('Codec de código não suportado.');
  }
  const expectedSize = Number(origSizeRaw);
  if (!Number.isFinite(expectedSize) || expectedSize < 0 || expectedSize > MAX_DECODED_BYTES) {
    throw new Error('Tamanho de arquivo inválido ou acima do limite permitido.');
  }

  let bytes = base64ToBytes(payload);
  if (codecRaw === 'gz64') {
    bytes = await gunzipBytes(bytes);
  }
  if (bytes.byteLength > MAX_DECODED_BYTES) {
    throw new Error('Arquivo decodificado excede o limite de segurança.');
  }

  const actualChecksum = computeFnv1aHex(bytes);
  if (checksum && actualChecksum !== checksum.toLowerCase()) {
    throw new Error('Falha de integridade: o código foi alterado ou cortado.');
  }

  let fileName = 'arquivo';
  try {
    fileName = decodeURIComponent(encodedName || 'arquivo');
  } catch {
    fileName = encodedName || 'arquivo';
  }
  const mimeType = (mimeTypeRaw || 'application/octet-stream').trim();
  const safeInline = isSafeInlineMime(mimeType);
  const safeMime = safeInline ? mimeType : 'application/octet-stream';
  const rawB64Len = Math.ceil(bytes.byteLength / 3) * 4;
  const dataUrl = `data:${safeMime};base64,${bytesToBase64(bytes)}`;

  return {
    version: PAPPO_CODE_PREFIX,
    codec: codecRaw,
    mimeType,
    fileName,
    originalSize: bytes.byteLength,
    encodedLength: trimmed.length,
    checksum: actualChecksum,
    compressionRatio: rawB64Len > 0 ? Number((payload.length / rawB64Len).toFixed(3)) : 1,
    bytes,
    dataUrl,
    safeInline,
  };
}

export async function dataUrlToCodePacket(
  dataUrl: string,
  fileName: string,
  fallbackMime = 'application/octet-stream'
): Promise<{ code: string; summary: CodePacketSummary }> {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(String(dataUrl || ''));
  if (!match) {
    throw new Error('Formato DataURL inválido.');
  }
  const mimeType = match[1] || fallbackMime;
  const isB64 = Boolean(match[2]);
  const rawData = match[3] || '';
  const bytes = isB64
    ? base64ToBytes(rawData)
    : new TextEncoder().encode(decodeURIComponent(rawData));
  return encodeBytesToCodePacket(bytes, { mimeType, fileName });
}

export async function fileToCodePacket(file: File): Promise<{
  code: string;
  summary: CodePacketSummary;
  dataUrl: string;
}> {
  const ab = await file.arrayBuffer();
  const bytes = new Uint8Array(ab);
  const mimeType = file.type || 'application/octet-stream';
  const { code, summary } = await encodeBytesToCodePacket(bytes, {
    mimeType,
    fileName: file.name || 'arquivo',
  });
  const safeMime = isSafeInlineMime(mimeType) ? mimeType : 'application/octet-stream';
  const dataUrl = `data:${safeMime};base64,${bytesToBase64(bytes)}`;
  return { code, summary, dataUrl };
}

export function splitCodeIntoChunks(
  code: string,
  transferId: string,
  chunkSize = DEFAULT_CODE_CHUNK_SIZE
): FileCodeChunk[] {
  const safeSize = Math.max(1024, chunkSize);
  const totalChunks = Math.max(1, Math.ceil(code.length / safeSize));
  const chunks: FileCodeChunk[] = [];
  for (let i = 0; i < totalChunks; i += 1) {
    chunks.push({
      transferId,
      chunkIndex: i,
      totalChunks,
      data: code.slice(i * safeSize, (i + 1) * safeSize),
    });
  }
  return chunks;
}

export class CodeChunkAssembler {
  private readonly transfers = new Map<
    string,
    { totalChunks: number; parts: Map<number, string>; updatedAt: number }
  >();

  public addChunk(chunk: FileCodeChunk): {
    complete: boolean;
    progress: number;
    receivedCount: number;
    totalChunks: number;
    code?: string;
  } {
    const id = chunk.transferId;
    const total = Math.max(1, chunk.totalChunks);
    let entry = this.transfers.get(id);
    if (!entry) {
      entry = { totalChunks: total, parts: new Map(), updatedAt: Date.now() };
      this.transfers.set(id, entry);
    }
    entry.updatedAt = Date.now();
    entry.parts.set(chunk.chunkIndex, chunk.data);

    const receivedCount = entry.parts.size;
    const progress = Math.min(100, Math.round((receivedCount / entry.totalChunks) * 100));
    if (receivedCount < entry.totalChunks) {
      return { complete: false, progress, receivedCount, totalChunks: entry.totalChunks };
    }

    const ordered: string[] = [];
    for (let i = 0; i < entry.totalChunks; i += 1) {
      const part = entry.parts.get(i);
      if (part === undefined) {
        return { complete: false, progress, receivedCount, totalChunks: entry.totalChunks };
      }
      ordered.push(part);
    }
    this.transfers.delete(id);
    return {
      complete: true,
      progress: 100,
      receivedCount: entry.totalChunks,
      totalChunks: entry.totalChunks,
      code: ordered.join(''),
    };
  }

  public pruneStale(maxAgeMs = 120_000): void {
    const now = Date.now();
    for (const [id, entry] of this.transfers.entries()) {
      if (now - entry.updatedAt > maxAgeMs) {
        this.transfers.delete(id);
      }
    }
  }
}

export function formatCodePreviewSnippet(code: string, maxChars = 640): string {
  const clean = String(code || '').trim();
  if (clean.length <= maxChars) return clean;
  const head = clean.slice(0, Math.floor(maxChars * 0.65));
  const tail = clean.slice(-Math.floor(maxChars * 0.25));
  return `${head}\n...\n${tail}`;
}

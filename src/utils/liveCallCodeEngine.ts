/**
 * PAPPO-LIVE-V1: Real-time code-encoded video & voice streaming engine.
 *
 * Encodes live camera video frames and PCM16 microphone audio frames into
 * compact, checksum-verified text packets that travel instantaneously over
 * WebRTC DataChannels and WebSocket relays without waiting for heavy media
 * negotiation or stalling behind NAT firewalls.
 *
 * Video packet: PAPPO-LIVE-V1|V|<seq>|<ts>|<w>x<h>|<mime>|<checksum>|<b64>
 * Audio packet: PAPPO-LIVE-V1|A|<seq>|<ts>|<sampleRate>|pcm16|<checksum>|<b64>
 */

export const LIVE_CODE_MAGIC = 'PAPPO-LIVE-V1';
export const DEFAULT_LIVE_AUDIO_SAMPLE_RATE = 16000;
export const MAX_LIVE_PACKET_CHARS = 320_000;

export type LiveCallTransportMode = 'auto' | 'code' | 'p2p';
export type LiveCallFrameKind = 'V' | 'A';

export interface DecodedVideoCodeFrame {
  kind: 'V';
  seq: number;
  ts: number;
  width: number;
  height: number;
  mimeType: 'image/jpeg' | 'image/webp' | 'image/png';
  checksum: string;
  base64: string;
  dataUrl: string;
  packetLength: number;
  rawPacket: string;
}

export interface DecodedAudioCodeFrame {
  kind: 'A';
  seq: number;
  ts: number;
  sampleRate: number;
  checksum: string;
  pcm16: Int16Array;
  rms: number;
  packetLength: number;
  rawPacket: string;
}

export type DecodedLiveCallFrame = DecodedVideoCodeFrame | DecodedAudioCodeFrame;

export interface LiveCallCodeMetrics {
  sentVideoFrames: number;
  sentAudioFrames: number;
  receivedVideoFrames: number;
  receivedAudioFrames: number;
  lastSentSample: string;
  lastReceivedSample: string;
  lastFrameBytes: number;
  fpsEstimate: number;
  audioLatencyMs: number | null;
}

const ALLOWED_VIDEO_MIMES = new Set(['image/jpeg', 'image/webp', 'image/png']);

/** Fast 32-bit FNV-1a checksum returned as 8-char hex. */
export function computeLiveChecksum(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/** Encodes an already-captured image dataUrl into a PAPPO-LIVE-V1 video packet. */
export function encodeVideoFrameCode(params: {
  seq: number;
  ts?: number;
  width: number;
  height: number;
  dataUrl: string;
}): string | null {
  const { seq, width, height, dataUrl } = params;
  const ts = params.ts ?? Date.now();
  const commaIdx = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || commaIdx === -1) return null;
  const header = dataUrl.slice(5, commaIdx);
  const mimeRaw = header.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_VIDEO_MIMES.has(mimeRaw)) return null;
  if (!header.includes('base64')) return null;

  const base64 = dataUrl.slice(commaIdx + 1).trim();
  if (!base64) return null;

  const w = Math.max(16, Math.min(1920, Math.round(width)));
  const h = Math.max(16, Math.min(1080, Math.round(height)));
  const checksum = computeLiveChecksum(base64);
  const packet = `${LIVE_CODE_MAGIC}|V|${Math.max(0, Math.floor(seq))}|${Math.floor(ts)}|${w}x${h}|${mimeRaw}|${checksum}|${base64}`;
  if (packet.length > MAX_LIVE_PACKET_CHARS) return null;
  return packet;
}

/** Computes RMS energy (0..1) of normalized float PCM samples. */
export function computePcmRms(samples: Float32Array | Int16Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  const isInt16 = samples instanceof Int16Array;
  for (let i = 0; i < samples.length; i += 1) {
    const v = isInt16 ? samples[i] / 32768 : samples[i];
    sumSq += v * v;
  }
  return Math.min(1, Math.sqrt(sumSq / samples.length));
}

/** Linearly resamples mono Float32 audio to the target sample rate. */
export function resampleMonoFloat32(
  input: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (!input.length || !Number.isFinite(fromRate) || !Number.isFinite(toRate) || fromRate <= 0 || toRate <= 0) {
    return new Float32Array(0);
  }
  if (Math.abs(fromRate - toRate) < 1) {
    return input;
  }
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = input[Math.min(idx, input.length - 1)] ?? 0;
    const b = input[Math.min(idx + 1, input.length - 1)] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/** Quantizes mono Float32 PCM (-1..1) into little-endian Int16 samples. */
export function float32ToPcm16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    out[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  }
  return out;
}

/** Converts Int16 PCM back into normalized mono Float32 (-1..1). */
export function pcm16ToFloat32(samples: Int16Array): Float32Array {
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    out[i] = samples[i] / 32768;
  }
  return out;
}

/** Encodes a live microphone PCM frame into a PAPPO-LIVE-V1 audio packet. */
export function encodeAudioFrameCode(params: {
  seq: number;
  ts?: number;
  samples: Float32Array;
  inputSampleRate: number;
  targetSampleRate?: number;
}): { packet: string; rms: number } | null {
  const targetRate = params.targetSampleRate ?? DEFAULT_LIVE_AUDIO_SAMPLE_RATE;
  const resampled = resampleMonoFloat32(params.samples, params.inputSampleRate, targetRate);
  if (resampled.length === 0) return null;

  const pcm16 = float32ToPcm16(resampled);
  const rms = computePcmRms(pcm16);
  const byteView = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
  const base64 = bytesToBase64(byteView);
  const checksum = computeLiveChecksum(base64);
  const ts = params.ts ?? Date.now();
  const packet = `${LIVE_CODE_MAGIC}|A|${Math.max(0, Math.floor(params.seq))}|${Math.floor(ts)}|${Math.round(targetRate)}|pcm16|${checksum}|${base64}`;
  if (packet.length > MAX_LIVE_PACKET_CHARS) return null;
  return { packet, rms };
}

/** Decodes & validates a PAPPO-LIVE-V1 video or audio code packet. */
export function decodeLiveCallCodePacket(packet: string): DecodedLiveCallFrame | null {
  if (typeof packet !== 'string' || !packet || packet.length > MAX_LIVE_PACKET_CHARS) {
    return null;
  }
  const parts = packet.split('|');
  if (parts.length !== 8) return null;
  const [magic, kind, seqRaw, tsRaw, metaA, metaB, checksum, payload] = parts;
  if (magic !== LIVE_CODE_MAGIC) return null;
  if (!payload || !/^[0-9a-f]{8}$/i.test(checksum)) return null;

  const seq = Number(seqRaw);
  const ts = Number(tsRaw);
  if (!Number.isFinite(seq) || seq < 0 || !Number.isFinite(ts) || ts < 0) {
    return null;
  }
  if (computeLiveChecksum(payload) !== checksum.toLowerCase()) {
    return null;
  }

  if (kind === 'V') {
    const mime = metaB.toLowerCase();
    if (!ALLOWED_VIDEO_MIMES.has(mime)) return null;
    const dim = metaA.match(/^(\d+)x(\d+)$/);
    if (!dim) return null;
    const width = Number(dim[1]);
    const height = Number(dim[2]);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return null;
    }
    return {
      kind: 'V',
      seq,
      ts,
      width,
      height,
      mimeType: mime as DecodedVideoCodeFrame['mimeType'],
      checksum: checksum.toLowerCase(),
      base64: payload,
      dataUrl: `data:${mime};base64,${payload}`,
      packetLength: packet.length,
      rawPacket: packet,
    };
  }

  if (kind === 'A') {
    if (metaB !== 'pcm16') return null;
    const sampleRate = Number(metaA);
    if (!Number.isFinite(sampleRate) || sampleRate < 4000 || sampleRate > 48000) {
      return null;
    }
    try {
      const bytes = base64ToBytes(payload);
      if (bytes.byteLength === 0 || bytes.byteLength % 2 !== 0) return null;
      const aligned = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(aligned).set(bytes);
      const pcm16 = new Int16Array(aligned);
      const rms = computePcmRms(pcm16);
      return {
        kind: 'A',
        seq,
        ts,
        sampleRate,
        checksum: checksum.toLowerCase(),
        pcm16,
        rms,
        packetLength: packet.length,
        rawPacket: packet,
      };
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Prevents stale delayed packets from rewinding live video or voice playback.
 * Accepts the first packet, newer sequence numbers, or a big reset (rejoin/reload).
 */
export function shouldAcceptLiveSeq(lastSeq: number | undefined, incomingSeq: number): boolean {
  if (lastSeq === undefined || !Number.isFinite(lastSeq)) return true;
  if (incomingSeq > lastSeq) return true;
  // Handle sender restart / sequence reset cleanly
  if (lastSeq - incomingSeq > 60) return true;
  return false;
}

/**
 * Arbitrates whether to play decoded PAPPO-LIVE-V1 voice audio so users always
 * hear everyone clearly without double-echo when WebRTC audio is already active.
 */
export function shouldPlayCodeAudio(params: {
  transportMode: LiveCallTransportMode;
  hasLiveWebRtcAudio: boolean;
  webrtcAudioHealthy: boolean;
}): boolean {
  if (params.transportMode === 'code') return true;
  if (params.transportMode === 'p2p') return !params.hasLiveWebRtcAudio;
  // auto: use code audio immediately whenever WebRTC audio isn't live/healthy
  return !(params.hasLiveWebRtcAudio && params.webrtcAudioHealthy);
}

/**
 * Arbitrates whether to display the decoded PAPPO-LIVE-V1 video canvas.
 * In 'auto' mode, shows code frames immediately until WebRTC video actually has
 * decoded pixels ready (prevents waiting/black screen).
 */
export function shouldRenderCodeVideo(params: {
  transportMode: LiveCallTransportMode;
  hasCodeFrame: boolean;
  hasReadyWebRtcVideo: boolean;
}): boolean {
  if (!params.hasCodeFrame) return false;
  if (params.transportMode === 'code') return true;
  if (params.transportMode === 'p2p') return !params.hasReadyWebRtcVideo;
  return !params.hasReadyWebRtcVideo;
}

/** Produces a compact single-line preview snippet for the live code inspector. */
export function formatLivePacketSnippet(packet: string, maxChars = 140): string {
  if (!packet) return '';
  if (packet.length <= maxChars) return packet;
  return `${packet.slice(0, maxChars)}… (${packet.length.toLocaleString('pt-BR')} chars)`;
}

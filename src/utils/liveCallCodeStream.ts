import {
  DEFAULT_LIVE_AUDIO_SAMPLE_RATE,
  encodeAudioFrameCode,
  encodeVideoFrameCode,
  pcm16ToFloat32,
  shouldAcceptLiveSeq,
  type DecodedAudioCodeFrame,
} from './liveCallCodeEngine';

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

/**
 * Starts capturing live video frames from a MediaStream into compact
 * PAPPO-LIVE-V1|V|... code packets for zero-delay real-time streaming.
 */
export function startLiveVideoCodeEncoder(params: {
  getStream: () => MediaStream | null;
  isEnabled: () => boolean;
  preset: 'hd' | 'fluid';
  onPacket: (packet: string, meta: { seq: number; bytes: number }) => void;
}): { stop: () => void; setPreset: (p: 'hd' | 'fluid') => void } {
  let active = true;
  let preset: 'hd' | 'fluid' = params.preset;
  let seq = 0;
  let timerId: number | null = null;
  let hiddenVideo: HTMLVideoElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let lastTrackId = '';

  const ensureElements = () => {
    if (!hiddenVideo) {
      hiddenVideo = document.createElement('video');
      hiddenVideo.muted = true;
      hiddenVideo.playsInline = true;
      hiddenVideo.autoplay = true;
    }
    if (!canvas) {
      canvas = document.createElement('canvas');
      ctx = canvas.getContext('2d', { alpha: false });
    }
  };

  const scheduleNext = () => {
    if (!active) return;
    const intervalMs = preset === 'hd' ? 80 : 105; // ~12.5fps HD / ~9.5fps fluid
    timerId = window.setTimeout(captureTick, intervalMs);
  };

  const captureTick = () => {
    if (!active) return;
    if (!params.isEnabled()) {
      scheduleNext();
      return;
    }
    const stream = params.getStream();
    const videoTrack = stream?.getVideoTracks().find((t) => t.enabled && t.readyState === 'live');
    if (!stream || !videoTrack) {
      scheduleNext();
      return;
    }

    ensureElements();
    if (!hiddenVideo || !canvas || !ctx) {
      scheduleNext();
      return;
    }

    if (lastTrackId !== videoTrack.id) {
      lastTrackId = videoTrack.id;
      hiddenVideo.srcObject = new MediaStream([videoTrack]);
      hiddenVideo.play().catch(() => {});
    }

    if (hiddenVideo.readyState >= 2 && hiddenVideo.videoWidth > 0 && hiddenVideo.videoHeight > 0) {
      const targetMaxW = preset === 'hd' ? 426 : 300;
      const scale = Math.min(1, targetMaxW / hiddenVideo.videoWidth);
      const outW = Math.max(16, Math.round(hiddenVideo.videoWidth * scale));
      const outH = Math.max(16, Math.round(hiddenVideo.videoHeight * scale));
      if (canvas.width !== outW || canvas.height !== outH) {
        canvas.width = outW;
        canvas.height = outH;
      }
      try {
        ctx.drawImage(hiddenVideo, 0, 0, outW, outH);
        const jpegQuality = preset === 'hd' ? 0.58 : 0.44;
        const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
        seq += 1;
        const packet = encodeVideoFrameCode({
          seq,
          ts: Date.now(),
          width: outW,
          height: outH,
          dataUrl,
        });
        if (packet) {
          params.onPacket(packet, { seq, bytes: packet.length });
        }
      } catch {
        // ignore transient frame read error
      }
    }

    scheduleNext();
  };

  scheduleNext();

  return {
    setPreset: (p) => {
      preset = p;
    },
    stop: () => {
      active = false;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      if (hiddenVideo) {
        hiddenVideo.pause();
        hiddenVideo.srcObject = null;
        hiddenVideo = null;
      }
      canvas = null;
      ctx = null;
    },
  };
}

/**
 * Starts capturing live microphone PCM16 frames (after any live voice effect)
 * into compact PAPPO-LIVE-V1|A|... code packets so every participant hears each
 * speaker even when WebRTC media fails or across strict NATs.
 */
export function startLiveAudioCodeEncoder(params: {
  stream: MediaStream;
  isMuted: () => boolean;
  onPacket: (packet: string, meta: { seq: number; bytes: number; rms: number }) => void;
}): { stop: () => void; resume: () => void } {
  const AudioCtx = getAudioContextCtor();
  if (!AudioCtx || params.stream.getAudioTracks().length === 0) {
    return { stop: () => {}, resume: () => {} };
  }

  let ctx: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let processor: ScriptProcessorNode | null = null;
  let sink: GainNode | null = null;
  let seq = 0;
  let voiceHoldUntil = 0;
  let stopped = false;

  try {
    ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const audioOnly = new MediaStream(params.stream.getAudioTracks());
    source = ctx.createMediaStreamSource(audioOnly);
    // 2048 samples @ 48kHz ~= 42ms frame (~1.4KB PCM16 after downsampling to 16kHz)
    processor = ctx.createScriptProcessor(2048, 1, 1);
    sink = ctx.createGain();
    sink.gain.value = 0; // avoid local mic loopback echo

    processor.onaudioprocess = (event) => {
      if (stopped || !ctx || params.isMuted()) return;
      const input = event.inputBuffer.getChannelData(0);
      if (!input || input.length === 0) return;

      const encoded = encodeAudioFrameCode({
        seq: seq + 1,
        ts: Date.now(),
        samples: input,
        inputSampleRate: ctx.sampleRate,
        targetSampleRate: DEFAULT_LIVE_AUDIO_SAMPLE_RATE,
      });
      if (!encoded) return;

      const now = Date.now();
      // Gentle VAD gate saves bandwidth on silence while keeping continuous speech natural
      if (encoded.rms > 0.008) {
        voiceHoldUntil = now + 550;
      }
      if (now > voiceHoldUntil) {
        return;
      }

      seq += 1;
      params.onPacket(encoded.packet, {
        seq,
        bytes: encoded.packet.length,
        rms: encoded.rms,
      });
    };

    source.connect(processor);
    processor.connect(sink);
    sink.connect(ctx.destination);
  } catch {
    // Web Audio unavailable or blocked
  }

  return {
    resume: () => {
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    },
    stop: () => {
      stopped = true;
      try {
        processor?.disconnect();
        source?.disconnect();
        sink?.disconnect();
      } catch {
        // ignore
      }
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}

/**
 * Low-latency jitter-buffered Web Audio player for incoming PAPPO-LIVE-V1|A|...
 * voice code packets from multiple remote participants simultaneously.
 */
export class LiveAudioCodePlayer {
  private ctx: AudioContext | null = null;
  private peerGains = new Map<string, GainNode>();
  private peerNextTime = new Map<string, number>();
  private peerLastSeq = new Map<string, number>();

  private ensureContext(): AudioContext | null {
    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setPeerVolume(peerId: string, volume: number, muted: boolean): void {
    const gain = this.peerGains.get(peerId);
    if (!gain || !this.ctx) return;
    gain.gain.setTargetAtTime(muted ? 0 : Math.max(0, Math.min(1, volume)), this.ctx.currentTime, 0.015);
  }

  public enqueue(peerId: string, frame: DecodedAudioCodeFrame, volume = 1, muted = false): void {
    if (muted || volume <= 0) return;
    const lastSeq = this.peerLastSeq.get(peerId);
    if (!shouldAcceptLiveSeq(lastSeq, frame.seq)) return;
    this.peerLastSeq.set(peerId, frame.seq);

    const ctx = this.ensureContext();
    if (!ctx) return;

    let gain = this.peerGains.get(peerId);
    if (!gain) {
      gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, volume));
      gain.connect(ctx.destination);
      this.peerGains.set(peerId, gain);
    } else {
      gain.gain.value = Math.max(0, Math.min(1, volume));
    }

    const floatSamples = pcm16ToFloat32(frame.pcm16);
    if (floatSamples.length === 0) return;

    try {
      const audioBuffer = ctx.createBuffer(1, floatSamples.length, frame.sampleRate);
      audioBuffer.getChannelData(0).set(floatSamples);

      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(gain);

      const now = ctx.currentTime;
      const leadSec = 0.035; // 35ms low-latency jitter cushion
      let scheduled = this.peerNextTime.get(peerId) ?? now + leadSec;
      // Catch up immediately if too far behind or too far ahead (no accumulating delay!)
      if (scheduled < now + 0.005 || scheduled > now + 0.28) {
        scheduled = now + leadSec;
      }
      src.start(scheduled);
      this.peerNextTime.set(peerId, scheduled + audioBuffer.duration);
    } catch {
      // ignore transient decode/playback glitch
    }
  }

  public removePeer(peerId: string): void {
    const gain = this.peerGains.get(peerId);
    if (gain) {
      try {
        gain.disconnect();
      } catch {
        // ignore
      }
      this.peerGains.delete(peerId);
    }
    this.peerNextTime.delete(peerId);
    this.peerLastSeq.delete(peerId);
  }

  public dispose(): void {
    for (const gain of this.peerGains.values()) {
      try {
        gain.disconnect();
      } catch {
        // ignore
      }
    }
    this.peerGains.clear();
    this.peerNextTime.clear();
    this.peerLastSeq.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

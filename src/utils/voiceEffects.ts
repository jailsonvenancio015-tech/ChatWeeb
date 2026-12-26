import type { VoiceEffectType } from '../types/app';

export const VOICE_EFFECTS: { id: VoiceEffectType; label: string; desc: string }[] = [
  { id: 'normal', label: 'Original', desc: 'Voz natural limpa' },
  { id: 'studio', label: 'Estúdio', desc: 'Presença vocal nítida' },
  { id: 'deep', label: 'Grave', desc: 'Tom profundo e encorpado' },
  { id: 'chipmunk', label: 'Agudo', desc: 'Voz acelerada e aguda' },
  { id: 'robot', label: 'Robô', desc: 'Modulação metálica sintética' },
  { id: 'alien', label: 'Alien', desc: 'Modulação cósmica FM' },
  { id: 'space', label: 'Espacial', desc: 'Eco ambiente com reverberação' },
  { id: 'radio', label: 'Rádio', desc: 'Filtro analógico vintage' },
  { id: 'megaphone', label: 'Megafone', desc: 'Projeção alta saturada' },
  { id: 'underwater', label: 'Submarino', desc: 'Filtro submerso suave' },
  { id: 'whisper', label: 'Sussurro', desc: 'Voz leve e arejada' },
  { id: 'crystal', label: 'Cristal', desc: 'Brilho estéreo cristalino' },
];

/** Picks the best supported MediaRecorder audio MIME type across desktop, Android, and iOS Safari. */
export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported check
    }
  }
  return '';
}

export function mimeToAudioExt(mimeType: string): string {
  const m = (mimeType || '').toLowerCase();
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  return 'webm';
}

function createDistortionCurve(amount = 45): Float32Array<ArrayBuffer> {
  const samples = 44100;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

/**
 * Extracts normalized amplitude bars (0..1) from an AudioBuffer or fallback array.
 */
export async function computeWaveformFromDataUrl(
  dataUrl: string,
  bars = 28
): Promise<number[]> {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return defaultWaveform(bars);

    const res = await fetch(dataUrl);
    const arrayBuffer = await res.arrayBuffer();
    const ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const channelData = audioBuffer.getChannelData(0);
    const step = Math.max(1, Math.floor(channelData.length / bars));
    const result: number[] = [];

    for (let i = 0; i < bars; i++) {
      let sum = 0;
      const start = i * step;
      for (let j = 0; j < step && start + j < channelData.length; j++) {
        sum += Math.abs(channelData[start + j]);
      }
      const avg = sum / step;
      result.push(Math.min(1, Math.max(0.14, avg * 3.8)));
    }
    await ctx.close();
    return result;
  } catch {
    return defaultWaveform(bars);
  }
}

export function defaultWaveform(bars = 28): number[] {
  return Array.from({ length: bars }, (_, idx) => {
    const wave = Math.sin(idx * 0.6) * 0.35 + Math.cos(idx * 1.1) * 0.25 + 0.45;
    return Number(Math.min(0.95, Math.max(0.18, wave)).toFixed(2));
  });
}

function buildEffectGraph(
  ctx: AudioContext,
  inputNode: AudioNode,
  outputNode: AudioNode,
  effect: VoiceEffectType
): { cleanup: () => void; rateMultiplier: number } {
  const oscs: OscillatorNode[] = [];
  let rateMultiplier = 1;

  if (effect === 'deep') {
    rateMultiplier = 0.78;
    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 320;
    lowShelf.gain.value = 11;
    inputNode.connect(lowShelf);
    lowShelf.connect(outputNode);
  } else if (effect === 'chipmunk') {
    rateMultiplier = 1.38;
    const highShelf = ctx.createBiquadFilter();
    highShelf.type = 'highshelf';
    highShelf.frequency.value = 1800;
    highShelf.gain.value = 7;
    inputNode.connect(highShelf);
    highShelf.connect(outputNode);
  } else if (effect === 'studio') {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -22;
    comp.ratio.value = 5;
    const warm = ctx.createBiquadFilter();
    warm.type = 'lowshelf';
    warm.frequency.value = 210;
    warm.gain.value = 5;
    const air = ctx.createBiquadFilter();
    air.type = 'highshelf';
    air.frequency.value = 4200;
    air.gain.value = 6;
    inputNode.connect(comp);
    comp.connect(warm);
    warm.connect(air);
    air.connect(outputNode);
  } else if (effect === 'robot') {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 55;
    const modGain = ctx.createGain();
    modGain.gain.value = 0.65;
    const ringGain = ctx.createGain();
    ringGain.gain.value = 0.5;
    osc.connect(modGain);
    modGain.connect(ringGain.gain);
    inputNode.connect(ringGain);
    ringGain.connect(outputNode);
    osc.start();
    oscs.push(osc);
  } else if (effect === 'alien') {
    rateMultiplier = 1.08;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 18;
    const modGain = ctx.createGain();
    modGain.gain.value = 380;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 3.2;
    osc.connect(modGain);
    modGain.connect(bp.frequency);
    inputNode.connect(bp);
    bp.connect(outputNode);
    osc.start();
    oscs.push(osc);
  } else if (effect === 'space') {
    const dry = ctx.createGain();
    dry.gain.value = 0.85;
    const delay = ctx.createDelay();
    delay.delayTime.value = 0.22;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.42;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;

    inputNode.connect(dry);
    inputNode.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    dry.connect(outputNode);
    wet.connect(outputNode);
  } else if (effect === 'radio') {
    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 1400;
    bandpass.Q.value = 2.4;
    inputNode.connect(bandpass);
    bandpass.connect(outputNode);
  } else if (effect === 'megaphone') {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1750;
    bp.Q.value = 1.6;
    const shaper = ctx.createWaveShaper();
    shaper.curve = createDistortionCurve(36);
    shaper.oversample = '2x';
    const gain = ctx.createGain();
    gain.gain.value = 0.72;
    inputNode.connect(bp);
    bp.connect(shaper);
    shaper.connect(gain);
    gain.connect(outputNode);
  } else if (effect === 'underwater') {
    rateMultiplier = 0.92;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    lp.Q.value = 4.5;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 2.4;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain);
    lfoGain.connect(lp.frequency);
    inputNode.connect(lp);
    lp.connect(outputNode);
    lfo.start();
    oscs.push(lfo);
  } else if (effect === 'whisper') {
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 950;
    const air = ctx.createBiquadFilter();
    air.type = 'highshelf';
    air.frequency.value = 3200;
    air.gain.value = 8;
    const gain = ctx.createGain();
    gain.gain.value = 0.65;
    inputNode.connect(hp);
    hp.connect(air);
    air.connect(gain);
    gain.connect(outputNode);
  } else if (effect === 'crystal') {
    rateMultiplier = 1.06;
    const dry = ctx.createGain();
    dry.gain.value = 0.88;
    const delay = ctx.createDelay();
    delay.delayTime.value = 0.045;
    const high = ctx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 2600;
    high.gain.value = 9;
    const wet = ctx.createGain();
    wet.gain.value = 0.42;
    inputNode.connect(dry);
    dry.connect(outputNode);
    inputNode.connect(delay);
    delay.connect(high);
    high.connect(wet);
    wet.connect(outputNode);
  } else {
    inputNode.connect(outputNode);
  }

  return {
    rateMultiplier,
    cleanup: () => {
      for (const osc of oscs) {
        try {
          osc.stop();
        } catch {
          // ignore
        }
      }
    },
  };
}

/**
 * Plays an audio dataUrl through Web Audio API applying the chosen voice effect in real time.
 * Returns a stop() handle and calls onEnded when playback finishes.
 */
export async function playAudioWithVoiceEffect(
  dataUrl: string,
  effect: VoiceEffectType,
  playbackSpeed: number,
  onEnded?: () => void,
  onProgress?: (progress: number) => void
): Promise<{ stop: () => void; duration: number }> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  const playViaHtmlAudio = async (): Promise<{ stop: () => void; duration: number }> => {
    const audio = new Audio(dataUrl);
    let rate = playbackSpeed;
    if (effect === 'deep') rate *= 0.82;
    if (effect === 'chipmunk') rate *= 1.32;
    if (effect === 'underwater') rate *= 0.92;
    audio.playbackRate = rate;
    let rafId: number | null = null;
    const tick = () => {
      if (audio.duration > 0 && !audio.paused) {
        onProgress?.(Math.min(1, Math.max(0, audio.currentTime / audio.duration)));
        rafId = window.requestAnimationFrame(tick);
      }
    };
    audio.onended = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      onProgress?.(0);
      onEnded?.();
    };
    await audio.play();
    if (onProgress) rafId = window.requestAnimationFrame(tick);
    return {
      stop: () => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        audio.pause();
        audio.currentTime = 0;
        onProgress?.(0);
      },
      duration: audio.duration || 0,
    };
  };

  if (!AudioCtx) {
    return playViaHtmlAudio();
  }

  let ctx: AudioContext | null = null;
  let decoded: AudioBuffer;
  try {
    const res = await fetch(dataUrl);
    if (!res.ok) throw new Error('Audio fetch failed');
    const buf = await res.arrayBuffer();
    ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    decoded = await ctx.decodeAudioData(buf);
  } catch {
    if (ctx) {
      ctx.close().catch(() => {});
    }
    return playViaHtmlAudio();
  }

  const source = ctx.createBufferSource();
  source.buffer = decoded;
  const graph = buildEffectGraph(ctx, source, ctx.destination, effect);
  const rate = playbackSpeed * graph.rateMultiplier;
  source.playbackRate.value = rate;
  const effectiveDuration = Math.max(0.05, decoded.duration / rate);
  const startedAt = ctx.currentTime;
  let rafId: number | null = null;
  let stopped = false;

  const tick = () => {
    if (stopped || !ctx) return;
    const elapsed = Math.max(0, ctx.currentTime - startedAt);
    const pct = Math.min(1, elapsed / effectiveDuration);
    onProgress?.(pct);
    if (pct < 1) {
      rafId = window.requestAnimationFrame(tick);
    }
  };

  source.onended = () => {
    stopped = true;
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    onProgress?.(0);
    graph.cleanup();
    const closeDelay = effect === 'space' ? 350 : 0;
    if (closeDelay > 0) {
      setTimeout(() => ctx?.close().catch(() => {}), closeDelay);
    } else {
      ctx?.close().catch(() => {});
    }
    onEnded?.();
  };
  source.start(0);
  if (onProgress) {
    rafId = window.requestAnimationFrame(tick);
  }

  return {
    stop: () => {
      stopped = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      onProgress?.(0);
      try {
        source.stop();
      } catch {
        // ignore
      }
      graph.cleanup();
      ctx?.close().catch(() => {});
    },
    duration: effectiveDuration,
  };
}

/**
 * Generates a subtle Apple-inspired UI sound chime using Web Audio API.
 */
export function playUiChime(kind: 'send' | 'receive' | 'call'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'send') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (kind === 'receive') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.setValueAtTime(980, now + 0.07);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.2);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(554.37, now + 0.15);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.start(now);
      osc.stop(now + 0.36);
    }

    setTimeout(() => ctx.close().catch(() => {}), 500);
  } catch {
    // ignore audio autoplay restrictions
  }
}

/**
 * Applies a real-time Web Audio voice effect to an outgoing microphone MediaStream
 * for live WebRTC calls, returning a processed MediaStream and a cleanup function.
 */
export function createLiveVoiceEffectStream(
  rawStream: MediaStream,
  effect: VoiceEffectType
): { processedStream: MediaStream; cleanup: () => void } {
  if (effect === 'normal' || rawStream.getAudioTracks().length === 0) {
    return {
      processedStream: rawStream,
      cleanup: () => {},
    };
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return { processedStream: rawStream, cleanup: () => {} };
    }

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const audioOnlyStream = new MediaStream(rawStream.getAudioTracks());
    const source = ctx.createMediaStreamSource(audioOnlyStream);
    const dest = ctx.createMediaStreamDestination();
    const graph = buildEffectGraph(ctx, source, dest, effect);

    const combined = new MediaStream([
      ...dest.stream.getAudioTracks(),
      ...rawStream.getVideoTracks(),
    ]);

    return {
      processedStream: combined,
      cleanup: () => {
        graph.cleanup();
        ctx.close().catch(() => {});
      },
    };
  } catch {
    return { processedStream: rawStream, cleanup: () => {} };
  }
}


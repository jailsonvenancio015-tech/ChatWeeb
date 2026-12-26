import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Code2,
  Copy,
  Hand,
  LayoutGrid,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Move,
  PhoneOff,
  PictureInPicture2,
  Radio,
  RefreshCw,
  Send,
  Smile,
  SwitchCamera,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import type {
  NeuralCallQualityStats,
  PeerNode,
  RemoteCallMediaState,
  UserProfile,
  VoiceEffectType,
} from '../types/app';
import { Avatar } from './Avatar';
import { VOICE_EFFECTS, createLiveVoiceEffectStream } from '../utils/voiceEffects';
import {
  ALLOWED_CALL_REACTIONS,
  type CallChatMessage,
  type CallReactionEvent,
} from '../utils/callSignaling';
import {
  decodeLiveCallCodePacket,
  formatLivePacketSnippet,
  shouldAcceptLiveSeq,
  shouldPlayCodeAudio,
  shouldRenderCodeVideo,
  type DecodedVideoCodeFrame,
  type LiveCallCodeMetrics,
  type LiveCallTransportMode,
} from '../utils/liveCallCodeEngine';
import {
  LiveAudioCodePlayer,
  startLiveAudioCodeEncoder,
  startLiveVideoCodeEncoder,
} from '../utils/liveCallCodeStream';

interface CallOverlayProps {
  callId?: string;
  mode: 'audio' | 'video';
  roomCode: string;
  groupName: string;
  callStatus?: 'ringing' | 'active';
  minimized?: boolean;
  currentUser: UserProfile;
  peers: PeerNode[];
  remoteStreams: Record<string, MediaStream>;
  remoteCallStates?: Record<string, RemoteCallMediaState>;
  callReactions?: CallReactionEvent[];
  callChatMessages?: CallChatMessage[];
  callStats?: NeuralCallQualityStats | null;
  onQualityPresetChange?: (preset: 'hd' | 'fluid') => void;
  onCallStateChange?: (state: RemoteCallMediaState) => void;
  onSendReaction?: (emoji: string) => void;
  onSendCallChat?: (text: string) => void;
  onSendCodeFrame?: (packet: string) => void;
  subscribeCallCodeFrame?: (
    listener: (data: {
      callId: string;
      roomCode?: string;
      fromPeerId: string;
      userId?: string;
      packet: string;
    }) => void
  ) => () => void;
  onReconnect?: () => void;
  onMinimize?: () => void;
  onRestore?: () => void;
  onClose: () => void;
  onAttachStream: (stream: MediaStream | null) => Promise<void>;
}

type PipCorner = 'bottom-right' | 'top-right' | 'top-left' | 'bottom-left';
const PIP_CORNER_ORDER: PipCorner[] = ['bottom-right', 'top-right', 'top-left', 'bottom-left'];

const PIP_CORNER_CLASS: Record<PipCorner, string> = {
  'bottom-right': 'bottom-4 right-3 sm:right-5',
  'top-right': 'top-4 right-3 sm:right-5',
  'top-left': 'top-4 left-3 sm:left-5',
  'bottom-left': 'bottom-4 left-3 sm:left-5',
};

const VoiceWaveBars: React.FC<{ active: boolean }> = ({ active }) => {
  if (!active) return null;
  return (
    <span className="inline-flex items-center gap-[2px] h-3 shrink-0" aria-hidden="true">
      <span className="w-[2.5px] h-2.5 rounded-full bg-[#10b981] animate-voice-bar" style={{ animationDelay: '0ms' }} />
      <span className="w-[2.5px] h-3 rounded-full bg-[#10b981] animate-voice-bar" style={{ animationDelay: '160ms' }} />
      <span className="w-[2.5px] h-2 rounded-full bg-[#10b981] animate-voice-bar" style={{ animationDelay: '320ms' }} />
    </span>
  );
};

const RemoteVideoTile: React.FC<{
  peerId: string;
  stream?: MediaStream;
  name: string;
  avatarUrl: string;
  isVideoCall: boolean;
  mediaState?: RemoteCallMediaState;
  compact?: boolean;
  volume?: number;
  mutedForMe?: boolean;
  audioUnlockTick?: number;
  transportMode?: LiveCallTransportMode;
  hasCodeVideoFrame?: boolean;
  codeSpeaking?: boolean;
  hasCodeAudio?: boolean;
  registerCodeCanvas?: (peerId: string, canvas: HTMLCanvasElement | null) => void;
}> = ({
  peerId,
  stream,
  name,
  avatarUrl,
  isVideoCall,
  mediaState,
  compact = false,
  volume = 1,
  mutedForMe = false,
  audioUnlockTick = 0,
  transportMode = 'auto',
  hasCodeVideoFrame = false,
  codeSpeaking = false,
  hasCodeAudio = false,
  registerCodeCanvas,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const codeCanvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [trackVersion, setTrackVersion] = useState(0);
  const [webrtcVideoReady, setWebrtcVideoReady] = useState(false);

  // Register live code video canvas directly so incoming frames draw at high FPS without React re-renders
  useEffect(() => {
    registerCodeCanvas?.(peerId, codeCanvasRef.current);
    return () => registerCodeCanvas?.(peerId, null);
  }, [peerId, registerCodeCanvas]);

  // Re-evaluate live video/audio tracks whenever stream tracks change dynamically
  useEffect(() => {
    if (!stream) {
      setWebrtcVideoReady(false);
      return;
    }
    const bump = () => setTrackVersion((v) => v + 1);
    stream.addEventListener('addtrack', bump);
    stream.addEventListener('removetrack', bump);
    const tracks = stream.getTracks();
    for (const t of tracks) {
      t.addEventListener('unmute', bump);
      t.addEventListener('ended', bump);
    }
    return () => {
      stream.removeEventListener('addtrack', bump);
      stream.removeEventListener('removetrack', bump);
      for (const t of tracks) {
        t.removeEventListener('unmute', bump);
        t.removeEventListener('ended', bump);
      }
    };
  }, [stream, trackVersion]);

  const hasVideoTrack = Boolean(
    stream &&
      !mediaState?.camOff &&
      stream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live')
  );

  const hasLiveAudioTrack = Boolean(
    stream && stream.getAudioTracks().some((t) => t.enabled && t.readyState === 'live')
  );

  const showWebRtcVideo = Boolean(
    transportMode !== 'code' && stream && hasVideoTrack && (isVideoCall || mediaState?.screenSharing)
  );
  const showCodeCanvas = Boolean(
    !mediaState?.camOff &&
      (isVideoCall || mediaState?.screenSharing || hasCodeVideoFrame) &&
      shouldRenderCodeVideo({
        transportMode,
        hasCodeFrame: hasCodeVideoFrame,
        hasReadyWebRtcVideo: showWebRtcVideo && webrtcVideoReady,
      })
  );
  const showAnyVideo = showCodeCanvas || (showWebRtcVideo && webrtcVideoReady);
  const muteWebRtcAudio = mutedForMe || transportMode === 'code';

  // Always keep a dedicated audio element attached so sound NEVER cuts out on camera/screen toggle
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;
    if (!stream) {
      audioEl.srcObject = null;
      return;
    }
    if (audioEl.srcObject !== stream) {
      audioEl.srcObject = stream;
    }
    audioEl.volume = Math.max(0, Math.min(1, volume));
    audioEl.muted = muteWebRtcAudio;
    if (!muteWebRtcAudio) {
      audioEl
        .play()
        .then(() => setAudioBlocked(false))
        .catch(() => {
          setAudioBlocked(true);
        });
    } else {
      setAudioBlocked(false);
    }
  }, [stream, trackVersion, volume, muteWebRtcAudio, audioUnlockTick]);

  // Video element is always muted (audio comes reliably from audioRef or LiveAudioCodePlayer)
  useEffect(() => {
    const vidEl = videoRef.current;
    if (!vidEl) return;
    if (showWebRtcVideo && stream) {
      if (vidEl.srcObject !== stream) {
        vidEl.srcObject = stream;
      }
      vidEl.play().catch(() => {});
    } else {
      vidEl.srcObject = null;
      setWebrtcVideoReady(false);
    }
  }, [stream, showWebRtcVideo, trackVersion, audioUnlockTick]);

  const handleUnlockAudio = () => {
    if (audioRef.current) {
      audioRef.current.muted = muteWebRtcAudio;
      audioRef.current.volume = Math.max(0, Math.min(1, volume));
      if (!muteWebRtcAudio) {
        audioRef.current.play().then(() => setAudioBlocked(false)).catch(() => {});
      }
    }
    if (videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  };

  const isSpeaking = Boolean((mediaState?.speaking || codeSpeaking) && !mediaState?.micMuted);

  return (
    <div
      className={`relative rounded-[26px] overflow-hidden bg-slate-950/90 border flex items-center justify-center transition-all duration-200 ${
        compact ? 'w-full h-full min-h-[112px]' : 'min-h-[240px] sm:min-h-[300px] h-full'
      } ${
        isSpeaking
          ? 'border-[#10b981]/90 ring-2 ring-[#10b981]/45 shadow-[0_0_32px_rgba(37,211,102,0.22)]'
          : 'border-white/15 shadow-2xl'
      }`}
    >
      {/* Dedicated always-mounted WebRTC audio output */}
      <audio ref={audioRef} autoPlay playsInline className="hidden" />

      {/* WebRTC Video Track (hidden while code canvas covers until pixels decode) */}
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        onLoadedData={() => setWebrtcVideoReady(true)}
        onPlaying={() => setWebrtcVideoReady(true)}
        onEmptied={() => setWebrtcVideoReady(false)}
        className={`w-full h-full object-cover ${
          showWebRtcVideo && webrtcVideoReady && !showCodeCanvas ? 'block' : 'hidden'
        }`}
      />

      {/* Real-time PAPPO-LIVE-V1 decoded code video canvas */}
      <canvas
        ref={codeCanvasRef}
        className={`w-full h-full object-cover ${showCodeCanvas ? 'block' : 'hidden'}`}
      />

      {!showAnyVideo && (
        <div className={`flex flex-col items-center gap-3 text-center ${compact ? 'p-3' : 'p-6'}`}>
          <div className="relative">
            {isSpeaking && (
              <span className="absolute -inset-2 rounded-full border-2 border-[#10b981]/60 opacity-75 animate-ping" />
            )}
            <Avatar src={avatarUrl} name={name} size={compact ? 'md' : 'xl'} />
          </div>
          <div>
            <p className={`${compact ? 'text-xs' : 'text-base'} font-semibold text-white truncate max-w-[200px]`}>
              {name}
            </p>
            {!compact && (
              <p className="text-xs text-slate-300/80 mt-0.5">
                {mediaState?.camOff
                  ? hasCodeAudio && transportMode === 'code'
                    ? 'Voz por código em tempo real'
                    : 'Câmera desligada'
                  : hasCodeAudio && !hasLiveAudioTrack
                  ? 'Voz por código conectada'
                  : stream
                  ? 'Áudio em tempo real conectado'
                  : 'Conectado na sala de chamada'}
              </p>
            )}
          </div>
        </div>
      )}

      {mediaState?.handRaised && (
        <span
          title="Mão levantada"
          className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-amber-400/95 text-slate-950 text-xs font-bold flex items-center gap-1 shadow-lg"
        >
          <Hand className="w-3.5 h-3.5" />
          {!compact && <span>Mão</span>}
        </span>
      )}

      {audioBlocked && !muteWebRtcAudio && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleUnlockAudio();
          }}
          className="absolute top-3 right-3 min-h-[38px] px-3.5 rounded-full bg-[#10b981]/95 backdrop-blur-md border border-white/25 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xl cursor-pointer"
        >
          <Volume2 className="w-3.5 h-3.5" strokeWidth={1.8} /> Ativar áudio
        </button>
      )}

      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
        <span className="px-3 py-1 rounded-full bg-slate-950/55 backdrop-blur-xl border border-white/15 text-xs font-medium text-white truncate flex items-center gap-2 shadow-lg">
          <VoiceWaveBars active={isSpeaking} />
          <span className="truncate">{name}</span>
          {showCodeCanvas && (
            <span className="text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 border border-emerald-300/25 shrink-0">
              CODE
            </span>
          )}
          {mediaState?.screenSharing && (
            <span className="text-[11px] text-emerald-300 font-medium">· Tela</span>
          )}
        </span>
        {(mediaState?.micMuted || mutedForMe) && (
          <span
            title={mutedForMe ? 'Silenciado para você' : 'Microfone silenciado'}
            className="w-8 h-8 rounded-full bg-slate-950/65 backdrop-blur-xl border border-white/15 text-rose-400 flex items-center justify-center shrink-0"
          >
            {mutedForMe ? (
              <VolumeX className="w-3.5 h-3.5" strokeWidth={1.8} />
            ) : (
              <MicOff className="w-3.5 h-3.5" strokeWidth={1.8} />
            )}
          </span>
        )}
      </div>
    </div>
  );
};

export const CallOverlay: React.FC<CallOverlayProps> = ({
  callId,
  mode,
  roomCode,
  groupName,
  callStatus = 'active',
  minimized = false,
  currentUser,
  peers,
  remoteStreams,
  remoteCallStates = {},
  callReactions = [],
  callChatMessages = [],
  callStats,
  onQualityPresetChange,
  onCallStateChange,
  onSendReaction,
  onSendCallChat,
  onSendCodeFrame,
  subscribeCallCodeFrame,
  onReconnect,
  onMinimize,
  onRestore,
  onClose,
  onAttachStream,
}) => {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const rawStreamRef = useRef<MediaStream | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const effectCleanupRef = useRef<() => void>(() => {});
  const videoCodeEncoderRef = useRef<{ stop: () => void; setPreset: (p: 'hd' | 'fluid') => void } | null>(null);
  const audioCodeEncoderRef = useRef<{ stop: () => void; resume: () => void } | null>(null);
  const audioCodePlayerRef = useRef<LiveAudioCodePlayer | null>(null);
  const codeCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const lastVideoSeqByPeerRef = useRef<Map<string, number>>(new Map());
  const peerSpeakingTimersRef = useRef<Map<string, number>>(new Map());
  const frameWindowCountRef = useRef<{ count: number; startedAt: number; fps: number }>({
    count: 0,
    startedAt: Date.now(),
    fps: 0,
  });
  const metricsRef = useRef<LiveCallCodeMetrics>({
    sentVideoFrames: 0,
    sentAudioFrames: 0,
    receivedVideoFrames: 0,
    receivedAudioFrames: 0,
    lastSentSample: '',
    lastReceivedSample: '',
    lastFrameBytes: 0,
    fpsEstimate: 0,
    audioLatencyMs: null,
  });

  const [localStreamVersion, setLocalStreamVersion] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const micMutedRef = useRef(false);
  micMutedRef.current = micMuted;
  const [camOff, setCamOff] = useState(mode === 'audio');
  const camOffRef = useRef(mode === 'audio');
  camOffRef.current = camOff;
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [qualityPreset, setQualityPreset] = useState<'hd' | 'fluid'>('hd');
  const [transportMode, setTransportMode] = useState<LiveCallTransportMode>('auto');
  const transportModeRef = useRef<LiveCallTransportMode>('auto');
  transportModeRef.current = transportMode;
  const [showCodeInspector, setShowCodeInspector] = useState(false);
  const [codeInspectorCopied, setCodeInspectorCopied] = useState(false);
  const [liveMetricsSnapshot, setLiveMetricsSnapshot] = useState<LiveCallCodeMetrics>(metricsRef.current);
  const [codeVideoPeers, setCodeVideoPeers] = useState<Record<string, boolean>>({});
  const [codeAudioPeers, setCodeAudioPeers] = useState<Record<string, boolean>>({});
  const [codeSpeakingPeers, setCodeSpeakingPeers] = useState<Record<string, boolean>>({});
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [voiceEffect, setVoiceEffect] = useState<VoiceEffectType>('normal');
  const [showEffectsMenu, setShowEffectsMenu] = useState(false);
  const [showReactionsMenu, setShowReactionsMenu] = useState(false);
  const [sideSheetTab, setSideSheetTab] = useState<'participants' | 'chat'>('participants');
  const [showParticipantsSheet, setShowParticipantsSheet] = useState(false);
  const [callChatInput, setCallChatInput] = useState('');
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});
  const peerVolumesRef = useRef<Record<string, number>>({});
  peerVolumesRef.current = peerVolumes;
  const [mutedForMePeers, setMutedForMePeers] = useState<Record<string, boolean>>({});
  const mutedForMePeersRef = useRef<Record<string, boolean>>({});
  mutedForMePeersRef.current = mutedForMePeers;
  const [audioUnlockTick, setAudioUnlockTick] = useState(0);
  const [reconnecting, setReconnecting] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [layoutMode, setLayoutMode] = useState<'pip' | 'grid'>('pip');
  const [swapPipFocus, setSwapPipFocus] = useState(false);
  const [pipCorner, setPipCorner] = useState<PipCorner>('bottom-right');
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const lastBroadcastStateRef = useRef<string>('');
  const callChatEndRef = useRef<HTMLDivElement>(null);
  const remoteStreamsRef = useRef(remoteStreams);
  remoteStreamsRef.current = remoteStreams;
  const onSendCodeFrameRef = useRef(onSendCodeFrame);
  onSendCodeFrameRef.current = onSendCodeFrame;

  const registerCodeCanvas = React.useCallback((pid: string, canvas: HTMLCanvasElement | null) => {
    if (canvas) {
      codeCanvasesRef.current.set(pid, canvas);
    } else {
      codeCanvasesRef.current.delete(pid);
    }
  }, []);

  const remotePeers = useMemo(
    () => peers.filter((p) => p.userId !== currentUser.id),
    [peers, currentUser.id]
  );

  // Pick active speaker automatically when multiple remote peers are present in PiP mode
  const activeSpeakerPeer = useMemo(() => {
    const speaking = remotePeers.find(
      (p) =>
        (remoteCallStates[p.peerId]?.speaking || codeSpeakingPeers[p.peerId]) &&
        !remoteCallStates[p.peerId]?.micMuted
    );
    return speaking || remotePeers[0];
  }, [remotePeers, remoteCallStates, codeSpeakingPeers]);

  const effectiveCallActive =
    callStatus === 'active' ||
    remotePeers.length > 0 ||
    Object.keys(remoteStreams).length > 0 ||
    Object.keys(codeVideoPeers).length > 0 ||
    Object.keys(codeAudioPeers).length > 0;

  useEffect(() => {
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Periodic lightweight snapshot for the live code inspector modal
  useEffect(() => {
    if (!showCodeInspector) return;
    setLiveMetricsSnapshot({ ...metricsRef.current });
    const id = window.setInterval(() => {
      setLiveMetricsSnapshot({ ...metricsRef.current });
    }, 500);
    return () => window.clearInterval(id);
  }, [showCodeInspector]);

  // Create & dispose low-latency jitter-buffered PCM16 audio decoder
  useEffect(() => {
    const player = new LiveAudioCodePlayer();
    audioCodePlayerRef.current = player;
    const speakingTimers = peerSpeakingTimersRef.current;
    return () => {
      speakingTimers.forEach((t) => window.clearTimeout(t));
      speakingTimers.clear();
      player.dispose();
      audioCodePlayerRef.current = null;
    };
  }, []);

  // Keep per-peer volume sliders synced with LiveAudioCodePlayer
  useEffect(() => {
    const player = audioCodePlayerRef.current;
    if (!player) return;
    for (const p of remotePeers) {
      player.setPeerVolume(p.peerId, peerVolumes[p.peerId] ?? 1, Boolean(mutedForMePeers[p.peerId]));
    }
  }, [peerVolumes, mutedForMePeers, remotePeers]);

  // Real-time PAPPO-LIVE-V1 incoming video & voice code frame decoder
  useEffect(() => {
    if (!subscribeCallCodeFrame) return;
    const paintVideoFrame = (pid: string, frame: DecodedVideoCodeFrame) => {
      const canvas = codeCanvasesRef.current.get(pid);
      if (!canvas) return;
      const drawToCanvas = (source: CanvasImageSource, w: number, h: number) => {
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.drawImage(source, 0, 0, w, h);
      };
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => drawToCanvas(img, frame.width, frame.height);
      img.src = frame.dataUrl;
    };

    const unsubscribe = subscribeCallCodeFrame((incoming) => {
      if (callId && incoming.callId && incoming.callId !== callId) return;
      if (incoming.userId && incoming.userId === currentUser.id) return;
      const decoded = decodeLiveCallCodePacket(incoming.packet);
      if (!decoded) return;
      const senderKey = incoming.fromPeerId || incoming.userId || 'remote';

      metricsRef.current.lastReceivedSample = incoming.packet;
      metricsRef.current.lastFrameBytes = decoded.packetLength;

      if (decoded.kind === 'V') {
        const lastSeq = lastVideoSeqByPeerRef.current.get(senderKey);
        if (!shouldAcceptLiveSeq(lastSeq, decoded.seq)) return;
        lastVideoSeqByPeerRef.current.set(senderKey, decoded.seq);
        metricsRef.current.receivedVideoFrames += 1;

        const win = frameWindowCountRef.current;
        win.count += 1;
        const now = Date.now();
        if (now - win.startedAt >= 1000) {
          win.fps = Math.round((win.count * 1000) / Math.max(1, now - win.startedAt));
          metricsRef.current.fpsEstimate = win.fps;
          win.count = 0;
          win.startedAt = now;
        }

        paintVideoFrame(senderKey, decoded);
        setCodeVideoPeers((prev) => (prev[senderKey] ? prev : { ...prev, [senderKey]: true }));
      } else {
        metricsRef.current.receivedAudioFrames += 1;
        const estLat = Math.max(1, Date.now() - decoded.ts);
        if (estLat < 15000) {
          metricsRef.current.audioLatencyMs = estLat;
        }
        setCodeAudioPeers((prev) => (prev[senderKey] ? prev : { ...prev, [senderKey]: true }));

        if (decoded.rms > 0.012) {
          setCodeSpeakingPeers((prev) => (prev[senderKey] ? prev : { ...prev, [senderKey]: true }));
          const existingTimer = peerSpeakingTimersRef.current.get(senderKey);
          if (existingTimer) window.clearTimeout(existingTimer);
          const nextTimer = window.setTimeout(() => {
            setCodeSpeakingPeers((prev) => {
              if (!prev[senderKey]) return prev;
              const copy = { ...prev };
              delete copy[senderKey];
              return copy;
            });
          }, 520);
          peerSpeakingTimersRef.current.set(senderKey, nextTimer);
        }

        const rStream = remoteStreamsRef.current[senderKey];
        const hasLiveWebRtcAudio = Boolean(
          rStream &&
            rStream
              .getAudioTracks()
              .some((t) => t.enabled && t.readyState === 'live' && !t.muted)
        );
        const allowCodeAudio = shouldPlayCodeAudio({
          transportMode: transportModeRef.current,
          hasLiveWebRtcAudio,
          webrtcAudioHealthy: hasLiveWebRtcAudio,
        });
        if (allowCodeAudio) {
          audioCodePlayerRef.current?.enqueue(
            senderKey,
            decoded,
            peerVolumesRef.current[senderKey] ?? 1,
            Boolean(mutedForMePeersRef.current[senderKey])
          );
        }
      }
    });
    return unsubscribe;
  }, [subscribeCallCodeFrame, callId, currentUser.id]);

  // Real-time outgoing PAPPO-LIVE-V1 video code frame encoder
  useEffect(() => {
    const encoder = startLiveVideoCodeEncoder({
      getStream: () => localStreamRef.current,
      isEnabled: () =>
        !camOffRef.current &&
        transportModeRef.current !== 'p2p' &&
        Boolean(onSendCodeFrameRef.current),
      preset: qualityPreset,
      onPacket: (packet, meta) => {
        metricsRef.current.sentVideoFrames += 1;
        metricsRef.current.lastSentSample = packet;
        metricsRef.current.lastFrameBytes = meta.bytes;
        onSendCodeFrameRef.current?.(packet);
      },
    });
    videoCodeEncoderRef.current = encoder;
    return () => {
      encoder.stop();
      videoCodeEncoderRef.current = null;
    };
  }, [localStreamVersion]);

  useEffect(() => {
    videoCodeEncoderRef.current?.setPreset(qualityPreset);
  }, [qualityPreset]);

  useEffect(() => {
    if (remotePeers.length > 1) {
      setLayoutMode('grid');
    }
  }, [remotePeers.length]);

  const applyAndAttachVoiceEffect = async (baseStream: MediaStream, effect: VoiceEffectType) => {
    effectCleanupRef.current();
    audioCodeEncoderRef.current?.stop();
    audioCodeEncoderRef.current = null;

    const { processedStream, cleanup } = createLiveVoiceEffectStream(baseStream, effect);
    effectCleanupRef.current = cleanup;
    processedStream.getAudioTracks().forEach((t) => {
      t.enabled = !micMutedRef.current;
    });
    localStreamRef.current = processedStream;
    setLocalStreamVersion((v) => v + 1);
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = processedStream;
      localVideoRef.current.play().catch(() => {});
    }

    // Stream processed microphone audio (with active voice effect!) as real-time PCM16 code frames
    if (processedStream.getAudioTracks().length > 0) {
      audioCodeEncoderRef.current = startLiveAudioCodeEncoder({
        stream: processedStream,
        isMuted: () => micMutedRef.current || transportModeRef.current === 'p2p',
        onPacket: (packet, meta) => {
          metricsRef.current.sentAudioFrames += 1;
          metricsRef.current.lastSentSample = packet;
          metricsRef.current.lastFrameBytes = meta.bytes;
          onSendCodeFrameRef.current?.(packet);
        },
      });
    }

    await onAttachStream(processedStream);
  };

  useEffect(() => {
    if (!minimized && localVideoRef.current && localStreamRef.current) {
      if (localVideoRef.current.srcObject !== localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      localVideoRef.current.play().catch(() => {});
    }
  }, [minimized, camOff, screenSharing, layoutMode, swapPipFocus, pipCorner, localStreamVersion]);

  useEffect(() => {
    let cancelled = false;
    async function initMedia() {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setMediaNotice('Câmera/microfone indisponíveis neste navegador. Modo de chamada silenciosa ativo.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video:
            mode === 'video'
              ? {
                  facingMode,
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                  frameRate: { ideal: 30, max: 30 },
                }
              : false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        rawStreamRef.current = stream;
        await applyAndAttachVoiceEffect(stream, voiceEffect);
      } catch {
        setMediaNotice(
          'Permissão de câmera/microfone não concedida ou hardware ausente. Você segue conectado para ouvir outros participantes.'
        );
      }
    }
    initMedia();

    return () => {
      cancelled = true;
      effectCleanupRef.current();
      audioCodeEncoderRef.current?.stop();
      audioCodeEncoderRef.current = null;
      if (rawStreamRef.current) {
        rawStreamRef.current.getTracks().forEach((t) => t.stop());
        rawStreamRef.current = null;
      }
      localStreamRef.current = null;
      setLocalStreamVersion((v) => v + 1);
      onAttachStream(null).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (!rawStreamRef.current) return;
    applyAndAttachVoiceEffect(rawStreamRef.current, voiceEffect).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceEffect]);

  useEffect(() => {
    const stream = rawStreamRef.current;
    if (!stream || micMuted || stream.getAudioTracks().length === 0) {
      setLocalSpeaking(false);
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let ctx: AudioContext | null = null;
    let timerId: number | null = null;
    try {
      ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let holdUntil = 0;
      timerId = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) sum += data[i];
        const avg = sum / Math.max(1, data.length);
        const now = Date.now();
        if (avg > 14) {
          holdUntil = now + 450;
          setLocalSpeaking(true);
        } else if (now > holdUntil) {
          setLocalSpeaking(false);
        }
      }, 90);
    } catch {
      setLocalSpeaking(false);
    }
    return () => {
      if (timerId) window.clearInterval(timerId);
      if (ctx) {
        ctx.close().catch(() => {});
      }
    };
  }, [micMuted, screenSharing, mode]);

  useEffect(() => {
    if (showParticipantsSheet && sideSheetTab === 'chat') {
      callChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [callChatMessages.length, showParticipantsSheet, sideSheetTab]);

  useEffect(() => {
    if (!onCallStateChange) return;
    const state: RemoteCallMediaState = {
      micMuted,
      camOff,
      screenSharing,
      speaking: localSpeaking,
      handRaised,
    };
    const key = JSON.stringify(state);
    if (key === lastBroadcastStateRef.current) return;
    lastBroadcastStateRef.current = key;
    onCallStateChange(state);
  }, [micMuted, camOff, screenSharing, localSpeaking, handRaised, onCallStateChange]);

  const toggleMic = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    rawStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
  };

  const toggleCam = async () => {
    const nextOff = !camOff;
    setCamOff(nextOff);
    if (!nextOff && rawStreamRef.current && rawStreamRef.current.getVideoTracks().length === 0) {
      try {
        const videoStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        const track = videoStream.getVideoTracks()[0];
        if (track && rawStreamRef.current) {
          rawStreamRef.current.addTrack(track);
          await applyAndAttachVoiceEffect(rawStreamRef.current, voiceEffect);
        }
      } catch {
        setCamOff(true);
        setMediaNotice('Nenhuma câmera detectada neste dispositivo.');
      }
      return;
    }
    rawStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
  };

  const flipCamera = async () => {
    if (camOff || !navigator.mediaDevices?.getUserMedia) return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    try {
      const nextVid = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const newTrack = nextVid.getVideoTracks()[0];
      if (!newTrack) return;
      if (rawStreamRef.current) {
        rawStreamRef.current.getVideoTracks().forEach((t) => {
          t.stop();
          rawStreamRef.current?.removeTrack(t);
        });
        rawStreamRef.current.addTrack(newTrack);
        setFacingMode(nextFacing);
        await applyAndAttachVoiceEffect(rawStreamRef.current, voiceEffect);
      }
    } catch {
      setMediaNotice('Não foi possível alternar a câmera neste dispositivo.');
    }
  };

  const handleToggleQuality = () => {
    const next = qualityPreset === 'hd' ? 'fluid' : 'hd';
    setQualityPreset(next);
    onQualityPresetChange?.(next);
  };

  const cyclePipCorner = (e: React.MouseEvent) => {
    e.stopPropagation();
    const idx = PIP_CORNER_ORDER.indexOf(pipCorner);
    setPipCorner(PIP_CORNER_ORDER[(idx + 1) % PIP_CORNER_ORDER.length]);
  };

  const stopScreenShareAndRestoreCamera = async () => {
    setScreenSharing(false);
    const audioTracks = rawStreamRef.current?.getAudioTracks() ?? [];
    rawStreamRef.current?.getVideoTracks().forEach((t) => t.stop());

    if (mode === 'video' && navigator.mediaDevices?.getUserMedia) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        const camTrack = camStream.getVideoTracks()[0];
        if (camTrack) {
          const restored = new MediaStream([...audioTracks, camTrack]);
          rawStreamRef.current = restored;
          setCamOff(false);
          await applyAndAttachVoiceEffect(restored, voiceEffect);
          return;
        }
      } catch {
        // fallback below if camera cannot be re-acquired
      }
    }

    const audioOnly = new MediaStream(audioTracks);
    rawStreamRef.current = audioOnly;
    setCamOff(true);
    await applyAndAttachVoiceEffect(audioOnly, voiceEffect);
  };

  const toggleScreenShare = async () => {
    if (screenSharing) {
      await stopScreenShareAndRestoreCamera();
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      rawStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
      setScreenSharing(true);
      setCamOff(false);
      const combined = new MediaStream([
        ...(rawStreamRef.current?.getAudioTracks() ?? []),
        screenTrack,
      ]);
      rawStreamRef.current = combined;
      await applyAndAttachVoiceEffect(combined, voiceEffect);
      screenTrack.onended = () => {
        void stopScreenShareAndRestoreCamera();
      };
    } catch {
      setMediaNotice('Compartilhamento de tela cancelado ou indisponível.');
    }
  };

  const handleCopyRoomCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const hasLocalVideo = useMemo(
    () =>
      Boolean(
        !camOff && localStreamRef.current && localStreamRef.current.getVideoTracks().length > 0
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [camOff, localStreamVersion]
  );

  const renderLocalTile = (compact = false) => (
    <div
      className={`relative rounded-[26px] overflow-hidden bg-slate-950/90 border flex items-center justify-center transition-all duration-200 ${
        compact ? 'w-full h-full min-h-[112px]' : 'min-h-[240px] sm:min-h-[300px] h-full'
      } ${
        localSpeaking && !micMuted
          ? 'border-[#10b981]/90 ring-2 ring-[#10b981]/45 shadow-[0_0_28px_rgba(37,211,102,0.2)]'
          : 'border-white/20 shadow-2xl'
      }`}
    >
      {hasLocalVideo ? (
        <video
          ref={localVideoRef}
          autoPlay
          muted
          playsInline
          className={`w-full h-full object-cover ${
            facingMode === 'user' && !screenSharing ? 'scale-x-[-1]' : ''
          }`}
        />
      ) : (
        <div className={`flex flex-col items-center gap-2.5 text-center ${compact ? 'p-3' : 'p-6'}`}>
          <Avatar src={currentUser.avatarUrl} name={currentUser.name} size={compact ? 'md' : 'xl'} />
          {!compact && (
            <div>
              <p className="text-sm font-semibold text-white">{currentUser.name || 'Você'}</p>
              <p className="text-xs text-slate-300/80 mt-0.5">
                {micMuted ? 'Microfone silenciado' : 'Microfone ativo'}
              </p>
            </div>
          )}
        </div>
      )}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
        <span className="px-2.5 py-0.5 rounded-full bg-slate-950/60 backdrop-blur-xl border border-white/15 text-[11px] font-medium text-white truncate flex items-center gap-1.5">
          <VoiceWaveBars active={localSpeaking && !micMuted} />
          <span>Você{screenSharing ? ' · Tela' : ''}</span>
        </span>
        {micMuted && (
          <span className="w-7 h-7 rounded-full bg-slate-950/70 border border-white/15 text-rose-400 flex items-center justify-center shrink-0">
            <MicOff className="w-3.5 h-3.5" strokeWidth={1.8} />
          </span>
        )}
      </div>
    </div>
  );

  const waitingStage = (
    <div className="rounded-[28px] bg-white/[0.04] backdrop-blur-2xl border border-white/12 flex flex-col items-center justify-center p-8 text-center h-full min-h-[280px] shadow-[0_24px_60px_rgba(0,0,0,0.42)]">
      <div className="relative mb-6">
        <span className="absolute -inset-4 rounded-full border border-[#10b981]/45 animate-ping" />
        <span className="absolute -inset-2 rounded-full border border-white/20" />
        <span className="w-20 h-20 rounded-full bg-[#10b981]/20 backdrop-blur-xl border border-[#10b981]/45 flex items-center justify-center text-[#10b981] shadow-[0_0_40px_rgba(0,168,132,0.28)]">
          {mode === 'video' ? <Video className="w-8 h-8" strokeWidth={1.6} /> : <Volume2 className="w-8 h-8" strokeWidth={1.6} />}
        </span>
      </div>
      <p className="font-display text-lg sm:text-xl font-semibold text-white tracking-tight">
        {effectiveCallActive ? 'Aguardando vídeo do participante' : `Chamando ${groupName}`}
      </p>
      <p className="text-xs sm:text-sm text-slate-300/80 mt-2 max-w-sm leading-relaxed">
        {roomCode
          ? `Sala ${roomCode} pronta para conexão WebRTC direta. Compartilhe o código ou aguarde o participante atender.`
          : 'Aguardando o outro participante atender a chamada.'}
      </p>
    </div>
  );

  return (
    <>
      {/* Minimized floating Liquid Glass call capsule */}
      {minimized && (
        <div
          role="region"
          aria-label="Chamada em andamento minimizada"
          className="fixed bottom-20 sm:bottom-24 right-3 sm:right-5 left-3 sm:left-auto sm:w-96 z-50 rounded-full bg-slate-950/78 backdrop-blur-2xl text-white shadow-[0_18px_48px_rgba(0,0,0,0.48),0_1px_0_rgba(255,255,255,0.2)_inset] border border-white/20 px-3.5 py-2 flex items-center justify-between gap-2.5"
        >
          <button
            type="button"
            onClick={onRestore}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            <VoiceWaveBars active={effectiveCallActive && !micMuted} />
            {(!effectiveCallActive || micMuted) && (
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate">{groupName}</p>
              <p className="text-[11px] text-emerald-200/90 tabular-nums">
                {effectiveCallActive ? formatDuration(elapsedSec) : 'Chamando'} · Toque para expandir
              </p>
            </div>
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleMic}
              aria-label={micMuted ? 'Ativar microfone' : 'Silenciar microfone'}
              className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors border ${
                micMuted
                  ? 'bg-white text-slate-950 border-white'
                  : 'bg-white/12 hover:bg-white/22 text-white border-white/15'
              }`}
            >
              {micMuted ? <MicOff className="w-4 h-4" strokeWidth={1.8} /> : <Mic className="w-4 h-4" strokeWidth={1.8} />}
            </button>
            <button
              type="button"
              onClick={onRestore}
              aria-label="Expandir chamada"
              className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/22 border border-white/15 flex items-center justify-center cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Encerrar chamada"
              className="w-9 h-9 rounded-full bg-rose-600 hover:bg-rose-700 border border-rose-300/30 flex items-center justify-center cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" strokeWidth={1.8} />
            </button>
          </div>
        </div>
      )}

      {/* Fullscreen WebRTC Stage (GetStream Compose architecture + Liquid Glass HUD) */}
      <div
        role="dialog"
        aria-label="Chamada em tempo real"
        aria-hidden={minimized}
        onClick={() => {
          setAudioUnlockTick((t) => t + 1);
          audioCodeEncoderRef.current?.resume();
          audioCodePlayerRef.current?.unlock();
        }}
        className={
          minimized
            ? 'fixed w-0 h-0 overflow-hidden opacity-0 pointer-events-none'
            : 'fixed inset-0 z-50 text-white flex flex-col justify-between p-3 sm:p-5 bg-[radial-gradient(circle_at_15%_10%,rgba(0,168,132,0.22),transparent_42%),radial-gradient(circle_at_88%_14%,rgba(56,189,248,0.16),transparent_40%),linear-gradient(180deg,#091218_0%,#070c11_100%)]'
        }
      >
        {/* Floating Live Emoji Reactions */}
        {callReactions.length > 0 && (
          <div className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center gap-3 px-4 overflow-hidden">
            {callReactions.slice(-6).map((r) => (
              <div
                key={r.id}
                className="flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-full bg-slate-950/65 backdrop-blur-xl border border-white/20 shadow-2xl animate-bounce"
              >
                <span className="text-2xl leading-none">{r.emoji}</span>
                <span className="text-[10px] font-medium text-white/90 max-w-[90px] truncate">
                  {r.userName}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Floating Liquid Glass Top Header */}
        <header className="relative z-20 mx-auto w-full max-w-6xl rounded-[26px] bg-slate-950/55 backdrop-blur-2xl border border-white/15 shadow-[0_12px_36px_rgba(0,0,0,0.34),0_1px_0_rgba(255,255,255,0.16)_inset] px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="min-w-0 flex items-center justify-between gap-2 sm:flex-1">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm sm:text-base font-semibold tracking-tight truncate">
                  {groupName}
                </h2>
                <Lock className="w-3.5 h-3.5 text-emerald-300 shrink-0" strokeWidth={1.75} />
              </div>
              <p className="text-[11px] sm:text-xs text-slate-300/85 font-mono tabular-nums mt-0.5 truncate">
                {mode === 'video' ? 'Vídeo' : 'Voz'} ·{' '}
                {effectiveCallActive ? formatDuration(elapsedSec) : 'Chamando...'} ·{' '}
                {Math.max(1, peers.length)} na sala
                {callStats ? ` · ${callStats.qualityLabel} ${callStats.rttMs}ms` : ''}
              </p>
            </div>
            {onMinimize && (
              <button
                type="button"
                onClick={onMinimize}
                aria-label="Minimizar chamada"
                title="Minimizar para continuar navegando"
                className="sm:hidden h-9 w-9 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-1.5 overflow-x-auto scrollbar-none shrink-0">
            {roomCode && (
              <button
                type="button"
                onClick={handleCopyRoomCode}
                title="Copiar código da chamada"
                className="min-h-[38px] px-2.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-mono flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.8} />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-200" strokeWidth={1.7} />
                )}
                <span className="hidden sm:inline">{copiedCode ? 'Copiado' : roomCode}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLayoutMode((m) => (m === 'pip' ? 'grid' : 'pip'))}
              title={layoutMode === 'pip' ? 'Mudar para Grade' : 'Mudar para PiP'}
              className="min-h-[38px] px-2.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {layoutMode === 'pip' ? (
                <>
                  <LayoutGrid className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.75} />
                  <span className="hidden sm:inline">Grade</span>
                </>
              ) : (
                <>
                  <PictureInPicture2 className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.75} />
                  <span className="hidden sm:inline">PiP</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setTransportMode((m) => (m === 'auto' ? 'code' : m === 'code' ? 'p2p' : 'auto'))
              }
              title="Alternar modo de transmissão: Auto (Híbrido), Código ao vivo ou WebRTC P2P"
              aria-label={`Modo de transmissão: ${transportMode === 'auto' ? 'Auto' : transportMode === 'code' ? 'Código' : 'P2P'}`}
              className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                transportMode === 'code'
                  ? 'bg-[#10b981]/85 border-emerald-300/45 text-white'
                  : 'bg-white/10 hover:bg-white/18 border-white/15 text-emerald-200'
              }`}
            >
              <Radio className="w-3.5 h-3.5" strokeWidth={1.8} />
              <span>
                {transportMode === 'auto'
                  ? 'Auto'
                  : transportMode === 'code'
                  ? 'Código'
                  : 'P2P'}
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowCodeInspector(true);
              }}
              title="Ver pacotes PAPPO-LIVE-V1 em tempo real"
              aria-label="Inspecionar código da chamada"
              className="min-h-[38px] w-[38px] rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-mono flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Code2 className="w-3.5 h-3.5 text-sky-300" strokeWidth={1.85} />
            </button>

            <button
              type="button"
              onClick={handleToggleQuality}
              title="Alternar qualidade de transmissão"
              className="min-h-[38px] px-2.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {qualityPreset === 'hd' ? 'HD' : 'Fluido'}
            </button>

            {onReconnect && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setReconnecting(true);
                  onReconnect();
                  setAudioUnlockTick((t) => t + 1);
                  window.setTimeout(() => setReconnecting(false), 1600);
                }}
                aria-label="Reconectar áudio e vídeo"
                title="Reconectar chamada"
                className="min-h-[38px] w-[38px] rounded-full bg-white/10 hover:bg-white/18 border border-white/15 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-emerald-300 ${reconnecting ? 'animate-spin' : ''}`} strokeWidth={1.8} />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowEffectsMenu(false);
                setShowReactionsMenu(false);
                if (showParticipantsSheet && sideSheetTab === 'chat') {
                  setShowParticipantsSheet(false);
                } else {
                  setSideSheetTab('chat');
                  setShowParticipantsSheet(true);
                }
              }}
              aria-label="Abrir chat da chamada"
              className={`relative min-h-[38px] px-2.5 rounded-full border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showParticipantsSheet && sideSheetTab === 'chat'
                  ? 'bg-[#10b981]/80 border-emerald-300/40 text-white'
                  : 'bg-white/10 hover:bg-white/18 border-white/15 text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" strokeWidth={1.75} />
              {callChatMessages.length > 0 && (
                <span className="tabular-nums text-[11px]">{callChatMessages.length}</span>
              )}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowEffectsMenu(false);
                setShowReactionsMenu(false);
                if (showParticipantsSheet && sideSheetTab === 'participants') {
                  setShowParticipantsSheet(false);
                } else {
                  setSideSheetTab('participants');
                  setShowParticipantsSheet(true);
                }
              }}
              aria-label="Participantes e conexão"
              className={`min-h-[38px] px-2.5 rounded-full border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showParticipantsSheet && sideSheetTab === 'participants'
                  ? 'bg-[#10b981]/80 border-emerald-300/40 text-white'
                  : 'bg-white/10 hover:bg-white/18 border-white/15 text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span className="tabular-nums">{Math.max(1, peers.length)}</span>
            </button>

            {onMinimize && (
              <button
                type="button"
                onClick={onMinimize}
                aria-label="Minimizar chamada"
                title="Minimizar para continuar navegando"
                className="hidden sm:flex min-h-[38px] w-[38px] md:w-auto md:px-3 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-medium items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span className="hidden md:inline">Minimizar</span>
              </button>
            )}
          </div>
        </header>

        {mediaNotice && (
          <div className="mx-auto mt-2.5 max-w-xl px-4 py-2 rounded-2xl bg-slate-950/65 backdrop-blur-xl border border-amber-300/25 text-xs text-slate-100 text-center">
            {mediaNotice}
          </div>
        )}

        {/* Adaptive Main Video Stage */}
        <div className="relative flex-1 my-3 sm:my-4 max-w-6xl w-full mx-auto min-h-0 flex gap-3">
          <div className="relative flex-1 min-w-0 h-full">
            {layoutMode === 'pip' && remotePeers.length <= 1 ? (
              <>
                <div className="w-full h-full">
                  {swapPipFocus ? (
                    renderLocalTile(false)
                  ) : activeSpeakerPeer ? (
                    <RemoteVideoTile
                      peerId={activeSpeakerPeer.peerId}
                      stream={remoteStreams[activeSpeakerPeer.peerId]}
                      name={activeSpeakerPeer.name}
                      avatarUrl={activeSpeakerPeer.avatarUrl}
                      isVideoCall={mode === 'video'}
                      mediaState={remoteCallStates[activeSpeakerPeer.peerId]}
                      volume={peerVolumes[activeSpeakerPeer.peerId] ?? 1}
                      mutedForMe={Boolean(mutedForMePeers[activeSpeakerPeer.peerId])}
                      audioUnlockTick={audioUnlockTick}
                      transportMode={transportMode}
                      hasCodeVideoFrame={Boolean(codeVideoPeers[activeSpeakerPeer.peerId])}
                      hasCodeAudio={Boolean(codeAudioPeers[activeSpeakerPeer.peerId])}
                      codeSpeaking={Boolean(codeSpeakingPeers[activeSpeakerPeer.peerId])}
                      registerCodeCanvas={registerCodeCanvas}
                    />
                  ) : (
                    waitingStage
                  )}
                </div>

                {/* Repositionable Floating PiP Preview */}
                <div
                  className={`absolute ${PIP_CORNER_CLASS[pipCorner]} w-32 sm:w-48 md:w-52 aspect-[3/4] sm:aspect-video z-10 group`}
                >
                  <button
                    type="button"
                    onClick={() => setSwapPipFocus((s) => !s)}
                    title="Toque para alternar vídeo principal e miniatura"
                    className="w-full h-full rounded-[22px] overflow-hidden cursor-pointer hover:scale-[1.02] transition-transform block shadow-[0_18px_40px_rgba(0,0,0,0.48)]"
                  >
                    {swapPipFocus ? (
                      activeSpeakerPeer ? (
                        <RemoteVideoTile
                          peerId={activeSpeakerPeer.peerId}
                          stream={remoteStreams[activeSpeakerPeer.peerId]}
                          name={activeSpeakerPeer.name}
                          avatarUrl={activeSpeakerPeer.avatarUrl}
                          isVideoCall={mode === 'video'}
                          mediaState={remoteCallStates[activeSpeakerPeer.peerId]}
                          compact
                          volume={peerVolumes[activeSpeakerPeer.peerId] ?? 1}
                          mutedForMe={Boolean(mutedForMePeers[activeSpeakerPeer.peerId])}
                          audioUnlockTick={audioUnlockTick}
                          transportMode={transportMode}
                          hasCodeVideoFrame={Boolean(codeVideoPeers[activeSpeakerPeer.peerId])}
                          hasCodeAudio={Boolean(codeAudioPeers[activeSpeakerPeer.peerId])}
                          codeSpeaking={Boolean(codeSpeakingPeers[activeSpeakerPeer.peerId])}
                          registerCodeCanvas={registerCodeCanvas}
                        />
                      ) : (
                        <div className="w-full h-full bg-slate-900/90 border border-white/15 rounded-[22px] flex items-center justify-center p-2 text-[11px] text-slate-300">
                          Chamando...
                        </div>
                      )
                    ) : (
                      renderLocalTile(true)
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={cyclePipCorner}
                    aria-label="Mover miniatura para outro canto"
                    title="Mover miniatura"
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-slate-950/65 backdrop-blur-md border border-white/20 text-white flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <Move className="w-3.5 h-3.5" strokeWidth={1.8} />
                  </button>
                </div>
              </>
            ) : (
              <div
                className={`w-full h-full grid gap-3 sm:gap-4 items-stretch overflow-y-auto scrollbar-thin ${
                  remotePeers.length >= 3
                    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                    : 'grid-cols-1 md:grid-cols-2'
                }`}
              >
                {renderLocalTile(false)}
                {remotePeers.length > 0
                  ? remotePeers.map((peer) => (
                      <RemoteVideoTile
                        key={peer.peerId}
                        peerId={peer.peerId}
                        stream={remoteStreams[peer.peerId]}
                        name={peer.name}
                        avatarUrl={peer.avatarUrl}
                        isVideoCall={mode === 'video'}
                        mediaState={remoteCallStates[peer.peerId]}
                        volume={peerVolumes[peer.peerId] ?? 1}
                        mutedForMe={Boolean(mutedForMePeers[peer.peerId])}
                        audioUnlockTick={audioUnlockTick}
                        transportMode={transportMode}
                        hasCodeVideoFrame={Boolean(codeVideoPeers[peer.peerId])}
                        hasCodeAudio={Boolean(codeAudioPeers[peer.peerId])}
                        codeSpeaking={Boolean(codeSpeakingPeers[peer.peerId])}
                        registerCodeCanvas={registerCodeCanvas}
                      />
                    ))
                  : waitingStage}
              </div>
            )}
          </div>

          {/* Slide-in Liquid Glass Participants / Audio Mixer & Live Call Chat Sheet */}
          {showParticipantsSheet && (
            <aside
              onClick={(e) => e.stopPropagation()}
              className="fixed inset-x-3 bottom-24 top-20 z-30 md:static md:inset-auto md:flex flex-col md:w-80 rounded-[26px] bg-slate-950/88 md:bg-slate-950/65 backdrop-blur-2xl border border-white/15 p-4 shadow-2xl shrink-0 flex"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white/10 text-xs">
                  <button
                    type="button"
                    onClick={() => setSideSheetTab('participants')}
                    className={`px-3 py-1 rounded-full font-semibold cursor-pointer transition-colors ${
                      sideSheetTab === 'participants'
                        ? 'bg-[#10b981] text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Sala ({Math.max(1, peers.length)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSideSheetTab('chat')}
                    className={`px-3 py-1 rounded-full font-semibold cursor-pointer transition-colors ${
                      sideSheetTab === 'chat'
                        ? 'bg-[#10b981] text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Chat ({callChatMessages.length})
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowParticipantsSheet(false)}
                  aria-label="Fechar painel"
                  className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.8} />
                </button>
              </div>

              {sideSheetTab === 'participants' ? (
                <>
                  <div className="flex-1 overflow-y-auto scrollbar-thin py-3 space-y-3">
                    <div className="flex items-center justify-between gap-2.5 py-1">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={currentUser.avatarUrl} name={currentUser.name} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{currentUser.name || 'Você'} (Você)</p>
                          <p className="text-[11px] text-slate-400">
                            {handRaised ? 'Mão levantada · ' : ''}{camOff ? 'Só áudio' : 'Vídeo ativo'}
                          </p>
                        </div>
                      </div>
                      {micMuted ? (
                        <MicOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      ) : (
                        <Mic className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      )}
                    </div>

                    {remotePeers.map((peer) => {
                      const st = remoteCallStates[peer.peerId];
                      const vol = peerVolumes[peer.peerId] ?? 1;
                      const isLocallyMuted = Boolean(mutedForMePeers[peer.peerId]);
                      return (
                        <div key={peer.peerId} className="space-y-1.5 rounded-2xl bg-white/[0.05] border border-white/10 p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Avatar src={peer.avatarUrl} name={peer.name} size="sm" />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate flex items-center gap-1">
                                  <span className="truncate">{peer.name}</span>
                                  {st?.handRaised && <span aria-label="Mão levantada">✋</span>}
                                </p>
                                <p className="text-[10px] text-slate-400">
                                  {st?.screenSharing ? 'Compartilhando tela' : st?.camOff ? 'Só áudio' : 'Conectado'}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setMutedForMePeers((prev) => ({
                                  ...prev,
                                  [peer.peerId]: !prev[peer.peerId],
                                }))
                              }
                              aria-label={isLocallyMuted ? `Ativar áudio de ${peer.name}` : `Silenciar ${peer.name} para mim`}
                              className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer border ${
                                isLocallyMuted
                                  ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                                  : 'bg-white/10 border-white/15 text-emerald-300'
                              }`}
                            >
                              {isLocallyMuted ? (
                                <VolumeX className="w-3.5 h-3.5" />
                              ) : (
                                <Volume2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={isLocallyMuted ? 0 : Math.round(vol * 100)}
                              aria-label={`Volume de ${peer.name}`}
                              onChange={(e) => {
                                const v = Number(e.target.value) / 100;
                                setPeerVolumes((prev) => ({ ...prev, [peer.peerId]: v }));
                                if (v > 0 && isLocallyMuted) {
                                  setMutedForMePeers((prev) => ({ ...prev, [peer.peerId]: false }));
                                }
                              }}
                              className="flex-1"
                            />
                            <span className="text-[10px] font-mono tabular-nums text-slate-300 w-8 text-right">
                              {isLocallyMuted ? '0%' : `${Math.round(vol * 100)}%`}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-3 border-t border-white/10 space-y-1.5 text-[11px] text-slate-300">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-400">
                        <Activity className="w-3.5 h-3.5 text-emerald-300" />
                        Qualidade da rede
                      </span>
                      <span className="font-mono tabular-nums text-emerald-300">
                        {callStats ? `${callStats.qualityLabel} · ${callStats.rttMs}ms` : 'Estável'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Áudio Opus</span>
                      <span className="font-mono text-emerald-200">Baixa latência (FEC)</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Vídeo</span>
                      <span className="font-mono">{qualityPreset === 'hd' ? 'HD 720p' : 'Fluido 480p'}</span>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col pt-3">
                  <div className="flex-1 overflow-y-auto scrollbar-thin space-y-2 pr-1">
                    {callChatMessages.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-8">
                        Envie uma mensagem rápida ou link durante a chamada.
                      </p>
                    ) : (
                      callChatMessages.map((msg) => {
                        const mine = msg.userId === currentUser.id;
                        return (
                          <div
                            key={msg.id}
                            className={`rounded-2xl px-3 py-2 text-xs ${
                              mine
                                ? 'bg-[#10b981]/35 border border-emerald-300/25 ml-6'
                                : 'bg-white/10 border border-white/10 mr-6'
                            }`}
                          >
                            <p className="text-[10px] font-semibold text-emerald-200 mb-0.5">
                              {mine ? 'Você' : msg.userName}
                            </p>
                            <p className="text-white/95 break-words select-text">{msg.text}</p>
                          </div>
                        );
                      })
                    )}
                    <div ref={callChatEndRef} />
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = callChatInput.trim();
                      if (!clean || !onSendCallChat) return;
                      onSendCallChat(clean);
                      setCallChatInput('');
                    }}
                    className="pt-2.5 mt-2 border-t border-white/10 flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={callChatInput}
                      onChange={(e) => setCallChatInput(e.target.value)}
                      placeholder="Mensagem rápida..."
                      aria-label="Mensagem rápida na chamada"
                      className="flex-1 h-9 px-3.5 rounded-full bg-white/10 border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#10b981]"
                    />
                    <button
                      type="submit"
                      aria-label="Enviar mensagem na chamada"
                      className="w-9 h-9 rounded-full bg-[#10b981] hover:bg-[#059669] text-white flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              )}
            </aside>
          )}
        </div>

        {/* Centered Floating Liquid Glass Control Dock (GetStream Compose style) */}
        <div className="relative z-20 flex justify-center pb-safe">
          {showReactionsMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-[calc(100%+12px)] left-1/2 -translate-x-1/2 max-w-[calc(100vw-24px)] overflow-x-auto flex items-center gap-1 px-2.5 py-2 rounded-full bg-[#070d18] border border-white/22 shadow-[0_18px_48px_rgba(0,0,0,0.65)] z-40"
            >
              {ALLOWED_CALL_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSendReaction?.(emoji);
                    setShowReactionsMenu(false);
                  }}
                  className="w-9 h-9 rounded-full hover:bg-white/15 text-xl flex items-center justify-center transition-transform hover:scale-125 cursor-pointer shrink-0"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {showEffectsMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-[calc(100%+12px)] left-1/2 -translate-x-1/2 w-[min(92vw,16.5rem)] sm:w-60 rounded-2xl bg-[#070d18] border border-white/22 p-2 shadow-[0_18px_48px_rgba(0,0,0,0.65)] z-40 max-h-60 sm:max-h-72 overflow-y-auto scrollbar-thin"
            >
              {VOICE_EFFECTS.map((ef) => (
                <button
                  key={ef.id}
                  type="button"
                  onClick={() => {
                    setVoiceEffect(ef.id);
                    setShowEffectsMenu(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs transition-colors flex items-center justify-between cursor-pointer ${
                    voiceEffect === ef.id
                      ? 'bg-[#10b981] text-white'
                      : 'text-slate-100 hover:bg-white/12'
                  }`}
                >
                  <span className="font-medium">{ef.label}</span>
                  <span className="text-[11px] opacity-80">{ef.desc.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          )}

          <div className="relative grid grid-cols-4 sm:flex sm:flex-wrap items-center justify-items-center justify-center gap-2 sm:gap-2.5 px-3.5 sm:px-4 py-2.5 rounded-[28px] bg-slate-950/60 backdrop-blur-2xl border border-white/18 shadow-[0_18px_48px_rgba(0,0,0,0.48),0_1px_0_rgba(255,255,255,0.2)_inset]">
            <button
              type="button"
              onClick={toggleMic}
              aria-label={micMuted ? 'Ativar microfone' : 'Silenciar microfone'}
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-all cursor-pointer border active:scale-95 ${
                micMuted
                  ? 'bg-white text-slate-950 border-white shadow-lg'
                  : 'bg-white/12 hover:bg-white/22 text-white border-white/15'
              }`}
            >
              {micMuted ? <MicOff className="w-5 h-5" strokeWidth={1.8} /> : <Mic className="w-5 h-5" strokeWidth={1.8} />}
            </button>

            <button
              type="button"
              onClick={toggleCam}
              aria-label={camOff ? 'Ligar câmera' : 'Desligar câmera'}
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-all cursor-pointer border active:scale-95 ${
                camOff
                  ? 'bg-white text-slate-950 border-white shadow-lg'
                  : 'bg-white/12 hover:bg-white/22 text-white border-white/15'
              }`}
            >
              {camOff ? <VideoOff className="w-5 h-5" strokeWidth={1.8} /> : <Video className="w-5 h-5" strokeWidth={1.8} />}
            </button>

            {!camOff && (
              <button
                type="button"
                onClick={flipCamera}
                aria-label="Alternar câmera frontal ou traseira"
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/12 hover:bg-white/22 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer active:scale-95"
              >
                <SwitchCamera className="w-5 h-5" strokeWidth={1.8} />
              </button>
            )}

            <button
              type="button"
              onClick={toggleScreenShare}
              aria-label="Compartilhar tela"
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-all cursor-pointer border active:scale-95 ${
                screenSharing
                  ? 'bg-[#10b981] border-emerald-300/50 text-white shadow-[0_0_24px_rgba(0,168,132,0.45)]'
                  : 'bg-white/12 hover:bg-white/22 border-white/15 text-white'
              }`}
            >
              <MonitorUp className="w-5 h-5" strokeWidth={1.8} />
            </button>

            <button
              type="button"
              onClick={() => setHandRaised((h) => !h)}
              aria-label={handRaised ? 'Abaixar mão' : 'Levantar mão'}
              title={handRaised ? 'Abaixar mão' : 'Levantar mão'}
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-all cursor-pointer border active:scale-95 ${
                handRaised
                  ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-lg'
                  : 'bg-white/12 hover:bg-white/22 text-white border-white/15'
              }`}
            >
              <Hand className="w-5 h-5" strokeWidth={1.8} />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowEffectsMenu(false);
                  setShowReactionsMenu((v) => !v);
                }}
                aria-label="Reações ao vivo"
                title="Reações ao vivo"
                className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-all cursor-pointer border active:scale-95 ${
                  showReactionsMenu
                    ? 'bg-[#10b981]/85 border-emerald-300/40 text-white'
                    : 'bg-white/12 hover:bg-white/22 border-white/15 text-white'
                }`}
              >
                <Smile className="w-5 h-5" strokeWidth={1.8} />
              </button>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowReactionsMenu(false);
                  setShowEffectsMenu((v) => !v);
                }}
                aria-label="Efeitos de voz"
                title="Efeitos de voz"
                className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-all cursor-pointer border active:scale-95 ${
                  voiceEffect !== 'normal' || showEffectsMenu
                    ? 'bg-[#10b981]/85 border-emerald-300/40 text-white'
                    : 'bg-white/12 hover:bg-white/22 border-white/15 text-white'
                }`}
              >
                <Wand2 className="w-5 h-5" strokeWidth={1.8} />
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Encerrar chamada"
              className="px-4 sm:px-6 h-11 sm:h-12 rounded-full bg-rose-600 hover:bg-rose-700 border border-rose-300/35 text-white font-semibold text-sm flex items-center gap-2 transition-all cursor-pointer shadow-[0_8px_28px_rgba(225,29,72,0.45)] active:scale-95"
            >
              <PhoneOff className="w-5 h-5" strokeWidth={1.9} />
              <span className="hidden sm:inline">Encerrar</span>
            </button>
          </div>
        </div>
      </div>

      {/* Live PAPPO-LIVE-V1 Code Inspector Modal */}
      {showCodeInspector && (
        <div
          role="dialog"
          aria-label="Código em tempo real da chamada"
          className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowCodeInspector(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-[28px] bg-[#0d1419]/95 border border-white/18 text-white shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Code2 className="w-4 h-4 text-emerald-300" />
                  <span>Chamada em código ao vivo</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Protocolo PAPPO-LIVE-V1 · vídeo e voz PCM16 em texto com checksum
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar inspetor de código"
                onClick={() => setShowCodeInspector(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-2.5">
                <p className="text-[10px] text-slate-400">Vídeo env.</p>
                <p className="text-sm font-mono font-bold tabular-nums text-emerald-300">
                  {liveMetricsSnapshot.sentVideoFrames}
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-2.5">
                <p className="text-[10px] text-slate-400">Voz env.</p>
                <p className="text-sm font-mono font-bold tabular-nums text-sky-300">
                  {liveMetricsSnapshot.sentAudioFrames}
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-2.5">
                <p className="text-[10px] text-slate-400">Vídeo rec.</p>
                <p className="text-sm font-mono font-bold tabular-nums">
                  {liveMetricsSnapshot.receivedVideoFrames}
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-2.5">
                <p className="text-[10px] text-slate-400">FPS / Lat.</p>
                <p className="text-sm font-mono font-bold tabular-nums">
                  {liveMetricsSnapshot.fpsEstimate} /{' '}
                  {liveMetricsSnapshot.audioLatencyMs !== null
                    ? `${liveMetricsSnapshot.audioLatencyMs}ms`
                    : '--'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-300">
                Modo de transmissão
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'auto', label: 'Auto Híbrido' },
                    { id: 'code', label: 'Só Código' },
                    { id: 'p2p', label: 'WebRTC P2P' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTransportMode(opt.id)}
                    className={`h-9 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      transportMode === opt.id
                        ? 'bg-[#10b981] border-emerald-300/45 text-white'
                        : 'bg-white/[0.06] border-white/10 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-300">
                Último pacote enviado / recebido
              </p>
              <pre className="rounded-2xl bg-black/50 border border-white/10 p-3 text-[10.5px] font-mono text-emerald-200 whitespace-pre-wrap break-all max-h-36 overflow-y-auto scrollbar-thin">
                {formatLivePacketSnippet(
                  liveMetricsSnapshot.lastSentSample ||
                    liveMetricsSnapshot.lastReceivedSample ||
                    'Aguardando quadros de voz ou vídeo para codificar...',
                  380
                )}
              </pre>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  const raw =
                    liveMetricsSnapshot.lastSentSample ||
                    liveMetricsSnapshot.lastReceivedSample;
                  if (!raw) return;
                  try {
                    await navigator.clipboard.writeText(raw);
                    setCodeInspectorCopied(true);
                    window.setTimeout(() => setCodeInspectorCopied(false), 1600);
                  } catch {
                    // ignore clipboard block
                  }
                }}
                className="h-9 px-4 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {codeInspectorCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar pacote</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowCodeInspector(false)}
                className="h-9 px-4 rounded-full bg-[#10b981] hover:bg-[#059669] text-white text-xs font-semibold cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

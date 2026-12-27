import type {
  ChatMessage,
  GroupConfig,
  NeuralCallQualityStats,
  NotificationItem,
  PeerNode,
  RemoteCallMediaState,
  UserProfile,
} from '../types/app';
import {
  computeConnectionScore,
  extractRoomCodeFromEvent,
  recordSeenEventId,
} from '../utils/meshProtocol';
import {
  isPolitePeer,
  optimizeOpusSdp,
  sanitizeCallChatMessage,
  sanitizeCallReaction,
  type CallChatMessage,
  type CallReactionEvent,
} from '../utils/callSignaling';
import {
  extractIpFromCandidate,
  isSameWifiSubnet,
  selectBestRoute,
  type NetworkDiagnostics,
  type ParsedIceCandidateInfo,
  type PeerRouteSnapshot,
} from '../utils/routeOptimizer';
import {
  splitCodeIntoChunks,
  DEFAULT_CODE_CHUNK_SIZE,
  type FileCodeChunk,
} from '../utils/fileCodeEngine';
import { compactChatEventForWire } from '../utils/fastWire';

export interface IncomingFileCodeChunk extends FileCodeChunk {
  roomCode?: string;
  messageId: string;
  attachmentId: string;
  fromPeerId: string;
}

export type MeshEventPayload =
  | { kind: 'chat:message'; message: unknown }
  | { kind: 'chat:edit'; roomCode: string; messageId: string; newText: string; editedAt: number }
  | {
      kind: 'chat:code-update';
      roomCode: string;
      messageId: string;
      newCode: string;
      language: string;
      title?: string;
      editedAt: number;
    }
  | { kind: 'chat:delete'; roomCode: string; messageId: string }
  | { kind: 'chat:reaction'; roomCode?: string; messageId: string; emoji: string; userId: string }
  | { kind: 'chat:pin'; roomCode?: string; messageId: string; pinned: boolean }
  | { kind: 'chat:once-opened'; roomCode: string; messageId: string; userId: string }
  | { kind: 'chat:poll-vote'; roomCode?: string; messageId: string; optionId: string; userId: string }
  | { kind: 'chat:checklist-toggle'; roomCode: string; messageId: string; itemId: string; userId: string }
  | {
      kind: 'chat:event-rsvp';
      roomCode: string;
      messageId: string;
      status: 'going' | 'maybe' | 'declined';
      userId: string;
    }
  | {
      kind: 'chat:mood-vote';
      roomCode: string;
      messageId: string;
      optionId: string;
      userId: string;
    }
  | {
      kind: 'chat:game-move';
      roomCode: string;
      messageId: string;
      action: 'move' | 'join-team' | 'rematch';
      userId: string;
      userName?: string;
      cellIndex?: number;
      column?: number;
      rpsPick?: 'rock' | 'paper' | 'scissors';
      side?: 'alfa' | 'omega';
      now?: number;
    }
  | { kind: 'chat:delivery'; roomCode: string; messageIds: string[]; userId: string }
  | { kind: 'chat:read'; roomCode: string; messageIds: string[]; userId: string }
  | { kind: 'group:config'; config: unknown }
  | { kind: 'social:post'; post: unknown }
  | { kind: 'social:post-edit'; postId: string; patch: Record<string, unknown>; editedAt: number }
  | { kind: 'social:post-delete'; postId: string }
  | { kind: 'social:post-like'; postId: string; userId: string; likedBy?: string[] }
  | { kind: 'social:repost'; postId: string; userId: string; repostedBy?: string[] }
  | { kind: 'social:post-comment'; postId: string; comment: unknown }
  | { kind: 'social:comment-like'; postId: string; commentId: string; userId: string }
  | { kind: 'social:comment-delete'; postId: string; commentId: string }
  | { kind: 'social:comment-pin'; postId: string; pinnedCommentIds: string[] }
  | { kind: 'social:post-settings'; postId: string; commentsDisabled: boolean }
  | { kind: 'social:story'; story: unknown }
  | { kind: 'social:story-delete'; storyId: string }
  | { kind: 'social:follow-request'; relation: unknown }
  | { kind: 'social:follow-respond'; fromUserId: string; toUserId: string; status: 'accepted' | 'rejected' }
  | { kind: 'social:notification'; notification: NotificationItem }
  | { kind: 'profile:update'; profile: UserProfile }
  | { kind: 'profile:thought'; userId: string; thoughtBubble: UserProfile['thoughtBubble'] };

export interface RealtimeCallbacks {
  onPeersChange: (peers: PeerNode[], hostPeerId: string | null) => void;
  onGlobalMeshChange?: (peers: PeerNode[], hostPeerId: string | null) => void;
  onGlobalHostMigrated?: (info: {
    previousHostName: string;
    newHostPeerId: string | null;
    newHostName: string;
    peers: PeerNode[];
  }) => void;
  onDirectoryProfiles?: (profiles: UserProfile[]) => void;
  onChatSync?: (payload: {
    groups: Record<string, GroupConfig>;
    messagesByRoom: Record<string, ChatMessage[]>;
    deletedMessageIdsByRoom?: Record<string, string[]>;
    roomVersions?: Record<string, number>;
    profiles?: UserProfile[];
  }) => void;
  onHostMigrated: (info: {
    previousHostName: string;
    newHostPeerId: string | null;
    newHostName: string;
    peers: PeerNode[];
  }) => void;
  onMeshEvent: (
    event: MeshEventPayload,
    fromPeerId: string,
    roomGroup?: GroupConfig,
    roomVersion?: number
  ) => void;
  onSyncRequested: (requesterPeerId: string) => void;
  onSyncSnapshot: (payload: unknown) => void;
  onTyping: (userId: string, userName: string, isTyping: boolean, roomCode?: string) => void;
  onCallInvite: (data: {
    callId: string;
    mode: 'audio' | 'video';
    callerId: string;
    callerName: string;
    callerAvatar: string;
    callerPeerId?: string;
    roomCode?: string;
    groupName?: string;
  }) => void;
  onCallAccept?: (data: { callId: string; peerId: string; userId?: string; userName: string; roomCode?: string }) => void;
  onCallReject?: (data: { callId: string; peerId: string; userId?: string; userName: string; roomCode?: string }) => void;
  onCallState?: (data: { callId: string; peerId: string; roomCode?: string; state: RemoteCallMediaState }) => void;
  onCallReaction?: (reaction: CallReactionEvent) => void;
  onCallChat?: (message: CallChatMessage) => void;
  onCallEnd: (data: { callId: string; endedBy: string; userId?: string; peerId?: string; roomCode?: string }) => void;
  onRemoteStream: (peerId: string, stream: MediaStream) => void;
  onPeerStreamRemoved: (peerId: string) => void;
  onConnectionStatus: (status: 'connecting' | 'connected' | 'reconnecting') => void;
  onConnected?: () => void;
  onCallStats?: (stats: NeuralCallQualityStats) => void;
  onFileCodeChunk?: (chunk: IncomingFileCodeChunk) => void;
  onCallCodeFrame?: (data: {
    callId: string;
    roomCode?: string;
    fromPeerId: string;
    userId?: string;
    packet: string;
  }) => void;
}

function buildRtcConfiguration(): RTCConfiguration {
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ];
  const turnUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_TURN_URL;
  const turnUser = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_TURN_USER;
  const turnCredential = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_TURN_CREDENTIAL;
  if (turnUrl) {
    iceServers.push({
      urls: turnUrl,
      ...(turnUser ? { username: turnUser } : {}),
      ...(turnCredential ? { credential: turnCredential } : {}),
    });
  }
  return {
    iceServers,
    iceCandidatePoolSize: 4,
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
  };
}

const RTC_CONFIG: RTCConfiguration = buildRtcConfiguration();

export function detectDeviceLabel(): string {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS Web';
  if (/Android/i.test(ua)) return 'Android Web';
  if (/Mac/i.test(ua)) return 'Mac Desktop';
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Linux/i.test(ua)) return 'Linux PC';
  return 'Navegador Web';
}

export function detectNetworkType(): string {
  const nav = navigator as unknown as {
    connection?: { type?: string; effectiveType?: string };
  };
  const net = nav.connection?.type || nav.connection?.effectiveType || '';
  return net || 'wifi';
}

export class RealtimeMeshClient {
  private ws: WebSocket | null = null;
  private peerId: string;
  private roomCode: string | null = null;
  private currentUser: UserProfile | null = null;
  private authToken: string | null = null;
  private callbacks: RealtimeCallbacks;
  private rtcPeers = new Map<string, RTCPeerConnection>();
  private dataChannels = new Map<string, RTCDataChannel>();
  private remoteMediaStreams = new Map<string, MediaStream>();
  private pendingIceCandidates = new Map<string, RTCIceCandidateInit[]>();
  private signalQueues = new Map<string, Promise<void>>();
  private activeCallPeerIds = new Set<string>();
  private localCallStream: MediaStream | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private pingTimer: number | null = null;
  private pingIntervalMs = 3000;
  private callStatsTimer: number | null = null;
  private lastLatencyMs: number | undefined = undefined;
  private latencySamples: number[] = [];
  private localCandidates = new Map<string, ParsedIceCandidateInfo>();
  private remoteCandidatesByPeer = new Map<string, ParsedIceCandidateInfo[]>();
  private peerMetaById = new Map<string, { userId: string; name: string }>();
  private preferWifiP2P = true;
  private lastOptimizedAt = Date.now();
  private pendingEvents: string[] = [];
  private ackWaiters = new Map<string, (info: { roomCode?: string; roomVersion?: number }) => void>();
  private seenEventIds = new Set<string>();
  private disposed = false;
  private awaitingPongSince: number | null = null;
  private connectStartedAt: number | null = null;
  private readonly pendingQueueStorageKey = 'pulso_pending_mesh_queue_v1';

  constructor(peerId: string, callbacks: RealtimeCallbacks) {
    this.peerId = peerId;
    this.callbacks = callbacks;
    try {
      const saved = window.localStorage.getItem(this.pendingQueueStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          this.pendingEvents = parsed.filter((x): x is string => typeof x === 'string').slice(-60);
        }
      }
    } catch {
      // ignore storage read error
    }
  }

  private persistPendingEvents(): void {
    try {
      const compact = this.pendingEvents.filter((raw) => raw.length <= 64_000).slice(-60);
      if (compact.length === 0) {
        window.localStorage.removeItem(this.pendingQueueStorageKey);
      } else {
        window.localStorage.setItem(this.pendingQueueStorageKey, JSON.stringify(compact));
      }
    } catch {
      // ignore quota error
    }
  }

  private enqueuePendingEvent(wsPayload: string): void {
    this.pendingEvents.push(wsPayload);
    if (this.pendingEvents.length > 100) {
      this.pendingEvents.shift();
    }
    this.persistPendingEvents();
  }

  public getPeerId(): string {
    return this.peerId;
  }

  public getLatencyMs(): number | undefined {
    return this.lastLatencyMs;
  }

  public setPingIntervalMs(ms: number): void {
    const clamped = Math.max(1800, Math.min(12000, Math.round(ms)));
    if (Math.abs(clamped - this.pingIntervalMs) < 350) return;
    this.pingIntervalMs = clamped;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.restartPingLoop();
    }
  }

  public setPreferWifiP2P(enabled: boolean): void {
    this.preferWifiP2P = enabled;
  }

  public async getNetworkDiagnostics(): Promise<NetworkDiagnostics> {
    const localList = Array.from(this.localCandidates.values());
    const peerRoutes: PeerRouteSnapshot[] = [];
    let openDataChannels = 0;

    for (const [remotePeerId, pc] of this.rtcPeers.entries()) {
      const dc = this.dataChannels.get(remotePeerId);
      const dataChannelOpen = Boolean(dc && dc.readyState === 'open');
      if (dataChannelOpen) openDataChannels += 1;

      const meta = this.peerMetaById.get(remotePeerId) || {
        userId: remotePeerId,
        name: 'Dispositivo',
      };
      let candidateType: PeerRouteSnapshot['candidateType'] = 'unknown';
      let localIpScope: PeerRouteSnapshot['localIpScope'] = 'unknown';
      let remoteIpScope: PeerRouteSnapshot['remoteIpScope'] = 'unknown';
      let localSubnetPrefix: string | null = null;
      let rttMs: number | null = null;
      let sameWifiSubnet = false;

      try {
        const stats = await pc.getStats();
        let activeLocalId = '';
        let activeRemoteId = '';
        stats.forEach((report) => {
          if (
            report.type === 'candidate-pair' &&
            (report.state === 'succeeded' || report.nominated)
          ) {
            if (typeof report.currentRoundTripTime === 'number') {
              rttMs = Math.round(report.currentRoundTripTime * 1000);
            }
            if (typeof report.localCandidateId === 'string') activeLocalId = report.localCandidateId;
            if (typeof report.remoteCandidateId === 'string') activeRemoteId = report.remoteCandidateId;
          }
        });
        let localCand: ParsedIceCandidateInfo | null = null;
        let remoteCand: ParsedIceCandidateInfo | null = null;
        stats.forEach((report) => {
          if (report.id === activeLocalId && report.type === 'local-candidate') {
            const addr = String(report.address || report.ip || '');
            const cType = String(report.candidateType || 'unknown');
            localCand = extractIpFromCandidate(
              `candidate:1 1 ${report.protocol || 'udp'} 1 ${addr} ${report.port || 0} typ ${cType}`
            );
          }
          if (report.id === activeRemoteId && report.type === 'remote-candidate') {
            const addr = String(report.address || report.ip || '');
            const cType = String(report.candidateType || 'unknown');
            remoteCand = extractIpFromCandidate(
              `candidate:1 1 ${report.protocol || 'udp'} 1 ${addr} ${report.port || 0} typ ${cType}`
            );
          }
        });
        if (localCand) {
          const lc = localCand as ParsedIceCandidateInfo;
          candidateType = lc.type;
          localIpScope = lc.scope;
          localSubnetPrefix = lc.subnetPrefix;
        }
        if (remoteCand) {
          const rc = remoteCand as ParsedIceCandidateInfo;
          remoteIpScope = rc.scope;
          if (localCand) sameWifiSubnet = isSameWifiSubnet(localCand, rc);
        }
      } catch {
        // Fallback to gathered candidates if stats unavailable
      }

      if (!sameWifiSubnet) {
        const remotes = this.remoteCandidatesByPeer.get(remotePeerId) || [];
        for (const lc of localList) {
          if (remotes.some((rc) => isSameWifiSubnet(lc, rc))) {
            sameWifiSubnet = true;
            if (!localSubnetPrefix) localSubnetPrefix = lc.subnetPrefix;
            if (candidateType === 'unknown') candidateType = lc.type;
            if (localIpScope === 'unknown') localIpScope = lc.scope;
            break;
          }
        }
      }

      peerRoutes.push({
        peerId: remotePeerId,
        userId: meta.userId,
        name: meta.name,
        dataChannelOpen,
        candidateType,
        localIpScope,
        remoteIpScope,
        localSubnetPrefix,
        sameWifiSubnet,
        rttMs,
      });
    }

    const wsConnected = this.isConnected();
    const wsLatencyMs = typeof this.lastLatencyMs === 'number' ? this.lastLatencyMs : null;
    let wsJitterMs: number | null = null;
    if (this.latencySamples.length >= 2) {
      let sum = 0;
      for (let i = 1; i < this.latencySamples.length; i += 1) {
        sum += Math.abs(this.latencySamples[i] - this.latencySamples[i - 1]);
      }
      wsJitterMs = Math.round(sum / (this.latencySamples.length - 1));
    }

    const decision = selectBestRoute({
      wsConnected,
      wsLatencyMs,
      peerRoutes,
      preferWifiP2P: this.preferWifiP2P,
    });

    return {
      activeRoute: decision.kind,
      routeLabel: decision.label,
      routeDescription: decision.description,
      wsConnected,
      wsLatencyMs,
      wsJitterMs,
      openDataChannels,
      totalRtcPeers: this.rtcPeers.size,
      localCandidates: localList.slice(0, 8),
      sameWifiPeersCount: peerRoutes.filter((p) => p.sameWifiSubnet).length,
      peerRoutes,
      queuedEvents: this.pendingEvents.length,
      lastOptimizedAt: this.lastOptimizedAt,
      wifiHintEnabled: this.preferWifiP2P,
    };
  }

  public async optimizeAndProbeRoute(): Promise<NetworkDiagnostics> {
    this.lastOptimizedAt = Date.now();
    // 1. Trigger immediate WebSocket ping to refresh RTT
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(
          JSON.stringify({
            type: 'ping',
            clientSentAt: Date.now(),
            latencyMs: this.lastLatencyMs,
            networkType: detectNetworkType(),
          })
        );
      } catch {
        // ignore
      }
    } else if (!this.disposed) {
      this.openSocket();
    }
    // 2. Restart ICE on any degraded peer connections
    for (const [remotePeerId, pc] of this.rtcPeers.entries()) {
      if (
        pc.connectionState !== 'closed' &&
        (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected')
      ) {
        try {
          pc.restartIce?.();
        } catch {
          // ignore
        }
        void this.enqueuePeerSignal(remotePeerId, async () => {
          if (pc.signalingState === 'stable') {
            await this.createAndSendOptimizedOffer(remotePeerId, pc);
          }
        });
      }
    }
    await new Promise((r) => window.setTimeout(r, 180));
    return this.getNetworkDiagnostics();
  }

  public connect(roomCode: string | null, user: UserProfile, authToken?: string | null): void {
    const switchingRoom = this.roomCode !== roomCode;
    this.roomCode = roomCode;
    this.currentUser = user;
    if (authToken !== undefined) {
      this.authToken = authToken;
    }
    this.disposed = false;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (this.authToken) {
        this.ws.send(
          JSON.stringify({
            type: 'user:subscribe',
            token: this.authToken,
            userId: user.id,
          })
        );
      }
      if (switchingRoom) {
        if (!this.localCallStream) {
          for (const pc of this.rtcPeers.values()) {
            pc.close();
          }
          this.rtcPeers.clear();
          this.dataChannels.clear();
          this.remoteMediaStreams.clear();
        }
        if (this.roomCode) {
          this.sendJoinPacket(this.ws, this.roomCode, user);
        } else {
          this.leaveRoom();
        }
      }
      return;
    }

    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
      this.openSocket();
    } else if (
      this.ws.readyState === WebSocket.CONNECTING &&
      this.connectStartedAt &&
      Date.now() - this.connectStartedAt > 7000
    ) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.openSocket();
    }
  }

  public ensureConnected(options?: { skipSync?: boolean }): void {
    if (this.disposed || !this.currentUser) return;
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
      if (this.reconnectTimer) {
        window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.openSocket();
      return;
    }
    if (this.ws.readyState === WebSocket.CONNECTING) {
      if (this.connectStartedAt && Date.now() - this.connectStartedAt > 6000) {
        try {
          this.ws.close();
        } catch {
          // ignore
        }
        this.openSocket();
      }
      return;
    }
    if (this.ws.readyState === WebSocket.OPEN) {
      if (this.awaitingPongSince && Date.now() - this.awaitingPongSince > 9000) {
        this.awaitingPongSince = null;
        try {
          this.ws.close();
        } catch {
          // ignore
        }
        this.openSocket();
        return;
      }
      if (this.authToken) {
        this.ws.send(
          JSON.stringify({
            type: 'user:subscribe',
            token: this.authToken,
            userId: this.currentUser.id,
            skipSync: Boolean(options?.skipSync),
          })
        );
      }
      const networkType = detectNetworkType();
      this.awaitingPongSince = Date.now();
      this.ws.send(
        JSON.stringify({
          type: 'ping',
          clientSentAt: Date.now(),
          latencyMs: this.lastLatencyMs,
          networkType,
          connectionScore: computeConnectionScore(this.lastLatencyMs, networkType),
        })
      );
    }
  }

  public leaveRoom(): void {
    this.roomCode = null;
    if (!this.localCallStream) {
      for (const pc of this.rtcPeers.values()) {
        pc.close();
      }
      this.rtcPeers.clear();
      this.dataChannels.clear();
      this.remoteMediaStreams.clear();
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave' }));
    }
    this.callbacks.onPeersChange([], null);
  }

  public notifyLeaveGroup(roomCode: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'group:leave',
          roomCode,
          userId: this.currentUser?.id,
        })
      );
    }
  }

  public updateUserProfile(user: UserProfile, authToken?: string | null): void {
    this.currentUser = user;
    if (authToken !== undefined) {
      this.authToken = authToken;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (this.authToken) {
        this.ws.send(
          JSON.stringify({
            type: 'user:subscribe',
            token: this.authToken,
            userId: user.id,
          })
        );
      }
      this.ws.send(
        JSON.stringify({
          type: 'peer:update',
          peer: {
            name: user.name,
            handle: user.handle,
            avatarUrl: user.avatarUrl,
            accentColor: user.accentColor,
          },
        })
      );
      this.ws.send(
        JSON.stringify({
          type: 'directory:register',
          profile: user,
        })
      );
      this.sendGlobalRegister(this.ws, user);
    }
  }

  public transferHost(targetPeerId: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'host:transfer',
          targetPeerId,
        })
      );
    }
  }

  public isConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  public waitForEventAck(
    eventId: string,
    timeoutMs = 350
  ): Promise<{ acked: boolean; roomCode?: string; roomVersion?: number }> {
    if (!eventId || !this.isConnected()) {
      return Promise.resolve({ acked: false });
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = (result: { acked: boolean; roomCode?: string; roomVersion?: number }) => {
        if (settled) return;
        settled = true;
        this.ackWaiters.delete(eventId);
        resolve(result);
      };
      const timer = window.setTimeout(() => done({ acked: false }), timeoutMs);
      this.ackWaiters.set(eventId, (info) => {
        window.clearTimeout(timer);
        done({ acked: true, roomCode: info.roomCode, roomVersion: info.roomVersion });
      });
    });
  }

  public sendMeshEvent(
    event: MeshEventPayload,
    meta?: { targetUserIds?: string[]; roomGroup?: unknown; eventId?: string }
  ): string {
    const eventId =
      meta?.eventId || `ev-${this.peerId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const compacted = compactChatEventForWire(
      event as unknown as { kind: string },
      meta?.roomGroup as GroupConfig | undefined
    );
    const envelope = {
      type: 'mesh:event',
      eventId,
      event: compacted.event,
      targetUserIds: meta?.targetUserIds,
      roomGroup: compacted.roomGroup,
      timestamp: Date.now(),
    };

    const raw = JSON.stringify(envelope);

    const eventRoomCode = extractRoomCodeFromEvent(
      event as unknown as Record<string, unknown>,
      this.roomCode
    );
    const canSendOverActiveDataChannels =
      Boolean(this.roomCode) && (!eventRoomCode || eventRoomCode === this.roomCode);

    let sentViaDataChannel = false;
    if (canSendOverActiveDataChannels && raw.length <= 48_000) {
      for (const channel of this.dataChannels.values()) {
        if (channel.readyState === 'open') {
          try {
            channel.send(raw);
            sentViaDataChannel = true;
          } catch {
            // fallback to WS
          }
        }
      }
    }

    const wsPayload = sentViaDataChannel
      ? `${raw.slice(0, -1)},"p2pAttempted":true}`
      : raw;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(wsPayload);
      } catch {
        this.enqueuePendingEvent(wsPayload);
      }
    } else {
      this.enqueuePendingEvent(wsPayload);
      if (!this.disposed && (!this.ws || this.ws.readyState === WebSocket.CLOSED)) {
        this.openSocket();
      }
    }
    return eventId;
  }

  public async sendFileCodeChunks(params: {
    roomCode: string;
    messageId: string;
    attachmentId: string;
    transferId: string;
    code: string;
    targetUserIds?: string[];
    chunkSize?: number;
    onProgress?: (percent: number, sentChunks: number, totalChunks: number) => void;
  }): Promise<void> {
    const chunks = splitCodeIntoChunks(
      params.code,
      params.transferId,
      params.chunkSize ?? DEFAULT_CODE_CHUNK_SIZE
    );
    const totalChunks = chunks.length;
    const isSameActiveRoom = Boolean(this.roomCode) && params.roomCode === this.roomCode;

    const wsOpen = Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
    if (!wsOpen) {
      void fetch(`/api/media-code/${encodeURIComponent(params.transferId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: params.code }),
      }).catch(() => {});
    }

    for (let i = 0; i < totalChunks; i += 1) {
      const chunk = chunks[i];
      const payload = JSON.stringify({
        type: 'file:code-chunk',
        roomCode: params.roomCode,
        messageId: params.messageId,
        attachmentId: params.attachmentId,
        transferId: chunk.transferId,
        chunkIndex: chunk.chunkIndex,
        totalChunks: chunk.totalChunks,
        data: chunk.data,
        targetUserIds: params.targetUserIds,
      });

      if (isSameActiveRoom) {
        for (const channel of this.dataChannels.values()) {
          if (channel.readyState === 'open' && channel.bufferedAmount < 4 * 1024 * 1024) {
            try {
              channel.send(payload);
            } catch {
              // WS delivers reliably alongside P2P
            }
          }
        }
      }

      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(payload);
        } catch {
          this.enqueuePendingEvent(payload);
        }
      } else {
        this.enqueuePendingEvent(payload);
      }

      params.onProgress?.(Math.min(100, Math.round(((i + 1) / totalChunks) * 100)), i + 1, totalChunks);

      // Yield briefly every 6 chunks so transfers stay fast and UI stays 60fps
      if (i + 1 < totalChunks && (i + 1) % 6 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
  }

  public sendSyncSnapshot(targetPeerId: string, payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'sync:snapshot',
          targetPeerId,
          payload,
        })
      );
    }
  }

  public sendTyping(isTyping: boolean, roomCode?: string | null): void {
    const targetRoom = roomCode || this.roomCode;
    if (!this.currentUser || !targetRoom || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'chat:typing',
        roomCode: targetRoom,
        userId: this.currentUser.id,
        userName: this.currentUser.name,
        isTyping,
      })
    );
  }

  public sendCallInvite(
    callId: string,
    mode: 'audio' | 'video',
    meta?: { roomCode?: string; groupName?: string; targetUserIds?: string[] }
  ): void {
    if (!this.currentUser || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'call:invite',
        callId,
        mode,
        roomCode: meta?.roomCode || this.roomCode || undefined,
        groupName: meta?.groupName || undefined,
        targetUserIds: meta?.targetUserIds || undefined,
        callerId: this.currentUser.id,
        callerName: this.currentUser.name,
        callerAvatar: this.currentUser.avatarUrl,
      })
    );
  }

  public sendCallAccept(callId: string, roomCode?: string, targetUserIds?: string[]): void {
    if (!this.currentUser || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'call:accept',
        callId,
        roomCode: roomCode || this.roomCode || undefined,
        targetUserIds,
        peerId: this.peerId,
        userId: this.currentUser.id,
        userName: this.currentUser.name,
      })
    );
  }

  public sendCallReject(callId: string, roomCode?: string, targetUserIds?: string[]): void {
    if (!this.currentUser || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'call:reject',
        callId,
        roomCode: roomCode || this.roomCode || undefined,
        targetUserIds,
        peerId: this.peerId,
        userId: this.currentUser.id,
        userName: this.currentUser.name,
      })
    );
  }

  public sendCallState(
    callId: string,
    state: RemoteCallMediaState,
    roomCode?: string,
    targetUserIds?: string[]
  ): void {
    if (!this.currentUser || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'call:state',
        callId,
        roomCode: roomCode || this.roomCode || undefined,
        targetUserIds,
        peerId: this.peerId,
        state,
      })
    );
  }

  public sendCallReaction(
    callId: string,
    emoji: string,
    roomCode?: string,
    targetUserIds?: string[]
  ): void {
    if (!this.currentUser || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'call:reaction',
        callId,
        emoji,
        roomCode: roomCode || this.roomCode || undefined,
        targetUserIds,
        peerId: this.peerId,
        userId: this.currentUser.id,
        userName: this.currentUser.name,
        timestamp: Date.now(),
      })
    );
  }

  public sendCallChat(
    callId: string,
    text: string,
    roomCode?: string,
    targetUserIds?: string[]
  ): void {
    if (!this.currentUser || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const clean = text.trim().slice(0, 500);
    if (!clean) return;
    this.ws.send(
      JSON.stringify({
        type: 'call:chat',
        callId,
        text: clean,
        roomCode: roomCode || this.roomCode || undefined,
        targetUserIds,
        peerId: this.peerId,
        userId: this.currentUser.id,
        userName: this.currentUser.name,
        timestamp: Date.now(),
      })
    );
  }

  public sendCallEnd(callId: string, roomCode?: string, targetUserIds?: string[]): void {
    if (!this.currentUser || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'call:end',
        callId,
        roomCode: roomCode || this.roomCode || undefined,
        targetUserIds,
        peerId: this.peerId,
        userId: this.currentUser.id,
        endedBy: this.currentUser.name,
      })
    );
  }

  /**
   * Streams a real-time PAPPO-LIVE-V1 video or voice code packet with zero queuing delay.
   * Drops congested sends rather than introducing lag; never writes to the offline queue.
   */
  public sendCallCodeFrame(params: {
    callId: string;
    roomCode?: string;
    targetUserIds?: string[];
    packet: string;
    preferDataChannel?: boolean;
  }): void {
    if (!this.currentUser || !params.packet) return;
    const envelope = JSON.stringify({
      type: 'call:code-frame',
      callId: params.callId,
      roomCode: params.roomCode || this.roomCode || undefined,
      targetUserIds: params.targetUserIds,
      fromPeerId: this.peerId,
      userId: this.currentUser.id,
      packet: params.packet,
    });

    let sentViaDc = false;
    if (params.preferDataChannel !== false && envelope.length <= 180_000) {
      for (const [remotePeerId, channel] of this.dataChannels.entries()) {
        if (
          this.activeCallPeerIds.has(remotePeerId) ||
          this.roomCode === (params.roomCode || this.roomCode)
        ) {
          if (channel.readyState === 'open' && channel.bufferedAmount < 128 * 1024) {
            try {
              channel.send(envelope);
              sentViaDc = true;
            } catch {
              // WS fallback immediately below
            }
          }
        }
      }
    }

    // Always also relay via WS unless every active target already got it directly,
    // guaranteeing group members behind NATs still receive every frame in real time.
    if (
      this.ws &&
      this.ws.readyState === WebSocket.OPEN &&
      this.ws.bufferedAmount < 512 * 1024 &&
      (!sentViaDc || this.activeCallPeerIds.size > this.dataChannels.size || this.dataChannels.size === 0)
    ) {
      try {
        this.ws.send(envelope);
      } catch {
        // drop live frame instead of stalling
      }
    }
  }

  private async syncStreamTracksToPeer(pc: RTCPeerConnection, stream: MediaStream | null): Promise<void> {
    const senders = pc.getSenders();
    if (!stream) {
      for (const sender of senders) {
        if (sender.track) {
          try {
            await sender.replaceTrack(null);
          } catch {
            try {
              pc.removeTrack(sender);
            } catch {
              // ignore
            }
          }
        }
      }
      return;
    }

    const desiredTracks = stream.getTracks();
    const desiredKinds = new Set(desiredTracks.map((t) => t.kind));

    // Hint low-latency speech for audio tracks
    for (const track of desiredTracks) {
      if (track.kind === 'audio' && 'contentHint' in track && !track.contentHint) {
        try {
          track.contentHint = 'speech';
        } catch {
          // ignore
        }
      }
    }

    // Clear tracks of kinds no longer present (e.g., camera turned off or screen share ended)
    for (const sender of senders) {
      if (sender.track && !desiredKinds.has(sender.track.kind)) {
        try {
          await sender.replaceTrack(null);
        } catch {
          // ignore
        }
      }
    }

    for (const track of desiredTracks) {
      const existing = pc
        .getSenders()
        .find((s) => s.track?.kind === track.kind || (!s.track && s.dtmf !== null && track.kind === 'audio'));
      if (existing) {
        await existing.replaceTrack(track);
      } else {
        pc.addTrack(track, stream);
      }
    }
  }

  private async createAndSendOptimizedOffer(remotePeerId: string, pc: RTCPeerConnection): Promise<void> {
    const rawOffer = await pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: true,
    });
    const optimizedSdp = optimizeOpusSdp(rawOffer.sdp);
    const offer: RTCSessionDescriptionInit = { type: 'offer', sdp: optimizedSdp || rawOffer.sdp };
    await pc.setLocalDescription(offer);
    this.sendSignal(remotePeerId, { sdp: pc.localDescription });
  }

  public async attachLocalCallStream(stream: MediaStream | null, peerIds: string[]): Promise<void> {
    this.localCallStream = stream;
    if (stream) {
      this.startCallStatsLoop();
      for (const pid of peerIds) {
        if (pid && pid !== this.peerId) this.activeCallPeerIds.add(pid);
      }
    } else {
      this.stopCallStatsLoop();
    }

    const targets = new Set<string>([...this.activeCallPeerIds, ...peerIds]);
    targets.delete(this.peerId);

    for (const remotePeerId of targets) {
      await this.enqueuePeerSignal(remotePeerId, async () => {
        const pc = this.ensureRtcConnection(remotePeerId, isPolitePeer(this.peerId, remotePeerId));
        try {
          await this.syncStreamTracksToPeer(pc, stream);
          if (stream && pc.signalingState === 'stable') {
            await this.createAndSendOptimizedOffer(remotePeerId, pc);
          }
        } catch {
          // ignore transient peer disconnect
        }
      });
    }
  }

  public async reconnectAllCallPeers(): Promise<void> {
    const targets = new Set<string>([...this.activeCallPeerIds, ...this.rtcPeers.keys()]);
    targets.delete(this.peerId);
    for (const remotePeerId of targets) {
      await this.enqueuePeerSignal(remotePeerId, async () => {
        const pc = this.ensureRtcConnection(remotePeerId, isPolitePeer(this.peerId, remotePeerId));
        try {
          if (this.localCallStream) {
            await this.syncStreamTracksToPeer(pc, this.localCallStream);
          }
          const rawOffer = await pc.createOffer({
            iceRestart: true,
            offerToReceiveAudio: true,
            offerToReceiveVideo: true,
          });
          const optimizedSdp = optimizeOpusSdp(rawOffer.sdp);
          await pc.setLocalDescription({ type: 'offer', sdp: optimizedSdp || rawOffer.sdp });
          this.sendSignal(remotePeerId, { sdp: pc.localDescription });
        } catch {
          // ignore
        }
      });
    }
  }

  public removeCallPeer(remotePeerId: string): void {
    this.activeCallPeerIds.delete(remotePeerId);
    this.pendingIceCandidates.delete(remotePeerId);
    this.remoteMediaStreams.delete(remotePeerId);
    const pc = this.rtcPeers.get(remotePeerId);
    if (pc) {
      try {
        pc.close();
      } catch {
        // ignore
      }
      this.rtcPeers.delete(remotePeerId);
    }
    this.dataChannels.delete(remotePeerId);
    this.callbacks.onPeerStreamRemoved(remotePeerId);
  }

  public async setVideoQualityPreset(preset: 'hd' | 'fluid'): Promise<void> {
    const maxBitrate = preset === 'hd' ? 2_200_000 : 650_000;
    const maxFramerate = preset === 'hd' ? 30 : 24;
    for (const pc of this.rtcPeers.values()) {
      for (const sender of pc.getSenders()) {
        if (sender.track?.kind === 'video') {
          try {
            const params = sender.getParameters();
            if (!params.encodings || params.encodings.length === 0) {
              params.encodings = [{}];
            }
            params.encodings[0].maxBitrate = maxBitrate;
            params.encodings[0].maxFramerate = maxFramerate;
            await sender.setParameters(params);
          } catch {
            // browser may restrict dynamic bitrate parameters
          }
        }
      }
    }
  }

  public clearCallTracks(): void {
    this.localCallStream = null;
    this.activeCallPeerIds.clear();
    this.pendingIceCandidates.clear();
    this.stopCallStatsLoop();
    for (const pc of this.rtcPeers.values()) {
      for (const sender of pc.getSenders()) {
        if (sender.track) {
          try {
            pc.removeTrack(sender);
          } catch {
            // ignore
          }
        }
      }
    }
    this.remoteMediaStreams.clear();
  }

  public disconnect(): void {
    this.disposed = true;
    this.stopCallStatsLoop();
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    for (const pc of this.rtcPeers.values()) {
      pc.close();
    }
    this.rtcPeers.clear();
    this.dataChannels.clear();
    this.remoteMediaStreams.clear();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  private buildPeerDescriptor(user: UserProfile) {
    const networkType = detectNetworkType();
    const latencyMs = this.lastLatencyMs;
    return {
      peerId: this.peerId,
      userId: user.id,
      appId: user.appId,
      name: user.name,
      handle: user.handle,
      avatarUrl: user.avatarUrl,
      accentColor: user.accentColor,
      joinedAt: Date.now(),
      deviceLabel: detectDeviceLabel(),
      networkType,
      latencyMs,
      connectionScore: computeConnectionScore(latencyMs, networkType),
    };
  }

  private sendGlobalRegister(ws: WebSocket, user: UserProfile): void {
    ws.send(
      JSON.stringify({
        type: 'global:register',
        token: this.authToken || undefined,
        peer: this.buildPeerDescriptor(user),
      })
    );
  }

  private sendJoinPacket(ws: WebSocket, roomCode: string, user: UserProfile): void {
    ws.send(
      JSON.stringify({
        type: 'join',
        roomCode,
        peer: this.buildPeerDescriptor(user),
      })
    );
  }

  private openSocket(): void {
    if (this.disposed || !this.currentUser) return;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.awaitingPongSince = null;
    this.connectStartedAt = Date.now();
    this.callbacks.onConnectionStatus('connecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.connectStartedAt = null;
      this.awaitingPongSince = null;
      this.reconnectAttempts = 0;
      this.callbacks.onConnectionStatus('connected');
      if (!this.currentUser) return;

      if (this.authToken) {
        ws.send(
          JSON.stringify({
            type: 'user:subscribe',
            token: this.authToken,
            userId: this.currentUser.id,
          })
        );
      }

      // Flush buffered outbound chat events FIRST so queued messages deliver immediately
      while (this.pendingEvents.length > 0 && ws.readyState === WebSocket.OPEN) {
        const queued = this.pendingEvents.shift();
        if (queued) {
          try {
            ws.send(queued);
          } catch {
            this.pendingEvents.unshift(queued);
            break;
          }
        }
      }
      this.persistPendingEvents();

      if (this.roomCode) {
        this.sendJoinPacket(ws, this.roomCode, this.currentUser);
      }

      ws.send(
        JSON.stringify({
          type: 'directory:register',
          profile: this.currentUser,
        })
      );

      this.sendGlobalRegister(ws, this.currentUser);

      this.restartPingLoop();
      this.callbacks.onConnected?.();
    };

    ws.onmessage = async (event) => {
      this.awaitingPongSince = null;
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(data.type || '');

      if (type === 'pong') {
        if (typeof data.clientSentAt === 'number') {
          const rtt = Math.max(1, Date.now() - data.clientSentAt);
          this.lastLatencyMs = rtt;
          this.latencySamples.push(rtt);
          if (this.latencySamples.length > 16) this.latencySamples.shift();
        }
        return;
      }

      if (type === 'mesh:ack') {
        const ackEventId = typeof data.eventId === 'string' ? data.eventId : '';
        if (ackEventId) {
          const resolveAck = this.ackWaiters.get(ackEventId);
          if (resolveAck) {
            resolveAck({
              roomCode: typeof data.roomCode === 'string' ? data.roomCode : undefined,
              roomVersion: typeof data.roomVersion === 'number' ? data.roomVersion : undefined,
            });
          }
        }
        return;
      }

      if (type === 'file:chunk-ack') {
        return;
      }

      if (type === 'file:code-chunk') {
        if (
          typeof data.transferId === 'string' &&
          typeof data.messageId === 'string' &&
          typeof data.attachmentId === 'string' &&
          typeof data.chunkIndex === 'number' &&
          typeof data.totalChunks === 'number' &&
          typeof data.data === 'string'
        ) {
          this.callbacks.onFileCodeChunk?.({
            roomCode: typeof data.roomCode === 'string' ? data.roomCode : undefined,
            messageId: data.messageId,
            attachmentId: data.attachmentId,
            transferId: data.transferId,
            chunkIndex: data.chunkIndex,
            totalChunks: data.totalChunks,
            data: data.data,
            fromPeerId: typeof data.fromPeerId === 'string' ? data.fromPeerId : 'ws',
          });
        }
        return;
      }

      if (type === 'call:code-frame') {
        if (typeof data.packet === 'string' && data.packet) {
          this.callbacks.onCallCodeFrame?.({
            callId: typeof data.callId === 'string' ? data.callId : '',
            roomCode: typeof data.roomCode === 'string' ? data.roomCode : undefined,
            fromPeerId: typeof data.fromPeerId === 'string' ? data.fromPeerId : 'ws',
            userId: typeof data.userId === 'string' ? data.userId : undefined,
            packet: data.packet,
          });
        }
        return;
      }

      if (type === 'social:push') {
        const eventId = typeof data.eventId === 'string' ? data.eventId : '';
        if (!recordSeenEventId(this.seenEventIds, eventId)) return;
        if (data.event) {
          this.callbacks.onMeshEvent(
            data.event as MeshEventPayload,
            'server-push',
            data.roomGroup as GroupConfig | undefined,
            typeof data.roomVersion === 'number' ? data.roomVersion : undefined
          );
        }
        return;
      }

      if (type === 'chat:sync') {
        this.callbacks.onChatSync?.({
          groups: (data.groups as Record<string, GroupConfig>) || {},
          messagesByRoom: (data.messagesByRoom as Record<string, ChatMessage[]>) || {},
          deletedMessageIdsByRoom:
            data.deletedMessageIdsByRoom && typeof data.deletedMessageIdsByRoom === 'object'
              ? (data.deletedMessageIdsByRoom as Record<string, string[]>)
              : undefined,
          roomVersions:
            data.roomVersions && typeof data.roomVersions === 'object'
              ? (data.roomVersions as Record<string, number>)
              : undefined,
          profiles: Array.isArray(data.profiles) ? (data.profiles as UserProfile[]) : undefined,
        });
        return;
      }

      if (type === 'global:peers') {
        const peers = (data.peers as PeerNode[]) || [];
        const hostPeerId = (data.hostPeerId as string | null) ?? null;
        this.callbacks.onGlobalMeshChange?.(peers, hostPeerId);
        return;
      }

      if (type === 'global:host-migrated') {
        const peers = (data.peers as PeerNode[]) || [];
        const newHostPeerId = (data.newHostPeerId as string | null) ?? null;
        this.callbacks.onGlobalMeshChange?.(peers, newHostPeerId);
        this.callbacks.onGlobalHostMigrated?.({
          previousHostName: String(data.previousHostName || 'Anfitrião anterior'),
          newHostPeerId,
          newHostName: String(data.newHostName || 'Novo anfitrião'),
          peers,
        });
        return;
      }

      if (type === 'directory:sync') {
        if (Array.isArray(data.directory) && this.callbacks.onDirectoryProfiles) {
          this.callbacks.onDirectoryProfiles(data.directory as UserProfile[]);
        }
        return;
      }

      if (type === 'joined' || type === 'peers:update') {
        const peers = (data.peers as PeerNode[]) || [];
        const hostPeerId = (data.hostPeerId as string | null) ?? null;
        if (Array.isArray(data.directory) && this.callbacks.onDirectoryProfiles) {
          this.callbacks.onDirectoryProfiles(data.directory as UserProfile[]);
        }
        if (
          type === 'joined' &&
          typeof data.roomCode === 'string' &&
          (data.group || (Array.isArray(data.messages) && data.messages.length > 0))
        ) {
          this.callbacks.onSyncSnapshot({
            roomCode: data.roomCode,
            group: data.group || undefined,
            messages: Array.isArray(data.messages) ? data.messages : [],
          });
        }
        this.callbacks.onPeersChange(peers, hostPeerId);
        this.reconcileWebRtcMesh(peers);
        return;
      }

      if (type === 'host:migrated') {
        const peers = (data.peers as PeerNode[]) || [];
        this.callbacks.onHostMigrated({
          previousHostName: String(data.previousHostName || 'Anfitrião anterior'),
          newHostPeerId: (data.newHostPeerId as string | null) ?? null,
          newHostName: String(data.newHostName || 'Novo anfitrião'),
          peers,
        });
        this.reconcileWebRtcMesh(peers);
        return;
      }

      if (type === 'sync:request') {
        const requesterPeerId = String(data.requesterPeerId || '');
        if (requesterPeerId) {
          this.callbacks.onSyncRequested(requesterPeerId);
        }
        return;
      }

      if (type === 'sync:snapshot') {
        this.callbacks.onSyncSnapshot(data.payload);
        return;
      }

      if (type === 'mesh:event') {
        const eventId = typeof data.eventId === 'string' ? data.eventId : '';
        if (!recordSeenEventId(this.seenEventIds, eventId)) return;
        this.callbacks.onMeshEvent(
          data.event as MeshEventPayload,
          String(data.fromPeerId || ''),
          data.roomGroup as GroupConfig | undefined,
          typeof data.roomVersion === 'number' ? data.roomVersion : undefined
        );
        return;
      }

      if (type === 'chat:typing') {
        this.callbacks.onTyping(
          String(data.userId || ''),
          String(data.userName || ''),
          Boolean(data.isTyping),
          typeof data.roomCode === 'string' ? data.roomCode : undefined
        );
        return;
      }

      if (type === 'call:invite') {
        this.callbacks.onCallInvite({
          callId: String(data.callId || ''),
          mode: data.mode === 'video' ? 'video' : 'audio',
          callerId: String(data.callerId || ''),
          callerName: String(data.callerName || ''),
          callerAvatar: String(data.callerAvatar || ''),
          callerPeerId: typeof data.fromPeerId === 'string' ? data.fromPeerId : undefined,
          roomCode: typeof data.roomCode === 'string' ? data.roomCode : undefined,
          groupName: typeof data.groupName === 'string' ? data.groupName : undefined,
        });
        return;
      }

      if (type === 'call:accept') {
        const acceptPeerId = String(data.fromPeerId || data.peerId || '');
        if (this.localCallStream && acceptPeerId) {
          this.attachLocalCallStream(this.localCallStream, [acceptPeerId]).catch(() => {});
        }
        this.callbacks.onCallAccept?.({
          callId: String(data.callId || ''),
          peerId: acceptPeerId,
          userId: typeof data.userId === 'string' ? data.userId : undefined,
          userName: String(data.userName || ''),
          roomCode: typeof data.roomCode === 'string' ? data.roomCode : undefined,
        });
        return;
      }

      if (type === 'call:reject') {
        this.callbacks.onCallReject?.({
          callId: String(data.callId || ''),
          peerId: String(data.fromPeerId || data.peerId || ''),
          userId: typeof data.userId === 'string' ? data.userId : undefined,
          userName: String(data.userName || ''),
          roomCode: typeof data.roomCode === 'string' ? data.roomCode : undefined,
        });
        return;
      }

      if (type === 'call:state') {
        const peerId = String(data.fromPeerId || data.peerId || '');
        const rawState = data.state as Partial<RemoteCallMediaState> | undefined;
        if (peerId && rawState) {
          this.callbacks.onCallState?.({
            callId: String(data.callId || ''),
            peerId,
            roomCode: typeof data.roomCode === 'string' ? data.roomCode : undefined,
            state: {
              micMuted: Boolean(rawState.micMuted),
              camOff: Boolean(rawState.camOff),
              screenSharing: Boolean(rawState.screenSharing),
              speaking: Boolean(rawState.speaking),
              handRaised: Boolean(rawState.handRaised),
            },
          });
        }
        return;
      }

      if (type === 'call:reaction') {
        const reaction = sanitizeCallReaction({
          callId: typeof data.callId === 'string' ? data.callId : undefined,
          peerId: String(data.fromPeerId || data.peerId || ''),
          userId: typeof data.userId === 'string' ? data.userId : undefined,
          userName: typeof data.userName === 'string' ? data.userName : undefined,
          emoji: typeof data.emoji === 'string' ? data.emoji : undefined,
          timestamp: typeof data.timestamp === 'number' ? data.timestamp : Date.now(),
        });
        if (reaction) this.callbacks.onCallReaction?.(reaction);
        return;
      }

      if (type === 'call:chat') {
        const msg = sanitizeCallChatMessage({
          callId: typeof data.callId === 'string' ? data.callId : undefined,
          peerId: String(data.fromPeerId || data.peerId || ''),
          userId: typeof data.userId === 'string' ? data.userId : undefined,
          userName: typeof data.userName === 'string' ? data.userName : undefined,
          text: typeof data.text === 'string' ? data.text : undefined,
          timestamp: typeof data.timestamp === 'number' ? data.timestamp : Date.now(),
        });
        if (msg) this.callbacks.onCallChat?.(msg);
        return;
      }

      if (type === 'call:end') {
        const fromPeerId = String(data.fromPeerId || data.peerId || '');
        if (fromPeerId) this.activeCallPeerIds.delete(fromPeerId);
        this.callbacks.onCallEnd({
          callId: String(data.callId || ''),
          endedBy: String(data.endedBy || ''),
          userId: typeof data.userId === 'string' ? data.userId : undefined,
          peerId: fromPeerId || undefined,
          roomCode: typeof data.roomCode === 'string' ? data.roomCode : undefined,
        });
        return;
      }

      if (type === 'webrtc:signal') {
        await this.handleRemoteSignal(
          String(data.fromPeerId || ''),
          data.signal as { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }
        );
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.connectStartedAt = null;
      this.awaitingPongSince = null;
      if (this.pingTimer) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (!this.disposed) {
        this.callbacks.onConnectionStatus('reconnecting');
        const delay = Math.min(1500, 150 * Math.pow(1.35, this.reconnectAttempts));
        this.reconnectAttempts += 1;
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), delay);
      }
    };
  }

  private restartPingLoop(): void {
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    const sendPing = () => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (this.awaitingPongSince && Date.now() - this.awaitingPongSince > 9000) {
        this.awaitingPongSince = null;
        try {
          this.ws.close();
        } catch {
          // ignore
        }
        this.openSocket();
        return;
      }
      const networkType = detectNetworkType();
      this.awaitingPongSince = Date.now();
      this.ws.send(
        JSON.stringify({
          type: 'ping',
          clientSentAt: Date.now(),
          latencyMs: this.lastLatencyMs,
          networkType,
          connectionScore: computeConnectionScore(this.lastLatencyMs, networkType),
        })
      );
    };
    sendPing();
    this.pingTimer = window.setInterval(sendPing, this.pingIntervalMs);
  }

  private startCallStatsLoop(): void {
    if (this.callStatsTimer) return;
    let prevBytes = 0;
    let prevTime = Date.now();
    this.callStatsTimer = window.setInterval(async () => {
      if (!this.callbacks.onCallStats || this.rtcPeers.size === 0) return;
      let bestRtt = this.lastLatencyMs ?? 45;
      let totalBytes = 0;
      let lost = 0;
      let received = 0;

      for (const pc of this.rtcPeers.values()) {
        try {
          const reports = await pc.getStats();
          reports.forEach((report) => {
            if (report.type === 'candidate-pair' && report.state === 'succeeded' && typeof report.currentRoundTripTime === 'number') {
              bestRtt = Math.round(report.currentRoundTripTime * 1000);
            }
            if (report.type === 'outbound-rtp' && typeof report.bytesSent === 'number') {
              totalBytes += report.bytesSent;
            }
            if (report.type === 'inbound-rtp') {
              if (typeof report.bytesReceived === 'number') totalBytes += report.bytesReceived;
              if (typeof report.packetsLost === 'number') lost += report.packetsLost;
              if (typeof report.packetsReceived === 'number') received += report.packetsReceived;
            }
          });
        } catch {
          // ignore transient stats error
        }
      }

      const now = Date.now();
      const elapsedSec = Math.max(0.5, (now - prevTime) / 1000);
      const deltaBytes = Math.max(0, totalBytes - prevBytes);
      prevBytes = totalBytes;
      prevTime = now;
      const bitrateKbps = Math.round((deltaBytes * 8) / elapsedSec / 1000);
      const totalPackets = lost + received;
      const packetLossPct = totalPackets > 0 ? Number(((lost / totalPackets) * 100).toFixed(1)) : 0;
      const qualityLabel: NeuralCallQualityStats['qualityLabel'] =
        bestRtt <= 80 && packetLossPct <= 1.5 ? 'Excelente' : bestRtt <= 180 ? 'Estável' : 'Adaptativa';

      this.callbacks.onCallStats({
        rttMs: bestRtt,
        bitrateKbps,
        packetLossPct,
        qualityLabel,
      });
    }, 2500);
  }

  private stopCallStatsLoop(): void {
    if (this.callStatsTimer) {
      window.clearInterval(this.callStatsTimer);
      this.callStatsTimer = null;
    }
  }

  private enqueuePeerSignal(remotePeerId: string, task: () => Promise<void>): Promise<void> {
    const prev = this.signalQueues.get(remotePeerId) || Promise.resolve();
    const next = prev.then(task).catch(() => {});
    this.signalQueues.set(remotePeerId, next);
    return next;
  }

  private async flushPendingIceCandidates(remotePeerId: string, pc: RTCPeerConnection): Promise<void> {
    const queued = this.pendingIceCandidates.get(remotePeerId);
    if (!queued || queued.length === 0) return;
    this.pendingIceCandidates.delete(remotePeerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale candidate
      }
    }
  }

  private reconcileWebRtcMesh(peers: PeerNode[]): void {
    const activeIds = new Set(peers.map((p) => p.peerId));
    for (const [id, pc] of this.rtcPeers.entries()) {
      if (!activeIds.has(id) && !this.activeCallPeerIds.has(id)) {
        pc.close();
        this.rtcPeers.delete(id);
        this.dataChannels.delete(id);
        this.remoteMediaStreams.delete(id);
        this.pendingIceCandidates.delete(id);
        this.callbacks.onPeerStreamRemoved(id);
      }
    }

    for (const peer of peers) {
      if (peer.peerId === this.peerId) continue;
      this.peerMetaById.set(peer.peerId, { userId: peer.userId, name: peer.name });
      if (!this.rtcPeers.has(peer.peerId)) {
        const shouldInitiate = isPolitePeer(this.peerId, peer.peerId);
        const pc = this.ensureRtcConnection(peer.peerId, shouldInitiate);
        if (shouldInitiate) {
          void this.enqueuePeerSignal(peer.peerId, async () => {
            if (pc.signalingState === 'stable') {
              await this.createAndSendOptimizedOffer(peer.peerId, pc);
            }
          });
        }
      }
    }
  }

  private ensureRtcConnection(remotePeerId: string, createChannel: boolean): RTCPeerConnection {
    const existing = this.rtcPeers.get(remotePeerId);
    if (existing && existing.connectionState !== 'closed') return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.rtcPeers.set(remotePeerId, pc);

    if (this.localCallStream) {
      for (const track of this.localCallStream.getTracks()) {
        pc.addTrack(track, this.localCallStream);
      }
    }

    if (createChannel) {
      const dc = pc.createDataChannel('pulso-mesh', { ordered: true });
      this.bindDataChannel(remotePeerId, dc);
    }

    pc.ondatachannel = (ev) => {
      this.bindDataChannel(remotePeerId, ev.channel);
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        if (ev.candidate.candidate) {
          const parsed = extractIpFromCandidate(ev.candidate.candidate);
          if (parsed && parsed.scope !== 'loopback') {
            this.localCandidates.set(`${parsed.ip}:${parsed.type}`, parsed);
          }
        }
        this.sendSignal(remotePeerId, { candidate: ev.candidate.toJSON() });
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        try {
          pc.restartIce?.();
        } catch {
          // ignore
        }
      } else if (pc.iceConnectionState === 'disconnected') {
        window.setTimeout(() => {
          if (pc.iceConnectionState === 'disconnected' && pc.connectionState !== 'closed') {
            try {
              pc.restartIce?.();
            } catch {
              // ignore
            }
          }
        }, 1200);
      }
    };

    pc.ontrack = (ev) => {
      // Request minimal jitter-buffer delay for real-time voice clarity
      if (ev.receiver && 'playoutDelayHint' in ev.receiver) {
        try {
          (ev.receiver as RTCRtpReceiver & { playoutDelayHint?: number }).playoutDelayHint = 0;
        } catch {
          // ignore unsupported browser hint
        }
      }

      let merged = this.remoteMediaStreams.get(remotePeerId);
      if (!merged) {
        merged = new MediaStream();
        this.remoteMediaStreams.set(remotePeerId, merged);
      }
      const incomingStream = ev.streams && ev.streams[0];
      const tracksToAdd = incomingStream ? incomingStream.getTracks() : [ev.track];
      for (const track of tracksToAdd) {
        if (!merged.getTracks().some((t) => t.id === track.id)) {
          for (const existingTrack of merged.getTracks()) {
            if (existingTrack.kind === track.kind && existingTrack.readyState === 'ended') {
              merged.removeTrack(existingTrack);
            }
          }
          merged.addTrack(track);
        }
      }
      this.callbacks.onRemoteStream(remotePeerId, new MediaStream(merged.getTracks()));
    };

    return pc;
  }

  private bindDataChannel(remotePeerId: string, dc: RTCDataChannel): void {
    this.dataChannels.set(remotePeerId, dc);
    dc.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as {
          type?: string;
          eventId?: string;
          event?: MeshEventPayload;
          roomGroup?: GroupConfig;
          roomCode?: string;
          messageId?: string;
          attachmentId?: string;
          transferId?: string;
          chunkIndex?: number;
          totalChunks?: number;
          data?: string;
          callId?: string;
          userId?: string;
          packet?: string;
        };
        if (parsed.type === 'mesh:event' && parsed.event) {
          if (parsed.eventId && !recordSeenEventId(this.seenEventIds, parsed.eventId)) return;
          this.callbacks.onMeshEvent(parsed.event, remotePeerId, parsed.roomGroup);
        } else if (
          parsed.type === 'call:code-frame' &&
          typeof parsed.packet === 'string' &&
          parsed.packet
        ) {
          this.callbacks.onCallCodeFrame?.({
            callId: typeof parsed.callId === 'string' ? parsed.callId : '',
            roomCode: typeof parsed.roomCode === 'string' ? parsed.roomCode : undefined,
            fromPeerId: remotePeerId,
            userId: typeof parsed.userId === 'string' ? parsed.userId : undefined,
            packet: parsed.packet,
          });
        } else if (
          parsed.type === 'file:code-chunk' &&
          typeof parsed.transferId === 'string' &&
          typeof parsed.messageId === 'string' &&
          typeof parsed.attachmentId === 'string' &&
          typeof parsed.chunkIndex === 'number' &&
          typeof parsed.totalChunks === 'number' &&
          typeof parsed.data === 'string'
        ) {
          this.callbacks.onFileCodeChunk?.({
            roomCode: typeof parsed.roomCode === 'string' ? parsed.roomCode : undefined,
            messageId: parsed.messageId,
            attachmentId: parsed.attachmentId,
            transferId: parsed.transferId,
            chunkIndex: parsed.chunkIndex,
            totalChunks: parsed.totalChunks,
            data: parsed.data,
            fromPeerId: remotePeerId,
          });
        }
      } catch {
        // ignore malformed p2p frame
      }
    };
  }

  private async handleRemoteSignal(
    fromPeerId: string,
    signal: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }
  ): Promise<void> {
    if (!fromPeerId || !signal) return;
    await this.enqueuePeerSignal(fromPeerId, async () => {
      const pc = this.ensureRtcConnection(fromPeerId, false);
      const polite = isPolitePeer(this.peerId, fromPeerId);
      try {
        if (signal.sdp) {
          const offerCollision =
            signal.sdp.type === 'offer' && pc.signalingState !== 'stable';
          if (offerCollision && !polite) {
            return;
          }
          if (offerCollision && polite) {
            await pc.setLocalDescription({ type: 'rollback' });
          }
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          await this.flushPendingIceCandidates(fromPeerId, pc);

          if (signal.sdp.type === 'offer') {
            if (this.localCallStream) {
              await this.syncStreamTracksToPeer(pc, this.localCallStream);
            }
            const rawAnswer = await pc.createAnswer();
            const optimizedSdp = optimizeOpusSdp(rawAnswer.sdp);
            await pc.setLocalDescription({ type: 'answer', sdp: optimizedSdp || rawAnswer.sdp });
            this.sendSignal(fromPeerId, { sdp: pc.localDescription });
          }
        } else if (signal.candidate) {
          if (signal.candidate.candidate) {
            const parsed = extractIpFromCandidate(signal.candidate.candidate);
            if (parsed && parsed.scope !== 'loopback') {
              const list = this.remoteCandidatesByPeer.get(fromPeerId) || [];
              if (!list.some((x) => x.ip === parsed.ip && x.type === parsed.type)) {
                list.push(parsed);
                if (list.length > 12) list.shift();
                this.remoteCandidatesByPeer.set(fromPeerId, list);
              }
            }
          }
          if (!pc.remoteDescription || !pc.remoteDescription.type) {
            const list = this.pendingIceCandidates.get(fromPeerId) || [];
            if (list.length < 64) {
              list.push(signal.candidate);
              this.pendingIceCandidates.set(fromPeerId, list);
            }
          } else {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          }
        }
      } catch {
        // ignore transient ICE race
      }
    });
  }

  private sendSignal(targetPeerId: string, signal: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'webrtc:signal',
          targetPeerId,
          signal,
        })
      );
    }
  }
}

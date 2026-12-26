import type {
  ChatMessage,
  NeuralOptimizationMode,
  PeerNode,
  SocialPost,
  StoryItem,
} from '../types/app';
import { isMessageActive, isPostActive, isStoryActive } from './meshProtocol';

export interface NeuralWeights {
  latencyWeight: number;
  stabilityWeight: number;
  networkWeight: number;
  uptimeWeight: number;
  jitterPenaltyWeight: number;
  hostContinuityBias: number;
}

export const DEFAULT_NEURAL_WEIGHTS: NeuralWeights = {
  latencyWeight: 0.42,
  stabilityWeight: 0.24,
  networkWeight: 0.16,
  uptimeWeight: 0.18,
  jitterPenaltyWeight: 0.18,
  hostContinuityBias: 0.06,
};

export interface NeuralNodeMetrics {
  peerId: string;
  userId: string;
  name: string;
  deviceLabel: string;
  predictedLatencyMs: number;
  jitterMs: number;
  stabilityScore: number; // 0..1
  networkTierScore: number; // 0..1
  uptimeScore: number; // 0..1
  neuralScore: number; // 0..100
  role: 'primary-host' | 'warm-standby' | 'edge-node';
}

export type NeuralCallProfile =
  | 'ultra-hd'
  | 'balanced-hd'
  | 'low-latency-fluid'
  | 'audio-priority';

export interface NeuralTopologyPlan {
  mode: NeuralOptimizationMode;
  rankedNodes: NeuralNodeMetrics[];
  primaryHostPeerId: string | null;
  warmStandbyPeerId: string | null;
  shouldSwitchHost: boolean;
  heartbeatIntervalMs: number;
  recommendedCallProfile: NeuralCallProfile;
  recommendedVideoBitrateKbps: number;
  networkHealthScore: number; // 0..100
  summaryLabel: string;
}

export interface NeuralStoragePlan {
  activePostIds: string[];
  expiredPostIds: string[];
  activeStoryIds: string[];
  expiredStoryIds: string[];
  trimmedMessageCountByRoom: Record<string, number>;
  prefetchMediaUrls: string[];
  estimatedSavedItems: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

export function getNetworkTierScore(networkType?: string, deviceLabel?: string): number {
  const net = (networkType || '').toLowerCase();
  const dev = (deviceLabel || '').toLowerCase();
  let base = 0.72;
  if (net === 'ethernet') base = 0.98;
  else if (net === 'wifi') base = 0.88;
  else if (net === '4g' || net === '5g') base = 0.76;
  else if (net === '3g') base = 0.45;
  else if (net === '2g' || net === 'slow-2g') base = 0.2;

  if (dev.includes('pc') || dev.includes('mac') || dev.includes('desktop') || dev.includes('linux')) {
    base = clamp(base + 0.06, 0, 1);
  }
  return base;
}

export function predictEwmaLatency(samples: number[], fallbackMs = 55): {
  predictedMs: number;
  jitterMs: number;
} {
  const clean = samples.filter((n) => Number.isFinite(n) && n >= 0);
  if (clean.length === 0) {
    return { predictedMs: fallbackMs, jitterMs: 8 };
  }
  const alpha = 0.45;
  let ewma = clean[0];
  let devSum = 0;
  for (let i = 1; i < clean.length; i += 1) {
    const sample = clean[i];
    devSum += Math.abs(sample - ewma);
    ewma = alpha * sample + (1 - alpha) * ewma;
  }
  const jitterMs = clean.length > 1 ? Math.round(devSum / (clean.length - 1)) : 4;
  return {
    predictedMs: Math.round(ewma),
    jitterMs,
  };
}

export function computeNeuralNodeMetrics(
  peer: PeerNode,
  latencySamples: number[] = [],
  weights: NeuralWeights = DEFAULT_NEURAL_WEIGHTS,
  now = Date.now()
): NeuralNodeMetrics {
  const mergedSamples =
    typeof peer.latencyMs === 'number'
      ? [...latencySamples.slice(-7), peer.latencyMs]
      : latencySamples.slice(-8);
  const { predictedMs, jitterMs } = predictEwmaLatency(mergedSamples, peer.latencyMs ?? 55);

  const latencyFeature = clamp(1 - predictedMs / 350, 0, 1);
  const jitterPenalty = clamp(jitterMs / 120, 0, 1);

  const heartbeatAgeMs = Math.max(0, now - (peer.lastHeartbeat || now));
  const freshness = clamp(1 - heartbeatAgeMs / 22_000, 0, 1);
  const stabilityScore = clamp(freshness * 0.72 + (1 - jitterPenalty) * 0.28, 0, 1);

  const networkTierScore = getNetworkTierScore(peer.networkType, peer.deviceLabel);
  const uptimeSec = Math.max(0, (now - (peer.joinedAt || now)) / 1000);
  const uptimeScore = clamp(uptimeSec / 180, 0.25, 1);

  const linearActivation =
    weights.latencyWeight * (latencyFeature * 2 - 1) +
    weights.stabilityWeight * (stabilityScore * 2 - 1) +
    weights.networkWeight * (networkTierScore * 2 - 1) +
    weights.uptimeWeight * (uptimeScore * 2 - 1) -
    weights.jitterPenaltyWeight * jitterPenalty +
    (peer.isHost ? weights.hostContinuityBias : 0);

  const activated = sigmoid(linearActivation * 2.35);
  const neuralScore = Math.round(clamp(activated * 100, 1, 99));

  return {
    peerId: peer.peerId,
    userId: peer.userId,
    name: peer.name,
    deviceLabel: peer.deviceLabel,
    predictedLatencyMs: predictedMs,
    jitterMs,
    stabilityScore: Number(stabilityScore.toFixed(2)),
    networkTierScore: Number(networkTierScore.toFixed(2)),
    uptimeScore: Number(uptimeScore.toFixed(2)),
    neuralScore,
    role: 'edge-node',
  };
}

export function planNeuralMeshTopology(
  peers: PeerNode[],
  currentHostPeerId: string | null,
  mode: NeuralOptimizationMode = 'auto-neural',
  samplesByPeer: Record<string, number[]> = {},
  weights: NeuralWeights = DEFAULT_NEURAL_WEIGHTS,
  now = Date.now()
): NeuralTopologyPlan {
  if (peers.length === 0) {
    return {
      mode,
      rankedNodes: [],
      primaryHostPeerId: null,
      warmStandbyPeerId: null,
      shouldSwitchHost: false,
      heartbeatIntervalMs: mode === 'max-speed' ? 2400 : mode === 'eco-battery' ? 7500 : 3600,
      recommendedCallProfile: 'balanced-hd',
      recommendedVideoBitrateKbps: 1400,
      networkHealthScore: 100,
      summaryLabel: 'Dispositivo local pronto para hospedar a malha',
    };
  }

  const scored = peers
    .map((peer) => computeNeuralNodeMetrics(peer, samplesByPeer[peer.peerId] || [], weights, now))
    .sort((a, b) => {
      if (b.neuralScore !== a.neuralScore) return b.neuralScore - a.neuralScore;
      if (a.predictedLatencyMs !== b.predictedLatencyMs) {
        return a.predictedLatencyMs - b.predictedLatencyMs;
      }
      return a.peerId.localeCompare(b.peerId);
    });

  const bestNode = scored[0];
  const currentHostNode = currentHostPeerId
    ? scored.find((n) => n.peerId === currentHostPeerId)
    : undefined;

  // Hysteresis prevents rapid host flapping unless challenger beats current host clearly
  const switchMargin = mode === 'max-speed' ? 10 : 14;
  const shouldSwitchHost = Boolean(
    !currentHostNode ||
      (bestNode &&
        currentHostNode &&
        bestNode.peerId !== currentHostNode.peerId &&
        bestNode.neuralScore >= currentHostNode.neuralScore + switchMargin)
  );

  const primaryHostPeerId = shouldSwitchHost
    ? bestNode?.peerId ?? null
    : currentHostNode?.peerId ?? bestNode?.peerId ?? null;

  const standbyCandidate = scored.find((n) => n.peerId !== primaryHostPeerId) ?? null;
  const warmStandbyPeerId = standbyCandidate ? standbyCandidate.peerId : null;

  const rankedNodes: NeuralNodeMetrics[] = scored.map((node) => ({
    ...node,
    role:
      node.peerId === primaryHostPeerId
        ? 'primary-host'
        : node.peerId === warmStandbyPeerId
        ? 'warm-standby'
        : 'edge-node',
  }));

  const primaryNode = rankedNodes.find((n) => n.peerId === primaryHostPeerId) ?? rankedNodes[0];
  const avgScore = Math.round(
    rankedNodes.reduce((sum, n) => sum + n.neuralScore, 0) / rankedNodes.length
  );

  let heartbeatIntervalMs = 3600;
  if (mode === 'max-speed') {
    heartbeatIntervalMs = 2400;
  } else if (mode === 'eco-battery') {
    heartbeatIntervalMs = primaryNode.predictedLatencyMs > 160 ? 5500 : 8000;
  } else {
    if (primaryNode.predictedLatencyMs <= 45 && primaryNode.jitterMs <= 18) {
      heartbeatIntervalMs = 4500;
    } else if (primaryNode.predictedLatencyMs <= 120) {
      heartbeatIntervalMs = 3200;
    } else {
      heartbeatIntervalMs = 2600;
    }
  }

  let recommendedCallProfile: NeuralCallProfile = 'balanced-hd';
  let recommendedVideoBitrateKbps = 1500;

  if (mode === 'eco-battery') {
    recommendedCallProfile = 'low-latency-fluid';
    recommendedVideoBitrateKbps = 750;
  } else if (primaryNode.predictedLatencyMs <= 55 && primaryNode.jitterMs <= 20 && avgScore >= 72) {
    recommendedCallProfile = 'ultra-hd';
    recommendedVideoBitrateKbps = 2400;
  } else if (primaryNode.predictedLatencyMs <= 130 && avgScore >= 52) {
    recommendedCallProfile = 'balanced-hd';
    recommendedVideoBitrateKbps = 1400;
  } else if (primaryNode.predictedLatencyMs <= 240) {
    recommendedCallProfile = 'low-latency-fluid';
    recommendedVideoBitrateKbps = 650;
  } else {
    recommendedCallProfile = 'audio-priority';
    recommendedVideoBitrateKbps = 280;
  }

  const summaryLabel = standbyCandidate
    ? `Host: ${primaryNode.name} (${primaryNode.neuralScore} pts) · Reserva: ${standbyCandidate.name}`
    : `Host ativo: ${primaryNode.name} (${primaryNode.neuralScore} pts · ${primaryNode.predictedLatencyMs}ms)`;

  return {
    mode,
    rankedNodes,
    primaryHostPeerId,
    warmStandbyPeerId,
    shouldSwitchHost,
    heartbeatIntervalMs,
    recommendedCallProfile,
    recommendedVideoBitrateKbps,
    networkHealthScore: avgScore,
    summaryLabel,
  };
}

export function planNeuralStorageOptimization(
  posts: SocialPost[],
  stories: StoryItem[],
  messagesByRoom: Record<string, ChatMessage[]>,
  now = Date.now(),
  maxMessagesPerRoom = Number.POSITIVE_INFINITY
): NeuralStoragePlan {
  const activePostIds: string[] = [];
  const expiredPostIds: string[] = [];
  const prefetchMediaUrls: string[] = [];

  for (const post of posts) {
    if (isPostActive(post, now)) {
      activePostIds.push(post.id);
      if (prefetchMediaUrls.length < 10) {
        const url = post.mediaUrls?.[0] || post.mediaUrl;
        if (url && !url.startsWith('data:')) {
          prefetchMediaUrls.push(url);
        }
      }
    } else {
      expiredPostIds.push(post.id);
    }
  }

  const activeStoryIds: string[] = [];
  const expiredStoryIds: string[] = [];
  for (const st of stories) {
    if (isStoryActive(st, now)) activeStoryIds.push(st.id);
    else expiredStoryIds.push(st.id);
  }

  const trimmedMessageCountByRoom: Record<string, number> = {};
  let msgTrimTotal = 0;
  for (const [roomCode, list] of Object.entries(messagesByRoom)) {
    const expiredMsgs = list.filter((m) => !isMessageActive(m, now)).length;
    const activeCount = list.length - expiredMsgs;
    const capOverflow = Math.max(0, activeCount - maxMessagesPerRoom);
    const totalTrim = expiredMsgs + capOverflow;
    if (totalTrim > 0) {
      trimmedMessageCountByRoom[roomCode] = totalTrim;
      msgTrimTotal += totalTrim;
    }
  }

  return {
    activePostIds,
    expiredPostIds,
    activeStoryIds,
    expiredStoryIds,
    trimmedMessageCountByRoom,
    prefetchMediaUrls,
    estimatedSavedItems: expiredPostIds.length + expiredStoryIds.length + msgTrimTotal,
  };
}

export function adaptNeuralWeights(
  weights: NeuralWeights,
  peerSucceeded: boolean,
  node: NeuralNodeMetrics
): NeuralWeights {
  const lr = 0.015;
  const signal = peerSucceeded ? 1 : -1;
  const latFactor = clamp(1 - node.predictedLatencyMs / 350, 0, 1);

  const raw: NeuralWeights = {
    latencyWeight: clamp(weights.latencyWeight + lr * signal * (latFactor - 0.5), 0.25, 0.58),
    stabilityWeight: clamp(
      weights.stabilityWeight + lr * signal * (node.stabilityScore - 0.5),
      0.15,
      0.4
    ),
    networkWeight: clamp(
      weights.networkWeight + lr * signal * (node.networkTierScore - 0.5),
      0.08,
      0.3
    ),
    uptimeWeight: clamp(weights.uptimeWeight + lr * signal * (node.uptimeScore - 0.5), 0.08, 0.3),
    jitterPenaltyWeight: clamp(
      weights.jitterPenaltyWeight + (peerSucceeded ? -0.005 : 0.015),
      0.08,
      0.32
    ),
    hostContinuityBias: weights.hostContinuityBias,
  };

  const sumPos =
    raw.latencyWeight + raw.stabilityWeight + raw.networkWeight + raw.uptimeWeight || 1;
  return {
    latencyWeight: Number((raw.latencyWeight / sumPos).toFixed(3)),
    stabilityWeight: Number((raw.stabilityWeight / sumPos).toFixed(3)),
    networkWeight: Number((raw.networkWeight / sumPos).toFixed(3)),
    uptimeWeight: Number((raw.uptimeWeight / sumPos).toFixed(3)),
    jitterPenaltyWeight: Number(raw.jitterPenaltyWeight.toFixed(3)),
    hostContinuityBias: raw.hostContinuityBias,
  };
}

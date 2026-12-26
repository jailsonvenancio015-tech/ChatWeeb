import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NEURAL_WEIGHTS,
  adaptNeuralWeights,
  computeNeuralNodeMetrics,
  getNetworkTierScore,
  planNeuralMeshTopology,
  planNeuralStorageOptimization,
  predictEwmaLatency,
} from './neuralMeshEngine.ts';
import type { ChatMessage, PeerNode, SocialPost, StoryItem } from '../types/app.ts';

function makePeer(overrides: Partial<PeerNode> & { peerId: string; userId: string }): PeerNode {
  return {
    peerId: overrides.peerId,
    userId: overrides.userId,
    name: overrides.name ?? overrides.userId,
    handle: overrides.handle ?? overrides.userId,
    avatarUrl: '',
    joinedAt: overrides.joinedAt ?? 1_000,
    lastHeartbeat: overrides.lastHeartbeat ?? 100_000,
    latencyMs: overrides.latencyMs ?? 45,
    isHost: overrides.isHost ?? false,
    connectionType: overrides.connectionType ?? 'webrtc',
    deviceLabel: overrides.deviceLabel ?? 'Desktop Linux',
    networkType: overrides.networkType ?? 'wifi',
  };
}

test('predictEwmaLatency computes smoothed latency and jitter variance', () => {
  const fallback = predictEwmaLatency([], 60);
  assert.equal(fallback.predictedMs, 60);
  assert.equal(fallback.jitterMs, 8);

  const steady = predictEwmaLatency([20, 22, 21, 19, 20]);
  assert.equal(steady.predictedMs >= 19 && steady.predictedMs <= 22, true);
  assert.equal(steady.jitterMs <= 3, true);

  const spiky = predictEwmaLatency([20, 180, 25, 220]);
  assert.equal(spiky.jitterMs > 50, true);
  assert.equal(spiky.predictedMs > steady.predictedMs, true);
});

test('getNetworkTierScore ranks ethernet > wifi > 4g > 3g > 2g and boosts desktops', () => {
  const ethPc = getNetworkTierScore('ethernet', 'Desktop Windows');
  const wifiMobile = getNetworkTierScore('wifi', 'iPhone Mobile');
  const mobile4g = getNetworkTierScore('4g', 'Android');
  const mobile3g = getNetworkTierScore('3g', 'Android');
  const mobile2g = getNetworkTierScore('2g', 'Android');

  assert.equal(ethPc > wifiMobile, true);
  assert.equal(wifiMobile > mobile4g, true);
  assert.equal(mobile4g > mobile3g, true);
  assert.equal(mobile3g > mobile2g, true);
});

test('planNeuralMeshTopology elects optimal primary host, warm standby, and hysteresis against flapping', () => {
  const now = 200_000;
  const peers: PeerNode[] = [
    makePeer({
      peerId: 'p-host',
      userId: 'u1',
      name: 'Host Atual',
      isHost: true,
      connectionType: 'host',
      latencyMs: 36,
      networkType: 'wifi',
      joinedAt: 10_000,
      lastHeartbeat: now - 1000,
    }),
    makePeer({
      peerId: 'p-near',
      userId: 'u2',
      name: 'Quase Igual',
      latencyMs: 32,
      networkType: 'wifi',
      joinedAt: 15_000,
      lastHeartbeat: now - 1000,
    }),
    makePeer({
      peerId: 'p-slow',
      userId: 'u3',
      name: 'Lento 3G',
      latencyMs: 280,
      networkType: '3g',
      deviceLabel: 'Mobile Android',
      joinedAt: 5_000,
      lastHeartbeat: now - 8000,
    }),
  ];

  // Small difference should NOT trigger a host switch (hysteresis)
  const stablePlan = planNeuralMeshTopology(peers, 'p-host', 'auto-neural', {}, DEFAULT_NEURAL_WEIGHTS, now);
  assert.equal(stablePlan.primaryHostPeerId, 'p-host');
  assert.equal(stablePlan.shouldSwitchHost, false);
  assert.equal(stablePlan.warmStandbyPeerId, 'p-near');
  assert.equal(stablePlan.rankedNodes.find((n) => n.peerId === 'p-host')?.role, 'primary-host');
  assert.equal(stablePlan.rankedNodes.find((n) => n.peerId === 'p-near')?.role, 'warm-standby');
  assert.equal(stablePlan.rankedNodes.find((n) => n.peerId === 'p-slow')?.role, 'edge-node');

  // If current host degrades severely while another peer is fast ethernet, switch host
  const degradedPeers: PeerNode[] = [
    makePeer({
      peerId: 'p-host',
      userId: 'u1',
      name: 'Host Degradado',
      isHost: true,
      connectionType: 'host',
      latencyMs: 320,
      networkType: '3g',
      deviceLabel: 'Mobile',
      lastHeartbeat: now - 16_000,
    }),
    makePeer({
      peerId: 'p-fiber',
      userId: 'u2',
      name: 'Fibra PC',
      latencyMs: 14,
      networkType: 'ethernet',
      deviceLabel: 'PC Desktop',
      joinedAt: 10_000,
      lastHeartbeat: now - 500,
    }),
  ];

  const failoverPlan = planNeuralMeshTopology(
    degradedPeers,
    'p-host',
    'auto-neural',
    { 'p-host': [280, 310, 340], 'p-fiber': [15, 14, 13] },
    DEFAULT_NEURAL_WEIGHTS,
    now
  );
  assert.equal(failoverPlan.shouldSwitchHost, true);
  assert.equal(failoverPlan.primaryHostPeerId, 'p-fiber');
  assert.equal(failoverPlan.warmStandbyPeerId, 'p-host');
  assert.equal(failoverPlan.recommendedCallProfile, 'balanced-hd');
});

test('planNeuralMeshTopology tunes heartbeat and call profile by optimization mode', () => {
  const now = 250_000;
  const fastPeer = makePeer({
    peerId: 'p-1',
    userId: 'u1',
    name: 'Fibra',
    isHost: true,
    latencyMs: 16,
    networkType: 'ethernet',
    joinedAt: 10_000,
    lastHeartbeat: now - 500,
  });

  const maxSpeed = planNeuralMeshTopology([fastPeer], 'p-1', 'max-speed', { 'p-1': [16, 17, 16] }, DEFAULT_NEURAL_WEIGHTS, now);
  const eco = planNeuralMeshTopology([fastPeer], 'p-1', 'eco-battery', { 'p-1': [16, 17, 16] }, DEFAULT_NEURAL_WEIGHTS, now);
  const auto = planNeuralMeshTopology([fastPeer], 'p-1', 'auto-neural', { 'p-1': [16, 17, 16] }, DEFAULT_NEURAL_WEIGHTS, now);

  assert.equal(maxSpeed.heartbeatIntervalMs < eco.heartbeatIntervalMs, true);
  assert.equal(auto.recommendedCallProfile, 'ultra-hd');
  assert.equal(auto.recommendedVideoBitrateKbps, 2400);
  assert.equal(eco.recommendedCallProfile, 'low-latency-fluid');
  assert.equal(eco.recommendedVideoBitrateKbps, 750);
});

test('planNeuralStorageOptimization detects expired items, room cap overflow, and prefetch URLs', () => {
  const now = 100_000;
  const posts: SocialPost[] = [
    {
      id: 'p-active',
      authorId: 'u1',
      kind: 'media',
      mediaType: 'video',
      mediaUrl: '/api/media/vid1.mp4',
      filterId: 'original',
      caption: 'Ativo',
      timestamp: 50_000,
      likedBy: [],
      savedBy: [],
      repostedBy: [],
      comments: [],
    },
    {
      id: 'p-expired',
      authorId: 'u1',
      kind: 'text',
      filterId: 'original',
      caption: 'Expirado',
      timestamp: 10_000,
      expiresAt: 80_000,
      likedBy: [],
      savedBy: [],
      repostedBy: [],
      comments: [],
    },
  ];
  const stories: StoryItem[] = [
    { id: 's-ok', authorId: 'u1', kind: 'text', filterId: 'original', timestamp: 50_000, expiresAt: 120_000, viewedBy: [] },
    { id: 's-exp', authorId: 'u1', kind: 'text', filterId: 'original', timestamp: 10_000, expiresAt: 90_000, viewedBy: [] },
  ];
  const makeMsg = (id: string, expiresAt?: number): ChatMessage => ({
    id,
    roomCode: 'R1',
    senderId: 'u1',
    senderName: 'U1',
    senderHandle: 'u1',
    senderAvatar: '',
    text: id,
    timestamp: 50_000,
    expiresAt,
    textStyle: 'normal',
    bubbleEffect: 'none',
    screenEffect: 'none',
    attachments: [],
    reactions: {},
    deliveredTo: [],
    readBy: [],
  });

  const plan = planNeuralStorageOptimization(
    posts,
    stories,
    { R1: [makeMsg('m1'), makeMsg('m2'), makeMsg('m3', 90_000), makeMsg('m4')] },
    now,
    2
  );

  assert.deepEqual(plan.activePostIds, ['p-active']);
  assert.deepEqual(plan.expiredPostIds, ['p-expired']);
  assert.deepEqual(plan.activeStoryIds, ['s-ok']);
  assert.deepEqual(plan.expiredStoryIds, ['s-exp']);
  assert.equal(plan.trimmedMessageCountByRoom.R1, 2); // 1 expired + 1 overflow beyond cap 2
  assert.deepEqual(plan.prefetchMediaUrls, ['/api/media/vid1.mp4']);
  assert.equal(plan.estimatedSavedItems, 4);
});

test('adaptNeuralWeights keeps positive weights normalized and adapts jitter penalty', () => {
  const peer = makePeer({ peerId: 'p1', userId: 'u1', latencyMs: 120, networkType: 'wifi' });
  const metrics = computeNeuralNodeMetrics(peer, [80, 140], DEFAULT_NEURAL_WEIGHTS, 120_000);

  const afterFailure = adaptNeuralWeights(DEFAULT_NEURAL_WEIGHTS, false, metrics);
  const sum =
    afterFailure.latencyWeight +
    afterFailure.stabilityWeight +
    afterFailure.networkWeight +
    afterFailure.uptimeWeight;
  assert.equal(Math.abs(sum - 1) <= 0.01, true);
  assert.equal(afterFailure.jitterPenaltyWeight >= DEFAULT_NEURAL_WEIGHTS.jitterPenaltyWeight, true);
});

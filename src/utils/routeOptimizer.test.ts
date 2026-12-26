import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyIpScope,
  extractIpFromCandidate,
  formatRouteBadgeShort,
  getSubnetPrefix,
  isSameWifiSubnet,
  selectBestRoute,
  validateManualLanEndpoint,
} from './routeOptimizer.ts';

test('classifyIpScope distinguishes LAN, mDNS, loopback, public, and invalid values', () => {
  assert.equal(classifyIpScope('192.168.1.42'), 'lan');
  assert.equal(classifyIpScope('10.0.0.8'), 'lan');
  assert.equal(classifyIpScope('172.20.10.2'), 'lan');
  assert.equal(classifyIpScope('172.32.0.1'), 'public');
  assert.equal(classifyIpScope('169.254.12.3'), 'lan');
  assert.equal(classifyIpScope('abc123.local'), 'mdns');
  assert.equal(classifyIpScope('127.0.0.1'), 'loopback');
  assert.equal(classifyIpScope('8.8.8.8'), 'public');
  assert.equal(classifyIpScope('999.1.1.1'), 'unknown');
  assert.equal(getSubnetPrefix('192.168.0.15'), '192.168.0');
  assert.equal(getSubnetPrefix('8.8.8.8'), null);
});

test('extractIpFromCandidate parses host LAN and srflx SDP lines accurately', () => {
  const lan = extractIpFromCandidate(
    'candidate:842163049 1 udp 2122260223 192.168.1.18 54321 typ host generation 0'
  );
  assert.ok(lan);
  assert.equal(lan.ip, '192.168.1.18');
  assert.equal(lan.port, 54321);
  assert.equal(lan.type, 'host');
  assert.equal(lan.scope, 'lan');
  assert.equal(lan.subnetPrefix, '192.168.1');

  const peerSame = extractIpFromCandidate(
    'candidate:111 1 udp 2122260223 192.168.1.55 60000 typ host generation 0'
  );
  const peerDiff = extractIpFromCandidate(
    'candidate:222 1 udp 2122260223 192.168.2.55 60000 typ host generation 0'
  );
  assert.ok(peerSame && peerDiff);
  assert.equal(isSameWifiSubnet(lan, peerSame), true);
  assert.equal(isSameWifiSubnet(lan, peerDiff), false);

  assert.equal(extractIpFromCandidate('bad line'), null);
});

test('selectBestRoute automatically picks LAN Wi-Fi P2P > Direct P2P > WebSocket > HTTP fallback', () => {
  const lan = selectBestRoute({
    wsConnected: true,
    wsLatencyMs: 28,
    preferWifiP2P: true,
    peerRoutes: [
      {
        peerId: 'p1',
        userId: 'u1',
        name: 'Maria',
        dataChannelOpen: true,
        candidateType: 'host',
        localIpScope: 'lan',
        remoteIpScope: 'lan',
        localSubnetPrefix: '192.168.1',
        sameWifiSubnet: true,
        rttMs: 4,
      },
    ],
  });
  assert.equal(lan.kind, 'lan-wifi-p2p');
  assert.equal(formatRouteBadgeShort(lan.kind), 'Wi-Fi P2P');

  const p2p = selectBestRoute({
    wsConnected: true,
    wsLatencyMs: 32,
    preferWifiP2P: true,
    peerRoutes: [
      {
        peerId: 'p2',
        userId: 'u2',
        name: 'João',
        dataChannelOpen: true,
        candidateType: 'srflx',
        localIpScope: 'public',
        remoteIpScope: 'public',
        localSubnetPrefix: null,
        sameWifiSubnet: false,
        rttMs: 19,
      },
    ],
  });
  assert.equal(p2p.kind, 'direct-p2p');

  const wsOnly = selectBestRoute({
    wsConnected: true,
    wsLatencyMs: 14,
    preferWifiP2P: false,
    peerRoutes: [
      {
        peerId: 'p1',
        userId: 'u1',
        name: 'Maria',
        dataChannelOpen: true,
        candidateType: 'host',
        localIpScope: 'lan',
        remoteIpScope: 'lan',
        localSubnetPrefix: '192.168.1',
        sameWifiSubnet: true,
        rttMs: 4,
      },
    ],
  });
  assert.equal(wsOnly.kind, 'relay-ws');

  const http = selectBestRoute({
    wsConnected: false,
    wsLatencyMs: null,
    peerRoutes: [],
  });
  assert.equal(http.kind, 'http-fallback');
});

test('validateManualLanEndpoint allows private LAN/mDNS/loopback and blocks public hosts', () => {
  assert.deepEqual(validateManualLanEndpoint('192.168.0.25:3000'), {
    ok: true,
    normalized: 'http://192.168.0.25:3000',
  });
  assert.deepEqual(validateManualLanEndpoint('http://meu-pc.local:3000'), {
    ok: true,
    normalized: 'http://meu-pc.local:3000',
  });
  assert.equal(validateManualLanEndpoint('example.com').ok, false);
  assert.equal(validateManualLanEndpoint('8.8.8.8:3000').ok, false);
  assert.equal(validateManualLanEndpoint('').ok, false);
});

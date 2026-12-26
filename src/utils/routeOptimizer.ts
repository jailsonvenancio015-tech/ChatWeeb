export type ConnectionRouteKind =
  | 'lan-wifi-p2p'
  | 'direct-p2p'
  | 'relay-ws'
  | 'http-fallback';

export type IpScope = 'lan' | 'mdns' | 'loopback' | 'public' | 'unknown';

export interface ParsedIceCandidateInfo {
  ip: string;
  port: number | null;
  type: 'host' | 'srflx' | 'prflx' | 'relay' | 'unknown';
  protocol: string;
  scope: IpScope;
  subnetPrefix: string | null;
}

export interface PeerRouteSnapshot {
  peerId: string;
  userId: string;
  name: string;
  dataChannelOpen: boolean;
  candidateType: 'host' | 'srflx' | 'prflx' | 'relay' | 'unknown';
  localIpScope: IpScope;
  remoteIpScope: IpScope;
  localSubnetPrefix: string | null;
  sameWifiSubnet: boolean;
  rttMs: number | null;
}

export interface NetworkDiagnostics {
  activeRoute: ConnectionRouteKind;
  routeLabel: string;
  routeDescription: string;
  wsConnected: boolean;
  wsLatencyMs: number | null;
  wsJitterMs: number | null;
  openDataChannels: number;
  totalRtcPeers: number;
  localCandidates: ParsedIceCandidateInfo[];
  sameWifiPeersCount: number;
  peerRoutes: PeerRouteSnapshot[];
  queuedEvents: number;
  lastOptimizedAt: number;
  wifiHintEnabled: boolean;
}

export interface RouteDecision {
  kind: ConnectionRouteKind;
  label: string;
  description: string;
  score: number;
}

export function classifyIpScope(rawIp: string): IpScope {
  const ip = String(rawIp || '').trim().toLowerCase();
  if (!ip) return 'unknown';
  if (ip.endsWith('.local')) return 'mdns';
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return 'loopback';

  // IPv4 private / RFC1918 + link-local
  const ipv4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a > 255 || b > 255 || Number(ipv4[3]) > 255 || Number(ipv4[4]) > 255) {
      return 'unknown';
    }
    if (a === 10) return 'lan';
    if (a === 192 && b === 168) return 'lan';
    if (a === 172 && b >= 16 && b <= 31) return 'lan';
    if (a === 169 && b === 254) return 'lan';
    if (a === 127) return 'loopback';
    return 'public';
  }

  // IPv6 private / link-local
  if (ip.includes(':')) {
    if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) {
      return 'lan';
    }
    return 'public';
  }
  return 'unknown';
}

export function getSubnetPrefix(rawIp: string): string | null {
  const scope = classifyIpScope(rawIp);
  if (scope !== 'lan') return null;
  const ipv4 = String(rawIp || '').trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (!ipv4) return null;
  return `${ipv4[1]}.${ipv4[2]}.${ipv4[3]}`;
}

export function extractIpFromCandidate(candidateLine: string): ParsedIceCandidateInfo | null {
  const line = String(candidateLine || '').trim();
  if (!line) return null;
  const parts = line.split(/\s+/);
  // Standard SDP candidate format: candidate:foundation component protocol priority ip port typ type ...
  if (parts.length < 8) return null;
  const protocol = (parts[2] || '').toLowerCase();
  const ip = parts[4] || '';
  const portNum = Number(parts[5]);
  const typIdx = parts.indexOf('typ');
  const rawType = typIdx >= 0 ? (parts[typIdx + 1] || '').toLowerCase() : 'unknown';
  const type: ParsedIceCandidateInfo['type'] =
    rawType === 'host' || rawType === 'srflx' || rawType === 'prflx' || rawType === 'relay'
      ? rawType
      : 'unknown';
  const scope = classifyIpScope(ip);
  return {
    ip,
    port: Number.isFinite(portNum) && portNum > 0 ? portNum : null,
    type,
    protocol: protocol || 'udp',
    scope,
    subnetPrefix: getSubnetPrefix(ip),
  };
}

export function isSameWifiSubnet(
  local: ParsedIceCandidateInfo,
  remote: ParsedIceCandidateInfo
): boolean {
  if (local.subnetPrefix && remote.subnetPrefix) {
    return local.subnetPrefix === remote.subnetPrefix;
  }
  if (local.scope === 'mdns' && remote.scope === 'mdns' && local.type === 'host' && remote.type === 'host') {
    return true;
  }
  return false;
}

export function selectBestRoute(params: {
  wsConnected: boolean;
  wsLatencyMs: number | null;
  peerRoutes: PeerRouteSnapshot[];
  preferWifiP2P?: boolean;
}): RouteDecision {
  const preferWifi = params.preferWifiP2P !== false;
  const lanPeers = params.peerRoutes.filter(
    (p) =>
      p.dataChannelOpen &&
      (p.sameWifiSubnet ||
        (p.candidateType === 'host' && (p.localIpScope === 'lan' || p.localIpScope === 'mdns')))
  );
  const directP2PPeers = params.peerRoutes.filter(
    (p) => p.dataChannelOpen && (p.candidateType === 'srflx' || p.candidateType === 'prflx' || p.candidateType === 'host')
  );

  if (preferWifi && lanPeers.length > 0) {
    const bestLanRtt = lanPeers
      .map((p) => p.rttMs)
      .filter((v): v is number => typeof v === 'number')
      .sort((a, b) => a - b)[0];
    return {
      kind: 'lan-wifi-p2p',
      label: 'Wi-Fi Local / P2P Direto',
      description:
        bestLanRtt !== undefined
          ? `Dispositivos conectados direto na mesma rede local (~${bestLanRtt}ms).`
          : 'Conexão direta via WebRTC na rede Wi-Fi local (menor latência).',
      score: 100,
    };
  }

  if (preferWifi && directP2PPeers.length > 0) {
    const bestP2PRtt = directP2PPeers
      .map((p) => p.rttMs)
      .filter((v): v is number => typeof v === 'number')
      .sort((a, b) => a - b)[0];
    return {
      kind: 'direct-p2p',
      label: 'P2P Direto (WebRTC)',
      description:
        bestP2PRtt !== undefined
          ? `Canal direto ativo entre dispositivos (~${bestP2PRtt}ms) com apoio do WebSocket.`
          : 'Canal P2P direto ativo com redundância instantânea pelo WebSocket.',
      score: 90,
    };
  }

  if (params.wsConnected) {
    return {
      kind: 'relay-ws',
      label: 'WebSocket Tempo Real',
      description:
        typeof params.wsLatencyMs === 'number'
          ? `Rota estável de baixa latência ativa (${params.wsLatencyMs}ms) com TCP sem atraso.`
          : 'Rota estável de baixa latência ativa com entrega instantânea.',
      score: 78,
    };
  }

  return {
    kind: 'http-fallback',
    label: 'Contingência HTTP',
    description: 'Reconectando o canal em tempo real. Mensagens continuam sendo salvas e enviadas.',
    score: 40,
  };
}

export function validateManualLanEndpoint(raw: string): { ok: true; normalized: string } | { ok: false; error: string } {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { ok: false, error: 'Informe um IP ou endereço local (ex: 192.168.0.15:3000).' };
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return { ok: false, error: 'Use apenas endereço HTTP/HTTPS local.' };
    }
    const scope = classifyIpScope(u.hostname);
    if (scope !== 'lan' && scope !== 'mdns' && scope !== 'loopback') {
      return { ok: false, error: 'Por segurança, informe um IP da rede local (ex: 192.168.x.x, 10.x.x.x ou .local).' };
    }
    return { ok: true, normalized: u.origin };
  } catch {
    return { ok: false, error: 'Endereço inválido. Exemplo: 192.168.1.20:3000' };
  }
}

export function formatRouteBadgeShort(kind: ConnectionRouteKind): string {
  switch (kind) {
    case 'lan-wifi-p2p':
      return 'Wi-Fi P2P';
    case 'direct-p2p':
      return 'P2P Direto';
    case 'relay-ws':
      return 'WebSocket';
    case 'http-fallback':
      return 'HTTP';
  }
}

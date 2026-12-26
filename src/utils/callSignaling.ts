export interface CallReactionEvent {
  id: string;
  callId: string;
  peerId: string;
  userId: string;
  userName: string;
  emoji: string;
  timestamp: number;
}

export interface CallChatMessage {
  id: string;
  callId: string;
  peerId: string;
  userId: string;
  userName: string;
  text: string;
  timestamp: number;
}

export const ALLOWED_CALL_REACTIONS = ['👍', '❤️', '😂', '👏', '🔥', '🎉', '✋'] as const;

/**
 * Optimizes an SDP description for low-latency, full-duplex real-time voice
 * by tuning Opus fmtp parameters:
 * - minptime=10: reduces packetization delay for faster audio arrival
 * - useinbandfec=1: recovers lost packets over Wi-Fi / mobile networks
 * - usedtx=0: avoids clipping the start of spoken words
 * - maxaveragebitrate=48000: crisp wideband speech without excessive bandwidth
 * - stereo=0: mono speech keeps CPU and upload bandwidth minimal
 */
export function optimizeOpusSdp(sdp: string | undefined): string {
  if (!sdp || typeof sdp !== 'string') return '';
  const lines = sdp.split(/\r\n/);
  let opusPayload: string | null = null;

  for (const line of lines) {
    const match = line.match(/^a=rtpmap:(\d+)\s+opus\/48000/i);
    if (match) {
      opusPayload = match[1];
      break;
    }
  }

  if (!opusPayload) return sdp;

  const desiredParams: Record<string, string> = {
    minptime: '10',
    useinbandfec: '1',
    usedtx: '0',
    maxaveragebitrate: '48000',
    stereo: '0',
    'sprop-stereo': '0',
  };

  let foundFmtp = false;
  const fmtpPrefix = `a=fmtp:${opusPayload} `;
  const updatedLines = lines.map((line) => {
    if (!line.startsWith(fmtpPrefix)) return line;
    foundFmtp = true;
    const rawParams = line.slice(fmtpPrefix.length).trim();
    const map = new Map<string, string>();
    if (rawParams) {
      for (const token of rawParams.split(';')) {
        const trimmed = token.trim();
        if (!trimmed) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) {
          map.set(trimmed, '');
        } else {
          map.set(trimmed.slice(0, eqIdx).trim(), trimmed.slice(eqIdx + 1).trim());
        }
      }
    }
    for (const [k, v] of Object.entries(desiredParams)) {
      map.set(k, v);
    }
    const serialized = Array.from(map.entries())
      .map(([k, v]) => (v === '' ? k : `${k}=${v}`))
      .join(';');
    return `${fmtpPrefix}${serialized}`;
  });

  if (!foundFmtp) {
    const rtpmapIdx = updatedLines.findIndex((line) =>
      line.startsWith(`a=rtpmap:${opusPayload} `)
    );
    if (rtpmapIdx >= 0) {
      const serialized = Object.entries(desiredParams)
        .map(([k, v]) => `${k}=${v}`)
        .join(';');
      updatedLines.splice(rtpmapIdx + 1, 0, `${fmtpPrefix}${serialized}`);
    }
  }

  return updatedLines.join('\r\n');
}

/**
 * Decides whether a remote `call:end` / `call:reject` should close the entire
 * local call or merely remove that single departing peer (essential for group calls).
 */
export function shouldCloseWholeCall(params: {
  isDmRoom: boolean;
  remainingParticipantIds: string[];
  localUserId: string;
  remoteUserId?: string;
}): boolean {
  if (params.isDmRoom) return true;
  if (!params.remoteUserId) return true;
  const others = params.remainingParticipantIds.filter(
    (id) => id && id !== params.localUserId && id !== params.remoteUserId
  );
  return others.length === 0;
}

export function sanitizeCallReaction(input: {
  id?: string;
  callId?: string;
  peerId?: string;
  userId?: string;
  userName?: string;
  emoji?: string;
  timestamp?: number;
}): CallReactionEvent | null {
  const emoji = typeof input.emoji === 'string' ? input.emoji.trim() : '';
  if (!ALLOWED_CALL_REACTIONS.includes(emoji as (typeof ALLOWED_CALL_REACTIONS)[number])) {
    return null;
  }
  const callId = typeof input.callId === 'string' ? input.callId.trim() : '';
  if (!callId) return null;
  return {
    id: input.id || `react-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    callId,
    peerId: typeof input.peerId === 'string' ? input.peerId : '',
    userId: typeof input.userId === 'string' ? input.userId : '',
    userName: (typeof input.userName === 'string' ? input.userName.trim() : '') || 'Participante',
    emoji,
    timestamp: typeof input.timestamp === 'number' ? input.timestamp : Date.now(),
  };
}

export function sanitizeCallChatMessage(input: {
  id?: string;
  callId?: string;
  peerId?: string;
  userId?: string;
  userName?: string;
  text?: string;
  timestamp?: number;
}): CallChatMessage | null {
  const text = typeof input.text === 'string' ? input.text.trim().slice(0, 500) : '';
  const callId = typeof input.callId === 'string' ? input.callId.trim() : '';
  if (!text || !callId) return null;
  return {
    id: input.id || `cmsg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    callId,
    peerId: typeof input.peerId === 'string' ? input.peerId : '',
    userId: typeof input.userId === 'string' ? input.userId : '',
    userName: (typeof input.userName === 'string' ? input.userName.trim() : '') || 'Participante',
    text,
    timestamp: typeof input.timestamp === 'number' ? input.timestamp : Date.now(),
  };
}

/**
 * Deterministic perfect-negotiation politeness tie-breaker.
 * Exactly one side of every peer pair is polite.
 */
export function isPolitePeer(localPeerId: string, remotePeerId: string): boolean {
  return localPeerId.localeCompare(remotePeerId) < 0;
}

/**
 * Merges and deduplicates unique remote peerIds for signaling/attachments.
 */
export function mergeUniquePeerIds(
  ...groups: Array<Array<string | undefined | null> | undefined>
): string[] {
  const out = new Set<string>();
  for (const grp of groups) {
    if (!grp) continue;
    for (const id of grp) {
      if (typeof id === 'string' && id.trim()) {
        out.add(id.trim());
      }
    }
  }
  return Array.from(out);
}

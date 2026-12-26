export interface TextSegment {
  type: 'text' | 'mention' | 'hashtag' | 'url';
  value: string;
  href?: string;
}

export interface LinkPreviewData {
  ok: boolean;
  url: string;
  hostname: string;
  title: string;
  description: string;
  image?: string;
  fallback?: boolean;
}

const TOKEN_REGEX =
  /((?:https?:\/\/|www\.)[^\s<>()"'`]+|@[a-zA-Z0-9._-]+|#[a-zA-Z0-9_À-ÿ]+)/gi;

const TRAILING_PUNCTUATION_REGEX = /[.,;:!?)\]}>'"]+$/;

/**
 * Normalizes a detected URL (`https://...`, `http://...`, or `www....`)
 * and guarantees only `http:` or `https:` schemes are accepted.
 */
export function normalizeExternalUrl(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  // Reject dangerous schemes explicitly
  if (/^(javascript|data|vbscript|file|ftp|blob):/i.test(trimmed)) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^www\./i.test(trimmed)
    ? `https://${trimmed}`
    : null;

  if (!candidate) return null;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      // Allow localhost only when strictly non-SSRF client display, or keep clean domain validation
      if (parsed.hostname !== 'localhost') return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Extracts deduplicated, safe external HTTP(S) URLs from message/caption text.
 */
export function extractUrlsFromText(text: string): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const results: string[] = [];
  const regex = new RegExp(TOKEN_REGEX.source, 'gi');
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const token = match[0];
    if (!/^(https?:\/\/|www\.)/i.test(token)) continue;
    const stripped = stripTrailingUrlPunctuation(token);
    const normalized = normalizeExternalUrl(stripped.url);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      results.push(normalized);
    }
  }
  return results;
}

function stripTrailingUrlPunctuation(token: string): { url: string; trailing: string } {
  let url = token;
  let trailing = '';
  while (url.length > 0 && TRAILING_PUNCTUATION_REGEX.test(url)) {
    const lastChar = url[url.length - 1];
    // Preserve balanced closing parenthesis inside Wikipedia/URL paths like `(v2)`
    if (lastChar === ')') {
      const opens = (url.match(/\(/g) || []).length;
      const closes = (url.match(/\)/g) || []).length;
      if (closes <= opens) break;
    }
    trailing = lastChar + trailing;
    url = url.slice(0, -1);
  }
  return { url, trailing };
}

/**
 * Splits rich text into ordered segments: plain text, `@mentions`, `#hashtags`, and `url` links.
 */
export function parseRichTextSegments(text: string): TextSegment[] {
  if (!text) return [];
  const segments: TextSegment[] = [];
  const regex = new RegExp(TOKEN_REGEX.source, 'gi');
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        value: text.slice(lastIndex, match.index),
      });
    }

    const rawToken = match[0];
    if (/^(https?:\/\/|www\.)/i.test(rawToken)) {
      const { url, trailing } = stripTrailingUrlPunctuation(rawToken);
      const normalized = normalizeExternalUrl(url);
      if (normalized) {
        segments.push({
          type: 'url',
          value: url,
          href: normalized,
        });
        if (trailing) {
          segments.push({ type: 'text', value: trailing });
        }
      } else {
        segments.push({ type: 'text', value: rawToken });
      }
    } else if (rawToken.startsWith('@') && rawToken.length > 1) {
      segments.push({
        type: 'mention',
        value: rawToken,
      });
    } else if (rawToken.startsWith('#') && rawToken.length > 1) {
      segments.push({
        type: 'hashtag',
        value: rawToken,
      });
    } else {
      segments.push({ type: 'text', value: rawToken });
    }

    lastIndex = match.index + rawToken.length;
  }

  if (lastIndex < text.length) {
    segments.push({
      type: 'text',
      value: text.slice(lastIndex),
    });
  }

  return segments;
}

/**
 * Checks whether an IP address or hostname is loopback, private, link-local,
 * CGNAT, multicast, or unspecified — used for SSRF hardening.
 */
export function isPrivateOrLoopbackHost(hostOrIp: string): boolean {
  const clean = String(hostOrIp || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');

  if (!clean) return true;
  if (
    clean === 'localhost' ||
    clean.endsWith('.localhost') ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    clean === 'metadata.google.internal'
  ) {
    return true;
  }

  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1
  const v4Target = clean.startsWith('::ffff:') ? clean.slice(7) : clean;

  // IPv4 dotted quad check
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v4Target);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((n) => Number(n));
    if (octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) return true;
    const [a, b] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  // IPv6 check
  if (clean.includes(':')) {
    if (clean === '::' || clean === '::1') return true;
    if (/^(fe8|fe9|fea|feb)/i.test(clean)) return true; // fe80::/10 link-local
    if (/^(fc|fd)/i.test(clean)) return true; // fc00::/7 ULA private
    if (/^ff/i.test(clean)) return true; // multicast
    // Hex-encoded IPv4-mapped IPv6 like ::ffff:7f00:1
    if (clean.startsWith('::ffff:')) return true;
  }

  return false;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function stripAllHtml(input: string): string {
  return decodeHtmlEntities(input.replace(/<[^>]*>/g, ' '));
}

function extractMetaAttribute(html: string, key: string): string {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tagRegex = new RegExp(
    `<meta\\b(?:[^>"']|"[^"]*"|'[^']*')*(?:property|name)=["']${escaped}["'](?:[^>"']|"[^"]*"|'[^']*')*>`,
    'i'
  );
  const tagMatch = tagRegex.exec(html);
  if (!tagMatch) return '';
  const contentMatch = /content=(?:"([^"]*)"|'([^']*)')/i.exec(tagMatch[0]);
  const rawVal = contentMatch ? contentMatch[1] ?? contentMatch[2] ?? '' : '';
  return rawVal ? stripAllHtml(rawVal) : '';
}

export function buildFallbackLinkPreview(url: string): LinkPreviewData {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.replace(/^www\./i, '');
    const pathClean =
      parsed.pathname && parsed.pathname !== '/'
        ? parsed.pathname.replace(/\/+$/, '').slice(0, 80)
        : '';
    return {
      ok: true,
      url: parsed.toString(),
      hostname,
      title: hostname,
      description: pathClean ? `${hostname}${pathClean}` : 'Link externo pronto para abrir',
      fallback: true,
    };
  } catch {
    return {
      ok: false,
      url,
      hostname: 'link',
      title: 'Link externo',
      description: url.slice(0, 120),
      fallback: true,
    };
  }
}

export function extractMetaFromHtml(html: string, baseUrl: string): LinkPreviewData {
  const fallback = buildFallbackLinkPreview(baseUrl);
  if (!html) return fallback;

  const limitedHtml = html.slice(0, 160_000);
  const ogTitle =
    extractMetaAttribute(limitedHtml, 'og:title') ||
    extractMetaAttribute(limitedHtml, 'twitter:title');
  const titleTagMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(limitedHtml);
  const docTitle = titleTagMatch ? stripAllHtml(titleTagMatch[1]) : '';

  const ogDesc =
    extractMetaAttribute(limitedHtml, 'og:description') ||
    extractMetaAttribute(limitedHtml, 'twitter:description') ||
    extractMetaAttribute(limitedHtml, 'description');

  const rawImg =
    extractMetaAttribute(limitedHtml, 'og:image') ||
    extractMetaAttribute(limitedHtml, 'twitter:image');

  let safeImage: string | undefined;
  if (rawImg) {
    try {
      const resolved = new URL(rawImg, baseUrl);
      if (
        (resolved.protocol === 'https:' || resolved.protocol === 'http:') &&
        !isPrivateOrLoopbackHost(resolved.hostname)
      ) {
        safeImage = resolved.toString();
      }
    } catch {
      safeImage = undefined;
    }
  }

  return {
    ok: true,
    url: fallback.url,
    hostname: fallback.hostname,
    title: (ogTitle || docTitle || fallback.title).slice(0, 140),
    description: (ogDesc || fallback.description).slice(0, 220),
    image: safeImage,
    fallback: false,
  };
}

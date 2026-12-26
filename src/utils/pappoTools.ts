export type PappoThemeId = 'light' | 'dark' | 'oled' | 'midnight' | 'charcoal';
export type PappoAccentId = 'default' | 'blue' | 'emerald' | 'violet' | 'rose' | 'amber';
export type PappoDensity = 'compact' | 'comfortable' | 'spacious';
export type PappoFontFamily = 'Inter' | 'System' | 'Mono';
export type PappoChatWidth = 'normal' | 'wide';
export type PappoChatSort = 'recent' | 'unread' | 'az';
export type PappoTimeFormat = '24h' | '12h';
export type PappoSoundTone = 'soft' | 'crystal' | 'pop';
export type PappoPattern = 'dots' | 'grid' | 'diagonal' | 'none';
export type PappoBubbleVariant = 'default' | 'outline' | 'glass' | 'gradient';
export type PappoUserStatus = 'online' | 'away' | 'busy' | 'offline';
export type PappoUnitConversion = 'pxrem' | 'rempx' | 'cf' | 'fc' | 'mbkb' | 'gbmb';
export type PappoLayoutMode = 'auto' | 'desktop' | 'mobile';

export interface PappoThemeMeta {
  id: PappoThemeId;
  label: string;
  desc: string;
  bg: string;
  card: string;
  dot: string;
}

export interface PappoAccentMeta {
  id: PappoAccentId;
  label: string;
  color: string;
}

export interface PappoWallpaperPreset {
  id: string;
  label: string;
  css: string;
  pattern: PappoPattern;
  preview: string;
}

export interface PappoWallpaperConfig {
  type: 'preset' | 'color' | 'image';
  presetId: string;
  color: string;
  image: string;
  fit: 'cover' | 'contain' | 'tile';
  posX: number;
  posY: number;
  zoom: number;
  blur: number;
  dim: number;
  pattern: PappoPattern;
}

export interface PappoBubbleStyleConfig {
  variant: PappoBubbleVariant;
  outColor: string;
  inColor: string;
  radius: number | null;
}

export interface PappoSnippet {
  id: string;
  label: string;
  text: string;
}

export interface PappoUiSettings {
  theme: PappoThemeId;
  accent: PappoAccentId;
  fontFamily: PappoFontFamily;
  fontSize: number;
  bubbleRadius: number;
  density: PappoDensity;
  glassEffect: boolean;
  smoothMotion: boolean;
  enterToSend: boolean;
  markdownFormat: boolean;
  quickReplies: boolean;
  groupMessages: boolean;
  showTimestamps: boolean;
  readReceipts: boolean;
  typingIndicators: boolean;
  hideLastSeen: boolean;
  blurPreviews: boolean;
  confirmClear: boolean;
  soundEnabled: boolean;
  soundTone: PappoSoundTone;
  soundVolume: number;
  toastOnIncoming: boolean;
  chatWidth: PappoChatWidth;
  compactSidebar: boolean;
  showCharCounter: boolean;
  highContrast: boolean;
  codeFontSize: number;
  codeWrapDefault: boolean;
  codeLineNumbers: boolean;
  uiScale: number;
  chatSort: PappoChatSort;
  showSidebarAvatars: boolean;
  timeFormat: PappoTimeFormat;
  autoScroll: boolean;
  closeMenusOnSend: boolean;
  confirmDeleteMsg: boolean;
  showTypingInSidebar: boolean;
  layoutMode: PappoLayoutMode;
  networkMode: 'auto' | 'wifi-p2p' | 'low-latency' | 'stability';
  preferWifiP2P: boolean;
  manualLanHost: string;
}

export const PAPPO_THEMES: PappoThemeMeta[] = [
  { id: 'light', label: 'Claro', desc: 'Luminoso', bg: '#f5f7fa', card: '#ffffff', dot: '#0f172a' },
  { id: 'dark', label: 'Escuro', desc: 'Slate suave', bg: '#0f1218', card: '#161b24', dot: '#f8fafc' },
  { id: 'oled', label: 'OLED', desc: 'Preto puro', bg: '#000000', card: '#0a0a0a', dot: '#ffffff' },
  { id: 'midnight', label: 'Meia-noite', desc: 'Azul noturno', bg: '#080d1a', card: '#11192e', dot: '#60a5fa' },
  { id: 'charcoal', label: 'Carvão', desc: 'Quente', bg: '#161412', card: '#201d1a', dot: '#e7dfd5' },
];

export const PAPPO_ACCENTS: PappoAccentMeta[] = [
  { id: 'default', label: 'Grafite', color: '#18181b' },
  { id: 'blue', label: 'Azul', color: '#2563eb' },
  { id: 'emerald', label: 'Esmeralda', color: '#10b981' },
  { id: 'violet', label: 'Violeta', color: '#7c3aed' },
  { id: 'rose', label: 'Rosa', color: '#e11d48' },
  { id: 'amber', label: 'Âmbar', color: '#d97706' },
];

export const PAPPO_WALLPAPERS: PappoWallpaperPreset[] = [
  { id: 'default', label: 'Padrão', css: '', pattern: 'dots', preview: 'linear-gradient(135deg,#e2e8f0,#f8fafc)' },
  { id: 'ocean', label: 'Oceano', css: 'linear-gradient(135deg,#0ea5e9,#2563eb 55%,#1e3a8a)', pattern: 'none', preview: 'linear-gradient(135deg,#0ea5e9,#1e3a8a)' },
  { id: 'aurora', label: 'Aurora', css: 'linear-gradient(135deg,#10b981,#06b6d4 50%,#6366f1)', pattern: 'none', preview: 'linear-gradient(135deg,#10b981,#6366f1)' },
  { id: 'sunset', label: 'Pôr do sol', css: 'linear-gradient(135deg,#f59e0b,#f43f5e 60%,#9333ea)', pattern: 'none', preview: 'linear-gradient(135deg,#f59e0b,#9333ea)' },
  { id: 'lavender', label: 'Lavanda', css: 'linear-gradient(135deg,#ede9fe,#e0e7ff 50%,#fce7f3)', pattern: 'dots', preview: 'linear-gradient(135deg,#ede9fe,#fce7f3)' },
  { id: 'mint', label: 'Menta', css: 'linear-gradient(135deg,#d1fae5,#ccfbf1 55%,#e0f2fe)', pattern: 'dots', preview: 'linear-gradient(135deg,#d1fae5,#e0f2fe)' },
  { id: 'midnight', label: 'Noite', css: 'linear-gradient(135deg,#0f172a,#1e293b 55%,#312e81)', pattern: 'dots', preview: 'linear-gradient(135deg,#0f172a,#312e81)' },
  { id: 'forest', label: 'Floresta', css: 'linear-gradient(135deg,#064e3b,#0f766e 60%,#134e4a)', pattern: 'diagonal', preview: 'linear-gradient(135deg,#064e3b,#134e4a)' },
  { id: 'carbon', label: 'Carbono', css: 'linear-gradient(135deg,#0a0a0a,#18181b 60%,#27272a)', pattern: 'grid', preview: 'linear-gradient(135deg,#0a0a0a,#27272a)' },
];

export const PAPPO_SOLID_SWATCHES = [
  '#f8fafc',
  '#e0f2fe',
  '#dcfce7',
  '#fef3c7',
  '#fce7f3',
  '#ede9fe',
  '#18181b',
  '#000000',
];

export const PAPPO_STATUS_META: Record<PappoUserStatus, { label: string; dot: string }> = {
  online: { label: 'Online', dot: 'bg-emerald-500' },
  away: { label: 'Ausente', dot: 'bg-amber-400' },
  busy: { label: 'Não perturbe', dot: 'bg-rose-500' },
  offline: { label: 'Invisível', dot: 'bg-slate-400' },
};

export const PAPPO_QUICK_REPLIES = [
  'Perfeito! 👍',
  'Já estou olhando isso',
  'Combinado!',
  'Obrigado! 😊',
  'Me manda mais detalhes?',
];

export const PAPPO_DEFAULT_SNIPPETS: PappoSnippet[] = [
  { id: 'sn-1', label: 'Agradecimento', text: 'Muito obrigado! Assim que concluir te aviso por aqui. 😊' },
  { id: 'sn-2', label: 'Reunião', text: 'Podemos marcar uma conversa rápida hoje para alinhar os próximos passos?' },
  { id: 'sn-3', label: 'Recebido', text: 'Recebido e analisando! Já te retorno em breve.' },
];

export const PAPPO_DEFAULT_WALLPAPER: PappoWallpaperConfig = {
  type: 'preset',
  presetId: 'default',
  color: '',
  image: '',
  fit: 'cover',
  posX: 50,
  posY: 50,
  zoom: 100,
  blur: 0,
  dim: 10,
  pattern: 'dots',
};

export const PAPPO_DEFAULT_BUBBLE_STYLE: PappoBubbleStyleConfig = {
  variant: 'default',
  outColor: '',
  inColor: '',
  radius: null,
};

export const PAPPO_DEFAULT_SETTINGS: PappoUiSettings = {
  theme: 'light',
  accent: 'default',
  fontFamily: 'Inter',
  fontSize: 14,
  bubbleRadius: 22,
  density: 'comfortable',
  glassEffect: true,
  smoothMotion: true,
  enterToSend: true,
  markdownFormat: true,
  quickReplies: true,
  groupMessages: true,
  showTimestamps: true,
  readReceipts: true,
  typingIndicators: true,
  hideLastSeen: false,
  blurPreviews: false,
  confirmClear: true,
  soundEnabled: true,
  soundTone: 'soft',
  soundVolume: 60,
  toastOnIncoming: true,
  chatWidth: 'normal',
  compactSidebar: false,
  showCharCounter: false,
  highContrast: false,
  codeFontSize: 12.5,
  codeWrapDefault: true,
  codeLineNumbers: true,
  uiScale: 100,
  chatSort: 'recent',
  showSidebarAvatars: true,
  timeFormat: '24h',
  autoScroll: true,
  closeMenusOnSend: true,
  confirmDeleteMsg: false,
  showTypingInSidebar: true,
  layoutMode: 'auto',
  networkMode: 'auto',
  preferWifiP2P: true,
  manualLanHost: '',
};

export const PAPPO_SETTINGS_KEY = 'pappo-settings';
export const PAPPO_WALLPAPERS_KEY = 'pappo-wallpapers';
export const PAPPO_BUBBLE_STYLES_KEY = 'pappo-bubble-styles';
export const PAPPO_SNIPPETS_KEY = 'pappo-snippets';
export const PAPPO_SCRATCH_NOTE_KEY = 'pappo-scratch-note';

export function loadPappoJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function savePappoJson(key: string, value: unknown): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export async function compressWallpaperDataUrl(
  dataUrl: string,
  maxDim = 1920,
  quality = 0.85
): Promise<string> {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }
  // Preserve animated GIFs and SVGs untouched
  if (/^data:image\/(gif|svg\+xml)/i.test(dataUrl)) {
    return dataUrl;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(dataUrl);
          return;
        }
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));
        // If already compact and within dimensions, keep original
        if (scale === 1 && dataUrl.length <= 450_000) {
          resolve(dataUrl);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressed = canvas.toDataURL('image/webp', quality);
        const candidate = compressed.startsWith('data:image/webp')
          ? compressed
          : canvas.toDataURL('image/jpeg', quality);
        resolve(candidate.length < dataUrl.length ? candidate : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export function resolveEffectiveLayoutMode(
  mode: PappoLayoutMode | undefined,
  viewportWidth: number,
  hasCoarsePointer = false
): 'desktop' | 'mobile' {
  if (mode === 'mobile') return 'mobile';
  if (mode === 'desktop') return 'desktop';
  if (viewportWidth < 768) return 'mobile';
  if (hasCoarsePointer && viewportWidth < 900) return 'mobile';
  return 'desktop';
}

export function applyPappoSettingsToDom(
  settings: PappoUiSettings,
  effectiveLayout?: 'desktop' | 'mobile',
  isTouchDevice?: boolean
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const theme = settings.theme || 'light';
  root.setAttribute('data-theme', theme);
  root.classList.toggle('dark', theme !== 'light');

  if (settings.accent && settings.accent !== 'default') {
    root.setAttribute('data-accent', settings.accent);
  } else {
    root.removeAttribute('data-accent');
  }

  root.setAttribute('data-glass', settings.glassEffect ? 'on' : 'off');
  root.setAttribute('data-motion', settings.smoothMotion ? 'on' : 'off');

  const resolvedLayout =
    effectiveLayout ||
    resolveEffectiveLayoutMode(
      settings.layoutMode,
      typeof window !== 'undefined' ? window.innerWidth : 1280,
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)').matches
        : false
    );
  root.setAttribute('data-layout', resolvedLayout);
  const touchActive =
    typeof isTouchDevice === 'boolean'
      ? isTouchDevice
      : resolvedLayout === 'mobile' ||
        (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? window.matchMedia('(pointer: coarse)').matches
          : false);
  root.setAttribute('data-touch', touchActive ? 'true' : 'false');

  const fontValue =
    settings.fontFamily === 'System'
      ? 'system-ui, -apple-system, Segoe UI'
      : settings.fontFamily === 'Mono'
      ? "'JetBrains Mono'"
      : "'Inter'";
  root.style.setProperty('--font-ui', fontValue);
  root.style.setProperty('--chat-font-size', `${settings.fontSize || 14}px`);
  root.style.setProperty('--bubble-radius', `${settings.bubbleRadius || 22}px`);

  if (settings.density === 'compact') {
    root.style.setProperty('--msg-pad-y', '0.4rem');
    root.style.setProperty('--msg-pad-x', '0.78rem');
  } else if (settings.density === 'spacious') {
    root.style.setProperty('--msg-pad-y', '0.82rem');
    root.style.setProperty('--msg-pad-x', '1.15rem');
  } else {
    root.style.setProperty('--msg-pad-y', '0.625rem');
    root.style.setProperty('--msg-pad-x', '0.95rem');
  }

  root.style.filter = settings.highContrast ? 'contrast(1.12)' : 'none';
  root.style.fontSize = `${settings.uiScale || 100}%`;
}

export function cyclePappoTheme(current: PappoThemeId): PappoThemeId {
  const order: PappoThemeId[] = ['light', 'dark', 'oled', 'midnight', 'charcoal'];
  const idx = order.indexOf(current);
  return order[(idx + 1) % order.length];
}

export function contrastTextFor(hex: string): string {
  if (!hex || typeof hex !== 'string') return '#ffffff';
  const clean = hex.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(clean)) return '#ffffff';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 152 ? '#0f172a' : '#ffffff';
}

export function formatBytesCompact(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(3, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${units[i]}`;
}

export function isTextPreviewableFilename(name: string): boolean {
  return /\.(js|jsx|ts|tsx|py|html|htm|css|scss|json|md|txt|csv|sql|xml|yml|yaml|sh|env|log|c|cpp|java|go|rs|php)$/i.test(
    name || ''
  );
}

export function detectCodeLanguage(name: string, explicit?: string): string {
  if (explicit && explicit.trim()) return explicit.trim().toLowerCase();
  const ext = (String(name || '').split('.').pop() || '').toLowerCase();
  const map: Record<string, string> = {
    js: 'javascript',
    mjs: 'javascript',
    jsx: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    html: 'html',
    htm: 'html',
    css: 'css',
    scss: 'css',
    json: 'json',
    csv: 'csv',
    py: 'python',
    md: 'markdown',
    sql: 'sql',
    sh: 'bash',
  };
  return map[ext] || ext || 'text';
}

export interface TextAnalysisResult {
  lines: number;
  nonEmpty: number;
  words: number;
  chars: number;
  bytes: number;
  urls: number;
  funcs: number;
  jsonInfo:
    | { valid: true; keys: number; kind: string }
    | { valid: false; error: string }
    | null;
}

export function analyzeTextContent(text: string, lang = 'text'): TextAnalysisResult {
  const str = String(text ?? '');
  const lines = str.split('\n');
  const nonEmpty = lines.filter((l) => l.trim().length > 0).length;
  const words = str.trim() ? str.trim().split(/\s+/).length : 0;
  const bytes = new TextEncoder().encode(str).byteLength;
  const urls = (str.match(/(https?:\/\/[^\s]+|www\.[^\s]+)/gi) || []).length;
  const funcs = (str.match(/\b(function|def|class|const\s+\w+\s*=\s*\(|=>)\b/g) || []).length;
  let jsonInfo: TextAnalysisResult['jsonInfo'] = null;
  if (lang.toLowerCase() === 'json') {
    try {
      const parsed = JSON.parse(str);
      jsonInfo = {
        valid: true,
        keys: typeof parsed === 'object' && parsed ? Object.keys(parsed).length : 0,
        kind: Array.isArray(parsed) ? 'Array' : typeof parsed,
      };
    } catch (err) {
      jsonInfo = { valid: false, error: err instanceof Error ? err.message : 'JSON inválido' };
    }
  }
  return { lines: lines.length, nonEmpty, words, chars: str.length, bytes, urls, funcs, jsonInfo };
}

/**
 * Pure recursive-descent arithmetic evaluator supporting +, -, *, /, parentheses, unary +/-, and decimals.
 * Avoids eval() and Function() completely.
 */
export function safeEvaluateExpression(input: string): number | null {
  const expr = String(input ?? '').replace(/,/g, '.').trim();
  if (!expr) return null;
  if (/[^0-9+\-*/().\s]/.test(expr)) return null;

  let pos = 0;

  const skipSpaces = () => {
    while (pos < expr.length && /\s/.test(expr[pos])) pos++;
  };

  const parseNumber = (): number | null => {
    skipSpaces();
    const start = pos;
    let hasDot = false;
    while (pos < expr.length) {
      const ch = expr[pos];
      if (ch >= '0' && ch <= '9') {
        pos++;
      } else if (ch === '.' && !hasDot) {
        hasDot = true;
        pos++;
      } else {
        break;
      }
    }
    if (pos === start || (pos === start + 1 && expr[start] === '.')) return null;
    const val = Number(expr.slice(start, pos));
    return Number.isFinite(val) ? val : null;
  };

  const parseFactor = (): number | null => {
    skipSpaces();
    if (pos >= expr.length) return null;
    const ch = expr[pos];
    if (ch === '+') {
      pos++;
      return parseFactor();
    }
    if (ch === '-') {
      pos++;
      const inner = parseFactor();
      return inner === null ? null : -inner;
    }
    if (ch === '(') {
      pos++;
      const val = parseExpression();
      skipSpaces();
      if (val === null || expr[pos] !== ')') return null;
      pos++;
      return val;
    }
    return parseNumber();
  };

  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left === null) return null;
    while (pos < expr.length) {
      skipSpaces();
      const op = expr[pos];
      if (op !== '*' && op !== '/') break;
      pos++;
      const right = parseFactor();
      if (right === null) return null;
      if (op === '*') left *= right;
      else {
        if (right === 0) return null;
        left /= right;
      }
    }
    return left;
  };

  const parseExpression = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (pos < expr.length) {
      skipSpaces();
      const op = expr[pos];
      if (op !== '+' && op !== '-') break;
      pos++;
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const result = parseExpression();
  skipSpaces();
  if (result === null || pos !== expr.length || !Number.isFinite(result)) return null;
  return Math.round(result * 1e6) / 1e6;
}

export function convertUnitValue(value: number, kind: PappoUnitConversion): string {
  const v = Number.isFinite(value) ? value : 0;
  switch (kind) {
    case 'pxrem':
      return `${+(v / 16).toFixed(4)} rem`;
    case 'rempx':
      return `${+(v * 16).toFixed(2)} px`;
    case 'cf':
      return `${+((v * 9) / 5 + 32).toFixed(1)} °F`;
    case 'fc':
      return `${+(((v - 32) * 5) / 9).toFixed(1)} °C`;
    case 'mbkb':
      return `${+(v * 1024).toFixed(0)} KB`;
    case 'gbmb':
      return `${+(v * 1024).toFixed(0)} MB`;
  }
}

export function generateSecureToken(kind: 'uuid' | 'password' | 'pin'): string {
  if (kind === 'uuid') {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    const chars = 'abcdef0123456789';
    const seg = (n: number) =>
      Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    return `${seg(8)}-${seg(4)}-4${seg(3)}-a${seg(3)}-${seg(12)}`;
  }

  if (kind === 'pin') {
    const arr = new Uint32Array(1);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(arr);
      return String(100000 + (arr[0] % 900000));
    }
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
  const buf = new Uint32Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
    return Array.from(buf, (n) => alphabet[n % alphabet.length]).join('');
  }
  return Array.from({ length: 16 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

export function escapeHtmlBasic(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export type InlineMarkdownToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'strike'; value: string }
  | { type: 'spoiler'; value: string }
  | { type: 'code'; value: string }
  | { type: 'pre'; value: string }
  | { type: 'link'; value: string; href: string };

/**
 * Safe tokenizer for Pappo lightweight Markdown (*bold*, _italic_, ~strike~, ||spoiler||, `code`, ```block```) + URLs.
 * Returns structured tokens so React can render safely without dangerouslySetInnerHTML.
 */
export function parseInlineMarkdownTokens(raw: string, enableMarkdown = true): InlineMarkdownToken[] {
  const input = String(raw ?? '');
  if (!input) return [];

  const tokens: InlineMarkdownToken[] = [];
  const pattern = enableMarkdown
    ? /(```[\s\S]*?```|`[^`\n]+`|\|\|[^|\n]+\|\||\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|https?:\/\/[^\s<]+|www\.[^\s<]+)/gi
    : /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: input.slice(lastIndex, match.index) });
    }
    const seg = match[0];
    if (enableMarkdown && seg.startsWith('```') && seg.endsWith('```') && seg.length >= 6) {
      tokens.push({ type: 'pre', value: seg.slice(3, -3).replace(/^\n+|\n+$/g, '') });
    } else if (enableMarkdown && seg.startsWith('`') && seg.endsWith('`') && seg.length >= 2) {
      tokens.push({ type: 'code', value: seg.slice(1, -1) });
    } else if (enableMarkdown && seg.startsWith('||') && seg.endsWith('||') && seg.length >= 4) {
      tokens.push({ type: 'spoiler', value: seg.slice(2, -2) });
    } else if (enableMarkdown && seg.startsWith('*') && seg.endsWith('*') && seg.length >= 2) {
      tokens.push({ type: 'bold', value: seg.slice(1, -1) });
    } else if (enableMarkdown && seg.startsWith('_') && seg.endsWith('_') && seg.length >= 2) {
      tokens.push({ type: 'italic', value: seg.slice(1, -1) });
    } else if (enableMarkdown && seg.startsWith('~') && seg.endsWith('~') && seg.length >= 2) {
      tokens.push({ type: 'strike', value: seg.slice(1, -1) });
    } else if (/^(https?:\/\/|www\.)/i.test(seg)) {
      const cleaned = seg.replace(/[),.!?;:]+$/, '');
      const trailing = seg.slice(cleaned.length);
      const href = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
      tokens.push({ type: 'link', value: cleaned, href });
      if (trailing) tokens.push({ type: 'text', value: trailing });
    } else {
      tokens.push({ type: 'text', value: seg });
    }
    lastIndex = match.index + seg.length;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', value: input.slice(lastIndex) });
  }
  return tokens;
}

export function extractFirstUrl(text: string): string | null {
  if (!text) return null;
  const m = String(text).match(/(https?:\/\/[^\s<]+|www\.[^\s<]+)/i);
  if (!m) return null;
  const raw = m[0].replace(/[),.!?;:]+$/, '');
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

export function playPappoChime(tone: PappoSoundTone = 'soft', volumePct = 60): void {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const vol = Math.max(0.01, Math.min(0.18, (volumePct || 60) / 500));
    if (tone === 'crystal') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(784, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1174, ctx.currentTime + 0.09);
    } else if (tone === 'pop') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.05);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
    }
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // ignore autoplay restriction
  }
}

export function buildSandboxedRunnerHtml(code: string, lang: string): string {
  const normalized = detectCodeLanguage('', lang);
  if (normalized === 'html' || normalized === 'htm') {
    return code;
  }
  if (normalized === 'css') {
    return `<!DOCTYPE html><html><head><style>body{font-family:Inter,sans-serif;padding:24px;background:#f8fafc;color:#0f172a}${code}</style></head><body><div class="card"><h2>Prévia CSS</h2><p>Este cartão recebe o estilo enviado.</p><button>Botão exemplo</button></div></body></html>`;
  }
  if (normalized === 'csv') {
    const rows = code
      .trim()
      .split('\n')
      .map((r) => r.split(',').map((c) => escapeHtmlBasic(c.trim())));
    if (!rows.length) return '';
    const head = rows[0]
      .map(
        (c) =>
          `<th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:left;background:#f1f5f9">${c}</th>`
      )
      .join('');
    const body = rows
      .slice(1)
      .map(
        (r) =>
          `<tr>${r
            .map(
              (c) => `<td style="padding:7px 12px;border-bottom:1px solid #f1f5f9">${c}</td>`
            )
            .join('')}</tr>`
      )
      .join('');
    return `<!DOCTYPE html><html><body style="font-family:Inter,sans-serif;padding:16px;margin:0"><table style="border-collapse:collapse;width:100%;font-size:13px"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`;
  }
  const safeCode = JSON.stringify(code);
  return `<!DOCTYPE html><html><body style="font-family:'JetBrains Mono',monospace;font-size:12.5px;margin:0;padding:14px;background:#0f1117;color:#e2e8f0"><div id="out"></div><script>
const out = document.getElementById('out');
const add = (lvl, args) => {
  const d = document.createElement('div');
  d.style.cssText = 'padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.06);white-space:pre-wrap;color:' + (lvl==='error'?'#fb7185':lvl==='warn'?'#fbbf24':'#93c5fd');
  d.textContent = (lvl==='log'?'› ':lvl==='warn'?'⚠ ':'✕ ') + args.map(a => {
    if (typeof a === 'object') { try { return JSON.stringify(a, null, 2); } catch (e) { return String(a); } }
    return String(a);
  }).join(' ');
  out.appendChild(d);
};
console.log = (...a) => add('log', a);
console.warn = (...a) => add('warn', a);
console.error = (...a) => add('error', a);
try {
  const fn = new Function(${safeCode});
  const res = fn();
  if (res !== undefined) add('log', ['Retorno:', res]);
  if (!out.children.length) add('log', ['Executado com sucesso (sem saída no console).']);
} catch (e) { add('error', [e.toString()]); }
</script></body></html>`;
}

export interface LinkColorPreset {
  id: string;
  label: string;
  hex: string;
}

export const LINK_COLOR_PRESETS: LinkColorPreset[] = [
  { id: 'blue', label: 'Azul', hex: '#2563EB' },
  { id: 'cyan', label: 'Ciano', hex: '#0891B2' },
  { id: 'emerald', label: 'Verde', hex: '#059669' },
  { id: 'violet', label: 'Violeta', hex: '#7C3AED' },
  { id: 'rose', label: 'Rosa', hex: '#E11D48' },
  { id: 'amber', label: 'Âmbar', hex: '#D97706' },
  { id: 'indigo', label: 'Índigo', hex: '#4F46E5' },
  { id: 'slate', label: 'Grafite', hex: '#475569' },
];

export const LINK_CATEGORY_PRESETS: string[] = [
  'Trabalho',
  'Estudo',
  'Ferramenta',
  'Vídeo',
  'Artigo',
  'Referência',
  'Pessoal',
  'Outro',
];

export interface SavedLinkData {
  title: string;
  url: string;
  category: string;
  color: string;
  tags: string[];
  notes: string;
  savedAt?: string;
}

export interface ParsedLinkNote extends SavedLinkData {
  isLinkNote: boolean;
  domain: string;
}

const DEFAULT_COLOR = '#2563EB';
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Validates and normalizes user-entered URLs.
 * Only permits http:// and https:// schemes to prevent XSS (javascript:, data:, etc.).
 */
export function normalizeSafeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Explicitly block dangerous schemes before adding https://
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractDomain(rawUrl: string): string {
  const safe = normalizeSafeUrl(rawUrl);
  if (!safe) return '';
  try {
    return new URL(safe).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function buildSuggestedLinkTitle(rawUrl: string): string {
  const domain = extractDomain(rawUrl);
  if (!domain) return '';
  const base = domain.split('.')[0] || domain;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

export function parseTagList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim().replace(/^#+/, '').slice(0, 28);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

export function sanitizeLinkColor(hex?: string): string {
  if (!hex) return DEFAULT_COLOR;
  const trimmed = hex.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toUpperCase() : DEFAULT_COLOR;
}

/**
 * Serializes a saved link note into a clean, human-readable Markdown document
 * with structured frontmatter so it opens richly in the app and remains fully
 * readable/editable in any text editor.
 */
export function buildSavedLinkMarkdown(input: SavedLinkData): string {
  const safeUrl = normalizeSafeUrl(input.url);
  if (!safeUrl) {
    throw new Error('Informe um link válido (ex: https://exemplo.com).');
  }
  const title = input.title.trim() || buildSuggestedLinkTitle(safeUrl) || 'Link salvo';
  const category = (input.category || 'Referência').trim().slice(0, 40) || 'Referência';
  const color = sanitizeLinkColor(input.color);
  const tags = parseTagList((input.tags || []).join(', '));
  const savedAt = input.savedAt || new Date().toISOString();
  const notes = (input.notes || '').trim();

  const lines: string[] = [
    '---',
    'tipo: link',
    `titulo: ${title.replace(/\r?\n/g, ' ')}`,
    `url: ${safeUrl}`,
    `categoria: ${category.replace(/\r?\n/g, ' ')}`,
    `cor: ${color}`,
    `tags: ${tags.join(', ')}`,
    `salvo_em: ${savedAt}`,
    '---',
    '',
    `# ${title}`,
    '',
    `[${safeUrl}](${safeUrl})`,
    '',
  ];

  if (notes) {
    lines.push('## Notas');
    lines.push(notes);
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Parses a Markdown note back into structured link data if it matches the
 * `tipo: link` frontmatter format created by buildSavedLinkMarkdown.
 */
export function parseSavedLinkMarkdown(content: string): ParsedLinkNote | null {
  const text = content.replace(/^\uFEFF/, '');
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return null;

  const frontmatter = match[1];
  const body = match[2] || '';
  const meta: Record<string, string> = {};

  for (const line of frontmatter.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    meta[key] = val;
  }

  if (meta.tipo !== 'link') return null;
  const safeUrl = normalizeSafeUrl(meta.url || '');
  if (!safeUrl) return null;

  // Extract optional notes section from Markdown body
  let notes = '';
  const notesMatch = body.match(/##\s+Notas\r?\n([\s\S]*)$/i);
  if (notesMatch) {
    notes = notesMatch[1].trim();
  }

  return {
    isLinkNote: true,
    title: meta.titulo || buildSuggestedLinkTitle(safeUrl) || 'Link salvo',
    url: safeUrl,
    domain: extractDomain(safeUrl),
    category: meta.categoria || 'Referência',
    color: sanitizeLinkColor(meta.cor),
    tags: parseTagList(meta.tags || ''),
    notes,
    savedAt: meta.salvo_em || undefined,
  };
}

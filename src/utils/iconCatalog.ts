import { icons } from 'lucide-react';

export type IconCategoryId =
  | 'all'
  | 'folders'
  | 'media'
  | 'work'
  | 'tech'
  | 'lifestyle'
  | 'nature'
  | 'symbols'
  | 'communication'
  | 'finance'
  | 'education'
  | 'travel';

export const ICON_CATEGORIES: Array<{
  id: IconCategoryId;
  label: string;
  keywords: string[];
}> = [
  { id: 'all', label: 'Todos', keywords: [] },
  {
    id: 'folders',
    label: 'Pastas e Arquivos',
    keywords: ['folder', 'file', 'archive', 'box', 'package', 'inbox', 'book', 'clipboard', 'layers', 'cabinet', 'library', 'save', 'tag', 'bookmark', 'paperclip', 'sticky'],
  },
  {
    id: 'media',
    label: 'Mídia e Arte',
    keywords: ['image', 'photo', 'camera', 'video', 'film', 'music', 'audio', 'mic', 'headphones', 'palette', 'brush', 'pen', 'pencil', 'aperture', 'play', 'radio', 'tv', 'speaker', 'disc', 'clapperboard', 'gallery', 'frame'],
  },
  {
    id: 'work',
    label: 'Trabalho',
    keywords: ['briefcase', 'building', 'calendar', 'clock', 'chart', 'bar', 'trending', 'target', 'award', 'badge', 'check', 'list', 'kanban', 'presentation', 'users', 'user', 'id', 'stamp', 'scale', 'handshake'],
  },
  {
    id: 'tech',
    label: 'Tecnologia',
    keywords: ['cpu', 'server', 'database', 'cloud', 'code', 'terminal', 'git', 'bug', 'shield', 'lock', 'key', 'wifi', 'globe', 'smartphone', 'laptop', 'monitor', 'tablet', 'usb', 'hard-drive', 'bot', 'circuit', 'binary', 'wrench', 'settings', 'cog'],
  },
  {
    id: 'lifestyle',
    label: 'Casa e Vida',
    keywords: ['home', 'house', 'heart', 'star', 'coffee', 'utensils', 'shopping', 'bag', 'gift', 'lamp', 'bed', 'sofa', 'shirt', 'watch', 'crown', 'gem', 'trophy', 'gamepad', 'dumbbell', 'smile', 'party', 'cake', 'wine'],
  },
  {
    id: 'nature',
    label: 'Natureza',
    keywords: ['sun', 'moon', 'cloud', 'rain', 'snow', 'wind', 'leaf', 'tree', 'flower', 'sprout', 'mountain', 'waves', 'flame', 'droplet', 'bird', 'cat', 'dog', 'fish', 'paw', 'earth', 'feather', 'palmtree'],
  },
  {
    id: 'communication',
    label: 'Comunicação',
    keywords: ['mail', 'message', 'chat', 'phone', 'bell', 'send', 'share', 'megaphone', 'at-sign', 'rss', 'podcast', 'contact', 'inbox'],
  },
  {
    id: 'finance',
    label: 'Finanças',
    keywords: ['dollar', 'credit', 'wallet', 'bank', 'coin', 'receipt', 'percent', 'calculator', 'pie', 'landmark', 'piggy', 'gem', 'euro', 'pound', 'badge-dollar', 'ticket'],
  },
  {
    id: 'education',
    label: 'Educação',
    keywords: ['graduation', 'school', 'book', 'notebook', 'atom', 'microscope', 'flask', 'compass', 'ruler', 'brain', 'lightbulb', 'puzzle', 'glasses', 'telescope'],
  },
  {
    id: 'travel',
    label: 'Viagem e Mapas',
    keywords: ['plane', 'car', 'bus', 'train', 'bike', 'ship', 'anchor', 'map', 'pin', 'navigation', 'luggage', 'backpack', 'tent', 'flag', 'route', 'ticket', 'hotel'],
  },
  {
    id: 'symbols',
    label: 'Símbolos',
    keywords: ['star', 'sparkle', 'zap', 'shield', 'alert', 'info', 'help', 'plus', 'circle', 'square', 'triangle', 'hexagon', 'diamond', 'infinity', 'hash', 'command', 'eye', 'fingerprint', 'ribbon'],
  },
];

// Portuguese-to-English search aliases so Brazilian users find any of the 1,500+ icons naturally
const PT_SEARCH_ALIASES: Record<string, string[]> = {
  pasta: ['folder'],
  arquivo: ['file'],
  foto: ['image', 'camera', 'photo'],
  imagem: ['image', 'picture'],
  video: ['video', 'film', 'clapperboard'],
  vídeo: ['video', 'film', 'clapperboard'],
  musica: ['music', 'audio', 'headphones'],
  música: ['music', 'audio', 'headphones'],
  som: ['volume', 'audio', 'speaker'],
  trabalho: ['briefcase', 'building', 'office'],
  empresa: ['building', 'landmark'],
  dinheiro: ['dollar', 'banknote', 'wallet', 'coins'],
  financas: ['dollar', 'wallet', 'receipt', 'chart'],
  finanças: ['dollar', 'wallet', 'receipt', 'chart'],
  banco: ['landmark', 'credit-card'],
  cartao: ['credit-card'],
  cartão: ['credit-card'],
  casa: ['home', 'house'],
  coracao: ['heart'],
  coração: ['heart'],
  estrela: ['star'],
  favorito: ['star', 'heart', 'bookmark'],
  nuvem: ['cloud'],
  seguranca: ['shield', 'lock', 'key'],
  segurança: ['shield', 'lock', 'key'],
  cadeado: ['lock'],
  chave: ['key'],
  codigo: ['code', 'terminal'],
  código: ['code', 'terminal'],
  computador: ['monitor', 'laptop'],
  celular: ['smartphone', 'phone'],
  escola: ['school', 'graduation', 'book'],
  estudo: ['book', 'graduation', 'notebook'],
  livro: ['book'],
  viagem: ['plane', 'map', 'luggage'],
  aviao: ['plane'],
  avião: ['plane'],
  carro: ['car'],
  mapa: ['map'],
  pessoa: ['user', 'users'],
  familia: ['users', 'home', 'heart'],
  família: ['users', 'home', 'heart'],
  jogo: ['gamepad', 'dice'],
  saude: ['heart-pulse', 'activity', 'stethoscope', 'pill'],
  saúde: ['heart-pulse', 'activity', 'stethoscope', 'pill'],
  comida: ['utensils', 'coffee', 'pizza', 'apple'],
  cafe: ['coffee'],
  café: ['coffee'],
  natureza: ['leaf', 'tree', 'mountain', 'flower'],
  planta: ['sprout', 'leaf', 'flower'],
  sol: ['sun'],
  lua: ['moon'],
  fogo: ['flame'],
  agua: ['droplet', 'waves'],
  água: ['droplet', 'waves'],
  loja: ['store', 'shopping'],
  compras: ['shopping-bag', 'shopping-cart'],
  presente: ['gift'],
  trofeu: ['trophy', 'award'],
  troféu: ['trophy', 'award'],
  mensagem: ['message', 'mail'],
  email: ['mail'],
  calendario: ['calendar'],
  calendário: ['calendar'],
  relogio: ['clock', 'watch'],
  relógio: ['clock', 'watch'],
  configuracao: ['settings', 'sliders', 'cog'],
  configuração: ['settings', 'sliders', 'cog'],
  ferramenta: ['wrench', 'hammer', 'tool'],
  lixo: ['trash'],
  documento: ['file-text', 'clipboard'],
  contrato: ['file-signature', 'scroll', 'file-text'],
  projeto: ['kanban', 'layers', 'folder-kanban'],
  arte: ['palette', 'brush', 'pen-tool'],
  camera: ['camera'],
  câmera: ['camera'],
  pet: ['paw-print', 'dog', 'cat'],
  cachorro: ['dog', 'paw-print'],
  gato: ['cat', 'paw-print'],
  academia: ['dumbbell', 'trophy'],
  esporte: ['trophy', 'dumbbell', 'bike'],
  festa: ['party-popper', 'sparkles', 'cake'],
  musica2: ['mic', 'radio'],
};

export interface IconCatalogEntry {
  name: string;
  searchLower: string;
}

let cachedAllIcons: IconCatalogEntry[] | null = null;

function toKebabCase(str: string): string {
  return str
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

export function getAllIconEntries(): IconCatalogEntry[] {
  if (cachedAllIcons) return cachedAllIcons;
  cachedAllIcons = Object.keys(icons)
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({
      name,
      searchLower: `${name.toLowerCase()} ${toKebabCase(name).replace(/-/g, ' ')}`,
    }));
  return cachedAllIcons;
}

export function getTotalIconCount(): number {
  return getAllIconEntries().length;
}

export function searchIconEntries(
  query: string,
  category: IconCategoryId
): IconCatalogEntry[] {
  const all = getAllIconEntries();
  const cleanQuery = (query || '').trim().toLowerCase();

  let pool = all;
  if (category !== 'all') {
    const cat = ICON_CATEGORIES.find((c) => c.id === category);
    if (cat && cat.keywords.length > 0) {
      pool = all.filter((entry) =>
        cat.keywords.some((kw) => entry.searchLower.includes(kw))
      );
    }
  }

  if (!cleanQuery) return pool;

  const terms = cleanQuery.split(/\s+/).filter(Boolean);
  const expandedGroups = terms.map((term) => {
    const aliases = new Set<string>([term]);
    for (const [pt, ens] of Object.entries(PT_SEARCH_ALIASES)) {
      if (pt.includes(term) || term.includes(pt)) {
        ens.forEach((en) => aliases.add(en));
      }
    }
    return Array.from(aliases);
  });

  return pool.filter((entry) =>
    expandedGroups.every((group) =>
      group.some((token) => entry.searchLower.includes(token))
    )
  );
}

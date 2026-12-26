export interface EmojiEntry {
  char: string;
  keywords: string;
}

export interface EmojiCategory {
  id: 'recent' | 'faces' | 'gestures' | 'hearts' | 'fun' | 'objects';
  label: string;
  icon: string;
  items: EmojiEntry[];
}

export type EmojiCategoryId = EmojiCategory['id'];

const RECENT_EMOJIS_KEY = 'pulso_recent_emojis_v1';

export const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'faces',
    label: 'Carinhas',
    icon: '😀',
    items: [
      { char: '😀', keywords: 'sorriso feliz alegre' },
      { char: '😄', keywords: 'sorrindo riso' },
      { char: '😁', keywords: 'dentes feliz' },
      { char: '😂', keywords: 'rindo chorando engraçado' },
      { char: '🤣', keywords: 'gargalhada rindo muito' },
      { char: '🥹', keywords: 'emocionado fofo' },
      { char: '😊', keywords: 'corado simpatico' },
      { char: '🥰', keywords: 'apaixonado coracoes amor' },
      { char: '😍', keywords: 'olhos coracao amor' },
      { char: '🤩', keywords: 'estrelas incrivel' },
      { char: '😘', keywords: 'beijo amor' },
      { char: '😎', keywords: 'oculos estilo legal' },
      { char: '🥳', keywords: 'festa aniversario comemorar' },
      { char: '🤔', keywords: 'pensando duvida' },
      { char: '😮', keywords: 'surpreso uau' },
      { char: '🤯', keywords: 'mente explodindo chocado' },
      { char: '😴', keywords: 'sono dormindo' },
      { char: '😢', keywords: 'triste chorando' },
      { char: '😭', keywords: 'chorando muito' },
      { char: '😤', keywords: 'bravo determinacao' },
      { char: '🫣', keywords: 'espiando timido' },
      { char: '🫡', keywords: 'continencia respeito' },
      { char: '🫠', keywords: 'derretendo calor' },
      { char: '🤪', keywords: 'maluco divertido' },
    ],
  },
  {
    id: 'gestures',
    label: 'Gestos',
    icon: '👍',
    items: [
      { char: '👍', keywords: 'joinha ok bom legal' },
      { char: '👎', keywords: 'nao ruim' },
      { char: '👏', keywords: 'palmas parabens' },
      { char: '🙌', keywords: 'comemoracao oba' },
      { char: '🙏', keywords: 'obrigado por favor oracao' },
      { char: '🤝', keywords: 'acordo fechado parceria' },
      { char: '✌️', keywords: 'paz vitoria' },
      { char: '🤞', keywords: 'dedos cruzados sorte' },
      { char: '👌', keywords: 'ok perfeito' },
      { char: '🫰', keywords: 'coracao dedo dinheiro' },
      { char: '🫶', keywords: 'maos coracao carinho' },
      { char: '👋', keywords: 'oi tchau aceno' },
      { char: '💪', keywords: 'forca treino foco' },
      { char: '✍️', keywords: 'escrevendo nota' },
      { char: '👀', keywords: 'olhando vendo atento' },
      { char: '☝️', keywords: 'atencao primeiro' },
    ],
  },
  {
    id: 'hearts',
    label: 'Corações',
    icon: '❤️',
    items: [
      { char: '❤️', keywords: 'coracao vermelho amor' },
      { char: '🩷', keywords: 'coracao rosa' },
      { char: '🧡', keywords: 'coracao laranja' },
      { char: '💛', keywords: 'coracao amarelo' },
      { char: '💚', keywords: 'coracao verde' },
      { char: '💙', keywords: 'coracao azul' },
      { char: '💜', keywords: 'coracao roxo' },
      { char: '🖤', keywords: 'coracao preto' },
      { char: '🤍', keywords: 'coracao branco' },
      { char: '💖', keywords: 'coracao brilhante' },
      { char: '💘', keywords: 'cupido flecha' },
      { char: '❤️‍🔥', keywords: 'coracao fogo paixao' },
      { char: '✨', keywords: 'brilho estrelas magia' },
      { char: '💫', keywords: 'estrela cadente' },
      { char: '🔥', keywords: 'fogo top quente' },
      { char: '💯', keywords: 'cem por cento perfeito' },
    ],
  },
  {
    id: 'fun',
    label: 'Diversão',
    icon: '🎉',
    items: [
      { char: '🎉', keywords: 'festa confete parabens' },
      { char: '🎊', keywords: 'celebracao' },
      { char: '🚀', keywords: 'foguete rapido lancamento' },
      { char: '⚡', keywords: 'raio rapido energia' },
      { char: '🎮', keywords: 'jogo videogame' },
      { char: '🏆', keywords: 'trofeu campeao vitoria' },
      { char: '🎲', keywords: 'dado sorteio jogo' },
      { char: '🎧', keywords: 'fone musica audio' },
      { char: '🎵', keywords: 'musica som' },
      { char: '🎬', keywords: 'cinema video filme' },
      { char: '📸', keywords: 'foto camera' },
      { char: '🌟', keywords: 'estrela destaque' },
      { char: '🌈', keywords: 'arco iris cores' },
      { char: '☀️', keywords: 'sol dia' },
      { char: '🌙', keywords: 'lua noite' },
      { char: '☕️', keywords: 'cafe pausa' },
    ],
  },
  {
    id: 'objects',
    label: 'Objetos',
    icon: '📎',
    items: [
      { char: '📱', keywords: 'celular mobile telefone' },
      { char: '💻', keywords: 'notebook computador pc' },
      { char: '🔗', keywords: 'link corrente url' },
      { char: '📎', keywords: 'clipe anexo arquivo' },
      { char: '📄', keywords: 'documento pdf texto' },
      { char: '📌', keywords: 'alfinete fixar pin' },
      { char: '📍', keywords: 'localizacao mapa pino' },
      { char: '🔒', keywords: 'cadeado privado seguro' },
      { char: '🔔', keywords: 'sino notificacao alerta' },
      { char: '💡', keywords: 'ideia lampada' },
      { char: '✅', keywords: 'check feito confirmado' },
      { char: '❌', keywords: 'erro cancelar nao' },
      { char: '⏰', keywords: 'relogio tempo alarme' },
      { char: '🎁', keywords: 'presente surpresa' },
      { char: '📦', keywords: 'pacote entrega' },
      { char: '🛡️', keywords: 'escudo seguranca' },
    ],
  },
];

export function loadRecentEmojis(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_EMOJIS_KEY);
    if (!raw) return ['❤️', '😂', '🔥', '👍', '✨', '🚀', '🥳', '🙏'];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string').slice(0, 24);
    }
  } catch {
    // ignore
  }
  return ['❤️', '😂', '🔥', '👍', '✨', '🚀', '🥳', '🙏'];
}

export function recordRecentEmoji(emoji: string): string[] {
  const current = loadRecentEmojis().filter((e) => e !== emoji);
  const next = [emoji, ...current].slice(0, 24);
  try {
    localStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

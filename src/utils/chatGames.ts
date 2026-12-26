import type { ChatGamePayload, ChatGameSide, ChatGameType } from '../types/app';

export type RpsChoice = 'rock' | 'paper' | 'scissors';

export interface ChatGameActionInput {
  action: 'move' | 'join-team' | 'rematch';
  userId: string;
  userName?: string;
  cellIndex?: number;
  column?: number;
  rpsPick?: RpsChoice;
  side?: ChatGameSide;
  now?: number;
}

export const CHAT_GAME_LABELS: Record<ChatGameType, string> = {
  tictactoe: 'Jogo da Velha',
  connect4: 'Conecta 4',
  rps: 'Pedra · Papel · Tesoura',
  memory: 'Duelo da Memória',
};

const MEMORY_ICON_POOL = ['⚡', '🔥', '🚀', '💎', '🎯', '🌟', '🎧', '🦋'];

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function buildMemoryDeck(seed: string): string[] {
  const chosen = MEMORY_ICON_POOL.slice(0, 6);
  const deck = [...chosen, ...chosen];
  let s = hashSeed(seed) || 1337;
  for (let i = deck.length - 1; i > 0; i -= 1) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

export function createInitialGameState(opts: {
  gameId?: string;
  type: ChatGameType;
  mode: '1v1' | 'team';
  creatorId: string;
  opponentIds?: string[];
  alfaPlayerIds?: string[];
  omegaPlayerIds?: string[];
  alfaName?: string;
  omegaName?: string;
  openOpponent?: boolean;
  now?: number;
}): ChatGamePayload {
  const now = opts.now ?? Date.now();
  const gameId = opts.gameId || `gm-${now}-${Math.random().toString(36).slice(2, 7)}`;

  const teamAlfaIds =
    opts.alfaPlayerIds && opts.alfaPlayerIds.length > 0
      ? Array.from(new Set(opts.alfaPlayerIds))
      : [opts.creatorId];

  const teamOmegaIds =
    opts.omegaPlayerIds && opts.omegaPlayerIds.length > 0
      ? Array.from(new Set(opts.omegaPlayerIds.filter((id) => !teamAlfaIds.includes(id))))
      : Array.from(new Set((opts.opponentIds || []).filter((id) => !teamAlfaIds.includes(id))));

  const openOpponent =
    opts.openOpponent !== undefined
      ? opts.openOpponent
      : opts.mode === 'team' || teamOmegaIds.length === 0;

  const base: ChatGamePayload = {
    gameId,
    type: opts.type,
    mode: opts.mode,
    title: CHAT_GAME_LABELS[opts.type],
    status: 'playing',
    teamAlfa: {
      name: opts.alfaName?.trim() || (opts.mode === 'team' ? 'Equipe Alfa' : 'Jogador X'),
      playerIds: teamAlfaIds,
    },
    teamOmega: {
      name: opts.omegaName?.trim() || (opts.mode === 'team' ? 'Equipe Ômega' : 'Jogador O'),
      playerIds: teamOmegaIds,
    },
    openOpponent,
    turnSide: 'alfa',
    scores: { alfa: 0, omega: 0 },
    round: 1,
    updatedAt: now,
  };

  if (opts.type === 'tictactoe') {
    base.board = Array<ChatGameSide | null>(9).fill(null);
  } else if (opts.type === 'connect4') {
    base.board = Array<ChatGameSide | null>(42).fill(null);
  } else if (opts.type === 'rps') {
    base.rpsChoices = {};
  } else if (opts.type === 'memory') {
    base.memoryCards = buildMemoryDeck(`${gameId}-r1`);
    base.memoryMatched = [];
    base.memoryFlipped = [];
    base.memoryPairs = { alfa: 0, omega: 0 };
  }

  return base;
}

export function getUserGameSide(
  game: ChatGamePayload,
  userId: string
): ChatGameSide | null {
  if (!userId) return null;
  if (game.teamAlfa.playerIds.includes(userId)) return 'alfa';
  if (game.teamOmega.playerIds.includes(userId)) return 'omega';
  return null;
}

export function canUserPlaySide(
  game: ChatGamePayload,
  userId: string,
  side: ChatGameSide
): boolean {
  if (!userId) return false;
  const currentSide = getUserGameSide(game, userId);
  if (currentSide) return currentSide === side;
  if (!game.openOpponent) return false;
  // In open mode, an unassigned player can jump onto the open or target side
  if (side === 'omega') return true;
  return game.mode === 'team';
}

function detectTicTacToeWinner(
  board: (ChatGameSide | null)[]
): { winnerSide?: ChatGameSide | 'draw'; winningIndices?: number[] } {
  const lines = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];
  for (const [a, b, c] of lines) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winnerSide: board[a] as ChatGameSide, winningIndices: [a, b, c] };
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winnerSide: 'draw' };
  }
  return {};
}

function detectConnect4Winner(
  board: (ChatGameSide | null)[]
): { winnerSide?: ChatGameSide | 'draw'; winningIndices?: number[] } {
  const rows = 6;
  const cols = 7;
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const idx = r * cols + c;
      const side = board[idx];
      if (!side) continue;
      for (const [dr, dc] of dirs) {
        const line = [idx];
        for (let step = 1; step < 4; step += 1) {
          const nr = r + dr * step;
          const nc = c + dc * step;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) break;
          const nIdx = nr * cols + nc;
          if (board[nIdx] !== side) break;
          line.push(nIdx);
        }
        if (line.length === 4) {
          return { winnerSide: side, winningIndices: line };
        }
      }
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winnerSide: 'draw' };
  }
  return {};
}

function resolveRpsWinner(a: RpsChoice, b: RpsChoice): ChatGameSide | 'draw' {
  if (a === b) return 'draw';
  if (
    (a === 'rock' && b === 'scissors') ||
    (a === 'paper' && b === 'rock') ||
    (a === 'scissors' && b === 'paper')
  ) {
    return 'alfa';
  }
  return 'omega';
}

export function applyChatGameAction(
  game: ChatGamePayload,
  input: ChatGameActionInput
): ChatGamePayload {
  if (!game || !input.userId) return game;
  const now = input.now ?? Date.now();

  if (input.action === 'join-team') {
    const requestedSide: ChatGameSide = input.side || 'omega';
    const existingSide = getUserGameSide(game, input.userId);
    if (existingSide === requestedSide) return game;
    // Allow switching if game hasn't finished or in team mode
    if (!game.openOpponent && existingSide === null) return game;
    if (game.mode === '1v1' && requestedSide === 'omega' && game.teamOmega.playerIds.length > 0 && existingSide !== 'omega') {
      return game;
    }
    const nextAlfa =
      requestedSide === 'alfa'
        ? Array.from(new Set([...game.teamAlfa.playerIds, input.userId]))
        : game.teamAlfa.playerIds.filter((id) => id !== input.userId);
    const nextOmega =
      requestedSide === 'omega'
        ? Array.from(new Set([...game.teamOmega.playerIds, input.userId]))
        : game.teamOmega.playerIds.filter((id) => id !== input.userId);

    return {
      ...game,
      teamAlfa: { ...game.teamAlfa, playerIds: nextAlfa },
      teamOmega: { ...game.teamOmega, playerIds: nextOmega },
      updatedAt: now,
    };
  }

  if (input.action === 'rematch') {
    if (game.status === 'playing') return game;
    const isMember =
      getUserGameSide(game, input.userId) !== null || Boolean(game.openOpponent);
    if (!isMember) return game;
    const nextRound = game.round + 1;
    const nextTurn: ChatGameSide = nextRound % 2 === 0 ? 'omega' : 'alfa';

    if (game.type === 'tictactoe') {
      return {
        ...game,
        status: 'playing',
        winnerSide: undefined,
        winningIndices: undefined,
        board: Array<ChatGameSide | null>(9).fill(null),
        turnSide: nextTurn,
        round: nextRound,
        lastMoveBy: input.userId,
        lastMoveName: input.userName,
        updatedAt: now,
      };
    }
    if (game.type === 'connect4') {
      return {
        ...game,
        status: 'playing',
        winnerSide: undefined,
        winningIndices: undefined,
        board: Array<ChatGameSide | null>(42).fill(null),
        turnSide: nextTurn,
        round: nextRound,
        lastMoveBy: input.userId,
        lastMoveName: input.userName,
        updatedAt: now,
      };
    }
    if (game.type === 'rps') {
      return {
        ...game,
        status: 'playing',
        winnerSide: undefined,
        rpsChoices: {},
        rpsLastReveal: undefined,
        turnSide: 'alfa',
        round: nextRound,
        lastMoveBy: input.userId,
        lastMoveName: input.userName,
        updatedAt: now,
      };
    }
    if (game.type === 'memory') {
      return {
        ...game,
        status: 'playing',
        winnerSide: undefined,
        memoryCards: buildMemoryDeck(`${game.gameId}-r${nextRound}`),
        memoryMatched: [],
        memoryFlipped: [],
        memoryPairs: { alfa: 0, omega: 0 },
        turnSide: nextTurn,
        round: nextRound,
        lastMoveBy: input.userId,
        lastMoveName: input.userName,
        updatedAt: now,
      };
    }
    return game;
  }

  // 'move' action
  if (game.status !== 'playing') return game;

  // Auto-enlist unassigned user onto open opponent / team when allowed
  let workingGame = game;
  let userSide = getUserGameSide(workingGame, input.userId);
  if (!userSide && workingGame.openOpponent) {
    const enlistSide: ChatGameSide =
      workingGame.type === 'rps'
        ? workingGame.teamOmega.playerIds.length === 0
          ? 'omega'
          : workingGame.teamAlfa.playerIds.length <= workingGame.teamOmega.playerIds.length
          ? 'alfa'
          : 'omega'
        : workingGame.turnSide;

    if (
      workingGame.mode === 'team' ||
      (enlistSide === 'omega' && workingGame.teamOmega.playerIds.length === 0)
    ) {
      workingGame = {
        ...workingGame,
        teamAlfa:
          enlistSide === 'alfa'
            ? {
                ...workingGame.teamAlfa,
                playerIds: [...workingGame.teamAlfa.playerIds, input.userId],
              }
            : workingGame.teamAlfa,
        teamOmega:
          enlistSide === 'omega'
            ? {
                ...workingGame.teamOmega,
                playerIds: [...workingGame.teamOmega.playerIds, input.userId],
              }
            : workingGame.teamOmega,
      };
      userSide = enlistSide;
    }
  }

  if (!userSide) return game;

  if (workingGame.type === 'tictactoe') {
    if (userSide !== workingGame.turnSide) return game;
    const idx = input.cellIndex;
    if (typeof idx !== 'number' || idx < 0 || idx >= 9) return game;
    const board = [...(workingGame.board || Array<ChatGameSide | null>(9).fill(null))];
    if (board[idx] !== null) return game;
    board[idx] = userSide;
    const res = detectTicTacToeWinner(board);
    const nextScores = { ...workingGame.scores };
    if (res.winnerSide === 'alfa') nextScores.alfa += 1;
    if (res.winnerSide === 'omega') nextScores.omega += 1;
    return {
      ...workingGame,
      board,
      status: res.winnerSide ? (res.winnerSide === 'draw' ? 'draw' : 'won') : 'playing',
      winnerSide: res.winnerSide,
      winningIndices: res.winningIndices,
      scores: nextScores,
      turnSide: userSide === 'alfa' ? 'omega' : 'alfa',
      lastMoveBy: input.userId,
      lastMoveName: input.userName,
      updatedAt: now,
    };
  }

  if (workingGame.type === 'connect4') {
    if (userSide !== workingGame.turnSide) return game;
    const col = input.column;
    if (typeof col !== 'number' || col < 0 || col >= 7) return game;
    const board = [...(workingGame.board || Array<ChatGameSide | null>(42).fill(null))];
    let targetIdx = -1;
    for (let r = 5; r >= 0; r -= 1) {
      const idx = r * 7 + col;
      if (board[idx] === null) {
        targetIdx = idx;
        break;
      }
    }
    if (targetIdx < 0) return game;
    board[targetIdx] = userSide;
    const res = detectConnect4Winner(board);
    const nextScores = { ...workingGame.scores };
    if (res.winnerSide === 'alfa') nextScores.alfa += 1;
    if (res.winnerSide === 'omega') nextScores.omega += 1;
    return {
      ...workingGame,
      board,
      status: res.winnerSide ? (res.winnerSide === 'draw' ? 'draw' : 'won') : 'playing',
      winnerSide: res.winnerSide,
      winningIndices: res.winningIndices,
      scores: nextScores,
      turnSide: userSide === 'alfa' ? 'omega' : 'alfa',
      lastMoveBy: input.userId,
      lastMoveName: input.userName,
      updatedAt: now,
    };
  }

  if (workingGame.type === 'rps') {
    const pick = input.rpsPick;
    if (pick !== 'rock' && pick !== 'paper' && pick !== 'scissors') return game;
    const choices = { ...(workingGame.rpsChoices || {}), [userSide]: pick };
    const alfaPick = choices.alfa;
    const omegaPick = choices.omega;
    if (alfaPick && omegaPick) {
      const winnerSide = resolveRpsWinner(alfaPick, omegaPick);
      const nextScores = { ...workingGame.scores };
      if (winnerSide === 'alfa') nextScores.alfa += 1;
      if (winnerSide === 'omega') nextScores.omega += 1;
      return {
        ...workingGame,
        rpsChoices: choices,
        rpsLastReveal: { alfaPick, omegaPick, winnerSide },
        status: winnerSide === 'draw' ? 'draw' : 'won',
        winnerSide,
        scores: nextScores,
        lastMoveBy: input.userId,
        lastMoveName: input.userName,
        updatedAt: now,
      };
    }
    return {
      ...workingGame,
      rpsChoices: choices,
      lastMoveBy: input.userId,
      lastMoveName: input.userName,
      updatedAt: now,
    };
  }

  if (workingGame.type === 'memory') {
    if (userSide !== workingGame.turnSide) return game;
    const idx = input.cellIndex;
    const cards = workingGame.memoryCards || [];
    const matched = [...(workingGame.memoryMatched || [])];
    if (typeof idx !== 'number' || idx < 0 || idx >= cards.length) return game;
    if (matched.includes(idx)) return game;

    // If previous turn left 2 unmatched cards flipped, clear them first and flip this new card
    let flipped = [...(workingGame.memoryFlipped || [])];
    if (flipped.length >= 2) {
      flipped = [];
    }
    if (flipped.includes(idx)) return game;
    flipped.push(idx);

    if (flipped.length === 1) {
      return {
        ...workingGame,
        memoryFlipped: flipped,
        lastMoveBy: input.userId,
        lastMoveName: input.userName,
        updatedAt: now,
      };
    }

    // 2 cards flipped: check pair match
    const [a, b] = flipped;
    const pairs = { ...(workingGame.memoryPairs || { alfa: 0, omega: 0 }) };
    if (cards[a] === cards[b]) {
      const nextMatched = [...matched, a, b];
      pairs[userSide] += 1;
      const allMatched = nextMatched.length >= cards.length;
      let winnerSide: ChatGameSide | 'draw' | undefined;
      let status: ChatGamePayload['status'] = 'playing';
      const nextScores = { ...workingGame.scores };
      if (allMatched) {
        if (pairs.alfa > pairs.omega) {
          winnerSide = 'alfa';
          status = 'won';
          nextScores.alfa += 1;
        } else if (pairs.omega > pairs.alfa) {
          winnerSide = 'omega';
          status = 'won';
          nextScores.omega += 1;
        } else {
          winnerSide = 'draw';
          status = 'draw';
        }
      }
      return {
        ...workingGame,
        memoryMatched: nextMatched,
        memoryFlipped: [],
        memoryPairs: pairs,
        status,
        winnerSide,
        scores: nextScores,
        turnSide: userSide, // Keep turn on pair match!
        lastMoveBy: input.userId,
        lastMoveName: input.userName,
        updatedAt: now,
      };
    }

    // Mismatch: keep both visible in memoryFlipped and hand turn to opponent
    return {
      ...workingGame,
      memoryFlipped: [a, b],
      turnSide: userSide === 'alfa' ? 'omega' : 'alfa',
      lastMoveBy: input.userId,
      lastMoveName: input.userName,
      updatedAt: now,
    };
  }

  return workingGame;
}

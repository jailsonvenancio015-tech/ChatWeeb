import React from 'react';
import { Gamepad2, Lock, RotateCcw, Trophy, Users } from 'lucide-react';
import type { ChatGamePayload, ChatGameSide, UserProfile } from '../types/app';
import { canUserPlaySide, getUserGameSide, type RpsChoice } from '../utils/chatGames';

interface ChatGameCardProps {
  game: ChatGamePayload;
  currentUserId: string;
  profiles: Record<string, UserProfile>;
  isOwn: boolean;
  onAction: (action: {
    action: 'move' | 'join-team' | 'rematch';
    cellIndex?: number;
    column?: number;
    rpsPick?: RpsChoice;
    side?: ChatGameSide;
  }) => void;
}

const RPS_OPTIONS: { id: RpsChoice; emoji: string; label: string }[] = [
  { id: 'rock', emoji: '🪨', label: 'Pedra' },
  { id: 'paper', emoji: '📄', label: 'Papel' },
  { id: 'scissors', emoji: '✂️', label: 'Tesoura' },
];

export const ChatGameCard: React.FC<ChatGameCardProps> = ({
  game,
  currentUserId,
  profiles,
  isOwn,
  onAction,
}) => {
  const userSide = getUserGameSide(game, currentUserId);
  const canPlayCurrentTurn =
    game.status === 'playing' &&
    (game.type === 'rps'
      ? userSide !== null || Boolean(game.openOpponent)
      : canUserPlaySide(game, currentUserId, game.turnSide));

  const formatRoster = (ids: string[], fallback: string) => {
    if (!ids || ids.length === 0) return fallback;
    return ids
      .map((id) => {
        if (id === currentUserId) return 'Você';
        return profiles[id]?.name?.split(' ')[0] || 'Jogador';
      })
      .join(', ');
  };

  const alfaLabel = formatRoster(game.teamAlfa.playerIds, game.teamAlfa.name);
  const omegaLabel = formatRoster(
    game.teamOmega.playerIds,
    game.openOpponent ? 'Livre para entrar' : game.teamOmega.name
  );

  const activeTurnLabel =
    game.status === 'won'
      ? `Vitória: ${game.winnerSide === 'alfa' ? alfaLabel : omegaLabel}`
      : game.status === 'draw'
      ? 'Empate nesta rodada!'
      : game.type === 'rps'
      ? 'Escolha secreta simultânea'
      : game.turnSide === userSide
      ? 'Sua vez de jogar!'
      : `Vez de ${game.turnSide === 'alfa' ? alfaLabel : omegaLabel}`;

  const showJoinButtons =
    game.status === 'playing' &&
    Boolean(game.openOpponent) &&
    (game.mode === 'team' || userSide === null);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`relative overflow-hidden mb-1.5 rounded-xl p-3.5 min-w-[262px] sm:min-w-[308px] max-w-[348px] space-y-3 border transition-all ${
        isOwn
          ? 'bg-black/[0.06] dark:bg-black/25 border-black/10 dark:border-white/15 text-inherit'
          : 'bg-[#f0f2f5] dark:bg-zinc-900 border-black/10 dark:border-white/10 text-[var(--ink)]'
      }`}
    >
      <div className="relative space-y-2.5">
        {/* Header & Scoreboard */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 pappo-grad text-white shadow-sm">
              <Gamepad2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold truncate leading-tight">{game.title}</p>
              <p className="text-[10px] opacity-75 flex items-center gap-1">
                {game.mode === 'team' && <Users className="w-2.5 h-2.5" />}
                <span>
                  {game.mode === 'team' ? 'Em Equipe' : '1 vs 1'} · Rodada {game.round}
                </span>
              </p>
            </div>
          </div>

          <div
            className={`px-2.5 py-1 rounded-full font-mono text-[11px] font-bold shrink-0 border ${
              isOwn
                ? 'bg-black/[0.08] dark:bg-black/30 border-black/10 dark:border-white/15 text-inherit'
                : 'bg-white dark:bg-secondary border-[var(--line)] text-[var(--ink)]'
            }`}
          >
            {game.scores.alfa} × {game.scores.omega}
          </div>
        </div>

        {/* Team / Player Cards */}
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <div
            className={`px-2.5 py-1.5 rounded-xl border transition-all ${
              game.status === 'playing' && game.type !== 'rps' && game.turnSide === 'alfa'
                ? 'bg-primary/10 border-primary/60 shadow-sm'
                : isOwn
                ? 'bg-black/[0.05] dark:bg-black/20 border-black/10 dark:border-white/15'
                : 'bg-white dark:bg-secondary border-[var(--line)]'
            }`}
          >
            <div className="flex items-center gap-1 font-bold truncate">
              <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
              <span className="truncate">{game.teamAlfa.name}</span>
            </div>
            <p className="text-[10px] opacity-80 truncate mt-0.5">{alfaLabel}</p>
          </div>

          <div
            className={`px-2.5 py-1.5 rounded-xl border transition-all ${
              game.status === 'playing' && game.type !== 'rps' && game.turnSide === 'omega'
                ? 'bg-rose-500/15 border-rose-500/50 shadow-sm'
                : isOwn
                ? 'bg-black/[0.05] dark:bg-black/20 border-black/10 dark:border-white/15'
                : 'bg-white dark:bg-secondary border-[var(--line)]'
            }`}
          >
            <div className="flex items-center gap-1 font-bold truncate">
              <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
              <span className="truncate">{game.teamOmega.name}</span>
            </div>
            <p className="text-[10px] opacity-80 truncate mt-0.5">{omegaLabel}</p>
          </div>
        </div>

        {/* Team join / switch buttons when open */}
        {showJoinButtons && (
          <div className="flex items-center gap-1.5">
            {game.mode === 'team' && userSide !== 'alfa' && (
              <button
                type="button"
                onClick={() => onAction({ action: 'join-team', side: 'alfa' })}
                className="flex-1 min-h-[32px] px-2 py-1 rounded-xl text-[11px] font-semibold cursor-pointer border transition-transform active:scale-95 bg-primary/10 hover:bg-primary/20 border-primary/35 text-foreground"
              >
                Entrar na Alfa
              </button>
            )}
            {userSide !== 'omega' && (
              <button
                type="button"
                onClick={() => onAction({ action: 'join-team', side: 'omega' })}
                className="flex-1 min-h-[32px] px-2 py-1 rounded-xl text-[11px] font-semibold cursor-pointer border transition-transform active:scale-95 bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/30 text-rose-600 dark:text-rose-300"
              >
                {game.mode === 'team' ? 'Entrar na Ômega' : 'Aceitar desafio'}
              </button>
            )}
          </div>
        )}

        {/* Turn / Status Pill */}
        <div
          className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold flex items-center justify-between gap-2 ${
            game.status === 'won'
              ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
              : game.status === 'draw'
              ? 'bg-amber-500/20 border border-amber-500/40 text-amber-800 dark:text-amber-200'
              : isOwn
              ? 'bg-black/[0.06] dark:bg-black/25 border border-black/10 dark:border-white/15'
              : 'bg-white dark:bg-secondary border border-[var(--line)]'
          }`}
        >
          <span className="flex items-center gap-1.5 truncate">
            {game.status === 'won' && <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
            <span className="truncate">{activeTurnLabel}</span>
          </span>
          {game.lastMoveName && game.status === 'playing' && (
            <span className="text-[10px] opacity-70 truncate shrink-0">
              Última: {game.lastMoveName.split(' ')[0]}
            </span>
          )}
        </div>

        {/* GAME 1: JOGO DA VELHA (3x3) */}
        {game.type === 'tictactoe' && (
          <div
            className="grid grid-cols-3 gap-2 mx-auto max-w-[216px]"
            role="grid"
            aria-label="Tabuleiro Jogo da Velha"
          >
            {(game.board || Array(9).fill(null)).map((cell, idx) => {
              const isWin = game.winningIndices?.includes(idx);
              const clickable = game.status === 'playing' && cell === null && canPlayCurrentTurn;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!clickable}
                  aria-label={`Casa ${idx + 1}${cell ? ` marcada ${cell === 'alfa' ? 'X' : 'O'}` : ''}`}
                  onClick={() => onAction({ action: 'move', cellIndex: idx })}
                  className={`h-14 sm:h-16 rounded-2xl text-2xl font-display font-extrabold flex items-center justify-center transition-all border ${
                    isWin
                      ? 'bg-primary/25 border-primary scale-[1.03] shadow-lg'
                      : isOwn
                      ? 'bg-white/75 dark:bg-white/10 border-black/10 dark:border-white/20 hover:bg-white dark:hover:bg-white/20'
                      : 'bg-white dark:bg-secondary border-[var(--line)] hover:border-primary'
                  } ${clickable ? 'cursor-pointer active:scale-92' : 'cursor-default'}`}
                >
                  {cell === 'alfa' && (
                    <span className="text-foreground">✕</span>
                  )}
                  {cell === 'omega' && (
                    <span className="text-rose-500 dark:text-rose-400">○</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* GAME 2: CONECTA 4 (6x7) */}
        {game.type === 'connect4' && (
          <div
            className="p-2 rounded-2xl border bg-zinc-900 border-primary/30 text-white"
            role="grid"
            aria-label="Tabuleiro Conecta 4"
          >
            <div className="grid grid-cols-7 gap-1.5">
              {(game.board || Array(42).fill(null)).map((cell, idx) => {
                const col = idx % 7;
                const colHasSpace = (game.board?.[col] ?? null) === null;
                const clickable = game.status === 'playing' && colHasSpace && canPlayCurrentTurn;
                const isWin = game.winningIndices?.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!clickable}
                    aria-label={`Coluna ${col + 1}`}
                    onClick={() => onAction({ action: 'move', column: col })}
                    className={`aspect-square w-full min-w-[28px] rounded-full border transition-all flex items-center justify-center ${
                      cell === 'alfa'
                        ? 'bg-gradient-to-br from-emerald-400 to-emerald-600 border-white/60 shadow-inner'
                        : cell === 'omega'
                        ? 'bg-gradient-to-br from-rose-400 to-amber-400 border-white/60 shadow-inner'
                        : 'bg-white/10 border-white/15 hover:bg-white/20'
                    } ${isWin ? 'ring-2 ring-emerald-300 scale-105' : ''} ${
                      clickable ? 'cursor-pointer active:scale-90' : 'cursor-default'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* GAME 3: PEDRA · PAPEL · TESOURA */}
        {game.type === 'rps' && (
          <div className="space-y-2.5">
            {game.status === 'playing' ? (
              <>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="px-2.5 py-2 rounded-xl bg-black/[0.06] dark:bg-black/25 border border-black/10 dark:border-white/15 flex items-center justify-between gap-1">
                    <span>{game.teamAlfa.name}</span>
                    {game.rpsChoices?.alfa ? (
                      <span className="inline-flex items-center gap-1 text-foreground font-semibold">
                        <Lock className="w-3 h-3" />
                        {userSide === 'alfa'
                          ? RPS_OPTIONS.find((o) => o.id === game.rpsChoices?.alfa)?.emoji
                          : 'Pronto'}
                      </span>
                    ) : (
                      <span className="opacity-65">Escolhendo…</span>
                    )}
                  </div>
                  <div className="px-2.5 py-2 rounded-xl bg-black/[0.06] dark:bg-black/25 border border-black/10 dark:border-white/15 flex items-center justify-between gap-1">
                    <span>{game.teamOmega.name}</span>
                    {game.rpsChoices?.omega ? (
                      <span className="inline-flex items-center gap-1 text-foreground font-semibold">
                        <Lock className="w-3 h-3" />
                        {userSide === 'omega'
                          ? RPS_OPTIONS.find((o) => o.id === game.rpsChoices?.omega)?.emoji
                          : 'Pronto'}
                      </span>
                    ) : (
                      <span className="opacity-65">Escolhendo…</span>
                    )}
                  </div>
                </div>

                {canPlayCurrentTurn && (
                  <div className="grid grid-cols-3 gap-2">
                    {RPS_OPTIONS.map((opt) => {
                      const pickedMine = userSide && game.rpsChoices?.[userSide] === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onAction({ action: 'move', rpsPick: opt.id })}
                          className={`min-h-[54px] rounded-2xl border flex flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-all cursor-pointer active:scale-95 ${
                            pickedMine
                              ? 'pappo-grad text-white border-transparent shadow-md'
                              : isOwn
                              ? 'bg-white/75 dark:bg-white/15 hover:bg-white dark:hover:bg-white/25 border-black/10 dark:border-white/20 text-inherit'
                              : 'bg-white dark:bg-secondary hover:border-primary border-[var(--line)]'
                          }`}
                        >
                          <span className="text-xl leading-none">{opt.emoji}</span>
                          <span className="text-[10px]">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              game.rpsLastReveal && (
                <div className="flex items-center justify-around py-2.5 px-3 rounded-2xl bg-black/[0.06] dark:bg-black/25 border border-black/10 dark:border-white/15">
                  <div className="text-center">
                    <span className="text-3xl">
                      {RPS_OPTIONS.find((o) => o.id === game.rpsLastReveal?.alfaPick)?.emoji}
                    </span>
                    <p className="text-[10px] font-semibold mt-1 opacity-85">{game.teamAlfa.name}</p>
                  </div>
                  <span className="font-display text-xs font-bold opacity-70">VS</span>
                  <div className="text-center">
                    <span className="text-3xl">
                      {RPS_OPTIONS.find((o) => o.id === game.rpsLastReveal?.omegaPick)?.emoji}
                    </span>
                    <p className="text-[10px] font-semibold mt-1 opacity-85">{game.teamOmega.name}</p>
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* GAME 4: DUELO DA MEMÓRIA (4x3 = 12 cartas) */}
        {game.type === 'memory' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] opacity-85 px-0.5">
              <span>Pares Alfa: {game.memoryPairs?.alfa ?? 0}</span>
              <span>Pares Ômega: {game.memoryPairs?.omega ?? 0}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5" role="grid" aria-label="Duelo da Memória">
              {(game.memoryCards || []).map((icon, idx) => {
                const isMatched = Boolean(game.memoryMatched?.includes(idx));
                const isFlipped = Boolean(game.memoryFlipped?.includes(idx));
                const isRevealed = isMatched || isFlipped;
                const clickable =
                  game.status === 'playing' &&
                  !isMatched &&
                  !(game.memoryFlipped?.length === 1 && isFlipped) &&
                  canPlayCurrentTurn;

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!clickable}
                    aria-label={isRevealed ? `Carta ${icon}` : `Carta virada ${idx + 1}`}
                    onClick={() => onAction({ action: 'move', cellIndex: idx })}
                    className={`h-12 sm:h-13 rounded-xl border text-lg flex items-center justify-center transition-all ${
                      isMatched
                        ? 'bg-primary/20 border-primary/60 scale-[0.98]'
                        : isFlipped
                        ? isOwn
                          ? 'bg-white dark:bg-white/25 border-primary shadow-sm'
                          : 'bg-white dark:bg-secondary border-primary shadow-sm'
                        : isOwn
                        ? 'bg-white/70 dark:bg-white/12 border-black/10 dark:border-white/20 hover:bg-white dark:hover:bg-white/22'
                        : 'bg-white dark:bg-secondary border-[var(--line)] hover:border-primary'
                    } ${clickable ? 'cursor-pointer active:scale-92' : 'cursor-default'}`}
                  >
                    {isRevealed ? (
                      <span>{icon}</span>
                    ) : (
                      <span className="text-xs opacity-50 font-bold">✦</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Rematch button when round ends */}
        {game.status !== 'playing' && (
          <button
            type="button"
            onClick={() => onAction({ action: 'rematch' })}
            className="w-full min-h-[38px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-transform active:scale-95 pappo-grad text-white shadow-sm"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Jogar revanche</span>
          </button>
        )}
      </div>
    </div>
  );
};

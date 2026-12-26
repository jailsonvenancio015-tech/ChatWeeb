import test from 'node:test';
import assert from 'node:assert/strict';
import { applyChatGameAction, createInitialGameState } from './chatGames.ts';

test('tictactoe enforces turns, open join, win detection, and cumulative rematch score', () => {
  let g = createInitialGameState({
    gameId: 'ttt-1',
    type: 'tictactoe',
    mode: '1v1',
    creatorId: 'u-ana',
    opponentIds: ['u-bob'],
    now: 1000,
  });

  // Ana plays X on 0
  g = applyChatGameAction(g, { action: 'move', userId: 'u-ana', cellIndex: 0, now: 1001 });
  assert.equal(g.board?.[0], 'alfa');
  assert.equal(g.turnSide, 'omega');

  // Ana cannot double play out of turn
  const invalid = applyChatGameAction(g, { action: 'move', userId: 'u-ana', cellIndex: 1, now: 1002 });
  assert.equal(invalid.board?.[1], null);

  g = applyChatGameAction(g, { action: 'move', userId: 'u-bob', cellIndex: 3, now: 1003 });
  g = applyChatGameAction(g, { action: 'move', userId: 'u-ana', cellIndex: 1, now: 1004 });
  g = applyChatGameAction(g, { action: 'move', userId: 'u-bob', cellIndex: 4, now: 1005 });
  g = applyChatGameAction(g, { action: 'move', userId: 'u-ana', cellIndex: 2, now: 1006 });

  assert.equal(g.status, 'won');
  assert.equal(g.winnerSide, 'alfa');
  assert.deepEqual(g.winningIndices, [0, 1, 2]);
  assert.equal(g.scores.alfa, 1);

  // Rematch resets board, keeps score, alternates starter
  g = applyChatGameAction(g, { action: 'rematch', userId: 'u-bob', now: 1007 });
  assert.equal(g.status, 'playing');
  assert.equal(g.round, 2);
  assert.equal(g.turnSide, 'omega');
  assert.equal(g.scores.alfa, 1);
  assert.equal(g.board?.every((c) => c === null), true);
});

test('connect4 drops pieces to lowest row and supports team mode joining & horizontal win', () => {
  let g = createInitialGameState({
    gameId: 'c4-1',
    type: 'connect4',
    mode: 'team',
    creatorId: 'u-a1',
    alfaPlayerIds: ['u-a1', 'u-a2'],
    omegaPlayerIds: ['u-b1'],
    openOpponent: true,
    now: 2000,
  });

  // New user joins team omega
  g = applyChatGameAction(g, { action: 'join-team', userId: 'u-b2', side: 'omega', now: 2001 });
  assert.equal(g.teamOmega.playerIds.includes('u-b2'), true);

  // Alternating moves to give Alfa bottom row columns 0,1,2,3
  g = applyChatGameAction(g, { action: 'move', userId: 'u-a1', column: 0, now: 2002 });
  assert.equal(g.board?.[35], 'alfa'); // Row 5, Col 0
  g = applyChatGameAction(g, { action: 'move', userId: 'u-b2', column: 0, now: 2003 });
  assert.equal(g.board?.[28], 'omega'); // Row 4, Col 0 stacked above!

  g = applyChatGameAction(g, { action: 'move', userId: 'u-a2', column: 1, now: 2004 });
  g = applyChatGameAction(g, { action: 'move', userId: 'u-b1', column: 1, now: 2005 });
  g = applyChatGameAction(g, { action: 'move', userId: 'u-a1', column: 2, now: 2006 });
  g = applyChatGameAction(g, { action: 'move', userId: 'u-b2', column: 2, now: 2007 });
  g = applyChatGameAction(g, { action: 'move', userId: 'u-a2', column: 3, now: 2008 });

  assert.equal(g.status, 'won');
  assert.equal(g.winnerSide, 'alfa');
  assert.deepEqual(g.winningIndices, [35, 36, 37, 38]);
  assert.equal(g.scores.alfa, 1);
});

test('rps collects simultaneous secret picks and resolves when both sides lock', () => {
  let g = createInitialGameState({
    gameId: 'rps-1',
    type: 'rps',
    mode: '1v1',
    creatorId: 'u-1',
    opponentIds: ['u-2'],
    now: 3000,
  });

  g = applyChatGameAction(g, { action: 'move', userId: 'u-1', rpsPick: 'rock', now: 3001 });
  assert.equal(g.status, 'playing');
  assert.equal(g.rpsChoices?.alfa, 'rock');
  assert.equal(g.rpsLastReveal, undefined);

  g = applyChatGameAction(g, { action: 'move', userId: 'u-2', rpsPick: 'paper', now: 3002 });
  assert.equal(g.status, 'won');
  assert.equal(g.winnerSide, 'omega');
  assert.equal(g.scores.omega, 1);
  assert.equal(g.rpsLastReveal?.alfaPick, 'rock');
  assert.equal(g.rpsLastReveal?.omegaPick, 'paper');
});

test('memory game flips cards, keeps turn on match, switches turn on mismatch', () => {
  let g = createInitialGameState({
    gameId: 'mem-1',
    type: 'memory',
    mode: '1v1',
    creatorId: 'u-1',
    opponentIds: ['u-2'],
    now: 4000,
  });

  const cards = g.memoryCards!;
  const firstIdx = 0;
  const matchIdx = cards.findIndex((c, i) => i !== firstIdx && c === cards[firstIdx]);
  const mismatchIdx = cards.findIndex((c, i) => i !== firstIdx && c !== cards[firstIdx]);

  // Match keeps turn
  g = applyChatGameAction(g, { action: 'move', userId: 'u-1', cellIndex: firstIdx, now: 4001 });
  g = applyChatGameAction(g, { action: 'move', userId: 'u-1', cellIndex: matchIdx, now: 4002 });
  assert.equal(g.memoryMatched?.includes(firstIdx), true);
  assert.equal(g.memoryMatched?.includes(matchIdx), true);
  assert.equal(g.memoryPairs?.alfa, 1);
  assert.equal(g.turnSide, 'alfa');

  // Mismatch passes turn to omega and leaves 2 flipped cards visible
  const nextPickA = cards.findIndex((_, i) => !g.memoryMatched!.includes(i));
  const nextPickB = cards.findIndex(
    (c, i) => !g.memoryMatched!.includes(i) && i !== nextPickA && c !== cards[nextPickA]
  );
  if (nextPickA >= 0 && nextPickB >= 0) {
    g = applyChatGameAction(g, { action: 'move', userId: 'u-1', cellIndex: nextPickA, now: 4003 });
    g = applyChatGameAction(g, { action: 'move', userId: 'u-1', cellIndex: nextPickB, now: 4004 });
    assert.equal(g.turnSide, 'omega');
    assert.deepEqual(g.memoryFlipped, [nextPickA, nextPickB]);

    // Omega clicking a card clears mismatch and flips Omega's choice
    const omegaPick = mismatchIdx >= 0 && !g.memoryMatched!.includes(mismatchIdx) ? mismatchIdx : nextPickA;
    g = applyChatGameAction(g, { action: 'move', userId: 'u-2', cellIndex: omegaPick, now: 4005 });
    assert.deepEqual(g.memoryFlipped, [omegaPick]);
  }
});

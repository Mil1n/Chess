import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { newGame, play, flag, parsePosition, replay, pgn, remaining } from '../shared/game.js';
import { puzzles } from '../shared/puzzles.js';
const setup = () =>
  newGame({ mode: 'local', time: '3+2', players: { w: { name: 'Alice' }, b: { name: 'Bob' } } }, 0);
test('clock uses timestamps and never increments a flagged player', () => {
  const game = setup(),
    b = replay(game);
  assert.equal(play(game, b, 'e2e5', 600), null);
  assert.equal(play(game, b, 'e2e4q', 600), null);
  assert.equal(play(game, b, 'e2e4', 1000).san, 'e4');
  assert.equal(game.clock.w, 181000);
  assert.equal(remaining(game, 'b', b.turn(), 30000), 151000);
  assert.equal(flag(game, b, 181001), true);
  assert.equal(play(game, b, 'e7e5', 181002), null);
  assert.equal(game.outcome.winner, 'w');
});
test('PGN round trips full SAN with castling past 12 plies', () => {
  const game = setup(),
    b = replay(game);
  for (const uci of 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6'.split(' '))
    assert.ok(play(game, b, uci, 0));
  const parsed = new Chess();
  parsed.loadPgn(pgn(game));
  assert.equal(parsed.fen(), b.fen());
  assert.equal(parsed.history().length, 14);
  assert.equal(parsed.history()[8], 'O-O');
});
test('mate, repetition, en passant and underpromotion', () => {
  for (const [moves, expected] of [
    ['f2f3 e7e5 g2g4 d8h4', 'Мат'],
    ['g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8', 'Повторение позиции'],
  ]) {
    const game = setup(),
      b = replay(game);
    for (const uci of moves.split(' ')) assert.ok(play(game, b, uci, 0));
    assert.equal(game.outcome.reason, expected);
  }
  const game = setup(),
    b = replay(game);
  for (const uci of 'e2e4 a7a6 e4e5 d7d5 e5d6'.split(' ')) assert.ok(play(game, b, uci, 0));
  assert.equal(b.get('d5'), undefined);
  const fen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
  assert.equal(play(setup(), parsePosition(fen), 'a7a8n', 0).promotion, 'n');
  assert.throws(() => parsePosition('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1'));
});
test('every training position has exactly one mate', () => {
  assert.equal(new Set(puzzles).size, puzzles.length);
  for (const fen of puzzles)
    assert.equal(
      parsePosition(fen)
        .moves()
        .filter((m) => m.endsWith('#')).length,
      1,
      fen,
    );
});

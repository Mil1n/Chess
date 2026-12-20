import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { comment, mistake, chooseMove, repertoire } from '../src/engine.js';

test('mirror remembers moves by the owner at the same position, including online games', () => {
  const board = new Chess();
  const players = { w: { id: 5 }, b: { id: 9 } };
  const history = [{ players, start: DEFAULT_POSITION, mode: 'online', moves: ['b2b4', 'e7e5'] }];
  const book = repertoire(history, 5);
  assert.equal(chooseMove(board, [{ move: 'e2e4', cp: 40 }], 10, 'mirror', book), 'b2b4');
  board.move('b4');
  assert.equal(chooseMove(board, [{ move: 'd7d5', cp: 40 }], 10, 'mirror', book), 'd7d5');
});
test('a swing against black is a mistake, a mating move ends the analysis', () => {
  const board = new Chess();
  board.move('e4');
  const m = board.move('f6');
  assert.equal(mistake(m, { white: 20, move: 'e7e5' }, { white: 220 }), true);
  assert.equal(mistake(m, { white: 20, move: 'e7e5' }, { white: -140 }), false);
  const end = 'Чёрные победили · Мат';
  assert.equal(comment(null, null, null, end), end);
});
test('attack and defence prefer different engine candidates at equal strength', () => {
  const board = new Chess();
  board.move('e4');
  board.move('d5');
  const lines = [
    { move: 'e4d5', cp: 15 },
    { move: 'e4e5', cp: 22 },
  ];
  assert.equal(chooseMove(board, lines, 10, 'spark'), 'e4d5');
  assert.equal(chooseMove(board, lines, 10, 'rock'), 'e4e5');
});

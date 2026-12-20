import { Chess, DEFAULT_POSITION } from 'chess.js';

export const times = ['1+0', '3+0', '3+2', '5+0', '5+3', '10+0', '10+5', '15+10', '30+20'];
export const opposite = (color) => (color === 'w' ? 'b' : 'w');
export const side = (color) => (color === 'w' ? 'Белые' : 'Чёрные');
export const isUci = (str) => typeof str === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(str);
export const modes = {
  local: 'За одной доской',
  bot: 'С ботом',
  online: 'По сети',
  friend: 'С другом',
  tournament: 'Турнир',
  practice: 'Тренировка',
};
export function newGame(
  { id, mode, players, time, rated = false, start = DEFAULT_POSITION },
  now = Date.now(),
) {
  const ms = Number(time.split('+')[0]) * 60000;
  return {
    id,
    mode,
    players,
    time,
    rated,
    start,
    moves: [],
    created: now,
    clock: { w: ms, b: ms, at: now },
    outcome: null,
    offer: null,
  };
}
export function replay(game, ply = game.moves.length) {
  const board = new Chess(game.start);
  for (const move of game.moves.slice(0, ply)) board.move(move);
  return board;
}
export function remaining(game, color, turn, now = Date.now()) {
  const elapsed = game.outcome || turn !== color ? 0 : Math.max(now - game.clock.at, 0);
  return Math.max(0, game.clock[color] - elapsed);
}
export function finish(game, board, winner, reason, now = Date.now()) {
  if (game.outcome) return;
  const turn = board.turn();
  game.clock[turn] = remaining(game, turn, turn, now);
  game.outcome = { winner, reason };
  game.finished = now;
  game.offer = null;
}
export function adjudicate(game, board, now = Date.now()) {
  if (board.isCheckmate()) finish(game, board, opposite(board.turn()), 'Мат', now);
  else if (board.isStalemate()) finish(game, board, null, 'Пат', now);
  else if (board.isInsufficientMaterial()) finish(game, board, null, 'Недостаточно материала', now);
  else if (board.isThreefoldRepetition()) finish(game, board, null, 'Повторение позиции', now);
  else if (board.isDrawByFiftyMoves()) finish(game, board, null, 'Правило 50 ходов', now);
}
export function flag(game, board, now = Date.now()) {
  if (game.outcome || remaining(game, board.turn(), board.turn(), now) > 0) return false;
  const other = opposite(board.turn());
  const bareKing = !board
    .board()
    .flat()
    .some((p) => p?.color === other && p.type !== 'k');
  finish(
    game,
    board,
    bareKing ? null : other,
    bareKing ? 'Время вышло, у соперника только король' : 'Время вышло',
    now,
  );
  return true;
}
export function play(game, board, uci, now = Date.now()) {
  if (game.outcome || flag(game, board, now) || !isUci(uci)) return null;
  const turn = board.turn();
  let move;
  try {
    move = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
  if (move.lan !== uci) {
    board.undo();
    return null;
  }
  game.clock[turn] = remaining(game, turn, turn, now) + Number(game.time.split('+')[1]) * 1000;
  game.clock.at = now;
  game.moves.push(move.lan);
  game.offer = null;
  adjudicate(game, board, now);
  return move;
}
export function result(game) {
  if (!game.outcome) return '*';
  return game.outcome.winner === 'w' ? '1-0' : game.outcome.winner === 'b' ? '0-1' : '1/2-1/2';
}
export function pgn(game) {
  const board = replay(game);
  const [minutes, increment] = game.time.split('+');
  const headers = {
    Event: 'Chess Prime · ' + modes[game.mode],
    Site: 'Chess Prime',
    Date: new Date(game.created).toISOString().slice(0, 10).replaceAll('-', '.'),
    White: game.players.w.name,
    Black: game.players.b.name,
    Result: result(game),
    TimeControl: minutes * 60 + '+' + increment,
  };
  for (const [key, value] of Object.entries(headers)) board.setHeader(key, value);
  return board.pgn();
}
export function parsePosition(input) {
  const board = new Chess(input.trim());
  // Reject impossible positions before handing a user-supplied FEN to Stockfish.
  const pieces = board.board().flat().filter(Boolean);
  for (const color of ['w', 'b']) {
    const army = pieces.filter((p) => p.color === color);
    if (army.length > 16 || army.filter((p) => p.type === 'p').length > 8)
      throw Error('Слишком много фигур');
    const king = army.find((p) => p.type === 'k');
    if (color !== board.turn() && board.isAttacked(king.square, board.turn()))
      throw Error('Король соперника под шахом');
    const rank = color === 'w' ? 1 : 8;
    const rights = board.getCastlingRights(color);
    for (const [wing, file] of [
      ['k', 'h'],
      ['q', 'a'],
    ]) {
      const rook = board.get(file + rank);
      if (rights[wing] && (king.square !== 'e' + rank || rook?.type !== 'r' || rook.color !== color))
        throw Error('Проверьте рокировку');
    }
  }
  const ep = input.trim().split(/\s+/)[3];
  if (ep && ep !== '-') {
    const pawn = board.get(ep[0] + (board.turn() === 'w' ? '5' : '4'));
    if (board.get(ep) || pawn?.type !== 'p' || pawn.color === board.turn())
      throw Error('Проверьте взятие на проходе');
  }
  return board;
}
export function eloDelta(game) {
  const { w, b } = game.players;
  const score = game.outcome.winner === null ? 0.5 : Number(game.outcome.winner === 'w');
  return Math.round(24 * (score - 1 / (1 + 10 ** ((b.rating - w.rating) / 400))));
}

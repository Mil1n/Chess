import { Chess } from 'chess.js';

export const bots = {
  vector: ['Вектор', 'Универсал', 'Играет сбалансированно'],
  spark: ['Искра', 'Атакует', 'Чаще выбирает шахи и взятия'],
  rock: ['Атлас', 'Защитник', 'Предпочитает спокойные позиции'],
  mirror: ['Зеркало', 'Ваш стиль', 'Повторяет ваши дебюты и привычки'],
};

// One search at a time. Terminating the worker cancels even a long WASM calculation.
export class Engine {
  async search(fen, depth, count = 1) {
    if (this.pending) throw Error('Поиск уже запущен');
    if (!this.worker) {
      this.worker = new Worker('/stockfish-19-lite-single.js');
      this.worker.postMessage('uci');
      this.worker.postMessage('setoption name Hash value 16');
      this.worker.postMessage('isready');
    }
    return new Promise((resolve, reject) => {
      const lines = new Map();
      const timeout = setTimeout(() => this.stop(), 15000);
      this.pending = (result) => {
        this.pending = null;
        clearTimeout(timeout);
        if (result?.length) resolve(result);
        else reject(Error('Stockfish не ответил'));
      };
      this.worker.onerror = () => this.stop();
      this.worker.onmessage = ({ data }) => {
        if (!this.pending || typeof data !== 'string') return;
        const match = data.match(/multipv (\d+) score (cp|mate) (-?\d+).*? pv (\S+)/);
        if (match) {
          const [, index, unit, number, move] = match;
          const cp = unit === 'cp' ? +number : Math.sign(+number) * (10000 - Math.abs(+number));
          lines.set(+index, { move, cp, white: fen.split(' ')[1] === 'w' ? cp : -cp });
        }
        if (data.startsWith('bestmove ')) {
          this.pending([...lines.entries()].sort(([a], [b]) => a - b).map(([, line]) => line));
        }
      };
      for (const cmd of [
        'setoption name MultiPV value ' + count,
        'position fen ' + fen,
        'go depth ' + depth,
      ])
        this.worker.postMessage(cmd);
    });
  }
  stop() {
    this.worker?.terminate();
    this.worker = null;
    this.pending?.(null);
  }
}

const keyFor = (fen) => fen.split(' ').slice(0, 4).join(' ');
const kindOf = (m) => (m.captured ? 'take' : m.san.includes('+') ? 'check' : m.piece);

// Build the repertoire once per game rather than replaying the archive every turn.
export function repertoire(history, userId) {
  const weights = {};
  const positions = new Map();
  for (const game of history.slice(0, 40)) {
    if (game.mode === 'local' || game.mode === 'practice') continue;
    const color = game.color ?? (game.players.w.id === userId ? 'w' : 'b');
    const b = new Chess(game.start);
    for (const uci of game.moves) {
      const m = b.move(uci);
      if (m.color !== color) continue;
      const key = keyFor(m.before);
      const replies = positions.get(key) ?? new Map();
      replies.set(uci, 1 + (replies.get(uci) || 0));
      positions.set(key, replies);
      const kind = kindOf(m);
      weights[kind] = (weights[kind] || 0) + 1;
    }
  }
  return { positions, weights };
}

export function chooseMove(board, lines, level, style, book) {
  const legal = board.moves({ verbose: true });
  const weights = book?.weights ?? {};
  const replies = book?.positions.get(keyFor(board.fen()));
  if (replies) {
    const favorite = [...replies]
      .sort((a, b) => b[1] - a[1])
      .find(([uci]) => legal.some((m) => m.lan === uci));
    if (favorite) return favorite[0];
  }
  if (level <= 3 && Math.random() < (4 - level) * 0.23)
    return legal[Math.floor(Math.random() * legal.length)].lan;
  const noise = [0, 450, 300, 190, 115, 75, 52, 32, 18, 8, 0][level];
  const max = Math.max(1, ...Object.values(weights));
  const ranked = lines.map(({ move, cp }) => {
    const m = legal.find((v) => v.lan === move);
    if (!m) return { move, score: -Infinity };
    const kind = kindOf(m);
    const aggressive = ['take', 'check'].includes(kind);
    let bonus = 0;
    if (style === 'spark' && aggressive) bonus = 65;
    if (style === 'rock')
      bonus = m.isKingsideCastle() || m.isQueensideCastle() ? 75 : aggressive ? -40 : 0;
    if (style === 'mirror') bonus = (70 * (weights[kind] || 0)) / max;
    return { move, score: cp + bonus + Math.random() * noise };
  });
  return ranked.sort((a, b) => b.score - a.score)[0].move;
}

export function comment(move, before, after, ending) {
  if (ending) return ending;
  if (!before || !after) return move ? 'Сыграно ' + move.san + '.' : 'Начальная позиция';
  const loss = Math.max(0, Math.round((before.white - after.white) * (move.color === 'w' ? 1 : -1)));
  const best = new Chess(move.before).move(before.move);
  if (move.lan === best.lan) return 'Лучший ход. ' + describe(best);
  if (loss < 60) return 'Хороший ход. Ещё один вариант — ' + best.san + '.';
  const label = loss > 200 ? 'Зевок' : loss > 100 ? 'Ошибка' : 'Неточность';
  const response = after.move ? new Chess(move.after).move(after.move) : null;
  const threat = response?.san.endsWith('#')
    ? 'Соперник может поставить мат ходом ' + response.san + '.'
    : response?.captured
      ? 'Соперник может взять фигуру на ' + response.to + ' (' + response.san + ').'
      : Math.abs(after.white) > 9000
        ? 'В позиции есть форсированный мат.'
        : 'Потеря около ' + (loss / 100).toFixed(1) + ' пешки по оценке движка.';
  return label + '. ' + threat + ' Лучше ' + best.san + '. ' + describe(best);
}
function describe(move) {
  if (move.san.endsWith('#')) return 'Мат в один ход.';
  if (move.san.includes('+')) return 'Шах вынуждает соперника отвечать на угрозу.';
  if (move.captured) return 'Взятие на ' + move.to + '.';
  if (move.san.startsWith('O-O')) return 'Рокировка уводит короля из центра.';
  if (['e4', 'e5', 'd4', 'd5'].includes(move.to)) return 'Фигура занимает центр.';
  return 'Проверьте продолжение на доске.';
}
export function mistake(move, before, after) {
  if (!before || !after || before.move === move.lan) return false;
  return (before.white - after.white) * (move.color === 'w' ? 1 : -1) >= 100;
}

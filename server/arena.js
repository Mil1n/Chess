import { randomInt, randomUUID } from 'node:crypto';
import { Chess } from 'chess.js';
import {
  eloDelta,
  finish,
  flag,
  isUci,
  newGame,
  opposite,
  play,
  replay,
  times,
} from '../shared/game.js';
import { puzzles } from '../shared/puzzles.js';
import { token } from './store.js';

const rounds = [
  [
    [0, 3],
    [1, 2],
  ],
  [
    [2, 0],
    [3, 1],
  ],
  [
    [0, 1],
    [2, 3],
  ],
];
const shuffle = (items) => {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
};
const requireThat = (ok, message = 'Действие недоступно') => {
  if (!ok) throw Error(message);
};
const requireAccount = (user) => requireThat(!user.guest, 'Сначала войдите в аккаунт');
const ids = (game) => [game.players.w.id, game.players.b.id];

export function createArena(store, send, isHere) {
  const active = new Map(),
    waiting = new Map(),
    duels = new Map(),
    rematches = new Map();
  const events = new Map(
    store.all("SELECT json FROM events WHERE state!='done'").map(({ json }) => {
      const event = JSON.parse(json);
      return [event.id, event];
    }),
  );
  function track(game) {
    const match = { game, board: replay(game) };
    for (const id of ids(game)) active.set(id, match);
  }
  for (const row of store.all('SELECT json FROM games WHERE finished IS NULL'))
    track(JSON.parse(row.json));
  const findEvent = (id) => [...events.values()].find((e) => e.members.some((p) => p.id === id));
  const busy = (id) => active.has(id) || duels.has(id) || findEvent(id);
  function broadcast(game) {
    for (const id of ids(game)) {
      const color = game.players.w.id === id ? 'w' : 'b';
      send(id, {
        type: 'game',
        game,
        color,
        connected: isHere(game.players[opposite(color)].id),
        now: Date.now(),
      });
    }
  }
  function start(a, b, { time, rated = false, mode, eventId }, white = randomInt(2) ? a : b) {
    const players = { w: store.person(white), b: store.person(white === a ? b : a) };
    const game = newGame({ id: randomUUID(), players, mode, time, rated });
    if (eventId) game.eventId = eventId;
    store.save(game);
    for (const id of [a, b]) {
      waiting.delete(id);
      rematches.delete(id);
    }
    track(game);
    return game;
  }
  function saveEvent(event) {
    store.run(
      'UPDATE events SET state=?, json=? WHERE id=?',
      event.state,
      JSON.stringify(event),
      event.id,
    );
    if (event.state === 'done') events.delete(event.id);
  }
  function announce(event) {
    for (const p of event.members) send(p.id, { type: 'event', event });
  }
  function nextRound(event) {
    event.state = 'live';
    event.pending = 2;
    const games = rounds[event.round++].map(([a, b]) => {
      const white = event.members[a].id;
      return start(
        white,
        event.members[b].id,
        { mode: 'tournament', time: '1+0', eventId: event.id },
        white,
      );
    });
    saveEvent(event);
    return games;
  }
  function score(event, game) {
    for (const p of event.members) {
      if (!ids(game).includes(p.id)) continue;
      const winner = game.outcome.winner;
      p.points += winner ? Number(game.players[winner].id === p.id) : 0.5;
    }
    if (--event.pending === 0) {
      if (event.round < rounds.length) return nextRound(event);
      event.state = 'done';
    }
    saveEvent(event);
    return [];
  }
  function persist(game) {
    const event = events.get(game.eventId);
    let next = [];
    store.transaction(() => {
      if (game.outcome) {
        if (game.rated) {
          game.delta = eloDelta(game);
          for (const color of ['w', 'b'])
            store.run(
              'UPDATE users SET rating=rating+? WHERE id=?',
              color === 'w' ? game.delta : -game.delta,
              game.players[color].id,
            );
        }
        for (const id of ids(game)) active.delete(id);
        if (event) next = score(event, game);
      }
      store.save(game);
    });
    broadcast(game);
    if (game.outcome && event) {
      announce(event);
      next.forEach(broadcast);
    }
  }
  function handleGame(user, msg, match) {
    const { game, board } = match;
    const color = user.id === game.players.w.id ? 'w' : 'b';
    requireThat(msg.id === game.id, 'Партия уже сменилась');
    const now = Date.now();
    if (flag(game, board, now)) return persist(game);
    if (msg.type === 'move') {
      requireThat(
        color === board.turn() && msg.ply === game.moves.length && play(game, board, msg.move, now),
        'Ход отклонён',
      );
    } else if (msg.type === 'resign') finish(game, board, opposite(color), 'Сдача', now);
    else if (msg.type === 'draw') {
      if (game.offer === opposite(color)) finish(game, board, null, 'Ничья по соглашению', now);
      else game.offer = color;
    } else if (msg.type === 'decline' && game.offer === opposite(color)) game.offer = null;
    else throw Error('Партия уже идёт');
    persist(game);
  }
  function tournament(user, msg) {
    requireAccount(user);
    const id = user.id;
    const existing = findEvent(id);
    if (msg.type === 'leaveEvent') {
      requireThat(existing?.state === 'open');
      existing.members = existing.members.filter((p) => p.id !== id);
      if (existing.members.length) saveEvent(existing);
      else {
        events.delete(existing.id);
        store.run('DELETE FROM events WHERE id=?', existing.id);
      }
      send(id, { type: 'event', event: null });
      return announce(existing);
    }
    requireThat(!existing && !active.has(id) && !duels.has(id), 'Вы уже участвуете в матче или турнире');
    let event = events.get(msg.event);
    if (msg.type === 'createEvent') {
      requireThat(
        typeof msg.name === 'string' &&
          /^[а-яёa-z0-9 _-]{3,30}$/iu.test(msg.name) &&
          msg.name.trim().length >= 3,
        'Укажите название турнира',
      );
      const eventId = store.run(
        "INSERT INTO events(name,state,json) VALUES(?,'open','{}')",
        msg.name,
      ).lastInsertRowid;
      event = { id: eventId, name: msg.name.trim(), members: [], state: 'open', round: 0 };
      events.set(event.id, event);
    }
    requireThat(event?.state === 'open', 'Набор закончен');
    waiting.delete(id);
    event.members.push({ id, name: user.name, points: 0 });
    let matches = [];
    if (event.members.length === 4)
      store.transaction(() => {
        matches = nextRound(event);
      });
    else saveEvent(event);
    announce(event);
    matches.forEach(broadcast);
  }
  function duelUpdate(duel, done = false) {
    for (const id of duel.ids) {
      const other = duel.ids.find((p) => p !== id);
      const own = duel.scores[id],
        rival = duel.scores[other];
      send(id, {
        type: 'duel',
        id: duel.id,
        own,
        rival,
        opponent: duel.names[other],
        fen: done ? null : duel.tasks[own],
        done,
        until: duel.until,
        now: Date.now(),
      });
      if (done) duels.delete(id);
    }
  }
  function duelMove(id, msg) {
    const duel = duels.get(id);
    if (Date.now() >= duel.until) return duelUpdate(duel, true);
    requireThat(
      msg.type === 'solve' && msg.id === duel.id && msg.index === duel.scores[id] && isUci(msg.move),
    );
    const b = new Chess(duel.tasks[duel.scores[id]]);
    try {
      requireThat(b.move(msg.move).lan === msg.move && b.isCheckmate());
    } catch {
      throw Error('Это не мат. Попробуйте ещё раз');
    }
    duel.scores[id]++;
    duelUpdate(duel, duel.scores[id] === 3);
  }
  function join(user, msg) {
    const id = user.id;
    requireThat(!busy(id) && !waiting.has(id), 'Вы уже в игре или в очереди');
    if (msg.type === 'join') {
      requireThat(typeof msg.code === 'string' && msg.code.length === 48, 'Неверная ссылка');
      const pair = [...waiting].find(([, w]) => w.code === msg.code);
      requireThat(pair && pair[0] !== id, 'Приглашение больше не действует');
      return broadcast(start(pair[0], id, { time: pair[1].time, mode: 'friend' }));
    }
    const duel = msg.type === 'duel';
    const rated = msg.type === 'queue' && msg.rated === true;
    if (rated) requireAccount(user);
    const time = duel ? '1+0' : msg.time;
    requireThat(times.includes(time), 'Неверный контроль времени');
    const entry = { kind: msg.type, rated, time };
    if (msg.type === 'invite') entry.code = token();
    const pair = [...waiting].find(
      ([, w]) => !w.code && w.kind === entry.kind && w.rated === rated && w.time === time,
    );
    if (!pair) {
      waiting.set(id, entry);
      return send(id, { type: 'waiting', entry });
    }
    const other = pair[0];
    if (!duel) return broadcast(start(other, id, { mode: 'online', time, rated }));
    waiting.delete(other);
    const challenge = {
      id: randomUUID(),
      ids: [id, other],
      scores: { [id]: 0, [other]: 0 },
      names: { [id]: user.name, [other]: store.person(other).name },
      tasks: shuffle([...puzzles]).slice(0, 3),
      until: Date.now() + 90000,
    };
    for (const p of challenge.ids) duels.set(p, challenge);
    duelUpdate(challenge);
  }
  function rematch(id, gameId) {
    requireThat(typeof gameId === 'string' && !busy(id) && !waiting.has(id));
    const row = store.get(
      'SELECT json FROM games WHERE id=? AND finished IS NOT NULL AND (w=? OR b=?)',
      gameId,
      id,
      id,
    );
    requireThat(row, 'Партия не найдена');
    const game = JSON.parse(row.json);
    const other = ids(game).find((p) => p !== id);
    requireThat(
      !game.eventId &&
        !busy(other) &&
        !waiting.has(other) &&
        isHere(other) &&
        Date.now() - game.finished < 300000,
      'Соперник недоступен',
    );
    if (rematches.get(other) === game.id) {
      return broadcast(
        start(id, other, { time: game.time, rated: game.rated, mode: game.mode }, game.players.b.id),
      );
    }
    rematches.set(id, game.id);
    send(other, { type: 'rematch', id: game.id });
    send(id, { type: 'notice', message: 'Реванш предложен' });
  }
  function dispatch(id, msg) {
    const user = store.person(id);
    requireThat(msg && typeof msg.type === 'string');
    switch (msg.type) {
      case 'community':
        return send(id, { type: 'community', ...store.community() });
      case 'archive':
        return send(id, {
          type: 'archive',
          games: store.archive(id, Number.isSafeInteger(msg.before) ? msg.before : undefined),
          more: !!msg.before,
        });
      case 'report': {
        requireThat(
          typeof msg.id === 'string' &&
            store.get('SELECT id FROM games WHERE id=? AND (w=? OR b=?)', msg.id, id, id),
        );
        store.run('INSERT OR IGNORE INTO reports VALUES(?,?,?)', msg.id, id, Date.now());
        return send(id, { type: 'notice', message: 'Жалоба сохранена на сервере' });
      }
      case 'club': {
        requireAccount(user);
        let club = msg.club;
        if (msg.name !== undefined) {
          requireThat(
            typeof msg.name === 'string' &&
              /^[а-яёa-z0-9 _-]{3,30}$/iu.test(msg.name) &&
              msg.name.trim().length >= 3,
            'Укажите название клуба',
          );
          const res = store.run('INSERT OR IGNORE INTO clubs(name) VALUES(?)', msg.name.trim());
          requireThat(res.changes, 'Название занято');
          club = res.lastInsertRowid;
        }
        requireThat(
          club === null ||
            (Number.isInteger(club) && store.get('SELECT id FROM clubs WHERE id=?', club)),
        );
        store.run('UPDATE users SET club=? WHERE id=?', club, id);
        send(id, { type: 'user', user: store.person(id) });
        return send(id, { type: 'community', ...store.community() });
      }
      case 'createEvent':
      case 'joinEvent':
      case 'leaveEvent':
        return tournament(user, msg);
      case 'queue':
      case 'invite':
      case 'join':
      case 'duel':
        return join(user, msg);
      case 'rematch':
        return rematch(id, msg.id);
      case 'cancel':
        waiting.delete(id);
        return send(id, { type: 'waiting', entry: null });
      default:
        if (duels.has(id)) return duelMove(id, msg);
        if (active.has(id)) return handleGame(user, msg, active.get(id));
        throw Error('Нет активной партии');
    }
  }
  function connect(id) {
    send(id, { type: 'user', user: store.person(id) });
    const event = findEvent(id);
    if (event) send(id, { type: 'event', event });
    if (active.has(id)) broadcast(active.get(id).game);
    else if (duels.has(id)) duelUpdate(duels.get(id));
    else send(id, { type: 'waiting', entry: waiting.get(id) ?? null });
  }
  function disconnect(id) {
    if (isHere(id)) return;
    waiting.delete(id);
    rematches.delete(id);
    if (active.has(id)) broadcast(active.get(id).game);
  }
  function tick() {
    for (const { game, board } of new Set(active.values())) if (flag(game, board)) persist(game);
    for (const duel of new Set(duels.values())) if (Date.now() >= duel.until) duelUpdate(duel, true);
  }
  return { dispatch, connect, disconnect, tick, busy };
}

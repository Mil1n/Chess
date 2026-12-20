import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { Chess } from 'chess.js';
import { createApp } from '../server/index.js';

async function fixture(t, file = ':memory:') {
  const app = createApp(file);
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  const origin = 'http://127.0.0.1:' + app.address().port;
  const clients = new Set();
  async function close() {
    for (const socket of clients) socket.terminate();
    if (app.listening) await new Promise((resolve) => app.close(resolve));
  }
  t.after(close);
  async function api(path, body = {}, cookie = '', site = origin) {
    return await fetch(origin + '/api/' + path, {
      method: 'POST',
      headers: { origin: site, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }
  async function client(name = '', existing) {
    const res = existing
      ? null
      : await api(name ? 'register' : 'session', { name, password: 'game-test-01' });
    if (res) assert.equal(res.status, 200);
    const cookie = existing || res.headers.get('set-cookie').split(';')[0];
    const socket = new WebSocket(origin.replace('http', 'ws') + '/ws', { origin, headers: { cookie } });
    clients.add(socket);
    const inbox = [];
    socket.on('message', (raw) => inbox.push(JSON.parse(raw.toString())));
    async function next(type, predicate = () => true) {
      for (let i = 0; i < 400; i++) {
        const index = inbox.findIndex((m) => m.type === type && predicate(m));
        if (index >= 0) return inbox.splice(index, 1)[0];
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      throw Error(
        'Missing ' +
          type +
          ' — received ' +
          inbox.map((m) => m.type + ':' + (m.message || '')).join(', '),
      );
    }
    const user = (await next('user')).user;
    const send = (type, fields) => socket.send(JSON.stringify({ type, ...fields }));
    return { next, send, user, cookie, socket };
  }
  return { api, client, close };
}

test('cookie session, account login, protected actions and origin checks', async (t) => {
  const { api, client } = await fixture(t);
  assert.equal((await api('session', {}, '', 'https://invalid.example')).status, 403);
  assert.equal((await api('login', { name: 'no_user', password: 'game-test-01' })).status, 400);
  const alice = await client('Alice');
  const login = await api('login', { name: 'alice', password: 'game-test-01' });
  assert.equal((await login.json()).user.id, alice.user.id);
  const guest = await client();
  guest.send('queue', { time: '5+3', rated: true });
  assert.match((await guest.next('error')).message, /аккаунт/);
  guest.send('club', { name: 'club' });
  await guest.next('error');
  alice.send('club', { name: 'Шахматы' });
  assert.equal((await alice.next('community')).clubs[0].members, 1);
});
test('rated game enforces seat, legal moves, revision, reconnect, single Elo update and PGN history', async (t) => {
  const { client } = await fixture(t);
  const a = await client('Игрок_1'),
    b = await client('Игрок_2');
  for (const p of [a, b]) p.send('queue', { time: '5+0', rated: true });
  const { game, color } = await a.next('game');
  const [white, black] = color === 'w' ? [a, b] : [b, a];
  const { id } = game;
  black.send('move', { id, ply: 0, move: 'e2e4' });
  await black.next('error');
  white.send('move', { id, ply: 0, move: 'e2e5' });
  await white.next('error');
  white.send('move', { id, ply: 0, move: 'f2f3' });
  await black.next('game', (m) => m.game.moves.length === 1);
  black.socket.terminate();
  await white.next('game', (m) => !m.connected);
  const back = await client('', black.cookie);
  assert.deepEqual((await back.next('game')).game.moves, ['f2f3']);
  back.send('move', { id, ply: 0, move: 'e7e5' });
  await back.next('error');
  for (const [index, move] of ['e7e5', 'g2g4', 'd8h4'].entries()) {
    (index === 1 ? white : back).send('move', { id, ply: index + 1, move });
    await white.next('game', (m) => m.game.moves.length === index + 2);
  }
  const done = await back.next('game', (m) => m.game.outcome);
  assert.equal(done.game.delta, -12);
  back.send('resign', { id });
  await back.next('error');
  white.send('community');
  const ranks = (await white.next('community')).top;
  assert.deepEqual(
    ranks.map((r) => r.rating),
    [1212, 1188],
  );
  white.send('archive');
  assert.equal((await white.next('archive')).games[0].outcome.reason, 'Мат');
  white.send('report', { id });
  await white.next('notice');
  back.send('rematch', { id });
  await white.next('rematch');
  white.send('rematch', { id });
  assert.equal((await back.next('game', (m) => m.game.id !== id)).color, 'w');
});
test('private link, draw by agreement, no rating change, live duel checked on server', async (t) => {
  const { client } = await fixture(t);
  const a = await client(),
    b = await client();
  a.send('invite', { time: '3+2' });
  const { code } = (await a.next('waiting', (m) => m.entry)).entry;
  b.send('join', { code });
  const { id } = (await a.next('game')).game;
  a.send('draw', { id });
  await b.next('game', (m) => m.game.offer);
  b.send('draw', { id });
  const { game } = await a.next('game', (m) => m.game.outcome);
  assert.equal(game.outcome.winner, null);
  assert.equal(game.delta, undefined);
  a.send('duel');
  b.send('duel');
  for (let i = 0; i < 3; i++) {
    const msg = await a.next('duel', (m) => m.own === i);
    const move = new Chess(msg.fen).moves({ verbose: true }).find((m) => m.san.endsWith('#')).lan;
    if (!i) {
      a.send('solve', { id: msg.id, index: i, move: 'a1a1' });
      await a.next('error');
    }
    a.send('solve', { id: msg.id, index: i, move });
  }
  assert.equal((await b.next('duel', (m) => m.done)).rival, 3);
});
test('four players meet once each across three automatic rounds', async (t) => {
  const { client } = await fixture(t);
  const players = await Promise.all([0, 1, 2, 3].map((i) => client('user' + i)));
  players[0].send('createEvent', { name: 'Кубок' });
  const id = (await players[0].next('event')).event.id;
  for (const p of players.slice(1)) p.send('joinEvent', { event: id });
  const pairs = new Set();
  for (let i = 0; i < 3; i++) {
    const games = await Promise.all(players.map((p) => p.next('game', (m) => !m.game.outcome)));
    for (const [j, { game, color }] of games.entries())
      if (color === 'b') {
        pairs.add([game.players.w.id, game.players.b.id].sort().join('-'));
        players[j].send('resign', { id: game.id });
      }
  }
  const { event } = await players[0].next('event', (m) => m.event.state === 'done');
  assert.equal(
    event.members.reduce((n, p) => n + p.points, 0),
    6,
  );
  assert.equal(pairs.size, 6);
});
test('SQLite restores the running game and its clock across server restart', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'prime-'));
  const file = join(dir, 'test.sqlite');
  const first = await fixture(t, file);
  const a = await first.client(),
    b = await first.client();
  a.send('queue', { time: '1+0' });
  b.send('queue', { time: '1+0' });
  const { game } = await a.next('game');
  await first.close();
  const second = await fixture(t, file);
  const back = await second.client('', a.cookie);
  const restored = (await back.next('game')).game;
  assert.equal(restored.clock.at, game.clock.at);
  assert.equal(restored.id, game.id);
  await second.close();
  rmSync(dir, { recursive: true });
});

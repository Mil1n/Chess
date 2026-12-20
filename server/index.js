import { createServer } from 'node:http';
import { mkdirSync, createReadStream, statSync } from 'node:fs';
import { extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { openStore, token } from './store.js';
import { createArena } from './arena.js';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};
const cookie = (req) => req.headers.cookie?.match(/(?:^|; *)prime=([a-f0-9]{48})(?:;|$)/)?.[1] ?? '';
function sameOrigin(req) {
  if (process.env.PUBLIC_ORIGIN) return req.headers.origin === process.env.PUBLIC_ORIGIN;
  return (
    req.headers.origin === 'http://' + req.headers.host ||
    req.headers.origin === 'https://' + req.headers.host
  );
}
const sendJSON = (res, code, value) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
};
export function createApp(filename = ':memory:') {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const store = openStore(filename);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  const clients = new Map();
  function send(id, message) {
    for (const socket of clients.get(id) ?? []) {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    }
  }
  const arena = createArena(store, send, (id) => clients.has(id));
  const attempts = new Map();
  async function account(req, res) {
    if (req.method !== 'POST' || !sameOrigin(req) || req.headers['content-type'] !== 'application/json')
      return sendJSON(res, 403, { error: 'Доступ запрещён' });
    const kind = req.url.slice(5);
    const old = cookie(req);
    const user = store.session(old);
    if (kind === 'session' && user) return sendJSON(res, 200, { user });
    if (!['session', 'register', 'login', 'logout'].includes(kind))
      return sendJSON(res, 404, { error: 'Нет маршрута' });
    const addr = req.socket.remoteAddress;
    const count = attempts.get(addr) ?? 0;
    if (count >= 40) return sendJSON(res, 429, { error: 'Попробуйте через минуту' });
    attempts.set(addr, count + 1);
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 2048) return sendJSON(res, 413, { error: 'Слишком большой запрос' });
    }
    let args;
    try {
      args = JSON.parse(body);
    } catch {
      return sendJSON(res, 400, { error: 'Неверный запрос' });
    }
    if (!args || typeof args !== 'object') return sendJSON(res, 400, { error: 'Неверный запрос' });
    const locked = () => user && arena.busy(user.id);
    if (locked()) return sendJSON(res, 409, { error: 'Сначала завершите матч или турнир' });
    let id;
    if (kind === 'login' || kind === 'register') {
      try {
        id = await store.authenticate(kind, args);
      } catch (e) {
        return sendJSON(res, 400, {
          error:
            e.message.startsWith('Имя') || e.message.startsWith('Неверное')
              ? e.message
              : 'Не удалось войти',
        });
      }
    } else id = store.guest();
    if (locked()) return sendJSON(res, 409, { error: 'Дождитесь окончания партии' });
    const next = token();
    if (user) {
      store.run('DELETE FROM sessions WHERE token=?', old);
      for (const socket of clients.get(user.id) ?? []) if (socket.key === old) socket.close(4001);
    }
    store.run('INSERT INTO sessions VALUES(?,?,?)', next, id, Date.now() + 2592000000);
    res.setHeader(
      'Set-Cookie',
      'prime=' +
        next +
        '; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000' +
        (req.headers.origin.startsWith('https:') ? '; Secure' : ''),
    );
    sendJSON(res, 200, { user: store.person(id) });
  }
  const server = createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    );
    if (req.url.startsWith('/api/'))
      return account(req, res).catch(() => sendJSON(res, 500, { error: 'Ошибка сервера' }));
    const path = req.url.split('?')[0];
    const name = path === '/' ? '/index.html' : path;
    const mime = types[extname(name)];
    if (!['GET', 'HEAD'].includes(req.method) || !/^\/[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(name) || !mime) {
      res.writeHead(404);
      res.end();
      return;
    }
    const file = resolve('dist', name.slice(1));
    const stat = statSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache',
    });
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res);
  });
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws' || !sameOrigin(req)) return socket.destroy();
    const key = cookie(req);
    const user = store.session(key);
    if (!user) return socket.destroy();
    const id = user.id;
    wss.handleUpgrade(req, socket, head, (ws) => {
      if (!clients.has(id)) clients.set(id, new Set());
      clients.get(id).add(ws);
      ws.key = key;
      ws.alive = true;
      ws.on('pong', () => (ws.alive = true));
      ws.on('error', () => ws.terminate());
      ws.on('close', () => {
        const set = clients.get(id);
        set.delete(ws);
        if (!set.size) clients.delete(id);
        arena.disconnect(id);
      });
      let reset = 0,
        count = 0;
      ws.on('message', (raw) => {
        if (Date.now() > reset) {
          count = 0;
          reset = Date.now() + 1000;
        }
        if (++count > 30) return ws.close(1008);
        if (!store.session(key)) return ws.close(4001);
        try {
          arena.dispatch(id, JSON.parse(raw.toString()));
        } catch (e) {
          send(id, {
            type: 'error',
            message: e.constructor === Error && !e.code ? e.message : 'Неверный запрос',
          });
        }
      });
      arena.connect(id);
    });
  });
  const tick = setInterval(arena.tick, 200);
  const pulse = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 20000);
  const limit = setInterval(() => attempts.clear(), 60000);
  server.on('close', () => {
    for (const interval of [tick, pulse, limit]) clearInterval(interval);
    wss.close();
    store.db.close();
  });
  return server;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || (process.argv.includes('--preview') ? 4173 : 5173));
  createApp(process.env.DB_FILE || 'data/prime.sqlite').listen(port, process.env.HOST || '0.0.0.0', () =>
    console.log('Chess Prime · порт ' + port),
  );
}

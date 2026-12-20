import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const fields = 'id,name,rating,guest,avatar,club';
export const token = () => randomBytes(24).toString('hex');
export const validName = (name) =>
  typeof name === 'string' && /^[a-zA-Zа-яА-ЯёЁ0-9_-]{3,20}$/u.test(name);
export function openStore(file) {
  const db = new DatabaseSync(file);
  db.exec(`
 PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS users(
   id INTEGER PRIMARY KEY,name TEXT UNIQUE,handle TEXT UNIQUE,password BLOB,salt TEXT,
   rating INTEGER DEFAULT 1200, guest INTEGER NOT NULL, avatar INTEGER,club INTEGER
 );
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,id INTEGER,expires INTEGER);
 CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY,w INTEGER,b INTEGER,finished INTEGER,json TEXT);
 CREATE INDEX IF NOT EXISTS white_games ON games(w,finished);
 CREATE INDEX IF NOT EXISTS black_games ON games(b,finished);
 CREATE TABLE IF NOT EXISTS clubs(id INTEGER PRIMARY KEY,name TEXT UNIQUE);
 CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,name TEXT,state TEXT,json TEXT);
 CREATE TABLE IF NOT EXISTS reports(game TEXT,user INTEGER,created INTEGER, PRIMARY KEY(game,user));
 DELETE FROM sessions WHERE expires < unixepoch()*1000;
 `);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  const get = (sql, ...params) => db.prepare(sql).get(...params);
  const all = (sql, ...params) => db.prepare(sql).all(...params);
  const person = (id) => get('SELECT ' + fields + ' FROM users WHERE id=?', id);
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      db.exec('COMMIT');
      return value;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  function session(key) {
    const row = get('SELECT id FROM sessions WHERE token=? AND expires>?', key, Date.now());
    return row && person(row.id);
  }
  function guest() {
    const name = 'Гость-' + token().slice(0, 10);
    return run('INSERT INTO users(name,guest,avatar) VALUES(?,1,?)', name, Math.floor(Math.random() * 6))
      .lastInsertRowid;
  }
  async function authenticate(kind, { name, password, avatar }) {
    if (
      !validName(name) ||
      /^гость-/i.test(name) ||
      typeof password !== 'string' ||
      password.length < 8 ||
      password.length > 128
    )
      throw Error('Имя от 3 до 20 символов, пароль от 8 до 128');
    const handle = name.toLowerCase();
    if (kind === 'register') {
      const salt = token();
      const hash = await derive(password, salt, 64);
      const result = run(
        'INSERT OR IGNORE INTO users(name,handle,password,salt,guest,avatar) VALUES(?,?,?,?,0,?)',
        name,
        handle,
        hash,
        salt,
        Number.isInteger(avatar) && avatar >= 0 && avatar < 6 ? avatar : 0,
      );
      if (!result.changes) throw Error('Имя уже занято');
      return result.lastInsertRowid;
    }
    const row = get('SELECT id,password,salt FROM users WHERE handle=?', handle);
    const hash = await derive(password, row?.salt ?? token(), 64);
    if (!row || !timingSafeEqual(hash, row.password)) throw Error('Неверное имя или пароль');
    return row.id;
  }
  function save(game) {
    run(
      'INSERT INTO games VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET finished=excluded.finished,json=excluded.json',
      game.id,
      game.players.w.id,
      game.players.b.id,
      game.finished ?? null,
      JSON.stringify(game),
    );
  }
  function archive(id, before) {
    return all(
      'SELECT rowid,json FROM games WHERE (w=? OR b=?) AND finished IS NOT NULL AND rowid < ? ORDER BY rowid DESC LIMIT 25',
      id,
      id,
      before || Number.MAX_SAFE_INTEGER,
    ).map((row) => ({ ...JSON.parse(row.json), cursor: row.rowid }));
  }
  function community() {
    return {
      clubs: all(
        'SELECT c.id,c.name,count(u.id) AS members,round(avg(u.rating)) AS rating FROM clubs c LEFT JOIN users u ON u.club=c.id GROUP BY c.id ORDER BY members DESC,c.id DESC',
      ),
      top: all('SELECT name,rating,avatar FROM users WHERE guest=0 ORDER BY rating DESC LIMIT 20'),
      events: all("SELECT json FROM events ORDER BY state='done',id DESC LIMIT 50").map((row) =>
        JSON.parse(row.json),
      ),
    };
  }
  return {
    db,
    get,
    run,
    all,
    person,
    transaction,
    session,
    guest,
    authenticate,
    save,
    archive,
    community,
  };
}

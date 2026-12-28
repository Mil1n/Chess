import '@fontsource-variable/manrope';
import './styles.css';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import {
  adjudicate,
  flag,
  finish,
  newGame,
  opposite,
  parsePosition,
  pgn,
  play,
  remaining,
  replay,
} from '../shared/game.js';
import { puzzles } from '../shared/puzzles.js';
import { academyCourse, courses, moveFeedback } from '../shared/academy.js';
import { piece } from './pieces.js';
import { animateMove, drawBoard, evaluation } from './board.js';
import { Engine, chooseMove, mistake, repertoire } from './engine.js';
import { account, link } from './network.js';
import { lineup, panel, botPlayer } from './panels.js';
import * as dialogs from './dialogs.js';
import * as store from './storage.js';
import { showGrandmaster } from './academy/hub.js';
import {
  $,
  btn,
  primary,
  dateKey,
  dailyIndex,
  clockText,
  closeModal,
  dialog,
  escapeHTML,
  gameColor,
  navigation,
  isNetwork,
  toast,
  sound,
  unlockSound,
} from './ui.js';

const guest = { id: -1, name: 'Гость', guest: true, rating: 1200, avatar: 0 };
const s = {
  user: guest,
  config: store.config(),
  progress: store.loadProgress(guest),
  history: store.localHistory(guest),
  stage: 'setup',
  board: new Chess(),
  game: null,
  view: 'w',
  color: 'w',
  connected: false,
  offset: 0,
  review: null,
  entry: null,
  event: null,
  duel: null,
};
const engine = new Engine();
let promotion,
  invited = false,
  restored = false;
const beep = (kind) => {
  if (s.config.sound) sound(kind);
};
const active = () => s.stage === 'play' && !s.game.outcome;
const locked = () =>
  active() || s.entry || (s.duel && !s.duel.done) || (s.event && s.event.state !== 'done');
const localMode = () => s.config.mode === 'bot' || (s.config.mode === 'friend' && s.config.local);
const uid = () => crypto.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2);
const now = () => Date.now() + (isNetwork(s.game) ? s.offset : 0);
function send(type, data) {
  if (!transmit(type, data)) {
    toast('Для этого нужен сервер. Проверьте соединение.');
    return false;
  }
  return true;
}
function reset() {
  engine.stop();
  clearInterval(s.review?.autoplay);
  closeModal();
  Object.assign(s, {
    game: null,
    book: null,
    stage: 'setup',
    thinking: false,
    review: null,
    puzzle: null,
    duel: null,
    board: new Chess(),
    color: 'w',
    view: s.config.mode === 'bot' && s.config.color === 'b' ? 'b' : 'w',
  });
  promotion = null;
}
function home() {
  reset();
  render();
  window.scrollTo(0, 0);
}
function render(move) {
  if (
    ((s.stage === 'play' && s.game?.outcome) ||
      (s.stage === 'puzzle' && (s.puzzle.solved || s.duel?.done))) &&
    document.body.classList.contains('focus')
  )
    toggleFocus();
  document.body.dataset.theme = s.config.theme;
  document.body.dataset.stage = s.stage;
  navigation(s);
  lineup(s);
  const enabled =
    s.stage === 'setup'
      ? localMode() && !s.entry && !locked() && (s.config.mode !== 'bot' || s.config.color === 'w')
      : s.stage === 'puzzle'
        ? !s.puzzle.solved && !s.duel?.done
        : active() &&
          !s.thinking &&
          (s.game.mode === 'local' || s.board.turn() === s.color) &&
          (!isNetwork(s.game) || s.connected);
  const last =
    s.stage === 'review'
      ? s.review.moves[s.review.ply - 1]?.lan
      : s.stage === 'play'
        ? s.game.moves.at(-1)
        : s.puzzle?.answer;
  drawBoard(s.board, s.view, enabled, handleMove, last);
  if (move) animateMove(move);
  panel(s);
  evaluation(null);
  if (s.stage === 'review') showScore();
  updateClocks();
}
function updateClocks() {
  if (s.duel && !s.duel.done) {
    const el = $('#duel-clock');
    if (el) el.textContent = clockText(Math.max(0, s.duel.until - Date.now() - s.duel.offset));
  }
  if (!['play', 'setup'].includes(s.stage)) return;
  if (active() && !isNetwork(s.game) && flag(s.game, s.board)) {
    afterLocal();
    return;
  }
  for (const color of ['w', 'b']) {
    const ms = s.game
      ? remaining(s.game, color, s.board.turn(), now())
      : Number(s.config.time.split('+')[0]) * 60000;
    const clock = $('#clock-' + color);
    clock.querySelector('span').textContent = clockText(ms);
    clock.classList.toggle('low', ms < 10000 && active());
  }
}
function beginLocal(
  firstMove = null,
  start = DEFAULT_POSITION,
  mode = s.config.mode === 'bot' ? 'bot' : 'local',
  forcedColor,
) {
  window.scrollTo(0, 0);
  const config = s.config;
  const color =
    forcedColor ??
    (mode === 'local'
      ? 'w'
      : config.color === 'random'
        ? Math.random() < 0.5
          ? 'w'
          : 'b'
        : config.color);
  const rival = mode === 'local' ? { avatar: 1, name: 'Игрок 2' } : botPlayer(config);
  reset();
  s.color = color;
  s.view = color;
  const players = { [color]: s.user, [opposite(color)]: rival };
  s.game = { ...newGame({ id: uid(), mode, players, start, time: config.time }), color };
  s.stage = 'play';
  s.board = replay(s.game);
  adjudicate(s.game, s.board);
  beep('start');
  if (firstMove) commit(firstMove);
  else afterLocal();
}
function afterLocal(move) {
  s.thinking = false;
  if (s.game.outcome) {
    engine.stop();
    closeModal();
    store.remember(s);
    store.saveActive(s, null);
    beep('end');
  } else {
    store.saveActive(s, s.game);
    s.thinking = s.game.mode !== 'local' && s.board.turn() !== s.color;
  }
  render(move);
  if (s.thinking) botTurn();
}
async function botTurn() {
  const game = s.game,
    board = s.board;
  const { style, level } = game.players[board.turn()];
  const started = Date.now();
  let uci;
  try {
    const lines = await engine.search(
      board.fen(),
      [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12][level],
      level === 10 && style === 'vector' ? 1 : level <= 4 ? 6 : 3,
    );
    if (style === 'mirror') s.book ??= repertoire(s.history, s.user.id);
    uci = chooseMove(board, lines, level, style, s.book);
  } catch {
    if (game !== s.game || game.outcome) return;
    toast('Stockfish недоступен. Бот сделает случайный допустимый ход.');
    const moves = board.moves({ verbose: true });
    uci = moves[Math.floor(Math.random() * moves.length)]?.lan;
  }
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, 420 - (Date.now() - started))));
  if (game === s.game && !game.outcome) commit(uci);
}
function handleMove(m, dragged) {
  if (m.promotion) {
    promotion = { base: m.from + m.to, dragged };
    dialog(
      'promotion',
      'Превращение пешки',
      '<div class="promote">' +
        ['q', 'r', 'b', 'n']
          .map((t) =>
            btn('promote', piece({ color: m.color, type: t }), 'secondary', t, 'aria-label="' + t + '"'),
          )
          .join('') +
        '</div>',
    );
  } else commit(m.lan, dragged);
}
function commit(uci, dragged = false) {
  if (s.stage === 'puzzle') return solve(uci);
  if (s.stage === 'setup') return beginLocal(uci);
  if (!active()) return;
  if (isNetwork(s.game)) return send('move', { id: s.game.id, move: uci, ply: s.game.moves.length });
  const move = play(s.game, s.board, uci);
  if (move) beep(move.captured ? 'capture' : 'move');
  afterLocal(dragged ? null : move?.lan);
}
function endLocal(resign) {
  const side = s.game.mode === 'local' ? s.board.turn() : s.color;
  finish(s.game, s.board, resign ? opposite(side) : null, resign ? 'Сдача' : 'Ничья по соглашению');
  afterLocal();
}

function showScore() {
  const { ply, values } = s.review;
  const here = values[ply];
  evaluation(here?.white ?? null, here?.move);
}
function scrub(ply) {
  const r = s.review;
  r.scrubbing = true;
  r.ply = ply;
  const move = r.moves[ply - 1];
  s.board = new Chess(move?.after ?? s.game.start);
  lineup(s);
  drawBoard(s.board, s.view, false, handleMove, move?.lan);
  showScore();
}
function seek(ply) {
  const r = s.review;
  r.ply = Math.max(0, Math.min(ply, r.moves.length));
  s.board = new Chess(r.ply ? r.moves[r.ply - 1].after : s.game.start);
  render(r.ply ? r.moves[r.ply - 1].lan : null);
}
function review(game, ply = game.moves.length) {
  reset();
  window.scrollTo(0, 0);
  s.stage = 'review';
  s.game = game;
  s.color = ['local', 'practice'].includes(game.mode) ? null : gameColor(game, s.user);
  s.view = s.color ?? 'w';
  const moves = replay(game).history({ verbose: true });
  s.review = { moves, ply, values: [], loading: true };
  seek(ply);
  analyze(s.review, game);
}
async function analyze(r, game) {
  const mine = s.color;
  try {
    for (let i = 0; i <= r.moves.length; i++) {
      const fen = i ? r.moves[i - 1].after : game.start;
      const board = new Chess(fen);
      let value;
      if (
        board.isGameOver() ||
        (i === r.moves.length &&
          ['Повторение позиции', 'Правило 50 ходов', 'Пат', 'Недостаточно материала'].includes(
            game.outcome?.reason,
          ))
      ) {
        value = { white: board.isCheckmate() ? (board.turn() === 'w' ? -10000 : 10000) : 0 };
      } else {
        [value] = await engine.search(fen, 8);
        if (r !== s.review) return;
        value.san = board.move(value.move).san;
      }
      r.values.push(value);
      const m = r.moves[i - 1],
        prev = r.values[i - 1];
      if (m && mistake(m, prev, value)) {
        m.bad = true;
        if ((!mine || m.color === mine) && !s.progress.mistakes.some((item) => item.fen === m.before)) {
          const label = 'После ' + (r.moves[i - 2]?.san ?? 'старта') + ' · ' + m.san + '?';
          s.progress.mistakes.unshift({ fen: m.before, label, solution: prev.move, done: false });
          store.saveProgress(s);
        }
      }
      if (s.stage === 'review' && (i === r.ply || i === r.ply + 1 || i % 8 === 0)) {
        refreshReview();
      }
    }
  } catch {
    r.error = true;
  } finally {
    if (r === s.review) {
      r.loading = false;
      engine.stop();
      if (s.stage === 'review') refreshReview();
    }
  }
}
function refreshReview() {
  if (s.review.scrubbing) return;
  panel(s);
  showScore();
}
function puzzle(input, opts = {}) {
  clearInterval(s.review?.autoplay);
  if (s.review) s.review.autoplay = null;
  closeModal();
  window.scrollTo(0, 0);
  s.stage = 'puzzle';
  s.board = new Chess(input);
  s.view = s.board.turn();
  s.puzzle = { fen: input, turn: s.view, ...opts };
  if (!opts.online) s.duel = null;
  render();
}
function randomPuzzle() {
  const fresh = puzzles.filter((f) => !s.progress.solved.includes(f) && f !== s.puzzle?.fen);
  const list = fresh.length ? fresh : puzzles;
  puzzle(list[Math.floor(Math.random() * list.length)]);
}
function startAcademy(id) {
 const lessons=academyCourse(id);
 if(!lessons.length)return toast('Курс недоступен');
 const course={id,title:courses[id],lessons,index:0,mistakes:0,hints:0};
 puzzle(lessons[0].fen,{academy:course,errors:0});
}
function nextAcademy() {
 const a=s.puzzle.academy;
 if(!a||!s.puzzle.solved)return;
 if(a.index+1>=a.lessons.length)return dialogs.puzzleMenu(s);
 a.index++;
 puzzle(a.lessons[a.index].fen,{academy:a,errors:0});
}
function solve(uci) {
  const p = s.puzzle;
  if (s.duel) return send('solve', { id: s.duel.id, move: uci, index: s.duel.own });
  const m = s.board.move(uci);
  if (p.personal ? uci !== p.solution : !s.board.isCheckmate()) {
    const feedback=p.academy?moveFeedback(s.board):'Попробуйте другой ход';
    s.board.undo();
    if(p.academy){p.errors++;p.academy.mistakes++;p.feedback=feedback;render();}
    toast(feedback);
    return;
  }
  p.solved = true;
  p.answer = m.lan;
  if(p.academy){p.feedback='Мат: '+m.san+'. Ответов у соперника нет.';const a=p.academy;if(a.index===a.lessons.length-1){s.progress.academy??={};s.progress.academy[a.id]={date:dateKey(),mistakes:a.mistakes,hints:a.hints};}}
  if (p.personal) {
    const entry = s.progress.mistakes.find((v) => v.fen === p.fen);
    if (entry) entry.done = true;
  } else if (!s.progress.solved.includes(p.fen)) s.progress.solved.push(p.fen);
  if (p.daily && !s.progress.daily.includes(dateKey())) s.progress.daily.push(dateKey());
  store.saveProgress(s);
  beep('correct');
  render(m.lan);
}
function hint() {
  if(s.puzzle.academy&&!s.puzzle.hint)s.puzzle.academy.hints++;
  const solution =
    s.puzzle.solution ?? s.board.moves({ verbose: true }).find((m) => m.san.endsWith('#')).lan;
  if (s.puzzle.hint) evaluation(0, solution);
  else {
    toast('Посмотрите на фигуру на ' + solution.slice(0, 2));
    s.puzzle.hint = true;
  }
}
function receiveGame(msg) {
  const old = s.game;
  const { game, color } = msg;
  const fresh = old?.id !== game.id || s.stage !== 'play';
  const moved = !fresh && game.moves.length > old.moves.length;
  if (fresh) {
    reset();
    s.view = color;
    beep('start');
    window.scrollTo(0, 0);
  }
  if (game.outcome) {
    closeModal();
    if (!s.history.some((g) => g.id === game.id)) s.history.unshift(game);
    if (game.rated)
      s.user.rating = game.players[color].rating + (color === 'w' ? game.delta : -game.delta);
    beep('end');
  }
  Object.assign(s, {
    entry: null,
    game,
    stage: 'play',
    board: replay(game),
    color,
    offset: msg.now - Date.now(),
    rivalHere: msg.connected,
  });
  if (moved) beep(s.board.history({ verbose: true }).at(-1).captured ? 'capture' : 'move');
  render(moved ? game.moves.at(-1) : null);
}
function receive(msg) {
  switch (msg.type) {
    case 'user': {
      const changed = s.user.id !== msg.user.id;
      s.user = msg.user;
      s.connected = true;
      if (changed) {
        if ($('#modal').dataset.name === 'grandmaster') closeModal();
        s.history = store.localHistory(s.user);
        s.progress = store.loadProgress(s.user);
        send('archive');
        if (!restored) restore();
      }
      navigation(s);
      if (!active() || isNetwork(s.game)) render();
      break;
    }
    case 'archive': {
      const known = new Set(s.history.map((g) => g.id));
      s.history.push(...msg.games.filter((g) => !known.has(g.id)));
      s.history.sort((a, b) => b.finished - a.finished);
      s.more = msg.games.length === 25 ? msg.games.at(-1).cursor : null;
      if (s.reconnecting) {
        const ended = msg.games.find((g) => g.id === s.reconnecting);
        s.reconnecting = null;
        if (ended && s.stage === 'setup')
          receiveGame({
            game: ended,
            color: gameColor(ended, s.user),
            now: Date.now(),
            connected: false,
          });
      }
      if ($('#modal').dataset.name === 'history') dialogs.history(s);
      break;
    }
    case 'game':
      receiveGame(msg);
      break;
    case 'waiting':
      if (msg.entry) {
        reset();
        s.entry = msg.entry;
        render();
      } else if (s.entry || (active() && isNetwork(s.game))) {
        s.reconnecting = active() ? s.game.id : null;
        s.entry = null;
        home();
        send('archive');
      } else if (s.duel && !s.duel.done) {
        home();
      }
      checkInvite();
      break;
    case 'event':
      s.event = msg.event;
      if (msg.event?.state === 'done') {
        if (s.stage === 'setup') render();
        toast('Турнир окончен. Итоги в разделе «Турниры».');
      } else if (!active()) {
        s.entry = null;
        home();
      }
      break;
    case 'duel':
      if (!s.duel || s.duel.id !== msg.id) reset();
      s.entry = null;
      s.duel = { ...msg, offset: msg.now - Date.now() };
      if (msg.done) {
        if (msg.own > msg.rival) {
          s.progress.duelWins++;
          store.saveProgress(s);
        }
        beep('end');
        render();
      } else if (s.puzzle?.fen !== msg.fen) puzzle(msg.fen, { online: true });
      else panel(s);
      break;
    case 'rematch':
      s.rematch = msg.id;
      if (s.stage === 'play' && s.game.id === msg.id) panel(s);
      toast('Соперник предлагает реванш');
      break;
    case 'community': {
      s.community = msg;
      const name = $('#modal').dataset.name;
      if (['clubs', 'leaders', 'tournaments'].includes(name)) dialogs.community(s, name);
      break;
    }
    case 'error':
    case 'notice':
      toast(msg.message);
      break;
  }
}
function checkInvite() {
  const code = location.hash.match(/^#join=([a-f0-9]{48})$/)?.[1];
  if (!invited && code && !locked() && s.connected) {
    invited = true;
    dialog(
      'join',
      'Вас пригласили на партию',
      '<p>После подтверждения запустятся часы.</p>' +
        primary('join', 'Принять приглашение', 'Swords', code),
    );
  }
}
function restore() {
  restored = true;
  const game = store.current(s.user);
  if (game && !active() && !locked() && s.stage === 'setup') {
    s.game = game;
    s.board = replay(game);
    s.stage = 'play';
    s.view = s.color = game.color;
    flag(game, s.board);
    afterLocal();
  }
}
function offline() {
  s.connected = false;
  if (!restored) restore();
  if (isNetwork(s.game) && active()) render();
  else navigation(s);
}

function importText(input) {
  let board;
  if (input.includes('/') && input.trim().split(/\s/)[0].split('/').length === 8) {
    board = parsePosition(input);
  } else {
    board = new Chess();
    board.loadPgn(input, { strict: true });
    if (!board.history().length) throw Error('Нет ходов');
  }
  const moves = board.history({ verbose: true });
  if (moves.some((m) => m.from === m.to)) throw Error('Нулевой ход');
  const start = moves[0]?.before ?? board.fen();
  parsePosition(start);
  const game = newGame({
    id: uid(),
    mode: 'practice',
    players: { w: { name: 'Белые', avatar: 0 }, b: { name: 'Чёрные', avatar: 1 } },
    start,
    time: s.config.time,
  });
  game.moves = moves.map((m) => m.lan);
  adjudicate(game, board);
  review(game);
}
function downloadNotation(text, extension) {
  const url = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ChessPrime-' + new Date().toISOString().slice(0, 10) + '.' + extension;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Файл готов');
}
async function clipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Скопировано');
  } catch {
    dialog(
      'copy',
      'Скопируйте текст',
      '<textarea rows="5" readonly>' + escapeHTML(text) + '</textarea>',
    );
    $('#modal textarea').select();
  }
}
function networkStart(type, params) {
  if (!s.connected) return toast('Сервер недоступен. Выберите локальную игру.');
  if (s.config.ranked && type === 'queue' && s.user.guest) return dialogs.accountForm(false);
  closeModal();
  send(type, params);
}
function start() {
  if (localMode()) return beginLocal();
  networkStart(s.config.mode === 'online' ? 'queue' : 'invite', {
    time: s.config.time,
    rated: s.config.ranked,
  });
}
function resumeReview() {
  s.stage = 'review';
  s.view = s.color ?? 'w';
  seek(s.review.ply);
}
function configure(field, value) {
  s.config[field] = value;
  store.saveConfig(s);
  if (s.stage === 'setup') s.view = s.config.color === 'b' && s.config.mode === 'bot' ? 'b' : 'w';
  closeModal();
  render();
}
function autoplay() {
  const r = s.review;
  if (r.autoplay) {
    clearInterval(r.autoplay);
    r.autoplay = null;
  } else {
    if (r.ply === r.moves.length) seek(0);
    r.autoplay = setInterval(() => {
      if (r.scrubbing) return;
      if (r.ply + 1 >= r.moves.length) {
        clearInterval(r.autoplay);
        r.autoplay = null;
      }
      seek(r.ply + 1);
    }, 1100);
  }
  panel(s);
}
function reviewLatest() {
  if (s.stage === 'review' && s.review && !s.review.error) return;
  const game = s.game ?? s.history[0];
  if (game) review(game);
  else dialogs.importDialog();
}
function toggleFocus() {
  closeModal();
  const on = document.body.classList.toggle('focus');
  if (on) document.documentElement.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen();
  navigation(s);
}
function confirmEnd(action) {
  const resign = action === 'resign';
  if (!resign && isNetwork(s.game)) return send('draw', { id: s.game.id });
  dialog(
    'confirm',
    resign ? 'Сдаться?' : 'Завершить партию вничью?',
    primary(
      resign ? 'surrender' : 'agree',
      resign ? 'Сдаться' : 'Ничья',
      resign ? 'Flag' : 'Handshake',
    ) + btn('close', 'Продолжить игру', 'secondary wide'),
  );
}
function rematch() {
  if (isNetwork(s.game)) return send('rematch', { id: s.game.id });
  beginLocal(null, s.game.start, s.game.mode, s.game.mode === 'local' ? 'w' : opposite(s.color));
}
const requiresIdle = new Set([
  'grandmaster',
  'daily',
  'academy',
  'puzzles',
  'random',
  'duel',
  'personal',
  'review',
  'openGame',
  'import',
  'home',
  'start',
  'login',
  'register',
  'logout',
  'joinEvent',
  'join',
  'rematch',
  'practice',
  'retry',
]);
function action(name, v) {
  document.body.classList.remove('drawer');
  if (locked() && (requiresIdle.has(name) || (name === 'seek' && s.stage !== 'review'))) {
    if (name === 'home') {
      closeModal();
      return;
    }
    return toast('Сначала завершите текущую игру или поиск.');
  }
  switch (name) {
    case 'close':
      return closeModal();
    case 'menu':
      document.body.classList.add('drawer');
      return;
    case 'home':
      return home();
    case 'start':
      return start();
    case 'time':
    case 'mode':
    case 'color':
    case 'style':
    case 'theme':
      return configure(name, v);
    case 'ranked':
    case 'local':
      return configure(name, v === '1');
    case 'sound':
      s.config.sound = !s.config.sound;
      store.saveConfig(s);
      beep('move');
      navigation(s);
      if ($('#modal').dataset.name === 'settings') dialogs.settings(s);
      return;
    case 'flip':
      s.view = opposite(s.view);
      render();
      return;
    case 'fullscreen':
      return toggleFocus();
    case 'bots':
      return dialogs.chooseBot(s);
    case 'themes':
    case 'settings':
    case 'profile':
    case 'history':
      return dialogs[name](s);
    case 'more':
      return send('archive', { before: s.more });
    case 'openGame':
      return review(s.history.find((g) => g.id === v));
    case 'login':
    case 'register':
      return dialogs.accountForm(name === 'register');
    case 'logout':
      return changeAccount('logout');
    case 'join':
      window.history.replaceState(null, '', location.pathname);
      return networkStart('join', { code: v });
    case 'cancel':
      return send('cancel');
    case 'copy-link':
      return clipboard(v);
    case 'promote':
      closeModal();
      return commit(promotion.base + v, promotion.dragged);
    case 'resign':
    case 'draw':
      return confirmEnd(name);
    case 'surrender':
    case 'agree':
      closeModal();
      if (isNetwork(s.game)) return send('resign', { id: s.game.id });
      return endLocal(name === 'surrender');
    case 'decline':
    case 'report':
      return send(name, { id: s.game.id });
    case 'rematch':
      return rematch();
    case 'fen':
      return clipboard(s.board.fen());
    case 'pgn':
      return clipboard(pgn(s.game));
    case 'download-pgn':
      return downloadNotation(pgn(s.game), 'pgn');
    case 'download-fen':
      return downloadNotation(s.board.fen(), 'fen');
    case 'review':
      return reviewLatest();
    case 'seek':
      return s.stage === 'review' ? seek(+v) : review(s.game, +v);
    case 'autoplay':
      return autoplay();
    case 'practice':
      return beginLocal(null, s.board.fen(), 'practice', s.board.turn());
    case 'import':
      return dialogs.importDialog();
    case 'puzzles':
      return dialogs.puzzleMenu(s);
    case 'daily':
      return puzzle(puzzles[dailyIndex(puzzles.length)], { daily: true });
    case 'duel':
      return networkStart('duel');
    case 'grandmaster':
      return showGrandmaster(s, { canUse: ()=> !locked(), close: closeModal, openPosition: (fen) => {if(locked()) return toast('Сначала завершите текущую игру или поиск.');try{importText(parsePosition(String(fen)).fen());}catch{toast('Не удалось открыть позицию.');}} },v);
    case 'academy':
      return startAcademy(v);
    case 'nextAcademy':
      return nextAcademy();
    case 'random':
    case 'nextPuzzle':
      return randomPuzzle();
    case 'personal': {
      const m = s.progress.mistakes[+v];
      return puzzle(m.fen, { personal: true, solution: m.solution });
    }
    case 'retry':
      return puzzle(s.review.moves[+v].before, { personal: true, solution: s.review.values[+v].move });
    case 'backReview':
      return resumeReview();
    case 'hint':
      return hint();
    case 'clubs':
    case 'leaders':
    case 'tournaments':
      if (send('community')) dialogs.community(s, name);
      return;
    case 'leaveClub':
    case 'joinClub':
      return send('club', { club: name === 'leaveClub' ? null : +v });
    case 'joinEvent':
    case 'leaveEvent':
      return send(name, { event: +v });
  }
}
async function changeAccount(kind, data) {
  try {
    await account(kind, data);
    location.reload();
  } catch (e) {
    toast(e.message);
  }
}
document.addEventListener(
  'pointerdown',
  () => {
    if (s.config.sound) unlockSound();
  },
  { capture: true },
);
document.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (button) action(button.dataset.action, button.dataset.value);
  if (event.target.id === 'veil') document.body.classList.remove('drawer');
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const kind = e.target.dataset.form;
  const data = Object.fromEntries(new FormData(e.target));
  if (kind === 'login' || kind === 'register')
    return changeAccount(kind, { ...data, avatar: Number(data.avatar) });
  if (kind === 'import') {
    if (locked()) return toast('Завершите партию');
    try {
      importText(data.text.trim());
    } catch {
      toast('Проверьте позицию FEN или запись PGN');
    }
  } else if (kind === 'club' || kind === 'createEvent') {
    if (kind === 'createEvent' && locked()) return toast('Сначала завершите партию');
    send(kind, { name: data.name });
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'level') {
    s.config.level = +e.target.value;
    e.target.style.setProperty('--pct', ((s.config.level - 1) / 9) * 100 + '%');
    $('#level-label').firstChild.textContent = s.config.level + ' ';
    store.saveConfig(s);
    lineup(s);
    updateClocks();
  }
  if (e.target.id === 'timeline') {
    e.target.style.setProperty('--pct', (100 * e.target.value) / Math.max(1, e.target.max) + '%');
    scrub(+e.target.value);
  }
});
document.addEventListener('change', async (e) => {
  if (e.target.id === 'import-file') {
    const field = e.target, file = field.files?.[0];
    if (!file) return;
    if (file.size > 100000) { field.value = ''; return toast('Файл слишком большой'); }
    const input = field.form.querySelector('textarea[name=text]');
    try {
      const content = await file.text();
      if (content.length > 25000 || content.includes('\0')) throw Error('Размер');
      if (input.isConnected && field.files?.[0] === file) input.value = content;
    } catch { toast('Не удалось прочитать файл PGN или FEN'); }
    return;
  }
  if (e.target.id !== 'timeline') return;
  s.review.scrubbing = false;
  seek(+e.target.value);
  $('#timeline').focus({ preventScroll: true });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.body.classList.remove('drawer');
    if (!$('#modal').open && document.body.classList.contains('focus')) toggleFocus();
  }
  if (
    s.stage === 'review' &&
    !$('#modal').open &&
    !e.target.matches('input,textarea,[data-square]') &&
    ['ArrowLeft', 'ArrowRight'].includes(e.key)
  )
    seek(s.review.ply + (e.key === 'ArrowRight' ? 1 : -1));
});
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) document.body.classList.remove('focus');
  navigation(s);
});
$('#modal').addEventListener('cancel', (e) => {
  e.preventDefault();
  closeModal();
});
window.addEventListener('hashchange', () => {
  invited = false;
  checkInvite();
});
document.addEventListener('visibilitychange', updateClocks);
setInterval(updateClocks, 200);
home();
const transmit = link(receive, offline);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

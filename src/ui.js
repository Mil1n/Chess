import {
  Swords,
  Bot,
  UsersRound,
  ChessKnight,
  Clock3,
  Trophy,
  Puzzle,
  ChartNoAxesCombined,
  History,
  Settings,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronFirst,
  ChevronLast,
  Play,
  Pause,
  Zap,
  Timer,
  Flame,
  Volume2,
  VolumeX,
  Menu,
  X,
  Maximize,
  Minimize,
  ArrowUpDown,
  Palette,
  LogIn,
  UserRound,
  Globe,
  Link2,
  Copy,
  Flag,
  Handshake,
  RefreshCw,
  ShieldCheck,
  Lightbulb,
  Target,
  Check,
  Plus,
  Medal,
  CalendarDays,
  Clipboard,
  Star,
  Gamepad2,
  Search,
} from 'lucide';
import { avatar } from './pieces.js';
const icons = {
  Swords,
  Bot,
  UsersRound,
  ChessKnight,
  Clock3,
  Trophy,
  Puzzle,
  ChartNoAxesCombined,
  History,
  Settings,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronFirst,
  ChevronLast,
  Play,
  Pause,
  Zap,
  Timer,
  Flame,
  Volume2,
  VolumeX,
  Menu,
  X,
  Maximize,
  Minimize,
  ArrowUpDown,
  Palette,
  LogIn,
  UserRound,
  Globe,
  Link2,
  Copy,
  Flag,
  Handshake,
  RefreshCw,
  ShieldCheck,
  Lightbulb,
  Target,
  Check,
  Plus,
  Medal,
  CalendarDays,
  Clipboard,
  Star,
  Gamepad2,
  Search,
};

export const $ = (selector) => document.querySelector(selector);
export const escapeHTML = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export function icon(name, size = 19) {
  const shapes = icons[name]
    .map(
      ([tag, props]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(props)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('');
  return `<svg width="${size}" height="${size}" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes}</svg>`;
}
export function btn(action, label, cls = '', value = '', attrs = '') {
  return `<button type="button" data-action="${action}" data-value="${escapeHTML(value)}" class="${cls}" ${attrs}>${label}</button>`;
}
export const tool = (action, symbol, title, value = '') =>
  btn(action, icon(symbol), 'tool', value, `aria-label="${title}" title="${title}"`);
export const primary = (action, label, symbol = 'Play', value = '') =>
  btn(action, icon(symbol, 20) + label, 'primary wide', value);
export const row = (action, label, symbol, value = '') =>
  btn(
    action,
    icon(symbol, 21) + '<span>' + label + '</span>' + icon('ChevronRight', 16),
    'list-row',
    value,
  );
export const brand = '<img src="/knight.svg" alt=""><span>Chess<b>Prime</b></span>';
export const playerName = (p) => (p.guest ? 'Гость' : p.name);
export const dateKey = () => new Date().toISOString().slice(0, 10);
export const dailyIndex = (n) => Math.floor(Date.now() / 86400000) % n;
export const isNetwork = (g) => ['friend', 'online', 'tournament'].includes(g?.mode);
export const gameColor = (game, user) => game.color || (game.players.w.id === user.id ? 'w' : 'b');
export const clockText = (ms) =>
  String(Math.floor(Math.ceil(ms / 1000) / 60)).padStart(2, '0') +
  ':' +
  String(Math.ceil(ms / 1000) % 60).padStart(2, '0');
export const endText = (g) =>
  !g.outcome
    ? ''
    : (g.outcome.winner ? (g.outcome.winner === 'w' ? 'Белые победили' : 'Чёрные победили') : 'Ничья') +
      ' · ' +
      g.outcome.reason;
let toastTimer;
export function toast(message) {
  const box = $('#toast');
  const host = $('#modal').open ? $('#modal') : document.body;
  host.append(box);
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    box.hidden = true;
    document.body.append(box);
  }, 3500);
}
let dialogCleanup;
export function registerDialogCleanup(cleanup) { dialogCleanup = typeof cleanup === "function" ? cleanup : undefined; }
function disposeDialog() {const cleanup=dialogCleanup;dialogCleanup=undefined;if(cleanup){try{cleanup();}catch{}}}
export function closeModal() {
  disposeDialog();
  const modal = $('#modal');
  if ($('#toast')) document.body.append($('#toast'));
  modal.close();
  modal.dataset.name = '';
}
export function dialog(name, title, body) {
  disposeDialog();
  const modal = $('#modal');
  if ($('#toast')) document.body.append($('#toast'));
  modal.dataset.name = name;
  modal.innerHTML =
    '<header><h2>' +
    title +
    '</h2>' +
    tool('close', 'X', 'Закрыть') +
    '</header><div class="dialog-body">' +
    body +
    '</div>';
  if (!modal.open) modal.showModal();
}
export function navigation(s) {
  const { stage, user, config } = s;
  const current = stage === 'puzzle' ? 'puzzles' : stage === 'review' ? 'review' : 'home';
  const nav = (action, label, symbol) =>
    btn(action, icon(symbol, 21) + label, 'nav-item ' + (current === action ? 'active' : ''));
  $('#sidebar').innerHTML = `
 <div class="brand">${brand}</div>
 <nav>
 ${nav('home', 'Играть', 'Gamepad2')}${nav('grandmaster', 'Академия', 'Target')}${nav('puzzles', 'Задачи', 'Puzzle')}${nav('review', 'Анализ', 'ChartNoAxesCombined')}${nav('history', 'История', 'History')}
 <div class="group-label">Сообщество</div>
 ${nav('tournaments', 'Турниры', 'Trophy')}${nav('clubs', 'Клубы', 'UsersRound')}${nav('leaders', 'Рейтинг', 'Medal')}
 </nav>
 <div class="spacer"></div>
 ${nav('settings', 'Настройки', 'Settings')}
 ${btn('profile', avatar(user) + '<span><b>' + playerName(user) + '</b><small>' + icon('Trophy', 13) + user.rating + '</small></span>' + icon('ChevronRight', 16), 'account')}
 `;
  $('#mobile').innerHTML =
    tool('menu', 'Menu', 'Меню') +
    '<div class="brand">' +
    brand +
    '</div>' +
    btn('profile', avatar(user), 'mobile-user', '', 'aria-label="Профиль"');
  const focused = document.body.classList.contains('focus');
  $('#toolbar').innerHTML =
    '<span class="connection ' +
    (s.connected ? 'up' : '') +
    '"><i></i>' +
    (s.connected ? 'В сети' : 'Офлайн') +
    '</span>' +
    tool(
      'sound',
      config.sound ? 'Volume2' : 'VolumeX',
      config.sound ? 'Выключить звук' : 'Включить звук',
    ) +
    tool('flip', 'ArrowUpDown', 'Перевернуть доску') +
    tool('themes', 'Palette', 'Тема доски') +
    tool(
      'fullscreen',
      focused ? 'Minimize' : 'Maximize',
      focused ? 'Выйти из полноэкранного режима' : 'На весь экран',
    );
}
let context;
export function unlockSound() {
  if (!window.AudioContext) return;
  context ??= new AudioContext();
  if (context.state === 'suspended') context.resume().catch(() => {});
}
export function sound(kind) {
  if (!context) return;
  const tones = {
    move: [300, 185],
    capture: [185, 100],
    start: [430, 650],
    end: [650, 510, 760],
    correct: [523, 659, 784],
  };
  tones[kind].forEach((frequency, i) => {
    const osc = context.createOscillator(),
      gain = context.createGain();
    const t = context.currentTime + i * (kind === 'move' || kind === 'capture' ? 0.024 : 0.1);
    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  });
}

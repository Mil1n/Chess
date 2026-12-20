import { toast } from './ui.js';

const key = (user, field) => 'prime.' + (user.guest ? 'guest' : user.id) + '.' + field;
function read(name, fallback) {
  try {
    return JSON.parse(localStorage.getItem(name)) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(name, value) {
  try {
    localStorage.setItem(name, JSON.stringify(value));
  } catch {
    toast('Не удалось сохранить данные в браузере');
  }
}
export const config = () => ({
  mode: 'bot',
  time: '5+3',
  color: 'w',
  level: 5,
  style: 'vector',
  theme: 'mint',
  sound: true,
  local: false,
  ranked: false,
  ...read('prime.settings', {}),
});
export const saveConfig = (s) => save('prime.settings', s.config);
export const loadProgress = (user) =>
  read(key(user, 'progress'), { solved: [], daily: [], mistakes: [], duelWins: 0 });
export const saveProgress = (s) => save(key(s.user, 'progress'), s.progress);
export const localHistory = (user) => read(key(user, 'games'), []);
export function remember(s) {
  const game = s.game;
  const history = localHistory(s.user);
  if (history.some((g) => g.id === game.id)) return;
  save(key(s.user, 'games'), [game, ...history]);
  s.history.unshift(game);
}
export const saveActive = (s, game) => save(key(s.user, 'current'), game);
export const current = (user) => read(key(user, 'current'), null);

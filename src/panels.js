import { opposite, side, modes, times, result } from '../shared/game.js';
import { piece, avatar } from './pieces.js';
import { bots, comment, mistake } from './engine.js';
import {
  $,
  btn,
  tool,
  icon,
  primary,
  row,
  playerName,
  dateKey,
  endText,
  isNetwork,
  escapeHTML,
} from './ui.js';

export const botPlayer = (config) => ({
  bot: true,
  name: bots[config.style][0],
  level: config.level,
  style: config.style,
});
export function lineup(s) {
  const { game, board, stage, view, config, user } = s;
  let players = game?.players;
  if (stage === 'setup') {
    const rival =
      config.mode === 'bot'
        ? botPlayer(config)
        : { name: config.mode === 'online' ? 'Соперник' : 'Друг', avatar: 1 };
    players =
      config.color === 'b' && config.mode === 'bot' ? { w: rival, b: user } : { w: user, b: rival };
  } else if (stage === 'puzzle') {
    players = {
      [s.puzzle.turn]: user,
      [opposite(s.puzzle.turn)]: { name: s.duel?.opponent || 'Задача', avatar: 3 },
    };
  }
  const captured = { w: [], b: [] };
  const moves =
    stage === 'review' ? s.review.moves.slice(0, s.review.ply) : board.history({ verbose: true });
  for (const m of moves)
    if (m.captured) captured[m.color].push(piece({ type: m.captured, color: opposite(m.color) }));
  for (const color of ['w', 'b']) {
    const p = players[color],
      own = p.id === user.id,
      label = own ? playerName(p) : p.name;
    const show = stage === 'setup' || stage === 'play';
    const player = $(color === view ? '#bottom' : '#top');
    const bot = p.bot ? '<span class="chip">БОТ</span>' : '';
    const sub = p.bot ? 'Уровень ' + p.level : p.rating ? icon('Trophy', 13) + p.rating : side(color);
    player.innerHTML =
      avatar(p) +
      '<div class="identity"><b>' +
      label +
      bot +
      (own ? ' <em>(вы)</em>' : '') +
      '</b><small>' +
      sub +
      '</small></div><div class="captures">' +
      captured[color].join('') +
      '</div>' +
      (show
        ? `<div class="clock ${stage === 'play' && !game.outcome && board.turn() === color ? 'running' : ''}" id="clock-${color}">${icon('Clock3', 17)}<span></span></div>`
        : p.bot || p.rating
          ? '<small>' + side(color) + '</small>'
          : '');
  }
}
export const toggle = (action, options, selected, cls = '') =>
  '<div class="segmented ' +
  cls +
  '">' +
  options
    .map(([value, label]) =>
      btn(
        action,
        label,
        value === selected ? 'on' : '',
        value,
        'aria-pressed="' + (value === selected) + '"',
      ),
    )
    .join('') +
  '</div>';
function setup(s) {
  const { mode, style, time, level, color, ranked, local } = s.config;
  const [name, persona] = bots[style];
  const done = s.progress.daily.includes(dateKey());
  const title =
    mode === 'online'
      ? 'Найти соперника'
      : mode === 'friend' && !local
        ? 'Создать ссылку'
        : 'Начать партию';
  return `<div class="card setup">
 <h1>Новая партия</h1>
 ${toggle(
   'mode',
   [
     ['online', icon('Globe', 17) + 'Онлайн'],
     ['bot', icon('Bot', 18) + 'С ботом'],
     ['friend', icon('UsersRound', 17) + 'С другом'],
   ],
   mode,
   'tabs',
 )}
 ${
   mode === 'bot'
     ? `
 ${btn('bots', `<span><small>${persona}</small><strong>${name} ${icon('ChevronDown', 17)}</strong></span><i class="orbit"></i><img class="bot-${style}" src="/vector.svg" alt="">`, 'bot-banner', '', 'aria-label="Выбрать бота"')}
 <div class="field difficulty">
 <label for="level">Сложность <strong id="level-label">${level} <em>/ 10</em></strong></label>
 <input id="level" type="range" min="1" max="10" value="${level}" style="--pct:${((level - 1) / 9) * 100}%">
 </div>`
     : mode === 'online'
       ? `<div class="field"><label>Режим</label>${toggle(
           'ranked',
           [
             ['0', 'Обычная'],
             ['1', 'Рейтинговая'],
           ],
           String(+ranked),
         )}</div>
 <p>${ranked ? 'Для рейтинговой партии нужен аккаунт. Результат изменит ваш рейтинг Elo.' : 'Игра с реальным соперником без изменения рейтинга.'}</p>`
       : `<div class="field"><label>Как играем?</label>${toggle(
           'local',
           [
             ['0', 'По ссылке'],
             ['1', 'За одной доской'],
           ],
           String(+local),
         )}</div>
 <p>${local ? 'Ходите по очереди на этом устройстве.' : 'Отправьте другу ссылку. Сервер выберет цвет и запустит часы, когда друг подключится.'}</p>`
 }
 <div class="field"><label>Контроль времени</label>
 <div class="time-grid">${times.map((t, i) => btn('time', icon(i === 0 ? 'Flame' : i < 5 ? 'Zap' : i === 8 ? 'Clock3' : 'Timer', 16) + t, 'time ' + (time === t ? 'on' : ''), t, 'aria-pressed="' + (time === t) + '"')).join('')}</div>
 </div>
 ${
   mode === 'bot'
     ? `<div class="field color-choice"><label>Играть за</label>
 ${toggle(
   'color',
   [
     ['w', '<i class="stone white"></i>Белых'],
     ['random', '<i class="stone random"></i>Любой'],
     ['b', '<i class="stone black"></i>Чёрных'],
   ],
   color,
 )}</div>`
     : ''
 }
 ${primary('start', title, mode === 'online' ? 'Search' : mode === 'friend' && !local ? 'Link2' : 'Play')}
 </div>
 ${btn('daily', `<img src="/daily.svg" alt=""><span><b>Задача дня</b><small>${done ? 'Решено сегодня' : 'Мат в один ход'}</small></span>${icon(done ? 'Check' : 'ChevronRight', 19)}`, 'daily card')}`;
}
function waiting(s) {
  if (s.event && s.event.state !== 'done') {
    const event = s.event;
    return `<div class="card"><h2>${event.name}</h2><p>${event.state === 'open' ? 'Сбор участников · ' + event.members.length + ' / 4' : 'Ожидаем завершения тура ' + event.round}</p>
   ${event.members.map((p) => '<p>' + p.name + ' · ' + p.points + '</p>').join('')}
   ${event.state === 'open' ? primary('leaveEvent', 'Покинуть турнир', 'X') : ''}</div>`;
  }
  const { entry } = s;
  const title = entry.code ? 'Ждём друга' : entry.kind === 'duel' ? 'Поиск дуэли' : 'Ищем соперника';
  const url = location.origin + '/#join=' + entry.code;
  return `<div class="card wait"><div class="spinner"></div><h2>${title}</h2>
 ${entry.code ? `<p>Скопируйте ссылку и отправьте её другу. Оставьте страницу открытой.</p><input readonly value="${escapeHTML(url)}" aria-label="Ссылка на партию">${primary('copy-link', 'Скопировать', 'Link2', url)}` : `<p>${entry.kind === 'duel' ? 'Кто первым решит 3 задачи?' : entry.time + ' · ' + (entry.rated ? 'Рейтинговая' : 'Обычная')}</p>`}
 ${btn('cancel', 'Отменить', 'secondary wide')}</div>`;
}
function notation(moves, ply, interactive) {
  let lines = '';
  let first = true;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (first || m.color === 'w') {
      lines += '<div class="notation-row"><small>' + m.before.split(' ')[5] + '.</small>';
      if (m.color === 'b') lines += '<span>…</span>';
    }
    lines += btn(
      'seek',
      m.san + (m.bad ? ' ?' : ''),
      (i + 1 === ply ? 'current ' : '') + (m.bad ? 'bad' : ''),
      i + 1,
      interactive ? '' : 'disabled',
    );
    if (m.color === 'b' || i === moves.length - 1) lines += '</div>';
    first = false;
  }
  return '<div class="notation">' + (lines || '<p>Здесь появятся ходы партии</p>') + '</div>';
}
const exportsPanel = () =>
  '<div class="buttons">' +
  btn('pgn', icon('Copy', 15) + 'PGN', 'secondary') +
  btn('fen', icon('Copy', 15) + 'FEN', 'secondary') +
  btn('download-pgn', '↓ PGN', 'secondary') +
  btn('download-fen', '↓ FEN', 'secondary') +
  '</div>';
function playPanel(s) {
  const { game: g, board } = s;
  const ended = g.outcome;
  const info = board.inCheck() ? 'Шах! ' : '';
  const status = ended
    ? endText(g)
    : info + (s.thinking ? 'Бот думает…' : board.turn() === 'w' ? 'Ход белых' : 'Ход чёрных');
  const rivalOffer = g.offer && g.offer !== s.color;
  return `<div class="card play-panel">
 <small class="eyebrow">${modes[g.mode]} · ${g.time}${g.rated ? ' · Рейтинг' : ''}</small>
 <h2 aria-live="polite">${status}</h2>
 ${!ended && isNetwork(g) && (!s.connected || !s.rivalHere) ? '<p class="warning">' + (s.connected ? 'Соперник отключился. Часы идут.' : 'Восстанавливаем соединение…') + '</p>' : ''}
 ${ended ? `<div class="scoreline">${result(g)}${g.rated ? ' · ' + ((s.color === 'w' ? g.delta : -g.delta) > 0 ? '+' : '') + (s.color === 'w' ? g.delta : -g.delta) + ' Elo' : ''}</div>` : ''}
 <h3>Ходы партии</h3>${notation(board.history({ verbose: true }), g.moves.length, !!ended)}
 ${
   ended
     ? `${primary('review', 'Разобрать партию', 'ChartNoAxesCombined')}
 ${row('grandmaster','Расширенный анализ','ChartNoAxesCombined','analysis')}
 ${g.eventId ? '' : btn('rematch', icon('RefreshCw') + (s.rematch === g.id ? 'Принять реванш' : 'Реванш'), 'secondary wide')}
 ${btn('home', 'Новая партия', 'secondary wide')}`
     : `<div class="buttons">${btn('draw', icon('Handshake') + (rivalOffer ? 'Принять' : g.offer ? 'Предложено' : 'Ничья'), 'secondary', '', g.offer && !rivalOffer ? 'disabled' : '')}
 ${rivalOffer ? btn('decline', 'Отклонить', 'secondary') : btn('resign', icon('Flag') + 'Сдаться', 'secondary')}</div>`
 }
 ${exportsPanel()}
 ${isNetwork(g) ? btn('report', icon('ShieldCheck', 16) + 'Пожаловаться', 'muted wide') : ''}
 </div>`;
}
function reviewPanel(s) {
  const { moves, ply, values, loading, error, autoplay } = s.review;
  const move = moves[ply - 1],
    prev = values[ply - 1],
    cur = values[ply];
  const ended = ply === moves.length ? endText(s.game) : '';
  const failures = moves
    .map((m, i) => (mistake(m, values[i], values[i + 1]) && (!s.color || m.color === s.color) ? i : -1))
    .filter((i) => i >= 0);
  const index = failures.find((i) => i >= ply) ?? failures[0];
  return `<div class="card play-panel">
 <small class="eyebrow">Stockfish 19 · ${loading ? 'Анализ ' + values.length + ' / ' + (moves.length + 1) : error ? 'Недоступен' : 'Разбор'}</small>
 <h2>Анализ партии</h2>
 ${notation(moves, ply, true)}
 <div class="transport">${tool('seek', 'ChevronFirst', 'В начало', 0) + tool('seek', 'ChevronLeft', 'Назад', ply - 1) + tool('autoplay', autoplay ? 'Pause' : 'Play', autoplay ? 'Пауза' : 'Воспроизвести') + tool('seek', 'ChevronRight', 'Вперёд', ply + 1) + tool('seek', 'ChevronLast', 'В конец', moves.length)}</div>
 <input id="timeline" type="range" min="0" max="${moves.length}" value="${ply}" style="--pct:${(100 * ply) / (moves.length || 1)}%" aria-label="Перейти к ходу">
 <div class="coach"><b>${icon('Lightbulb', 18)}Тренер</b>
 <p>${comment(move, prev, cur, ended)}</p>
 ${cur?.move ? '<small>Лучший ход · ' + cur.san + '</small>' : ''}</div>
 ${error ? btn('review', 'Повторить анализ', 'secondary wide') : ''}
 ${index !== undefined ? primary('retry', 'Исправить · ' + moves[index].before.split(' ')[5] + (moves[index].color === 'w' ? '. ' : '… ') + moves[index].san, 'Target', index) : ''}
 ${btn('practice', 'Сыграть с этой позиции', 'secondary wide', '', s.board.isGameOver() ? 'disabled' : '')}
 ${exportsPanel()}${row('grandmaster','Grandmaster Academy','Target','analysis')}${row('import', 'Загрузить FEN или PGN', 'Clipboard')}${row('home', 'Новая партия', 'Swords')}
 </div>`;
}
function puzzlePanel(s) {
  const p = s.puzzle,
    d = s.duel;
  if (d?.done)
    return (
      '<div class="card"><h2>' +
      (d.own > d.rival ? 'Победа' : d.own === d.rival ? 'Ничья' : 'Поражение') +
      ' · ' +
      d.own +
      ' – ' +
      d.rival +
      '</h2><p>Дуэль с ' +
      d.opponent +
      '</p>' +
      primary('duel', 'Ещё дуэль', 'Swords') +
      row('home', 'Новая партия', 'ChessKnight') +
      '</div>'
    );
  return `<div class="card play-panel"><small class="eyebrow">${d ? 'Дуэль' : p.personal ? 'Из вашей партии' : p.daily ? 'Задача дня' : 'Тренировка'}</small>
 <h2>${p.solved ? 'Решено!' : p.personal ? 'Найдите лучший ход' : 'Мат в один ход'}</h2>
 ${p.academy ? '<p>Академия · '+escapeHTML(p.academy.title)+' · '+(p.academy.index+1)+'/'+p.academy.lessons.length+' · ошибок '+p.academy.mistakes+' · подсказок '+p.academy.hints+'</p>' : ''}
 ${p.feedback ? '<p role="status">'+escapeHTML(p.feedback)+'</p>' : ''}
 ${d ? '<div class="scoreline">' + d.own + ' – ' + d.rival + ' · <span id="duel-clock"></span></div>' : ''}
 <p>${p.solved ? 'Верно · ' + s.board.history().at(-1) : 'Ход ' + (p.turn === 'w' ? 'белых' : 'чёрных')}</p>
 ${d ? '' : p.solved ? (p.academy ? primary('nextAcademy',p.academy.index+1===p.academy.lessons.length?'Курс завершён · к задачам':'Следующий урок','ChevronRight') : primary('nextPuzzle', 'Следующая задача', 'ChevronRight')) : btn('hint', icon('Lightbulb') + 'Подсказка', 'secondary wide')}
 ${p.personal && s.review ? row('backReview', 'Вернуться к разбору', 'History') : ''}
 ${d ? '' : row('puzzles', 'Все задачи', 'Puzzle') + row('home', 'Новая партия', 'Swords')}
 </div>`;
}
export function panel(s) {
  const scroller = $('#panel');
  scroller.innerHTML =
    s.entry || (s.event && s.event.state !== 'done' && s.stage === 'setup')
      ? waiting(s)
      : s.stage === 'setup'
        ? setup(s)
        : s.stage === 'play'
          ? playPanel(s)
          : s.stage === 'review'
            ? reviewPanel(s)
            : puzzlePanel(s);
  const list = $('.notation'),
    current = $('.notation .current');
  if (list && current) list.scrollTop = current.parentNode.offsetTop - list.clientHeight / 2;
}

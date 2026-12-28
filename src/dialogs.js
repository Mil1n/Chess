import { opposite, modes, result, replay } from '../shared/game.js';
import { avatar } from './pieces.js';
import { bots } from './engine.js';
import { courses } from '../shared/academy.js';
import { btn, icon, primary, row, playerName, dateKey, gameColor, escapeHTML, dialog } from './ui.js';

export function history(s) {
  const cards = s.history.map((g) => {
    const mine = gameColor(g, s.user);
    const rival = g.players[opposite(mine)];
    const title = g.mode === 'local' || g.mode === 'practice' ? modes[g.mode] : rival.name;
    const won = !g.outcome?.winner ? '' : g.outcome.winner === mine ? 'won' : 'lost';
    const date = new Date(g.finished).toLocaleDateString('ru-RU');
    return btn(
      'openGame',
      avatar(rival) +
        '<span><b>' +
        escapeHTML(title) +
        '</b><small>' +
        date +
        ' · ' +
        g.time +
        ' · ' +
        g.moves.length +
        ' полуходов</small></span><b class="' +
        won +
        '">' +
        result(g) +
        '</b>' +
        icon('ChevronRight', 15),
      'list-row',
      g.id,
    );
  });
  dialog(
    'history',
    'История партий',
    (cards.join('') || '<p>Здесь появятся завершённые партии.</p>') +
      (s.more ? btn('more', 'Показать ещё', 'secondary wide') : '') +
      row('import', 'Загрузить FEN или PGN', 'Clipboard') + row('grandmaster','Расширенный разбор','ChartNoAxesCombined','analysis'),
  );
}
export function puzzleMenu(s) {
  const mine = s.progress.mistakes;
  dialog(
    'puzzles',
    'Задачи',
    row(
      'daily',
      s.progress.daily.includes(dateKey()) ? 'Задача дня · решено' : 'Задача дня',
      'CalendarDays',
    ) +
      row('random', 'Мат в один ход', 'Puzzle') +
      row('grandmaster', 'Grandmaster Academy', 'Target', 'endgames') +
      '<h3>Академия</h3>' + Object.entries(courses).map(([id,label])=>row('academy',label+(s.progress.academy?.[id]?' · пройдено':''),'Target',id)).join('') +
      row('duel', 'Дуэль · три задачи на скорость', 'Swords') +
      '<h3>Мои ошибки</h3>' +
      (mine.length
        ? mine
            .map((m, i) =>
              row('personal', (m.done ? 'Решено · ' : '') + m.label, m.done ? 'Check' : 'Target', i),
            )
            .join('')
        : '<p>Запустите анализ завершённой партии. Упущенные возможности превратятся в упражнения.</p>'),
  );
}
export function accountForm(register) {
  const fields = `<label>Имя игрока<input required name="name" autocomplete="username" minlength="3" maxlength="20" placeholder="Например, Вектор"></label>
 <label>Пароль<input required name="password" type="password" minlength="8" maxlength="128" autocomplete="${register ? 'new-password' : 'current-password'}" placeholder="От 8 символов"></label>
 ${register ? '<div class="avatars">' + [0, 1, 2, 3, 4, 5].map((i) => '<label><input type="radio" name="avatar" value="' + i + '" aria-label="Аватар ' + (i + 1) + '" ' + (i ? '' : 'checked') + '>' + avatar({ avatar: i }) + '</label>').join('') + '</div>' : ''}`;
  dialog(
    'auth',
    register ? 'Регистрация' : 'Вход',
    `<form data-form="${register ? 'register' : 'login'}">${fields}
 <button class="primary wide">${register ? 'Создать аккаунт' : 'Войти'}</button></form>
 ${btn(register ? 'login' : 'register', register ? 'Уже есть аккаунт' : 'Зарегистрироваться', 'muted wide')}`,
  );
}
function stats(s) {
  const games = s.history.filter((g) => g.mode !== 'local' && g.mode !== 'practice');
  const score = { w: [0, 0], b: [0, 0] };
  let wins = 0,
    streak = 0,
    best = 0,
    checks = 0,
    moves = 0,
    takes = 0,
    castle = 0;
  for (const g of games) {
    const mine = gameColor(g, s.user);
    const won = mine === g.outcome.winner;
    score[mine][0] += Number(won);
    score[mine][1]++;
    wins += Number(won);
    streak = won ? streak + 1 : 0;
    best = Math.max(streak, best);
    const own = replay(g)
      .history({ verbose: true })
      .filter((m) => m.color === mine);
    if (own.some((m) => m.san.startsWith('O-O'))) castle++;
    moves += own.length;
    checks += own.filter((m) => /[+#]/.test(m.san)).length;
    takes += own.filter((m) => m.captured).length;
  }
  return { count: games.length, score, wins, best, checks, moves, takes, castle };
}
export function profile(s) {
  const { count, score, wins, best, checks, moves, takes, castle } = stats(s);
  const { daily, solved, mistakes, duelWins } = s.progress;
  const corrected = mistakes.filter((m) => m.done).length;
  let streak = 0;
  for (
    let d = Date.now() - (daily.includes(dateKey()) ? 0 : 86400000);
    daily.includes(new Date(d).toISOString().slice(0, 10));
    d -= 86400000
  )
    streak++;
  const xp =
    count * 5 + wins * 20 + solved.length * 10 + daily.length * 15 + corrected * 25 + duelWins * 30;
  const ranks = [
    [0, 'Новичок'],
    [100, 'Любитель'],
    [300, 'Шахматист'],
    [750, 'Эксперт'],
    [1500, 'Мастер'],
    [3000, 'Гроссмейстер'],
  ];
  const i = ranks.findLastIndex(([min]) => min <= xp);
  const achievements = [
    [wins, 'Первая победа'],
    [best >= 3, 'Три победы подряд'],
    [corrected, 'Работа над ошибками'],
    [duelWins, 'Дуэлянт'],
    [streak >= 3, 'Три дня без пропуска'],
  ];
  const metric = (label, value) =>
    '<div class="metric"><span>' + label + '</span><b>' + value + '</b></div>';
  const pct = (n, total) => (total ? Math.round((n / total) * 100) + '%' : '—');
  dialog(
    'profile',
    'Профиль',
    `
 <div class="list-row">${avatar(s.user)}<span><b>${playerName(s.user)}</b><small>${s.user.rating} Elo</small></span>${s.user.guest ? btn('login', 'Войти', 'secondary') : btn('logout', 'Выйти', 'secondary')}</div>
 ${s.user.guest ? primary('register', 'Зарегистрироваться', 'UserRound') : ''}
 <h3>Карьера · ${ranks[i][1]}</h3>
 <progress value="${xp}" max="${ranks[i + 1]?.[0] ?? xp}"></progress><small>${xp} XP ${ranks[i + 1] ? ' · до следующего звания ' + (ranks[i + 1][0] - xp) + ' XP' : ''}</small>
 <h3>Шахматный портрет</h3>
 ${metric('Победы / партии', wins + ' / ' + count)}
 ${metric('Победы белыми · чёрными', pct(...score.w) + ' · ' + pct(...score.b))}
 ${metric('Ходы с шахом · со взятием', pct(checks, moves) + ' · ' + pct(takes, moves))}
 ${metric('Партии с рокировкой', pct(castle, count))}
 ${metric('Лучшая серия побед', best)}
 ${metric('Задача дня · дней подряд', streak)}
 ${metric('Исправлено ошибок', corrected + ' / ' + mistakes.length)}
 <p>${count > 2 && castle / count < 0.4 ? 'Вы редко рокируете. Проверяйте безопасность короля до начала атаки.' : moves > 10 && takes / moves > 0.3 ? 'Вы часто размениваете фигуры. Перед взятием сравнивайте получающиеся эндшпили.' : 'Сыграйте и разберите больше партий, чтобы увидеть свои привычки.'}</p>
 <h3>Достижения</h3>${achievements.map(([ok, label]) => '<span class="badge ' + (ok ? 'earned' : '') + '">' + icon(ok ? 'Medal' : 'Star', 15) + label + '</span>').join('')}
 <p>Портрет и опыт учитывают загруженные партии и задания этого браузера.</p>
 ${row('grandmaster','Расширенная статистика','ChartNoAxesCombined','profile')}`,
  );
}
export function settings(s) {
  dialog(
    'settings',
    'Настройки',
    row('themes', 'Тема доски', 'Palette') +
      row('sound', 'Звук · ' + (s.config.sound ? 'включён' : 'выключен'), 'Volume2') +
      row('fullscreen', 'На весь экран', 'Maximize') +
      '<h3>Управление</h3><p>Перетаскивайте фигуры или выберите две клетки. С клавиатуры используйте стрелки и Enter. При разборе листайте ходы стрелками влево и вправо.</p>' +
      row('import', 'Загрузить FEN или PGN', 'Clipboard') +
      '<small>Stockfish 19 Lite · <a href="/stockfish-license.txt" target="_blank" rel="noopener">GPLv3</a> · <a href="https://github.com/nmrugg/stockfish.js/tree/v19.0.2" target="_blank" rel="noopener">Исходный код</a></small>',
  );
}
export function themes(s) {
  dialog(
    'themes',
    'Тема доски',
    [
      ['mint', 'Мята'],
      ['ocean', 'Океан'],
      ['walnut', 'Орех'],
      ['iris', 'Ирис'],
    ]
      .map(([key, title]) =>
        btn(
          'theme',
          '<i class="swatch" data-theme="' +
            key +
            '"></i><span>' +
            title +
            '</span>' +
            (s.config.theme === key ? icon('Check') : ''),
          'list-row',
          key,
        ),
      )
      .join(''),
  );
}
export function chooseBot(s) {
  dialog(
    'bots',
    'Выберите бота',
    Object.entries(bots)
      .map(([key, [name, , text]]) =>
        btn(
          'style',
          avatar({ bot: true }) +
            '<span><b>' +
            name +
            '</b><small>' +
            text +
            '</small></span>' +
            (key === s.config.style ? icon('Check') : ''),
          'list-row bot-' + key,
          key,
        ),
      )
      .join('') +
      '<p>«Зеркало» использует ваши дебюты за тот же цвет и частоту ходов разными фигурами из последних 40 партий. Если истории нет, играет как «Вектор».</p>',
  );
}
export function community(s, page) {
  const data = s.community;
  const title = { clubs: 'Клубы', tournaments: 'Турниры', leaders: 'Рейтинг' }[page];
  if (!data) return dialog(page, title, '<p>Загружаем…</p>');
  if (page === 'leaders')
    return dialog(
      page,
      title,
      data.top
        .map(
          (p, i) =>
            '<div class="list-row">' +
            (i + 1) +
            avatar(p) +
            '<span>' +
            p.name +
            '</span><b>' +
            p.rating +
            '</b></div>',
        )
        .join('') || '<p>Пока нет зарегистрированных игроков.</p>',
    );
  const club = page === 'clubs';
  const create = s.user.guest
    ? primary('login', 'Войти для участия', 'LogIn')
    : `<form data-form="${club ? 'club' : 'createEvent'}"><input name="name" required minlength="3" maxlength="30" aria-label="Название" placeholder="Название ${club ? 'клуба' : 'турнира'}"><button class="primary wide">${icon('Plus')}Создать ${club ? 'клуб' : 'турнир'}</button></form>`;
  const clubs = data.clubs
    .map(
      (c) =>
        '<div class="list-row"><span><b>' +
        c.name +
        '</b><small>Участников · ' +
        c.members +
        ' · Рейтинг ' +
        (c.rating ?? '—') +
        '</small></span>' +
        (s.user.club === c.id
          ? btn('leaveClub', 'Выйти', 'secondary')
          : btn('joinClub', 'Вступить', 'secondary', c.id)) +
        '</div>',
    )
    .join('');
  const events = data.events
    .map(
      (
        e,
      ) => `<article class="event"><div class="list-row"><span><b>${e.name}</b><small>${e.state === 'open' ? e.members.length + ' / 4' : e.state === 'done' ? 'Завершён' : 'Тур ' + e.round + ' / 3'}</small></span>
 ${e.state === 'open' ? (s.event?.id === e.id ? btn('leaveEvent', 'Выйти', 'secondary') : btn('joinEvent', 'Играть', 'secondary', e.id)) : ''}</div>
 ${e.members
   .sort((a, b) => b.points - a.points)
   .map((p) => '<div class="metric">' + p.name + '<b>' + p.points + '</b></div>')
   .join('')}</article>`,
    )
    .join('');
  dialog(
    page,
    title,
    (club
      ? '<p>Рейтинг клуба — средний Elo участников. Можно состоять в одном клубе.</p>'
      : '<p>4 участника · 3 тура · 1+0. Партии стартуют автоматически, как только наберутся игроки. Оставайтесь на связи до конца турнира.</p>') +
      create +
      (club ? clubs : events),
  );
}
export function importDialog() {
  dialog(
    'import',
    'Загрузка позиции',
    `<form data-form="import"><label>FEN или PGN<textarea name="text" required maxlength="25000" rows="5" placeholder="Вставьте позицию или партию"></textarea></label>
 <label>Или загрузите файл PGN/FEN<input id="import-file" type="file" accept=".pgn,.fen,.txt,text/plain"></label>
 <button class="primary wide">Открыть на доске</button></form>`,
  );
}

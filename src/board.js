import { SQUARES } from 'chess.js';
import { piece, names } from './pieces.js';

const boardEl = document.querySelector('#board');
const arrows = document.querySelector('#arrows');
const score = document.querySelector('#evaluation');
let board,
  orientation,
  allowed,
  onMove,
  selected,
  targets = [],
  drag;
const cell = (sq) => boardEl.querySelector('[data-square="' + sq + '"]');
const squareAt = (e) =>
  document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-square]')?.dataset.square;

export function drawBoard(position, view, enabled, handler, lastMove) {
  cancelDrag();
  board = position;
  orientation = view;
  allowed = enabled;
  onMove = handler;
  selected = null;
  targets = [];
  arrows.innerHTML = '';
  const squares = view === 'w' ? SQUARES : [...SQUARES].reverse();
  const check = board.isCheck();
  const last = lastMove ? [lastMove.slice(0, 2), lastMove.slice(2, 4)] : [];
  const focus = document.activeElement?.dataset.square;
  boardEl.innerHTML = squares
    .map((sq, i) => {
      const p = board.get(sq);
      const label = p ? (p.color === 'w' ? 'Белые' : 'Чёрные') + ', ' + names[p.type] : 'пусто';
      const dark = (i + Math.floor(i / 8)) % 2;
      const danger = check && p?.type === 'k' && p.color === board.turn();
      return `<button data-square="${sq}" aria-label="${sq} ${label}" class="square ${dark ? 'dark' : 'light'}${danger ? ' check' : ''}${last.includes(sq) ? ' last' : ''}">
   ${i % 8 === 0 ? '<span class="rank">' + sq[1] + '</span>' : ''}
   ${i >= 56 ? '<span class="file">' + sq[0] + '</span>' : ''}
   ${p ? piece(p) : ''}</button>`;
    })
    .join('');
  if (focus) cell(focus)?.focus({ preventScroll: true });
}
export function animateMove(uci) {
  const source = cell(uci.slice(0, 2)),
    dest = cell(uci.slice(2, 4)),
    icon = dest?.querySelector('svg');
  if (!icon || !source || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const x = source.offsetLeft - dest.offsetLeft,
    y = source.offsetTop - dest.offsetTop;
  icon.animate([{ transform: 'translate(' + x + 'px,' + y + 'px)' }, { transform: 'none' }], {
    duration: 165,
    easing: 'ease-out',
  });
}
function select(sq) {
  for (const el of boardEl.querySelectorAll('.selected,.legal,.capture'))
    el.classList.remove('selected', 'legal', 'capture');
  selected = sq;
  targets = sq ? board.moves({ square: sq, verbose: true }) : [];
  if (sq) cell(sq).classList.add('selected');
  for (const m of targets) cell(m.to).classList.add(m.captured ? 'capture' : 'legal');
}
function choose(sq, dragged = false) {
  const next = targets.find((m) => m.to === sq);
  if (next) {
    select(null);
    onMove(next, dragged);
  } else select(selected !== sq && board.get(sq)?.color === board.turn() ? sq : null);
}
function cancelDrag() {
  if (!drag) return;
  drag.ghost?.remove();
  drag.el.classList.remove('lift');
  boardEl.querySelector('.hovered')?.classList.remove('hovered');
  drag = null;
}
boardEl.addEventListener('pointerdown', (e) => {
  if (!allowed || drag || e.button !== 0 || !e.isPrimary) return;
  const el = e.target.closest('[data-square]');
  if (!el) return;
  const sq = el.dataset.square;
  if (board.get(sq)?.color !== board.turn()) return;
  drag = { el, sq, id: e.pointerId, x: e.clientX, y: e.clientY, selected: selected === sq };
  boardEl.setPointerCapture(e.pointerId);
  select(sq);
});
boardEl.addEventListener('pointermove', (e) => {
  if (drag?.id !== e.pointerId) return;
  if (!drag.ghost) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.ghost = drag.el.querySelector('svg').cloneNode(true);
    drag.ghost.classList.add('floating');
    drag.ghost.style.width = drag.el.clientWidth + 'px';
    drag.el.classList.add('lift');
    document.body.append(drag.ghost);
  }
  drag.ghost.style.transform =
    'translate3d(' + e.clientX + 'px,' + e.clientY + 'px,0) translate(-50%,-55%)';
  boardEl.querySelector('.hovered')?.classList.remove('hovered');
  const sq = squareAt(e);
  if (sq) cell(sq).classList.add('hovered');
});
boardEl.addEventListener('pointerup', (e) => {
  if (!allowed || !e.isPrimary || e.button !== 0) return;
  const sq = squareAt(e);
  if (drag?.id === e.pointerId) {
    const { ghost, selected: wasSelected, sq: from } = drag;
    cancelDrag();
    if (sq && sq !== from) choose(sq, !!ghost);
    else if (wasSelected && !ghost) select(null);
  } else if (!drag && sq) choose(sq);
});
boardEl.addEventListener('lostpointercapture', cancelDrag);
boardEl.addEventListener('click', (e) => {
  if (allowed && e.detail === 0) {
    const sq = e.target.closest('[data-square]')?.dataset.square;
    if (sq) choose(sq);
  }
});
boardEl.addEventListener('keydown', (e) => {
  const delta = { ArrowUp: -8, ArrowLeft: -1, ArrowRight: 1, ArrowDown: 8 }[e.key];
  if (!delta) return;
  e.preventDefault();
  const i = [...boardEl.children].indexOf(e.target);
  boardEl.children[i + delta]?.focus();
});
export function evaluation(value, move) {
  score.hidden = value === null;
  arrows.innerHTML = '';
  if (score.hidden) return;
  score.firstElementChild.style.height = 50 + 45 * Math.tanh(value / 500) + '%';
  score.style.setProperty('--ratio', score.firstElementChild.style.height);
  score.classList.toggle('inverted', orientation === 'b');
  score.lastElementChild.textContent = Math.abs(value) > 9000 ? 'M' : (value / 100).toFixed(1);
  if (!move) return;
  const coords = (sq) => {
    const i = orientation === 'w' ? SQUARES.indexOf(sq) : 63 - SQUARES.indexOf(sq);
    return [(i % 8) * 100 + 50, Math.floor(i / 8) * 100 + 50];
  };
  const [x, y] = coords(move.slice(0, 2)),
    [a, b] = coords(move.slice(2, 4));
  const angle = (Math.atan2(b - y, a - x) * 180) / Math.PI;
  const len = Math.hypot(b - y, a - x);
  arrows.innerHTML = `<path fill="#15bb84" stroke="#075143" stroke-width="2" opacity=".92" transform="translate(${x} ${y}) rotate(${angle})" d="M0 -9H${len - 38}V-24L${len} 0l-38 24V9H0Z"/>`;
}

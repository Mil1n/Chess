// The same silhouettes are used on the board, for captured material and promotion.
const base =
  '<path d="M14 50q0-3 3-3h30q3 0 3 3l3 5q1 3-2 3H13q-3 0-2-3z"/><path class="trim" d="M15 52h34"/>';
const crown = [7, 18, 32, 46, 57]
  .map((x, i) => '<circle cx="' + x + '" cy="' + [19, 12, 8, 12, 19][i] + '" r="3.4"/>')
  .join('');
const shapes = {
  p: '<path d="M17 51c0-7 6-9 9-17-8-4-7-11-3-15a9.3 9.3 0 1 1 18 0c4 4 5 11-3 15 3 8 9 10 9 17l3 5H14z"/><path class="trim" d="M19 50h26"/>',
  r:
    '<path d="M18 48l3-6V26l-6-5V9h8v7h5V9h8v7h5V9h8v12l-6 5v16l3 6Z"/><path class="trim" d="M17 21h30M21 27h22M21 42h22"/>' +
    base,
  n:
    '<path d="M17 49c2-13 13-14 16-23l-8 5-6 1-3 5c-2 2-9-3-9-6l6-11 5-6-2-8 9 5C42 5 53 24 48 49Z"/><path class="trim" d="M30 14q15 3 13 27M11 30l2-1M23 20l-3 2" stroke-width="3"/>' +
    base,
  b:
    '<circle cx="32" cy="8" r="4"/><path d="M23 42C12 28 26 18 32 11l5 6-8 12 11-9q10 12 1 22l6 7H17Z"/><path class="trim" d="M22 37h20m-19 5h18"/>' +
    base,
  q:
    '<path d="M16 40 7 19l14 12-3-19 10 18 4-22 4 22 10-18-3 19 14-12-9 21-4 9H20z"/>' +
    crown +
    '<path class="trim" d="M16 39q16-6 32 0m-30 4q14-5 28 0"/>' +
    base,
  k:
    '<path d="M29 5h6v5h5v5h-5v7h-6v-7h-5v-5h5Z"/><path d="M32 20q10 6 5 18H27q-5-12 5-18Z"/><path d="M19 49c1-10-11-10-10-21 1-9 16-9 23 7 7-16 22-16 23-7 1 11-11 11-10 21z"/><path class="trim" d="M17 39q15-7 30 0M19 44q13-6 26 0M32 35v-8"/>' +
    base,
};
export const names = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };
export function piece({ type, color }) {
  return `<svg class="piece ${color}" viewBox="0 0 64 64" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">${shapes[type]}</svg>`;
}
export function avatar(person) {
  if (person.bot) return '<span class="avatar robot"><img src="/vector.svg" alt=""></span>';
  const n = person.avatar || 0;
  const [bg, hair, skin, shirt] = [
    ['#ac9bff', '#302843', '#f6be91', '#6546b2'],
    ['#8addce', '#222838', '#b5714e', '#0f7065'],
    ['#f5bc7b', '#8b4333', '#ffd0a4', '#bb4d3e'],
    ['#8cbff5', '#373043', '#e6a46f', '#384aa4'],
    ['#f3a5bf', '#923259', '#ffcca4', '#a12d60'],
    ['#addb83', '#472b2a', '#bc7e5a', '#386343'],
  ][n];
  return `<svg class="avatar" viewBox="0 0 48 48" aria-hidden="true">
 <rect width="48" height="48" fill="${bg}"/>
 <path fill="${hair}" d="M10 24C5 2 40-2 38 24L${n % 2 ? '42 40H6' : '35 31H13'}Z"/>
 <path fill="${shirt}" d="M4 50q0-14 20-14t20 14"/>
 <path fill="${skin}" d="M19 33h10v5q-5 8-10 0Z"/>
 <path fill="#551925" opacity=".22" d="M19 32h10v5l-10 2"/>
 <g fill="${skin}"><circle cx="12" cy="26" r="3.5"/><circle cx="36" cy="26" r="3.5"/><rect x="12" y="12" width="24" height="24" rx="11"/></g>
 <path fill="${hair}" d="${n % 2 ? 'M9 25Q8 5 24 7q16 0 13 19L27 14Q23 19 9 25' : 'M10 25Q5 16 11 12L9 8l6 1Q25 1 33 8q9 2 4 17l-5-10q-11 6-18 2Z'}"/>
 <path d="M19 24v1m10-1v1" stroke="#291d2e" stroke-width="2.7" stroke-linecap="round"/>
 <path d="M21 30q3 3 6 0" fill="none" stroke="#883c3b" stroke-width="1.5" stroke-linecap="round"/></svg>`;
}

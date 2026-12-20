import { test, expect } from '@playwright/test';
import { Chess } from 'chess.js';
import { puzzles } from '../shared/puzzles.js';

async function observeEngine(page) {
  await page.evaluate(() => {
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', ({ data }) => {
          if (typeof data === 'string' && data.startsWith('bestmove ')) window.engineAnswer = data;
        });
      }
    };
  });
}
const button = (p, name, value) =>
  p
    .locator(
      '[data-action="' +
        name +
        '"]' +
        (value === undefined ? '' : '[data-value="' + value + '"]') +
        ':visible',
    )
    .first();
const sq = (p, name) => p.locator('[data-square="' + name + '"]');
const click = (p, name, value) => button(p, name, value).click();
async function open(p) {
  await p.goto('/');
  await expect(p.locator('.connection.up')).toBeVisible();
  await expect(p.locator('.square')).toHaveCount(64);
}
async function move(p, uci) {
  await sq(p, uci.slice(0, 2)).click();
  await sq(p, uci.slice(2, 4)).click();
}
test('real WASM, drag, restore a bot game, finish and open history', async ({ page }) => {
  await open(page);
  await observeEngine(page);
  await click(page, 'start');
  await sq(page, 'e2').dragTo(sq(page, 'e4'));
  await expect(page.locator('.notation button')).toHaveCount(2, { timeout: 10000 });
  await expect.poll(() => page.evaluate(() => window.engineAnswer)).toMatch(/^bestmove [a-h][1-8]/);
  await expect(page.locator('#toast')).not.toContainText('Stockfish');
  await page.reload();
  await expect(page.locator('.notation button')).toHaveCount(2);
  await click(page, 'resign');
  await click(page, 'surrender');
  await expect(page.locator('#panel h2')).toContainText('Чёрные победили');
  await click(page, 'history');
  await click(page, 'openGame');
  await expect(page.locator('.eyebrow')).toContainText('Разбор');
  await expect(page.locator('#arrows path')).toHaveCount(1);
});

test('mate, engine commentary, replay, personal exercise and profile', async ({ page }) => {
  await open(page);
  await click(page, 'mode', 'friend');
  await click(page, 'local', 1);
  await click(page, 'start');
  for (const uci of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) await move(page, uci);
  await expect(page.locator('#panel h2')).toContainText('Чёрные победили · Мат');
  await click(page, 'review');
  await expect(page.locator('.coach')).toContainText('Чёрные победили');
  await expect(page.locator('.eyebrow')).toContainText('Разбор');
  await click(page, 'seek', 3);
  await expect(page.locator('.coach')).toContainText('Qh4#');
  await expect(page.locator('#arrows path')).toHaveCount(1);
  const correction = await page.locator('.coach p').textContent();
  const board = new Chess();
  board.move('f3');
  board.move('e5');
  const answer = board.move(correction.match(/Лучше (\S+)\./)[1]).lan;
  await click(page, 'retry');
  await move(page, answer);
  await expect(page.locator('#panel h2')).toContainText('Решено');
  await click(page, 'profile');
  await expect(page.locator('#modal')).toContainText('Исправлено ошибок1 / 1');
});

test('accept a private link in a second browser, reconnect, agree on draw', async ({
  browser,
  page,
  baseURL,
}) => {
  const friend = await browser.newPage();
  await open(page);
  await click(page, 'mode', 'friend');
  await click(page, 'start');
  const link = await page.getByLabel('Ссылка на партию').inputValue();
  expect(link.startsWith(baseURL + '/#join=')).toBe(true);
  await friend.goto(link);
  await click(friend, 'join');
  await expect(page.locator('.notation')).toBeVisible();
  const [white, black] = (await page.locator('#bottom #clock-w').count())
    ? [page, friend]
    : [friend, page];
  await move(white, 'e2e4');
  await expect(black.locator('.notation')).toContainText('e4');
  await black.reload();
  await expect(black.locator('.notation')).toContainText('e4');
  await move(black, 'c7c5');
  await expect(white.locator('.notation')).toContainText('c5');
  await click(white, 'draw');
  await expect(button(black, 'draw')).toContainText('Принять');
  await click(black, 'draw');
  for (const p of [white, black]) await expect(p.locator('#panel h2')).toContainText('по соглашению');
  await friend.close();
});

test('account, club and settings', async ({ page }) => {
  await open(page);
  await click(page, 'profile');
  await click(page, 'register');
  await page.locator('input[name=name]').fill('player_123');
  await page.locator('input[name=password]').fill('localtest123');
  await page.locator('form button').click();
  await expect(page.locator('#sidebar .account')).toContainText('player_123');
  await click(page, 'clubs');
  await page.locator('input[name=name]').fill('Prime клуб');
  await page.locator('form button').click();
  await expect(page.locator('#modal')).toContainText('Prime клуб');
  await click(page, 'close');
  await click(page, 'themes');
  await click(page, 'theme', 'iris');
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'iris');
  await click(page, 'profile');
  await click(page, 'logout');
  await expect(page.locator('#sidebar .account')).toContainText('Гость');
});

test('mobile layout, daily puzzle by touch', async ({ browser, baseURL }) => {
  const p = await browser.newPage({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await open(p);
  for (const width of [320, 390, 768, 1024, 1280]) {
    await p.setViewportSize({ width, height: 844 });
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const box = await p.locator('#board').boundingBox();
    expect(box.y + box.height).toBeLessThan(844);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await button(p, 'daily').tap();
  const fen = puzzles[Math.floor(Date.now() / 86400000) % puzzles.length];
  const mate = new Chess(fen).moves({ verbose: true }).find((m) => m.san.endsWith('#'));
  await sq(p, mate.from).tap();
  await sq(p, mate.to).tap();
  await expect(p.locator('#panel h2')).toContainText('Решено');
  await p.close();
});

test('offline reload keeps a playable board and Stockfish', async ({ page, context }) => {
  await open(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.square')).toHaveCount(64);
  await observeEngine(page);
  await click(page, 'start');
  await move(page, 'd2d4');
  await expect(page.locator('.notation button')).toHaveCount(2, { timeout: 12000 });
  await expect(page.locator('#toast')).not.toContainText('Stockfish');
  await expect.poll(() => page.evaluate(() => window.engineAnswer)).toMatch(/^bestmove [a-h][1-8]/);
  await context.setOffline(false);
});

test('FEN to practice, underpromotion, PGN playback and changing bot side', async ({ page }) => {
  await open(page);
  await click(page, 'review');
  await page.locator('#modal textarea').fill('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  await page.locator('#modal form button').click();
  await click(page, 'practice');
  await move(page, 'a7a8');
  await click(page, 'promote', 'n');
  await expect(sq(page, 'a8')).toHaveAttribute('aria-label', /конь/);
  await expect(page.locator('#panel h2')).toContainText('Недостаточно материала');
  await click(page, 'settings');
  await click(page, 'import');
  await page.locator('#modal textarea').fill('1. e4 e5 2. Nf3 Nc6 *');
  await page.locator('#modal form button').click();
  await expect(page.locator('.notation button')).toHaveCount(4);
  await click(page, 'seek', 0);
  await click(page, 'autoplay');
  await expect(sq(page, 'e4')).toHaveAttribute('aria-label', /пешка/);
  await click(page, 'home');
  await click(page, 'bots');
  await click(page, 'style', 'mirror');
  await click(page, 'color', 'b');
  await click(page, 'start');
  await expect(page.locator('#bottom #clock-b.running')).toBeVisible();
  await expect(page.locator('#top')).toContainText('Зеркало');
});

test('full tournament UI transitions, persisted scores and subsequent play', async ({
  browser,
  baseURL,
}) => {
  const players = await Promise.all(
    [0, 1, 2, 3].map(async (i) => {
      const page = await browser.newPage({ baseURL });
      await open(page);
      await click(page, 'profile');
      await click(page, 'register');
      await page.locator('input[name=name]').fill('CupPlayer' + i);
      await page.locator('input[name=password]').fill('sessionPassword4');
      await page.locator('form button').click();
      await expect(page.locator('#sidebar .account')).toContainText('CupPlayer' + i);
      return page;
    }),
  );
  const first = players[0];
  await click(first, 'tournaments');
  await first.locator('#modal input').fill('Блиц');
  await first.locator('#modal form button').click();
  await expect(first.locator('#panel')).toContainText('Сбор участников');
  for (const p of players.slice(1)) {
    await click(p, 'tournaments');
    await click(p, 'joinEvent');
  }
  for (let round = 0; round < 3; round++) {
    for (const p of players) await expect(p.locator('#panel h2')).toContainText('Ход белых');
    const blacks = [];
    for (const p of players) if (await p.locator('#bottom #clock-b').count()) blacks.push(p);
    expect(blacks).toHaveLength(2);
    await click(blacks[0], 'resign');
    await click(blacks[0], 'surrender');
    await expect(blacks[0].locator('#panel')).toContainText('Ожидаем');
    await click(blacks[1], 'resign');
    await click(blacks[1], 'surrender');
  }
  await click(first, 'tournaments');
  await expect(first.locator('.event')).toContainText('Завершён');
  await click(first, 'close');
  await click(first, 'home');
  await expect(button(first, 'start')).toBeVisible();
  await Promise.all(players.map((p) => p.close()));
});

import { test, expect } from '@playwright/test';

const action = (p,name,value) => p.locator(`[data-action="${name}"]${value===undefined?'':`[data-value="${value}"]`}:visible`).first();
const tab=(p,name)=>p.locator(`.academy-nav-button[data-module="${name}"]`);
const modal=(p)=>p.locator('#modal[data-name="grandmaster"]');
async function academy(p){
 await p.goto('/');
 await expect(p.locator('.connection.up')).toBeVisible();
 await action(p,'grandmaster').click();
 await expect(modal(p)).toBeVisible();
}
test('Grandmaster Academy actual worker analysis, coach and local learning timeline',async({page})=>{
 await academy(page);
 await expect(modal(page).locator('.academy-nav-button')).toHaveCount(6);
 await modal(page).getByText('Импортировать PGN',{exact:true}).click();
 await modal(page).getByLabel('Запись партии PGN').fill('1. f3 e5 2. g4 Qh4# 0-1');
 await modal(page).getByRole('button',{name:'Разобрать импортированный PGN'}).click();
 await expect(modal(page).locator('.academy-analysis-status')).toContainText('Готово: 4', {timeout:30000});
 await expect(modal(page).getByText('График оценки',{exact:true})).toBeVisible();
 await modal(page).getByRole('button',{name:'Сохранить упражнение'}).first().click();
 await tab(page,'coach').click();
 await expect(modal(page).getByText('1 к повторению сегодня')).toBeVisible();
 const solution=await page.evaluate(()=>JSON.parse(localStorage.getItem('prime.guest.grandmaster.v1.analysis-exercises'))[0].solution[0]);
 await modal(page).getByRole('button',{name:'Начать повторение'}).click();
 await modal(page).getByLabel('Ваш ход (SAN или UCI)').fill(solution);
 await modal(page).getByRole('button',{name:'Проверить',exact:true}).click();
 await expect(modal(page).locator('.coach-feedback')).toContainText('Верно!');
 await tab(page,'profile').click();
 await expect(modal(page).getByText('Разбор партии',{exact:true})).toBeVisible();
 await expect(modal(page).getByText('Упражнение решено',{exact:true})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(modal(page)).toHaveCount(0);
 await page.reload();
 await action(page,'grandmaster').click();
 await tab(page,'profile').click();
 await expect(modal(page).getByText('Упражнение решено',{exact:true})).toBeVisible();
});
test('repertoire, endgame exercise, study fork and active game guard',async({page})=>{
 await academy(page);
 await tab(page,'repertoire').click();
 await expect(modal(page).getByRole('heading',{name:'Дебютный репертуар'})).toBeVisible();
 await modal(page).getByLabel('Название линии').fill('Моя короткая линия');
 await modal(page).getByLabel('Ходы SAN или PGN').fill('1. e4 e5 2. Nf3 Nc6');
 await modal(page).getByRole('button',{name:'Добавить для белых'}).click();
 await modal(page).getByRole('button',{name:'Запомнить линию'}).click();
 for(const move of ['e4','Nf3']){
   await modal(page).getByLabel('Введите следующий ход').fill(move);
   await modal(page).getByRole('button',{name:'Проверить ход'}).click();
 }
 await expect(modal(page).locator('.rep-status')).toContainText('Линия завершена');
 await tab(page,'endgames').click();
 await expect(modal(page).getByRole('heading',{name:'Тактика и эндшпиль'})).toBeVisible();
 await modal(page).locator('[data-ae-square="f1"]').click();
 await modal(page).locator('[data-ae-square="c4"]').click();
 await expect(modal(page).locator('.ae-status')).toContainText('Решено!');
 await tab(page,'lab').click();
 await modal(page).getByLabel('Название этюда').fill('Два варианта');
 await modal(page).locator('[data-square="e2"]').click();
 await modal(page).locator('[data-square="e4"]').click();
 await modal(page).getByRole('button',{name:'Начальная позиция'}).click();
 await modal(page).getByLabel('Ход SAN').fill('d4');
 await modal(page).getByRole('button',{name:'Добавить ход SAN'}).click();
 await expect(modal(page).locator('.lab-tree button')).toHaveCount(3);
 await modal(page).getByRole('button',{name:'Отметка'}).click();
 await modal(page).locator('[data-square="e4"]').click();
 await expect(modal(page).locator('[data-square="e4"]')).toHaveClass(/lab-mark/);
 await modal(page).getByRole('button',{name:'Сохранить копию'}).click();
 await expect(modal(page).getByRole('button',{name:'Два варианта',exact:true})).toBeVisible();
 await tab(page,'profile').click();
 await expect(modal(page).getByText('Задача решена',{exact:true})).toBeVisible();
 await expect(modal(page).getByText('Исследование сохранено',{exact:true})).toBeVisible();
 await page.keyboard.press('Escape');
 await action(page,'mode','friend').click();
 await action(page,'local',1).click();
 await action(page,'start').click();
 await action(page,'grandmaster').click();
 await expect(page.locator('#toast')).toContainText('Сначала завершите');
 await expect(modal(page)).toHaveCount(0);
 await expect(page.locator('#panel h2')).toContainText('Ход белых');
});
test('mobile Academy navigation and bounded layout',async({browser,baseURL})=>{
 const context=await browser.newContext({viewport:{width:320,height:720},isMobile:true,hasTouch:true});
 const page=await context.newPage();await page.goto(baseURL);
 await expect(page.locator('.connection.up')).toBeVisible();
 await action(page,'menu').click();await action(page,'grandmaster').click();
 for(const key of ['analysis','coach','repertoire','endgames','lab','profile']){
   await tab(page,key).click();
   await expect(modal(page).locator('.academy-content')).toHaveAttribute('data-module',key);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
   expect(await modal(page).evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(2);
 }
 await context.close();
});
test('ranked players cannot open study tools until actual match is over',async({browser,page,baseURL})=>{
 const rival=await browser.newPage({baseURL});
 for(const [client,name] of [[page,'academy_rank_1'],[rival,'academy_rank_2']]){
   await client.goto('/');
   await expect(client.locator('.connection.up')).toBeVisible();
   await action(client,'profile').click();await action(client,'register').click();
   await client.locator('input[name=name]').fill(name);
   await client.locator('input[name=password]').fill('localtest123');
   await client.locator('#modal form button').click();
   await expect(client.locator('#sidebar .account')).toContainText(name);
   await action(client,'mode','online').click();await action(client,'ranked',1).click();
 }
 await action(page,'start').click();await action(rival,'start').click();
 for(const client of [page,rival]){
   await expect(client.locator('#panel .eyebrow')).toContainText('Рейтинг');
   await action(client,'grandmaster').click();
   await expect(client.locator('#toast')).toContainText('Сначала завершите');
   await expect(modal(client)).toHaveCount(0);
   await action(client,'review').click();
   await expect(client.locator('#toast')).toContainText('Сначала завершите');
 }
 await action(page,'resign').click();await action(page,'surrender').click();
 await expect(page.locator('#panel h2')).toContainText(/побед|Ничья/);
 await action(page,'grandmaster').click();
 await expect(modal(page)).toBeVisible();
 await rival.close();
});

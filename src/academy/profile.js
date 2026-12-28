import { Chess, DEFAULT_POSITION } from 'chess.js';

const openings = [
  ['Испанская партия', 'e4 e5 Nf3 Nc6 Bb5'],
  ['Итальянская партия', 'e4 e5 Nf3 Nc6 Bc4'],
  ['Защита двух коней', 'e4 e5 Nf3 Nc6 Bc4 Nf6'],
  ['Сицилианская защита', 'e4 c5'],
  ['Французская защита', 'e4 e6'],
  ['Защита Каро — Канн', 'e4 c6'],
  ['Ферзевый гамбит', 'd4 d5 c4'],
  ['Староиндийские системы', 'd4 Nf6 c4 g6'],
  ['Английское начало', 'c4'],
  ['Дебют Рети', 'Nf3'],
].map(([label,line]) => ({label,line:line.split(' ')})).sort((a,b)=>b.line.length-a.line.length);
const finite = (n) => typeof n==='number' && Number.isFinite(n);
const array = (v) => Array.isArray(v)?v:[];
const numberFormat = new Intl.NumberFormat('ru-RU');
const n = (value) => numberFormat.format(value);
function playerColor(game,user) {
  if (game.mode==='local'||game.mode==='practice') return null;
  if (game.color==='w'||game.color==='b') return game.color;
  if (game.players?.w?.id===user?.id) return 'w';
  if (game.players?.b?.id===user?.id) return 'b';
  return null;
}
function classify(sans) {
  return openings.find((item)=>item.line.every((m,i)=>sans[i]===m))?.label ?? null;
}
export function summarizeProfile(history,user,progress={},exerciseRows=[]) {
  const games=[];const seen=new Set();
  for(const g of array(history).slice(0,2000)){
    if(!g||typeof g.id!=='string'||seen.has(g.id)||!g.outcome||!['w','b',null].includes(g.outcome.winner)||!finite(g.finished)||!Array.isArray(g.moves)||g.moves.length>800)continue;
    const c=playerColor(g,user);if(!c)continue;
    try{
      const chess=new Chess(g.start??DEFAULT_POSITION);
      const moves=[];for(const uci of g.moves){if(typeof uci!=='string'||!/^([a-h][1-8]){2}[qrbn]?$/.test(uci))throw Error('move');moves.push(chess.move(uci));}
      const outcome=g.outcome.winner===null?'draw':g.outcome.winner===c?'win':'loss';
      const opening=chess.history({verbose:true})[0]?.before===DEFAULT_POSITION?classify(moves.map(m=>m.san)):null;
      const mine=moves.filter(m=>m.color===c);
      const rating=g.players?.[c]?.rating;
      const rated=g.rated===true&&finite(rating)&&finite(g.delta)?{before:rating,after:rating+(c==='w'?g.delta:-g.delta)}:null;
      if(rated&&(rated.before<0||rated.after<0||rated.before>5000||rated.after>5000))continue;
      games.push({id:g.id,date:g.finished,color:c,outcome,opening,mine,mode:g.mode,rated});
      seen.add(g.id);
    }catch{ /* malformed local record cannot contribute */ }
  }
  games.sort((a,b)=>a.date-b.date);
  const rating=games.filter(g=>g.rated).slice(-60).map(g=>({date:g.date,before:g.rated.before,after:g.rated.after}));
  const tally=(rows)=>({played:rows.length,wins:rows.filter(g=>g.outcome==='win').length,draws:rows.filter(g=>g.outcome==='draw').length,losses:rows.filter(g=>g.outcome==='loss').length});
  const byOpening=new Map();let castles=0,winStreak=0,bestStreak=0;
  for(const g of games){
    if(g.mine.some(m=>m.san.startsWith('O-O')))castles++;
    winStreak=g.outcome==='win'?winStreak+1:0;bestStreak=Math.max(bestStreak,winStreak);
    if(g.opening){const key=g.color+':'+g.opening;const group=byOpening.get(key)??{color:g.color,label:g.opening,played:0,wins:0};group.played++;group.wins+=Number(g.outcome==='win');byOpening.set(key,group);}
  }
  const favorite=[...byOpening.values()].sort((a,b)=>b.played-a.played||a.label.localeCompare(b.label)).slice(0,8);
  const mistakes=array(progress.mistakes).filter(x=>x&&typeof x.fen==='string'&&typeof x.solution==='string');
  const corrected=mistakes.filter(m=>m.done===true).length;
  const losses=array(exerciseRows).filter(x=>x&&finite(x.loss)&&x.loss>=0&&x.loss<=20000).slice(0,300);
  const recommendations=[];
  if(games.length<3)recommendations.push('Сыграй ещё несколько партий: привычки станут видны по результатам, а не по одной игре.');
  else{
    if(castles/games.length<.4)recommendations.push('Рокировка встречается редко. Проверь безопасность короля в дебюте.');
    if(tally(games.filter(g=>g.color==='w')).played>=3&&tally(games.filter(g=>g.color==='b')).played>=3){
      const w=tally(games.filter(g=>g.color==='w')),b=tally(games.filter(g=>g.color==='b'));
      if(Math.abs(w.wins/w.played-b.wins/b.played)>.25)recommendations.push('Отрабатывай дебюты за '+(w.wins/w.played<b.wins/b.played?'белых':'чёрных')+': за этот цвет доля побед ниже.');
    }
  }
  if(mistakes.length-corrected>0||losses.length)recommendations.push('Повтори персональные упражнения из разобранных партий в разделе «Тренер».');
  if(!recommendations.length)recommendations.push('Проверь свой дебютный репертуар и продолжай разбирать завершённые партии.');
  return {total:tally(games),w:tally(games.filter(g=>g.color==='w')),b:tally(games.filter(g=>g.color==='b')),rating,favorite,castles,bestStreak,corrected,mistakes:mistakes.length,puzzles:array(progress.solved).length,analysisExercises:losses.length,recommendations};
}
function element(tag, cls, value) {
  const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=String(value);return el;
}
function metric(label,value) {
  const el=element('article','academy-metric');el.append(element('span','',label),element('strong','',value));return el;
}
function pieBar(s) {
  const bar=element('div','academy-outcome-bar');bar.setAttribute('role','img');bar.setAttribute('aria-label',`Победы ${s.wins}, ничьи ${s.draws}, поражения ${s.losses}`);
  for(const [key,value] of [['won',s.wins],['drawn',s.draws],['lost',s.losses]]){const part=element('span',key);part.style.flexGrow=String(value);if(!value)part.hidden=true;bar.append(part);}
  return bar;
}
function ratingsChart(rows){
  const fig=element('figure','academy-rating');const label=element('figcaption','academy-muted','Рейтинг после завершённых рейтинговых партий из загруженной истории');
  const values=[rows[0].before,...rows.map(x=>x.after)];
  const min=Math.min(...values)-10,max=Math.max(...values)+10;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 640 180');svg.setAttribute('role','img');svg.setAttribute('aria-label','График Elo: от '+values[0]+' до '+values.at(-1));
  const line=document.createElementNS(svg.namespaceURI,'polyline');line.setAttribute('points',values.map((v,i)=>`${20+600*i/Math.max(1,values.length-1)},${155-(v-min)/(max-min)*130}`).join(' '));line.setAttribute('fill','none');line.setAttribute('stroke','#68e2b2');line.setAttribute('stroke-width','3');line.setAttribute('stroke-linecap','round');line.setAttribute('stroke-linejoin','round');svg.append(line);
  const bottom=element('div','academy-rating-labels');bottom.append(element('span','',n(values[0])+' Elo'),element('strong','',n(values.at(-1))+' Elo'));
  fig.append(svg,bottom,label);return fig;
}
export function mount(container,ctx){
  if(!ctx.canUse())return ()=>{};
  const data=summarizeProfile(ctx.history,ctx.user,ctx.progress,ctx.load('analysis-exercises',[]));
  const heading=element('div','academy-heading');heading.append(element('p','academy-eyebrow','Ваш шахматный портрет'),element('h3','','Результаты и развитие'),element('p','academy-muted','Показатели основаны на завершённых партиях и упражнениях, доступных в этом браузере.'));
  const grid=element('div','academy-metrics');
  for(const [label,value] of [['Партий',data.total.played],['Победы',data.total.wins],['Ничьи',data.total.draws],['Поражения',data.total.losses],['Лучшая серия',data.bestStreak],['Решено задач',data.puzzles]])grid.append(metric(label,n(value)));
  const colors=element('div','academy-result-grid');for(const [label,score] of [['Белыми',data.w],['Чёрными',data.b]]){const card=element('section','academy-card');card.append(element('h4','',label),element('strong','',score.played?Math.round(100*score.wins/score.played)+'% побед':'Нет партий'),pieBar(score),element('p','academy-muted',`${score.wins} побед · ${score.draws} ничьих · ${score.losses} поражений`));colors.append(card);}
  const ratings=element('section','academy-card');ratings.append(element('h4','','Динамика рейтинга'));if(data.rating.length)ratings.append(ratingsChart(data.rating));else ratings.append(element('p','academy-muted','Нет завершённых рейтинговых партий с данными Elo. Рейтинг за игру с ботом не рассчитывается.'));
  const opening=element('section','academy-card');opening.append(element('h4','','Любимые дебюты'));if(data.favorite.length){const list=element('div','academy-lines');for(const r of data.favorite){const item=element('div','academy-line');item.append(element('span','',r.label+' · '+(r.color==='w'?'белые':'чёрные')),element('strong','',`${r.played} партий · ${r.wins} побед`));list.append(item);}opening.append(list);}else opening.append(element('p','academy-muted','Пока нет достаточно загруженных партий со стандартного начала.'));
  const training=element('section','academy-card');training.append(element('h4','','Рекомендации тренировки'));const recommendations=element('ul','academy-recommendations');for(const item of data.recommendations)recommendations.append(element('li','',item));training.append(recommendations,element('p','academy-muted',`Исправлено прежних ошибок: ${data.corrected} из ${data.mistakes}. Упражнений из расширенного анализа: ${data.analysisExercises}.`));
  const timeline=element('section','academy-card');timeline.append(element('h4','','История обучения'));const events=array(ctx.load('learning-timeline',[])).filter(x=>x&&finite(x.at)&&typeof x.label==='string').slice(0,20);
  if(!events.length)timeline.append(element('p','academy-muted','Решённые упражнения и завершённые разборы появятся здесь.'));
  else {const list=element('ol','academy-learning');for(const event of events){const li=element('li','');li.append(element('strong','',event.label),element('small','academy-muted',new Date(event.at).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})+(typeof event.detail==='string'&&event.detail?' · '+event.detail:'')));list.append(li);}timeline.append(list);}
  container.replaceChildren(heading,grid,colors,ratings,opening,training,timeline);
  return ()=>{};
}

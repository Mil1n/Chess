import { Chess } from 'chess.js';
import { Engine } from '../engine.js';
import { parsePosition,isUci } from '../../shared/game.js';
if (typeof document !== 'undefined') import('./analysis.css');

export const MAX_PLIES=100;
export const ANALYSIS_DEPTH=10;
const validOutcome=o=>o&&['w','b',null].includes(o.winner)&&typeof o.reason==='string';
export function completedGames(history){
  return (Array.isArray(history)?history:[]).filter(g=>g&&validOutcome(g.outcome)&&typeof g.start==='string'&&Array.isArray(g.moves)&&g.moves.length>0);
}
export function importedGame(text){
  if(typeof text!=='string'||!text.trim()||text.length>25000)throw Error('PGN до 25 000 символов');
  const board=new Chess();
  board.loadPgn(text,{strict:true});
  const moves=board.history({verbose:true});
  if(!moves.length||moves.some(m=>m.from===m.to))throw Error('Нет допустимых ходов PGN');
  const start=parsePosition(moves[0].before).fen();
  return {start,moves:moves.map(m=>m.lan),imported:true};
}
export function prepareGame(game,max=MAX_PLIES){
  if(!game?.imported&&!validOutcome(game?.outcome))throw Error('Только завершённые партии или явно импортированный PGN');
  if(!Array.isArray(game.moves)||!game.moves.length||game.moves.length>5000)throw Error('Недопустимый список ходов');
  const board=parsePosition(game.start), positions=[],moves=[];
  function snapshot(){
    const terminal=board.isGameOver();
    positions.push({fen:board.fen(),terminal,white:terminal?(board.isCheckmate()?(board.turn()==='w'?-10000:10000):0):null});
  }
  snapshot();
  const limit=Math.max(1,Math.min(MAX_PLIES,Number.isInteger(max)?max:MAX_PLIES));
  for(const uci of game.moves.slice(0,limit)){
    if(!isUci(uci)||board.isGameOver())throw Error('Некорректная запись партии');
    const move=board.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});
    if(move.lan!==uci)throw Error('Некорректный ход');
    moves.push({san:move.san,lan:move.lan,color:move.color,before:move.before,after:move.after});
    snapshot();
  }
  return {positions,moves,total:game.moves.length};
}
const clamp=v=>Math.max(-1200,Math.min(1200,v));
export function moveQuality(move,before,after){
  if(!before||!after||!Number.isFinite(before.white)||!Number.isFinite(after.white))return null;
  const best=before.lines?.[0];
  const rawLoss=(clamp(before.white)-clamp(after.white))*(move.color==='w'?1:-1);
  const loss=best?.move===move.lan?0:Math.max(0,Math.round(rawLoss));
  const grade=best?.move===move.lan?'best':loss<50?'good':loss<100?'inaccuracy':loss<200?'mistake':'blunder';
  return {loss,grade,best,before:before.white,after:after.white,move};
}
export const GRADES={best:'Лучший',good:'Хороший',inaccuracy:'Неточность',mistake:'Ошибка',blunder:'Зевок'};
export function qualitySummary(results,color){
  const rows=results.filter(r=>r?.move.color===color);
  const counts=Object.fromEntries(Object.keys(GRADES).map(k=>[k,rows.filter(r=>r.grade===k).length]));
  return {total:rows.length,counts,good:counts.best+counts.good};
}
function normalizedLines(lines,fen){
  const board=new Chess(fen),legal=new Map(board.moves({verbose:true}).map(m=>[m.lan,m.san]));
  return (Array.isArray(lines)?lines:[]).filter(l=>l&&legal.has(l.move)&&Number.isFinite(l.white)).slice(0,2)
    .map(l=>({move:l.move,san:legal.get(l.move),white:l.white}));
}
export const allowed=canUse=>{try{return canUse()===true;}catch{return false;}};
export async function analyzeGame(prepared,{engine,canUse,onProgress=()=>{},signal,depth=ANALYSIS_DEPTH}){
  let cancelled=false;
  const cancel=()=>{cancelled=true;engine.stop();};
  const guard=()=>{if(cancelled||signal?.aborted||!allowed(canUse)){cancel();throw Error('Анализ остановлен');}};
  signal?.addEventListener('abort',cancel,{once:true});
  const watchdog=setInterval(()=>{if(signal?.aborted||!allowed(canUse))cancel();},100);
  const values=[];
  try{
    guard();
    for(const pos of prepared.positions){
      guard();
      let value;
      if(pos.terminal)value={white:pos.white,lines:[]};
      else{
        const lines=normalizedLines(await engine.search(pos.fen,depth,2),pos.fen);
        guard();
        if(!lines.length)throw Error('Движок не вернул допустимый вариант');
        value={white:lines[0].white,lines};
      }
      guard();values.push(value);
      onProgress(values.length,prepared.positions.length);
    }
    guard();
    const results=prepared.moves.map((m,i)=>moveQuality(m,values[i],values[i+1]));
    return {prepared,values,results};
  }finally{
    clearInterval(watchdog);signal?.removeEventListener('abort',cancel);engine.stop();
  }
}
function showScore(value){
  if(Math.abs(value)>=9000)return value>0?'Мат в пользу белых':'Мат в пользу чёрных';
  return (value>0?'+':'')+(value/100).toFixed(1);
}
function el(tag,cls,text){
  const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;
}
function button(text,action,cls='secondary'){
  const b=el('button',cls,text);b.type='button';b.onclick=action;return b;
}
function label(text,input){const n=el('label','academy-analysis-label',text);n.append(input);return n;}
function graph(result){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 640 200');svg.setAttribute('class','academy-analysis-graph');
  svg.setAttribute('aria-label','График оценки в пользу белых; положительные значения над средней линией');svg.setAttribute('role','img');
  function shape(tag,attrs){
    const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));svg.append(n);return n;
  }
  for(const y of [20,100,180])shape('line',{x1:12,x2:628,y1:y,y2:y,class:'aa-grid'});
  const scale=800,values=result.values;
  const points=values.map((v,i)=>[12+i*616/Math.max(1,values.length-1),100-Math.max(-scale,Math.min(scale,v.white))*80/scale]);
  shape('polyline',{points:points.map(p=>p.join(',')).join(' '),class:'aa-trend'});
  for(const r of result.results.filter(r=>r.grade==='blunder'||r.grade==='mistake')){
    const i=result.results.indexOf(r)+1,[cx,cy]=points[i];shape('circle',{cx,cy,r:3.6,class:'aa-mistake'});
  }
  return svg;
}
export function mount(container,ctx){
  const root=el('section','academy-analysis');
  const intro=el('div','academy-card academy-analysis-intro');
  intro.append(el('small','','GRANDMASTER / POST-GAME'),el('h3','','Умный разбор партии'),el('p','','Локальный Stockfish, глубина 10. Только завершённая партия или явно импортированная PGN для самостоятельного обучения. Оценки приблизительны: меняются при увеличении глубины и не являются рейтингом.'));
  const games=completedGames(ctx.history).slice(0,100);
  const form=el('div','academy-card academy-analysis-form');
  const select=el('select');
  for(const [i,g] of games.entries()){
    const name=g.players?.w?.name||'Белые',op=g.players?.b?.name||'Чёрные';
    const opt=el('option','',name+' — '+op+' · '+g.moves.length+' полуходов · '+g.outcome.reason);opt.value=String(i);select.append(opt);
  }
  select.disabled=!games.length;
  const imported=el('textarea');imported.rows=4;imported.maxLength=25000;imported.placeholder='Вставьте PGN для офлайн-разбора';
  const importBox=el('details','academy-analysis-import');importBox.append(el('summary','','Импортировать PGN'),label('Запись партии PGN',imported));
  let generation=0,controller=null,disposed=false,cached=null;
  const status=el('p','academy-analysis-status');status.setAttribute('role','status');
  const progress=el('progress');progress.hidden=true;progress.setAttribute('aria-label','Прогресс анализа');
  const output=el('div','academy-analysis-output');
  const start=button('Разобрать партию',()=>begin(false),'primary');
  start.disabled=!games.length;
  const importRun=button('Разобрать импортированный PGN',()=>begin(true),'secondary');
  importBox.append(importRun);
  const cancel=button('Остановить',()=>{generation++;controller?.abort();controller=null;setBusy(false);status.textContent='Разбор остановлен.';});
  cancel.disabled=true;
  const actions=el('div','academy-analysis-actions');actions.append(start,cancel);
  form.append(label(games.length?'Завершённые партии (последние 100)':'В архиве нет завершённых партий',select),actions,importBox,status,progress);
  root.append(intro,form,output);container.replaceChildren(root);
  function setBusy(b){select.disabled=b||!games.length;start.disabled=b||!games.length;importRun.disabled=b;imported.disabled=b;cancel.disabled=!b;progress.hidden=!b;}
  function permitted(){return !disposed&&root.isConnected&&allowed(ctx.canUse);}
  async function begin(isImport){
    if(controller||!permitted()){status.textContent='Сначала завершите активную партию.';return;}
    let prepared;
    try{prepared=prepareGame(isImport?importedGame(imported.value):games[Number(select.value)]);}
    catch(e){status.textContent=e.message||'Запись партии не читается.';return;}
    const ticket=++generation;controller=new AbortController();setBusy(true);cached=null;output.replaceChildren();
    progress.max=prepared.positions.length;progress.value=0;
    status.textContent='Анализ… '+(prepared.total>MAX_PLIES?'Первые '+MAX_PLIES+' из '+prepared.total+' полуходов.':'');
    try{
      const data=await analyzeGame(prepared,{engine:new Engine(),canUse:permitted,signal:controller.signal,onProgress:(done,total)=>{
        if(ticket!==generation)return;progress.value=done;status.textContent='Позиции: '+done+' / '+total;
      }});
      if(ticket!==generation||!permitted())return;
      cached=data;draw(data);ctx.recordLearning?.({module:'analysis',label:'Разбор партии',detail:'Разобрано '+data.results.length+' полуходов'});
      status.textContent='Готово: '+data.results.length+' из '+prepared.total+' полуходов.';
    }catch(error){
      if(ticket===generation&&!disposed)status.textContent=permitted()?error.message:'Разбор остановлен: активная партия.';
    }finally{
      if(ticket===generation&&!disposed){controller=null;setBusy(false);}
    }
  }
  function saveExercise(r){
    if(!permitted()||!cached||!r.best||r.best.move===r.move.lan)return;
    const raw=ctx.load('analysis-exercises',[]),items=Array.isArray(raw)?raw:[];
    if(items.some(x=>x?.fen===r.move.before&&Array.isArray(x.solution)&&x.solution[0]===r.best.move)){ctx.notify('Эта задача уже сохранена');return;}
    const exercise={id:'analysis-'+crypto.randomUUID(),fen:r.move.before,solution:[r.best.move],description:'Разбор партии: найдите более сильный ход вместо '+r.move.san+'.',
      source:'analysis',createdAt:new Date().toISOString(),played:r.move.lan,bestSan:r.best.san,loss:r.loss};
    if(ctx.save('analysis-exercises',[exercise,...items].slice(0,100))!==false)ctx.notify('Задача сохранена для тренировки');
  }
  function moveCard(r,i){
    const card=el('article','academy-card academy-analysis-move');
    card.append(el('strong','',(i+1)+'. '+(r.move.color==='w'?'Белые':'Чёрные')+' · '+r.move.san),
      el('span','academy-analysis-grade '+r.grade,GRADES[r.grade]),
      el('p','','Оценка белых: '+showScore(r.before)+' → '+showScore(r.after)),
      el('p','','Лучшие варианты движка: '+(cached.values[i].lines.map(l=>l.san+' ('+showScore(l.white)+')').join(', ')||'—')));
    const actions=el('div','academy-analysis-actions');
    actions.append(button('Позиция до хода',()=>{if(permitted())ctx.openPosition(r.move.before);}));
    if(r.best&&r.best.move!==r.move.lan&&(r.grade==='blunder'||r.grade==='mistake'))
      actions.append(button('Сохранить упражнение',()=>saveExercise(r)));
    card.append(actions);return card;
  }
  function draw(data){
    const summary=el('div','academy-card');
    summary.append(el('h3','','Оценка качества ходов'),el('p','','Условная классификация по разнице оценок глубины 10 (±12 пешек ограничение; мат — край шкалы). «Лучший» совпадает с первым вариантом движка. Это не точность в процентах и не измерение силы игрока.'));
    const grid=el('div','academy-analysis-quality');
    for(const color of ['w','b']){
      const q=qualitySummary(data.results,color),card=el('div','academy-analysis-side');
      card.append(el('h4','',color==='w'?'Белые':'Чёрные'),el('strong','',q.good+' из '+q.total+' хороших / лучших'));
      for(const [k,n] of Object.entries(q.counts))card.append(el('p','',GRADES[k]+': '+n));
      grid.append(card);
    }
    summary.append(grid);
    const chart=el('section','academy-card');chart.append(el('h3','','График оценки'),el('p','','+8 и выше — преимущество белых; −8 и ниже — чёрных. Матовые оценки ограничены графиком.'),graph(data));
    const top=el('section','academy-card');top.append(el('h3','','Ключевые ошибки'));
    const mistakes=data.results.map((r,i)=>({r,i})).filter(({r})=>['mistake','blunder'].includes(r.grade)).sort((a,b)=>b.r.loss-a.r.loss).slice(0,5);
    if(!mistakes.length)top.append(el('p','','На этой глубине крупных ошибок не найдено.'));
    for(const {r,i} of mistakes)top.append(moveCard(r,i));
    const detail=el('details','academy-card');detail.append(el('summary','','Все разобранные ходы ('+data.results.length+')'));
    for(const [i,r] of data.results.entries())detail.append(moveCard(r,i));
    output.replaceChildren(summary,chart,top,detail);
  }
  return ()=>{disposed=true;generation++;controller?.abort();controller=null;root.remove();};
}

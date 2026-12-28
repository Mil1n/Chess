import { Chess, SQUARES } from 'chess.js';
import { piece, names } from '../pieces.js';
if(typeof document!=='undefined') import('./endgames.css');

// Locally constructed exercises. No game history, remote engine or live board is accessed.
export const EXERCISES=Object.freeze([
  {id:'pin-c4',level:1,title:'Абсолютная связка',kind:'pin',fen:'6k1/5r2/8/8/8/8/8/5BK1 w - - 0 1',goal:'Свяжите чёрную ладью f7 с королём g8 одним ходом слона. После хода ладья не может законно сдвинуться.',tip:'Ищите диагональ, на которой ладья стоит между вашим слоном и королём.'},
  {id:'fork-f7',level:1,title:'Вилка с шахом',kind:'fork',fen:'3q3k/8/8/4N3/8/8/8/6K1 w - - 0 1',goal:'Дайте шах конём с одновременным нападением на ферзя d8. После законного ответа чёрных возьмите ферзя.',tip:'Конь атакует противоположные углы прямоугольника 2×3.'},
  {id:'pawn-a8',level:1,title:'Пешка на последней линии',kind:'pawn',fen:'7k/P7/2K5/8/8/8/8/8 w - - 0 1',goal:'Превратите белую пешку в ферзя, которого чёрные не могут сразу взять.',tip:'Пешка на седьмой горизонтали; выбирайте фигуру при превращении.'},
  {id:'mate-two-h7',level:2,title:'Мат в два · У края',kind:'mate',limit:2,fen:'8/7k/5K2/8/8/8/Q7/8 w - - 0 1',goal:'Поставьте мат не более чем за два белых хода при любом законном ответе чёрных.',tip:'Ферзь может перекрыть пути отхода; король контролирует соседние поля.'},
  {id:'mate-two-d1',level:2,title:'Мат в два · Нижняя линия',kind:'mate',limit:2,fen:'8/4Q3/8/8/1K6/8/8/3k4 w - - 0 1',goal:'Найдите форсированный мат в два белых хода. Не допускайте пата.',tip:'Иногда первый ход мата не даёт шаха, а ограничивает короля.'},
  {id:'mate-three-g1',level:3,title:'Мат в три · Угол',kind:'mate',limit:3,fen:'8/8/8/3Q4/8/4K3/8/6k1 w - - 0 1',goal:'Поставьте мат не более чем за три белых хода, учитывая все законные ответы.',tip:'Согласуйте ферзя и короля, чтобы последовательно отрезать поля.'},
]);
const coord=m=>({from:m.from,to:m.to,...(m.promotion?{promotion:m.promotion}:{})});
const sorted=(moves)=>[...moves].sort((a,b)=>Number(/[+#]$/.test(b.san))-Number(/[+#]$/.test(a.san))||a.san.localeCompare(b.san,'en'));
export const MAX_NODES=18000;
export class SearchLimit extends Error{}
function visit(c,depth,attack,budget,memo){
  if(--budget.left<0)throw new SearchLimit('Лимит перебора');
  if(c.isCheck()&&c.isCheckmate())return c.turn()!==attack;
  if(depth===0)return false;
  const key=`${c.fen().split(' ').slice(0,5).join(' ')}|${depth}|${attack}`;
  if(memo.has(key))return memo.get(key);
  const moves=sorted(c.moves({verbose:true}));
  if(!moves.length||c.isDraw()){memo.set(key,false);return false;}
  const our=c.turn()===attack;
  for(const m of moves){c.move(coord(m));let wins;try{wins=visit(c,depth-1,attack,budget,memo);}finally{c.undo();}if(wins===our){memo.set(key,our);return our;}}
  memo.set(key,!our);return !our;
}
export function proveMate(board,plies,attacker='w',maxNodes=MAX_NODES){
  if(!Number.isInteger(plies)||plies<0||plies>5||!['w','b'].includes(attacker)||!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>MAX_NODES)throw new RangeError('Некорректная глубина');
  return visit(board,plies,attacker,{left:maxNodes},new Map());
}
function mateCandidate(c,move,remaining,budget,memo){c.move(coord(move));try{return visit(c,remaining*2-2,'w',budget,memo);}finally{c.undo();}}
function isPin(c,m){c.move(coord(m));try{return m.piece==='b'&&c.get('f7')?.type==='r'&&c.get('f7')?.color==='b'&&c.isAttacked('f7','w')&&!c.isCheck()&&c.moves({square:'f7'}).length===0;}finally{c.undo();}}
function isFork(c,m,step){
  if(step)return m.piece==='n'&&m.captured==='q'&&m.to==='d8';
  c.move(coord(m));try{if(m.piece!=='n'||!c.isCheck())return false;const replies=c.moves({verbose:true});if(!replies.length)return false;return replies.every(reply=>{c.move(coord(reply));try{return c.moves({square:m.to,verbose:true}).some(next=>next.to==='d8'&&next.captured==='q');}finally{c.undo();}});}finally{c.undo();}
}
function isPawn(c,m){if(m.piece!=='p'||m.promotion!=='q')return false;c.move(coord(m));try{return c.moves({verbose:true}).every(r=>!(r.to===m.to&&r.captured==='q'));}finally{c.undo();}}
export function validSolution(board,exercise,move,step=0){
  // Re-fetch legality against the current board, no trusting supplied SAN/flags.
  const legal=board.moves({verbose:true}).find(m=>m.from===move.from&&m.to===move.to&&m.promotion===move.promotion);
  if(!legal||board.turn()!=='w')return false;
  if(exercise.kind==='mate'){const remaining=exercise.limit-step;if(remaining<=0)return false;return mateCandidate(board,legal,remaining,{left:MAX_NODES},new Map());}
  if(exercise.kind==='pin')return isPin(board,legal);
  if(exercise.kind==='fork')return isFork(board,legal,step);
  if(exercise.kind==='pawn')return isPawn(board,legal);
  return false;
}
export function solutionHint(board,exercise,step=0){
  if(board.turn()!=='w'||(exercise.kind==='mate'&&step>=exercise.limit))return null;
  const budget={left:MAX_NODES},memo=new Map();
  for(const move of sorted(board.moves({verbose:true}))){
    const ok=exercise.kind==='mate'?mateCandidate(board,move,exercise.limit-step,budget,memo):validSolution(board,exercise,move,step);
    if(ok)return move;
  }
  return null;
}
export function opponentReply(board,exercise,step){
  if(board.turn()!=='b')return null;
  const responses=[...board.moves({verbose:true})].sort((a,b)=>a.san.localeCompare(b.san,'en'));
  if(!responses.length)return null;
  // For a verified mating line choose a legal reply that prolongs mate, if proven.
  if(exercise.kind==='mate'&&exercise.limit-step>1){
    const budget={left:MAX_NODES},memo=new Map();
    try{for(const r of responses){board.move(coord(r));let quick;try{quick=visit(board,2*(exercise.limit-step-1)-1,'w',budget,memo);}finally{board.undo();}if(!quick)return r;}}catch(e){if(!(e instanceof SearchLimit))throw e;}
  }
  return responses[0];
}
export function normalizeEndgameProgress(raw){
  const result={};for(const e of EXERCISES){const r=raw?.[e.id];if(!r||typeof r!=='object')continue;const attempts=Number.isInteger(r.attempts)&&r.attempts>=0?Math.min(r.attempts,99999):0;const stars=Number.isInteger(r.stars)&&r.stars>=1&&r.stars<=3&&attempts>0?r.stars:0;if(attempts)result[e.id]={attempts,stars};}return result;
}
const el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;return n;};
const btn=(text,action,cls='')=>{const n=el('button',text,cls);n.type='button';n.onclick=action;return n;};
export function mount(container,ctx){
  let alive=true,game=null,exercise=EXERCISES[0],step=0,selected='',hintCount=0,wrong=0,finished=false,moving=false,pending=false,attemptStarted=false;
  let records={};try{records=normalizeEndgameProgress(ctx.load('endgames-v1',{}));}catch{/* optional */}
  const root=el('section','','academy-endgames');container.append(root);
  const status=el('p','','ae-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const list=el('div','','ae-list'),head=el('div','','ae-head'),goal=el('p'),board=el('div','','ae-board'),moves=el('p','','ae-moves'),promote=el('div','','ae-actions');board.setAttribute('role','group');board.setAttribute('aria-label','Учебная шахматная доска, белые снизу');
  const controls=el('div','','ae-actions'),total=el('small');
  const hintButton=btn('Подсказка',()=>hint()),restart=btn('С начала',()=>begin(exercise)),open=btn('Открыть исходную позицию в анализе',()=>{if(can())ctx.openPosition(exercise.fen);});controls.append(hintButton,restart,open);
  head.append(el('h3','Тактика и эндшпиль'),el('p','Шесть локальных упражнений от базовых приёмов до доказанного форсированного мата. Только учебная доска, не текущая партия.'),total);
  root.append(head,list,goal,board,promote,status,moves,controls);
  function can(){if(!alive)return false;if(!ctx.canUse()){status.textContent='Тренажёр недоступен во время активной партии.';return false;}return true;}
  function persist(){try{ctx.save('endgames-v1',records);}catch{/* usable in memory */}}
  function renderList(){total.textContent=`Решено ${EXERCISES.filter(e=>records[e.id]?.stars).length} из ${EXERCISES.length}`;list.replaceChildren();for(const item of EXERCISES){const b=btn(`${item.level===1?'I':item.level===2?'II':'III'} · ${item.title}${records[item.id]?.stars?' · '+'★'.repeat(records[item.id].stars):''}`,()=>begin(item),'ae-exercise');b.setAttribute('aria-pressed',String(item.id===exercise.id));list.append(b);}}
  function begin(next){if(!can()||moving)return;exercise=next;game=new Chess(next.fen);step=0;selected='';hintCount=0;wrong=0;finished=false;pending=false;attemptStarted=false;promote.replaceChildren();goal.textContent=next.goal;status.textContent='Ход белых. Выберите фигуру, затем поле.';renderList();draw();}
  function draw(){
    if(!game)return;const focus=document.activeElement?.dataset.aeSquare;
    board.replaceChildren();promote.replaceChildren();const targets=selected?game.moves({square:selected,verbose:true}):[];
    for(let i=0;i<64;i++){const sq=SQUARES[i],p=game.get(sq),b=btn('',()=>square(sq),`ae-square ${(i+Math.floor(i/8))%2?'ae-dark':'ae-light'}${selected===sq?' ae-selected':''}${targets.some(m=>m.to===sq)?' ae-target':''}`);b.dataset.aeSquare=sq;b.disabled=finished||moving||pending;b.setAttribute('aria-label',`${sq}: ${p?`${p.color==='w'?'белая фигура':'чёрная фигура'}, ${names[p.type]}`:'пусто'}`);if(p)b.innerHTML=piece(p);if(i%8===0)b.append(el('span',sq[1],'ae-rank'));if(i>=56)b.append(el('span',sq[0],'ae-file'));board.append(b);}
    if(focus)board.querySelector(`[data-ae-square="${focus}"]`)?.focus({preventScroll:true});
    moves.textContent=game.history().length?`Ходы: ${game.history().join(' ')}`:'Ходов пока нет.';hintButton.disabled=finished||moving||pending;restart.disabled=moving;open.disabled=moving;
  }
  function square(sq){if(!can()||finished||moving||pending||!game)return;const options=selected?game.moves({square:selected,verbose:true}).filter(m=>m.to===sq):[];if(options.length>1){pending=true;draw();status.textContent='Выберите фигуру превращения.';for(const m of options)promote.append(btn(names[m.promotion],()=>{pending=false;play(m);}));promote.append(btn('Отмена',()=>{pending=false;draw();}));return;}if(options.length===1){play(options[0]);return;}selected=game.get(sq)?.color==='w'&&selected!==sq?sq:'';draw();}
  let timer=0;
  function deferred(work){moving=true;status.textContent='Проверка вариантов…';draw();timer=setTimeout(()=>{timer=0;if(!can()){moving=false;draw();return;}try{work();}catch(e){status.textContent=e instanceof SearchLimit?'Перебор достиг лимита. Попробуйте подсказку или другой ход.':'Не удалось проверить позицию.';}finally{moving=false;draw();}},0);}
  function play(move){if(!can()||finished||moving||!game)return;if(!attemptStarted){attemptStarted=true;const prior=records[exercise.id]||{attempts:0,stars:0};records[exercise.id]={attempts:Math.min(99999,prior.attempts+1),stars:prior.stars};persist();}deferred(()=>{selected='';if(!validSolution(game,exercise,move,step)){wrong++;status.textContent='Ход законен, но цель не гарантирована. Позиция не изменена.';return;}game.move(coord(move));step++;
    if(exercise.kind==='pin'||(exercise.kind==='fork'&&step===2)||game.isCheckmate()){complete();return;}
    const reply=opponentReply(game,exercise,step);if(reply)game.move(coord(reply));
    if(exercise.kind==='pawn'){complete();return;}
    status.textContent=reply?`Чёрные ответили ${reply.san}. Ваш ход.`:'Нет ответа чёрных.';});}
  function complete(){if(finished)return;finished=true;const stars=wrong===0&&!hintCount?3:wrong<=1&&hintCount<=1?2:1,prior=records[exercise.id]||{attempts:0,stars:0};records[exercise.id]={attempts:Math.max(1,prior.attempts),stars:Math.max(prior.stars,stars)};persist();renderList();status.textContent=`Решено! ${'★'.repeat(stars)}${exercise.kind==='mate'?' · мат подтверждён правилами шахмат.':''}`;ctx.recordLearning?.({module:'endgames',label:'Задача решена',detail:exercise.title});}
  function hint(){if(!can()||finished||moving||pending||!game)return;hintCount++;if(hintCount===1){status.textContent=exercise.tip;return;}deferred(()=>{const move=solutionHint(game,exercise,step);if(!move){status.textContent='Подходящий ход не найден в пределах перебора.';return;}selected=move.from;status.textContent=`Подходящий ход: ${move.from} → ${move.to}${move.promotion?' · '+names[move.promotion]:''} (${move.san}).`;});}
  if(can())begin(exercise);else{renderList();hintButton.disabled=true;open.disabled=true;}
  return()=>{alive=false;if(timer)clearTimeout(timer);};
}

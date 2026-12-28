import { Chess, SQUARES } from 'chess.js';

const MAX_CARDS=400, MAX_STATE=800, KEY='coach-repetition';
const INTERVALS=[1,3,7,14,30,60];
const UCI=/^[a-h][1-8][a-h][1-8][qrbn]?$/;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const glyphs={w:{p:'♙',n:'♘',b:'♗',r:'♖',q:'♕',k:'♔'},b:{p:'♟',n:'♞',b:'♝',r:'♜',q:'♛',k:'♚'}};
const names={p:'пешка',n:'конь',b:'слон',r:'ладья',q:'ферзь',k:'король'};
const formatDay=d=>d.slice(8,10)+'.'+d.slice(5,7)+'.'+d.slice(0,4);
export function localDay(date=new Date()){
  return [String(date.getFullYear()).padStart(4,'0'),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
function dayDate(day){
  if(typeof day!=='string'||!DATE.test(day))return null;
  const d=new Date(day+'T12:00:00Z');
  return Number.isFinite(+d)&&d.toISOString().slice(0,10)===day?d:null;
}
export function shiftCoachDay(day,n){
  const d=dayDate(day);
  if(!d||!Number.isInteger(n))throw new Error('Некорректная дата');
  d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
function legalMove(board,value){
  let move=value;
  if(typeof value==='string'){
    if(value.length>32)return null;
    const input=value.trim();
    if(UCI.test(input.toLowerCase())){
      const u=input.toLowerCase();
      move={from:u.slice(0,2),to:u.slice(2,4),...(u.length===5?{promotion:u.slice(4)}:{})};
    }else if(!/^[a-hKQRBNO0x1-8=+#-]{1,16}$/.test(input))return null;
    else move=input.replaceAll('0','O');
  }else if(value&&typeof value==='object'){
    const {from,to,promotion}=value;
    if(typeof from!=='string'||typeof to!=='string'||!UCI.test(from+to+(promotion||'')))return null;
    move={from,to,...(promotion?{promotion}:{})};
  }else return null;
  try{return board.move(move,{strict:true});}catch{return null;}
}
const uci=m=>m.from+m.to+(m.promotion||'');
function safeCard(item,source){
  if(!item||typeof item!=='object'||typeof item.fen!=='string'||item.fen.length>220)return null;
  try{
    const board=new Chess(item.fen);
    if(board.isGameOver())return null;
    const fen=board.fen(),side=board.turn();
    const saved=Array.isArray(item.solution)&&item.solution.length===1?item.solution[0]:item.solution;
    if(Array.isArray(saved))return null;
    const solution=legalMove(board,saved);
    if(!solution)return null;
    const move=uci(solution),key='v1:'+fen.split(' ').slice(0,4).join(' ')+':'+move;
    const raw=source==='mistake'?(item.label||'Ошибка из партии'):(item.description||item.label||'Упражнение из анализа');
    const label=typeof raw==='string'?raw.slice(0,180):'Упражнение из анализа';
    return {key,fen,solution:move,san:solution.san,side,label,source};
  }catch{return null;}
}
export function collectCoachCards(progress,exercises){
  const cards=[],seen=new Set();
  for(const [items,source] of [[progress?.mistakes,'mistake'],[exercises,'analysis']]){
    if(!Array.isArray(items))continue;
    for(const item of items.slice(0,MAX_STATE)){
      const card=safeCard(item,source);
      if(!card||seen.has(card.key))continue;
      cards.push(card);seen.add(card.key);
      if(cards.length>=MAX_CARDS)return cards;
    }
  }
  return cards;
}

function validKey(key){
  return typeof key==='string'&&key.startsWith('v1:')&&key.length<=220&&!/[\p{Cc}\p{Cs}]/u.test(key);
}
export function normalizeCoachState(raw){
  const entries=[],seen=new Set();
  if(!Array.isArray(raw?.entries))return {version:1,entries};
  for(const e of raw.entries.slice(0,MAX_STATE)){
    if(!e||!validKey(e.key)||seen.has(e.key)||!dayDate(e.due)||!dayDate(e.lastDate)||
      !Number.isInteger(e.stage)||e.stage<0||e.stage>INTERVALS.length||
      !Number.isInteger(e.attempts)||e.attempts<1||e.attempts>99999||
      typeof e.correct!=='boolean'||e.due<e.lastDate)continue;
    entries.push({key:e.key,due:e.due,lastDate:e.lastDate,stage:e.stage,attempts:e.attempts,correct:e.correct});seen.add(e.key);
  }
  return {version:1,entries};
}
export function recordAttempt(state,key,correct,today=localDay()){
  if(!validKey(key)||typeof correct!=='boolean'||!dayDate(today))throw new Error('Некорректная попытка');
  const normalized=normalizeCoachState(state),old=normalized.entries.find(e=>e.key===key);
  // Replaying an already-scheduled future card cannot repeatedly advance it.
  if(correct&&old?.correct&&old.due>today)return normalized;
  const stage=correct?Math.min(INTERVALS.length,(old?.stage||0)+1):0;
  const entry={key,stage,attempts:Math.min(99999,(old?.attempts||0)+1),correct,lastDate:today,
    due:correct?shiftCoachDay(today,INTERVALS[stage-1]):today};
  const entries=[entry,...normalized.entries.filter(e=>e.key!==key)].slice(0,MAX_STATE);
  return {version:1,entries};
}
export function dueCards(cards,state,today=localDay()){
  const map=new Map(normalizeCoachState(state).entries.map(e=>[e.key,e]));
  return cards.filter(c=>!map.has(c.key)||map.get(c.key).due<=today).sort((a,b)=>
    (map.get(a.key)?.due||today).localeCompare(map.get(b.key)?.due||today));
}
export function verifyCoachMove(card,input){
  const valid=safeCard({fen:card?.fen,solution:card?.solution},'analysis');
  if(!valid)return {status:'invalid'};
  const board=new Chess(valid.fen),move=legalMove(board,input);
  if(!move)return {status:'illegal'};
  return {status:uci(move)===valid.solution?'correct':'different',san:move.san,uci:uci(move),after:board.fen()};
}
export function weeklyPlan(cards,state,history,today=localDay()){
  const due=dueCards(cards,state,today).length,start=shiftCoachDay(today,-6);
  const recent=Array.isArray(history)?history.slice(0,500).filter(g=>{
    if(!g?.outcome||!['string','number'].includes(typeof g.finished))return false;
    const d=new Date(g.finished);if(!Number.isFinite(+d))return false;
    const day=localDay(d);return day>=start&&day<=today;
  }).length:0;
  const daily=Math.min(5,due||cards.length);
  const plan=[
    [daily?('Повторите до '+daily+' упражнений из своих партий.'):'Решите 3 простые задачи в разделе «Задачи».',10],
    [recent?'Откройте одну завершённую партию и разберите 2 ключевых момента.':'Сыграйте одну спокойную тренировочную партию и после неё найдите 2 важных момента.',15],
    ['Выберите урок академии по тактике. Объясните, почему ход работает.',10],
    ['Повторите упражнения, срок которых наступил, если они есть. Без них — 3 задачи на мат в один ход.',10],
    ['Сыграйте тренировочную партию без подсказок. Перед ходом проверьте шахи, взятия и угрозы.',20],
    ['Разберите одну позицию из собственной партии. Запишите один вывод.',15],
    ['Проверьте очередь повторения и выберите одну цель на следующую неделю.',10],
  ];
  return {recentGames:recent,dueCount:due,days:plan.map(([task,minutes],i)=>({date:shiftCoachDay(today,i),task,minutes}))};
}
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
function button(text,handler,cls='secondary'){const b=el('button',cls,text);b.type='button';b.onclick=handler;return b;}
export function mount(container,ctx){
  let state=normalizeCoachState(ctx.load(KEY,{version:1,entries:[]})),
      cards=collectCoachCards(ctx.progress,ctx.load('analysis-exercises',[])),
      active=null,selected=null,position=null,answered=false,disposed=false;
  const root=el('section','academy-coach'),heading=el('h3','','Личный тренер');
  const note=el('p','coach-note','Повторения по вашим ошибкам и сохранённым упражнениям анализа. Мы сверяем ход с сохранённым вариантом, а не утверждаем, что остальные легальные ходы плохие.');
  const guard=el('p','coach-status'),main=el('div','coach-main');
  root.append(heading,note,guard,main);container.replaceChildren(root);
  function allowed(){
    if(disposed||!ctx.canUse()){
      main.hidden=true;guard.textContent='Тренер недоступен во время активной партии.';
      if(active){active=null;position=null;main.replaceChildren();}
      return false;
    }
    guard.textContent='';main.hidden=false;return true;
  }
  function persist(key,correct){
    state=recordAttempt(state,key,correct,localDay());ctx.save(KEY,state);
  }
  function showQueue(){
    if(!allowed())return;
    active=null;position=null;selected=null;answered=false;
    main.replaceChildren();
    const today=localDay(),due=dueCards(cards,state,today),map=new Map(state.entries.map(e=>[e.key,e]));
    const header=el('div','coach-summary');
    header.append(el('strong','',due.length+' к повторению сегодня'),el('small','',cards.length+' сохранённых упражнений · '+cards.filter(c=>map.get(c.key)?.correct).length+' с успешной попыткой'));
    main.append(header);
    if(due.length)main.append(button('Начать повторение',()=>showCard(due[0]),'primary'));
    else main.append(el('p','coach-note',cards.length?'Очередь на сегодня пуста. Можно повторить любое упражнение, без ускорения графика.':'Разберите завершённую партию или сохраните упражнение из анализа — тренер добавит его в очередь автоматически.'));
    const list=el('div','coach-queue');
    let offset=0;
    const sorted=[...due,...cards.filter(c=>!due.includes(c))];
    function drawList(){
      list.replaceChildren();
      for(const c of sorted.slice(offset,offset+12)){
        const row=el('article','coach-row'),entry=map.get(c.key);
        const info=el('div','coach-row-info');
        info.append(el('strong','',c.label),el('small','',(c.source==='mistake'?'Мои ошибки':'Анализ')+' · '+(!entry||entry.due<=today?'К повторению':formatDay(entry.due))));
        row.append(info,button('Решить',()=>showCard(c)));list.append(row);
      }
      if(sorted.length>12){
        const nav=el('div','coach-actions'),prev=button('Назад',()=>{offset-=12;drawList();}),next=button('Далее',()=>{offset+=12;drawList();});
        prev.disabled=!offset;next.disabled=offset+12>=sorted.length;nav.append(prev,el('small','',(offset+1)+'–'+Math.min(sorted.length,offset+12)+' / '+sorted.length),next);list.append(nav);
      }
    }
    drawList();main.append(list);
    const plan=weeklyPlan(cards,state,ctx.history,today),week=el('section','coach-plan');
    week.append(el('h3','','План на 7 дней'),el('p','coach-note','За последние 7 дней завершённых партий в вашей истории: '+plan.recentGames+'. Необязательный план для комфортного темпа.'));
    for(const day of plan.days){
      const row=el('article','coach-day');
      row.append(el('strong','',formatDay(day.date)+' · '+day.minutes+' мин'),el('p','',day.task));week.append(row);
    }
    main.append(week);
  }
  function showCard(card){
    if(!allowed())return;
    active=card;position=new Chess(card.fen);selected=null;answered=false;
    main.replaceChildren();
    const header=el('div','coach-actions');
    header.append(button('← К очереди',showQueue),el('strong','',card.label));main.append(header);
    const turn=el('p','coach-note',(card.side==='w'?'Ход белых':'Ход чёрных')+' · найдите сохранённый ход');
    const board=el('div','coach-board');board.setAttribute('role','group');board.setAttribute('aria-label','Шахматная доска упражнения');
    const status=el('p','coach-feedback');status.setAttribute('role','status');
    const form=el('form','coach-input'),input=el('input');input.placeholder='Например e2e4 или Nf3';input.maxLength=32;input.required=true;input.setAttribute('aria-label','Ваш ход (SAN или UCI)');
    const submit=el('button','primary','Проверить');submit.type='submit';form.append(input,submit);
    const promotion=el('div','coach-actions');promotion.hidden=true;
    const actions=el('div','coach-actions');
    const hint=button('Показать ход',()=>{
      if(!allowed()||answered)return;
      persist(card.key,false);answered=true;position=new Chess(card.fen);position.move({from:card.solution.slice(0,2),to:card.solution.slice(2,4),...(card.solution.length===5?{promotion:card.solution[4]}:{})});
      status.textContent='Сохранённый ход: '+card.san+'. Повторите ещё раз сегодня.';finish();
    });
    const retry=button('Повторить',()=>showCard(card));retry.hidden=true;
    const open=button('Открыть позицию',()=>{if(allowed())ctx.openPosition(card.fen);});open.hidden=true;
    const next=button('Следующая задача',()=>{
      if(!allowed())return;
      const due=dueCards(cards,state,localDay()).find(c=>c.key!==card.key);if(due)showCard(due);else showQueue();
    });next.hidden=true;
    actions.append(hint,retry,next,open);
    main.append(turn,board,promotion,form,status,actions);
    function finish(){selected=null;promotion.hidden=true;input.disabled=submit.disabled=hint.disabled=true;retry.hidden=next.hidden=open.hidden=false;drawBoard();}
    function attempt(value){
      if(!allowed()||answered)return;
      const result=verifyCoachMove(card,value);
      if(result.status==='illegal'||result.status==='invalid'){status.textContent='Этот ход недопустим. Проверьте правила и запись.';return;}
      if(result.status==='different'){
        persist(card.key,false);selected=null;promotion.hidden=true;status.textContent='Это легальный ход, но не сохранённый вариант. Попробуйте ещё раз.';drawBoard();return;
      }
      persist(card.key,true);answered=true;position=new Chess(result.after);
      ctx.recordLearning?.({module:'coach',label:'Упражнение решено',detail:'Интервальное повторение'});
      const due=state.entries.find(e=>e.key===card.key)?.due;
      status.textContent='Верно! '+result.san+'. Следующее повторение: '+formatDay(due)+'.';finish();
    }
    function clickSquare(sq){
      if(!allowed()||answered)return;
      promotion.hidden=true;
      if(selected){
        const moves=position.moves({square:selected,verbose:true}).filter(m=>m.to===sq);
        if(moves.length===1)return attempt(uci(moves[0]));
        if(moves.length>1){
          promotion.replaceChildren(el('small','','Выберите превращение:'));
          for(const m of moves)promotion.append(button(names[m.promotion],()=>attempt(uci(m))));
          promotion.hidden=false;return;
        }
      }
      selected=position.get(sq)?.color===position.turn()&&selected!==sq?sq:null;drawBoard(sq);
    }
    function drawBoard(focus){
      const squares=card.side==='w'?SQUARES:[...SQUARES].reverse();
      const targets=new Set(selected?position.moves({square:selected,verbose:true}).map(m=>m.to):[]);
      board.replaceChildren();
      for(const [i,sq] of squares.entries()){
        const p=position.get(sq),b=button(p?glyphs[p.color][p.type]:'',()=>clickSquare(sq),'coach-square '+((i+Math.floor(i/8))%2?'coach-dark':'coach-light'));
        b.dataset.coachSquare=sq;
        b.setAttribute('aria-label',sq+' '+(p?(p.color==='w'?'белые, ':'чёрные, ')+names[p.type]:'пусто'));
        b.setAttribute('aria-pressed',String(selected===sq));b.disabled=answered;
        if(targets.has(sq))b.classList.add('coach-target');
        const coordinate=el('small','coach-coordinate',sq);b.append(coordinate);board.append(b);
      }
      if(focus)board.querySelector('[data-coach-square="'+focus+'"]')?.focus({preventScroll:true});
    }
    board.onkeydown=e=>{
      const delta={ArrowUp:-8,ArrowDown:8,ArrowLeft:-1,ArrowRight:1}[e.key];if(!delta)return;
      e.preventDefault();const children=[...board.children];children[children.indexOf(e.target)+delta]?.focus();
    };
    form.onsubmit=e=>{e.preventDefault();e.stopPropagation();attempt(input.value);};
    drawBoard();
  }
  showQueue();
  const timer=setInterval(()=>{
    if(!ctx.canUse()){allowed();return;}
    if(main.hidden){showQueue();}
  },500);
  return ()=>{disposed=true;clearInterval(timer);root.remove();};
}

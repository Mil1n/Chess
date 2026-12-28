import { Chess, DEFAULT_POSITION } from 'chess.js';

export const MAX_LINES=20,MAX_PLIES=60,MAX_PGN=5000;
const SIDE=['w','b'];
const definitions=[
 ['italian','w','Итальянская партия','e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3'],
 ['ruy-lopez','w','Испанская партия','e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'],
 ['queens-gambit','w','Ферзевый гамбит','d4 d5 c4 e6 Nc3 Nf6 Bg5'],
 ['london','w','Лондонская система','d4 d5 Nf3 Nf6 Bf4 e6 e3'],
 ['caro-kann','b','Защита Каро — Канн','e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6'],
 ['sicilian','b','Сицилианская защита · Найдорф','e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'],
 ['french','b','Французская защита','e4 e6 d4 d5 Nc3 Nf6'],
 ['kings-indian','b','Староиндийская защита','d4 Nf6 c4 g6 Nc3 Bg7 e4 d6'],
];
function verifiedMoves(moves){
 if(!Array.isArray(moves)||!moves.length||moves.length>MAX_PLIES)throw Error('Нужно от 1 до 60 полуходов.');
 const chess=new Chess();
 return moves.map(move=>{
  if(typeof move!=='string'||!move||move.length>16)throw Error('Некорректный ход.');
  try{return chess.move(move,{strict:true}).san;}catch{throw Error('Недопустимый ход: '+move);}
 });
}
export function parseLine(text,side){
 if(!SIDE.includes(side)||typeof text!=='string'||!text.trim()||text.length>MAX_PGN)throw Error('Введите SAN или PGN до 5000 символов.');
 const chess=new Chess();
 try{chess.loadPgn(text.trim(),{strict:false});}catch{throw Error('Не удалось разобрать SAN/PGN. Проверьте легальность ходов.');}
 const history=chess.history({verbose:true});
 if(!history.length||history.length>MAX_PLIES||history[0].before!==DEFAULT_POSITION)throw Error('Нужны 1–60 полуходов из начальной позиции.');
 if(side==='b'&&history.length<2)throw Error('Добавьте хотя бы один ход чёрных.');
 return verifiedMoves(history.map(move=>move.san));
}
export const BUILT_INS=Object.freeze(definitions.map(([id,side,name,san])=>Object.freeze({id,side,name,moves:Object.freeze(verifiedMoves(san.split(' '))),builtin:true})));
const builtInIds=new Set(BUILT_INS.map(x=>x.id));
function nameOf(value){
 const name=typeof value==='string'?value.trim():'';
 if(!name||name.length>60)throw Error('Название от 1 до 60 символов.');
 return name;
}
export function normalize(raw){
 const lines=[],seen=new Set(builtInIds);
 if(raw?.version===1&&Array.isArray(raw.lines)){
  for(const entry of raw.lines.slice(0,MAX_LINES)){
   try{
    if(!entry||typeof entry.id!=='string'||! /^(?:[A-Za-z0-9_-]{1,64})$/.test(entry.id)||seen.has(entry.id)||!SIDE.includes(entry.side))continue;
    const moves=verifiedMoves(entry.moves);
    if(entry.side==='b'&&moves.length<2)continue;
    lines.push({id:entry.id,name:nameOf(entry.name),side:entry.side,moves,builtin:false});seen.add(entry.id);
   }catch{/* skip invalid local data */}
  }
 }
 const stats=Object.create(null);
 for(const id of seen){
  const item=raw?.version===1&&raw.stats&&Object.hasOwn(raw.stats,id)?raw.stats[id]:null;
  const count=key=>Number.isSafeInteger(item?.[key])?Math.max(0,Math.min(1000000,item[key])):0;
  const attempts=count('attempts'),complete=Math.min(attempts,count('complete')),mistakes=count('mistakes');
  stats[id]={attempts,complete,mistakes};
 }
 return {version:1,lines,stats};
}
export function createTree(lines){
 const root={san:'',fen:DEFAULT_POSITION,path:[],lines:[],children:[]};
 for(const line of lines){
  const board=new Chess();let node=root;
  for(const san of line.moves){
   const move=board.move(san,{strict:true});let child=node.children.find(x=>x.san===move.san);
   if(!child){
    child={san:move.san,fen:board.fen(),path:[...node.path,move.san],lines:[],children:[]};node.children.push(child);
   }
   child.lines.push(line.name);node=child;
  }
 }
 return root;
}
export function createPractice(line){
 const board=new Chess(),moves=verifiedMoves(line.moves);let index=0,errors=0;
 if(!SIDE.includes(line.side)||line.side==='b'&&moves.length<2)throw Error('Недопустимая линия.');
 function replies(){
  const played=[];
  while(index<moves.length&&board.turn()!==line.side){
   played.push(board.move(moves[index],{strict:true}).san);index++;
  }
  return played;
 }
 const opening=replies();
 function turn(input){
  if(index>=moves.length)return {kind:'finished',replies:[]};
  let move;
  try{const copy=new Chess(board.fen());move=copy.move(input,typeof input==='string'?{strict:true}:{})}
  catch{return {kind:'illegal',replies:[]};}
  if(move.san!==moves[index]){
   errors++;return {kind:'wrong',replies:[]};
  }
  board.move(moves[index],{strict:true});index++;
  const response=replies();
  return {kind:index===moves.length?'complete':'correct',san:move.san,replies:response};
 }
 return {board,turn,opening,get index(){return index},get length(){return moves.length},get done(){return index===moves.length},get errors(){return errors}};
}

const glyph={w:{k:'♔',q:'♕',r:'♖',b:'♗',n:'♘',p:'♙'},b:{k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'}};
const pieceName={k:'король',q:'ферзь',r:'ладья',b:'слон',n:'конь',p:'пешка'};
const sideName=side=>side==='w'?'Белые':'Чёрные';
function moveList(moves){return moves.map((san,i)=>(i%2===0?Math.floor(i/2+1)+'. ':'')+san).join(' ');}
export function mount(container,ctx){
 let state=normalize(ctx.load('repertoire',null)),side='w',selected=BUILT_INS[0].id,previewPath=[],previewFen=DEFAULT_POSITION,practice=null,sourceSquare='',destroyed=false,flash='';
 const all=()=>[...BUILT_INS,...state.lines];
 const current=()=>all().find(line=>line.id===selected)||null;
 function el(tag,cls='',text=''){const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node;}
 function button(text,action,cls='rep-btn'){const b=el('button',cls,text);b.type='button';b.onclick=()=>{if(!guard())return;action();};return b;}
 function persist(){try{return ctx.save('repertoire',state)!==false;}catch{ctx.notify('Не удалось сохранить локальный репертуар.');return false;}}
 function bump(id,key){const stats=state.stats[id];if(stats)stats[key]=Math.min(1000000,stats[key]+1);persist();}
 function guard(){
  if(destroyed)return false;
  if(ctx.canUse())return true;
  practice=null;container.replaceChildren(el('p','rep-note','Репертуар и подсказки недоступны во время активной партии.'));
  return false;
 }
 function choose(line){
  selected=line.id;previewPath=[...line.moves];const b=new Chess();for(const m of previewPath)b.move(m,{strict:true});previewFen=b.fen();flash='';practice=null;render();
 }
 function boardView(chess,orientation,interactive=false){
  const grid=el('div','rep-board');grid.setAttribute('role','group');grid.setAttribute('aria-label','Позиция на шахматной доске');
  const files=orientation==='w'?'abcdefgh':'hgfedcba';
  const ranks=orientation==='w'?'87654321':'12345678';
  for(let row=0;row<8;row++)for(let col=0;col<8;col++){
   const square=files[col]+ranks[row],piece=chess.get(square),node=interactive?el('button'):el('div');
   node.className='rep-square '+((row+col)%2?'rep-dark':'rep-light')+(sourceSquare===square&&interactive?' rep-selected':'');
   node.textContent=piece?glyph[piece.color][piece.type]:'';
   node.setAttribute('aria-label',square+(piece?' · '+sideName(piece.color)+' '+pieceName[piece.type]:' · пустая клетка'));
   if(interactive){
    node.type='button';
    node.onclick=()=>{
     if(!guard()||!practice||practice.runner.done)return;
     const picked=practice.runner.board.get(square);
     if(!sourceSquare||picked?.color===practice.line.side){
      sourceSquare=picked?.color===practice.line.side?square:'';render();return;
     }
     const from=sourceSquare;sourceSquare='';
     const legal=practice.runner.board.moves({square:from,verbose:true}).filter(m=>m.to===square);
     if(legal.length>1){flash='Для превращения введите SAN, например e8=Q.';render();return;}
     apply({from,to:square});
    };
   }
   if((row===7||col===0)){
    const label=el('small','rep-coordinate',(col===0?ranks[row]:'')+(row===7?files[col]:''));label.setAttribute('aria-hidden','true');node.append(label);
   }
   grid.append(node);
  }
  return grid;
 }
 function apply(input){
  if(!guard()||!practice||practice.runner.done)return;
  const result=practice.runner.turn(input);sourceSquare='';
  if(result.kind==='illegal')flash='Ход нелегален в этой позиции или неверная SAN.';
  else if(result.kind==='wrong'){
   flash='Ход легален, но не соответствует выбранной линии. Попробуйте вспомнить другой.';bump(practice.line.id,'mistakes');
  }else if(result.kind==='complete'){
   flash='Линия завершена! Ошибки: '+practice.runner.errors+'.';bump(practice.line.id,'complete');
   ctx.recordLearning?.({module:'repertoire',label:'Линия повторена',detail:'Полуходы: '+practice.runner.length+' · отклонения: '+practice.runner.errors});
  }else flash='Верно: '+result.san+(result.replies.length?' · Ответ: '+result.replies.join(', '):'');
  render();
 }
 function showPractice(line){
  bump(line.id,'attempts');practice={line,runner:createPractice(line)};sourceSquare='';
  flash=practice.runner.opening.length?'Ответ соперника: '+practice.runner.opening.join(', '):'Вспомните первый ход.';
  render();
 }
 function renderPractice(root){
  const p=practice, runner=p.runner, card=el('section','rep-card');
  card.append(el('h3','','Практика · '+p.line.name),el('p','rep-note',sideName(p.line.side)+' · полуход '+runner.index+'/'+runner.length+' · ошибок '+runner.errors));
  card.append(boardView(runner.board,p.line.side,!runner.done));
  const status=el('p','rep-status',flash);status.setAttribute('role','status');card.append(status);
  if(!runner.done){
   const form=el('form','rep-form'),input=el('input');input.placeholder='SAN, например Nf3';input.maxLength=16;input.required=true;input.setAttribute('aria-label','Введите следующий ход');
   const submit=el('button','rep-primary','Проверить ход');submit.type='submit';form.append(input,submit);
   form.onsubmit=event=>{event.preventDefault();apply(input.value.trim());};card.append(form,el('small','rep-note','Введите SAN или нажмите фигуру и клетку назначения. Соперник отвечает автоматически по выбранной линии.'));
  }
  const actions=el('div','rep-actions');
  actions.append(button('Начать заново',()=>showPractice(p.line)),button('Выйти из практики',()=>{practice=null;sourceSquare='';flash='';render();}));
  card.append(actions);root.append(card);
 }
 function branch(node,depth=0){
  const list=el('ul','rep-branch');
  for(const child of node.children){
   const item=el('li');
   const move=button((depth%2===0?Math.floor(depth/2+1)+'. ':Math.floor(depth/2+1)+'… ')+child.san,()=>{previewFen=child.fen;previewPath=child.path;flash='';render();},'rep-node');
   move.setAttribute('aria-pressed',String(previewPath.join(' ')===child.path.join(' ')));
   move.title=child.lines.join(' · ');item.append(move);
   if(child.children.length)item.append(branch(child,depth+1));list.append(item);
  }
  return list;
 }
 function render(){
  if(!guard())return;
  container.replaceChildren();const root=el('section','rep-root');
  root.append(el('h2','','Дебютный репертуар'),el('p','rep-note','Короткие учебные линии из начальной позиции. Это варианты для запоминания, не исчерпывающая теория и не оценка лучшего хода. Все ходы проверяются chess.js.'));
  if(practice){renderPractice(root);container.append(root);return;}
  const sideBar=el('div','rep-actions');
  for(const value of SIDE){const b=button(sideName(value),()=>{side=value;choose(all().find(x=>x.side===side));});b.setAttribute('aria-pressed',String(side===value));sideBar.append(b);}
  root.append(sideBar);
  const lines=all().filter(x=>x.side===side),line=current(),layout=el('div','rep-layout'),library=el('section','rep-card'),position=el('section','rep-card');
  library.append(el('h3','','Линии · '+lines.length));
  for(const item of lines){
   const stats=state.stats[item.id]||{attempts:0,complete:0,mistakes:0};
   const choice=button('',()=>choose(item),'rep-choice');choice.setAttribute('aria-pressed',String(selected===item.id));choice.append(el('strong','',item.name),el('small','rep-note',(item.builtin?'Учебная':'Своя')+' · '+item.moves.length+' полуходов · '+stats.complete+'/'+stats.attempts+' завершено · ошибок '+stats.mistakes));library.append(choice);
  }
  if(line){
   const actions=el('div','rep-actions');actions.append(button('Запомнить линию',()=>showPractice(line),'rep-primary'));
   if(!line.builtin)actions.append(button('Удалить свою линию',()=>{if(!window.confirm('Удалить линию и её собственную статистику?'))return;state.lines=state.lines.filter(x=>x.id!==line.id);delete state.stats[line.id];persist();choose(all().find(x=>x.side===side));}));
   library.append(actions);
  }
  const form=el('form','rep-add');form.append(el('h3','','Своя линия SAN / PGN'));
  const name=el('input');name.required=true;name.maxLength=60;name.placeholder='Название';name.setAttribute('aria-label','Название линии');
  const text=el('textarea');text.required=true;text.maxLength=MAX_PGN;text.placeholder='1. e4 e5 2. Nf3 Nc6';text.setAttribute('aria-label','Ходы SAN или PGN');text.rows=4;
  const add=el('button','rep-primary','Добавить для '+(side==='w'?'белых':'чёрных'));add.type='submit';add.disabled=state.lines.length>=MAX_LINES;
  form.append(name,text,el('small','rep-note','До 20 собственных линий, только главная ветка PGN, 1–60 полуходов.'),add);
  form.onsubmit=event=>{
   event.preventDefault();if(!guard()||state.lines.length>=MAX_LINES)return;
   try{const next={id:crypto.randomUUID(),side,name:nameOf(name.value),moves:parseLine(text.value,side),builtin:false};state.lines.push(next);state.stats[next.id]={attempts:0,complete:0,mistakes:0};persist();choose(next);}
   catch(error){ctx.notify(error.message);}
  };library.append(form);
  position.append(el('h3','','Позиция'),boardView(new Chess(previewFen),side),el('p','rep-note',previewPath.length?moveList(previewPath):'Начальная позиция'));
  const previewActions=el('div','rep-actions');
  previewActions.append(button('Начало',()=>{previewPath=[];previewFen=DEFAULT_POSITION;render();}),button('Открыть на доске',()=>ctx.openPosition(previewFen)));
  position.append(previewActions,el('h3','','Дерево вариантов'),el('small','rep-note','Выберите ход в общей ветке для просмотра позиции.'));
  // Limit visible expansion depth on large trees by nested scroll, not by dropping lines.
  const treeWrap=el('div','rep-tree');treeWrap.append(branch(createTree(lines)));position.append(treeWrap);
  layout.append(library,position);root.append(layout);container.append(root);
 }
 if(ctx.canUse())choose(current());else render();
 return ()=>{destroyed=true;practice=null;container.replaceChildren();};
}

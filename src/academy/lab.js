import { Chess, DEFAULT_POSITION, SQUARES, validateFen } from 'chess.js';
import { piece, names } from '../pieces.js';

const MAX_NODES=200, MAX_STUDIES=12, MAX_TEXT=2000, KEY='study-lab-v1';
const colors=['green','blue','gold'];
const square=s=>typeof s==='string' && /^[a-h][1-8]$/.test(s);
const str=(v,max)=>typeof v==='string' && v.length<=max;
export function legalFen(fen){
  if(!str(fen,160)||fen.trim().split(/\s+/).length!==6||!validateFen(fen.trim()).ok) throw Error('Некорректный FEN');
  const chess=new Chess(fen.trim());
  const board=chess.board().flat().filter(Boolean);
  for(const color of ['w','b']){
    const own=board.filter(p=>p.color===color);
    if(own.length>16||own.filter(p=>p.type==='p').length>8) throw Error('Слишком много фигур');
  }
  const other=chess.turn()==='w'?'b':'w';
  const king=board.find(p=>p.type==='k'&&p.color===other);
  if(!king||chess.isAttacked(king.square,chess.turn())) throw Error('Король стороны, которая уже сделала ход, находится под шахом');
  const rights=fen.trim().split(/\s+/)[2];
  for(const [letter,ks,rs,c] of [['K','e1','h1','w'],['Q','e1','a1','w'],['k','e8','h8','b'],['q','e8','a8','b']]){
    if(rights.includes(letter)&&!(chess.get(ks)?.type==='k'&&chess.get(ks)?.color===c&&chess.get(rs)?.type==='r'&&chess.get(rs)?.color===c)) throw Error('Некорректные права рокировки');
  }
  return chess.fen();
}
export function createStudy(fen=DEFAULT_POSITION,title='Новый этюд'){
  return {version:1,title: String(title).slice(0,120),nodes:[{parent:null,san:null,fen:legalFen(fen),note:'',marks:[],arrows:[]}],current:0};
}
export function playNode(study,parent,san){
  if(!Number.isInteger(parent)||!study.nodes[parent]) throw Error('Нет позиции');
  const chess=new Chess(study.nodes[parent].fen);
  const move=chess.move(san,{strict:true});
  const found=study.nodes.findIndex(n=>n.parent===parent&&n.san===move.san);
  if(found>=0)return {...study,current:found};
  if(study.nodes.length>=MAX_NODES)throw Error('Лимит 200 позиций');
  return {...study,nodes:[...study.nodes,{parent,san:move.san,fen:chess.fen(),note:'',marks:[],arrows:[]}],current:study.nodes.length};
}
export function validateStudy(raw){
  if(raw?.version!==1||!str(raw.title,120)||!raw.title.trim()||!Array.isArray(raw.nodes)||raw.nodes.length<1||raw.nodes.length>MAX_NODES||!Number.isInteger(raw.current)||raw.current<0||raw.current>=raw.nodes.length)throw Error('Некорректный этюд');
  const study=createStudy(raw.nodes[0]?.fen,raw.title);
  for(const [i,n] of raw.nodes.entries()){
    if(!n||!str(n.note,MAX_TEXT)||!Array.isArray(n.marks)||n.marks.length>64||!Array.isArray(n.arrows)||n.arrows.length>32)throw Error('Некорректные аннотации');
    if(i===0){if(n.parent!==null||n.san!==null)throw Error('Некорректный корень');}
    else{
      if(!Number.isInteger(n.parent)||n.parent<0||n.parent>=i||!str(n.san,12))throw Error('Некорректная ветка');
      const next=playNode(study,n.parent,n.san);
      if(next.nodes.length!==i+1||next.nodes[i]?.fen!==n.fen||next.nodes[i]?.san!==n.san)throw Error('Несогласованный ход');
      study.nodes=next.nodes;
    }
    const marks=n.marks.map(m=>{if(!square(m?.sq)||!colors.includes(m?.color))throw Error('Некорректная отметка');return {sq:m.sq,color:m.color};});
    if(new Set(marks.map(m=>m.sq)).size!==marks.length)throw Error('Повтор отметки');
    const arrows=n.arrows.map(a=>{if(!square(a?.from)||!square(a?.to)||a.from===a.to||!colors.includes(a?.color))throw Error('Некорректная стрелка');return {from:a.from,to:a.to,color:a.color};});
    if(new Set(arrows.map(a=>a.from+a.to)).size!==arrows.length)throw Error('Повтор стрелки');
    study.nodes[i]={...study.nodes[i],note:n.note,marks,arrows};
  }
  study.current=raw.current;return study;
}
export function parseStudy(text){
  if(!str(text,900000))throw Error('Файл слишком большой');
  return validateStudy(JSON.parse(text));
}
function loadStudies(raw){
  if(!Array.isArray(raw))return [];
  return raw.slice(0,MAX_STUDIES).flatMap(s=>{try{return [validateStudy(s)]}catch{return []}});
}
export function mount(container,ctx){
  let library=loadStudies(ctx.load(KEY,[])), study=createStudy(), selected=null, tool='move', color='green', arrowFrom=null, promotion='q', active=true;
  const el=(tag,text,cls)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;if(cls)a.className=cls;return a;};
  const guard=()=>active&&ctx.canUse();
  const fail=e=>ctx.notify(String(e?.message||e));
  const btn=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=()=>{if(!guard()){ctx.notify('Лаборатория недоступна во время партии.');return;}try{fn()}catch(e){fail(e)}};return b;};
  function download(name,text){
    const u=URL.createObjectURL(new Blob([text],{type:'application/json'}));const a=el('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
  }
  function render(){
    if(!active)return;
    const focusSquare=container.contains(document.activeElement)?document.activeElement?.dataset.square:null;
    container.replaceChildren();const root=el('section',null,'lab-root');container.append(root);
    root.append(el('h2','Лаборатория позиций'),el('p','Независимые этюды, легальные варианты и заметки. Основная партия не изменяется.'));
    if(!guard()){root.append(el('p','Доступно после партии.'));return;}
    const node=study.nodes[study.current], chess=new Chess(node.fen);
    const title=el('input');title.value=study.title;title.maxLength=120;title.setAttribute('aria-label','Название этюда');title.oninput=()=>{if(guard())study.title=title.value;};
    const top=el('div',null,'lab-row');top.append(title,btn('Сохранить копию',()=>{if(library.length>=MAX_STUDIES)throw Error('Лимит 12 сохранённых этюдов');const next=[...library,validateStudy(study)];if(ctx.save(KEY,next)===false)return;library=next;ctx.recordLearning?.({module:'lab',label:'Исследование сохранено',detail:'Локальный этюд'});render();ctx.notify('Этюд сохранён');}),btn('Экспорт JSON',()=>download('chess-study.json',JSON.stringify(validateStudy(study),null,2))));root.append(top);
    const fen=el('textarea');fen.value=node.fen;fen.maxLength=160;fen.rows=2;fen.setAttribute('aria-label','FEN новой позиции');
    const input=el('div',null,'lab-row');input.append(fen,btn('Новый этюд из FEN',()=>{const next=createStudy(fen.value,study.title||'Новый этюд');if(confirm('Начать новый черновик? Несохранённые варианты будут заменены.')){study=next;selected=null;arrowFrom=null;render();}}));
    root.append(input);
    const grid=el('div',null,'lab-grid'), left=el('div'), right=el('div');root.append(grid);grid.append(left,right);
    const controls=el('div',null,'lab-row');
    for(const [id,label] of [['move','Ход'],['mark','Отметка'],['arrow','Стрелка']]){const b=btn(label,()=>{tool=id;selected=null;arrowFrom=null;render();});b.setAttribute('aria-pressed',String(tool===id));controls.append(b);}
    const col=el('select');col.setAttribute('aria-label','Цвет');for(const [v,t] of [['green','Зелёный'],['blue','Синий'],['gold','Золотой']]){const o=el('option',t);o.value=v;col.append(o);}col.value=color;col.onchange=()=>{if(guard())color=col.value;};
    controls.append(col);left.append(controls);
    const frame=el('div',null,'lab-board-frame'), board=el('div',null,'lab-board');frame.append(board);left.append(frame);
    const targets=selected?chess.moves({square:selected,verbose:true}):[];
    function click(sq){
      if(tool==='mark'){
        const existing=node.marks.find(m=>m.sq===sq);node.marks=node.marks.filter(m=>m.sq!==sq);
        if(existing?.color!==color)node.marks.push({sq,color});render();return;
      }
      if(tool==='arrow'){
        if(!arrowFrom){arrowFrom=sq;render();return;}
        if(arrowFrom!==sq){const existing=node.arrows.find(a=>a.from===arrowFrom&&a.to===sq);node.arrows=node.arrows.filter(a=>!(a.from===arrowFrom&&a.to===sq));if(existing?.color!==color&&node.arrows.length<32)node.arrows.push({from:arrowFrom,to:sq,color});}
        arrowFrom=null;render();return;
      }
      const choices=targets.filter(m=>m.to===sq);
      if(choices.length){const m=choices.find(m=>!m.promotion||m.promotion===promotion)||choices[0];study=playNode(study,study.current,m.san);selected=null;render();}
      else{selected=chess.get(sq)?.color===chess.turn()&&selected!==sq?sq:null;render();}
    }
    for(const [i,sq] of SQUARES.entries()){
      const p=chess.get(sq),b=btn('',()=>click(sq));b.className='lab-square '+((i+Math.floor(i/8))%2?'dark':'light');b.dataset.square=sq;
      b.setAttribute('aria-label',sq+' '+(p?(p.color==='w'?'белые ':'чёрные ')+names[p.type]:'пусто'));
      if(p)b.innerHTML=piece(p);if(selected===sq||arrowFrom===sq)b.classList.add('lab-selected');if(targets.some(t=>t.to===sq))b.classList.add('lab-target');
      const mark=node.marks.find(m=>m.sq===sq);if(mark)b.classList.add('lab-mark-'+mark.color);
      b.append(el('small',sq));board.append(b);
    }
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 8 8');svg.setAttribute('class','lab-arrows');svg.setAttribute('aria-hidden','true');
    const xy=s=>[s.charCodeAt(0)-97+.5,8-Number(s[1])+.5];
    for(const a of node.arrows){const [x,y]=xy(a.from),[x2,y2]=xy(a.to),angle=Math.atan2(y2-y,x2-x);const path=document.createElementNS(ns,'path');path.setAttribute('d',`M${x} ${y} L${x2} ${y2} M${x2-.30*Math.cos(angle-.6)} ${y2-.30*Math.sin(angle-.6)} L${x2} ${y2} L${x2-.30*Math.cos(angle+.6)} ${y2-.30*Math.sin(angle+.6)}`);path.setAttribute('class','lab-arrow-'+a.color);svg.append(path);}
    frame.append(svg);
    left.append(el('p',(chess.turn()==='w'?'Ход белых':'Ход чёрных')+(chess.isGameOver()?' · Партия завершена':'')));
    const prom=el('select');prom.setAttribute('aria-label','Фигура превращения');for(const v of ['q','r','b','n']){const o=el('option',names[v]);o.value=v;prom.append(o);}prom.value=promotion;prom.onchange=()=>{promotion=prom.value;};left.append(el('p','Превращение пешки:'),prom,btn('Очистить разметку',()=>{node.marks=[];node.arrows=[];render();}));
    right.append(el('h3','Дерево вариантов'));
    const tree=el('div',null,'lab-tree');const depth=[0];for(let i=0;i<study.nodes.length;i++){const n=study.nodes[i];if(i)depth[i]=depth[n.parent]+1;const b=btn(i? n.san+' · #'+i+' ← #'+n.parent:'Начальная позиция',()=>{study.current=i;selected=null;arrowFrom=null;render();});b.style.marginLeft=Math.min(depth[i],8)*.5+'rem';b.setAttribute('aria-pressed',String(i===study.current));tree.append(b);}
    right.append(tree);
    const note=el('textarea');note.value=node.note;note.rows=5;note.maxLength=MAX_TEXT;note.setAttribute('aria-label','Заметка к позиции');note.oninput=()=>{if(guard())node.note=note.value;};right.append(el('h3','Заметка к позиции'),note);
    const move=el('input');move.placeholder='e4, Nf3, O-O…';move.setAttribute('aria-label','Ход SAN');move.maxLength=12;right.append(move,btn('Добавить ход SAN',()=>{study=playNode(study,study.current,move.value.trim());selected=null;render();}));
    const lib=el('div',null,'lab-row');root.append(el('h3','Сохранённые этюды'),lib);
    if(!library.length)lib.append(el('p','Пока нет сохранённых этюдов.'));
    library.forEach((s,i)=>{lib.append(btn(s.title,()=>{if(confirm('Открыть сохранённую копию вместо черновика?')){study=validateStudy(s);selected=null;arrowFrom=null;render();}}),btn('Удалить '+s.title,()=>{if(confirm('Удалить сохранённую копию?')){const next=library.filter((_,j)=>i!==j);if(ctx.save(KEY,next)===false)return;library=next;render();}}));});
    const imp=el('textarea');imp.rows=3;imp.maxLength=900000;imp.setAttribute('aria-label','Импорт JSON');imp.placeholder='Вставьте экспортированный JSON';
    root.append(el('h3','Импорт этюда'),imp,btn('Проверить и открыть',()=>{const s=parseStudy(imp.value);if(confirm('Заменить текущий черновик импортом?')){study=s;selected=null;arrowFrom=null;render();}}));
    if(focusSquare&&square(focusSquare))board.querySelector('[data-square='+focusSquare+']')?.focus({preventScroll:true});
  }
  render();return ()=>{active=false;container.replaceChildren();};
}

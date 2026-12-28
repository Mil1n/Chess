import { $, dialog, registerDialogCleanup, toast, icon } from '../ui.js';
import { mount as mountAnalysis } from './analysis.js';
import { mount as mountCoach } from './coach.js';
import { mount as mountRepertoire } from './repertoire.js';
import { mount as mountEndgames } from './endgames.js';
import { mount as mountLab } from './lab.js';
import { mount as mountProfile } from './profile.js';
import './hub.css';
import './analysis.css';
import './coach.css';
import './repertoire.css';
import './endgames.css';
import './lab.css';

const modules = [
  ['analysis', 'Анализ партии', 'ChartNoAxesCombined', 'Оценка, лучшие варианты и ключевые ошибки.', mountAnalysis],
  ['coach', 'Персональный тренер', 'Target', 'Повторяй свои ошибки и учись по расписанию.', mountCoach],
  ['repertoire', 'Дебютный репертуар', 'ChessKnight', 'Изучай варианты и проверяй память.', mountRepertoire],
  ['endgames', 'Эндшпили и тактика', 'Puzzle', 'Проверяемые задачи с постепенной сложностью.', mountEndgames],
  ['lab', 'Лаборатория', 'Clipboard', 'Позиции, дерево вариантов, заметки и стрелки.', mountLab],
  ['profile', 'Мой прогресс', 'Trophy', 'Динамика рейтинга и личная история обучения.', mountProfile],
];
const scope = user => 'prime.' + (user.guest ? 'guest' : user.id) + '.grandmaster.v1.';
const validKey = name => typeof name === 'string' && /^[a-z0-9-]{1,60}$/.test(name);
function read(scopeId,name,fallback) {
  if(!validKey(name))return fallback;
  try {return JSON.parse(localStorage.getItem(scopeId+name))??fallback;}catch{return fallback;}
}
function write(scopeId,name,value) {
  if(!validKey(name))return false;
  try{const serialized=JSON.stringify(value);if(!serialized||serialized.length>2_000_000)throw Error('Размер');
    localStorage.setItem(scopeId+name,serialized);return true;
  }catch{toast('Не удалось сохранить данные академии в этом браузере.');return false;}
}
const text = (tag, cls, value) => {
  const node = document.createElement(tag);if(cls)node.className=cls;if(value!==undefined)node.textContent=value;return node;
};
export function showGrandmaster(s, callbacks, initial='analysis'){
  if(!callbacks.canUse()) { toast('Сначала завершите текущую игру или поиск.');return; }
  const scopeId=scope(s.user);
  const title='<span class="academy-brand">Grandmaster <b>Academy</b></span>';
  dialog('grandmaster',title,'<div class="academy-intro"><span class="academy-kicker">Chess Prime · Учебный центр</span><h2>Учитесь на каждой партии</h2><p>Разбор, задачи, дебюты и личный прогресс. Все учебные инструменты работают локально; во время партии академия недоступна.</p></div><div class="academy-shell"><nav class="academy-nav" aria-label="Разделы академии"></nav><section class="academy-content" aria-label="Учебный раздел"></section></div>');
  const modal=$('#modal'),nav=modal.querySelector('.academy-nav'),content=modal.querySelector('.academy-content');
  const available=()=>modal.open&&modal.dataset.name==='grandmaster'&&content.isConnected&&scope(s.user)===scopeId&&callbacks.canUse();
  let active='',cleanup=()=>{},timer;
  const ctxFor=(id)=>({
    history:(Array.isArray(s.history)?s.history:[]).filter(g=>g&&g.outcome).slice(0,2000),
    progress:s.progress,
    user:s.user,
    canUse:()=>available()&&active===id,
    load:(name,fallback)=>available()?read(scopeId,name,fallback):fallback,
    save:(name,value)=>available()&&active===id&&write(scopeId,name,value),
    notify:(message)=>{if(available())toast(String(message).slice(0,240));},
    openPosition:(fen)=>{if(available()&&active===id)callbacks.openPosition(fen);},
    recordLearning:(event)=>{
      if(!available()||active!==id||event?.module!==id||typeof event.label!=='string')return false;
      const previous=read(scopeId,'learning-timeline',[]);
      const entry={at:Date.now(),module:id,label:event.label.slice(0,100),detail:typeof event.detail==='string'?event.detail.slice(0,150):''};
      return write(scopeId,'learning-timeline',[entry,...(Array.isArray(previous)?previous:[])].slice(0,150));
    }
  });
  const buttonList=[];
  const switchModule=(id)=>{
    if(!available())return;
    const def=modules.find(x=>x[0]===id);if(!def || active===id)return;
    try{cleanup();}catch{};cleanup=()=>{};active=id;content.replaceChildren();content.dataset.module=id;
    for(const button of buttonList){button.setAttribute('aria-current',button.dataset.module===id?'page':'false');button.classList.toggle('selected',button.dataset.module===id);}
    try{const dispose=def[4](content,ctxFor(id));if(typeof dispose==='function')cleanup=dispose;}
    catch(error){console.error('Academy module unavailable',id,error);content.replaceChildren(text('h3','','Не удалось открыть раздел'),text('p','academy-muted','Попробуйте снова открыть академию. Данные не изменены.'));}
  };
  for(const [id,label,graphic,description] of modules){
    const button=text('button','academy-nav-button');button.type='button';button.dataset.module=id;
    // Icon markup comes from an internal static Lucide icon, not player data.
    const art=text('span','academy-nav-icon');art.innerHTML=icon(graphic,21);const copy=text('span','academy-nav-copy');copy.append(text('strong','',label),text('small','',description));button.append(art,copy);button.onclick=()=>switchModule(id);nav.append(button);buttonList.push(button);
  }
  switchModule(modules.some(m=>m[0]===initial)?initial:'analysis');
  timer=setInterval(()=>{if(!available()){clearInterval(timer);try{cleanup();}catch{};cleanup=()=>{};if(modal.open&&modal.dataset.name==='grandmaster')callbacks.close();}},250);
  registerDialogCleanup(()=>{
    active='';clearInterval(timer);try{cleanup();}catch{};cleanup=()=>{};
  });
}

import { Chess } from 'chess.js';
import { puzzles } from './puzzles.js';
export const courses={heavy:'Ферзь и ладья',minor:'Слон и конь',pawn:'Пешки и превращения'};
const group=piece=>['q','r'].includes(piece)?'heavy':['b','n'].includes(piece)?'minor':'pawn';
export function academyCourse(id) {
 if(!Object.hasOwn(courses,id))return [];
 return puzzles.flatMap(fen=>{
  const board=new Chess(fen),m=board.moves({verbose:true}).find(m=>m.san.endsWith('#'));
  return m&&group(m.piece)===id?[{fen,solution:m.lan,description:m.san}]:[];
 }).slice(0,4);
}
export function moveFeedback(board) {
 if(!board.isCheck())return 'Король не под шахом. Найдите ход с шахом без защиты.';
 const replies=board.moves();
 return replies.length?'Шах, но есть защита: '+replies[0]+'. Найдите ход, после которого защиты не останется.':'Мат.';
}

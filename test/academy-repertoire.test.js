import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess,DEFAULT_POSITION } from 'chess.js';
import { BUILT_INS,parseLine,normalize,createTree,createPractice,MAX_LINES } from '../src/academy/repertoire.js';

test('curated lines legal, both sides and shared branch tree',()=>{
 assert.equal(BUILT_INS.filter(x=>x.side==='w').length,4);
 assert.equal(BUILT_INS.filter(x=>x.side==='b').length,4);
 for(const line of BUILT_INS){const board=new Chess();for(const san of line.moves)assert.equal(board.move(san,{strict:true}).san,san);}
 const tree=createTree(BUILT_INS.filter(x=>x.side==='w'));
 assert.equal(tree.fen,DEFAULT_POSITION);assert.deepEqual(tree.children.map(x=>x.san),['e4','d4']);
 assert.equal(tree.children[0].children[0].children[0].san,'Nf3');
 const italian=tree.children[0].children[0].children[0].children[0].children.find(x=>x.san==='Bc4');
 assert.ok(italian.lines.includes('Итальянская партия'));assert.ok(new Chess(italian.fen));
});
test('SAN and PGN main line normalized, invalid/midgame and oversized input rejected',()=>{
 assert.deepEqual(parseLine('e4 e5 Nf3 Nc6','w'),['e4','e5','Nf3','Nc6']);
 assert.deepEqual(parseLine('[Event "Test"]\n\n1. e4 {comment} e5 (1... c5) 2. Nf3 Nc6 *','b'),['e4','e5','Nf3','Nc6']);
 for(const [text,side] of [['1. e4 e5 2. Bh6','w'],['e4','b'],['x'.repeat(5001),'w'],['[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4','w'],['','w']])assert.throws(()=>parseLine(text,side));
});
test('practice validates real moves, wrong legal branch leaves board unchanged, replies automatic',()=>{
 const line=BUILT_INS.find(x=>x.id==='italian');const p=createPractice(line);
 const before=p.board.fen();
 assert.equal(p.turn('d4').kind,'wrong');assert.equal(p.errors,1);assert.equal(p.board.fen(),before);
 assert.equal(p.turn('Qa8').kind,'illegal');assert.equal(p.board.fen(),before);
 assert.deepEqual(p.turn('e4'),{kind:'correct',san:'e4',replies:['e5']});
 assert.equal(p.board.turn(),'w');
 assert.equal(p.turn({from:'g1',to:'f3'}).kind,'correct');
 assert.equal(p.turn('Bc4').kind,'correct');assert.equal(p.turn('c3').kind,'correct');
 assert.equal(p.turn('d3').kind,'complete');assert.equal(p.done,true);
 assert.equal(p.turn('d4').kind,'finished');
});
test('practice black starts with recorded white move, actual order and final board',()=>{
 const line=BUILT_INS.find(x=>x.id==='french');const p=createPractice(line);
 assert.deepEqual(p.opening,['e4']);assert.equal(p.board.turn(),'b');
 assert.deepEqual(p.turn('e6').replies,['d4']);assert.deepEqual(p.turn('d5').replies,['Nc3']);
 assert.equal(p.turn('Nf6').kind,'complete');
 const expected=new Chess();for(const move of line.moves)expected.move(move);
 assert.equal(p.board.fen(),expected.fen());
});
test('local storage normalization filters malformed, duplicates and over-limit, stats separate',()=>{
 const raw={version:1,lines:[
   {id:'italian',name:'collision',side:'w',moves:['e4']},
   {id:'valid',name:'  Моя  ',side:'b',moves:['e4','c5']},
   {id:'valid',name:'duplicate',side:'w',moves:['e4']},
   {id:'illegal',name:'invalid',side:'w',moves:['e5']},
   {id:'wrong-side',name:'invalid',side:'x',moves:['e4']},
   {id:'black-only',name:'invalid',side:'b',moves:['e4']},
 ],stats:{valid:{attempts:2,complete:99,mistakes:-1},italian:{attempts:1,complete:1,mistakes:2}}};
 const clean=normalize(raw);
 assert.deepEqual(clean.lines,[{id:'valid',name:'Моя',side:'b',moves:['e4','c5'],builtin:false}]);
 assert.deepEqual(clean.stats.valid,{attempts:2,complete:2,mistakes:0});
 assert.deepEqual(clean.stats.italian,{attempts:1,complete:1,mistakes:2});
 assert.equal(normalize({version:1,lines:Array.from({length:MAX_LINES+5},(_,i)=>({id:'mine'+i,name:'Mine',side:'w',moves:['e4']}))}).lines.length,MAX_LINES);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {Chess,DEFAULT_POSITION} from 'chess.js';
import {completedGames,importedGame,prepareGame,moveQuality,qualitySummary,analyzeGame} from '../src/academy/analysis.js';
const game={start:DEFAULT_POSITION,moves:['e2e4','e7e5','g1f3','b8c6'],outcome:{winner:null,reason:'Соглашение'}};
test('only completed history or explicit PGN may be prepared',()=>{
 assert.deepEqual(completedGames([game,{...game,outcome:null}]),[game]);
 assert.throws(()=>prepareGame({...game,outcome:null}),/завершённые/);
 const imported=importedGame('1. e4 e5 2. Nf3 Nc6 *');
 assert.equal(imported.imported,true);
 assert.deepEqual(prepareGame(imported).moves.map(m=>m.lan),game.moves);
 assert.throws(()=>importedGame('invalid data'));
 assert.throws(()=>prepareGame({...game,moves:['e2e5']}));
 assert.equal(prepareGame(game,2).positions.length,3);
 assert.equal(prepareGame(game,2).total,4);
});
test('quality accounts for the side moving and best engine match',()=>{
 const a={color:'w',lan:'a2a3'},b={color:'b',lan:'a7a6'};
 const before={white:20,lines:[{move:'e2e4'}]};
 assert.equal(moveQuality(a,before,{white:-220}).grade,'blunder');
 assert.equal(moveQuality(b,before,{white:220}).grade,'blunder');
 assert.equal(moveQuality(b,before,{white:-220}).grade,'good');
 assert.equal(moveQuality({...a,lan:'e2e4'},before,{white:-220}).grade,'best');
 const rows=[moveQuality(a,before,{white:-220}),moveQuality(b,before,{white:220})];
 assert.deepEqual(qualitySummary(rows,'w'),{total:1,counts:{best:0,good:0,inaccuracy:0,mistake:0,blunder:1},good:0});
 assert.equal(moveQuality(a,{white:NaN},{white:0}),null);
});
test('completed analysis evaluates positions with own fake engine and stops it',async()=>{
 const p=prepareGame(game);let calls=0,stopped=0,progress=[];
 const engine={search(fen,depth,count){calls++;assert.equal(depth,10);assert.equal(count,2);const m=new Chess(fen).moves({verbose:true});return Promise.resolve(m.slice(0,2).map(x=>({move:x.lan,white:0})));},stop(){stopped++;}};
 const data=await analyzeGame(p,{engine,canUse:()=>true,onProgress:(i,n)=>progress.push([i,n])});
 assert.equal(calls,5);assert.equal(data.results.length,4);assert.equal(stopped,1);assert.deepEqual(progress.at(-1),[5,5]);
});
test('initial and mid-search guard cancellation prevents active game analysis',async()=>{
 const p=prepareGame(game);let calls=0,stop=0;
 const engine={search(){calls++;return Promise.reject(Error('cancelled'))},stop(){stop++;}};
 await assert.rejects(analyzeGame(p,{engine,canUse:()=>false}),/остановлен/);
 assert.equal(calls,0);assert.ok(stop>0);
 let allowed=true,rejectPending;
 const stalled={search(){calls++;allowed=false;return new Promise((resolve,reject)=>{rejectPending=reject;});},stop(){rejectPending?.(Error('stopped'));}};
 await assert.rejects(analyzeGame(p,{engine:stalled,canUse:()=>allowed}),/stopped/);
 assert.equal(calls,1);
});
test('external abort interrupts engine and checks terminal mate without search',async()=>{
 const mate=prepareGame(importedGame('1. f3 e5 2. g4 Qh4# 0-1'));
 assert.equal(mate.positions.at(-1).terminal,true);assert.equal(mate.positions.at(-1).white,-10000);
 let calls=0,rejectPending;
 const c=new AbortController(),engine={search(){calls++;return new Promise((resolve,reject)=>{rejectPending=reject;});},stop(){rejectPending?.(Error('cancelled'));}};
 const promise=analyzeGame(mate,{engine,canUse:()=>true,signal:c.signal});c.abort();
 await assert.rejects(promise,/cancelled/);assert.equal(calls,1);
});

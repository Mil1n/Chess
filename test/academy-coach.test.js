import test from 'node:test';
import assert from 'node:assert/strict';
import {Chess,DEFAULT_POSITION} from 'chess.js';
import {collectCoachCards,normalizeCoachState,recordAttempt,dueCards,verifyCoachMove,weeklyPlan,shiftCoachDay} from '../src/academy/coach.js';
const source={fen:DEFAULT_POSITION,solution:'e2e4',label:'Fixture mistake',done:true};
const cards=collectCoachCards({mistakes:[source]},[]);
test('strict cards validate legal moves, deduplicate canonical position and solution without mutating sources',()=>{
 const progress={mistakes:[source,{...source,solution:'e2e5'},{...source,fen:'bad'},{...source,solution:'e4'}]};
 const exercises=[{...source,description:'duplicate'},{...source,solution:['d2d4'],description:'second'}];
 const old=structuredClone({progress,exercises}),all=collectCoachCards(progress,exercises);
 assert.equal(all.length,2);assert.equal(all[0].solution,'e2e4');assert.equal(all[1].solution,'d2d4');
 assert.deepEqual({progress,exercises},old);assert.equal(all[0].source,'mistake');assert.equal(all[1].source,'analysis');
});
test('legal SAN UCI and promotions verified, distinguish other legal moves from illegal',()=>{
 assert.equal(verifyCoachMove(cards[0],'e4').status,'correct');
 assert.equal(verifyCoachMove(cards[0],'e2e4').status,'correct');
 assert.equal(verifyCoachMove(cards[0],'d4').status,'different');
 assert.equal(verifyCoachMove(cards[0],'e2e5').status,'illegal');
 const promotion=collectCoachCards({},[{fen:'7k/P7/8/8/8/8/8/7K w - - 0 1',solution:'a7a8n'}])[0];
 assert.equal(verifyCoachMove(promotion,'a7a8n').status,'correct');
 assert.equal(verifyCoachMove(promotion,'a7a8q').status,'different');
});
test('local dates and spaced repetition, no farm from early repeat',()=>{
 let state={version:1,entries:[]},key=cards[0].key;
 assert.equal(dueCards(cards,state,'2026-03-29').length,1);
 state=recordAttempt(state,key,true,'2026-03-29');assert.equal(state.entries[0].due,'2026-03-30');
 assert.deepEqual(recordAttempt(state,key,true,'2026-03-29'),state);
 assert.equal(dueCards(cards,state,'2026-03-29').length,0);
 state=recordAttempt(state,key,true,'2026-03-30');assert.equal(state.entries[0].due,'2026-04-02');
 state=recordAttempt(state,key,false,'2026-04-02');assert.equal(state.entries[0].stage,0);assert.equal(dueCards(cards,state,'2026-04-02').length,1);
 state=recordAttempt(state,key,true,'2026-04-02');assert.equal(state.entries[0].due,'2026-04-03');
 assert.equal(shiftCoachDay('2027-01-01',-1),'2026-12-31');
});
test('invalid saved state rejected without crashing or mutating',()=>{
 const raw={entries:[{key:cards[0].key,due:'2026-02-30',lastDate:'2026-01-01',stage:1,attempts:1,correct:true},null,{key:cards[0].key,due:'2026-03-30',lastDate:'2026-03-29',stage:1,attempts:1,correct:true}]};
 const old=structuredClone(raw);assert.equal(normalizeCoachState(raw).entries.length,1);assert.deepEqual(raw,old);
 assert.deepEqual(normalizeCoachState('bad'),{version:1,entries:[]});
});
test('seven-day plan reflects valid completed history and due count',()=>{
 const plan=weeklyPlan(cards,[],[{finished:new Date('2026-03-26T12:00:00').getTime(),outcome:{winner:'w'}},{finished:'2026-03-26T12:00:00'},{finished:'invalid',outcome:{}}],'2026-03-29');
 assert.equal(plan.recentGames,1);assert.equal(plan.dueCount,1);assert.equal(plan.days.length,7);assert.equal(plan.days.at(-1).date,'2026-04-04');
 assert.ok(plan.days.every(d=>d.minutes>=10&&d.task));
});

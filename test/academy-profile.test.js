import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_POSITION} from 'chess.js';
import {summarizeProfile} from '../src/academy/profile.js';
const user={id:1};
const base={mode:'online',start:DEFAULT_POSITION,players:{w:{id:1,rating:1200},b:{id:2,rating:1200}},moves:['e2e4','c7c5'],outcome:{winner:'w'},rated:true,delta:12};
test('profile uses actual rating history, colors and opening lines',()=>{
 const data=summarizeProfile([{...base,id:'a',finished:1000},{...base,id:'b',finished:2000,players:{w:{id:2,rating:1200},b:{id:1,rating:1212}},outcome:{winner:'b'},delta:-12}],user,{mistakes:[{fen:'example',solution:'e2e4',done:true}],solved:['sample']},[{loss:150}]);
 assert.equal(data.total.wins,2);assert.equal(data.w.played,1);assert.equal(data.b.played,1);
 assert.deepEqual(data.rating.map(x=>x.after),[1212,1224]);assert.equal(data.favorite[0].label,'Сицилианская защита');
 assert.equal(data.corrected,1);assert.equal(data.puzzles,1);assert.equal(data.analysisExercises,1);
});
test('unfinished, invalid, duplicate, local and unrelated records do not become personal rated history',()=>{
 const row={...base,id:'a',finished:1000};const data=summarizeProfile([row,row,{...base,id:'unfinished',outcome:null,finished:2000},{...base,id:'bad',moves:['a1h8'],finished:3000},{...base,id:'local',mode:'local',finished:4000},{...base,id:'other',players:{w:{id:3},b:{id:4}},finished:5000}],user,{});
 assert.equal(data.total.played,1);assert.equal(data.rating.length,1);
});

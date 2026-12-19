import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../server/db.js';
import * as game from '../server/game.js';
import * as boards from '../server/boards.js';
import * as civ from '../server/civilization.js';
import {beginWatch,schedule,impact} from '../server/watch.js';
import {makeCalendar} from '../server/season.js';
import {shores} from '../server/world.js';

const board={kind:'slow',days:28,every:3,status:'live',seed:1};
const at=d=>boards.EPOCH+(d-1)*86400000+5000;
test('Weather varies by seed without overlapping a strike or the Flood',()=>{
 const orders=new Set();
 for(let seed=0;seed<90;seed++){
   const entries=schedule(seed),cal=makeCalendar({...board,seed});
   assert.deepEqual(entries,schedule(seed));orders.add(entries.map(e=>e.kind).join());
   assert.equal(new Set(entries.map(e=>e.kind)).size,4);
   for(const {day} of entries){
     assert.equal(cal.disastersBy(day),cal.disastersBy(day-1));
     assert.ok(day<cal.floodDay(1));
   }
 }
 assert.ok(orders.size>=12);
});
test('No backfill on upgrade, accelerated games or legacy calendars',()=>{
 for(const change of [{kind:'quick'},{kind:'live'},{days:84},{every:4},{status:'open'},{status:'done'}])
   assert.equal(beginWatch({...board,...change},1),undefined);
 assert.deepEqual(beginWatch(board,11).map(e=>e.day),[18,24]);
 assert.equal(beginWatch(board,24),undefined);
});
test('Granaries, seed vaults, protected reserves and stable construction work',()=>{
 const p={food:45,timber:28},granary=[{kind:'granary'}];
 for(const [kind,loss] of [['ash',8],['drought',12]]){
   assert.equal(impact({kind},p,[]).loss,loss);
   assert.equal(impact({kind},p,granary).loss,loss/2);
   assert.equal(impact({kind},{food:21.3,timber:6.2},[]).loss,1);
   assert.equal(impact({kind},{food:19,timber:2},[]).loss,undefined);
   assert.equal(impact({kind,prepared:true},p,[]).loss,undefined);
 }
 assert.equal(impact({kind:'drought'},p,[{kind:'vault'}]).loss,undefined);
 const stack=[0,1,2].map(by=>({kind:'seawall',bx:0,by}));
 const tremor=cells=>impact({kind:'tremor'},p,cells).block;
 assert.deepEqual(tremor(stack),stack[2]);
 assert.equal(tremor([...stack,...stack.map(c=>({...c,bx:1}))]),undefined);
 stack[2].braced=1;assert.equal(tremor(stack),undefined);
});
function setup(t){
 const db=openDb(':memory:');t.after(()=>db.close());
 const now=Date.parse('2026-12-11T20:00Z');
 const id=db.prepare('INSERT INTO players(email,created_at,settled_at) VALUES (?,?,?)').run('mara@example.test',now,now).lastInsertRowid;
 const b=boards.create(db,id,'slow',now);
 db.prepare('UPDATE boards SET seed=1 WHERE id=?').run(b.id);
 boards.join(db,id,b.id,'atlas','Mara',now);
 db.prepare("UPDATE boards SET status='live', starts_at=? WHERE id=?").run(now,b.id);
 const get=()=>game.getPlayer(db,id);
 const view=(day,enabled=true)=>civ.view(db,game.settle(db,id,at(day)),at(day),enabled);
 const act=(day,data)=>civ.act(db,id,data,at(day));
 assert.equal(view(1,false).watch,null);
 assert.equal(civ.state(db,get()).weather,undefined);
 const events=view(1).watch.entries;
 const prep=({day,kind})=>({op:'prepare',day,kind,board:b.id});
 const before=kind=>{
   const day=events.find(e=>e.kind===kind).day;
   view(day-1);
   db.prepare('UPDATE players SET food=50,stone=50,timber=50,settled_at=? WHERE id=?').run(at(day),id);
   return day;
 };
 return {db,id,view,act,prep,events,get,before};
}
test('Preparing once spends supplies only, persists through dawn and rejects stale requests',t=>{
 const {db,id,view,act,prep,events,get,before}=setup(t);
 const day=before('ash'),args=prep(events.find(e=>e.kind==='ash'));
 const moves=game.movesLeft(get(),at(day-1));
 assert.throws(()=>act(day-1,{...args,board:99}));
 assert.throws(()=>act(day-1,{...args,kind:'bogus'}));
 db.prepare('UPDATE players SET stone=1 WHERE id=?').run(id);
 assert.throws(()=>act(day-1,args),/Gather/);
 db.prepare('UPDATE players SET stone=50 WHERE id=?').run(id);
 act(day-1,args);
 assert.throws(()=>act(day-1,args));
 assert.equal(get().stone,47);assert.equal(game.movesLeft(get(),at(day-1)),moves);
 assert.ok(view(day).watch.entries[0].prepared);
 assert.equal(get().timber,50+24*game.incomeOf(db,id).timber);
 assert.throws(()=>act(day,args));
});
test('A local tremor drops only the loose top block and repair completes its objective',t=>{
 const {db,id,view,before}=setup(t);
 const day=before('tremor');
 for(let by=0;by<3;by++)db.prepare("INSERT INTO plot_blocks(player_id,bx,by,kind) VALUES(?,0,?,'seawall')").run(id,by);
 const goal=()=>view(day).watch.entries.find(e=>e.kind==='tremor').goal;
 assert.equal(goal().done,false);assert.equal(game.fallenOf(db,id).length,1);
 assert.equal(game.cellsOf(db,id).filter(c=>c.kind==='seawall').length,2);
 game.repair(db,id,at(day));assert.equal(goal().done,true);
 assert.equal(game.fallenOf(db,id).length,0);
});
test('A storm changes fishing and verified landings for one day only',t=>{
 const {db,id,view,act,get,before}=setup(t);
 const day=before('storm');
 const s=civ.state(db,get());s.tech=['sail'];
 db.prepare('UPDATE civilizations SET data=? WHERE pid=?').run(JSON.stringify(s),id);
 const {climate,year,watch}=view(day);assert.ok(watch.rough);
 act(day,{op:'fish'});assert.equal(get().food,50+(climate[1]==='food'?6:4));
 assert.throws(()=>act(day,{op:'fish'}));
 const delta=1+year%7-4;
 const voyage={op:'sail',key:shores[0].house,path:'RRRRRRFRRRPRRR'+(delta<0?'U':'D').repeat(Math.abs(delta))};
 const old=get()[climate[1]];act(day,voyage);
 assert.equal(get()[climate[1]],old+climate[2]+7-4);
 assert.ok(view(day).collection.length);assert.throws(()=>act(day,voyage));
 assert.equal(view(day+1).watch.rough,false);
});
test('Offline catch-up resolves once, records losses, and completed goals stay complete',t=>{
 const {db,id,view,get,before}=setup(t);
 const day=before('ash');
 const entry=()=>view(day).watch.entries[0];
 assert.equal(entry().result.loss,8);assert.equal(entry().goal.done,false);
 assert.equal(get().timber,42);
 db.prepare('UPDATE players SET timber=50 WHERE id=?').run(id);assert.ok(entry().goal.done);
 db.prepare('UPDATE players SET timber=10 WHERE id=?').run(id);assert.ok(entry().goal.done);
 for(let i=0;i<2;i++)assert.ok(view(26).watch.entries.every(e=>e.result));
 assert.equal(db.prepare("SELECT COUNT(*) n FROM events WHERE player_id=? AND text LIKE '% · Day % · %'").get(id).n,4);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {chart,travel,choices} from '../public/routes.js';
import {openDb} from '../server/db.js';
import * as game from '../server/game.js';
import * as civ from '../server/civilization.js';

const battle='RRRRRR';
test('Corsair orders, loaded weapons and boarding restrictions are enforced on replay',()=>{
 const at=cmd=>travel(chart(true,1),battle+cmd);
 assert.equal(at('').battle.intent.hit,0);
 assert.equal(at('M'),null);
 assert.equal(at('V').battle.hp,3);
 assert.equal(at('VV'),null);
 assert.equal(at('VF'),null);
 assert.equal(at('BM'),null);
 assert.equal(at('VB').battle.ready,true);
 assert.equal(at('VB').battle.loaded,true);
 const win=at('VBM');
 assert.equal(win.pending,false);assert.equal(win.bonus,9);
 assert.equal(win.hp,3);assert.equal(win.victories,1);
 assert.equal(at('VBMLR').bonus,9);
 assert.equal(at('VBMM'),null);
 const stale=at('BBBBBB');
 assert.equal(stale.pending,false);assert.equal(stale.bonus,3);
 assert.ok(!at('VP').pending);assert.equal(at('VP').bonus,0);
 assert.equal(at('VP').hp,3);
 assert.equal(at('VPV'),null);
 const loss=travel(chart(true,1),'RRRRLRLRRRV');
 assert.equal(loss.hp,1);assert.equal(travel(chart(true,1),'RRRRLRLRRRVF'),null);
});
test('Rescue, salvage, repair, refit, provisions and caches are single use',()=>{
 const at=path=>travel(chart(true,1),path);
 assert.equal(at('RRUU').pending,'wreck');
 assert.equal(at('RRUUD'),null);
 assert.equal(at('RRUUT'),null);
 assert.equal(at('RRUUS').pilot,true);
 assert.equal(at('RRUUSDU').pending,false);
 assert.equal(at('RRUUCDU').bonus,7);
 const trade=battle+'FRDD';
 assert.equal(at(trade).pending,'trader');
 assert.equal(at(trade+'T').hp,4);assert.equal(at(trade+'T').bonus,5);
 assert.equal(at(trade+'TUD').pending,false);
 assert.equal(at(trade+'C').bonus,9);
 assert.equal(at(battle+'PRDDT'),null);
 assert.equal(at(battle+'FRUUDDDDT'),null);
 const cache=battle+'FRRRPRUU';
 assert.equal(at(cache).bonus,10);
 assert.equal(at(cache+'DU').bonus,10);
});
function best(map,path){
 const s=travel(map,path);
 if(!s||s.hp<=0)return null;
 if(!s.pending)return s.victories?s.bonus>3?path:null:null;
 const options=choices(s).filter(([c,,,off])=>!off&&'VBM'.includes(c));
 for(const [c] of options){
  const n=travel(map,path+c);
  if(!n.pending&&n.victories===s.victories)continue;
  const result=best(map,path+c);
  if(result)return result;
 }
 return null;
}
function winningCourse(map){
 const first=best(map,battle);
 assert.ok(first);
 const second=best(map,first+'RUUDDRR');
 assert.ok(second);
 return second+'RRR'+(map.end>4?'D':'U').repeat(Math.abs(map.end-4));
}
test('Every seasonal combination supports two tactical wins and a legal landing',()=>{
 for(let seed=0;seed<63;seed++){
  const map=chart(true,seed);
  const path=winningCourse(map),s=travel(map,path);
  assert.ok(s.won);assert.equal(s.victories,2);assert.equal(s.bonus,20);
  assert.deepEqual(s,travel(map,path));
  assert.equal(travel(map,path+'V'),null);
  assert.equal(travel(map,'RRUUSDDRRRR'+('B'.repeat(100))),null);
 }
});
test('Server rejects forged commands and pays the computed prize only once at landfall',t=>{
 const db=openDb(':memory:');t.after(()=>db.close());
 const now=Date.parse('2026-12-11T18:00Z');
 const id=db.prepare('INSERT INTO players(email,created_at,settled_at) VALUES (?,?,?)').run('helm@example.test',now,now).lastInsertRowid;
 game.joinHouse(db,id,'Aya','atlas',now);
 const me=()=>game.getPlayer(db,id);
 db.prepare('UPDATE players SET timber=80,stone=80 WHERE id=?').run(id);
 for(const x of [0,1])game.placeBlock(db,id,x,0,'home',now);
 civ.act(db,id,{op:'learn',key:'sail'},now);
 const c=civ.view(db,me(),now),map=chart(true,c.year);
 const sail=path=>civ.act(db,id,{op:'sail',key:'atlas',path,bonus:10000,victories:99},now);
 db.prepare('UPDATE players SET stone=1,food=1,timber=1 WHERE id=?').run(id);
 const moves=game.movesLeft(me(),now);
 assert.throws(()=>sail(battle+'M'),/harbour/);
 assert.equal(game.movesLeft(me(),now),moves);
 assert.equal(civ.state(db,me()).visited.length,0);
 const course=winningCourse(map);
 assert.match(sail(course),/Defeated 2 corsairs/);
 assert.equal(me()[c.climate[1]],1+c.climate[2]+20);
 assert.equal(game.movesLeft(me(),now),moves-1);
 assert.throws(()=>sail(course),/unvisited/);
 assert.equal(game.movesLeft(me(),now),moves-1);
 assert.equal(civ.view(db,me(),now).collection.length,1);
});

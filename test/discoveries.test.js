import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../server/db.js';
import * as game from '../server/game.js';
import * as civ from '../server/civilization.js';
import {islands,discoveries,panorama} from '../public/discoveries.js';
import {chart,travel} from '../public/routes.js';
const finish=map=>(map.end>4?'D':'U').repeat(Math.abs(map.end-4));
test('All eight discoveries are optional and reachable in every chart pattern',()=>{
 assert.equal(new Set(Object.keys(islands).map(panorama)).size,4);
 for(let seed=0;seed<63;seed++){
  const map=chart(true,seed);
  const run=path=>travel(map,path+finish(map));
  const direct=run('RRRRRRFRRRPRRR'),detour=run('RRUDRRRRFRUDDURRPRUDDURR');
  assert.ok(direct.won&&detour.won);
  for(const key of Object.keys(islands)){
   assert.deepEqual(discoveries(key,direct.trail),[]);
   assert.deepEqual(discoveries(key,detour.trail),[0,1]);
  }
  assert.equal(direct.bonus,detour.bonus);assert.equal(direct.hp,detour.hp);
 }
});
test('Log entries require verified landfalls. Revisits do not grant moves, cargo or artifacts',t=>{
 const db=openDb(':memory:');t.after(()=>db.close());
 const now=Date.parse('2026-12-11T18:00Z');
 const id=db.prepare('INSERT INTO players(email,created_at,settled_at) VALUES (?,?,?)').run('atlas@example.test',now,now).lastInsertRowid;
 game.joinHouse(db,id,'Ena','atlas',now);
 db.prepare('UPDATE players SET timber=80,stone=80 WHERE id=?').run(id);
 for(const x of [0,1])game.placeBlock(db,id,x,0,'home',now);
 civ.act(db,id,{op:'learn',key:'sail'},now);
 const player=()=>game.getPlayer(db,id),view=()=>civ.view(db,player(),now);
 const end=finish(chart(true,view().year));
 const act=(op,path)=>civ.act(db,id,{op,key:'atlas',path:path+end,found:[0,1]},now);
 assert.throws(()=>act('retrace','RRRRRRFRRRPRRR'),/first/);
 act('sail','RRUDRRRRFRRRPRRR');
 assert.deepEqual(view().logbook.atlas.found,[0]);
 const before=player(),items=view().collection;
 assert.throws(()=>act('retrace','RR'),/harbour/);
 for(let i=0;i<2;i++)act('retrace','RRRRRRFRRRPRDURR');
 assert.deepEqual(view().logbook.atlas.found,[0,1]);
 assert.deepEqual(view().collection,items);
 const after=player();
 for(const k of ['food','stone','timber','ore','moves_used','moves_banked'])assert.equal(before[k],after[k]);
 assert.throws(()=>act('sail','RRRRRRFRRRPRRR'),/unvisited/);
});

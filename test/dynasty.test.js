import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../server/db.js';
import * as game from '../server/game.js';
import * as civ from '../server/civilization.js';
function setup(t){
 const db=openDb(':memory:');t.after(()=>db.close());
 const now=Date.parse('2026-12-11T18:00Z');
 function player(name){
  const id=db.prepare('INSERT INTO players(email,created_at,settled_at) VALUES (?,?,?)').run(name+'@example.test',now,now).lastInsertRowid;
  game.joinHouse(db,id,name,'atlas',now);
  return game.getPlayer(db,id);
 }
 return {db,now,a:player('Aria'),b:player('Bryn')};
}
test('dynasty stays private and a duplicate record cannot replace the first',t=>{
 const {db,now,a,b}=setup(t);
 const p={...a,board_id:95};
 civ.preserve(db,p,1,'held',26,[],{saved:4});
 civ.preserve(db,p,1,'lost',0,[]);
 const self=civ.view(db,a,now),other=civ.view(db,b,now);
 assert.equal(self.generations,1);
 assert.equal(self.dynasty[0].outcome.saved,4);
 assert.equal(other.generations,0);
 assert.equal(other.ruins.length,1);
 assert.equal(other.ruins[0].outcome,undefined);
 assert.equal(other.ruins[0].score,undefined);
});
test('old monuments keep their generation number beyond the twelve-site window',t=>{
 const {db,now,a}=setup(t);
 for(let i=1;i<=15;i++)civ.preserve(db,{...a,board_id:i},1,'held',i,[]);
 const c=civ.view(db,a,now);
 assert.equal(c.generations,15);assert.equal(c.dynasty.length,12);
 assert.equal(c.dynasty[0].score,15);assert.equal(c.dynasty[0].outcome,undefined);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openDb} from '../server/db.js';
import * as game from '../server/game.js';
import * as civ from '../server/civilization.js';
import {raidCheck} from '../server/raid.js';
import {terms} from '../public/terms.js';

test('Earlier agreements migrate once, keeping old terms and active alliances',t=>{
 const dir=mkdtempSync(join(existsSync(tmpdir()) ? tmpdir() : process.cwd(),'megalith-treaties-'));t.after(()=>rmSync(dir,{recursive:true}));
 const file=join(dir,'upgrade.db'),old=new DatabaseSync(file);
 old.exec(`CREATE TABLE diplomacy(id INTEGER PRIMARY KEY AUTOINCREMENT,board INTEGER,season INTEGER,sender INTEGER,receiver INTEGER,kind TEXT,give TEXT,want TEXT,active INTEGER DEFAULT 0);
 INSERT INTO diplomacy VALUES(7,0,1,2,1,'offer','food','stone',0),(8,0,1,1,2,'pact',NULL,NULL,1)`);
 old.close();
 for(let i=0;i<2;i++){
   const db=openDb(file);
   const rows=db.prepare('SELECT * FROM diplomacy ORDER BY id').all();
   assert.equal(rows[0].give_qty,10);assert.equal(rows[0].want_qty,10);
   assert.equal(rows[1].active,1);db.close();
 }
});
const time=Date.parse('2026-12-11T18:00Z');
function setup(t){
 const db=openDb(':memory:');t.after(()=>db.close());
 const player=id=>game.getPlayer(db,id);
 function village(name,house){
   const id=db.prepare('INSERT INTO players(email,created_at,settled_at) VALUES (?,?,?)').run(name+'@example.test',time,time).lastInsertRowid;
   game.joinHouse(db,id,name,house,time);
   db.prepare('UPDATE players SET stone=50,timber=50,food=50 WHERE id=?').run(id);
   for(const x of [0,1])game.placeBlock(db,id,x,0,'home',time);
   return id;
 }
 const a=village('Iria','atlas'),b=village('Mara','azaes'),c=village('Taro','atlas');
 const act=(id,peer,op,params={})=>civ.act(db,id,{op,peer,...params},time);
 const offers=id=>civ.view(db,player(id),time).offers;
 return {db,player,act,offers,a,b,c};
}
const goods={give:'stone',give_qty:5,want:'food',want_qty:8};
test('Counteroffer changes owner and ID. Acceptance is once only and conserves supplies',t=>{
 const {a,b,c,act,offers,player}=setup(t);
 act(a,b,'offer',goods);
 const prior=offers(b)[0];assert.deepEqual(terms(prior,true),{give:'food',give_qty:8,want:'stone',want_qty:5});
 assert.equal(offers(c).length,0);
 const counter={...terms(prior,true),give_qty:7,id:prior.id};
 assert.throws(()=>act(a,b,'counter',counter));
 assert.throws(()=>act(c,a,'counter',counter));
 act(b,a,'counter',counter);
 assert.throws(()=>act(b,a,'accept',{id:prior.id}));
 const {id}=offers(a)[0];
 assert.notEqual(id,prior.id);
 assert.throws(()=>act(a,b,'accept',{id}),/Refresh/);
 assert.throws(()=>act(a,b,'accept',{id,...goods}),/Refresh/);
 act(a,b,'accept',{id,...terms(offers(a)[0],true)});
 assert.deepEqual([player(a).stone,player(a).food,player(b).stone,player(b).food],[41,57,51,43]);
 assert.throws(()=>act(a,b,'accept',{id}));
});
test('Invalid terms, insufficient stocks and full storage leave both parties safe',t=>{
 const {a,b,act,db,offers,player}=setup(t);
 for(const give_qty of [0,-1,1.5,31,'3',null])assert.throws(()=>act(a,b,'offer',{...goods,give_qty}));
 assert.throws(()=>act(a,b,'offer',{...goods,want:'stone'}));
 act(a,b,'offer',goods);const {id}=offers(b)[0];
 db.prepare('UPDATE players SET stone=1 WHERE id=?').run(a);
 assert.throws(()=>act(b,a,'accept',{id,...terms(goods,true)}),/supplies|room/);
 db.prepare('UPDATE players SET stone=100 WHERE id=?').run(b);
 assert.throws(()=>act(b,a,'accept',{id,...terms(goods,true)}),/supplies|room/);
 assert.equal(player(b).food,50);assert.equal(offers(b).length,1);
 act(a,b,'cancel',{id});assert.equal(offers(b).length,0);
});
test('Alliances protect both ways and can end without cancelling a trade',t=>{
 const {a,b,c,act,offers,player,db}=setup(t);
 assert.throws(()=>act(a,c,'pact'),/House/);
 act(a,b,'pact');const {id}=offers(b)[0];act(b,a,'accept',{id});
 for(const [x,y] of [[a,b],[b,a]])assert.match(raidCheck(db,player(x),player(y),time),/alliance/);
 act(b,a,'offer',goods);
 act(a,b,'cancel',{id});assert.equal(offers(a)[0].kind,'offer');
 assert.doesNotMatch(raidCheck(db,player(b),player(a),time)||'',/alliance/);
});

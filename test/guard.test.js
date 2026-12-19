import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,copyFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openDb} from '../server/db.js';
import {backupNow} from '../server/backup.js';
import * as boards from '../server/boards.js';
import * as game from '../server/game.js';
import * as raid from '../server/raid.js';
import {shortfall,guardNote} from '../public/today.js';
const day=86400000,start=boards.EPOCH;
function seat(db,kind){
 const ids=Array.from({length:8},(_,i)=>db.prepare('INSERT INTO players(email,created_at,settled_at) VALUES (?,?,?)').run(i+'@example.test',start,start).lastInsertRowid);
 const board=boards.create(db,ids[0],kind,start);
 ids.forEach((id,i)=>boards.join(db,id,board.id,['atlas','azaes','mneseus','gadeirus'][i%4],'Seat '+i,start));
 assert.equal(boards.get(db,board.id).status,'live');
 return ids;
}
test('Civilization protects opening villages in both directions, but strongholds remain available',t=>{
 const db=openDb(':memory:');t.after(()=>db.close());
 const [a,b]=seat(db,'slow'),player=id=>game.getPlayer(db,id);
 const at=start+2*day-1;
 assert.equal(raid.villageGuard(db,player(a),at),'opening');
 assert.match(raid.targets(db,a,at).find(x=>x.id===b).why,/day 3/);
 assert.throws(()=>raid.start(db,b,a,at),/day 3/);
 assert.equal(raid.villageGuard(db,player(b),at+1),'open');
 const npc=raid.targets(db,a,at).find(x=>x.npc);
 assert.equal(npc.why,null);
 const r=raid.start(db,a,npc.id,at);
 raid.finish(db,r.id,a,at);
 assert.equal(raid.villageGuard(db,player(a),at),'opening');
});
test('One launch per target survives retreat, snapshot, restore and restart, then clears at dawn',t=>{
 const dir=mkdtempSync(join(existsSync(tmpdir())?tmpdir():process.cwd(),'guard-'));
 const path=join(dir,'game.db'),copy=join(dir,'restored.db');
 let db=openDb(path);t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
 const ids=seat(db,'slow'),[a,b,c]=ids,at=start+day*2+500;
 for(const id of ids)game.settle(db,id,at);
 const r=raid.start(db,a,b,at);
 const stock=()=>{const p=game.getPlayer(db,c);return [p.food,p.timber,game.movesLeft(p,at)];};
 const before=stock();
 assert.throws(()=>raid.start(db,c,b,at),/until dawn/);
 assert.deepEqual(stock(),before);
 raid.finish(db,r.id,a,at);
 assert.match(raid.targets(db,c,at).find(x=>x.id===b).why,/until dawn/);
 const view=()=>ids.map(id=>[game.getPlayer(db,id),game.cellsOf(db,id)]);
 const saved=view();
 const backup=backupNow(db,path);
 db.close();copyFileSync(backup,copy);db=openDb(copy);
 assert.equal(db.prepare('pragma integrity_check').get().integrity_check,'ok');
 assert.deepEqual(db.prepare('pragma foreign_key_check').all(),[]);
 assert.deepEqual(view(),saved);
 assert.equal(raid.villageGuard(db,game.getPlayer(db,b),at),'recovering');
 assert.throws(()=>raid.start(db,c,b,at),/until dawn/);
 assert.ok(raid.start(db,c,b,start+3*day).id);
});
test('Fast boards keep their own day-one rules',()=>{
 for(const kind of ['live','quick']){
   const db=openDb(':memory:');
   try{
     const [a,b]=seat(db,kind);
     assert.equal(raid.villageGuard(db,game.getPlayer(db,b),start),null);
     assert.equal(raid.raidCheck(db,game.getPlayer(db,a),game.getPlayer(db,b),start),null);
   }finally{db.close();}
 }
});
test('Shortfall describes outstanding supplies, including rebuilding costs',()=>{
 assert.equal(shortfall({timber:45,food:10},{timber:12.5,food:10}),'33 more timber');
 assert.equal(shortfall({ore:1},{ore:0}),'1 more orichalcum');
 assert.equal(shortfall({stone:2},{stone:2}),'');
 assert.match(guardNote('recovering',false),/until dawn/);
 assert.match(guardNote('open',true),/Peaceful/);
});

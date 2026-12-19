// Controlled 28-day comparison. No bot turns, raids, gifts or resource edits.
import {openDb} from '../server/db.js';
import * as game from '../server/game.js';
import * as boards from '../server/boards.js';
import {HOUSES} from '../server/world.js';
import assert from 'node:assert/strict';
const start=Date.UTC(2026,11,11,20),day=86400000;
for(const interval of [0,1,2,7]){
 const db=openDb(':memory:');
 const ids=HOUSES.map(({id})=>db.prepare('INSERT INTO players(email,created_at,settled_at) VALUES (?,?,?)').run(id+'@example.test',start,start).lastInsertRowid);
 const b=boards.create(db,ids[0],'slow',start);
 ids.forEach((id,i)=>boards.join(db,id,b.id,HOUSES[i].id,'Keeper '+i,start));
 boards.start(db,b.id,start);
 for(const id of ids){
   let built=0, visits=0;
   for(let d=0;d<28;d++){
     if(!interval||d%interval)continue;
     const now=boards.EPOCH+d*day+1000;
     const p=game.settle(db,id,now);visits++;
     if(d===0)game.placeBlock(db,id,5,0,'home',now);
     if(d>=interval&&!game.floodPreview(db,id,now).shelter&&p.stone>=8&&p.timber>=4)game.placeBlock(db,id,6,0,'shelter',now);
     const stock=game.getPlayer(db,id);
     for(let i=0;i<6&&stock.stone>0;i++){
       if(game.floodPreview(db,id,now).wallHeld)break;
       if(game.getPlayer(db,id).stone<game.SEAWALL_COST)break;
       game.fortify(db,id,now);built++;
     }
   }
   game.settle(db,id,boards.floodAt(b)+30000);
   const rows=db.prepare('select data from monuments where pid=?').all(id);
   assert.equal(rows.length,1);
   const {house,tier,outcome:o}=JSON.parse(rows[0].data);
   assert.equal(o.saved,game.getPlayer(db,id).villagers);
   console.log(house,visits,built,o.wallHeld,tier);
 }
 db.close();
}

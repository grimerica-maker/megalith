import { originalIsland,TERRAIN,isOffshore } from './world.js';
import { island } from './game.js';
import { isSite } from './works.js';
import { isSite as expedition } from './expeditions.js';

// Only old coordinates that no longer work are relocated. Also migrate island saves parked in a match.
export function migrateCoast(db){
 if(db.prepare("SELECT 1 FROM sqlite_master WHERE name='coast_v3'").get())return;
 const old=originalIsland(),taken=new Set();
 const tile=(x,y)=>island[y*64+x];
 const key=(p,x,y)=>[p.board_id||0,x,y].join('/');
 const players=db.prepare('SELECT * FROM players WHERE plot_x IS NOT NULL').all();
 const saved=db.prepare('SELECT * FROM island_saves').all().map(r=>({...r,save:JSON.parse(r.data)}));
 for(const p of [...players,...saved.map(r=>r.save.player)])taken.add(key(p,p.plot_x,p.plot_y));
 const nearest=(x,y,ok)=>island.filter(t=>ok(t)&&!isOffshore(t.x,t.y)).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
 function relocate(p,crews){
   const x=p.plot_x,y=p.plot_y;
   if(tile(x,y)?.terrain==='water'||isOffshore(x,y)){
     const dest=nearest(x,y,t=>t.region===tile(x,y).region&&['grass','sand'].includes(t.terrain)&&!isSite(t.x,t.y)&&!expedition(t.x,t.y)&&!taken.has(key(p,t.x,t.y)));
     if(!dest)throw Error('Cannot relocate settlement safely');
     p.plot_x=dest.x;p.plot_y=dest.y;taken.add(key(p,dest.x,dest.y));
   }
   const used=new Set();
   for(const c of crews){
     const terrain=old[c.y*64+c.x]?.terrain;
     if(!TERRAIN[terrain]?.yields) continue;
     const dest=nearest(c.x,c.y,t=>t.region===p.house&&t.terrain===terrain&&!used.has(t));
     if(!dest)throw Error('Cannot relocate crew safely');
     c.x=dest.x;c.y=dest.y;used.add(dest);
   }
 }
 db.exec('BEGIN IMMEDIATE');
 try{
   for(const p of players){
     const crews=db.prepare('SELECT * FROM crews WHERE player_id=?').all(p.id);
     relocate(p,crews);
     db.prepare('UPDATE players SET plot_x=?,plot_y=? WHERE id=?').run(p.plot_x,p.plot_y,p.id);
     db.prepare('DELETE FROM crews WHERE player_id=?').run(p.id);
     for(const c of crews)db.prepare('INSERT INTO crews(player_id,x,y,villagers) VALUES(?,?,?,?)').run(p.id,c.x,c.y,c.villagers);
   }
   for(const r of saved){
     relocate(r.save.player,r.save.rows.crews);
     db.prepare('UPDATE island_saves SET data=? WHERE player_id=?').run(JSON.stringify(r.save),r.player_id);
   }
   db.exec('CREATE TABLE coast_v3(version INTEGER);COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e;}
}

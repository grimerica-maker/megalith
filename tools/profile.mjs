// Server-only, deterministic fixtures. Copy this harness unchanged to compare releases.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {openDb} from '../server/db.js';
import {joinHouse, worldView} from '../server/game.js';
import {ensureStrongholds} from '../server/priesthood.js';
import * as raid from '../server/raid.js';
import {simulateStrike,levelOf} from '../server/strike.js';

const now=Date.parse('2026-12-11T18:00Z');
const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version;
const samples={}, checksum=createHash('sha256');
function capture(out){checksum.update(JSON.stringify(out));}
function measure(name,trial,fn){
  const start=performance.now(), result=fn(), dt=performance.now()-start;
  if(trial>=0) (samples[name]??=[]).push(dt);
  return result;
}
const db=openDb(':memory:');
const person=db.prepare("INSERT INTO players(email,name,house,plot_x,plot_y,created_at,settled_at) VALUES (?,?,'atlas',?,?,?,?)");
const build=db.prepare('INSERT INTO plot_blocks(player_id,bx,by,kind) VALUES (?,?,?,?)');
const town=[];
for(let x=0;x<12;x++){
  town.push({bx:x,by:0,kind:x<2?'seawall':x===10?'banner':'home'});
  if(x!==10)town.push({bx:x,by:1,kind:x<2?'seawall':x===6?'temple':'wall_stone'});
}
for(let i=0;i<128;i++){
  const id=person.run(i+'@example.test','House '+i,i%16,Math.floor(i/16),now,now).lastInsertRowid;
  for(const b of town)build.run(id,b.bx,b.by,b.kind);
}
for(let i=-10;i<100;i++){
  const world=measure('island128',i,()=>worldView(db,now));
  assert.equal(world.plots.length,128);
  if(i===0) capture(world);
}
db.close();
for(let i=-2;i<9;i++){
  const trial=openDb(':memory:');
  const pid=trial.prepare('INSERT INTO players(email,created_at,settled_at) VALUES (?,?,?)').run('test@example.test',now,now).lastInsertRowid;
  joinHouse(trial,pid,'Ena','atlas',now);
  trial.prepare('UPDATE players SET stone=50,food=50,timber=50,ore=5 WHERE id=?').run(pid);
  ensureStrongholds(trial,now);
  const npc=trial.prepare('SELECT id FROM players WHERE npc=1 ORDER BY id LIMIT 1 OFFSET 1').get();
  let r=raid.start(trial,pid,npc.id,now,{practice:true});
  trial.prepare('UPDATE raids SET seed=123 WHERE id=?').run(r.id);
  const responses=[];
  measure('raidTotal',i,()=>{
    while(r.status==='live'){
      assert.ok(responses.length<r.shotsTotal);
      r=measure('shot',i,()=>raid.shoot(trial,r.id,pid,0.65,0.72,now));
      responses.push(r);
    }
  });
  assert.ok(r.result);
  if(i===0){
    capture(responses);
    capture(raid.view(trial,r.id,pid,true));
    capture(trial.prepare('SELECT id,food,stone,timber,ore,secrets FROM players ORDER BY id').all());
    capture(trial.prepare('SELECT * FROM plot_blocks ORDER BY player_id,bx,by').all());
  }
  trial.close();
}
for(let i=-3;i<20;i++){
  const level=levelOf(town);
  const result=measure('flood',i,()=>simulateStrike(level,{kind:'surge',height:4,side:'left',flood:true},77,false));
  if(i===0) capture(result);
}
for(const ev of [{kind:'surge',height:4,side:'left',flood:true},{kind:'surge',height:2,side:'right'},{kind:'quake',amp:0.2},{kind:'fire',stones:9}]){
  capture(simulateStrike(levelOf(town),ev,77,true));
}
const report={version,node:process.version,outputDigest:checksum.digest('hex'),milliseconds:{}};
for(const [name,times] of Object.entries(samples)){
  times.sort((a,b)=>a-b);
  const quantile=q=>Number(times[Math.ceil(q*times.length)-1].toFixed(2));
  report.milliseconds[name]={count:times.length,median:quantile(.5),p95:quantile(.95)};
}
console.log(JSON.stringify(report,null,2));

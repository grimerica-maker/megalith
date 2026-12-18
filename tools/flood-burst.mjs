import {fairQueue} from '../server/queue.js';
const schedule=process.argv.includes('--batch')?setImmediate:fairQueue();
// Disposable on-disk database. All requests arrive in the same event-loop turn.
import {mkdtempSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {openDb} from '../server/db.js';
import {applyFlood} from '../server/game.js';
import assert from 'node:assert/strict';
const count=Number(process.argv[2]||256);
assert(Number.isInteger(count)&&count>=1&&count<=2000);
const folder=mkdtempSync(resolve('burst-'));
const db=openDb(resolve(folder,'trial.db'));
const now=Date.now();
try {
 const add=db.prepare('INSERT INTO players(id,email,name,house,created_at,settled_at,villagers,food,timber,stone) VALUES (?,?,?,?,?,?,9,80,60,50)');
 const build=db.prepare('INSERT INTO plot_blocks(player_id,bx,by,kind) VALUES (?,?,?,?)');
 db.exec('BEGIN');
 let blocks=0;
 for(let i=1;i<=count;i++){
  add.run(i,i+'@example.test','Test '+i,['atlas','mneseus','azaes','gadeirus'][i%4],now,now);
  for(let x=0;x<12;x++){
   const wall=x<1+i%3;
   const height=wall?1+i%6:x===10?1:1+(i+x)%3;
   for(let y=0;y<height;y++){
    build.run(i,x,y,wall?'seawall':x===10?'banner':['home','wall_stone','tower','granary','workshop','temple'][(x+y+i)%6]);blocks++;
   }
  }
 }
 db.exec('COMMIT');
 const start=performance.now(),queue=[],cost=[];
 let peak=0,lag=0,last=start;
 const pulse=setInterval(()=>{const t=performance.now();lag=Math.max(lag,t-last-10);last=t;},10);
 try{
  await Promise.all(Array.from({length:count},(_,k)=>new Promise((done,fail)=>schedule(()=>{
   const t=performance.now();
   try{
    db.exec('BEGIN IMMEDIATE');applyFlood(db,k+1,1,now);db.exec('COMMIT');
    const stop=performance.now();cost.push(stop-t);queue.push(stop-start);
    peak=Math.max(peak,process.memoryUsage().rss);done();
   }catch(e){fail(e);}
  }))));
  await new Promise(r=>setTimeout(r,20));
 }finally{clearInterval(pulse);}
 const elapsed=queue.at(-1);
 for(const table of ['season_results','monuments'])assert.equal(db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n,count);
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 const pct=(a,p)=>Math.round(a.toSorted((a,b)=>a-b)[Math.ceil(p*a.length)-1]);
 console.log(JSON.stringify({node:process.version,count,blocks,elapsedMs:Math.round(elapsed),perSecond:+(1000*count/elapsed).toFixed(1),p50Ms:pct(cost,.5),p95Ms:pct(cost,.95),p95IncludingQueueMs:pct(queue,.95),maxTimerDelayMs:Math.round(lag),peakSampledRssMiB:Math.round(peak/1048576),integrity:'ok'},null,2));
}finally{db.close();rmSync(folder,{recursive:true,force:true});}

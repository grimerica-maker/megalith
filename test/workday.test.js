import test from 'node:test';
import assert from 'node:assert/strict';
import {roster,worker,output} from '../public/workday.js';
const m={villagers:4,crews:[{res:'timber',villagers:2},{res:'stone',villagers:0},{res:'food',villagers:1}],
 income:{food:.5,timber:.75},eats:.25,storeCap:100,resources:{food:15,timber:100}};
test('Workforce reflects assignments without changing the settlement',()=>{
 const before=structuredClone(m);
 assert.deepEqual(roster(m),['timber','timber','food','idle']);
 assert.match(output(m,'food'),/\+6 food.*after meals/);
 assert.match(output(m,'timber'),/Storage full.*18 timber/);
 assert.deepEqual(m,before);
});
test('Active crews work, carry cargo and return while idle villagers never produce',()=>{
 for(const job of ['stone','timber','food','ore','idle']){
   const poses=Array.from({length:160},(_,i)=>worker(job,1,i/10,false));
   assert.equal(poses.some(p=>p.work),job!=='idle');
   assert.equal(poses.some(p=>p.load),job!=='idle');
   assert.ok(poses.every(p=>p.x>=0&&p.x<1050&&p.y<630&&!(p.load&&p.work)));
 }
});
test('Hunger pauses non-food crews and preserves harvests',()=>{
 assert.equal(worker('food',0,0,true).work,true);
 assert.equal(worker('ore',0,0,true).state,'Waiting for food');
 assert.match(output({...m,hungry:true},'timber'),/paused/);
});

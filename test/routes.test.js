import {test} from 'node:test';
import assert from 'node:assert/strict';
import {travel,chart} from '../public/routes.js';
import {fairQueue} from '../server/queue.js';
test('All harbour positions are reachable with different combat decisions',()=>{
 for(let seed=0;seed<63;seed++){
  const map=chart(true,seed);
  const end=map.end-4;
  const course='RRRRRRFRRRPRRR'+(end<0?'U':'D').repeat(Math.abs(end));
  const trip=travel(map,course);
  assert.equal(trip.won,true);assert.equal(trip.hp,2);assert.equal(trip.bonus,7);
  assert.equal(travel(map,course+'U'),null);
 }
});
test('Reefs, hull loss, repeated cargo, illegal commands and forced encounters',()=>{
 const map=chart(true,1);
 assert.equal(travel(map,'L'.repeat(2)),null);
 assert.equal(travel(map,'U'.repeat(101)),null);
 assert.equal(travel(map,'P'),null);
 assert.equal(travel(map,'RRLR').bonus,3);
 assert.equal(travel(map,'RRRRRR').pending,true);
 assert.equal(travel(map,'RRRRRRR'),null);
 assert.equal(travel(map,'RRRRLRLRLR').hp,0);
 assert.equal(travel(map,'RRRRLRLRLRL'),null);
 assert.equal(travel(map,'RDDDD'),null);
});
test('Buried buildings reflect the saved skyline. Seals cannot be collected twice',()=>{
 const map=chart(false,5,[[0,1,'tower'],[4,2,'home']]);
 assert.equal(map.at(2,6),'tower');assert.equal(map.at(6,5),'home');
 assert.equal(travel(map,'RRR'),null);
 assert.equal(travel(map,'UURRLR').keys,1);
 const trip=travel(map,'UURRRRRUDDDDDRRRUUUURRRRDD');
 assert.equal(trip.bonus,1);assert.equal(trip.won,true);
});
test('The job queue survives a failed request and lets timers run between jobs',async()=>{
 const run=fairQueue(),log=[];
 const first=run(()=>{log.push(1);setImmediate(()=>log.push(2));throw Error('test');});
 const second=run(()=>log.push(3));
 await assert.rejects(first);await second;assert.deepEqual(log,[1,2,3]);
});

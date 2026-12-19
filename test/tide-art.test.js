import test from 'node:test';
import assert from 'node:assert/strict';
import {framing,evacuation} from '../public/flood-timeline.js';

test('Evacuation starts in waves, runs inland and rewinds exactly',()=>{
 for(let i=0;i<32;i++){
   const x=t=>evacuation(i,t,3);
   assert.equal(x(5),3);
   assert.ok(x(10)>x(7));
   assert.equal(x(4),3);
 }
 assert.ok(evacuation(0,6,3)>evacuation(4,6,3));
});
test('Both orientations frame the stair, horizon crest and returning survivors',()=>{
 for(const portrait of [true,false]){
   const visible=(t,x)=>{
     const {centre,zoom}=framing(t,portrait);
     return Math.abs(x-centre)*zoom<=10.5;
   };
   assert.ok(visible(14,-4.68)&&visible(14,0));
   assert.ok(visible(20,-4)&&visible(20,0));
   assert.ok(visible(48,0)&&visible(48,12));
   assert.deepEqual(framing(60,portrait),framing(55,portrait));
 }
});
test('Scenic camera remains continuous across all eight chapter cuts',()=>{
 for(const portrait of [true,false]){
   let old=framing(0,portrait);
   for(let i=1;i<=600;i++){
     const f=framing(i/10,portrait);
     assert.ok(Math.abs(f.centre-old.centre)<.3);
     assert.ok(Math.abs(f.zoom-old.zoom)<.04);
     old=f;
   }
 }
});

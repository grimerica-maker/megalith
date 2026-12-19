import {test} from 'node:test';
import assert from 'node:assert/strict';
import {followPoint,trailPoint} from '../public/siege-art.js';

test('Impact stays framed after ricochet and projectile removal',()=>{
 const hit=[-.3,1.2];
 assert.equal(followPoint(-16,6,[12,2],hit),.7);
 assert.equal(followPoint(-16,6,null,hit),.7);
 assert.equal(followPoint(-16,6,null,null),6);
});
test('Flight leads the projectile within the battlefield',()=>{
 assert.equal(followPoint(-16,6,[-10,4]),-8);
 assert.equal(followPoint(-16,6,[-25,0]),-16);
 assert.equal(followPoint(-16,6,[24,2]),6);
});
test('Wake is bounded, independent from recorded poses and clears at contact',()=>{
 let trail=[];
 for(let i=0;i<100;i++)trail=trailPoint(trail,[i,1,0]);
 assert.equal(trail.length,9);
 const pose=[100,2,1];
 trail=trailPoint(trail,pose);pose[1]=0;
 assert.deepEqual(trail.at(-1),[100,2]);
 assert.deepEqual(trailPoint(trail,null),[]);
});

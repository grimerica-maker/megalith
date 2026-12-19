import test from 'node:test';
import assert from 'node:assert/strict';
import {openingKey,milestones} from '../public/first-steps.js';
const world={buildings:{home:{cost:{stone:2,timber:4}},shelter:{cost:{stone:8,timber:4}}}};
function player(){
 return {id:3,house:'atlas',boardId:5,dayClock:{day:1},dragon:{season:1},movesLeft:0,
   villagers:4,housing:5,nextRecruitCost:13,resources:{stone:23,timber:17,food:22},
   blocks:[],civ:{stage:2,tech:[],tree:{sail:[2,null,6,6,0]}}};
}
test('First steps belong to the player and season, independent of dawn',()=>{
 const m=player(),key=openingKey(m);
 m.dayClock.day=2;assert.equal(openingKey(m),key);
 for(const patch of [{id:2},{boardId:2},{dragon:{season:2}}])assert.notEqual(openingKey({...m,...patch}),key);
 for(const patch of [{tutorial:{}},{board:{status:'done'}},{civ:null}])assert.equal(openingKey({...m,...patch}),null);
});
test('The opening checklist reads real costs and never spends supplies or moves',()=>{
 const m=player(),before=structuredClone(m);
 const goals=milestones(m,world);
 assert.deepEqual(goals.map(t=>t.go),['recruit','build:shelter','research']);
 assert.match(goals[0].text,/13 food/);assert.deepEqual(m,before);
 m.resources.stone=5;m.housing=4;
 const [people,refuge,sea]=milestones(m,world);
 assert.equal(people.go,'build:home');assert.equal(refuge.go,'gather');assert.match(sea.text,/1 stone/);
 m.blocks.push({kind:'shelter'});m.villagers++;m.civ.tech.push('sail');
 assert.ok(milestones(m,world).every(t=>t.done));
});

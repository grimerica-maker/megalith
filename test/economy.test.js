import test from 'node:test';
import assert from 'node:assert/strict';
import {outlook,research} from '../public/economy.js';
import {stageFromCounts,progress} from '../server/civilization.js';
test('Stage requirements include a standing sacred building and three hauls',()=>{
 const p=progress([{kind:'banner'},{kind:'ruin'},{kind:'observatory'}],3);
 assert.equal(p.blocks,1);assert.equal(p.sacred,true);
 assert.deepEqual(p.thresholds.map(n=>stageFromCounts(n,true,3)),[1,2,3,4,5]);
 assert.equal(stageFromCounts(14,false,3),3);
 assert.equal(stageFromCounts(14,true,2),4);
});
test('Forecast stops work at starvation and respects storage and excess loot',()=>{
 const p={income:{stone:1,timber:1,ore:1},eats:1,resources:{food:6,stone:2,timber:98,ore:120},storeCap:100};
 const v=outlook(p);
 assert.equal(v.short,true);
 assert.deepEqual(v.stocks.map(x=>x.end),[0,8,100,120]);
 assert.equal(p.resources.food,6);
});
test('Research checks rank, prerequisite, cost and learned state',()=>{
 const p={civ:{tree:{sail:[2,null,6,6,0,'Sailing'],stars:[2,'sail',6,4,1]},tech:[],stage:1,stages:['Camp','Village']},resources:{stone:5,timber:4,ore:1}};
 const status=()=>research(p,'stars').reason;
 assert.equal(status(),'Reach Village');p.civ.stage++;
 assert.match(status(),/Sailing|sail/);p.civ.tech.push('sail');
 assert.match(status(),/1 stone/);p.resources.stone++;
 assert.equal(status(),'');p.civ.tech.push('stars');assert.equal(status(),'Learned');
});

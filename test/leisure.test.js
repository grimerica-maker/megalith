import test from 'node:test';
import assert from 'node:assert/strict';
import {challenge,deck,matchGame,best} from '../public/leisure.js';
test('daily cards stay fixed until dawn and scores belong to one world and player',()=>{
 const me={id:1,boardId:2,dragon:{season:1},dayClock:{day:1}};
 const a=challenge(me);
 assert.deepEqual(challenge(me),a);
 for(const update of [{id:3},{boardId:4},{dragon:{season:2}},{dayClock:{day:2}}]){
 const b=challenge({...me,...update});assert.notEqual(b.key,a.key);assert.notDeepEqual(deck(a.seed),deck(b.seed));
 }
});
test('all six pairs are playable, duplicate picks and mismatches cannot award pairs',()=>{
 for(let seed=0;seed<100;seed++){
  const g=matchGame(seed);
  g.flip(0);assert.equal(g.flip(0),null);
  assert.equal(g.flip(g.cards.findIndex(x=>x!==g.cards[0])).match,false);
  for(let i=0;i<6;i++){
   const a=g.cards.indexOf(i),b=g.cards.lastIndexOf(i);
   g.flip(a);const result=g.flip(b);
   assert.equal(result.won,i===5);assert.equal(result.turns,i+2);assert.equal(g.flip(a),null);
  }
 }
});
test('scores keep the lowest turn count, separate practice voyages and tolerate unavailable storage',()=>{
 const data=new Map();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}});
 try{assert.equal(best('pairs',9),9);assert.equal(best('pairs',13),9);assert.equal(best('pairs',6),6);assert.equal(best('pairs/sea',20),20);}
 finally{delete globalThis.localStorage;}
 assert.equal(best('pairs',7),7);
});

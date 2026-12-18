import test from 'node:test';
import assert from 'node:assert/strict';
import {forecast,battery,DT} from '../public/ballistics.js';
import {AMMO,CATAPULT,simulate,windOf} from '../server/raid.js';
import {STEP} from '../server/physics.js';
import {fortressFor,keepers,LAYOUTS_FOR_TEST} from '../server/priesthood.js';
import {hpOf} from '../server/settlement.js';

function levelFor(rows,keeper=null){
  const raw=rows.map(([bx,by,kind])=>({bx,by,kind}));
  const cells=raw.map((c,id)=>({...c,id,hp:hpOf(raw,c)}));
  return {rules:2,keeper,cells,byId:Object.fromEntries(cells.map(c=>[c.id,c]))};
}
const miss={angle:1.2,power:.12,ammo:'boulder'};
test('Twelve keeper layouts keep their inventory, support and open banner tile',()=>{
  const layouts=new Set();
  for(const house in keepers)for(const tier of LAYOUTS_FOR_TEST){
    const rows=fortressFor(house,tier);
    assert.deepEqual(rows.map(r=>r[2]).sort(),tier.map(r=>r[2]).sort());
    const taken=new Set();
    for(const [x,y] of rows){
      assert.ok(x>=0 && x<10 && y>=0 && y<8);
      assert.ok(!taken.has(x+','+y));
      if(y)assert.ok(taken.has(x+','+(y-1)));
      taken.add(x+','+y);
    }
    layouts.add([...taken].join('|'));
    const level=levelFor([...rows,[10,0,'banner']],house);
    const r=simulate(level,[miss],123,true);
    assert.deepEqual(r.destroyed,[]);
    assert.deepEqual(r.wear,{});
    assert.equal(r.records[0].engine,null);
    assert.equal(r.records[0].towersFiring,2);
  }
  assert.equal(layouts.size,12);
});
test('Flight guide follows authoritative contact under wind for every ammo type',()=>{
  assert.equal(DT,STEP);
  const level=levelFor(Array.from({length:6},(_,y)=>[1,y,'wall_stone']));
  for(const seed of [1,123,7,15])for(const ammo in AMMO){
    const shot={ammo,power:.39,angle:42*Math.PI/180};
    const path=forecast({level,catapult:CATAPULT,wind:windOf(seed),rules:2},shot,AMMO[ammo],new Map(),new Set());
    const rec=simulate(level,[shot],seed,true).records[0];
    const [tick,,x,y]=rec.events.find(e=>e[1]==='land');
    assert.ok(Math.hypot(x-path.x,y-path.y)<.14,JSON.stringify({seed,ammo,x,y,pathX:path.x,pathY:path.y}));
    if(ammo==='firepot')assert.ok(rec.frames.filter(f=>f[0]>=tick).every(f=>!f[1].some(c=>c[0]==='p')));
  }
});
test('Battery rotates, loses destroyed shooters and replays the same return fire',()=>{
  const cells=[[1,0,'tower'],[4,0,'tower'],[7,0,'tower'],[10,0,'banner']];
  const level=levelFor(cells,'atlas');
  assert.deepEqual(battery(level.cells,new Set(),1),[2,0]);
  level.cells[0].hp=.01;
  const shot={angle:.38,power:.44,ammo:'boulder'};
  const sim=simulate(level,[shot,miss],123,true);
  assert.ok(sim.destroyed.includes(0));
  assert.deepEqual(sim.records[0].battery,[1]);
  assert.ok(sim.records[1].engine);
  assert.deepEqual(sim,simulate(level,[shot,miss],123,true));
  const prior=levelFor(cells);delete prior.keeper;delete prior.rules;
  const legacy=simulate(prior,[miss],7,true).records[0];
  assert.equal(legacy.towersFiring,3);
  assert.ok(legacy.engine);
});

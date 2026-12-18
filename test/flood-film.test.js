import test from 'node:test';
import assert from 'node:assert/strict';
import {chapter,filmTick,recording} from '../public/flood-timeline.js';
import {levelOf,simulateStrike} from '../server/strike.js';

test('All eight chapters open on cue and the last destruction precedes the chronicle',()=>{
  [0,5,10,15,20,30,40,50].forEach((at,i)=>{
    assert.equal(chapter(at),i);
    if(i)assert.equal(chapter(at-.01),i-1);
  });
  assert.equal(filmTick(19.99,525),-1);
  assert.equal(filmTick(20,525),0);
  assert.equal(filmTick(40,525),318);
  for(const end of [0,150,525,719]){
    let prev=-1;
    for(let j=0;j<=600;j++){
      const tick=filmTick(j/10,end);
      assert.ok(tick>=prev&&tick<=end);prev=tick;
    }
    assert.equal(filmTick(49,end),end);
  }
});

for(const side of ['left','right'])for(const strong of [false,true]){
  test('Seeking preserves '+side+' Flood outcome with '+(strong?'high walls':'exposed homes'),()=>{
    const raw=[];
    for(let x=0;x<10;x++){
      const wall=strong&&x<3;
      for(let y=0;y<(wall?5:1);y++)raw.push({bx:side==='left'?x:11-x,by:y,kind:wall?'seawall':'home'});
    }
    const level=levelOf(raw),event={kind:'surge',flood:true,side,height:strong?3:7};
    const sim=simulateStrike(level,event,123,true);
    const d={record:sim.record,lost:sim.lost,level,event};
    const original=JSON.stringify(d);
    const at=recording(d),early=at(6),impact=at(26),end=at(50);
    assert.equal(early.poses.size,raw.length);assert.equal(early.water,null);
    assert.equal(impact.water[0],event.height);
    assert.deepEqual(end.gone,new Set(sim.lost));
    assert.equal(end.water[0],0);
    assert.equal(end.poses.size+end.gone.size,raw.length);
    assert.equal(sim.flooded===0,strong);
    if(!strong)assert.ok(end.gone.size>0);
    assert.deepEqual(at(26),impact);assert.deepEqual(at(6),early);
    assert.deepEqual(at(59),end);
    assert.equal(JSON.stringify(d),original);
  });
}

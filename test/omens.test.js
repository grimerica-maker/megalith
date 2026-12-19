import test from 'node:test';
import assert from 'node:assert/strict';
import {omenDay,horizon,signs} from '../public/omens.js';
const live={house:'atlas',board:{kind:'slow',status:'live'},dayClock:{day:28,days:28}};
test('omens exclude onboarding, other boards and invalid dates',()=>{
 for(const change of [{tutorial:{}},{board:{status:'done',kind:'slow'}},{board:{status:'live',kind:'fast'}},{dayClock:{days:28,day:29}},{house:null}])
   assert.equal(omenDay({...live,...change}),0);
 horizon(null,390,844,160,0,0);
});
test('settled days select one of four skies without changing saves',()=>{
 const seen=new Set();
 for(let day=1;day<=28;day++){
   const player=Object.freeze({...live,dayClock:Object.freeze({day,days:28})});
   assert.equal(omenDay(player),day);
   seen.add(signs[Math.floor((day-1)/7)]);
 }
 assert.equal(seen.size,4);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {density,validated,change,prefs} from '../public/preferences.js';

test('Old devices keep stock volume with no new setting or invalid data',()=>{
 const defaults={music:100,ambience:100,effects:100,saver:false};
 assert.deepEqual(validated(null),defaults);
 assert.deepEqual(validated({music:Infinity,effects:'0',saver:'true'}),defaults);
});
test('Independent volume channels clamp levels and allow silence',()=>{
 assert.deepEqual(validated({effects:150,music:-40,ambience:52.3,saver:true}),
 {effects:100,music:0,ambience:52,saver:true});
});
test('Blocked local storage does not disable live controls',()=>{
 change('effects',45);change('saver',true);
 assert.equal(prefs.effects,45);assert.equal(prefs.saver,true);
 change('effects',100);change('saver',false);
});
test('Saver reduces high-density rendering without changing CSS coordinates',()=>{
 assert.equal(density(390,844,3,false),2);
 assert.equal(density(390,844,3,true),1);
 assert.equal(density(1200,840,1,false),1);
 assert.ok(density(1920,1080,2,false)**2*1920*1080<=3200001);
 assert.equal(density(0,0,2,false),2);
});

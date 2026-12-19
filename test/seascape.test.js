import test from 'node:test';
import assert from 'node:assert/strict';
import {surface,overview} from '../public/seascape.js';
import {paintRelief} from '../public/landscape.js';
import {generateIsland,generateRivers,shores,SIZE} from '../server/world.js';

test('The two wave layers repeat across both edges without a seam',()=>{
 for(let i=-32;i<32;i++){
   const u=i/29,v=i/67,x=surface(u,v);
   assert.ok(Number.isFinite(x));
   assert.ok(Math.abs(x-surface(u+1,v))<1e-10);
   assert.ok(Math.abs(x-surface(u,v-1))<1e-10);
 }
});
test('Fit island keeps every offshore ruin between the controls and HUD',()=>{
 for(const [w,h,top,bottom] of [[390,844,175,114],[320,640,165,132],[1440,900,156,208],[844,390,119,90]]){
   const c=overview(w,h,top,bottom);
   for(const {x,y} of shores){
     const sx=w/2+((x-y)*16-c.x)*c.zoom,sy=h/2+((x+y)*8-c.y)*c.zoom;
     assert.ok(sx>48&&sx<w&&sy>top&&sy<h-bottom);
   }
 }
});
test('Open sea blends into the backdrop and the river pass preserves the board',()=>{
 const tiles=Object.freeze(generateIsland().map(t=>t.terrain));
 const rivers=generateRivers(12900,tiles),snapshot=JSON.stringify(rivers);
 const width=2080,height=1080;
 let data;
 const ctx={canvas:{width,height},createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:img=>{data=img.data;}};
 paintRelief(ctx,{tiles,rivers,size:SIZE},1040,30);
 assert.equal(JSON.stringify(rivers),snapshot);
 let open=0,blend=0;
 for(let i=0;i<tiles.length;i++){
   const x=i%SIZE,y=Math.floor(i/SIZE);
   const a=data[4*((30+(x+y)*8+4)*width+1040+(x-y)*16)+3];
   if(tiles[i]!=='water')assert.equal(a,255);
   else if(a===0)open++;
   else if(a<255)blend++;
 }
 assert.ok(open>300&&blend>100);
});

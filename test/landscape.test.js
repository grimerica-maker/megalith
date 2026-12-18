import test from 'node:test';
import assert from 'node:assert/strict';
import {elevations, paintRelief} from '../public/landscape.js';
import {generateIsland,SIZE} from '../server/world.js';

const tiles=Object.freeze(generateIsland().map(t=>t.terrain));
test('Relief preserves the land and sea classification at every board sample',()=>{
 const field=elevations(tiles,SIZE);
 tiles.forEach((k,i)=>assert.equal(field[i]>0,k!=='water'));
 assert.ok(Math.min(...field)<-3);
 assert.ok(Math.max(...field)>3);
});
test('Relief raster fills all plot centres and generates nearshore surf',()=>{
 let pixels;
 const width=2080,height=1080;
 const ctx={canvas:{width,height},createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:img=>{pixels=img.data;}};
 const masks=[];
 const tides=[0,1].map(i=>({...ctx,putImageData:img=>{masks[i]=img.data;}}));
 const foam=paintRelief(ctx,{size:SIZE,tiles},1040,30,tides);
 for(const mask of masks)assert.ok(mask.some((v,i)=>i%4===3&&v>0));
 assert.ok(foam.length>50);
 for(let i=0;i<tiles.length;i++){
  if(tiles[i]==='water')continue;
  const x=i%64,y=i>>6;
  const at=(30+(x+y)*8+4)*width+1040+(x-y)*16;
  assert.equal(pixels[at*4+3],255);
 }
});

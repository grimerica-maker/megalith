// Static relief layer. Sample the board at tile centres, then project each
// terrain column towards the viewer. Nothing here changes the game grid.
const clamp=x=>Math.max(0,Math.min(1,x));
const lerp=(a,b,f)=>a+(b-a)*f;
const ease=x=>x*x*(3-2*x);
function hash(x,y){
 let h=Math.imul(x,374761393)+Math.imul(y,668265263)|0;
 h=Math.imul(h^(h>>>13),1274126177);
 return ((h^(h>>>16))>>>0)/4294967296;
}
function noise(x,y){
 const i=Math.floor(x),j=Math.floor(y),u=ease(x-i),v=ease(y-j);
 return lerp(lerp(hash(i,j),hash(i+1,j),u),lerp(hash(i,j+1),hash(i+1,j+1),u),v)-.5;
}
function sample(a,n,x,y){
 const i=Math.floor(x),j=Math.floor(y),k=j*n+i;
 return lerp(lerp(a[k],a[k+1],x-i),lerp(a[k+n],a[k+n+1],x-i),y-j);
}
export function elevations(tiles,n){
 const dist=Float32Array.from(tiles,k=>k==='water'?-12:12);
 // Chamfer distance to the opposite material, including narrow inlets.
 for(let pass=0;pass<2;pass++){
  const d=pass?-1:1;
  for(let t=0;t<dist.length;t++){
   const i=pass?dist.length-1-t:t;
   const sign=Math.sign(dist[i]);
   let nearest=Math.abs(dist[i]);
   for(const off of [1,n,n+1,n-1]){
    const j=i-d*off;
    if(j<0||j>=dist.length||Math.abs(i%n-j%n)>1)continue;
    const step=off===1||off===n?1:1.414;
    nearest=Math.min(nearest,sign*dist[j]<0?step*.5:Math.abs(dist[j])+step);
   }
   dist[i]=sign*nearest;
  }
 }
 return dist;
}
const surfaces={
 grass:[141,158,80],farm:[212,165,74],sand:[232,204,144],forest:[62,105,62],
 peak:[134,126,107],quarry:[162,146,115],ore:[162,110,57],water:[224,197,134]
};
export function paintRelief(g,world,ox,oy,tides=[]){
 const n=world.size,{tiles}=world,w=g.canvas.width,h=g.canvas.height;
 const raw=elevations(tiles,n);
 // Round corners without erasing one-cell headlands and channels.
 const shore=raw.map((d,i)=>{
   if(!i||i<n||i>=raw.length-n||i%n===0||i%n===n-1)return d;
   const blend=.5*d+.125*(raw[i-1]+raw[i+1]+raw[i-n]+raw[i+n]);
   return Math.sign(d)*Math.max(.18,Math.abs(blend));
 });
 const masks=tides.map(ctx=>ctx.createImageData(w,h));
 const channels=[0,1,2].map(c=>Float32Array.from(tiles,(k,i)=>{
  if(k==='grass'){
   const east=i%n>=n/2,south=i>=tiles.length/2;
   return (south?(east?[185,126,69]:[127,162,73]):east?[103,157,106]:[158,166,91])[c];
  }
  return surfaces[k][c];
 }));
 const alpine=Float32Array.from(tiles,(k,i)=>k==='peak'?.81+hash(i,30)*.49:k==='quarry'?.21:k==='ore'?.13:0);
 // Cut a low channel through ridges painted over the original river bed.
 const channel=new Float32Array(n*n);
 for(const path of world.rivers||[])for(const [x,y] of path.slice(1))channel[y*n+x]=1;
 const img=g.createImageData(w,h),data=img.data;
 const prev=new Float32Array(w),top=new Int32Array(w).fill(-1);
 const foam=[];
 for(let py=0;py<h;py++){
  let last=0;
  const v=(py-oy)/16-.5;
  const span=Math.ceil(Math.min(v+1,n-v)*32+16);
  for(let px=Math.max(0,ox-span);px<Math.min(w,ox+span);px++){
   const u=(px-ox)/32;
   const warp=noise(px/24,py/13),pebble=noise(px/5,py/3),grain=hash(px,py)-.5;
   const x=v+u+.38*warp+.14*pebble,y=v-u+.41*noise(py/16,px/22)-.1*pebble;
   if(x<0||y<0||x>=n-1||y>=n-1)continue;
   const d=sample(shore,n,x,y)+.15*pebble+.045*grain;
   const patch=noise(px/79,py/45);
   let r=6,b=89,green=66,z=0,alpha=255;
   if(d<=0){
    const depth=Math.max(0,-d*(1+.44*patch+.18*warp));
    const shelf=Math.exp(-depth*.92),swell=Math.exp(-depth*.46);
    // Blend the outer shelf into open water before the board boundary.
    alpha=255*ease(clamp((4.5-depth)*.32))*ease(clamp(Math.min(x,y,n-1-x,n-1-y)*2.4));
    const reef=clamp((patch+.48*warp+.32*pebble-.06)*4)*clamp(1-Math.abs(depth-1.24)*.91);
    const line=clamp(1-Math.abs(depth-.58-.1*warp)*19)*clamp(.25+patch*2+grain);
    r+=reef*19+line*104;green+=reef*39+line*73;b+=reef*14+line*62;
    const surf=clamp(1-depth*13)+clamp(1-Math.abs(depth-.28-.07*warp)*24)*clamp(.36+grain+.7*patch);
    const glint=(noise(px/8,py*1.15)*18+grain*8)*swell;
    r+=58*shelf+glint+surf*156;
    green+=72*swell+71*shelf+glint+surf*54;
    b+=67*swell+40*shelf+glint+surf*65;
    if(depth>.09&&depth<.16&&grain>.32)foam.push([px-ox,py-oy,patch*9+px*.017]);
   }else{
    const bank=ease(clamp(1.75*sample(channel,n,x,y)));
    const m=sample(alpine,n,x,y)*(1-bank*.97);
    const ridge=1-Math.abs(noise(px/17,py/13))*1.7;
    const bluff=(1-bank)*clamp((patch-.07)*6)*clamp((d-.03)*10)*clamp((1.55-d)*1.7);
    const crag=noise(px/9+py/11,py/18);
    const beach=clamp((.79-d+patch*.46)*2.4)*(1-.82*bluff);
    z=Math.min(1,d*2)*(3.4+patch*2+warp*.9+pebble*.45)+m*(18+ridge*16+crag*12+warp*7+pebble*2)+bluff*(7+pebble*2);
    const snow=clamp((z-27+warp*9+grain*2)/6);
    const face=clamp(m*1.6+bluff*.9);
    const shade=Math.max(.43,Math.min(1.48,1+(z-last)*.10+(z-prev[px])*.155+patch*.17+grain*.10));
    const mottling=warp*19+pebble*12+grain*11;
    const color=(c,sand,ice)=>lerp(lerp(sample(channels[c],n,x,y),sand,beach)+mottling,ice,snow)*shade;
    r=color(0,247,245);green=color(1,219,250);b=color(2,158,255);
    const shadow=clamp((z-last)*.29+.35)*face*(1-snow);
    r*=1-shadow*.36;green*=1-shadow*.17;b+=shadow*14;
    if(d<.14){r+=12;green+=12;b+=10;}
   }
   last=prev[px]=z;
   const row=py-Math.round(z);
   // Fill the exposed face where the ground drops abruptly.
   const count=top[px]<0?1:Math.max(1,row-top[px]);
   for(let f=0;f<count;f++){
    const off=((row-f)*w+px)*4,light=f===0?1:.92+grain*.14;
    for(const mask of masks)mask.data[off+3]=0;
    if(count>3&&f>0){
     // A sharp drop exposes bedrock, even when the next sample is water.
     const strata=12*noise(px/7,(row-f)*.52)+9*noise(px/12,py/13)+grain*3;
     const base=lerp(70,127,f/count)+strata+noise(px/6,py/29)*35;
     data[off]=base+16;data[off+1]=base;data[off+2]=base-14;data[off+3]=255;
     continue;
    }
    if(d>0&&d<2.6&&z<7&&masks.length){
     const stage=d<.93?0:1,mask=masks[stage].data;
     const edge=stage===0?.93:2.25;
     const froth=clamp(1-Math.abs(d-edge+.16)*20);
     mask[off]=22+froth*174+grain*12;mask[off+1]=121+froth*108+grain*19;
     mask[off+2]=140+froth*90;mask[off+3]=215*clamp((edge-d)*4)*clamp((7-z)/2);
    }
    data[off]=r*light;data[off+1]=green*light;data[off+2]=b*light;data[off+3]=alpha;
   }
   top[px]=row;
  }
 }
 g.putImageData(img,0,0);
 tides.forEach((ctx,i)=>ctx.putImageData(masks[i],0,0));
 return foam;
}
function oval(g,x,y,rx,ry,c){
 g.fillStyle=c;g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);g.fill();
}
function crown(g,x,y,h,r,style){
 const tall=style===0,w=h*(tall?.25:.34);
 oval(g,x+w*.43,y,w*1.34,w*.42,'#142b2590');
 g.fillStyle='#583f26';g.fillRect(x-.65,y-h*.52,1.4,h*.55);
 const colors=[['#183f39','#30604a','#698949'],['#244f38','#53763e','#92a953'],['#363f2c','#788044','#c2b256']][style];
 if(tall){
   for(let i=0;i<3;i++){
     const base=y-h*(.14+i*.21),rad=w*(1-i*.22);
     g.beginPath();g.moveTo(x-rad,base);g.lineTo(x,base-h*.43);g.lineTo(x+rad,base);g.lineTo(x,base+1);g.fillStyle=colors[0];g.fill();
     g.beginPath();g.moveTo(x-rad,base);g.lineTo(x,base-h*.43);g.lineTo(x-1,base-1);g.fillStyle=i===2?'#86ab64':'#51834e';g.fill();
   }
   return;
 }
 oval(g,x,y-h*.56,w,h*.41,colors[0]);
 for(let i=0;i<8;i++){
  const a=r()*6.28;
  oval(g,x+Math.cos(a)*w*.54-w*.16,y-h*.62+Math.sin(a)*h*.2,w*(.45+r()*.34),h*.2,colors[i<5?1:2]);
 }
}
export function paintGroves(g,world,ox,oy,rng,sprite){
 const n=world.size;
 for(let layer=0;layer<n*2-1;layer++)for(let x=0;x<n;x++){
  const y=layer-x;if(y<0||y>=n)continue;
  const k=world.tiles[y*n+x],r=rng(x,y),a=ox+(x-y)*16,b=oy+layer*8+4;
  if(k==='forest'||k==='grass'&&r()<.24){
   const count=k==='forest'?3+Math.floor(r()*4):1;
   const style=x>31&&y>31?2:x<32&&y<32?0:1;
   for(let i=0;i<count;i++)crown(g,a+r()*28-14,b-5+i*1.65,9+r()*15,r,r()<.8?style:1);
  }else if(k==='farm'){
   const slope=Math.sin(x*.22+y*.14)*.38;
   for(let i=-4;i<=4;i+=2){
    const width=11-Math.abs(i)*1.4;
    g.strokeStyle=i%4?'#855b32a0':'#fff09a95';g.lineWidth=1.25;
    g.beginPath();g.moveTo(a-width,b+i-slope*width);g.quadraticCurveTo(a,b+i+1,a+width,b+i+slope*width);g.stroke();
   }
  }else if(k==='quarry'||k==='ore'){
   sprite(g,k==='ore'?'gold2':r()>.5?'rocks3':'rocks2',a,b-2,k==='ore'?11:7);
  }
 }
}

// View-space sea extends past the playable diamond. Periodic frequencies
// make both layers seamless even when panning beyond the map.
export function surface(u,v){
 const a=u*Math.PI*2,b=v*Math.PI*2;
 const p=Math.sin(3*a+2*b)+.5*Math.cos(7*a-4*b);
 const swell=Math.sin(a+6*b+p)+.53*Math.cos(4*a-12*b+p);
 const ripples=Math.cos(4*a+31*b+2*p+swell)+.56*Math.sin(13*a-53*b+3*swell)+.4*Math.cos(7*a+78*b-3*p);
 return .37*swell+.58*ripples;
}
let texture;
function waves(g){
 if(texture)return texture;
 const tile=document.createElement('canvas');
 tile.width=512;tile.height=256;
 const c=tile.getContext('2d'),im=c.createImageData(512,256);
 for(let y=0;y<256;y++)for(let x=0;x<512;x++){
   const a=surface(x/512,y/256),j=(y*512+x)*4;
   im.data[j]=a>0?129:0;im.data[j+1]=a>0?228:26;im.data[j+2]=a>0?235:48;
   im.data[j+3]=a>0?10*a+39*Math.max(0,a-.99)**2:-29*a;
 }
 c.putImageData(im,0,0);
 texture=g.createPattern(tile,'repeat');
 return texture;
}
export function ocean(g,w,h,top,cam,light,t){
 g.save();
 const sky=g.createLinearGradient(0,top,0,h);
 sky.addColorStop(0,'#468c99');sky.addColorStop(.37,'#106078');sky.addColorStop(1,'#062d49');
 g.fillStyle=sky;g.fillRect(0,0,w,h);
 const zoom=Math.min(1.55,Math.max(.8,cam.zoom));
 for(const d of [1,-1]){
   const scale=zoom*(d===1?1:.71);
   const dx=(-cam.x*cam.zoom+d*t*4)%(512*scale),dy=(-cam.y*cam.zoom+t*3)%(256*scale);
   g.save();g.translate(dx,dy);g.scale(scale,scale);g.globalAlpha=d===1?1:.6;
   g.fillStyle=waves(g);g.fillRect(-dx/scale,-dy/scale,w/scale,h/scale);g.restore();
 }
 // Reflection tapers with distance. Land and shallow ledges occlude it.
 const x=w*(light.west?.23:.77),len=Math.max(1,h-top);
 const warm=light.warm;
 if(warm>.1||light.night>.1){
   const moon=light.night>warm,weight=moon?light.night:warm;
   const y=top+Math.min(48,len*.065);
   const aura=g.createRadialGradient(x,y,3,x,y,155);
   aura.addColorStop(0,moon?'#d6edff':'#fff4b6');aura.addColorStop(.3,moon?'#88cfff66':'#ffb144a1');
   aura.addColorStop(1,moon?'#80caff00':'#ff812700');
   g.globalAlpha=weight;g.fillStyle=aura;g.fillRect(x-155,y-155,310,310);
   g.fillStyle=moon?'#dcfbff':'#fffbdf';g.beginPath();g.arc(x,y,moon?11:17,0,Math.PI*2);g.fill();
   g.globalAlpha=1;
 }
 g.translate(x,top);g.scale(Math.min(w*.36,380),len);
 const path=g.createRadialGradient(0,0,0,0,0,1);
 path.addColorStop(0,warm>.2?'#ffcf83':'#c9fbff');path.addColorStop(1,'#ccedff00');
 g.globalAlpha=.18+.45*warm+.18*light.night;g.fillStyle=path;g.fillRect(-1,0,2,1);
 g.restore();
 g.save();g.fillStyle=warm>.3?'#fff0ae':'#e4ffff';
 for(let i=0;i<260;i++){
   const f=((i*97)%263)/263,phase=i*2.4+t*.78;
   g.globalAlpha=(1-f)**2*(.33+.58*warm)*(.5+.5*Math.sin(phase));
   g.fillRect(x+Math.sin(i*41.17)*(.5+Math.sin(i)*.45)*(40+f*230)+9*Math.sin(phase),top+len*f,2+i%15,1.2);
 }
 g.restore();
}
export function falls(g,x,y,t){
 g.save();g.translate(x,y);
 const c=g.createLinearGradient(-6,0,6,0);
 c.addColorStop(0,'#267590');c.addColorStop(.43,'#caffff');c.addColorStop(1,'#3094bc');
 g.fillStyle=c;g.beginPath();g.moveTo(-5,0);g.quadraticCurveTo(-2,-13,-4,-26);
 g.lineTo(3,-26);g.quadraticCurveTo(3,-12,6,0);g.fill();
 g.fillStyle='#edffff';
 for(let k=0;k<12;k++)g.fillRect(-3+k%7,-26+(t*28+k*9.71)%23,.8,3);
 g.fillStyle='#2b9dac';g.beginPath();g.ellipse(0,0,9,3,0,0,Math.PI*2);g.fill();
 g.fillStyle='#dbffffbb';
 for(let k=0;k<13;k++){
   const f=(t*1.3+k*.37)%1;
   g.beginPath();g.arc((k%2?1:-1)*f*9,-Math.sin(f*3.14)*(1+k%4),1.4-f*.65,0,7);g.fill();
 }
 g.strokeStyle='#cefaffbf';g.beginPath();g.ellipse(0,0,7+Math.sin(t*3),2.1,0,0,7);g.stroke();
 g.restore();
}
export function cloudShade(g,w,h,top,t,light){
 if(top>=h)return;
 g.save();
 // Diffuse patches of shade and sun, kept beneath icons and labels.
 for(let i=0;i<8;i++){
   const size=100+(i%4)*46,x=(i*373+t*(4+i*.6))%(w+size*2)-size;
   const y=top+(h-top)*((i*.619+.12)%1);
   g.save();g.translate(x,y);g.scale(1.5,.55);
   const veil=g.createRadialGradient(0,0,0,0,0,size);
   veil.addColorStop(0,i%3?'#031b3840':'#fff7c227');veil.addColorStop(1,'#12304900');
   g.fillStyle=veil;g.fillRect(-size,-size,2*size,2*size);g.restore();
 }
 const sun=g.createLinearGradient(light.west?0:w,top,light.west?w:0,h);
 sun.addColorStop(0,light.warm>.2?'#ffab51':'#fffed6');sun.addColorStop(1,'#06245200');
 g.globalAlpha=.09+.31*light.warm;g.fillStyle=sun;g.fillRect(0,top,w,h-top);
 g.restore();
}
export function overview(w,h,top,bottom){
 const room=Math.max(80,h-top-bottom);
 const zoom=Math.min((w-64)/1870,room/990,1.1);
 return {zoom:Math.max(.1,zoom),x:-24/Math.max(.1,zoom),y:512+(bottom-top)/2/Math.max(.1,zoom)};
}

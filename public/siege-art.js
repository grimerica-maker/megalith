// All coordinates come from playback. No collision bodies or damage are created here.
export function followPoint(origin,centre,projectile,contact){
 const point=contact||projectile;
 return point?Math.max(origin,Math.min(centre,point[0]+(contact?1:2))):centre;
}
export function trailPoint(history,p){
 if(!p)return [];
 return [...history.slice(-8),p.slice(0,2)];
}
export function wake(g,trail,sx,sy,s,ammo){
 if(trail.length<2)return;
 g.save();g.lineCap='round';
 const fire=ammo==='firepot',bolt=ammo==='bolt';
 for(let i=1;i<trail.length;i++){
  const [x,y]=trail[i-1],[u,v]=trail[i],k=i/trail.length;
  g.beginPath();g.moveTo(sx(x),sy(y));g.lineTo(sx(u),sy(v));
  g.globalAlpha=k*k*.6;g.lineWidth=Math.max(1,s*k*(bolt?.2:.48));
  g.strokeStyle=fire?'#ff6a21':bolt?'#ffe276':'#d8c5ab';g.stroke();
  g.lineWidth=Math.max(1,s*k*.07);g.strokeStyle=fire?'#fff395':'#fff7d7';g.stroke();
 }
 g.restore();
}
export function burst(g,x,y,s,age,wood){
 if(age>=1)return;
 g.save();g.translate(x,y);g.scale(s,s);
 const radius=.2+1.7*Math.sqrt(age);
 const glow=g.createRadialGradient(0,0,0,0,0,radius);
 glow.addColorStop(0,'#fff7c5');glow.addColorStop(.36,wood?'#e4943caa':'#ffbd5bbb');glow.addColorStop(1,'#fe992000');
 g.globalAlpha=(1-age)**2;g.fillStyle=glow;g.fillRect(-radius,-radius,2*radius,2*radius);
 g.strokeStyle='#ffe6a4';g.lineWidth=.032;g.beginPath();g.arc(0,0,radius,0,7);g.stroke();
 g.globalAlpha=1-age;
 for(let i=0;i<18;i++){
  g.rotate(2.4);const r=radius*(.65+i%5*.19);
  g.fillStyle=i%3===0?'#fffadd':wood?'#cb8b4e':'#ffcf70';
  g.beginPath();g.moveTo(r,0);g.lineTo(r-.34,.035);g.lineTo(r-.12,-.025);g.fill();
 }
 g.restore();
}
export function shard(g,img,q,r,wood){
 const w=img.naturalWidth/4,h=img.naturalHeight/3;
 const n=q.index%4;
 g.rotate(q.spin*(1-q.life)*9);
 g.globalAlpha=Math.min(1,q.life*3);
 g.scale(r*(wood?1.34:1),r*(wood?.52:1));
 const edge=new Path2D('M-1 -.5L'+(-.68+n*.26)+' -1L.82 -.8L1 .2L.55 1L-.9 .62Z');
 g.fillStyle=wood?'#58301d':'#43382e';g.fill(edge);
 g.clip(edge);g.drawImage(img,n*w,Math.floor(q.index/4)*h,w,h,-1,-1,2,2);
 g.lineWidth=.21;g.strokeStyle='#342011a8';g.stroke(edge);
 g.strokeStyle='#ffdf98';g.lineWidth=.09;g.beginPath();g.moveTo(-1,-.5);g.lineTo(-.68+n*.26,-1);g.lineTo(.82,-.8);g.stroke();
}
export function rock(g,r){
 g.save();g.scale(r,r);
 const light=g.createRadialGradient(-.37,-.5,.08,0,0,1);
 light.addColorStop(0,'#ffdea1');light.addColorStop(.4,'#a59680');light.addColorStop(1,'#34292a');
 g.fillStyle=light;g.strokeStyle='#2c2021';g.lineWidth=.08;
 const p=new Path2D('M-1 -.1L-.73 -.78L-.12 -1L.66 -.77L1 -.13L.81 .58L.14 1L-.63 .76Z');
 g.fill(p);g.stroke(p);
 g.fillStyle='#47393388';g.fill(new Path2D('M-.7 .48L.2 .32L.6 -.34L.46 .44L.05 .71Z'));
 g.restore();
}

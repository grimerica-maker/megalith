// Visual only. No dependence on forecast data or the device clock.
export const signs=[
  'A pale comet hangs over calm water.',
  'Long swells cross the bay. The comet trails gold.',
  'The sky turns copper. Whitecaps break around the islands.',
  'Ash rides the wind. The Dragon fills the sky.'
];
export function omenDay(m){
 const c=m?.dayClock;
 return m?.house&&!m.tutorial&&m.board?.kind==='slow'&&m.board.status==='live'&&
 c?.days===28&&Number.isInteger(c.day)&&c.day>=1&&c.day<=28?c.day:0;
}
export function horizon(g,w,h,top,day,time){
 if(!day||top>=h)return;
 const week=Math.floor((day-1)/7), p=(day-1)/27;
 const depth=Math.min(125+90*p,(h-top)*.42);
 const x=w*(.84-.21*p),y=top+depth*(.24+.18*p),r=3+13*p*p;
 g.save();
 const sky=g.createLinearGradient(0,top,0,top+depth);
 sky.addColorStop(0,['#104759dc','#344363ea','#59283ef0','#310f29fa'][week]);
 sky.addColorStop(.4,['#63d9ed42','#fba55861','#fd77377a','#ff472495'][week]);
 sky.addColorStop(1,'#ff961500');
 g.fillStyle=sky;g.fillRect(0,top,w,depth);
 for(let i=0;i<45;i++){
   g.fillStyle='rgba(255,247,219,'+(.32+.25*Math.sin(i+time))+')';
   g.fillRect((i*137.4)%w,top+(i*39.8)%(depth*.4),1.5,1.5);
 }
 g.translate(x,y);g.rotate(-.36);g.globalCompositeOperation='lighter';
 const tint=week===0?'#77ceff':week===1?'#ffc466':'#ff5919';
 const halo=g.createRadialGradient(0,0,0,0,0,r*5);
 halo.addColorStop(0,tint);halo.addColorStop(1,tint+'00');
 g.fillStyle=halo;g.fillRect(-5*r,-5*r,10*r,10*r);
 const len=Math.min(w*.46,65+p*265);
 const tail=g.createLinearGradient(0,0,len,0);
 tail.addColorStop(0,'#fff4d7');tail.addColorStop(.32,tint+'88');tail.addColorStop(1,tint+'00');
 g.fillStyle=tail;
 for(let i=-3;i<=3;i++){
   const end=r*(i*1.25+.26*Math.sin(time*2+i));
   g.beginPath();g.moveTo(0,-r*.65);g.quadraticCurveTo(len*.35,end*.28-r,len,end);
   g.quadraticCurveTo(len*.2,end*.19+r*.35,0,r*.7);g.fill();
 }
 g.fillStyle='#fffbea';g.beginPath();g.arc(0,0,r,0,7);g.fill();
 g.restore();
 if(week===3){
   g.save();g.fillStyle='#ffebc58c';
   for(let i=0;i<30+day%7*4;i++){
     const a=(i*137+time*(16+i%9))%w,b=top+(i*83+time*14)%(h-top);
     g.fillRect(a,b,1+i%3,1.5);
   }
   g.restore();
 }
}

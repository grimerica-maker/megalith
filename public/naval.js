import {islands} from './discoveries.js';
import {styles} from './architecture.js';
const bay=new Image();bay.src='/assets/bay.webp';
const {PI,sin,cos}=Math;
const noise=i=>{const n=Math.sin(i*786.54)*8352.2;return n-Math.floor(n);};
function curve(g,d,color,w=0){
 const p=new Path2D(d);
 if(w){g.strokeStyle=color;g.lineWidth=w;g.stroke(p);}
 else{g.fillStyle=color;g.fill(p);}
}
function dot(g,x,y,r,color,h=r){
 g.fillStyle=color;g.beginPath();g.ellipse(x,y,r,h,0,0,2*PI);g.fill();
}
function line(g,x,y,a,b,color,w=2){
 g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.strokeStyle=color;g.lineWidth=w;g.stroke();
}
function gradient(g,y,z,...colors){
 const fill=g.createLinearGradient(0,y,0,z);
 colors.forEach((c,i)=>fill.addColorStop(i/(colors.length-1),c));return fill;
}

// A carved galley. The same rig, House colours and oars appear on the chart.
export function galley(g,x,y,t,scale,house,hp=4,max=4){
 const pirate=!house,style=styles[house]||styles.atlas;
 const crown=pirate&&max===6;
 const gold=pirate?'#f5a254':'#ffe498',cloth=crown?'#261e45':pirate?'#ab242d':'#fff4c8',trim=pirate?'#3c1323':style.cloth;
 const shape=(...args)=>curve(g,...args);
 g.save();g.translate(x,y+scale*4*sin(t*2));g.scale(scale*(pirate?-1:1),scale);
 g.rotate(.026*sin(2*t+.7)+.095*(1-hp/max));g.lineJoin='round';
 dot(g,0,7,199,'#02112377',16);
 // Fore and aft rigging.
 for(const i of [-1,1])for(let j=0;j<3;j++)line(g,-6,-262+j*19,i*(166-j*15),-42,'#473025',2);
 line(g,-5,-35,-5,-279,'#352424',10);line(g,-3,-49,-3,-275,'#af6840',3);
 shape('M-4 -273Q-32 -282 -79 -263L-60 -257L-79 -246Q-45 -258 -4 -251Z',trim);
 dot(g,-6,-280,6,gold);
 shape('M112 -186L177 -63L113 -76Q137 -106 112 -186',cloth);
 shape('M121 -163L153 -73L120 -79Q137 -106 121 -163',pirate?'#74172b':'#d69c59');
 line(g,-126,-218,123,-240,'#61381f',9);
 line(g,-126,-219,123,-241,gold,2);
 const sail='M-112 -215L102 -234Q147 -154 99 -87Q-8 -61 -120 -79Q-74 -154 -112 -215Z';
 shape(sail,gradient(g,-232,-75,cloth,crown?'#714161':pirate?'#eb5441':'#ffe6ad',pirate?'#751a32':'#bd8147'));
 shape(sail,'#562222',2);
 g.save();g.clip(new Path2D(sail));
 for(let i=0;i<8;i++){
  const u=-114+i*31;
  shape('M'+u+' -234q38 94 1 166','#41211932',2);
  shape('M'+(u+5)+' -234q38 94 1 166','#fff3cd30',5);
 }
 shape('M-117 -206L107 -225M-118 -91Q0 -74 110 -100',trim,9);
 // Solar sigils and crossed spears.
 if(crown){
  shape('M-43 -179L-14 -153L8 -188L30 -153L56 -179L42 -127H-32Z',gold);
  line(g,-30,-120,42,-120,gold,6);dot(g,8,-145,7,'#8d2a32');
 }else if(pirate){
  for(const i of [-1,1])line(g,8-i*42,-183,8+i*42,-110,'#ffdda3',6);
  dot(g,8,-149,30,'#401829');dot(g,8,-149,22,'#ffd481');
  shape('M8 -178L24 -150L8 -120L-8 -150Z','#66182b');
 }else{
  g.save();g.translate(10,-150);
  for(let i=0;i<12;i++){g.rotate(PI/6);shape('M-6 -27L0 -45L6 -27Z',trim);}
  dot(g,0,0,24,trim);dot(g,0,0,17,gold);dot(g,0,0,11,style.roof);g.restore();
 }
 for(let j=0;j<max-hp;j++){
  const u=-85+noise(j+3)*176,v=-201+noise(j)*106;
  g.save();g.translate(u,v);shape('M-3 0L-9 -8L0 -5L11 -17L6 0L14 9L2 5L-5 18Z','#362834');g.restore();
 }
 g.restore();
 for(let i=0;i<7;i++){
  const u=i*39-119,v=-55+sin(t*3+i)*2;
  line(g,u,v,u+9,v-39,trim,3);dot(g,u,v-12,7,'#c87845');dot(g,u,v-17,8,gold,4);
  line(g,u,v-5,u,v+12,trim,13);
 }
 shape('M-204 -97Q-170 -41 -125 -44Q0 -26 153 -50L189 -89L179 -28L212 -13L164 -7L134 10H-146Q-189 -5 -204 -97Z','#321f23');
 shape('M-192 -66Q-99 -9 163 -47L182 -71Q168 12 120 5H-144Q-181 -8 -192 -66Z',gradient(g,-60,9,'#da8551','#934727','#4b2422'));
 shape('M-195 -73Q-157 -13 158 -48L182 -73',gold,5);
 shape('M-180 -33Q-70 1 168 -29',trim,9);
 shape('M-161 -14Q-42 10 159 -15',gold,2);
 for(let j=0;j<9;j++){
  const u=j*31-126,v=-27-u*u*.00034;
  line(g,u,v,u-30+13*sin(t*2),v+47+9*cos(t*2),'#a66538',5);
  line(g,u,v,u-30+13*sin(t*2),v+47+9*cos(t*2),'#ffda86',1.6);
  dot(g,u,v,13,gold);dot(g,u,v,10,trim);dot(g,u,v,4,gold);
 }
 shape('M154 -45L179 -104L207 -94L194 -78L184 -83L174 -42Z',gold);
 dot(g,187,-93,3,'#251528');
 g.restore();
}

function badge(g,x,y,name,n,total,color){
 g.fillStyle='#061a26e6';g.beginPath();g.roundRect(x,y,300,80,13);g.fill();
 g.textAlign='left';g.fillStyle='#fff0c9';g.font='bold 23px Georgia';g.fillText(name,x+16,y+31,204);
 g.font='bold 18px system-ui';g.fillStyle=color;g.textAlign='right';g.fillText(n+' / '+total,x+282,y+31);
 for(let i=0;i<total;i++){
  g.fillStyle=i<n?color:'#44535b';g.fillRect(x+16+i*270/total,y+50,270/total-4,11);
 }
}
export function engagement(g,s,house,t,fx){
 const b=s.battle,elapsed=fx?(performance.now()-fx.start)/1000:2;
 const a=Math.min(1,elapsed/.82),thrust=Math.sin(a*PI);
 g.fillStyle=gradient(g,0,440,'#35678b','#ffd79a');g.fillRect(0,0,1050,630);
 if(bay.naturalWidth)g.drawImage(bay,0,-57,1050,650);
 g.fillStyle=gradient(g,0,360,'#061724b0','#1b465622','#ffd6942e');g.fillRect(0,0,1050,360);
 g.fillStyle=gradient(g,341,630,'#80c7ba','#197a87','#085169','#062739');g.fillRect(0,341,1050,289);
 for(let j=0;j<640;j++){
  const y=noise(j*5),x=(noise(j)*1100+t*(5+y*14))%1100-50;
  line(g,x,341+y*288,x+6+y*37,342+y*288+2*sin(t+j),j%4?'#c2faf841':'#06304868',1+y*2);
 }
 for(let i=0;i<7;i++){
  const x=(i*194+t*17)%1170-60,y=136+43*sin(i*75)+8*cos(t+i);
  g.save();g.translate(x,y);g.scale(.55+.23*cos(i),1);
  curve(g,'M-16 0Q-8 -3 0 5Q9 -4 16 0','#2f393b',2);g.restore();
 }
 const clash=fx?.cmd==='M'&&fx?.order==='Ramming run';
 const ram=fx?.cmd==='M'?thrust*(clash?79:155):0,charge=fx?.order==='Ramming run'?thrust*(clash?79:148):0;
 galley(g,253+ram,460,t,.99,house,s.hp);
 if(s.pending==='wreck'){
  // The broken stern drifts against a shoal. A pilot waves from a raft.
  g.save();g.translate(798,438);g.rotate(.24+.04*cos(t*1.7));
  curve(g,'M-119 -60L-38 -27L39 -36L96 -19L67 14H-77Z','#4d2d26');
  curve(g,'M-113 -50L-35 -16L34 -28L96 -11','#d08443',8);
  line(g,-30,-8,-78,-140,'#642e1e',12);
  line(g,-77,-134,33,-107,'#d1a16a',7);
  curve(g,'M-60 -127L29 -106L2 -93L17 -66L-9 -82L-30 -58Z','#e8c58b');
  line(g,-49,-112,-10,-101,'#9f3933',6);
  g.restore();
  for(let i=0;i<4;i++)dot(g,916+26*i,430,30,'#3d4749',21+noise(i)*46);
  for(let i=0;i<5;i++)line(g,602,452+i*6,716,452+i*6,'#a5653b',6);
  dot(g,660,367,13,'#da9655');dot(g,660,356,14,'#fbd17c',6);
  line(g,660,387,660,426,'#177578',28);
  for(const k of [-1,1]){
   line(g,660,391,660+k*32,366+12*sin(t*7+k),'#fab16c',9);
   line(g,660,414,660+k*15,451,'#382939',12);
  }
 }else galley(g,803-charge,436,t+1.3,b?1.03:.82,b?null:'azaes',b?.hp,b?.max);
 for(let i=0;i<2;i++){
  const dx=i?803-charge:253+ram,y=i?446:468;
  for(let j=0;j<95;j++){
    const x=dx-180+noise(j+13)*360;
    dot(g,x,y+7*cos(t*2+j)+noise(j)*12,noise(j)*11,'#eefff689',1+noise(j)*2);
  }
 }
 if(b&&a<1){
  for(const back of [false,true]){
   if(back?fx.order!=='Arrow volley':fx.cmd!=='V')continue;
   for(let j=0;j<8;j++){
    const u=Math.max(0,Math.min(1,a*1.4-j*.045));
    if(!u||u===1)continue;
    const x=back?678-u*320:372+u*320,y=374-sin(u*PI)*(155+j*11)+j*3;
    line(g,x,y,x+(back?20:-20),y+19*cos(u*PI),'#532822',4);
    dot(g,x,y,4,'#ffe7a0');
   }
  }
  if(fx.cmd==='B'){
   g.strokeStyle='#8dfaff';g.lineWidth=5;g.beginPath();g.arc(304,335,155,-1.3,1.25);g.stroke();
  }
 }
 badge(g,24,22,styles[house]?.name+' galley',s.hp,4,'#7becce');
 if(b)badge(g,726,22,b.name,b.hp,b.max,'#ff9e70');
 g.fillStyle=gradient(g,478,630,'#03192700','#021322f7');g.fillRect(0,478,1050,152);
 g.textAlign='center';g.fillStyle='#fdd89b';g.font='bold 19px system-ui';
 g.fillText(b?'ROUND  '+(b.round+1)+'  /  6    •    PRIZE  +'+b.prize+' CARGO':s.pending==='wreck'?'DISTRESS SIGNAL':'FLOATING MARKET',525,542);
 g.fillStyle='#ffffff';g.font='bold 29px Georgia';
 g.fillText(b?'Incoming  ·  '+b.intent.name+(b.intent.hit?'  −'+b.intent.hit+' hull':'  ·  1 less volley damage'):
  s.pending==='wreck'?'A stranded pilot calls for help':'A merchant offers repairs',525,588);
}

function isle(g,i,kind){
 const reef=kind==='reef',r=reef?25:32;
 for(let j=3;j>=0;j--){
  g.beginPath();
  for(let k=0;k<41;k++){
   const a=k/40*PI*2,u=r+j*5+3*sin(5*a+i)+3*cos(3*a+i);
   g.lineTo(u*cos(a),6+u*sin(a)*.63);
  }
  g.fillStyle=['#cfac6a','#b4fff1','#309e9d','#48c9ac4d'][j];g.fill();
 }
 if(reef){
  for(let j=0;j<3;j++){
   g.save();g.translate((j-1)*15,j*4);g.scale(.6+j*.21,.7+.22*cos(i*3+j));
   curve(g,'M-19 4L-3 -31L16 -4L20 9L0 13Z','#293c43');
   curve(g,'M-19 4L-3 -31L-5 -1L3 4L-12 7Z','#c3a581');
   curve(g,'M-3 -31L16 -4L0 1Z','#736452');g.restore();
  }
 }else{
  dot(g,0,0,28,'#627e38',14);
  for(let j=0;j<4;j++)dot(g,-18+10*j,-7+sin(j)*3,9,j%2?'#73ae4c':'#46683f');
  for(let j=0;j<3;j++){
   const x=-12+j*11;
   line(g,x,5,x,-22,'#64453a',9);line(g,x-2,3,x-2,-22,'#ffd58c',5);
  }
  curve(g,'M-21 -22V-27L0 -38L18 -27V-22Z','#cf7438');
  line(g,-22,-22,19,-22,'#ffe5a8',4);
 }
}
function label(g,s,x,y){
 g.font='bold 16px Georgia';g.textAlign='center';
 const w=g.measureText(s).width+14;
 g.fillStyle='#031827df';g.beginPath();g.roundRect(x-w/2,y-15,w,21,6);g.fill();
 g.fillStyle='#ffe6a6';g.fillText(s,x,y+1);
}
function mist(g,map,s,mapped){
 if(mapped)return;
 // Reveal the union of sight circles, including previous positions.
 const radius=s.pilot?5:3.2;
 const visible=new Set([13+15*map.end,61]);
 for(const [x,y] of s.trail){
  for(let j=-5;j<=5;j++)for(let i=-5;i<=5;i++){
   if(x+i>=0&&x+i<15&&i*i+j*j<=radius*radius)visible.add(x+i+(y+j)*15);
  }
 }
 return visible;
}
export function chartView(g,map,s,t,px,py,info){
 g.fillStyle=gradient(g,0,630,'#082c46','#12677a','#06415b');g.fillRect(0,0,1050,630);
 const visible=mist(g,map,s,info.mapped);
 for(let j=0;j<4;j++){
  const x=noise(j+map.seed)*1050,y=noise(j+map.seed*4)*630;
  const f=g.createRadialGradient(x,y,0,x,y,200);
  f.addColorStop(0,'#3ac9a967');f.addColorStop(1,'#38c7b200');
  g.fillStyle=f;g.fillRect(x-200,y-200,400,400);
 }
 for(let i=0;i<720;i++){
  const x=(noise(i)*1100+t*8)%1100-25,y=noise(423+i)*630;
  line(g,x,y,x+noise(i*3)*25,y+1,'#a8f7fc37',1.4);
 }
 // A pod of dolphins, with trails of spray.
 for(let i=0;i<3;i++){
  const x=(t*31+i*38)%1160-50,y=579+12*sin(t*2-i)-i*13;
  g.save();g.translate(x,y);g.rotate(cos(t*2-i)*.45);
  curve(g,'M-19 7Q-8 -4 -7 -12L0 -6Q12 -8 18 2L23 5Q8 2 2 6L-8 4L-22 12Z','#719ba5');
  curve(g,'M-12 7Q4 -2 19 4','#c2e2df',2);g.restore();
 }
 for(let i=0;i<135;i++){
  const x=i%15*70+35,y=Math.floor(i/15)*70+35;
  dot(g,x,y,2.4,'#bef4e876');
 }
 const path=s.trail;
 for(let i=1;i<path.length;i++){
  const [x,y]=path[i-1],[a,b]=path[i];
  g.setLineDash([4,6]);line(g,x*70+35,y*70+35,a*70+35,b*70+35,'#ffe4a7',3);g.setLineDash([]);
 }
 if(visible){
  const fog=chartView.fog??=document.createElement('canvas');
  if(!fog.width||fog.width!==1050){fog.width=1050;fog.height=630;}
  const m=fog.getContext('2d');
  m.fillStyle=gradient(m,0,630,'#1b394b','#335664','#122e43');m.fillRect(0,0,1050,630);
  for(let i=0;i<155;i++){
   const x=(noise(i)*1460+t*6)%1460-180,y=noise(i+170)*740-50;
   dot(m,x,y,44+noise(i+59)*108,'#a4cfce0d',22+noise(i+21)*52);
  }
  m.save();m.globalCompositeOperation='destination-out';
  for(const i of visible){
   const x=i%15*70+35,y=Math.floor(i/15)*70+35;
   const c=m.createRadialGradient(x,y,39,x,y,85);c.addColorStop(0,'black');c.addColorStop(1,'#0000');
   m.fillStyle=c;m.fillRect(x-85,y-85,170,170);
  }
  m.restore();g.drawImage(fog,0,0);
 }
 const labels={port:'Port',haven:'Repair',island:'Landfall',wreck:'Wreck',trader:'Trade',cache:'Beacon'};
 for(const [i,k] of map.cells){
  if(visible&&!visible.has(i)||s.used.has(i)&&!['storm','island','port'].includes(k))continue;
  const x=i%15*70+35,y=Math.floor(i/15)*70+35;
  g.save();g.translate(x,y);
  if(k==='storm'){
   for(let j=0;j<8;j++)dot(g,sin(j*4)*18,-10+cos(j)*8,18,j%2?'#293548':'#526178',13);
   for(let j=0;j<15;j++)line(g,j*19%51-26,(j*17+t*66)%28,j*19%51-29,(j*17+t*66)%28+6,'#b7ebfd');
   curve(g,'M4 -15L-11 8H-2L-6 23L14 0H4L10 -15Z','#ffdb69');
  }else if(k==='corsair')galley(g,0,18,t,.17,null,i%15===10?6:4,i%15===10?6:4);
  else if(k==='trader')galley(g,0,10,t,.16,'azaes');
  else if(k==='wreck'){
   g.save();g.rotate(-.36);curve(g,'M-30 -2L30 -2L20 13H-16Z','#71371f');
   line(g,-12,0,-12,-29,'#dfaa62',5);curve(g,'M-10 -28L11 -14L-8 -12Z','#e1d8b5');g.restore();
   line(g,-30,8,30,8,'#a8fffe',3);
  }else if(k==='cargo'||k==='cache'){
   dot(g,0,5,23,'#00273570',11);
   g.fillStyle='#6a3422';g.fillRect(-16,-11,32,22);
   for(const j of [-11,10])line(g,j,-12,j,11,'#e3a248',4);
   line(g,-16,-5,16,-5,'#ffdd7a',3);
   if(k==='cache')dot(g,0,-18,6,'#ffdd69');
  }else isle(g,i,k);
  if(labels[k]&&i!==s.x+15*s.y)label(g,labels[k],0,29);
  g.restore();
 }
 if(info.site) islands[info.site.house].sites.forEach(([x,y],i)=>{
   const k=x+15*y;
   if(visible&&!visible.has(k))return;
   const seen=info.found.includes(i)||s.used.has(k);
   g.save();g.translate(x*70+35,y*70+35);
   dot(g,0,0,24,seen?'#0e574f':'#553421');
   g.strokeStyle=seen?'#a1ffde':'#ffd870';g.lineWidth=2;g.stroke();
   curve(g,'M0 -18L13 0L0 18L-13 0Z',seen?'#78dfc3':'#ffc75c');
   curve(g,'M0 -15L10 0L0 2Z','#fffae5');
   if(seen)curve(g,'M-6 0L-1 6L8 -5','#063542',3);
   g.restore();
 });
 for(const [x,y] of [[-1,0],[1,0],[0,-1],[0,1]]){
  const a=s.x+x,b=s.y+y;
  if(a<0||a>=15||b<0||b>=9||map.at(a,b)==='reef')continue;
  g.strokeStyle='#daffea99';g.lineWidth=1.6;g.beginPath();g.roundRect(a*70+3,b*70+3,64,64,10);g.stroke();
 }
 dot(g,px,py,35,'#073447af');g.strokeStyle='#ffdb87';g.lineWidth=3;g.stroke();
 galley(g,px,py+19,t,.186,info.house,s.hp);
}

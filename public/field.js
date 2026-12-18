import {citySprite,styles,numerals} from './architecture.js';
import {W,H,travel} from './routes.js';
const images={};
for(const k of 'wall_stone seawall wall_timber temple home banner granary ruin tower observatory shelter vault workshop'.split(' ')){
 const i=new Image();i.src='/assets/city/'+k+'.svg';images[k]=i;
}
const dialog=document.createElement('dialog');
dialog.id='field';
dialog.innerHTML='<header><div><small></small><h2></h2></div><button id="leave-field">Return</button></header><canvas tabindex="-1" width="1050" height="630"></canvas><footer><strong></strong><div></div></footer><p role="status"></p>';
document.body.append(dialog);
const q=s=>dialog.querySelector(s), canvas=q('canvas'),g=canvas.getContext('2d');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
function box(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h);}
function disk(x,y,r,c,ry=r){g.beginPath();g.ellipse(x,y,r,ry,0,0,7);g.fillStyle=c;g.fill();}
function path(d,c,width=0){const p=new Path2D(d);if(width){g.strokeStyle=c;g.lineWidth=width;g.stroke(p);}else{g.fillStyle=c;g.fill(p);}}
function text(s,x,y,c='#ffedba',size=16){g.fillStyle=c;g.font='bold '+size+'px Georgia';g.textAlign='center';g.fillText(s,x,y);}
function at(x,y,fn){g.save();g.translate(x,y);fn();g.restore();}
function grad(y,h,a,b){const c=g.createLinearGradient(0,y,0,y+h);c.addColorStop(0,a);c.addColorStop(1,b);return c;}
function building(k,x,y,size){
 const img=images[k];if(img?.naturalWidth)g.drawImage(img,x-size/2,y-size,size,size);
}
function ship(x,y,t,red){
 at(x,y+Math.sin(t*2)*2,()=>{
  g.rotate(Math.sin(t*2)*.055);
  disk(0,10,33,'#00273280',7);
  path('M-30 0Q0 7 32 -5L21 12H-20Z','#452820');
  path('M-27 2Q0 9 30 -3','#d69951',3);
  box(-3,-38,3,43,'#542d1d');
  path('M0 -35Q25 -27 20 -6L0 -2Z',red?'#d64c3b':'#fff4c9');
  path('M-5 -29L-23 -5L-5 -3Z',red?'#932c2b':'#e4b978');
  path('M-2 -40L-20 -35L-2 -31Z',red?'#151d29':'#ed853c');
  disk(9,-17,4,red?'#fff2d2':'#c58026');
 });
}
function sailor(x,y,t,color='#d55e3f',size=1){
 at(x,y,()=>{
  g.scale(size,size);disk(0,1,11,'#0b181966',4);
  for(const i of [-1,1])box(i*(4+Math.sin(t*8)*2)-2,-11,4,12,'#432f22');
  path('M-5 -24H5L9 -7H-9Z',color);box(-7,-15,14,3,'#e9b158');
  disk(0,-29,6,'#cd9063');disk(0,-33,8,'#f2d697',4);box(-8,-33,16,2,'#774135');
  box(-9,-22,3,10,'#edb27a');box(6,-22,3,9,'#edb27a');
 });
}
function seaFloor(t){
 box(0,0,1050,630,grad(0,630,'#0b344d','#12627a'));
 for(let i=0;i<490;i++){
  const x=(i*173.73+t*8)%1060,y=i*79.132%635;
  disk(x,y,3+i%13,'#85e5ea34',.9);
 }
}
function islet(t,port){
 for(let i=3;i>=0;i--)disk(0,6,29+i*8+Math.sin(t),['#bb945b','#e6cf91','#52c3b9','#30a39c66'][i],18+5*i);
 disk(0,1,26,'#778c49',15);building(port?'home':'ruin',0,13,52);
}
function floorTile(x,y){
 box(x+1,y+1,68,68,grad(y,70,'#6d604d','#3b3734'));
 box(x+4,y+3,61,2,'#b3926544');box(x+5,y+63,62,2,'#211d1c66');
 for(let i=0;i<10;i++)disk(x+(x+y+i*17)%67,y+(y+i*27)%67,1,'#221b1666');
}
function light(x,y,r){
 const glow=g.createRadialGradient(x,y,1,x,y,r);
 glow.addColorStop(0,'#ffcb64a8');glow.addColorStop(.25,'#fb903b44');glow.addColorStop(1,'#ff993300');
 box(x-r,y-r,r*2,r*2,glow);
}
function renderRoute(map,s,t,px,py){
 const sea=map.sea;
 if(sea)seaFloor(t);else{
  box(0,0,1050,630,'#211917');
  for(let i=0;i<W*H;i++)floorTile(i%W*70,Math.floor(i/W)*70);
 }
 g.setLineDash([4,9]);
 for(let y=0;y<H;y++)path('M0 '+(35+y*70)+'h1050',sea?'#a4faff21':'#e7cc9a14',1);
 g.setLineDash([]);
 if(sea){
  path('M105 315L805 315L945 '+(map.end*70+35),'#f4d48144',2);
  for(let i=0;i<W*H;i++)disk(i%W*70+35,Math.floor(i/W)*70+35,2,'#d7e3cf65');
 }
 for(const [i,k] of map.cells){
  if(s.used.has(i)&&['seal','tablet','cargo','haven','corsair'].includes(k)&&!(k==='corsair'&&s.pending&&s.x+s.y*W===i))continue;
  at(i%W*70+35,Math.floor(i/W)*70+35,()=>{
   if(k==='storm'){
    disk(0,0,41,'#112438b0',33);
    for(let j=0;j<6;j++)disk(Math.sin(j*4)*18,-9+Math.cos(j)*7,17,j%2?'#283544':'#435464',13);
    for(let j=0;j<16;j++)box(j*19%51-26,(j*17+t*66)%32,1,7,'#badbee');
    path('M4 -12L-9 9H-1L-5 26L13 1H4L9 -12Z','#ffdf81');
   }else if(k==='reef'){
    disk(0,8,34,'#3baca7',21);disk(0,6,30,'#8dd4bc',16);
    path('M-26 6L-9 -26L0 -9L12 -18L25 10L-4 16Z','#353d3d');
    path('M-26 6L-9 -26L-6 0L12 -18L5 5Z','#ad9975');
   }else if(k==='corsair')ship(s.pending&&s.x+s.y*W===i?45:0,4,t,true);
   else if(k==='island'||k==='port'&&sea||k==='haven'){
    islet(t,k!=='island');text(k==='port'?'Port':k==='haven'?'Repair':'Landfall',0,33);
   }else if(k==='cargo'){
    disk(0,8,17,'#073441',6);box(-12,-12,24,22,'#91572c');box(-10,-10,20,4,'#ffcb70');box(-3,-12,6,22,'#efb050');
   }else if(k==='rock'){
    box(-35,-35,70,71,'#141a20');for(let j=0;j<4;j++)for(let a=0;a<2;a++)box(-34+a*34,-33+j*17,32,15,grad(-33+j*17,15,'#534e49','#292924'));
   }else if(k==='seal'||k==='tablet'){
    light(0,0,82);disk(0,0,19,'#3d2214');disk(0,0,16,k==='seal'?'#ffca58':'#6cced2');text(k==='seal'?'✦':'◆',0,7,'#61371b',21);
   }else if(k==='stairs'){
    light(0,0,94);for(let j=0;j<7;j++)box(-29+j*2,22-j*7,58-j*4,5,'#ffda89');text('Vault',0,-24);
   }else if(k!=='port'){
    g.globalAlpha=.68;g.filter='sepia(.65)';building(k,0,26,56);
   }
  });
 }
 if(!sea){
  for(const x of [245,525,805])for(const y of [50,565]){light(x,y,112);disk(x,y,5,'#ffdc6c',9+Math.sin(t*6));}
  const shade=g.createRadialGradient(px,py,40,px,py,680);
  shade.addColorStop(0,'#100f1800');shade.addColorStop(1,'#090b19ba');box(0,0,1050,630,shade);
 }
 for(const [x,y] of s.trail.slice(-22))disk(x*70+35,y*70+35,3,'#fff2a9c0');
 g.strokeStyle='#ffdd89';g.lineWidth=2;g.beginPath();g.arc(px,py,31+Math.sin(t*3),0,7);g.stroke();
 if(sea)ship(px,py+5,t,false);else{light(px,py,125);sailor(px,py+18,t,'#299690',1.3);}
}
let frame;
function open(title,sub,draw){
 q('h2').textContent=title;q('small').textContent=sub;
 q('footer div').replaceChildren();dialog.showModal();
 let last=0;
 function tick(ms){
  if(!dialog.open)return;
  if(ms-last>32){last=ms;draw(reduced?0:ms/1000);}
  frame=requestAnimationFrame(tick);
 }
 cancelAnimationFrame(frame);frame=requestAnimationFrame(tick);
 q('#leave-field').onclick=()=>dialog.close();
 dialog.onclose=()=>{cancelAnimationFrame(frame);dialog.onkeydown=null;canvas.onclick=null;};
}
function button(label,fn){
 const b=document.createElement('button');b.textContent=label;b.onclick=fn;q('footer div').append(b);return b;
}
export function explore(map,title,data,claim){
 let route='',s=travel(map,''),xx=105,yy=315,busy=false;
 open(title,map.sea?'Sailing  /  Outer waters':'Excavation  /  Buried city',t=>{
  const ease=reduced?1:.39;xx+=(35+s.x*70-xx)*ease;yy+=(35+s.y*70-yy)*ease;
  renderRoute(map,s,t,xx,yy);
 });
 function step(cmd){
  if(busy)return;
  const next=travel(map,route+cmd);
  if(!next){q('p').textContent='Passage blocked. Choose another direction.';return;}
  s=next;route+=cmd;update();
 }
 function update(){
  canvas.focus({preventScroll:true});
  q('footer div').replaceChildren();
  q('strong').textContent=map.sea?'Hull '+s.hp+'/4  ·  Cargo +'+s.bonus:'Seals '+s.keys+'/3  ·  Ore +'+s.bonus;
  q('p').textContent=s.msg||(map.sea?'Steer with arrows. Red sails mark corsairs. The shipyard repairs your hull.':'Walk through the ruins. Gold seals unlock the stair. Blue caches hold ore.');
  if(s.won){
   button(map.sea?'Land · 1 move':'Enter archive · 1 move',async()=>{
    if(busy)return;busy=true;
    try{await claim({...data,path:route});dialog.close();}catch(e){q('p').textContent=e.message;}finally{busy=false;}
   });
  }else if(!s.hp||route.length>=100)q('p').textContent='Expedition ended. Start again for free.';
  else if(s.pending){
   q('p').textContent='Corsairs alongside! Board for 4 cargo at the cost of one hull, or evade and lose up to 3 cargo.';
   button('Board',()=>step('F'));button('Evade',()=>step('P'));
  }else for(const [k,v] of Object.entries({L:'←',U:'↑',D:'↓',R:'→'}))button(v,()=>step(k));
  button('Restart',()=>{if(!busy){route='';s=travel(map,'');update();}});
 }
 dialog.onkeydown=e=>{
  e.stopPropagation();const k={ArrowUp:'U',ArrowDown:'D',ArrowLeft:'L',ArrowRight:'R',w:'U',a:'L',s:'D',d:'R'}[e.key];
  if(k){e.preventDefault();if(!s.pending&&!s.won&&s.hp)step(k);}
 };
 canvas.onclick=e=>{
  if(s.pending||s.won||!s.hp)return;
  const b=canvas.getBoundingClientRect(),dx=(e.clientX-b.left)*1050/b.width-35-70*s.x,dy=(e.clientY-b.top)*630/b.height-35-70*s.y;
  step(Math.abs(dx)>Math.abs(dy)?dx>0?'R':'L':dy>0?'D':'U');
 };
 update();
}
function tree(x,y,n){
 disk(x+5*n,y,17*n,'#28391d60',5*n);box(x-2*n,y-30*n,4*n,30*n,'#513923');
 for(let i=0;i<10;i++){
  const angle=i*2.4;
  disk(x+n*(Math.cos(angle)*7-i*.45),y-(24+i*2+Math.sin(angle)*9)*n,(13-i*.57)*n,['#203f2b','#365e33','#65883d','#99aa50'][Math.floor(i*.4)],(16-i*.6)*n);
 }
}
function smoke(x,y,t){
 for(let i=0;i<7;i++){
  const u=(t*.42+i/7)%1;
  disk(x+u*22+Math.sin(t*2+u*5)*4,y-u*62,3+u*8,'rgba(240,226,209,'+(.45*(1-u))+')');
 }
}
function flame(x,y,t){
 const h=8+Math.sin(t*10)*2;
 light(x,y,23);
 disk(x,y,5,'#ff7435',h);disk(x,y+2,2.5,'#ffea89',h*.7);
}
function pennant(x,y,t,color){
 box(x,y-36,2,36,'#593720');disk(x+1,y-36,2,'#ffdd80');
 at(x+2,y-35,()=>{
  const wave=Math.sin(4*t)*3;
  path('M0 0Q10 -4 24 '+wave+'L17 6L24 '+(14+wave)+'Q11 10 0 14Z',color);
  disk(7,6,3,'#ffdc80');
 });
}
function stall(x,y,c){
 at(x,y,()=>{
  disk(0,3,54,'#36231966',11);
  for(const i of [-39,37])box(i,-46,5,50,'#59301d');
  box(-42,-18,84,18,'#824a23');box(-45,-20,90,5,'#edb660');
  for(let i=0;i<8;i++){
   const col=i%2?'#fbe3ac':c;
   box(-48+i*12,-61,12,22,col);disk(-42+i*12,-39,6,col);
   disk(-36+i*10,-24,5,i%3?'#dfa037':'#ae4321');
  }
 });
}
function label(x,y,str){
 const w=12+str.length*8.4;
 box(x-w/2,y-17,w,25,'#0e2828dd');text(str,x,y,'#ffe3a1',15);
}
const workers=[];
function town(m,t,jobs){
 workers.length=0;
 seaFloor(t);
 const {stage}=m.civ,style=styles[m.house];
 const draw=(kind,x,y,size)=>citySprite(g,m.house,stage,kind,x,y,size);
 const land='M0 0H1050V400Q923 533 745 486T464 519Q350 540 298 500T0 551Z';
 for(const [color,width] of [['#93fff436',81],['#9df7e899',53],['#ffe8ad',40],['#ba9964',22]])path(land,color,width);
 const soil={atlas:'#c1a766',gadeirus:'#96af7b',azaes:'#a6bc61',mneseus:'#c08959'}[m.house];
 path(land,grad(0,505,'#405d39',soil));
 g.save();g.clip(new Path2D(land));
 for(let i=0;i<1900;i++)disk(i*131.77%1050,i*38.9%540,i%5,i%2?'#f1cd6740':'#1d391a27',1.5);
 for(let j=0;j<2;j++)for(let i=0;i<42;i++)tree(i*26+Math.sin(i)*13,j*28+20+Math.cos(i*17)*18,1.45+j*.16);
 const roads=['M-5 377Q205 320 490 358T1060 326','M538 100L510 361L527 543','M180 60L229 354L355 536','M867 80L813 361L949 499','M80 178Q618 146 998 197'];
 for(const d of roads.slice(0,stage===1?2:stage===2?4:5)){
  const w=stage===1?14:stage===2?19:29;
  path(d,'#553e2866',w+5);path(d,stage>=4?'#ede0b6':'#e1b671',w);
  if(stage>=3){g.setLineDash([7,1]);path(d,stage>=4?'#c9af84':'#c5985c',w-6);g.setLineDash([]);}
 }
 if(stage>=3){
  for(let i=0;i<22;i++)if(i<9||i>12)building('wall_stone',i*49+10,64,49);
  for(const x of [56,400,651,990]){draw('tower',x,77,73);pennant(x+18,43,t+x,style.cloth);}
 }
 if(stage>=4)for(const side of [-1,1])for(let j=0;j<4;j++){
   const x=525+side*(83+j*22);
   box(x-5,92,10,59,'#e3c494');box(x-5,92,3,59,'#fff1c5');
   box(x-9,88,18,9,'#fff2c7');box(x-10,146,20,7,'#c3a076');
   box(x-13,81,26,7,style.roof);
 }
 for(let i=0;i<11;i++)path('M15 '+(212+i*10)+'l162 -11','#ae8b3c',8);
 for(let j=0;j<6;j++)for(let i=0;i<20;i++)disk(20+i*8,210+j*18,3,'#f9c355',6);
 for(let i=0;i<10;i++)tree(909+(i*37)%121,221+i*11,1+i%3*.25);
 const blocks=m.blocks.filter(b=>!['banner','seawall','wall_timber','wall_stone'].includes(b.kind)).sort((a,b)=>a.by-b.by||a.bx-b.bx);
 const positions=[[301,300],[737,300],[360,151],[681,151],[223,151],[832,151],[388,461],[612,461],[239,460],[782,455],[99,147],[947,157],[406,277],[645,277],[843,286]];
 for(let j=0;j<positions.length;j++){
  const [x,y]=positions[j],k=blocks[j]?.kind,size=j>11?70:94;
  if(!k){
   if(stage>1||j%3===0){tree(x-22,y,1.35);tree(x+9,y-12,1.7);tree(x+32,y,.89);}
   continue;
  }
  disk(x+8,y,size*.56,'#402a2466',12);draw(k,x,y,size);
  if(k==='workshop'){smoke(x+size*.24,y-size*.92,t);flame(x,y-15,t);}
  if(k==='tower')pennant(x+18,y-size*.88,t+x,style.cloth);
  if(k==='observatory')light(x,y-size*.7,19+Math.sin(t*2)*6);
 }
 const size=[0,110,118,135,149,167][stage];
 disk(530,161,size*.55,'#34241766',18);
 draw('landmark',525,166,size);
 if(stage>=3)for(const x of [443,604]){
  box(x-4,123,8,40,style.base);box(x-8,121,16,6,'#583b25');flame(x,116,t+x);
 }
 if(stage===5){
  for(const x of [474,576])pennant(x,211,t+x,style.cloth);
  light(525,26,35+7*Math.sin(t*2));
 }
 if(stage===1){
  draw('home',391,175,76);draw('home',649,182,81);
  for(let i=0;i<10;i++)disk(521+Math.cos(i*.63)*19,301+Math.sin(i*.63)*8,5,'#5f5445');
  flame(521,294,t);smoke(522,282,t);
 }else{
  stall(468,345,style.cloth);stall(568,345,style.roof);
  if(stage>=4)stall(519,287,style.shade);
 }
 g.restore();
 const walls=m.blocks.filter(b=>b.kind==='seawall');
 for(let i=0;i<Math.min(12,walls.length);i++)building('seawall',40+i*43,524-i*4,44);
 if(stage>=2){
  for(let i=0;i<12;i++)box(505,478+i*11,48,10,i%2?'#926545':'#ab8051');
  ship(582,562,t,false);
  if(stage>=3)ship(730+Math.sin(t*.3)*50,574,t+2,false);
  if(stage===5)ship(905+Math.cos(t*.33)*50,535,t+1,false);
 }
 for(let i=0;i<6;i++){
  const x=47+i*28,y=439+14*Math.sin(t*.6+i*7);
  disk(x,y,13,'#59432b88',6);box(x-6,y-9,3,12,'#41342b');box(x+5,y-9,3,12,'#41342b');
  disk(x,y-12,11,'#ffefc7',8);disk(x+9,y-12+Math.sin(t*2+i)*4,5,'#493c33');
 }
 for(const x of [812,688])for(let i=0;i<10;i++)at(x-22+i*7,320+Math.sin(i)*6,()=>{
   path('M-8 5L-5 -7L5 -11L12 5Z',x===812?'#777166':'#804933');
   path('M-8 5L-5 -7L5 -11L1 1Z',x===812?'#b6b2a3':'#e4af58');
 });
 const dest={food:105,stone:812,timber:934,ore:688};
 for(let i=0;i<jobs.length;i++){
  const job=jobs[i],progress=(t*.075+i*.37)%1,u=Math.min(1,(1-Math.abs(2*progress-1))*1.35);
  const x=job?510+(dest[job]-510)*u+(i%3-1)*12:135+i*42%290+Math.sin(t*.56+i)*28;
  const y=365+12*Math.sin(x*.012)+i%3*11-(job?Math.max(0,u-.82)*270:0);
  workers.push([x,y]);sailor(x,y,t+i,['#ac4128','#175f66','#3d4575'][i%3],.92);
  if(job&&u===1)at(x,y-17,()=>{
    g.rotate(-.6+Math.sin(t*6+i)*.68);
    box(0,-2,24,4,'#583523');
    if(job==='food')path('M20 -2Q37 -22 15 -14Q30 -10 16 -2Z','#fce4a0');
    else box(18,-9,7,15,'#bcd0c7');
  });
  if(job&&progress>.5&&u<1)box(x+4,y-18,13,11,({food:'#f1b138',stone:'#bdb4a7',ore:'#58cfbb',timber:'#7b4424'})[job]);
 }
 label(512,stage>=4?210:268,stage>=2?'Market':'Camp');label(112,186,'Fields');label(118,407,'Pasture');label(945,205,'Forest');if(stage>=2)label(525,617,'Harbour');
}
export function visit(m,manage){
 const jobs=m.crews.flatMap(c=>Array(c.villagers).fill(c.res));
 while(jobs.length<m.villagers)jobs.push(null);
 open(m.name+' · '+m.civ.stageName,'House of '+styles[m.house].name+'  /  Stage '+numerals[m.civ.stage],t=>town(m,t,jobs));
 q('strong').textContent=m.villagers+' villagers · '+m.idle+' idle';
 q('p').textContent=['food','stone','timber','ore'].map(k=>k+' × '+jobs.filter(j=>j===k).length).join('   ·   ')+'   ·   Select a worker to inspect their job.';
 canvas.onclick=e=>{
  const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*1050/r.width,y=(e.clientY-r.top)*630/r.height;
  const i=workers.findIndex(p=>Math.hypot(x-p[0],y-p[1]+15)<26);
  if(i>=0)q('p').textContent='Villager '+(i+1)+' · '+({stone:'Quarrying stone',food:'Harvesting grain',ore:'Mining orichalcum',timber:'Cutting timber'}[jobs[i]]||'Available for assignment');
 };
 button('Crews & market',()=>{dialog.close();manage();});
}

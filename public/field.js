import {islands,discoveries,panorama} from './discoveries.js';
import {trades,roster,worker,output} from './workday.js';
import {streetLots,citySprite,styles,numerals} from './architecture.js';
import {engagement,chartView} from './naval.js';
import {prefs} from './preferences.js';
import {soundscape,play} from './sound.js';
import {W,H,travel,choices} from './routes.js';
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
function floorTile(x,y){
 box(x+1,y+1,68,68,grad(y,70,'#38555a','#1b333c'));
 box(x+4,y+3,61,2,'#b3926544');box(x+5,y+63,62,2,'#211d1c66');
 for(let i=0;i<10;i++)disk(x+(x+y+i*17)%67,y+(y+i*27)%67,1,'#221b1666');
}
function light(x,y,r){
 const glow=g.createRadialGradient(x,y,1,x,y,r);
 glow.addColorStop(0,'#ffcb64a8');glow.addColorStop(.25,'#fb903b44');glow.addColorStop(1,'#ff993300');
 box(x-r,y-r,r*2,r*2,glow);
}
function renderRoute(map,s,t,px,py,info){
 {
  box(0,0,1050,630,'#06161e');
  for(let i=0;i<W*H;i++)floorTile(i%W*70,Math.floor(i/W)*70);
 }
 g.setLineDash([4,9]);
 for(let y=0;y<H;y++)path('M0 '+(35+y*70)+'h1050','#e7cc9a14',1);
 g.setLineDash([]);
 for(const [i,k] of map.cells){
  if(s.used.has(i)&&['seal','tablet'].includes(k))continue;
  at(i%W*70+35,Math.floor(i/W)*70+35,()=>{
   if(k==='rock'){
    box(-35,-35,70,71,'#141a20');for(let j=0;j<4;j++)for(let a=0;a<2;a++)box(-34+a*34,-33+j*17,32,15,grad(-33+j*17,15,'#534e49','#292924'));
   }else if(k==='chamber'){
    const c=s.bonus===2?'#67fff0':'#9c8360';
    light(0,0,74);path('M-26 26V-7A26 26 0 0 1 26 -7V26Z','#0b1822');
    path('M-26 26V-7A26 26 0 0 1 26 -7V26',c,6);
    for(const i of [-1,1])text('◆',i*10,5,s.bonus>(i+1)/2?'#68f5fb':'#7c7571',18);
    text(s.chamber?'Found':'Chamber',0,29,c,14);
   }else if(k==='seal'||k==='tablet'){
    light(0,0,82);disk(0,0,19,'#3d2214');disk(0,0,16,k==='seal'?'#ffca58':'#6cced2');text(k==='seal'?'✦':'◆',0,7,'#61371b',21);
   }else if(k==='stairs'){
    light(0,0,94);for(let j=0;j<7;j++)box(-29+j*2,22-j*7,58-j*4,5,'#ffda89');text('Vault',0,-24);
   }else if(k!=='port'){
    g.globalAlpha=.88;citySprite(g,info.house,4,k,0,26,60);
   }
  });
 }
 {
  for(const x of [245,525,805])for(const y of [50,565]){light(x,y,112);disk(x,y,5,'#ffdc6c',9+Math.sin(t*6));}
  for(let i=0;i<90;i++)disk((i*71.4)%1050,(i*91.1+630-t*6%630)%630,1.4,'#ffdc9788');
  const shade=g.createRadialGradient(px,py,40,px,py,680);
  shade.addColorStop(0,'#100f1800');shade.addColorStop(1,'#090b19ba');box(0,0,1050,630,shade);
 }
 for(const [x,y] of s.trail.slice(-22))disk(x*70+35,y*70+35,3,'#fff2a9c0');
 g.strokeStyle='#ffdd89';g.lineWidth=2;g.beginPath();g.arc(px,py,31+Math.sin(t*3),0,7);g.stroke();
 {light(px,py,125);sailor(px,py+18,t,'#299690',1.3);}
}
let frame;
function open(title,sub,draw){
 q('h2').textContent=title;q('small').textContent=sub;
 q('footer div').replaceChildren();dialog.showModal();
 soundscape(dialog.classList.contains('streets')?'village':dialog.classList.contains('voyage')?'voyage':'island');
 let last=0;
 function tick(ms){
  if(!dialog.open)return;
  if(ms-last>(prefs.saver?50:32)){last=ms;draw(reduced?0:ms/1000);}
  frame=requestAnimationFrame(tick);
 }
 cancelAnimationFrame(frame);frame=requestAnimationFrame(tick);
 q('#leave-field').onclick=()=>dialog.close();
 dialog.onclose=()=>{soundscape("island");cancelAnimationFrame(frame);dialog.onkeydown=null;canvas.onclick=null;
  dialog.classList.remove('voyage','streets');canvas.removeAttribute('aria-label');dialog.oncancel=null;
 };
}
function button(label,fn){
 const b=document.createElement('button');b.textContent=label;b.onclick=fn;q('footer div').append(b);return b;
}
// An ancestor's sealed artifact is revealed only by the two-shard route.
function familySeal(item,t){
 at(525,247,()=>{
   light(0,0,174);
   for(let i=0;i<2;i++){
     g.save();g.rotate(t*.12*(i?1:-1));
     for(let j=0;j<24;j++){
       g.rotate(Math.PI/12);
       box(-1,68+i*10,2,j%3?4:10,'#ffd585ab');
     }
     g.restore();
   }
   disk(0,0,62,grad(-62,124,'#fff9ac','#995522'));
   disk(0,0,57,'#502918');disk(0,0,53,grad(-53,106,'#1d6c6a','#0c252e'));
   for(let i=0;i<12;i++){
     g.rotate(Math.PI/6);
     path('M0 -48L8 -22L0 -27L-8 -22Z',i%2?'#d39648':'#ffda7c');
   }
   disk(0,0,26,'#d4994c');disk(0,0,21,'#205360');
   path('M0 -18L14 0L0 18L-14 0Z','#65ddc8');
   path('M0 -18L0 0L-14 0Z','#e3ffde');
   path('M14 0L0 18V0Z','#258787');
   box(-284,96,568,47,'#08262cee');
   box(-284,96,568,1,'#dbad60');box(-284,142,568,1,'#dbad60');
   g.font='bold 23px Georgia';g.textAlign='center';g.fillStyle='#ffdf93';g.fillText(item,0,127,540);
 });
}
export function explore(map,title,data,claim,info={}){
 let route='',xx=105,yy=315,busy=false,fx=null,timer;
 if(info.practice)dialog.dataset.practice='1';
 else delete dialog.dataset.practice;
 const key=map.sea?(info.revisit?'return74:':'helm55:')+info.player+':'+map.seed+':'+data.key:'dig56:'+info.player+':'+info.year+':'+map.seed;
 {
  try{const path=sessionStorage.getItem(key);if(path&&travel(map,path))route=path;}catch{}
  dialog.classList.add('voyage');
 }
 let s=travel(map,route);
 xx=s.x*70+35;yy=s.y*70+35;
 function save(path){
  try{if(path)sessionStorage.setItem(key,path);else sessionStorage.removeItem(key);}catch{}
 }
 open(title,map.sea?'Outer waters':'Excavation  /  Buried city',t=>{
  const ease=reduced?1:.39;xx+=(35+s.x*70-xx)*ease;yy+=(35+s.y*70-yy)*ease;
  if(!map.sea&&s.won){
   box(0,0,1050,630,grad(0,630,'#071723','#19474c'));
   light(525,300,420);
   for(const side of [-1,1])for(let i=0;i<2;i++){
    const x=525+side*(405+i*77);box(x-26,65,52,500,grad(60,500,'#ab9060','#443c38'));
    for(let j=0;j<11;j++)box(x-28,j*46+66,56,3,'#3c3228');
    box(x-37,57,74,24,'#e3bb74');box(x-38,556,76,24,'#b38b54');
    light(x,440,110);disk(x,440,9,'#ffd26f',17+Math.sin(t*6));
   }
   text('◆     SEASON '+info.season+'     ◆',525,61,'#ffd480',21);
   text(title,525,108,'#ffeaca',Math.min(32,920/title.length));
   text('The settlement before the Flood',525,145,'#96ddd5',20);
   const sealed=s.chamber&&info.artifact;
   if(sealed)familySeal(info.artifact,t);
   const size=sealed?Math.min(49,146/Math.max(1,...info.buildings.map(b=>b[1]+1))):49;
   for(const [x,y,k] of info.buildings)citySprite(g,info.house,info.stage||4,k,525+(x-5.5)*size,549-y*size,size+1);
   box(222,550,606,8,'#fdd58a');
   text(s.chamber?'Inner chamber open   ·   Choose your heirloom':'Three seals restored   ·   Archive open',525,600,'#ffe6ae',23);
  }else if(!map.sea)renderRoute(map,s,t,xx,yy,info);
  else if(s.pending)engagement(g,s,info.house,t,fx);
  else chartView(g,map,s,t,xx,yy,info);
 });
 const shore=document.createElement('section');
 shore.className='arrival';shore.hidden=true;canvas.after(shore);
 const cleanup=dialog.onclose;
 dialog.onclose=()=>{shore.remove();canvas.style.display='';delete dialog.dataset.practice;clearTimeout(timer);cleanup();};
 function step(cmd){
  if(busy)return;
  const next=travel(map,route+cmd);
  if(!next){q('p').textContent='Passage blocked. Choose another direction.';return;}
  fx=null;
  route+=cmd;save(route);
  if(s.battle&&!reduced&&['V','M','B'].includes(cmd)){
   fx={cmd,order:s.battle.intent.name,start:performance.now()};
   busy=true;
   for(const el of q('footer div').children)el.disabled=true;
   play(cmd==='V'?'arrow':cmd==='M'?'hit':'knock');
   timer=setTimeout(()=>{
    busy=false;fx=null;s=next;play(s.hp?'splash':'crumble');update();
   },820);
   return;
  }
  if(map.sea&&next.pending)play('chime');
  s=next;update();
 }
 function update(){
  canvas.focus({preventScroll:true});
  q('footer div').replaceChildren();
  q('strong').textContent=map.sea?'Hull '+s.hp+'/4  ·  '+(info.revisit?'Free revisit':'Cargo +'+s.bonus):'Seals '+s.keys+'/3  ·  Shards '+s.bonus+'/2';
  if(map.sea){
   const heading=s.battle?'Corsair battle':s.pending==='wreck'?'Shipwreck':s.pending==='trader'?'Merchant':s.won?'Landfall':info.mapped?'Charted waters':'Uncharted waters';
   q('small').textContent=heading+'  /  '+(100-route.length)+' commands left';
   const intent=s.battle?s.battle.intent:null;
   const location='Column '+(s.x+1)+', row '+(s.y+1)+'.';
   canvas.setAttribute('aria-label',heading+'. '+location+(intent?' '+s.battle.name+' has '+s.battle.hp+' hull. '+intent.name+', '+intent.hit+' incoming damage.':''));
  }
  const help=map.sea?'Steer with arrows or tap a direction. Storms cost 1 hull. Watch for red and purple corsairs.':'Walk through the ruins. Gold seals unlock the stair. Blue caches hold ore.';
  q('p').textContent=map.sea&&!route?help:s.msg||help;
  if(!map.sea&&!route)q('p').textContent='Collect three gold seals. Two optional blue shards open the inner chamber before the vault.';
  if(info.site){
   const island=islands[info.site.house],found=new Set([...info.found,...discoveries(info.site.house,s.trail)]);
   const mark=island.sites.find(([x,y])=>s.x===x&&s.y===y);
   q('strong').textContent+=' · Sites '+found.size+'/2';
   if(!route)q('p').textContent='Reach the golden harbour. Visit gold diamonds for optional discoveries. Storms cost 1 hull.';
   if(mark&&!s.pending)q('p').textContent=mark[2]+' · '+mark[3];
   shore.hidden=!s.won;canvas.style.display=s.won?'none':'';
   if(s.won){
     shore.innerHTML=panorama(info.site.house)+'<article><h3>'+info.site.relic+'</h3><aside>'+island.tale+'</aside>'+
       island.sites.map(([, ,name,story],i)=>found.has(i)?'<div>◆ <b>'+name+'</b> · '+story+'</div>':'').join('')+'</article>';
   }
  }
  if(s.won && info.practice){
   const score=info.practice(route.length);
   q('p').textContent='Practice complete · '+route.length+' commands · Best '+score+'. No loot or moves spent.';
   button('Finish',()=>{save('');dialog.close();});
  }else if(s.won){
   if(map.sea)q('p').textContent=info.revisit?'Save your discoveries for free. No additional cargo or relic.':'Relic secured · '+info.base+' + '+s.bonus+' '+info.resource+' up to storage capacity. Land to claim.';
   const take=(label,legacy)=>button(label,async()=>{
    if(busy)return;busy=true;
    q('#leave-field').disabled=true;
    dialog.oncancel=e=>e.preventDefault();
    try{await claim({...data,path:route,legacy});save('');dialog.close();}
    catch(e){q('p').textContent=e.message;}
    finally{busy=false;q('#leave-field').disabled=false;dialog.oncancel=null;}
   });
   if(s.chamber){
    q('p').textContent='One move. Scroll grants an extra eligible technology or 1 ore. Hammer adds up to 12 stone. Both include the tablet.';
    if(info.cache)q('p').textContent+=' Family cache · Up to 4 '+info.cache+' with either choice.';
    const plans=take('Architect’s scroll','plans'),tools=take('Mason’s hammer','tools');
    for(const [button,label] of [[plans,info.plans],[tools,info.tools]])if(label){
      const hint=document.createElement('span');hint.textContent=label;button.append(hint);
    }
   }else take(info.revisit?'Save log · Free':map.sea?'Land · 1 move':'Enter archive · 1 move');
   if(!s.chamber&&info.tools)q('p').textContent+=' Inherit '+info.tools+'.';
  }else if(!s.hp||route.length>=100)q('p').textContent=s.hp?'Command limit reached. Restart for free.':'Ship lost. No move spent. Restart for free.';
  else if(s.pending){
   const b=s.battle;
   q('p').textContent=b?(s.msg?s.msg+' · ':'')+'Block an incoming hit to ready your ram. The enemy flees after round six.':
    s.pending==='wreck'?'Rescue the pilot to reveal more of the chart or take the cargo.':'A refit restores up to two hull. Provisions are free.';
   for(const [cmd,name,note,off] of choices(s)){
    const el=button(name,()=>step(cmd));
    const hint=document.createElement('span');hint.textContent=note;el.append(hint);el.disabled=!!off;el.dataset.command=cmd;
   }
  }else for(const [k,v] of Object.entries({L:'←',U:'↑',D:'↓',R:'→'})){
   const el=button(v,()=>step(k));
   el.setAttribute('aria-label',({L:'West',U:'North',D:'South',R:'East'})[k]);
  }
  const restart=button('Restart',()=>{if(!busy){route='';save('');fx=null;s=travel(map,'');xx=105;yy=315;update();}});
  restart.className='secondary';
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
function artisan(p,t,chosen,style){
 const {x,y,i,job,work,load,face}=p, beat=t*6+i;
 const skin=['#c8794e','#edb583','#945233','#d8935a'][i%4];
 const swing=work?Math.sin(beat):0, stride=work?0:Math.sin(beat)*6;
 at(x,y,()=>{
  if(chosen){disk(0,0,22,'#ffd86b',8);disk(0,0,19,'#30796e',6);}
  disk(0,0,14,'#36231877',4);
  g.scale(face,1);
  for(const k of [-1,1]){
   const lift=work?0:Math.max(0,k*Math.cos(beat))*4,foot=3*k+k*stride;
   path('M'+(3*k)+' -14L'+(3*k+stride*k*.45+lift)+' -8L'+foot+' '+(-2-lift),k===1?'#784837':'#402724',4);
   box(foot-2,-3-lift,7,3,'#33251f');
  }
  g.translate(0,work?swing*2:Math.abs(stride)*-.45);
  path('M-7 -28Q-1 -32 6 -27L10 -10L-10 -10Z',trades[job][2]);
  path('M-7 -27L6 -16L8 -20L-3 -29Z',style.cloth);
  disk(1,-22,2,style.highlight);
  if(!work&&!load)path('M4 -25L'+(6+stride)+' -15',skin,4);
  box(-8,-18,16,3,'#ebbc5f');box(-8,-12,17,2,'#ffdda0');
  disk(0,-34,7,skin,8);disk(6,-33,2,skin);disk(4,-35,1,'#261516');
  path('M-7 -29Q-13 -43 2 -43L8 -38H-2L-4 -29Z','#39261e');
  if(i%3===1)disk(-7,-39,5,'#593322');
  if(i%3===2)path('M-5 -32Q1 -28 7 -32L4 -25L-3 -26Z','#45281f');
  if(job==='food'){disk(0,-40,12,'#d6a251',3);disk(0,-42,7,'#ffdd8a',5);}
  else{box(-8,-40,16,3,'#f6dfa2');box(-10,-38,4,7,'#d49845');}
  if(load){
   if(job==='timber')for(let j=0;j<3;j++){box(-16,-27+j*5,30,5,'#774022');disk(14,-25+j*5,3,'#ffce84');}
   else{
    for(let j=0;j<5;j++)disk(j*4-4,-24-j%2*3,5,job==='ore'?'#63dbc9':job==='stone'?'#9caab4':'#ffc744',job==='food'?10:5);
    path('M-7 -22H18L14 -11H-3Z','#985830');box(-7,-22,25,3,'#e9b764');box(-4,-16,19,2,'#d39241');
   }
  }
  if(work)at(9,-20+4*swing,()=>{
   g.rotate(-.46+swing*.99);box(-3,-2,26,4,'#5d3525');
   path(({food:'M20 0Q37 -23 12 -17Q28 -14 17 0Z',timber:'M18 -6L23 -6L29 8L15 8Z'})[job]||'M18 -12Q27 -4 20 14L19 2L16 -1Z','#dcf3ec');
   if(swing>.62)for(let n=0;n<3;n++)disk(24+n*3,7-n*5,1.4,'#fff0a6');
  });
  const wrist=load?9:work?10:-5-stride;
  path('M-5 -24L-3 -17L'+wrist+' '+(work?-20+swing*4:load?-15:-12),skin,4);
 });
}
function town(m,t,people,selected,lots){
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
  for(let i=0;i<22;i++)if(i<9||i>12)draw('wall_stone',i*49+10,64,49);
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
 for(const [j,{x,y,kind:k,size,fallen}] of lots.entries()){
  if(!k){
   if(stage>1||j%3===0){tree(x-22,y,1.35);tree(x+9,y-12,1.7);tree(x+32,y,.89);}
   continue;
  }
  disk(x+8,y,size*.56,'#402a2466',12);
  if(fallen){draw('rubble',x,y,size);continue;}
  path('M'+(x-size*.4)+' '+y+'l-19 -15l15 -41l44 31Z','#30211644');
  draw(k,x,y,size);
  if(k==='home'||k==='granary'){
    for(const side of [-1,1]){
      const a=x+side*size*.4;
      disk(a,y-4,8,'#853d28',7);disk(a,y-10,7,'#eea65a',3);
      for(let n=-1;n<=1;n++)disk(a+n*4,y-14-Math.cos(n)*4,4,n?'#47662b':'#87a937',7);
    }
  }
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
 for(let i=0;i<Math.min(12,walls.length);i++)draw('seawall',40+i*43,524-i*4,44);
 if(stage>=2){
  for(let i=0;i<12;i++)box(505,478+i*11,48,10,i%2?'#926545':'#ab8051');
  for(const x of [505,553])for(let y=490;y<610;y+=38){
   disk(x,y+4,9,'#142d3577',4);box(x-4,y-13,8,17,'#573523');
   disk(x,y-13,5,'#f4ca88',3);box(x-5,y-5,10,3,'#d0a164');
   if(y<500){box(x-2,y-34,4,22,style.shade);flame(x,y-36,t+x);}
  }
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
 for(let j=0;j<4;j++){
   box(920,335+j*6,44,6,'#784526');disk(963,338+j*6,4,'#fcc179');
 }
 for(const p of [...people].sort((a,b)=>a.y-b.y))artisan(p,t,p.i===selected,style);
 label(812,274,'Quarry');label(688,274,'Mine');
 label(512,stage>=4?210:268,stage>=2?'Market':'Camp');label(112,186,'Fields');label(118,407,'Pasture');label(945,205,'Forest');if(stage>=2)label(525,617,'Harbour');
}
export function visit(m,manage){
 const jobs=roster(m);
 let selected=-1,people=[],left=0,top=0,zoom=1,previous='';
 const buttons=new Map();
 const lots=streetLots(m);
 const tour=[{x:525,y:166,size:[0,110,118,135,149,167][m.civ.stage],kind:'landmark'},...lots.filter(l=>l.kind)];
 let stop=-1;
 function choose(i,index=-1){
   stop=index;
   selected=i;
   for(const [key,b] of buttons)b.setAttribute('aria-pressed',String(key===(stop>=0?'tour':jobs[i]||'all')));
 }
 function draw(t){
   people=jobs.map((job,i)=>worker(job,i,reduced?16*(1-(i*.317)%1):t,m.hungry));
   const site=tour[stop];
   const p=site?{x:site.x,y:site.y-site.size*.35}:people[selected];
   zoom=site?Math.min(4,480/site.size):p?2.6:1;
   left=p?Math.max(0,Math.min(1050-1050/zoom,p.x-525/zoom)):0;
   top=p?Math.max(0,Math.min(630-630/zoom,p.y-375/zoom)):0;
   g.save();g.scale(zoom,zoom);g.translate(-left,-top);
   town(m,t,people,selected,lots);g.restore();
   const info=site?(stop+1)+' / '+tour.length+' · '+(stop===0?m.civ.stageName:site.kind[0].toUpperCase()+site.kind.slice(1)+' · Column '+(site.bx+1)+', row '+(site.by+1))+(site.fallen?' · Fallen. Use Put back in Construction.':''):p?'Villager '+(selected+1)+' · '+p.state+' · '+output(m,p.job):
     'Tap a building or villager. Choose Buildings or a crew again to cycle through them.';
   if(info!==previous){q('p').textContent=info;previous=info;}
 }
 dialog.classList.add('streets');
 canvas.setAttribute('aria-label','Settlement and crew routes. Use the crew buttons below to follow a villager.');
 open(m.name+' · '+m.civ.stageName,'House of '+styles[m.house].name+'  /  Stage '+numerals[m.civ.stage],draw);
 q('strong').textContent=m.villagers+' villagers · '+m.idle+' idle'+(m.hungry?' · Food shortage':'');
 buttons.set('all',button('Overview',()=>choose(-1)));
 buttons.set('tour',button('Buildings',()=>choose(-1,(stop+1)%tour.length)));
 for(const [job,[label]] of Object.entries(trades)){
   const ids=jobs.map((k,i)=>k===job?i:-1).filter(i=>i>=0);
   if(ids.length)buttons.set(job,button(label+' · '+ids.length,()=>choose(ids[(ids.indexOf(selected)+1)%ids.length])));
 }
 choose(-1);
 canvas.onclick=e=>{
   const r=canvas.getBoundingClientRect(),x=left+(e.clientX-r.left)*1050/r.width/zoom,y=top+(e.clientY-r.top)*630/r.height/zoom;
   const nearest=people.map(p=>[Math.hypot(x-p.x,y-p.y+18),p.i]).sort((a,b)=>a[0]-b[0])[0];
   if(nearest&&nearest[0]<32)return choose(nearest[1]);
   choose(-1,tour.findIndex(l=>Math.abs(l.x-x)<l.size*.48&&y<=l.y&&y>=l.y-l.size));
 };
 button('Manage crews',()=>{dialog.close();manage();});
}

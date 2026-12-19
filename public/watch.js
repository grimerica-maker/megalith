// Illustrated local forecasts. All dates, risk estimates and outcomes come
// from the board clock on the server.
const icons={ash:'▲',storm:'ϟ',drought:'☀',tremor:'⌁'};
const palettes={
 ash:['#32263e','#fb804e','#ffdf88','#84404a','#351f33','#ac5241'],
 storm:['#142237','#50788a','#d6fffd','#3e5f72','#11293d','#24677a'],
 drought:['#ab532d','#ffbd56','#fff1a1','#c6793c','#542e2b','#c8834b'],
 tremor:['#153c52','#f7aa71','#fff0bd','#687179','#233744','#405e67']
};
function scene(canvas,kind){
 const g=canvas.getContext('2d');
 const [sky,base,light,ridge,rock,water]=palettes[kind];
 const storm=kind==='storm',ash=kind==='ash',dry=kind==='drought';
 let seed=219;
 function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
 function poly(fill,...pts){
   g.fillStyle=fill;g.beginPath();
   for(let i=0;i<pts.length;i+=2)g.lineTo(pts[i],pts[i+1]);
   g.closePath();g.fill();
 }
 function disc(x,y,r,c){
   g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
 }
 const grad=g.createLinearGradient(0,0,0,220);
 grad.addColorStop(0,sky);grad.addColorStop(.79,base);grad.addColorStop(1,light);
 g.fillStyle=grad;g.fillRect(0,0,900,256);
 for(let i=7;i>0;i--)disc(625,112,55+i*13,light+'0d');
 disc(625,112,dry?71:48,light);
 for(let i=0;i<35;i++)poly(light+'25',rand()*920,rand()*123,520+rand()*450,115,680,128);
 for(let x=-40;x<980;x+=48){
   const y=135+rand()*49;
   poly(ridge,x-120,208,x,y,x+28,y+16,x+57,y+10,x+142,208);
 }
 poly(rock,80,211,232,160,328,ash?89:67,357,ash?90:86,401,132,533,191,607,208);
 for(let i=0;i<30;i++){
   const x=325+rand()*35;
   poly(ridge+'70',x,95+rand()*27,x-25+rand()*140,185,x+rand()*80,184);
 }
 if(ash){
   for(let i=0;i<105;i++){
     const z=rand(),x=339+z*z*184+(rand()-.5)*z*113;
     disc(x,90-118*z,5+rand()*z*49,i%2?'#3b2c39b0':'#58333daa');
   }
   for(let i=0;i<65;i++){
     const x=343+(rand()-.5)*180;
     disc(x,85-rand()*(89-Math.abs(x-343)*.65),.6+rand()*2,light);
   }
   poly('#ff742c',246,159,316,101,329,88,357,90,381,119,387,139,452,174,382,143,371,120,345,97,327,98);
   poly('#ffe892',275,135,327,88,358,90,380,118,350,96,328,94);
 }
 if(storm){
   for(let i=0;i<80;i++)disc(rand()*920,rand()*43-18,20+rand()*50,'#11243c9c');
   poly('#efffff',550,29,476,99,512,89,461,180,547,70,510,80);
 }
 poly(water,0,194,900,194,900,256,0,256);
 for(let i=0;i<130;i++){
   const x=rand()*920,y=195+rand()*61;
   poly(light+'67',x,y,x+rand()*64,y-2,x+15,y+2);
 }
 if(dry||kind==='tremor'){
   for(let i=0;i<12;i++){
     const x=rand()*900;
     poly(rock,x,256,x+27,237,x+4,229,x+45,204,x+13,229,x+42,236,x+14,256);
   }
 }else{
   for(const [x,y] of [[507,219],[557,204]]){
     poly(rock,x-20,y,x+23,y-3,x+12,y+6,x-12,y+7);
     poly(light,x,y-43,x-4,y-5,x-19,y-6);
     poly(base,x+2,y-35,x+17,y-10,x+2,y-6);
   }
 }
 poly(rock,0,130,160,186,302,198,426,231,0,256);
 poly(rock,483,256,637,202,759,189,900,114,900,256);
 for(const [x,y,w] of [[78,167,38],[163,199,45],[228,202,27],[657,215,31],[748,193,62],[829,166,39]]){
   g.save();g.translate(x,y);if(kind==='tremor'&&x===748)g.rotate(.23);
   poly(rock,-w,4,w,4,w,-11,-w,-11);
   for(let j=-2;j<=2;j++)poly(rock,j*w*.34-4,0,j*w*.34-4,-w,j*w*.34+4,-w,j*w*.34+4,0);
   poly(rock,-w,-w+3,0,-w*1.5,w,-w+3);
   poly(light,-w,-w+3,0,-w*1.5,w,-w+3,0,-w*1.37);
   g.restore();
 }
 // Retain the painted scene and animate only its weather layer.
 const still=document.createElement('canvas');
 still.width=canvas.width;still.height=canvas.height;
 still.getContext('2d').drawImage(canvas,0,0);
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 let last=-100;
 function paint(now){
   if(!canvas.isConnected||!canvas.closest('dialog')?.open)return;
   if(now-last>=65){
     last=now;
     const t=motion.matches?0:now/1000;
     g.drawImage(still,0,0);
     atmosphere(g,900,256,0,kind,t);
     if(ash){
       for(let i=0;i<74;i++){
         const f=(i*.731+t*.48)%1;
         disc(342+Math.sin(i*197)*139*f,89-365*f*(1-f)+f*65,1+i%3,f<.6?'#fff3ad':'#fc712e');
       }
     }else if(storm){
       for(let i=0;i<25;i++){
         const x=315+((i*71+t*93)%330),y=201+i%6*7;
         poly('#d0fffe88',x,y,x+12,y-5,x+34,y+1);
       }
     }else if(dry){
       for(let i=0;i<18;i++){
         const x=220+i*30+5*Math.sin(t*2+i),y=201-(i*37+t*14)%70;
         poly('#fff3ce40',x,y,x+38,y-3,x+72,y);
       }
     }else{
       for(const base of [161,741]){
         for(let i=0;i<44;i++){
           const f=(i*.413+t*.69)%1;
           disc(base+Math.sin(i*33)*f*83,base===161?198-f*35:194-f*41,3+f*10,'#e5bb8029');
         }
       }
     }
   }
   if(!motion.matches)requestAnimationFrame(paint);
 }
 requestAnimationFrame(paint);
}
export function atmosphere(g,w,h,top,kind,time){
 if(!kind||top>=h)return;
 const [sky,base,light]=palettes[kind];
 g.save();g.translate(0,top);h-=top;
 const grad=g.createLinearGradient(0,0,0,h);
 grad.addColorStop(0,sky+'73');grad.addColorStop(.6,base+'1f');grad.addColorStop(1,base+'08');
 g.fillStyle=grad;g.fillRect(0,0,w,h);
 const rain=kind==='storm',ash=kind==='ash';
 if(rain&&time>0){
   const k=Math.max(0,1-Math.abs(time%8-3)*2);
   g.fillStyle='rgba(185,236,255,'+k*.17+')';g.fillRect(0,0,w,h);
 }
 if(kind==='drought'||kind==='tremor'){
   for(let i=0;i<12;i++){
     const x=w*((i*.647+time*.045)%1),y=h*(.52+.34*(i%5)/5);
     const haze=g.createRadialGradient(x,y,0,x,y,w*.12);
     haze.addColorStop(0,kind==='drought'?'#ffbd5026':'#d7b48c24');haze.addColorStop(1,'#e0b76e00');
     g.fillStyle=haze;g.fillRect(x-w*.12,y-w*.12,w*.24,w*.24);
   }
 }
 for(let i=0;i<(rain?170:72);i++){
   const x=((i*139.37-time*(rain?117:20))%w+w)%w;
   const y=(i*47.43+time*(rain?334:ash?28:7))%h;
   g.fillStyle=ash&&i%3?'#32263299':light+'a8';
   if(rain){g.fillRect(x,y,1,2);g.beginPath();g.moveTo(x,y);g.lineTo(x+6,y-15);g.strokeStyle=light+'66';g.stroke();}
   else if(kind==='drought'||kind==='tremor')g.fillRect(x,y*.42+h*.58,2+i%12,1);
   else g.fillRect(x,y,1+i%3,2);
 }
 g.restore();
}
const byId=id=>document.getElementById(id);
const chip=byId('weather-chip'),dialog=byId('watch');
let selected,working=false;
export function updateWatch(me,prepare,go){
 const w=me.dayClock&&!me.tutorial&&me.board?.status==='live'&&me.civ?.watch;
 chip.hidden=!w;
 if(!w){if(dialog.open)dialog.close();return;}
 const {entries,day}=w;
 const focus=entries.find(e=>e.day>=day-1)||entries.at(-1);
 const label=focus.day<day?'Reports':focus.day===day?'Today':focus.prepared?'Ready':'Day '+focus.day;
 const short={ash:'Ash',tremor:'Quake',drought:'Drought',storm:'Storm'};
 chip.textContent=icons[focus.kind]+' '+short[focus.kind]+' · '+label;
 chip.classList.toggle('imminent',!focus.prepared&&focus.day-day<=1&&focus.day>=day);
 chip.onclick=()=>{selected=focus.day;render();dialog.showModal();};
 if(dialog.open)render();
 function render(){
   const e=entries.find(x=>x.day===selected)||focus;
   const n=e.day-day;
   const phase=n<0?'Report':n===0?'Today':n===1?'Next dawn':'In '+n+' days';
   dialog.innerHTML='<header><b>Island watch</b><button aria-label="Close forecast">×</button></header>'+
     '<canvas width="900" height="256" aria-hidden="true"></canvas><nav aria-label="Local hazards"></nav>'+
     '<article><small>DAY '+e.day+' / 28  ·  '+phase.toUpperCase()+'</small><h2>'+e.title+'</h2>'+
     '<p></p><section aria-live="polite"></section><footer></footer></article>';
   dialog.querySelector('header button').onclick=()=>dialog.close();
   scene(dialog.querySelector('canvas'),e.kind);
   function button(parent,text,fn,off=false){
     const b=document.createElement('button');b.textContent=text;b.disabled=off;b.onclick=fn;dialog.querySelector(parent).append(b);return b;
   }
   for(const x of entries){
     const b=button('nav','Day '+x.day,()=>{selected=x.day;render();dialog.querySelector('[aria-pressed=true]').focus();});
     b.setAttribute('aria-pressed',x.day===e.day);
     const name=document.createElement('span');
     name.textContent=(x.prepared?'✓ ':'')+short[x.kind];b.append(name);
   }
   const status=dialog.querySelector('section');
   dialog.querySelector('p').textContent=e.result?.rough&&n<0?'The storm cut fishing yields in half and reduced new cargo by 4.':e.result?.message||e.warning;
   if(e.result){
     const goal=e.goal;
     if(goal){
       status.textContent=goal.done?'✓ Recovery complete':goal.text;
       if(!goal.done)button('footer',goal.go==='gather'?'Manage crews':'Open settlement',()=>{dialog.close();go(goal.go);});
     }else if(e.result.rough){
       status.textContent=n===0?'Normal trade winds return at dawn.':'The sea is calm again.';
       button('footer','View voyages',()=>{dialog.close();go('voyages');});
     }else status.textContent='✓ No repairs needed';
   }else if(e.prepared){
     status.textContent='✓ Protected for day '+e.day+' · No further work needed';
   }else{
     const enough=me.resources[e.cost]>=e.amount;
     status.textContent=e.detail+' You have '+me.resources[e.cost]+' '+e.cost+'.';
     button('footer',e.action+' · '+e.amount+' '+e.cost,async ev=>{
       if(working)return;
       ev.currentTarget.disabled=true;working=true;
       try{await prepare({op:'prepare',day:e.day,kind:e.kind,board:me.boardId});}
       catch(err){working=false;render();dialog.querySelector('section').textContent=err.message;}
       finally{working=false;}
     },!enough||working);
     const dest=enough&&e.kind==='tremor'?'settlement':'gather';
     button('footer',dest==='settlement'?'Inspect buildings':'Gather supplies',()=>{dialog.close();go(dest);});
     const hint=document.createElement('small');hint.textContent='Preparation prevents this local hazard and costs no moves.';
     dialog.querySelector('article').append(hint);
   }
 }
}

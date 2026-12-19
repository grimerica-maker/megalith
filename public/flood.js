import {prefs,density} from './preferences.js';
import {framing,evacuation,chapters,chapter,recording,clamp,ease,mix} from './flood-timeline.js';
import {cityImage,styles} from './architecture.js';
import {play,setTrack} from './sound.js';

const {PI,sin,cos,abs,max,min}=Math;
const noise=i=>{const v=sin(42.79*i+18.71)*18593;return v-Math.floor(v);};
function gradient(g,y,h,...colors){
  const grad=g.createLinearGradient(0,y,0,h);
  colors.forEach((c,i)=>grad.addColorStop(i/(colors.length-1),c));
  return grad;
}
function disc(g,x,y,r,color){
  g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,2*PI);g.fill();
}
function glow(g,x,y,r,color){
  const grad=g.createRadialGradient(x,y,0,x,y,r);
  grad.addColorStop(0,color);grad.addColorStop(1,color.slice(0,7)+'00');
  g.fillStyle=grad;g.fillRect(x-r,y-r,2*r,2*r);
}
function line(g,x,y,X,Y,w,color){
  g.strokeStyle=color;g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke();
}

function sky(g,w,h,t,image){
  const night=ease(0,5,t)*(1-ease(40,50,t));
  const zoom=1+.06*ease(0,25,t);
  const W=max(w,h*1.65)*zoom,H=W/1.78;
  g.fillStyle=gradient(g,0,h,'#285272','#ffc482','#24404a');g.fillRect(0,0,w,h);
  if(image.naturalWidth)g.drawImage(image,(w-W)/2,(h-H)*.32,W,H);
  g.fillStyle=gradient(g,0,h,'#061324fa','#1d293866','#042130ab','#061923');
  g.globalAlpha=.24+.76*night;g.fillRect(0,0,w,h);g.globalAlpha=1;
  g.fillStyle='rgba(5,12,34,'+night*.29+')';g.fillRect(0,0,w,h);
  // Storm banks and forks of light behind the headland.
  g.save();g.globalAlpha=night;
  for(let i=0;i<37;i++){
    const x=((noise(i)*1.6+t*.012)%1.6-.3)*w;
    glow(g,x,h*(noise(i+32)*.21-.05),h*(.12+noise(i+2)*.31),'#0713288c');
  }
  for(const at of [7.2,17.1,22.4,32.8]){
    const a=1-abs(t-at)/.46;
    if(a<=0)continue;
    let x=w*(.2+noise(at)*.6),y=0;
    glow(g,x,h*.22,h*.5,'#b8eeff4a');
    g.globalAlpha=a*.78;
    for(let j=0;j<16;j++){
      const X=x+(noise(at+j)-.55)*h*.07,Y=y+h*.026;
      line(g,x,y,X,Y,5,'#84cfff48');line(g,x,y,X,Y,1.3,'#e9ffff');
      if(j%5===1)line(g,x,y,x+h*.052,Y+h*.047,1,'#c6efff99');
      x=X;y=Y;
    }
  }
  g.restore();
  if(t>40){
    g.save();g.globalAlpha=ease(40,48,t)*.42;
    for(let i=0;i<15;i++){
      const x=w*(.1+.8*noise(i));
      g.fillStyle=gradient(g,0,h*.8,'#ffffdb00','#ffdd943e','#ffefce00');
      g.beginPath();g.moveTo(w*.33,0);g.lineTo(x,h*.8);g.lineTo(x+w*.09,h*.8);g.fill();
    }
    g.restore();
  }
  if(t<12){
    const k=ease(-2,10,t),x=w*(.76-.56*k),y=h*(.13+.35*k);
    const r=min(w,h)*(.006+.022*k);
    g.save();g.globalAlpha=1-ease(7.6,12,t);g.globalCompositeOperation='lighter';
    glow(g,x,y,w*.34,'#f3431638');glow(g,x,y,r*10,'#fb491576');
    g.translate(x,y);g.rotate(-.48);
    for(let j=0;j<65;j++){
      const length=w*(.07+noise(j)*.33),dy=(noise(j+200)-.5)*r*2;
      const trail=g.createLinearGradient(0,0,length,0);
      trail.addColorStop(0,'#fd8c4055');trail.addColorStop(1,'#fd310100');
      g.lineWidth=1+noise(40+j)*r*.4;g.strokeStyle=trail;
      g.beginPath();g.moveTo(0,dy);g.quadraticCurveTo(length*.4,dy*1.6+sin(j+t*5)*r,length,dy*4);g.stroke();
    }
    for(let i=0;i<105;i++){
      const a=(noise(i*7)+t*.8)%1;
      line(g,a*w*.29,(noise(i)-.5)*r*(3+6*a),a*w*.29+6,(noise(i)-.5)*r*(3+6*a),1.4,'#ff822b80');
    }
    for(let j=1;j<=11;j++){
      const a=(noise(j)+t*.47)%1,X=a*w*.24,Y=(noise(j+46)-.5)*r*(3+8*a);
      glow(g,X,Y,r*.85,'#ff5613b0');disc(g,X,Y,r*.16,'#ffd278');
      line(g,X,Y,X+w*.045,Y*1.2,r*.12,'#ff913675');
    }
    disc(g,0,0,r,'#ffe9aa');glow(g,0,0,r*2,'#ffb53a');g.restore();
    g.fillStyle='rgba(255,225,171,'+.6*ease(4.6,5,t)*(1-ease(5,6,t))+')';g.fillRect(0,0,w,h);
  }
  if(t>5&&t<46){
    g.save();g.globalAlpha=.3*ease(5,14,t)*(1-ease(37,46,t));
    for(let i=1;i<230;i++){
      const x=(noise(i)*1.4+t*.19)%1.4-.2,y=(noise(-i)+t*(.63+.14*noise(i)))%1;
      line(g,x*w,y*h,x*w+4,y*h+11,1,'#cbdde4'); 
    }
    g.restore();
  }
}

// World units are building widths. In this coordinate system the sea is always
// on the left. Mirror the entire stage for a wave arriving from the east.
function shore(g,t,edge){
  g.fillStyle=gradient(g,-.12,4,'#a48b5b','#4c463a','#202831','#0b1b27');
  g.fillRect(-edge,0,edge*2+12,12);
  g.fillStyle=gradient(g,0,2,'#32727a','#153540');
  g.fillRect(-edge,0,edge,2);
  for(let i=0;i<480;i++){
    const x=noise(i)*22-7,y=noise(27+i)*3;
    g.fillStyle=i%2?'#f4d49834':'#0c15264a';g.fillRect(x,y,.02+noise(i-8)*.26,.018+noise(i+7)*.045);
  }
  // Abandoned colonnade on the intertidal shelf.
  for(let i=0;i<4;i++){
    g.fillStyle=i%2?'#524e45':'#847e61';g.fillRect(-5+i*.22,.48-i*.13,4.6-.44*i,.13);
  }
  for(let i=0;i<5;i++){
    const x=-4.25+i*.74,h=[.9,.9,.48,.65,.26][i];
    g.fillStyle='#41453e';g.fillRect(x-.17,-h,.34,h+.15);
    for(let j=0;j<3;j++){
      g.fillStyle=['#9e906a','#726c57','#c1b08a'][j];g.fillRect(x-.14+.08*j,-h,.056,h);
    }
    g.fillStyle='#ad986d';g.fillRect(x-.21,-h,.42,.09);g.fillRect(x-.2,-.04,.4,.13);
    if(i>=2)g.fillRect(x-.14,-h-.12,.18,.13);
  }
  g.fillStyle='#796945';g.fillRect(-4.55,-1.09,1.36,.19);
  g.fillStyle='#cdb37c';g.fillRect(-4.55,-1.09,1.36,.05);
  for(let i=0;i<6;i++)disc(g,-4.43+i*.22,-.98,.035,'#302e27');
  // Gilded sun gate and streams draining down the exposed stair.
  const reveal=ease(11,14,t)*(1-ease(18,21,t));
  if(reveal){
    g.save();g.globalAlpha=reveal;
    g.fillStyle='#86734a';g.fill(new Path2D('M-4.68 -1.09L-3.87 -1.62L-3.06 -1.09Z'));
    line(g,-4.68,-1.09,-3.87,-1.62,.045,'#ffdd92');
    line(g,-3.87,-1.62,-3.06,-1.09,.045,'#ffdd92');
    glow(g,-3.87,-1.24,1.1,'#ffd26799');disc(g,-3.87,-1.24,.15,'#603f26');
    disc(g,-3.87,-1.24,.112,'#ffe285');
    for(let i=0;i<39;i++){
      const x=-4.7+noise(i)*4,y=.12+(noise(i+3)+t*.9)%1*.73;
      line(g,x,y,x-.04,y+.13,.022,'#aeece990');
    }
    g.restore();
  }
  // Coastal facing, with stones of uneven length.
  for(let j=0;j<6;j++){
    for(let x=0;x<19;){
      const n=noise(j*64+x),size=.42+n*.91;
      g.fillStyle=['#6b5e4b','#584e43','#3e3e39','#725e4e'][Math.floor(n*4)];
      g.fillRect(x,.06+j*.27,size-.017,.25);g.fillStyle='#dfc28a33';
      g.fillRect(x,.06+j*.27,size-.017,.034);x+=size;
    }
  }
  g.fillStyle='#928658';g.fillRect(0,0,18,.08);
  if(t>=5){
    g.strokeStyle='#181c20';g.lineWidth=.05*ease(5,7,t);
    for(const x of [1.6,4.8,9.3]){
      g.beginPath();g.moveTo(x,0);
      for(let i=1;i<8;i++)g.lineTo(x+i*.09+.32*sin(i*2),i*.26);
      g.stroke();
    }
  }
}

function villager(g,x,y,t,i,running){
  g.save();g.translate(x,y);g.scale(.98,.98);
  const stride=running ? .11*sin(t*14+i):.025,jump=running ? .055*abs(cos(t*14+i)):0;
  for(const side of [-1,1]){
    line(g,0,-.25-jump,stride*side,-.14-jump,.075,'#35211f');
    line(g,stride*side,-.14-jump,side*stride*1.45,-jump,.068,'#382125');
  }
  g.translate(0,-jump);
  g.fillStyle=['#d26b3d','#36a0a5','#ffce69','#a53f48'][i%4];
  g.beginPath();g.moveTo(-.07,-.51);g.lineTo(.085,-.51);g.lineTo(.13,-.18);g.lineTo(-.14,-.18);g.fill();
  g.fillStyle='#ffe1a5';g.fillRect(-.105,-.32,.21,.036);
  disc(g,.015,-.595,.098,'#de995d');disc(g,-.01,-.65,.085,'#40292a');
  line(g,-.01,-.48,.14+stride,-.39,.055,'#efbc7d');
  line(g,.14+stride,-.39,.19+stride,running?-.49+stride:-.42+.06*sin(i+t*3),.05,'#efbc7d');
  g.restore();
}
function town(g,d,state,images,t,dir){
  const local=x=>dir===1?x:12-x;
  for(const cell of d.level.cells){
    const p=state.poses.get(cell.id),x=local(cell.bx+.5);
    if(!p){
      if(!cell.by){
        const rubble=images.rubble;
        if(rubble.naturalWidth){
          g.drawImage(rubble,x-.54,-.58,1.08,.61);
          continue;
        }
        for(let j=0;j<8;j++){
          g.fillStyle=j%2?'#b19c78':'#897564';
          const h=.12+.23*noise(j+x);g.fillRect(x-.48+.115*j,-h,.15,h);
        }
      }
      continue;
    }
    const X=local(p[0]),Y=-p[1],img=images[cell.kind];
    g.save();g.translate(X,Y);g.rotate(-dir*p[2]);g.scale(dir,1);
    if(img?.naturalWidth)g.drawImage(img,-.51,-.51,1.02,1.02);
    else {g.fillStyle='#86745d';g.fillRect(-.49,-.49,.98,.98);}
    if(['home','tower','temple','workshop'].includes(cell.kind)&&t<23){
      glow(g,0,.08,.39,'#ffab32a8');disc(g,0,.08,.026,'#ffe4a4');
    }
    g.restore();
    if(t>=5&&t<10){
      for(let j=0;j<4;j++){
        const f=(t*1.3+noise(j+cell.id*4))%1;
        const y=Y-.42+f*f*3;
        if(y<0){g.fillStyle=j%2?'#8c7256':'#e8d3a1';g.fillRect(X+.42*sin(j)+.46*f,y,.093,.075);}
      }
      glow(g,X,-.1,.85,'#eee0bc55');
    }
  }
  if(t<11||t>44){
    const fleeing=t>=5&&t<11,count=min(32,(t>44?d.saved:d.survival.population)??0);
    for(let i=0;i<count;i++){
      const x=t>44?6+(i-(count-1)/2)*min(.74,9/max(count,1)):evacuation(i,t,1+noise(i+1)*9);
      if(t>44&&t<44+noise(i)*2)continue;
      if(fleeing){
        const f=(t*2+i*.21)%1;
        glow(g,x-.5*f,.14-.12*f,.23,'#f3c28485');
      }
      if(i%4===0){
        line(g,x+.16,.05,x+.24,-.71,.044,'#51321b');
        glow(g,x+.24,-.71,.61,'#ff9623b8');disc(g,x+.24,-.71,.064+.017*sin(t*14+i),'#fff7a8');
      }
      villager(g,x,.12+(i%3)*.11,t,i,fleeing);
    }
  }
}

// Surface sampling follows the recorded water on each side of a wall. Keep
// offshore crest and spray separate so a successful defence stays dry.
function ocean(g,d,state,t,edge,images){
  const height=d.event.height, retreat=ease(10,14.7,t),rise=ease(15,20,t);
  const [H,front,cols,back]=state.water||[0,-4,[],0];
  const ebb=ease(43,47,t);
  const base=1.22+.044*sin(2.1*t);
  const lip=t<15?mix(0,-6,retreat):t<20?mix(-6,-4,rise):min(front,edge+12);
  const high=t<15?base*(1-retreat):max(.04,height*rise);
  const outside=t<20?high:mix(height,H,ease(20,23,t))*(1-ebb)+base*ebb;
  const active=t<20?rise:1-ease(35,46,t);
  const curl=t<20?rise:1-ease(22.35,23.45,t);
  const shoreLevel=x=>{
    if(x<0)return outside;
    if(t<20||x>front)return 0;
    const idx=Math.floor(x);
    return idx<12?cols[idx]:back;
  };
  const swell=x=>.038*sin(x*4-t*3)+.034*cos(x*7+t*2)+.017*sin(26*x-t*7);
  // Round the steps between neighbouring wet columns. At a dry column
  // the surface ends at the barrier rather than seeping through it.
  function surface(x){
    if(!state.water||x<-.5||x>=12.5)return shoreLevel(x);
    const i=Math.floor(x-.5),a=shoreLevel(i+.5),b=shoreLevel(i+1.5);
    if(a<.02||b<.02)return shoreLevel(x);
    return mix(a,b,ease(i+.5,i+1.5,x));
  }
  const top=x=>{
    const level=surface(x);
    if(level<=.02)return 0;
    const u=clamp((lip-x)/4);
    return -level*(1+curl*(.20-.51*u*u)) + swell(x)*(1+active);
  };
  const start=-edge,stop=lip;
  const points=[];
  for(let x=start;x<stop;x+=.053)points.push([x,top(x)]);
  const peak=top(stop-.001);
  // During impact the crest curls over the leading edge of the surge.
  // Once the spray settles, expose the surviving buildings through the water.
  g.save();g.beginPath();g.moveTo(start,3);
  for(const [x,y] of points)g.lineTo(x,y);
  if(curl>.001){
    g.bezierCurveTo(stop+.94*curl,peak-.24*curl,stop+1.48*curl,peak+.48*curl,stop+1.13*curl,peak+1.16*curl);
    g.bezierCurveTo(stop+.86*curl,peak+.49*curl,stop-.2*curl,peak+.58*curl,stop-.4*curl,peak+1.52*curl);
    g.quadraticCurveTo(stop-.55*curl,peak*.29,stop+1.3*curl,0);
  }
  g.lineTo(stop,0);g.lineTo(min(0,stop),0);g.lineTo(min(0,stop),3);g.closePath();g.clip();
  const deep=max(outside,1);
  g.fillStyle=gradient(g,-deep*1.22,1.9,'#dcfff7','#5fcdca','#168995','#085069','#052b45','#031929');
  g.globalAlpha=1-.27*ease(20,28,t);
  g.fillRect(start,-deep*1.5,edge*2+12,deep*1.5+4);g.globalAlpha=1;
  // Sunlight through the wave face. The clip follows recorded wet columns.
  if(active>.01){
    for(let i=0;i<32;i++){
      const x=stop-((noise(i+7)*10+t*.29)%10),y=top(x);
      if(y>=-.1)continue;
      const b=.05+.42*noise(i+4);
      g.fillStyle=gradient(g,y,0,'#d6fff969','#51eacf17','#0b485800');
      g.beginPath();g.moveTo(x,y);g.lineTo(x+b,y);
      g.quadraticCurveTo(x-1.1,y*.68,x-1.7,0);
      g.lineTo(x-2-b,0);g.quadraticCurveTo(x-1.3,y*.64,x,y);g.fill();
    }
  }
  // Bands of reflected sky and turbulent current.
  for(let i=0;i<36;i++){
    const v=i/35;
    g.lineWidth=.018+.045*noise(i);
    g.strokeStyle=i%3?'#d6fff11c':'#02314b35';g.beginPath();
    for(let j=0;j<points.length;j+=2){
      const [x,y]=points[j];
      const Y=y*(1-v)+1.85*v+.13*sin(t*2+x*1.5+i)+.047*cos(x*5-t*4+i*3);
      g.lineTo(x,Y);
    }
    g.stroke();
  }
  for(let i=0;i<640;i++){
    const x=start+((noise(i)+t*(.04+.08*noise(i+77)))%1)*(12+2*edge);
    const y=top(x)+noise(i*3)*(deep+1.9)+.06*cos(t+i);
    g.fillStyle=i%3?'#e0ffff45':'#071f354d';g.fillRect(x,y,.045+.4*noise(i*17),.018+noise(i*4)*.025);
  }
  if(curl>.01){
    g.globalAlpha=curl;
    for(let j=0;j<42;j++){
      const q=j/42,offset=q*curl*1.75;
      g.beginPath();g.moveTo(stop-8,0);
      g.bezierCurveTo(stop-3,peak*.34,stop-2.2,peak+offset,stop+.44-offset,peak+offset);
      g.quadraticCurveTo(stop+1.3-offset,peak+.4+offset,stop+1.05-offset,peak+1.67+offset);
      g.lineWidth=.015+.036*noise(j);g.strokeStyle=j%2?'#ffffff5d':'#157a9c4d';g.stroke();
    }
  }
  g.restore();
  // Breaking foam, spindrift and the impact plume.
  for(let i=0;i<points.length;i++){
    const [x,y]=points[i];
    if(y>=-.01||x>=0&&shoreLevel(x)<.05)continue;
    disc(g,x,y+.055*sin(i*3+t*4),.025+.087*noise(i)*(.52+active),i%3?'#ddfff7cb':'#ffffff');
  }
  if(curl>.01)for(let j=0;j<340;j++){
    const a=(noise(j)+t*.65)%1,spread=noise(3*j+8);
    const x=stop+curl*(-.66+a*(1.6+spread)),y=peak+curl*(a*a*2.8-a*(1.8+spread*2)+noise(j+4)*.38);
    disc(g,x,y,.019+.095*noise(j*5)*curl,j%3?'#e2fffa99':'#ffffffda');
  }
  if(t>=20&&t<46){
    for(let i=0;i<13;i++){
      const left=i?cols[i-1]:outside,right=i===12?back:cols[i];
      const drop=left-right;
      if(drop<.18||front<i-.45)continue;
      for(let j=0;j<72;j++){
        const f=(noise(j+i*128)+t*.78)%1;
        const x=i+.37*sin(j*31+i)+f*(noise(j*4)-.43)*2;
        const y=top(i-.08)+f*f*(drop+2.1)-f*(2+noise(j)*max(1,drop));
        if(y<0)disc(g,x,y,.011+.065*noise(i*158+j),j%2?'#eefffee0':'#cbffff99');
      }
    }
  }
  // Cushion of mist rolls forward only where the water has reached land.
  if(t>20&&t<44){
    g.save();g.globalAlpha=ease(20,25,t)*(1-ease(38,44,t));
    for(let i=0;i<36;i++){
      const x=front-noise(i+8)*4;
      if(x<0||x>12||shoreLevel(x)<.1)continue;
      const f=(noise(i)+t*.43)%1;
      glow(g,x,top(x)-f*.95,.38+f*.62,'#e0fffe65');
    }
    g.restore();
  }
  // Floating debris follows the flooded columns and never crosses a dry one.
  for(const {cell,p,age:elapsed} of state.breaks){
    const age=elapsed+max(0,t-49);
    if(age>2.16)continue;
    const x=d.event.side==='right'?12-p[0]:p[0];
    for(let j=0;j<17;j++){
      const n=j+cell.id*77;
      const X=x+age*(.4+noise(n)*3.8)+.7*(noise(n+1)-.5);
      const Y=-p[1]+age*age*3-age*(2+3*noise(42+n));
      const level=top(X),floating=level<-.1;
      if(Y>0&&!floating)continue;
      // Buoyant pieces accelerate up through the water before floating away.
      const lift=ease(0,.35+noise(n+99)*.65,age);
      const y=floating?mix(Y,level+.32*(noise(n+9)-.5),lift):Y;
      g.save();g.translate(X,y);g.rotate(age*(noise(n*8)-.5)*7);
      g.globalAlpha=clamp((2.16-age)*2);
      const wood=['home','workshop','granary','wall_timber'].includes(cell.kind);
      const length=.10+noise(n)*.27;
      const art=images[cell.kind];
      if(j<9&&art?.naturalWidth){
        const w=art.naturalWidth/3,h=art.naturalHeight/3;
        g.drawImage(art,(j%3)*w,Math.floor(j/3)*h,w,h,-.18,-.15,.36,.30);
        g.restore();continue;
      }
      g.fillStyle=wood?'#6b3724':'#66594a';
      g.fillRect(-length/2,-.05,length,.12);
      g.fillStyle=wood?'#cf8841':'#bdb096';g.fillRect(-length/2,-.05,length,.065);
      g.restore();
    }
  }
}

function scene(canvas,d,onReady){
  const g=canvas.getContext('2d'),sample=recording(d);
  const bay=new Image();bay.src='/assets/bay.webp';
  const images=Object.fromEntries(d.level.cells.map(c=>[c.kind,cityImage(d.house,4,c.kind)]));
  images.rubble=cityImage(d.house,4,"rubble");
  Promise.allSettled([bay,...Object.values(images)].map(i=>i.decode())).then(onReady);
  const dir=d.event.side==='right'?-1:1;
  return t=>{
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=density(w,h,window.devicePixelRatio);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    g.setTransform(dpr,0,0,dpr,0,0);
    const state=sample(t);
    sky(g,w,h,t,bay);
    const quake=ease(5,5.4,t)*(1-ease(8,10,t));
    const {zoom,centre}=framing(t,w<h);
    const y=h*(w<h?.62:.74);
    const u=min(w/21*zoom,(y-h*.11)/max(8,d.event.height*1.46));
    const edge=w/(2*u)-centre;
    g.save();
    g.translate(dir===1?edge*u:w-edge*u,y+quake*(4*sin(t*45)+3*cos(t*68)));
    g.scale(dir*u,u);g.translate(quake*.077*cos(t*50),0);
    shore(g,t,edge+2);town(g,d,state,images,t,dir);ocean(g,d,state,t,edge+2,images);
    g.restore();
    g.fillStyle=gradient(g,0,h,'#04132096','#02162700','#06131d00','#04142000','#02121a');
    g.fillRect(0,0,w,h);
    return state;
  };
}

const cues=[[1.7,'dragon'],[5,'quake'],[6.8,'crumble'],[10,'retreat'],[16.5,'dragon'],[21.5,'flood'],[25,'splash'],[41,'retreat'],[46,'dawn'],[50,'success']];
export function floodFilm(d,reduced){
  const film=document.createElement('dialog');
  film.id='deluge';film.setAttribute('aria-label','The Great Flood replay');
  film.innerHTML=`<canvas aria-hidden="true"></canvas>
  <header><span>◈ &nbsp; THE GREAT FLOOD</span><button type="button" class="leave">Skip film</button></header>
  <section class="annals"><small></small><h2></h2><strong></strong><div></div></section>
  <footer><div class="legend"><small></small><h2></h2></div>
  <div class="film-count"></div><div class="transport"><button type="button" class="toggle"></button>
  <input type="range" min="0" max="60" step="0.1" aria-label="Flood timeline in seconds">
  <output></output></div></footer>`;
  const get=q=>film.querySelector(q),leave=get('.leave'),toggle=get('.toggle'),range=get('input');
  const annals=get('.annals'),legend=get('.legend');
  const [title,name,score,...details]=d.history;
  get('.annals small').textContent=title;get('.annals h2').textContent=name;
  get('.annals strong').textContent=score;
  for(const text of details){
    const p=document.createElement('p');p.textContent=text;get('.annals div').append(p);
  }
  document.body.append(film);film.showModal();
  const paint=scene(get('canvas'),d,()=>{if(!finished&&paused)render();});
  let time=reduced?55:0,paused=reduced,stamp=performance.now(),request,finished=false,preview=reduced;
  let lastCount=0,previous=-1;
  function render(){
    const n=chapter(time),state=paint(time);
    if(n!==previous){
      previous=n;
      get('.legend small').textContent='0'+(n+1)+'   /   08    ·    '+(styles[d.house]?.name||'The island').toUpperCase();
      get('.legend h2').textContent=chapters[n][1];
      annals.hidden=n!==7;legend.hidden=n===7;
      leave.textContent=n===7?'Return':'Skip film';
    }
    get('.film-count').textContent=n===4||n===5?state.gone.size+' of '+d.level.cells.length+' structures lost':n===6&&time>=47?d.saved+' survivors':'';
    range.value=time;
    range.style.setProperty('--time',time/60*100+'%');
    get('output').textContent=(time>=60?'1:00':'0:'+String(Math.floor(time)).padStart(2,'0'))+' / 1:00';
    toggle.textContent=paused?'Play':'Pause';
    if(!paused&&state.gone.size>lastCount) play('crumble');
    lastCount=state.gone.size;
  }
  return new Promise(resolve=>{
    function finish(){
      if(finished)return;
      finished=true;cancelAnimationFrame(request);window.removeEventListener('resize',render);
      document.removeEventListener('visibilitychange',visibility);
      film.close();film.remove();setTrack('island');resolve();
    }
    function tick(now){
      if(finished||paused)return;
      // Limit rendering work on high refresh displays, retaining elapsed time.
      if(now-stamp<(prefs.saver?50:25)){request=requestAnimationFrame(tick);return;}
      const before=time;
      time+=max(0,now-stamp)/1000;stamp=now;
      if(time>=60)return finish();
      for(const [at,sound] of cues)if(before<at&&time>=at)play(sound);
      render();request=requestAnimationFrame(tick);
    }
    function pause(){
      paused=!paused;cancelAnimationFrame(request);
      if(!paused){
        if(time>=60||preview)time=0;
        preview=false;
        setTrack('raid');
        stamp=performance.now();request=requestAnimationFrame(tick);
      }
      render();
    }
    function visibility(){if(document.hidden&&!paused)pause();}
    film.onkeydown=e=>{
      if(e.code==='Space' && e.target!==leave && e.target!==toggle){
        e.preventDefault();pause();
      }
    };
    film.oncancel=e=>{e.preventDefault();finish();};leave.onclick=finish;
    toggle.onclick=pause;
    range.oninput=()=>{
      preview=false;time=Number(range.value);stamp=performance.now();
      if(time===60&&!paused)pause();
      else render();
    };
    window.addEventListener('resize',render);document.addEventListener('visibilitychange',visibility);
    if(!paused){setTrack('raid');request=requestAnimationFrame(tick);}
    render();
  });
}

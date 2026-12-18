// A turn is one helm or walking command. The server replays every command at claim time.
export const directions={U:[0,-1],D:[0,1],L:[-1,0],R:[1,0]};
export const W=15,H=9;
const key=(x,y)=>y*W+x;
export function chart(sea,seed,buildings=[]){
 const cells=new Map(),put=(x,y,k)=>cells.set(key(x,y),k);
 const end=sea?1+seed%7:4;
 if(sea){
  for(let x=2;x<13;x++){
   const y=(seed*3+x*7)%9;
   if(y!==4)put(x,y,'reef');
   if(x%2===0&&y>0&&y<4)put(x,y-1,'reef');
  }
  for(const [x,y,k] of [[3,4,'cargo'],[5,4,'storm'],[6,3,'storm'],[7,4,'corsair'],[9,5,'storm'],[11,4,'cargo'],[10,4,'corsair'],[8,2,'haven']])put(x,y,k);
  // Keep the central crossing and both north/south approaches open.
  for(const [x,y] of [[3,3],[8,3],[8,5],[11,3],[11,5]])cells.delete(key(x,y));
  put(3,2,'wreck');put(8,6,'trader');put(11,seed%2?2:6,'cache');
 }else{
  // Preserve the original column and elevation of every block in the buried city.
  for(const [x,y,k] of buildings)put(x+2,7-y,k);
  put(9,4,"chamber");
  const high=seed%2?2:6,low=8-high;
  for(const x of [4,8,12])for(let y=0;y<9;y++)if(y!==(x===8?low:high))put(x,y,'rock');
  for(const [x,y,k] of [[3,high,'seal'],[7,low,'seal'],[11,high,'seal'],[6,1,'tablet'],[10,7,'tablet']])put(x,y,k);
 }
 put(1,4,'port');put(13,end,sea?'island':'stairs');
 return {sea,seed,end,cells,at:(x,y)=>cells.get(key(x,y))};
}
// The server and the helm use the same deterministic command interpreter.
// The first two encounter options also accept routes from pre-alpha.5 clients.
const crews=[
 {name:'Red Kestrel',hp:4,prize:6,orders:'VGBVGV'},
 {name:'Ashen Crown',hp:6,prize:8,orders:'BGVVGB'}
];
const orders={
 V:{name:'Arrow volley',hit:1},B:{name:'Ramming run',hit:2},G:{name:'Shields up',hit:0}
};
function corsair(x,seed){
 const crew=crews[x===7?0:1];
 const start=seed%3;
 return {...crew,max:crew.hp,round:0,loaded:true,ready:false,start,intent:orders[crew.orders[start]]};
}
export function choices(s){
 if(!s.pending||s.hp<=0)return [];
 if(s.pending==='wreck')return [['S','Rescue pilot','+1 hull and wider sight'],['C','Salvage','+4 cargo']];
 if(s.pending==='trader')return [
   ['T','Refit','−2 cargo for 2 hull',s.hp>=4||s.bonus<2],['C','Take provisions','+2 cargo']
 ];
 const b=s.battle;
 return [
  ['V','Volley',b.loaded?(b.intent.hit?'2 damage':'1 vs shields'):'Brace to reload',!b.loaded],
  ['B','Brace','Block, reload, prepare ram'],
  ['M','Ram',b.ready?'3 damage, pierces shields':'Block a hit first',!b.ready],
  ...(!b.round?[['F','Board','−1 hull, +4 cargo']]:[]),
  ['P','Evade','Lose up to 3 cargo']
 ];
}
function encounter(s,cmd){
 const action=choices(s).find(a=>a[0]===cmd);
 if(!action||action[3])return false;
 const b=s.battle;
 if(s.pending==='wreck'){
  if(cmd==='S'){
   s.hp=Math.min(4,s.hp+1);s.pilot=true;s.msg='Pilot aboard. You can see farther through the mist.';
  }else{s.bonus+=4;s.msg='Recovered cedar chests · +4 cargo';}
 }else if(s.pending==='trader'){
  if(cmd==='T'){s.bonus-=2;s.hp=Math.min(4,s.hp+2);s.msg='New hull planks fitted · −2 cargo';}
  else{s.bonus+=2;s.msg='The merchant shared provisions · +2 cargo';}
 }else if(cmd==='F'){
  s.hp--;s.bonus+=4;s.msg='Boarded the corsair · +4 cargo, −1 hull';
 }else if(cmd==='P'){
  const loss=Math.min(s.bonus,3);s.bonus-=loss;s.msg='Broke contact · −'+loss+' cargo';
 }else{
  const damage=cmd==='M'?3:cmd==='V'?(b.intent.hit?2:1):0;
  b.hp=Math.max(0,b.hp-damage);
  if(cmd==='V')b.loaded=false;
  if(cmd==='M')b.ready=false;
  if(cmd==='B'){
   b.loaded=true;
   if(b.intent.hit)b.ready=true;
  }
  const hit=cmd==='B'||b.hp===0?0:b.intent.hit;
  s.hp=Math.max(0,s.hp-hit);
  b.round++;
  if(!b.hp){
   s.bonus+=b.prize;s.victories++;
   s.msg=b.name+' surrendered · +'+b.prize+' cargo';
  }else if(!s.hp)s.msg='Your ship foundered.';
  else if(b.round===6){
   s.msg=b.name+' escaped in the mist. No prize.';
  }else{
   s.msg=cmd==='B'?(b.intent.hit?'Attack blocked. Ram ready.':'Volley reloaded. No attack to block.'):
     damage+' damage dealt · '+hit+' taken';
   b.intent=orders[b.orders[(b.start+b.round)%b.orders.length]];
   return true;
  }
 }
 s.pending=false;s.battle=null;
 return true;
}
export function travel(map,path){
 const {sea,end}=map;
 const s={x:1,y:4,hp:4,bonus:0,keys:0,chamber:false,used:new Set(),pending:false,battle:null,pilot:false,victories:0,won:false,trail:[[1,4]],msg:sea?'Reach the golden harbour. Storms cost one hull.':'Find three seals and descend the golden stair.'};
 if(typeof path!=='string'||path.length>100)return null;
 for(const cmd of path){
  if(s.won||s.hp<=0)return null;
  if(s.pending){
   if(!encounter(s,cmd))return null;
   continue;
  }
  if(!Object.hasOwn(directions,cmd))return null;
  const [dx,dy]=directions[cmd],x=s.x+dx,y=s.y+dy,k=map.at(x,y);
  if(x<0||x>=W||y<0||y>=H||k==='reef'||k==='rock')return null;
  s.x=x;s.y=y;s.trail.push([x,y]);s.msg='';
  if(k==='storm'){s.hp--;s.msg='Squall · −1 hull';}
  if(!s.used.has(key(x,y))){
   if(sea&&k==='corsair'){s.pending=true;s.battle=corsair(x,map.seed);}
   if(sea&&(k==='wreck'||k==='trader'))s.pending=k;
   if(sea&&k==='cache'){s.bonus+=3;s.msg='Recovered the beacon keeper’s cache · +3 cargo';}
   if(k==='cargo'){s.bonus+=3;s.msg='Salvaged three cargo bundles.';}
   if(k==='haven'){s.hp=4;s.msg='Shipwrights repaired your hull.';}
   if(k==='seal'){s.keys++;s.msg='Recovered a seal from the old city.';}
   if(k==='tablet'){s.bonus++;s.msg=s.bonus===2?'Both shards recovered. Visit the turquoise door for a family heirloom.':'First shard · +1 ore. Find the second to open the chamber.';}
   s.used.add(key(x,y));
  }
  if(!sea&&k==='chamber'){
   s.chamber=s.bonus===2;
   s.msg=s.chamber?'Inner chamber opened. Choose an heirloom at the vault.':'Two blue shards open this door. You can return later.';
  }
  if(!sea&&k&&!['chamber','port','stairs','rock','tablet','seal'].includes(k))s.msg='Found the remains of a '+k.replace('_',' ')+'.';
  if(x===13&&y===end){
   if(sea||s.keys===3){s.won=true;s.msg=sea?'Safe anchorage. Land to recover the relic.':'Archive unlocked. Enter to recover its knowledge.';}
   else s.msg='The vault needs three seals.';
  }
 }
 return s;
}

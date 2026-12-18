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
 }else{
  // Preserve the original column and elevation of every block in the buried city.
  for(const [x,y,k] of buildings)put(x+2,7-y,k);
  const high=seed%2?2:6,low=8-high;
  for(const x of [4,8,12])for(let y=0;y<9;y++)if(y!==(x===8?low:high))put(x,y,'rock');
  for(const [x,y,k] of [[3,high,'seal'],[7,low,'seal'],[11,high,'seal'],[6,1,'tablet'],[10,7,'tablet']])put(x,y,k);
 }
 put(1,4,'port');put(13,end,sea?'island':'stairs');
 return {sea,end,cells,at:(x,y)=>cells.get(key(x,y))};
}
export function travel(map,path){
 const {sea,end}=map;
 const s={x:1,y:4,hp:4,bonus:0,keys:0,used:new Set(),pending:false,won:false,trail:[[1,4]],msg:sea?'Reach the golden harbour. Storms cost one hull.':'Find three seals and descend the golden stair.'};
 if(typeof path!=='string'||path.length>100)return null;
 for(const cmd of path){
  if(s.won||s.hp<=0)return null;
  if(s.pending){
   if(cmd!=='F'&&cmd!=='P')return null;
   if(cmd==='F'){s.hp--;s.bonus+=4;s.msg='Boarded the corsair · +4 cargo, −1 hull';}
   else {s.bonus=Math.max(0,s.bonus-3);s.msg='Slipped away under cover of smoke. Cargo left behind.';}
   s.pending=false;continue;
  }
  if(!Object.hasOwn(directions,cmd))return null;
  const [dx,dy]=directions[cmd],x=s.x+dx,y=s.y+dy,k=map.at(x,y);
  if(x<0||x>=W||y<0||y>=H||k==='reef'||k==='rock')return null;
  s.x=x;s.y=y;s.trail.push([x,y]);s.msg='';
  if(k==='storm'){s.hp--;s.msg='Squall · −1 hull';}
  if(!s.used.has(key(x,y))){
   if(k==='corsair')s.pending=true;
   if(k==='cargo'){s.bonus+=3;s.msg='Salvaged three cargo bundles.';}
   if(k==='haven'){s.hp=4;s.msg='Shipwrights repaired your hull.';}
   if(k==='seal'){s.keys++;s.msg='Recovered a seal from the old city.';}
   if(k==='tablet'){s.bonus++;s.msg='Ore cache · +1 ore';}
   s.used.add(key(x,y));
  }
  if(!sea&&k&&!['port','stairs','rock','tablet','seal'].includes(k))s.msg='Found the remains of a '+k.replace('_',' ')+'.';
  if(x===13&&y===end){
   if(sea||s.keys===3){s.won=true;s.msg=sea?'Safe anchorage. Land to recover the relic.':'Archive unlocked. Enter to recover its knowledge.';}
   else s.msg='The vault needs three seals.';
  }
 }
 return s;
}

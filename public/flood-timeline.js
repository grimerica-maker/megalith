// A film is a read-only projection of the strike record. All scene queries can
// run backwards as well as forwards, including across destruction events.
export const chapters=[
  [0,'The red star'],[5,'The earth gives way'],[10,'The drowned stair'],
  [15,'A wall of water'],[20,'Landfall'],[30,'The torrent'],
  [40,'The water recedes'],[50,'The chronicle']
];
export const clamp=x=>Math.max(0,Math.min(1,x));
export function ease(a,b,t){const u=clamp((t-a)/(b-a));return u*u*(3-2*u);}
export const mix=(a,b,f)=>a+(b-a)*f;
export function chapter(t){return Math.max(0,chapters.findLastIndex(([at])=>at<=t));}

// Strike frames are indexed by simulation tick, not by render frame. Stretch
// the surge, high tide and drainage separately. Include late topple events.
export function filmTick(t,end){
  const keys=[[20,0],[30,111],[40,318],[47,438],[49,end]];
  if(t<20)return -1;
  for(let i=1;i<keys.length;i++){
    const [x,a]=keys[i-1],[y,b]=keys[i];
    if(t<y)return Math.min(end,mix(a,b,(t-x)/(y-x)));
  }
  return end;
}
const lerp=(a,b,f)=>a.map((x,i)=>mix(x,b[i],f));
export function recording(d){
  const {frames,events}=d.record;
  const cells=d.level.cells;
  const standing=new Map(cells.map(c=>[c.id,[c.bx+.5,c.by+.5,0]]));
  const snapshots=frames.map(([tick,changes,,extra])=>{
    for(const [id,...pose] of changes) standing.set(id,pose);
    return {tick,poses:new Map(standing),water:extra.w};
  });
  const end=Math.max(0,snapshots.at(-1)?.tick??0,...events.map(e=>e[0]));
  const fallen=new Set(d.lost);
  const deaths=new Map(events.filter(e=>e[1]==='destroy'&&fallen.has(e[2])).map(e=>[e[2],e[0]]));
  for(const id of fallen)if(!deaths.has(id))deaths.set(id,end);
  function sample(t){
    const tick=filmTick(t,end);
    let i=snapshots.findLastIndex(s=>s.tick<=tick);
    const a=snapshots[i],b=snapshots[i+1]||a;
    const f=a&&a!==b?clamp((tick-a.tick)/(b.tick-a.tick)):0;
    const poses=new Map(),gone=new Set(),breaks=[];
    for(const c of cells){
      const p=a?lerp(a.poses.get(c.id),b.poses.get(c.id),f):[c.bx+.5,c.by+.5,0];
      const death=deaths.get(c.id);
      if(death<=tick){
        gone.add(c.id);
        if(tick-death<130)breaks.push({cell:c,p,age:(tick-death)/60});
      }else poses.set(c.id,p);
    }
    let water=null;
    if(a){
      const [h,x,cols,back]=a.water,w=b.water;
      water=[mix(h,w[0],f),mix(x,w[1],f),lerp(cols,w[2],f),mix(back,w[3],f)];
    }
    return {tick,water,poses,gone,breaks};
  }
  return sample;
}

// A staggered evacuation keeps the last runners visible through the quake.
export function evacuation(i,t,start){
 const elapsed=Math.max(0,t-5-(i%5)*.46);
 return start+elapsed*(1.65+(i%3)*.29);
}
// The portrait camera moves from the exposed stair to the advancing surge.
export function framing(t,portrait){
 const stair=ease(9,13,t)*(1-ease(16,19,t));
 const wave=ease(14,19,t)*(1-ease(20,30,t));
 const home=ease(40,47,t)*(1-ease(49,52,t));
 return {
  centre:6-1.73*(1-ease(20,30,t))-stair*4.6-wave*2.25,
  zoom:1+.075*ease(4,9,t)-.075*ease(10,14,t)+.12*ease(20,34,t)-.12*ease(38,48,t)
    +stair*.38+wave*.08+home*.23+(portrait?.27+.18*stair+.11*wave:0)
 };
}

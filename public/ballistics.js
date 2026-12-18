// Shared launch and semi-implicit Euler flight, in metres and seconds.
export const DT = 1 / 60;
export function launchVelocity(angle, power) {
  const a = Math.min(Math.max(Number(angle) || 0, 0.05), 1.5);
  const p = Math.min(Math.max(Number(power) || 0, 0.1), 1);
  const speed = 9 + p * 13;
  return { a, p, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed };
}

// Circle vs oriented box, or four separating axes for the rectangular bolt.
function touches(x,y,c,s,ammo,b) {
  const dx=x-b.x, dy=y-b.y;
  if (Math.abs(dx)>1.2 || Math.abs(dy)>1.2) return false;
  const u=Math.abs(dx*b.c+dy*b.s), v=Math.abs(dy*b.c-dx*b.s);
  if (ammo.radius) return Math.max(0,u-.5)**2+Math.max(0,v-.5)**2 <= ammo.radius**2;
  const a=Math.abs(c*b.c+s*b.s), d=Math.abs(s*b.c-c*b.s);
  const w=ammo.w/2, h=ammo.h/2, r=.5*(a+d);
  return u<=.5+w*a+h*d && v<=.5+w*d+h*a &&
    Math.abs(dx*c+dy*s)<=r+w && Math.abs(dy*c-dx*s)<=r+h;
}

export function forecast(raid,shot,ammo,poses,gone) {
  const boxes=raid.level.cells.filter(b=>!gone.has(b.id)).map(b=>{
    const [x,y,a=0]=poses.get(b.id)||[b.bx+.5,b.by+.5];
    return {x,y,c:Math.cos(a),s:Math.sin(a),id:b.id};
  });
  let {vx,vy}=launchVelocity(shot.angle,shot.power);
  let {x,y}=raid.catapult;
  const dots=[];
  for(let i=1;i<=420;i++){
    vx+=raid.wind*DT; vy-=10*DT;
    const angle=raid.rules===2 ? Math.atan2(vy,vx) : shot.angle;
    const c=Math.cos(angle),s=Math.sin(angle);
    const bottom=ammo.radius || (ammo.w*Math.abs(s)+ammo.h*Math.abs(c))/2;
    // Subsample between ticks to avoid missing thin corner strikes.
    for(let j=0;j<4;j++){
      x+=vx*DT/4; y+=vy*DT/4;
      const hit=boxes.find(b=>touches(x,y,c,s,ammo,b));
      if(hit || y<=bottom) return {dots,x,y,id:hit?.id};
    }
    if(i%3===0)dots.push([x,y]);
  }
  return {dots,x,y};
}

// Keepers rotate their batteries. Destroying a marked tower cancels its shot.
export function battery(cells, gone, round) {
  const towers=cells.filter(b=>b.kind==='tower'&&!gone.has(b.id)).sort((a,b)=>a.bx-b.bx||b.by-a.by);
  return towers.slice(0,2).map((_,i)=>towers[(round*2+i)%towers.length].id);
}

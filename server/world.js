// The shared island: one big map split into four House regions.
// Generated from a fixed seed, so every server start builds the same island.

export const SIZE = 64;

export const HOUSES = [
  { id: 'atlas', gift: 'Masons · +15% stone', name: 'House of Atlas', color: '#c9a227', lore: 'The eldest House. Patient builders who say the first stones were laid by giants.' },
  { id: 'gadeirus', gift: 'Shipwrights · +15% timber', name: 'House of Gadeirus', color: '#3f7f9c', lore: 'Sea-folk of the outer shore. They read the tides and keep the oldest star charts.' },
  { id: 'mneseus', gift: 'Stargazers · see two targets ahead', name: 'House of Mneseus', color: '#8f4a3a', lore: 'Fire-keepers of the red hills. First to see the Dragon, first to the catapults.' },
  { id: 'azaes', gift: 'Growers · +15% food', name: 'House of Azaes', color: '#5f7d3a', lore: 'Growers of the green valleys. They feed the island and remember every flood in song.' },
];

// What each terrain gives a villager working it, per hour.
export const TERRAIN = {
  water: { label: 'Sea', yields: null, walkable: false },
  sand: { label: 'Beach', yields: null, walkable: true },
  grass: { label: 'Meadow', yields: null, walkable: true },
  farm: { label: 'Fields', yields: 'food', walkable: true },
  forest: { label: 'Forest', yields: 'timber', walkable: true },
  quarry: { label: 'Quarry', yields: 'stone', walkable: true },
  ore: { label: 'Orichalcum seam', yields: 'ore', walkable: true },
  peak: { label: 'High ground', yields: null, walkable: true },
};

// Small seeded random generator (mulberry32).
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise on a coarse grid, blended between cells.
function noiseField(seed, cell) {
  const r = rng(seed);
  const n = Math.ceil(SIZE / cell) + 2;
  const grid = Array.from({ length: n * n }, () => r());
  const at = (gx, gy) => grid[gy * n + gx];
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    const fx = smooth((x % cell) / cell), fy = smooth((y % cell) / cell);
    const top = at(gx, gy) * (1 - fx) + at(gx + 1, gy) * fx;
    const bottom = at(gx, gy + 1) * (1 - fx) + at(gx + 1, gy + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

// Which House region a tile belongs to: four quarters around the centre.
export function regionOf(x, y) {
  const left = x < SIZE / 2, upper = y < SIZE / 2;
  if (upper && left) return 'atlas';
  if (upper && !left) return 'gadeirus';
  if (!upper && !left) return 'mneseus';
  return 'azaes';
}

// Rotate any tile into the Atlas quarter. The island has four-fold rotational
// symmetry, so every House gets the same land, resources and coastline.
function toAtlasQuarter(x, y) {
  const m = SIZE - 1;
  switch (regionOf(x, y)) {
    case 'atlas': return [x, y];
    case 'gadeirus': return [y, m - x];
    case 'mneseus': return [m - x, m - y];
    default: return [m - y, x];
  }
}

function heightAt(x, y, coarse, fine) {
  const c = (SIZE - 1) / 2;
  const d = Math.hypot(x - c, y - c) / c; // 0 at centre, about 1 at the edge
  return 0.6 * coarse(x, y) + 0.4 * fine(x, y) - d * d * 0.95 + 0.38;
}

function terrainAt(x, y, coarse, fine, kind) {
  const h = heightAt(x, y, coarse, fine);
  if (h < 0.2) return 'water';
  if (h < 0.26) return 'sand';
  if (h > 0.74) return 'peak';
  const k = kind(x, y);
  if (h > 0.6) return k > 0.84 ? 'ore' : 'quarry';
  if (k < 0.34) return 'forest';
  if (k < 0.56) return 'farm';
  if (k > 0.84) return 'quarry';
  return 'grass';
}

export function originalIsland(seed = 12900) {
  const coarse = noiseField(seed, 12);
  const fine = noiseField(seed + 1, 4);
  const kind = noiseField(seed + 2, 5);
  const tiles = [];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [ax, ay] = toAtlasQuarter(x, y);
      tiles.push({ x, y, terrain: terrainAt(ax, ay, coarse, fine, kind), region: regionOf(x, y) });
    }
  }
  return tiles;
}

// Land tiles a river runs through or beside.
export function riversideSet(rivers) {
  const set = new Set();
  for (const p of rivers) for (const [x, y] of p) for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) set.add(`${x + dx},${y + dy}`);
  return set;
}

export function tileAt(tiles, x, y) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return null;
  return tiles[y * SIZE + x];
}

// Irregular headlands and three independent watersheds per homeland.
export const shores = [
  {x:6,y:6,name:'The Sunken Stair',relic:'Tide compass',house:'atlas'},
  {x:57,y:6,name:'The Broken Jetty',relic:'Ivory rudder',house:'gadeirus'},
  {x:57,y:57,name:'The Ember Shrine',relic:'Obsidian lens',house:'mneseus'},
  {x:6,y:57,name:'The Seed Islands',relic:'Amber grain',house:'azaes'}
];
export const isOffshore=(x,y)=>shores.some(s=>Math.hypot(s.x-x,s.y-y)<5);
export function generateIsland(seed=12900) {
  const broad=noiseField(seed+93,8),fine=noiseField(seed+32,3),soil=noiseField(seed+57,5);
  const tiles=Array.from({length:SIZE*SIZE},(_,i)=>{
    const x=i%SIZE,y=Math.floor(i/SIZE),region=regionOf(x,y);
    const a=Math.atan2(y-31.5,x-31.5);
    const radius=25+3*Math.sin(5*a+.2)+2*Math.cos(9*a)+1.3*Math.sin(13*a)+7*(broad(x,y)-.5)+4*(fine(x,y)-.5);
    const depth=Math.min(radius-Math.hypot(x-31.5,y-31.5),x-1,y-1,62-x,62-y);
    let terrain=depth<0?'water':depth<1.35?'sand':'grass';
    for(const s of shores){
      const d=Math.hypot(s.x-x,s.y-y);
      if(d<5) terrain=d<1.8?'grass':d<2.7+fine(x,y)?'sand':'water';
    }
    const [u,v]=toAtlasQuarter(x,y);
    if([[8,21],[14,13],[22,15],[27,27]].some(([i,j])=>i===u&&j===v)) terrain='grass';
    return {x,y,terrain,region};
  });
  // Split the rivers into three valleys, each ending at an open channel.
  for(const path of generateRivers(seed,tiles)){
    path.forEach(([x,y],i)=>{tiles[y*64+x].terrain=i===0?'peak':i===path.length-1?'water':'grass';});
    let [x,y]=path.at(-1);
    const [px,py]=path.at(-2);
    while(x>=0&&x<64&&y>=0&&y<64){tiles[y*64+x].terrain='water';x+=x-px===0?0:Math.sign(x-px);y+=y-py===0?0:Math.sign(y-py);}
  }
  const banks=riversideSet(generateRivers(seed,tiles));
  for(const [j,h] of HOUSES.entries()){
    const land=tiles.filter(t=>t.region===h.id&&t.terrain==='grass'&&!isOffshore(t.x,t.y));
    const farms=land.filter(t=>banks.has(t.x+","+t.y)).slice(0,10);
    for(const t of farms){land.splice(land.indexOf(t),1);t.terrain="farm";}
    const rank=(t,k)=>{
      const {x,y}=t,[u,v]=toAtlasQuarter(x,y);
      const ridge=Math.abs(v-18-4*Math.sin(u*.31+j*1.5)-j);
      const g=soil(x,y),n=fine(x,y);
      return k==='peak'? -ridge+3*n:k==='quarry'?-ridge*.1+g+n*.3:k==='ore'?broad(x,y)+n*.5:k==='forest'?1-g+.13*n+.3*Math.sin(v*.26+j):g+.4*n;
    };
    for(const [k,count] of [['peak',[50,19,37,15][j]],['ore',12],['quarry',48],['forest',70],['farm',64-farms.length]]){
      land.sort((a,b)=>rank(b,k)-rank(a,k));
      for(const t of land.splice(0,count))t.terrain=k;
    }
  }
  for(const s of shores)tiles[s.y*64+s.x].terrain='grass';
  return tiles;
}
export function generateRivers(seed=12900,tiles) {
  const paths=[];
  for(let j=0;j<4;j++){
    const turn=(x,y)=>{for(let n=0;n<j;n++) [x,y]=[63-y,x];return [x,y];};
    for(const [u,v,dx,dy] of [[15,19,-1,0],[21,16,0,-1],[28,14,0,-1]]){
      let x=u,y=v;
      const path=[turn(x,y)];
      for(let n=1;n<=11;n++){
        x+=dx;y+=dy;path.push(turn(x,y));
        if([2,5,8].includes(n)){
          const bend=(n===5?-1:1)*((j+u)%2?1:-1);
          x+=dy*bend;y+=dx*bend;path.push(turn(x,y));
        }
      }
      paths.push(path);
    }
  }
  return paths;
}

import {density} from './preferences.js';
import {followPoint,trailPoint,wake,burst,shard,rock as drawRock} from './siege-art.js';
let trail=[],flash=null,cameraFrame=0;
import {floodFilm} from './flood.js';
// Catapult raid screen: aim, fire, and watch the server's physics play out.
// Also plays replays of raids on your own settlement.
import {forecast,battery,sight,sightPoint} from './ballistics.js';
import {crest} from './keepers.js';
import {citySprite,cityImage,styles} from './architecture.js';
import { drawCatapult, CATAPULT_ART_WIDTH } from './catapult.js';
import { play, setTrack } from './sound.js';
import { Particles } from './particles.js';
const raidFx = new Particles(); // embers, smoke and sparks, in screen pixels
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; // no screen shake for players who ask for less motion

const COLORS = {
  wall_stone: '#a59a8a', tower: '#9b9184', temple: '#b8ad9c', observatory: '#a8a090',
  wall_timber: '#a06a35', workshop: '#9a6534', granary: '#b07a3e', home: '#c46a3c',
  shelter: '#d9b24c', vault: '#d9b24c', banner: '#d9b24c', ruin: '#6e665e', seawall: '#5a626c',
};
const GRAV = 10;
const IMG = {};
for (const k of Object.keys(COLORS)) {
  const img = new Image();
  img.onload = () => { IMG[k] = img; };
  img.src = `/assets/city/${k}.svg`;
}
// Cracks that spread across a block as it takes hits, chunks of rubble, and a painted ruin far off in the haze
// (cracks and rubble from Kenney's Physics Assets; the painting is Kutejnikov's "Background with ruins": all CC0).
const FX = {};
for (const k of ['crack1', 'crack2', 'debrisstone1', 'debrisstone2', 'debrisstone3', 'debriswood1', 'debriswood2', 'debriswood3']) {
  const img = new Image(); img.onload = () => { FX[k] = img; }; img.src = `/assets/fx/${k}.png`;
}
{ const img = new Image(); img.onload = () => { FX.ruins = img; }; img.src = '/assets/fx/ruins.jpg'; }
const WOODEN = new Set(['wall_timber', 'workshop', 'granary', 'home']);
const chunkOf = (kind, n) => `debris${WOODEN.has(kind) ? 'wood' : 'stone'}${1 + (n % 3)}`;
let wear = new Map();      // id -> 1 cracked, 2 badly broken
let plainBolt = false;     // fire the last shot as a boulder and keep the orichalcum
const RAID_VIEW = { x0: -19.5, x1: 13.5 }; // world metres shown across the screen in a raid
const STRIKE_VIEW = { x0: -6.5, x1: 18.5 };  // and when a disaster strikes a settlement: the sea, the plot, and beyond
const STRIKE_VIEW_TALL = { x0: -3, x1: 15 };   // on an upright phone, closer in
let view = RAID_VIEW;
const isStrike = () => raid && raid.mode === 'strike';
// A disaster as it plays: the water, the shaking ground, the burning stones in the air.
let water = null;          // [height at sea, front, [level in each column], level beyond]
let groundOff = [0, 0];
let stones = new Map();    // key -> [x, y, angle]

let api, onDone;
let raid = null;          // the raid as the server last described it
let poses = new Map();    // id -> [x, y, angle]
let gone = new Set();
let burning = new Set();
let proj = null;          // [x, y, angle] of the shot in flight
let kickAt = 0;           // when the arm last let fly, for the recoil
let puffs = [];           // little clouds where buildings fell
let parts = [];           // debris, embers and trail smoke: {x, y, vx, vy, life, size, color, grav}
let shake = 0;            // screen shake, in pixels, dying away
let lastShot = null;      // the previous throw
let lastLand = null;      // where it came down [x, y]: the first touchdown, not where it rolled to
let landAt = null;        // the first touchdown of the shot now in flight
let engineStone = null;   // the defenders' answering stone in flight
let fxTimer = null;
let arrows = [];          // tower shots flying back at the catapult
let aim = null;           // { sx, sy, x, y } while dragging
let inset=null, predicted=null, lastContact=null;
let busy = false;
let replayMode = false;

const $ = (id) => document.getElementById(id);
const canvas = () => $('raid-canvas');

export function setup(apiFn, done) {
  api = apiFn; onDone = done;
  const c = canvas();
  // Aiming: angle up and down, power up and down, then Fire. Hold a button to keep turning.
  // On a keyboard: Up and Down for the angle, Left and Right for power, Space or Enter to fire.
  const hold = (id, fn) => {
    let timer = null, delay = null;
    const stop = () => { clearTimeout(delay); clearInterval(timer); timer = delay = null; };
    $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); if (!canAim()) return nudgeBusy(); fn(); delay = setTimeout(() => { timer = setInterval(fn, 70); }, 350); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $(id).addEventListener(ev, stop);
  };
  hold('ang-up', () => turn(1, 0)); hold('ang-down', () => turn(-1, 0));
  hold('pow-up', () => turn(0, 1)); hold('pow-down', () => turn(0, -1));
  c.addEventListener('click',e=>{
    if(!canAim()||isStrike()||!guide)return;
    const m=metrics(),r=c.getBoundingClientRect();
    const [x,y]=sightPoint(e.clientX-r.left,e.clientY-r.top,m.scale,m.sx(0),m.groundY,inset);
    const target=raid.level.cells.filter(b=>!gone.has(b.id)).map(b=>{
      const [u,v]=poses.get(b.id)||[b.bx+.5,b.by+.5];
      return {b,u,v,d:Math.hypot(x-u,y-v)};
    }).sort((a,b)=>a.d-b.d)[0];
    if(!target||target.d>.86)return;
    const next=sight(raid.catapult,raid.wind,target.u,target.v,setting.deg);
    if(!next){$('raid-msg').textContent='Out of range. Try a nearer target.';return;}
    Object.assign(setting,next);showSetting();draw();
    const name=LABEL[target.b.kind]||target.b.kind;
    $('raid-msg').textContent=predicted===target.b.id?'Aiming at '+name+'. Press Fire to launch.':
      'Aiming at '+name+'. Cover is in the way. Try a higher angle.';
  });
  $('raid-fire').onclick = () => { if (!canAim()) return nudgeBusy(); fire(); };
  window.addEventListener('keydown', (e) => {
    if (!raid || $('raid').classList.contains('hidden')) return;
    const k = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] }[e.key];
    if (k) { e.preventDefault(); if (canAim()) turn(...k); else nudgeBusy(); }
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (canAim()) fire(); else nudgeBusy(); }
  });
  $('raid-retreat').onclick = retreat;
  $('raid-close').onclick = close;
  window.addEventListener('resize', () => { if (raid) draw(); });
  // Keep the scene alive between shots: clouds drift, torches flicker, the banner flies. About 20 frames a second.
  setInterval(() => { if (raid && !$('raid').classList.contains('hidden') && !document.hidden && !fxTimer) draw(); }, 50);
}

// ---------- screen geometry ----------
// The camera: wide while you aim; as a shot nears the settlement it leans in on the impact, then eases back out.
const camera = { z: 1, target: 1 };
function focusZoom(w, h) { return h > w ? 2.42 : 1.68; } // portrait screens gain the most
function fortressX() {
  const xs = raid ? raid.level.cells.map((c) => c.bx + 0.5) : [6];
  return (Math.min(...xs) + Math.max(...xs)) / 2;
}
function metrics() {
  const c = canvas();
  const w = c.clientWidth, h = c.clientHeight;
  // Fit the catapult and the settlement across the screen, with room above for high shots.
  const span = frame();
  const base = Math.max(1,Math.min(w / (span.x1 - span.x0), (h - 150) / (isStrike() ? 10 : 8.5)));
  const zMax = focusZoom(w, h);
  const k = Math.max(0, Math.min(1, (camera.z - 1) / (zMax - 1)));
  const scale = base * camera.z;
  const groundBase = h > w * 1.2 ? Math.min(h - 150, h * 0.66) : Math.min(h - 140, h / 2 + base * 5);
  let groundY = groundBase + (h > w ? k * (h * 0.12) : 0); // on a wide screen the ground stays put, clear of the controls
  if (!isStrike()) {
    groundY=Math.min(groundY,h-document.querySelector('.raid-bottom').offsetHeight-24);
    if(camera.follow && proj && !landAt) groundY=Math.max(groundY,80+scale*proj[1]);
  }
  // Spare width (on a wide screen) is shared out evenly on both sides.
  const left = span.x0 - Math.max(0, (w / base - (span.x1 - span.x0)) / 2);
  const centre=fortressX();
  const focus=camera.follow ? camera.pan??centre : centre;
  const x0 = left + k * ((focus - (w / scale) / 2) - left);
  return { w, h, scale, groundY, sx: (x) => (x - x0) * scale, sy: (y) => groundY - y * scale };
}
// What the wide shot must hold: in a raid, from just behind the catapult to just past their last building.
function frame() {
  if (!raid || isStrike()) return view;
  const xs = raid.level.cells.map((c) => c.bx);
  return { x0: raid.catapult.x - 3.2, x1: Math.max(4, ...xs) + 2.4 };
}
function stepCamera() {
  const now=performance.now(),dt=Math.min(55,Math.max(0,now-(camera.last??now-16)));
  camera.last=now;
  const end=fortressX();
  const goal=camera.follow?followPoint(raid.catapult.x,end,proj,landAt):end;
  const dx=goal-(camera.pan??goal),dz=camera.target-camera.z;
  camera.pan=Math.abs(dx)<.012?goal:goal-dx*Math.exp(-dt/62);
  camera.z=Math.abs(dz)<.003?camera.target:camera.target-dz*Math.exp(-dt/82);
  return camera.pan!==goal||camera.z!==camera.target;

}

// The throw you have set up: kept between shots, so you can adjust from your last one.
const setting = { deg: 42, power: 44 };
function canAim() { return raid && raid.status === 'live' && !busy && !replayMode; }
function nudgeBusy() { if (raid && raid.status === 'live' && busy) $('raid-msg').textContent = 'Reloading… wait for the dust to settle.'; }
function turn(dAngle, dPower) {
  setting.deg = Math.max(5, Math.min(85, setting.deg + dAngle));
  setting.power = Math.max(10, Math.min(100, setting.power + dPower * 2));
  showSetting(); draw();
}
function showSetting() {
  $('ang-val').textContent = `${setting.deg}°`;
  $('pow-val').textContent = `${setting.power}%`;
  // What you threw last time, to adjust from.
  $('ang-last').textContent = lastShot ? `last ${Math.round(lastShot.angle * 180 / Math.PI)}°` : '';
  $('pow-last').textContent = lastShot ? `last ${Math.round(lastShot.power * 100)}%` : '';
}
// Where the last stone first came down compared with their walls: short, long, or among them. (A boulder can
// roll on a long way after it lands; this is where it landed, which is what the next aim should correct.)
function landingNote() {
  if (!lastLand || !raid || lastContact!=null) return '';
  const xs = raid.level.cells.map((c) => c.bx + 0.5), lo = Math.min(...xs) - 0.6, hi = Math.max(...xs) + 0.6;
  const x = lastLand[0];
  if (x < lo) return `Landed ${Math.max(1, Math.round(lo - x))} m short. `;
  if (x > hi) return `Landed ${Math.max(1, Math.round(x - hi))} m long. `;
  return 'Landed right among their buildings. ';
}
function landingGap() {
  if (!lastLand || !raid || lastContact!=null) return '';
  const xs = raid.level.cells.map((c) => c.bx + 0.5), lo = Math.min(...xs) - 0.6, hi = Math.max(...xs) + 0.6;
  const x = lastLand[0];
  return x < lo ? `${Math.max(1, Math.round(lo - x))} m short` : x > hi ? `${Math.max(1, Math.round(x - hi))} m long` : '';
}
function aimShot() {
  if (!canAim()) return null;
  return { angle: setting.deg * Math.PI / 180, power: setting.power / 100 };
}

// ---------- drawing ----------
// Earth with pebbles and a grass edge with tufts, in chunky pixels. Fixed pattern, so it never shimmers.
function drawGround(g, w, h, groundY) {
  const P = 4;
  g.fillStyle = '#4b3a2a'; g.fillRect(0, groundY, w, h - groundY);
  g.fillStyle = '#3e3022';
  for (let y = groundY + 10; y < h; y += P * 3) g.fillRect(0, y, w, 1);
  for (let x = 0; x < w; x += P) {
    const n = hash(x / P);
    if (n % 7 === 0) { g.fillStyle = '#6a5641'; g.fillRect(x, groundY + 10 + (n % 9) * P, P, P); }
    if (n % 11 === 0) { g.fillStyle = '#2f241a'; g.fillRect(x, groundY + 16 + (n % 13) * P, P, P); }
    if (n % 5 === 0) { g.fillStyle = '#8a8070'; g.fillRect(x, groundY + 30 + (n % 17) * P, P * 2, P); }
  }
  g.fillStyle = '#4a6431'; g.fillRect(0, groundY, w, 8);
  g.fillStyle = '#5e7a3f'; g.fillRect(0, groundY, w, 5);
  for (let x = 0; x < w; x += P) {
    const n = hash(x / P + 999);
    if (n % 3 === 0) { g.fillStyle = '#7fa052'; g.fillRect(x, groundY - P, P, P); }
    if (n % 7 === 0) { g.fillStyle = '#6f8f47'; g.fillRect(x, groundY - P * 2, P, P * 2); }
    if (n % 4 === 0) { g.fillStyle = '#3f5629'; g.fillRect(x, groundY + 8, P, P); }
  }
}
function hash(i) {
  let x = (Math.floor(i) * 2654435761) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13;
  return x >>> 0;
}

// ---------- the scene behind the battle ----------
// Stars, drifting clouds lit from below by the Dragon, three ranges of hills fading into the haze, a ruined tower on the
// far ridge, and faint beams of red light. All in screen space, so it holds still while the camera leans in.
const STARS = Array.from({ length: 60 }, (_, i) => [hash(i * 3 + 1) % 1000 / 1000, hash(i * 3 + 2) % 1000 / 1000 * 0.45, hash(i * 3 + 3) % 6]);
const CLOUDS = Array.from({ length: 6 }, (_, i) => ({ y: 0.12 + (hash(i + 50) % 100) / 100 * 0.38, w: 0.25 + (hash(i + 60) % 100) / 100 * 0.3, speed: 0.004 + (hash(i + 70) % 100) / 100 * 0.006, off: (hash(i + 80) % 1000) / 1000 }));
function ridge(g, w, groundY, base, amp, f, seed, col, trees) {
  g.fillStyle = col; g.beginPath(); g.moveTo(-20, groundY);
  const yAt = (x) => groundY * base - Math.sin(x * f + seed) * groundY * amp - Math.sin(x * f * 2.7 + seed * 2) * groundY * amp * 0.45 - Math.abs(Math.sin(x * f * 6.1 + seed)) * groundY * amp * 0.18;
  for (let x = -20; x <= w + 20; x += 6) g.lineTo(x, yAt(x));
  g.lineTo(w + 20, groundY); g.fill();
  if (trees) for (let x = 0; x < w; x += 9) { // a fringe of pines along the ridge
    if (hash(x + seed * 100) % 3) continue;
    const y = yAt(x), hgt = 6 + hash(x * 7 + seed) % 8;
    g.beginPath(); g.moveTo(x - 3, y + 1); g.lineTo(x, y - hgt); g.lineTo(x + 3, y + 1); g.fill();
  }
  return yAt;
}
// The battle happens under the same sky as the island: the game's clock is Mountain time.
const HOUR_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
const THEMES = {
  dusk: { sky: ['#120b1c', '#3a1626', '#7a3424', '#b8673a'], stars: 0.25, cloud: 'rgba(40,22,30,.55)', under: 'rgba(255,140,90,.18)',
    ridges: ['#5a3030', '#40242a', '#2c1b1c'], haze: '184,103,58', beams: 1, tint: null },
  night: { sky: ['#03040c', '#0a0f2a', '#18203f', '#2c2d4a'], stars: 0.5, cloud: 'rgba(16,18,36,.6)', under: 'rgba(255,130,90,.1)',
    ridges: ['#272a42', '#1b1d31', '#111221'], haze: '70,70,110', beams: 0.6, tint: 'rgba(10,14,44,.28)' },
  day: { sky: ['#4f78a3', '#86aac6', '#cfc6a6', '#e6c58c'], stars: 0, cloud: 'rgba(238,232,222,.7)', under: 'rgba(255,205,160,.25)',
    ridges: ['#8a9294', '#64705f', '#46513c'], haze: '232,205,150', beams: 0.35, tint: null },
};
let themeAt = -1e9, themeNow = THEMES.dusk;
function theme() {
  if (performance.now() - themeAt < 30000) return themeNow;
  themeAt = performance.now();
  let h;
  const force = location.hostname === 'localhost' && new URLSearchParams(location.search).get('hour');
  if (force) h = Number(force); else { const [hh, mm] = HOUR_FMT.format(new Date()).split(':').map(Number); h = hh + mm / 60; }
  themeNow = h >= 21 || h < 6 ? THEMES.night : (h >= 18 && h < 21) || (h >= 6 && h < 8.5) ? THEMES.dusk : THEMES.day;
  return themeNow;
}

const vista = new Image();
vista.src='/assets/bay.webp';
function drawBackdrop(g, w, h, groundY) {
  const t = performance.now() / 1000, T = theme();
  const sky = g.createLinearGradient(0, 0, 0, groundY);
  sky.addColorStop(0, T.sky[0]); sky.addColorStop(0.35, T.sky[1]); sky.addColorStop(0.7, T.sky[2]); sky.addColorStop(1, T.sky[3]);
  g.fillStyle = sky; g.fillRect(-20, -20, w + 40, groundY + 20);
  if (vista.naturalWidth) {
    const width = Math.max(w,groundY*1.8);
    g.save(); g.globalAlpha = raid?.event?.flood ? .27 : T.stars ? .36 : .8;
    g.drawImage(vista,(w-width)/2,0,width,groundY*1.12);
    g.restore();
  }
  if (T.stars) for (const [x, y, k] of STARS) { g.fillStyle = `rgba(255,240,230,${T.stars + 0.25 * Math.sin(t * 1.3 + k * 7)})`; g.fillRect(Math.round(x * w), Math.round(y * groundY), k > 4 ? 2 : 1, k > 4 ? 2 : 1); }
  // The Dragon: a hot head and a long tail of sparks, with a halo that lights the clouds.
  const kx = w * 0.82, ky = groundY * 0.2;
  const glow = g.createRadialGradient(kx, ky, 2, kx, ky, Math.max(w, h) * 0.45);
  glow.addColorStop(0, 'rgba(255,150,90,.55)'); glow.addColorStop(0.3, 'rgba(255,90,50,.18)'); glow.addColorStop(1, 'rgba(255,80,40,0)');
  g.fillStyle = glow; g.fillRect(0, 0, w, groundY);
  for (let i = 0; i < 26; i++) {
    const d = i / 26, tx = kx + d * 90, ty = ky - d * 34 + Math.sin(t * 2 + i) * d * 3;
    g.fillStyle = `rgba(255,${200 - d * 90},${150 - d * 100},${0.75 * (1 - d)})`;
    g.beginPath(); g.arc(tx, ty, 4.5 * (1 - d) + 0.6, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#fff1dc'; g.beginPath(); g.arc(kx, ky, 4.5, 0, Math.PI * 2); g.fill();
  // Beams of red light falling from the Dragon through the haze.
  g.save(); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const a = (0.03 + 0.02 * Math.sin(t * 0.4 + i * 2)) * T.beams;
    const x0 = kx - 30 - i * 70;
    g.fillStyle = `rgba(255,120,70,${a})`;
    g.beginPath(); g.moveTo(kx, ky); g.lineTo(x0 - 60, groundY); g.lineTo(x0 + 10, groundY); g.fill();
  }
  g.restore();
  // Clouds, drifting, dark on top and lit orange underneath.
  for (const c of CLOUDS) {
    const cx = ((c.off + t * c.speed) % 1.4 - 0.2) * w, cy = c.y * groundY, cw = c.w * w;
    for (let k = 0; k < 5; k++) {
      const px = cx + (k - 2) * cw * 0.18, rw = cw * (0.22 + (k === 2 ? 0.1 : 0)), rh = 7 + (k % 2) * 4;
      g.fillStyle = T.cloud; g.beginPath(); g.ellipse(px, cy - 2, rw, rh, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = T.under; g.beginPath(); g.ellipse(px, cy + rh * 0.55, rw * 0.9, rh * 0.45, 0, 0, Math.PI * 2); g.fill();
    }
  }
  // Far off, a great ruin in the fog: the painting, laid softly into the sky so it takes the sky's colour.
  if (FX.ruins) {
    const iw = Math.max(w, groundY * 1.9), ih = iw * 9 / 16;
    g.save(); g.globalCompositeOperation = 'overlay'; g.globalAlpha = T.stars ? 0.35 : 0.45;
    g.translate(w, 0); g.scale(-1, 1); // mirrored, so the ruin stands on the defenders' side
    g.drawImage(FX.ruins, (w - iw) / 2, groundY * 0.95 - ih, iw, ih);
    g.restore();
  }
  // Three ranges of hills, the far ones paler in the haze; a ruined tower stands on the middle ridge.
  ridge(g, w, groundY, 0.66, 0.11, 0.008, 1.3, T.ridges[0], false);
  const mid = ridge(g, w, groundY, 0.78, 0.07, 0.013, 4.1, T.ridges[1], true);
  const rx = w * 0.62, ry = mid(rx);
  g.fillStyle = T.ridges[1]; g.fillRect(rx - 5, ry - 26, 10, 27); g.fillRect(rx - 8, ry - 30, 4, 6); g.fillRect(rx + 2, ry - 33, 5, 9);
  g.fillStyle = 'rgba(255,170,100,.6)'; g.fillRect(rx - 1, ry - 18, 2, 3);
  ridge(g, w, groundY, 0.9, 0.045, 0.021, 7.7, T.ridges[2], true);
  // Haze where the hills meet the plain.
  const haze = g.createLinearGradient(0, groundY * 0.8, 0, groundY);
  haze.addColorStop(0, `rgba(${T.haze},0)`); haze.addColorStop(1, `rgba(${T.haze},.28)`);
  g.fillStyle = haze; g.fillRect(0, groundY * 0.8, w, groundY * 0.2);
}

function draw() {
  if(!raid)return;
  if (stepCamera()&&!cameraFrame)cameraFrame=requestAnimationFrame(()=>{cameraFrame=0;draw();});
  const c = canvas();
  const dpr = density(c.clientWidth,c.clientHeight,window.devicePixelRatio);
  const { w, h, scale, groundY, sx, sy } = metrics();
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h*dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (shake) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

  drawBackdrop(g, w, h, groundY);
  if (isStrike() && (groundOff[0] || groundOff[1])) { g.save(); g.translate(groundOff[0] * scale, -groundOff[1] * scale); drawGround(g, w, h, groundY); g.restore(); }
  else drawGround(g, w, h, groundY);
  if (!raid) return;
  inset=null;predicted=null;
  $('raid-aim').hidden=isStrike() || !guide || !canAim();
  if (!isStrike()) drawSiege(g, scale, sx, sy);
  drawSettlement(g, w, h, scale, sx, sy, c, dpr);
  if (!isStrike()) drawLanding(g, w, sx, sy);
}

// Where your last stone first came down: a small cross with a stake saying how far short or long it was.
function drawLanding(g, w, sx, sy) {
  if (lastLand && !proj) {
    const off = sx(lastLand[0]) > w - 14; // came down beyond the edge of the view: an arrow at the edge says so
    const lx = off ? w - 20 : sx(lastLand[0]), ly = sy(Math.max(0, off ? 0 : lastLand[1]));
    g.strokeStyle = 'rgba(255,230,180,.85)'; g.lineWidth = 2; g.fillStyle = 'rgba(255,230,180,.85)';
    if (off) { g.beginPath(); g.moveTo(lx + 12, ly - 6); g.lineTo(lx + 2, ly - 12); g.lineTo(lx + 2, ly); g.fill(); }
    else { g.beginPath(); g.moveTo(lx - 5, ly - 5); g.lineTo(lx + 5, ly + 5); g.moveTo(lx + 5, ly - 5); g.lineTo(lx - 5, ly + 5); g.stroke(); }
    // A little stake above the cross, with how far short or long it was.
    const d = landingGap();
    if (d) {
      g.fillStyle = 'rgba(255,230,180,.85)'; g.fillRect(lx - 1, ly - 26, 2, 20);
      g.font = 'bold 12px Georgia, serif'; g.textAlign = 'center';
      g.fillStyle = 'rgba(20,12,8,.75)'; const tw = g.measureText(d).width + 8; const tx = Math.min(lx, w - tw / 2 - 4);
      g.fillRect(tx - tw / 2, ly - 42, tw, 16);
      g.fillStyle = '#f3e6cf'; g.fillText(d, tx, ly - 30);
    }
  }
}

// The attacker's side of a raid: the catapult, its health, the wind and where the aim points.
function drawSiege(g, scale, sx, sy) {

  // The catapult: arm resting up and back, pulled low while you aim, thrown forward while a shot flies.
  const cx = sx(raid.catapult.x), cy = sy(0);
  const arm = aimShot();
  if(arm && guide){
    const ammo=raid.nextAmmo==='bolt' && plainBolt ? 'boulder' : raid.nextAmmo;
    const path=forecast(raid,arm,raid.ammo[ammo],poses,gone);
    g.save();
    g.shadowColor='#1c1121';g.shadowBlur=3;
    for(const [x,y] of path.dots){
      g.beginPath();g.arc(sx(x),sy(y),Math.max(1.5,scale*.055),0,7);
      g.fillStyle='#fff6c4';g.fill();
    }
    const target=raid.level.cells.find(b=>b.id===path.id);
    predicted=path.id;
    const X=sx(path.x),Y=sy(path.y);
    g.strokeStyle=target?'#75ffdc':'#ffbd74';g.lineWidth=2;
    g.beginPath();g.arc(X,Y,Math.max(6,scale*.22),0,7);g.stroke();
    g.restore();
    const hp=target&&raid.integrity?.[target.id];
    const condition=hp===null?' · Protected':hp===undefined?'':' · '+hp+'% intact';
    const msg=target ? 'Likely hit · '+(LABEL[target.kind]||target.kind)+condition :
      'Ground · '+(path.x-raid.catapult.x).toFixed(1)+' m';
    if($('raid-aim').textContent!==msg)$('raid-aim').textContent=msg;
  }

  // On release the arm whips over in a fifth of a second, the frame rocks back and settles.
  const since = (performance.now() - kickAt) / 1000;
  const whip = since < 0.2 ? since / 0.2 : 1;
  let armA = arm ? Math.PI + 0.1 + arm.power * 0.4 : proj ? Math.PI * 0.3 : Math.PI * 0.8;
  if (since < 0.2) armA = Math.PI + 0.5 - whip * (Math.PI * 0.7 + 0.5);
  const rock = since < 0.9 ? Math.sin(since * 18) * Math.exp(-since * 5) * scale * 0.18 : 0;
  const px = Math.max(1, Math.round(scale * 3.2 / CATAPULT_ART_WIDTH));
  drawCatapult(g, cx - rock, cy, px, armA, raid.catapultHp <= 4);
  // A loader carries the next stone while the spotter signals the crew.
  for(const i of [-1,1]){
    const t=calm?0:performance.now()*.005+i;
    const walk=busy && !calm ? .25*Math.sin(t):0;
    g.save();g.translate(cx+i*scale*(1.66+walk),cy);g.scale(-i,1);
    person(g,0,0,scale*1.18,t,busy);
    if(i===-1){
      g.translate(.31*scale,-.58*scale);drawRock(g,scale*.21);
    }else{
      g.rotate(.18*Math.sin(t));g.fillStyle='#643922';g.fillRect(.27*scale,-1.63*scale,scale*.055,scale);
      g.fillStyle='#efb642';g.scale(scale,scale);g.fill(new Path2D('M.3 -1.63L.95 -1.49L.3 -1.32Z'));
    }
    g.restore();
  }
  // Catapult health

  const hpw = scale * 2.2;
  g.fillStyle = '#2a1e18'; g.fillRect(cx - hpw / 2, cy - scale * 3.9, hpw, 6);
  g.fillStyle = raid.catapultHp > 4 ? '#7fae5a' : '#c2553d';
  g.fillRect(cx - hpw / 2, cy - scale * 3.9, hpw * raid.catapultHp / raid.catapultMaxHp, 6);

  { // A wind pennant on a pole beside the catapult: it streams the way the wind blows, longer when it's stronger.
    const wx = sx(raid.catapult.x + 2.6), wy = sy(0), wind = raid.wind || 0, len = Math.min(1, Math.abs(wind) / 3) * scale * 1.6 + 4;
    g.fillStyle = '#4a3220'; g.fillRect(wx - 1, wy - scale * 2.6, 2, scale * 2.6);
    const tt = performance.now() / 1000, dir = Math.sign(wind) || 1;
    g.fillStyle = '#e8d9c0'; g.beginPath(); g.moveTo(wx, wy - scale * 2.6);
    for (let k = 1; k <= 5; k++) g.lineTo(wx + dir * len * k / 5, wy - scale * 2.6 + scale * 0.12 * k / 5 + Math.sin(tt * 6 - k) * 2 * (k / 5));
    g.lineTo(wx, wy - scale * 2.6 + scale * 0.45); g.fill();
  }
  // Initial bearing and strength: a pointer from the catapult, longer with more power. (Where the last stone came
  // down is marked by drawLanding, after the close-up, so the marker isn't copied into it.)
  if (arm) {
    const ox = sx(raid.catapult.x), oy = sy(raid.catapult.y);
    const len = scale * (1.2 + 2.2 * arm.power);
    const ex = ox + Math.cos(arm.angle) * len, ey = oy - Math.sin(arm.angle) * len;
    g.strokeStyle = 'rgba(255,230,180,.9)'; g.lineWidth = 3; g.lineCap = 'round';
    g.beginPath(); g.moveTo(ox, oy); g.lineTo(ex, ey); g.stroke();
    const head = Math.atan2(oy - ey, ex - ox);
    g.fillStyle = 'rgba(255,230,180,.9)'; g.beginPath();
    g.moveTo(ex, ey);
    g.lineTo(ex - Math.cos(head - 0.45) * 9, ey + Math.sin(head - 0.45) * 9);
    g.lineTo(ex - Math.cos(head + 0.45) * 9, ey + Math.sin(head + 0.45) * 9); g.fill();
    g.font = 'bold 13px Georgia, serif'; g.fillStyle = '#f3e6cf'; g.textAlign = 'left';
    g.fillText(`${setting.deg}° · ${setting.power}%`, ex + 6, ey - 4);
  }
}

function drawBuildings(g,scale,sx,sy){
  const house=raid.keeper || raid.defenderHouse;
  const ready=raid.keeper && canAim()?battery(raid.level.cells,gone,raid.shotsFired):[];
  for (const cell of raid.level.cells) {
    if (gone.has(cell.id)) continue;
    const p = poses.get(cell.id) || [cell.bx + 0.5, cell.by + 0.5, 0];
    g.save();
    g.translate(sx(p[0]), sy(p[1]));
    g.rotate(-p[2]);
    const s = scale * 0.98;
    const now = performance.now() / 1000;
    if (IMG[cell.kind]) {
      g.shadowColor='#1e1313';g.shadowBlur=3; // a dark outline so the blocks read
      if(!isStrike() && styles[house] && ['home','granary','workshop','temple','observatory','tower','shelter','vault','banner','wall_stone','wall_timber','seawall'].includes(cell.kind)){
        g.fillStyle=styles[house].shade;g.fillRect(-s*.48,-s*.44,s*.96,s*.94);
        citySprite(g,house,4,cell.kind,0,s/2,s);
      }else g.drawImage(IMG[cell.kind], -s / 2, -s / 2, s, s);
      if(!isStrike() && raid.boss?.[1]===cell.kind){
        g.strokeStyle='#ffcd66';g.lineWidth=Math.max(1,s*.042);
        g.strokeRect(-s*.46,-s*.46,s*.92,s*.92);
      }
      if(ready.includes(cell.id)){
        g.fillStyle='#ff553a';g.strokeStyle='#ffe9af';g.lineWidth=1.3;
        g.beginPath();g.moveTo(-s*.23,-s*.49);g.lineTo(0,-s*.21);g.lineTo(s*.23,-s*.49);g.closePath();g.fill();g.stroke();
      }
      if(predicted===cell.id){
        g.shadowBlur=0;g.strokeStyle='#78ffde';g.lineWidth=Math.max(1.7,s*.052);
        g.strokeRect(-s*.49,-s*.49,s*.98,s*.98);
      }
      const wr = wear.get(cell.id);
      if (wr && FX[`crack${wr}`]) { // turned a little per block, so no two cracks look the same
        g.save(); if (cell.id % 2) g.scale(-1, 1); g.drawImage(FX[`crack${wr}`], -s / 2, -s / 2, s, s); g.restore();
      }
      // light from the Dragon on the right-hand faces, shade on the left
      g.fillStyle = 'rgba(255,150,90,.12)'; g.fillRect(s * 0.3, -s / 2, s * 0.2, s);
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(-s / 2, -s / 2, s * 0.14, s);
      if (cell.kind === 'tower' && Math.abs(p[2])<.25 && !raid.level.cells.some(b=>!gone.has(b.id)&&b.bx===cell.bx&&b.by===cell.by+1)) { // a brazier burning on top of every standing tower
        const fl = 0.7 + 0.3 * Math.sin(now * 17 + cell.id);
        g.fillStyle = 'rgba(255,160,70,.35)'; g.beginPath(); g.arc(0, -s * 0.62, s * 0.28 * fl, 0, Math.PI * 2); g.fill();
        g.fillStyle = `rgb(255,${180 + Math.round(50 * fl)},90)`; g.beginPath(); g.moveTo(-s * 0.08, -s * 0.5); g.lineTo(0, -s * (0.62 + 0.12 * fl)); g.lineTo(s * 0.08, -s * 0.5); g.fill();
        // An archer on the battlements, facing your catapult; the bow comes up when the towers shoot.
        const u = s / 16, ax = -s * 0.3, ay = -s * 0.5, drawn = arrows.length > 0;
        g.fillStyle = '#6a1f24'; g.fillRect(ax - u, ay - 5 * u, 2.5 * u, 5 * u);        // robe
        g.fillStyle = '#e0bf98'; g.fillRect(ax - 0.75 * u, ay - 7 * u, 2 * u, 2 * u);    // head
        g.strokeStyle = '#3a2614'; g.lineWidth = Math.max(1, u * 0.6);
        g.beginPath(); g.arc(ax - 1.5 * u, ay - (drawn ? 5 : 3.5) * u, 2.2 * u, Math.PI * 0.6, Math.PI * 1.4); g.stroke(); // bow
      }
    } else if (cell.kind === 'banner') {
      g.fillStyle = '#4a3220'; g.fillRect(-s * 0.05, -s / 2 - s * 0.3, s * 0.1, s * 1.3);
      g.fillStyle = '#d9b24c'; g.beginPath(); g.moveTo(s * 0.05, -s * 0.78);
      for (let k = 0; k <= 6; k++) { const x = s * 0.05 + k * s * 0.09; g.lineTo(x, -s * 0.78 + Math.sin(now * 5 - k * 0.9) * s * 0.05 * (k / 6)); }
      for (let k = 6; k >= 0; k--) { const x = s * 0.05 + k * s * 0.09; g.lineTo(x, -s * 0.42 + Math.sin(now * 5 - k * 0.9) * s * 0.05 * (k / 6)); }
      g.fill();
      g.fillStyle = '#7a1f2b'; g.beginPath(); g.arc(s * 0.3, -s * 0.6, s * 0.08, 0, Math.PI * 2); g.fill();
    } else {
      g.fillStyle = COLORS[cell.kind] || '#999';
      g.fillRect(-s / 2, -s / 2, s, s);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(-s / 2, s / 2 - s * 0.12, s, s * 0.12);
      g.fillStyle = '#1d1410'; g.font = `${Math.round(s * 0.55)}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(raid.icons[cell.kind] || '', 0, s * 0.03);
    }
    if (burning.has(cell.id)) { // tongues of flame licking upward
      for (let k = 0; k < 5; k++) {
        const fx = (k - 2) * s * 0.18, fh = s * (0.5 + 0.35 * Math.abs(Math.sin(now * 9 + k * 1.7)));
        g.fillStyle = k % 2 ? 'rgba(255,190,80,.85)' : 'rgba(240,90,40,.8)';
        g.beginPath(); g.moveTo(fx - s * 0.12, -s * 0.2); g.quadraticCurveTo(fx, -s * 0.2 - fh * 1.2, fx + s * 0.12, -s * 0.2); g.fill();
      }
      g.fillStyle = 'rgba(255,120,50,.25)'; g.beginPath(); g.arc(0, -s * 0.3, s * 0.9, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  // What fell stays fallen: a little heap of rubble where each building came down.
  for (const id of gone) {
    const pp = poses.get(id); if (!pp) continue;
    const cell = raid.level.cells.find((c) => c.id === id); if (!cell) continue;
    const rx = sx(pp[0]), ry = sy(0), u = scale / 10, col = COLORS[cell.kind] || '#8c857a';
    for (let k = 0; k < 4; k++) {
      const ox = ((id * 37 + k * 23) % 9 - 4) * u, sz = (2.4 + ((id + k) % 3)) * u, img = FX[chunkOf(cell.kind, id + k)];
      if (img) { g.save(); g.translate(rx + ox, ry - sz * 0.45); g.rotate(((id * 7 + k * 3) % 10 - 5) * 0.2); g.drawImage(img, -sz / 2, -sz / 2, sz, sz); g.restore(); }
      else { g.fillStyle = k % 2 ? col : '#6e665e'; g.fillRect(Math.round(rx + ox - sz / 2), Math.round(ry - sz), Math.ceil(sz), Math.ceil(sz)); }
    }
  }
}

function drawSettlement(g, w, h, scale, sx, sy, c, dpr) {
  // Buildings
  { // the long shadow the settlement casts away from the Dragon
    const xs = raid.level.cells.filter((cl) => !gone.has(cl.id)).map((cl) => cl.bx + 0.5);
    if (xs.length) {
      const x0 = sx(Math.min(...xs) - 1.2), x1 = sx(Math.max(...xs) + 0.6);
      g.fillStyle = 'rgba(20,10,8,.35)'; g.beginPath(); g.ellipse((x0 + x1) / 2 - scale * 0.8, sy(0) + 2, (x1 - x0) / 2 + scale, scale * 0.22, 0, 0, Math.PI * 2); g.fill();
    }
    if (!isStrike()) { g.fillStyle = 'rgba(20,10,8,.35)'; g.beginPath(); g.ellipse(sx(raid.catapult.x) - scale * 0.3, sy(0) + 2, scale * 1.8, scale * 0.2, 0, 0, Math.PI * 2); g.fill(); }
  }
  const house=raid.keeper || raid.defenderHouse;
  drawBuildings(g,scale,sx,sy);
  // Burning buildings throw up embers and smoke; the particles live in screen space.
  for (const cell of raid.level.cells) {
    if (!burning.has(cell.id) || gone.has(cell.id)) continue;
    const pp = poses.get(cell.id) || [cell.bx + 0.5, cell.by + 0.5];
    const ex = sx(pp[0]), ey = sy(pp[1]) - scale * 0.4;
    if (Math.random() < 0.6) raidFx.emit('embers', ex + (Math.random() - 0.5) * scale * 0.6, ey, 1, scale / 26);
    if (Math.random() < 0.35) raidFx.emit('smoke', ex, ey - scale * 0.2, 1, scale / 20);
  }
  raidFx.draw(g);
  if (isStrike()) { drawWater(g, w, h, scale, sx, sy); drawStones(g, scale, sx, sy); }

  if(!isStrike()&&!calm)wake(g,trail,sx,sy,scale,raid.currentAmmo);
  // The shot in flight
  if (proj) {
    g.save(); g.translate(sx(proj[0]), sy(proj[1])); g.rotate(-proj[2]);
    const ammo = raid.currentAmmo;
    if (ammo === 'bolt') { // a glowing orichalcum bolt
      g.fillStyle = 'rgba(255,220,120,.35)'; g.fillRect(-scale * 1.4, -scale * 0.14, scale * 1.4, scale * 0.28);
      g.fillStyle = '#e0bf5a'; g.fillRect(-scale * 0.4, -scale * 0.08, scale * 0.8, scale * 0.16);
      g.fillStyle = '#fff1c0'; g.beginPath(); g.moveTo(scale * 0.4, -scale * 0.14); g.lineTo(scale * 0.62, 0); g.lineTo(scale * 0.4, scale * 0.14); g.fill();
    } else if (ammo === 'firepot') { // a clay pot trailing fire
      for (let k = 1; k < 6; k++) { g.fillStyle = `rgba(255,${200 - k * 25},60,${0.5 - k * 0.08})`; g.beginPath(); g.arc(-k * scale * 0.18, Math.sin(k + performance.now() / 60) * 2, scale * (0.32 - k * 0.04), 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#a0583a'; g.beginPath(); g.arc(0, 0, scale * 0.3, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffb060'; g.fillRect(-scale * 0.08, -scale * 0.38, scale * 0.16, scale * 0.12);
    } else { // a boulder, lit on its upper side
      drawRock(g,scale*.4);
    }
    g.restore();
  }
  for (const q of parts) {
    const r = Math.max(1, scale * q.size);
    if (q.color === 'dust' || q.color === 'smoke') {
      g.fillStyle = q.color === 'dust' ? `rgba(200,180,150,${q.life * 0.5})` : `rgba(170,160,150,${q.life * 0.45})`;
      g.beginPath(); g.arc(sx(q.x), sy(q.y), r * (1.6 - q.life), 0, Math.PI * 2); g.fill();
    } else if(q.masonry&&IMG[q.masonry]){
      const art=!isStrike() && styles[house] && cityImage(house,4,q.masonry);
      const img=art?.naturalWidth?art:IMG[q.masonry],w=img.naturalWidth/4,h=img.naturalHeight/3;
      if(!isStrike()){
        g.save();g.translate(sx(q.x),sy(q.y));shard(g,img,q,r,WOODEN.has(q.masonry));g.restore();continue;
      }
      g.save();g.translate(sx(q.x),sy(q.y));g.rotate(q.spin*(1-q.life)*9);
      g.globalAlpha=Math.min(1,q.life*3);
      g.drawImage(img,(q.index%4)*w,Math.floor(q.index/4)*h,w,h,-r,-r,2*r,2*r);
      g.strokeStyle='#2c241da8';g.lineWidth=.8;g.strokeRect(-r,-r,2*r,2*r);g.restore();
    } else if (q.chunk && FX[q.chunk]) {
      g.save(); g.globalAlpha = Math.min(1, q.life * 1.5); g.translate(sx(q.x), sy(q.y)); g.rotate(q.spin * (1 - q.life) * 6);
      g.drawImage(FX[q.chunk], -r, -r, r * 2, r * 2); g.restore();
    } else if (q.color === 'ember') {
      g.fillStyle = `rgba(255,${150 + Math.floor(Math.random() * 80)},60,${q.life})`;
      g.fillRect(sx(q.x) - r / 2, sy(q.y) - r / 2, r, r);
    } else {
      g.globalAlpha = Math.min(1, q.life * 1.5);
      g.fillStyle = q.color; g.fillRect(sx(q.x) - r / 2, sy(q.y) - r / 2, r, r);
      g.globalAlpha = 1;
    }
  }
  for (const pf of puffs) {
    g.fillStyle = `rgba(220,200,170,${pf.life})`;
    g.beginPath(); g.arc(sx(pf.x), sy(pf.y), scale * (1.2 - pf.life) * 0.8, 0, Math.PI * 2); g.fill();
  }
  if(flash)burst(g,sx(flash.x),sy(flash.y),scale,flash.age,flash.wood);
  if (engineStone) {
    const e = engineStone, x = e.x0 + (e.x1 - e.x0) * e.t, y = e.y0 + Math.sin(e.t * Math.PI) * 9 - e.y0 * e.t;
    g.fillStyle = '#3e3022'; g.beginPath(); g.arc(sx(x), sy(y), Math.max(3, scale * 0.32), 0, Math.PI * 2); g.fill();
    g.fillStyle = '#8c857a'; g.beginPath(); g.arc(sx(x) - 1, sy(y) - 1, Math.max(2, scale * 0.24), 0, Math.PI * 2); g.fill();
  }
  for (const a of arrows) {
    g.strokeStyle = '#f3e6cf'; g.lineWidth = 2;
    const x = a.x0 + (a.x1 - a.x0) * a.t, y = a.y0 + (a.y1 - a.y0) * a.t + Math.sin(a.t * Math.PI) * 3;
    g.beginPath(); g.moveTo(sx(x), sy(y)); g.lineTo(sx(x - 0.6), sy(y + 0.2)); g.stroke();
  }
  // Night falls over the whole field, the same as on the island.
  if (theme().tint) { g.fillStyle = theme().tint; g.fillRect(-20, -20, w + 40, h + 40); }
  // A soft vignette pulls the eye to the middle.
  const vg = g.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.35, w / 2, h * 0.55, Math.max(w, h) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)');
  g.fillStyle = vg; g.fillRect(-20, -20, w + 40, h + 40);
  // The sky is mostly empty while you aim: use it for a close-up window on the stronghold, across the top of an
  // upright phone, or in the top right corner of a wide screen.
  if (camera.z < 1.05 && raid && !isStrike() && (h > w * 1.2 || (w<950 && sy(0)>300))) {
    const xs = raid.level.cells.map((cl) => cl.bx + 0.5), ys = raid.level.cells.map((cl) => cl.by + 1);
    const x0 = Math.min(...xs) - 1.2, x1 = Math.max(...xs) + 1.2, top = Math.max(...ys) + 1.5;
    const srcX = sx(x0), srcW = sx(x1) - sx(x0), srcY = sy(top), srcH = sy(-0.4) - sy(top);
    const tall = h > w * 1.2;
    let dw = tall ? w - 24 : Math.min(w * 0.42, 380), dh = Math.min(tall ? h * 0.3 : sy(0) * 0.42, dw * srcH / srcW);
    dw = Math.min(dw, dh * srcW / srcH);
    const dx = tall ? 12 : w - dw - 14, dy = tall ? 110 : 90;
    inset={dx,dy,dw,dh,srcX,srcY,srcW,srcH};
    // Re-render in world coordinates instead of enlarging a small raster crop.
    g.save();
    g.fillStyle='#16262d';g.fillRect(dx-3,dy-3,dw+6,dh+6);
    g.save();g.beginPath();g.rect(dx,dy,dw,dh);g.clip();
    const z=dw/(x1-x0),mx=x=>dx+(x-x0)*z,my=y=>dy+(top-y)*z;
    const tint=g.createLinearGradient(0,dy,0,dy+dh);
    tint.addColorStop(0,'#132d3d');tint.addColorStop(1,'#54676a');
    g.fillStyle=tint;g.fillRect(dx,dy,dw,dh);
    g.strokeStyle='#c0f8ff1c';g.lineWidth=1;
    g.beginPath();
    for(let x=Math.ceil(x0);x<x1;x++){g.moveTo(mx(x),dy);g.lineTo(mx(x),my(0));}
    for(let y=0;y<top;y++){g.moveTo(dx,my(y));g.lineTo(dx+dw,my(y));}
    g.stroke();
    g.fillStyle='#957044';g.fillRect(dx,my(0),dw,dh);
    g.fillStyle='#aac59c';g.fillRect(dx,my(0),dw,2);
    drawBuildings(g,z,mx,my);
    if(guide&&canAim()){
      const key=raid.nextAmmo==='bolt'&&plainBolt?'boulder':raid.nextAmmo;
      const line=forecast(raid,aimShot(),raid.ammo[key],poses,gone);
      g.fillStyle='#ffebaa';
      for(const [x,y] of line.dots){g.beginPath();g.arc(mx(x),my(y),2,0,7);g.fill();}
      g.strokeStyle='#ffe399';g.lineWidth=2;
      g.beginPath();g.arc(mx(line.x),my(line.y),6,0,7);g.stroke();
    }
    g.restore();
    g.strokeStyle = 'rgba(217,178,76,.7)'; g.lineWidth = 1.5; g.strokeRect(dx - 1.5, dy - 1.5, dw + 3, dh + 3);
    g.fillStyle = 'rgba(243,230,207,.75)'; g.font = '11px Georgia, serif'; g.textAlign = 'left';
    g.fillText(guide&&canAim()?'Tap a building to aim':'Stronghold', dx + 7, dy + 15);
    g.restore();
  }
}

// The sea coming in: a deep band out past the edge, and in each column of the settlement the water that got that far.
function drawWater(g, w, h, scale, sx, sy) {
  if (!water) return;
  const [W, front, cols, beyond] = water;
  const right = raid.event && raid.event.side === 'right';
  const PW = raid.plotW || 12;
  const t = performance.now() / 1000;
  // Levels from the sea inward: the sea, then column by column, then beyond the plot.
  const strips = []; // [x0, x1, level] in world metres
  const seaEdge = right ? PW : 0;
  if (right) strips.push([PW, view.x1 + 2, W]); else strips.push([view.x0 - 2, 0, W]);
  for (let c = 0; c < PW; c++) {
    const lvl = c === 0 ? (front >= 0 ? W : 0) : cols[c - 1];
    if (front < c) break;
    const bx = right ? PW - 1 - c : c;
    strips.push([bx, bx + 1, lvl]);
  }
  if (front >= PW && beyond > 0) strips.push(right ? [view.x0 - 2, 0, beyond] : [PW, view.x1 + 2, beyond]);
  g.save();
  // Join the measured water levels with a continuous surface and breaking foam.
  const surface=new Path2D(), rim=[], dir=right?-1:1;
  const floor=sy(0)+2;
  surface.moveTo(right?w:0,floor);
  for(let x=right?w:0;x>=0&&x<=w;x+=dir*3){
    const distance=dir*(x-sx(seaEdge))/scale;
    if(distance>front+1&&distance>0)break;
    const i=Math.floor(distance),a=distance-i,f=a*a*(3-2*a);
    const level=k=>k<=0?W:k>PW?beyond:cols[k-1]||0;
    const depth=level(i)*(1-f)+level(i+1)*f;
    if(depth<=.01)break;
    const y=sy(depth)+Math.sin(x*.036+t*3)*3+Math.cos(x*.087-t*5)*1.7;
    surface.lineTo(x,y);rim.push([x,y]);
  }
  if(rim.length){
    surface.lineTo(rim.at(-1)[0],floor);surface.closePath();
    const grad=g.createLinearGradient(0,sy(W),0,floor);
    grad.addColorStop(0,'#80ebe8db');grad.addColorStop(.24,'#187e99c0');grad.addColorStop(1,'#042f4edb');
    g.fillStyle=grad;g.fill(surface);
    g.fillStyle='#defffbbe';
    for(const [x,y] of rim){g.beginPath();g.arc(x,y,2.8+Math.sin(x+t*7),0,7);g.fill();}
    g.save();g.clip(surface);
    for(let i=0;i<250;i++){
      const x=(i*97.03+t*scale*dir*(1+i%3)+w*100)%w;
      g.fillStyle='#bcffff36';g.fillRect(x,floor-(i*33.51)%(1+W*scale),3+i%31,1+i%2);
    }
    g.restore();
    // White water forms where column heights fall over masonry.
    for(let i=6;i<rim.length;i+=4){
      const [x,y]=rim[i],drop=y-rim[i-6][1];
      if(drop<3)continue;
      for(let j=0;j<24;j++){
        const age=(t*1.5+j*.371+i*.17)%1;
        g.fillStyle='rgba(214,255,251,'+(.72*(1-age))+')';
        g.beginPath();g.arc(x+dir*age*scale*(.2+j%8*.14),y+scale*age*(age*1.3-.17*(j%7)),1+j%4,0,7);g.fill();
      }
    }
  }
  // The crest at the leading edge of the wave.
  const fx = right ? seaEdge - Math.max(0, front) : seaEdge + Math.max(0, front);
  const lead = strips.length ? strips[strips.length - 1] : null;
  if (lead && lead[2] > 0.05 && W > 0.05 && front < PW + 6) {
    const X = sx(Math.min(fx, view.x1)), Y = sy(Math.min(W, lead[2] + 0.4));
    for (let k = 0; k < 10; k++) {
      g.fillStyle = `rgba(240,248,252,${0.55 - k * 0.04})`;
      g.beginPath(); g.arc(X + (right ? 1 : -1) * k * 4 + Math.sin(t * 9 + k) * 2, Y + k * 3, 5 + (k % 3), 0, Math.PI * 2); g.fill();
    }
  }
  g.restore();
}

// Burning stones falling out of the sky, each trailing fire.
function drawStones(g, scale, sx, sy) {
  for (const [, p] of stones) {
    const X = sx(p[0]), Y = sy(p[1]);
    for (let k = 1; k < 7; k++) {
      g.fillStyle = `rgba(255,${190 - k * 22},70,${0.55 - k * 0.07})`;
      g.beginPath(); g.arc(X - Math.sin(k) * 1.5, Y - k * scale * 0.2, scale * (0.3 - k * 0.03), 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#5a3a28'; g.beginPath(); g.arc(X, Y, scale * 0.28, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffb35c'; g.beginPath(); g.arc(X - scale * 0.06, Y - scale * 0.06, scale * 0.13, 0, Math.PI * 2); g.fill();
  }
}

function renderHud() {
  if (!raid) return;
  if (isStrike()) return renderStrikeHud();
  $('arc').hidden=replayMode || raid.status!=='live';
  $('raid').classList.toggle('siege',!isStrike());
  const warning=$('raid-warning');
  warning.hidden=!raid.keeper||replayMode||raid.status!=='live';
  if(!warning.hidden){
    const count=battery(raid.level.cells,gone,raid.shotsFired).length;
    const banner=raid.level.cells.some(b=>b.kind==='banner'&&!gone.has(b.id));
    warning.textContent=count+(count===1?' marked tower · ':' marked towers · ')+(!banner?'Engine disabled':raid.shotsFired%2?'Engine ready':'Engine reloading')+' · '+raid.catapultHp+' HP';
  }
  $('raid-title').textContent = replayMode ? `Replay: ${raid.attacker} raids ${raid.defender}` : `Raiding ${raid.defender}`;
  if(raid.boss)$('raid-title').textContent=(replayMode?'Replay · ':'')+raid.boss[0]+' · '+(LABEL[raid.boss[1]]||raid.boss[1])+' +40%';
  else if(raid.formation&&raid.formation!=='standard')$('raid-title').textContent+=' · '+raid.formation;
  if(raid.keeper) $('raid-title').insertAdjacentHTML('afterbegin',crest(raid.keeper));
  const wind = raid.wind;
  $('raid-wind').textContent = Math.abs(wind) < 0.3 ? 'No wind' : `Wind ${wind > 0 ? '→' : '←'} ${Math.abs(wind).toFixed(1)}`;
  const left = raid.shotsTotal - raid.shotsFired;
  // The five shots in order, as little icons: spent ones faded, the loaded one lit up, with what it is good for.
  const ICON = { boulder: '●', firepot: '✹', bolt: '➶' };
  const strip = (raid.order || []).map((a, i) => `<i class="ammo ${a}${i < raid.shotsFired ? ' spent' : i === raid.shotsFired && raid.status === 'live' ? ' next' : ''}" title="${raid.ammo[a].label}">${ICON[a] || '●'}</i>`).join('');
  // The last shot is the orichalcum bolt, if you have the orichalcum and want to spend it. Otherwise a boulder.
  const boltNext = raid.status === 'live' && raid.nextAmmo === 'bolt';
  if (boltNext && (raid.ore || 0) < (raid.boltOre || 1)) plainBolt = true;
  const loaded = boltNext && plainBolt ? 'boulder' : raid.nextAmmo;
  $('raid-ammo').innerHTML = `<span class="ammo-strip">${strip}</span> ` + (raid.status === 'live' && raid.nextAmmo
    ? `<b>${raid.ammo[loaded].label}</b>: ${raid.ammo[loaded].note}` +
      (boltNext ? ((raid.ore || 0) >= (raid.boltOre || 1)
        ? ` <button id="bolt-toggle" class="link" type="button">${plainBolt ? `Use the bolt instead (${raid.boltOre || 1} orichalcum, you have ${raid.ore})` : `Costs ${raid.boltOre || 1} orichalcum (you have ${raid.ore}). Use a boulder instead`}</button>`
        : ' <small>(no orichalcum for the bolt)</small>') : '')
    : raid.status === 'live' ? `${left} shots left` : raid.catapultHp <= 0 ? 'Your catapult was wrecked by their towers.' : left > 0 ? 'You pulled back with what you had taken.' : 'All shots fired.');
  if ($('bolt-toggle')) $('bolt-toggle').onclick = () => { plainBolt = !plainBolt; renderHud(); };
  // Retreating keeps the loot; a wrecked catapult loses it all. Say how close that is.
  $('raid-retreat').textContent = raid.catapultHp <= 5 ? 'Retreat and take the loot (your catapult is nearly wrecked)' : 'Retreat and take the loot';
  $('raid-retreat').classList.toggle('hidden', replayMode || raid.status !== 'live');
  $('raid-controls').classList.toggle('hidden', replayMode || raid.status !== 'live');
  $('raid-close').classList.toggle('hidden', !replayMode && raid.status === 'live');
  if (raid.status === 'done' && raid.result && !replayMode) {
    const r = raid.result;
    const loot = Object.entries(r.loot).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k === 'ore' ? 'orichalcum' : k}`).join(', ') || 'nothing';
    $('raid-msg').textContent = r.wrecked ? `Raid over. ${r.buildingsLost} buildings down, but your catapult was wrecked: your raiders ran home with nothing.`
      : `Raid over. ${r.buildingsLost} buildings down${r.bannerDown ? ', banner toppled' : ''}. Loot: ${loot}.` +
      (r.secret ? ` In the inner room: a sealed text, "${r.secret.title}". It is in your Codex under Fragments.` : '');
    showResult(r);
  } else $('raid-result').classList.add('hidden');
}

// The end of a raid, as a card: how it went, what you carried off.
function showResult(r) {
  const el = $('raid-result');
  play(r.wrecked ? 'fail' : r.bannerDown ? 'success' : Object.values(r.loot || {}).some((n) => n > 0) ? 'loot' : 'fail');
  const grade = r.wrecked ? ['Catapult wrecked', 'bad'] : r.bannerDown ? ['Banner toppled!', 'win'] : r.buildingsLost >= 6 ? ['A heavy blow', 'good'] : r.buildingsLost >= 1 ? ['Some damage', 'ok'] : ['They held', 'bad'];
  const RES = { stone: 'Stone', timber: 'Timber', food: 'Food', ore: 'Orichalcum' };
  const items = Object.entries(r.loot).filter(([, n]) => n > 0).map(([k, n]) => `<span class="loot"><b>+${n}</b> ${RES[k] || k}</span>`).join('') || '<span class="loot">nothing</span>';
  el.innerHTML = `<div class="grade ${grade[1]}">${grade[0]}</div>` +
    `<p>${r.buildingsLost} ${r.buildingsLost === 1 ? 'building' : 'buildings'} down${r.catapultHp <= 0 ? ' before their defenders wrecked your catapult' : ''}.</p>` +
    (r.wrecked ? '<p class="tip">Your raiders ran home with nothing, and the catapult has to be rebuilt: 30 timber more on your next raid. Retreat while it still stands and you keep what you took.</p>' : `<div class="loots">${items}</div>`) +
    (r.secret ? `<p class="secret">In the inner room you found a sealed text: <b>${r.secret.title}</b>. Read it in the Codex, under Fragments.</p>` : '') +
    (r.bannerDown || r.wrecked ? '' : `<p class="tip">${r.buildingsLost ? 'Tip: their banner stands at the back. A higher angle drops stones behind the walls.'
      : 'Tip: watch the cross where each stone lands and the note under it ("short", "over"), then nudge the power a few points at a time.'}</p>`) +
    `<button id="raid-done">Back to the island</button>` +
    '<button id="raid-next" class="secondary">Find another stronghold</button>';
  el.classList.remove('hidden');
  $('raid-done').onclick = close;
  $('raid-next').onclick = () => { close(); window.dispatchEvent(new CustomEvent('megalith:raid-next')); };
}

// ---------- disasters ----------
// The bar along the top while a disaster plays: what it is, how strong, and which way it comes.
function renderStrikeHud() {
  const d = raid.strike;
  $('raid').classList.remove('siege');
  $('raid-warning').hidden=true;
  $('arc').hidden=true;
  $('raid-title').textContent = d.rehearsal ? `Rehearsal: ${d.label}` : `${d.label}, as it struck`;
  const from = raid.event.kind === 'surge' ? ` from the ${raid.event.side === 'right' ? 'east' : 'west'}` : '';
  $('raid-wind').textContent = `${d.words[0].toUpperCase()}${d.words.slice(1)}${from}`;
  $('raid-ammo').innerHTML = '';
  $('raid-retreat').classList.add('hidden');
  $('raid-controls').classList.add('hidden');
  $('raid-close').classList.remove('hidden');
  $('raid-close').textContent = d.lesson ? 'End practice' : d.demo ? 'Skip to the lesson' : d.rehearsal ? 'Back to my settlement' : 'Continue';
}

const LABEL = { seawall: 'sea wall', wall_stone: 'stone wall', wall_timber: 'timber wall', home: 'home', granary: 'granary', workshop: 'workshop',
  tower: 'tower', temple: 'temple', observatory: 'observatory', ruin: 'ruin', shelter: 'shelter', vault: 'seed vault' };
function countList(kinds) {
  const n = {};
  for (const k of kinds) n[k] = (n[k] || 0) + 1;
  return Object.entries(n).map(([k, c]) => { const l = LABEL[k] || k; return c === 1 ? `a ${l}` : `${c} ${l.endsWith('y') ? `${l.slice(0, -1)}ies` : `${l}s`}`; });
}

// When it is over, a card: what fell, and what to do about it.
function showStrikeResult() {
  const d = raid.strike, el = $('raid-result');
  const lost = d.lostKinds.filter((k) => k !== 'banner');
  const wet = raid.event.kind === 'surge' && d.flooded > 0.25;
  const grade = !lost.length ? (wet ? ['Flooded, but standing', 'ok'] : ['It held', 'win']) : lost.length <= 2 ? ['Some damage', 'ok'] : ['A heavy blow', 'bad'];
  play(lost.length ? 'fail' : 'success');
  const list = countList(lost);
  const said = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0];
  const fell = lost.length ? `${said[0].toUpperCase()}${said.slice(1)} fell.` : 'Nothing fell.';
  const water = raid.event.kind === 'surge' ? (d.flooded > 0 ? ` The water got into ${Math.round(d.flooded * 100)}% of your plot${d.rehearsal ? ', and would spoil food in your stores' : ''}.` : ' Not a drop got past your wall.') : '';
  const took = d.result && d.result.took ? Object.entries(d.result.took).map(([k, n]) => `${n} ${k === 'ore' ? 'orichalcum' : k}`).join(', ') : '';
  el.innerHTML = `<div class="grade ${grade[1]}">${grade[0]}</div>` +
    `<p>${fell}${water}${took ? ` It took ${took} from your stores.` : ''}</p>` +
    (d.rehearsal ? '<p class="tip">This was a rehearsal: nothing has changed. If it struck today, this is what would happen.</p>' : '') +
    (lost.length && d.defence ? `<p class="tip">${d.defence}</p>` : '') +
    `<button id="raid-done">${d.retry ? 'Try a sea wall' : d.lesson ? 'Return to Ena' : d.demo ? 'Finish First Dawn' : d.rehearsal ? 'Change my settlement' : 'Continue'}</button>` +
    `<button id="raid-again" class="secondary">Watch again</button>`;
  el.classList.remove('hidden');
  $('raid-done').onclick = () => { const r = d.rehearsal && !d.lesson; close(); if (r) window.dispatchEvent(new CustomEvent('megalith:open-plot')); };
  $('raid-again').onclick = () => { el.classList.add('hidden'); playStrike(d, raid.icons); };
}

// Play a disaster against a settlement: a rehearsal (from /api/rehearse) or one that struck (from /api/strike/:id).
export async function playStrike(d, icons) {
  if(d.history){
    await floodFilm(d,calm);
    onDone?.();
    return;
  }
  view = window.innerHeight > window.innerWidth * 1.2 ? STRIKE_VIEW_TALL : STRIKE_VIEW;
  water = null; groundOff = [0, 0]; stones = new Map();
  show({ mode: 'strike', strike: d, event: d.event, level: d.level, icons, plotW: 12, status: 'done', catapult: { x: -16, y: 1.6 }, destroyed: [], poses: {} }, true);
  $('raid-msg').textContent = d.rehearsal ? 'Watching what would happen if it struck today…' : '';
  renderStrikeHud();
  busy = true;
  const active = raid;
  await playRecord(d.record);
  if (raid !== active) return;
  water = null; groundOff = [0, 0]; stones = new Map(); draw();
  busy = false;
  $('raid-msg').textContent = '';
  showStrikeResult();
}

// ---------- playing back what the server worked out ----------
function setPoses(p) {
  poses = new Map(Object.entries(p || {}).map(([k, v]) => [Number(k), v]));
}

// Move debris, embers and smoke along, and keep animating until they settle.
function stepParts(dt) {
  if(flash&&(flash.age+=dt*2.7)>=1)flash=null;
  for (const q of parts) {
    if(q.masonry&&water&&water[0]>q.y){
      const direction=raid.event.side==='right'?-1:1;
      q.vx+=(direction*2.7-q.vx)*dt*3;
      q.vy+=dt*6;
    }
    q.x += q.vx * dt; q.y += q.vy * dt;
    if (q.grav) { q.vy -= GRAV * dt; if (q.y < q.size) { q.y = q.size; q.vy *= -(q.bounce??.3); q.vx *= 0.6; } }
    q.life -= dt * (q.grav ? 0.5 : 1.1);
  }
  parts = parts.filter((q) => q.life > 0);
  shake *= 0.82; if (shake < 0.3) shake = 0;
}
function settleFx() {
  if (fxTimer) return;
  fxTimer = setInterval(() => {
    stepParts(0.033); draw();
    if (!parts.length && !shake) { clearInterval(fxTimer); fxTimer = null; }
  }, 33);
}

function playRecord(rec) {
  const active = raid;
  return new Promise((resolve) => {
    const events = rec.events.slice();
    camera.pan=null;trail=[];flash=null;
    camera.follow=!isStrike()&&!calm&&events.some(e=>e[1]==='destroy'||e[1]==='crack');
    let i = 0;
    landAt = null;lastContact=null;
    const tick = () => {
      if (raid !== active) return resolve();
      if (i >= rec.frames.length) {
        // Mark where it first came down (older recordings without that: where it stopped).
        if (landAt) lastLand = landAt; else if (proj) lastLand = [proj[0], proj[1]];
        trail=[];proj = null; burning = new Set();
        settleFx();
        if(!isStrike()&&!replayMode){
          $('raid-fire').textContent='Reloading';
          $('raid-msg').textContent=rec.engine||rec.towersFiring?'Incoming fire':'No return fire';
        }
        // hold on the wreckage a moment, ease back out, then the towers answer
        return new Promise((r) => setTimeout(r, 900)).then(() => { if (active !== raid) return; camera.target = 1; draw(); return new Promise((r) => setTimeout(r, 450)); })
          .then(() => raid === active && towersFire(rec)).then(resolve);
      }
      const [step, changes, burn, extra] = rec.frames[i++];
      if (extra) {
        if (extra.w) { const was = water; water = extra.w; if (!was && water[0] > 0) play('splash'); }
        if (extra.g) { groundOff = extra.g; shake = calm ? 0 : Math.max(shake, Math.hypot(...extra.g) * 40); }
        if (extra.s) for (const k of [...stones.keys()]) if (!extra.s.includes(k)) { const p = stones.get(k); stones.delete(k); const M = metrics(); raidFx.emit('embers', M.sx(p[0]), M.sy(p[1]), 14, M.scale / 22); play('burn'); }
      }
      for (const ch of changes) {
        if (typeof ch[0] === 'string' && ch[0][0] === 's') { stones.set(ch[0], [ch[1], ch[2], ch[3]]); continue; }
        if (ch[0] === 'p') { proj = [ch[1], ch[2], ch[3]]; if (camera.follow && proj[0] > raid.catapult.x + 4) { const cv = canvas(); camera.target = focusZoom(cv.clientWidth, cv.clientHeight); } }
        else poses.set(ch[0], [ch[1], ch[2], ch[3]]);
      }
      if(!isStrike()&&!calm)trail=trailPoint(trail,landAt?null:proj);
      const newFire = burn.some((b) => !burning.has(b));
      burning = new Set(burn);
      if (newFire) play('burn');
      while (events.length && events[0][0] <= step) {
        const [, type, id, lvl] = events.shift();
        if (type === 'land') {
          landAt = [id, lvl];
          lastContact=rec.impact?.id;
          const struck=raid.level.cells.find(b=>b.id===lastContact);
          if(!isStrike())$('raid-msg').textContent=(struck?'Hit · '+(LABEL[struck.kind]||struck.kind):'Ground contact')+
            (rec.impact?' · '+rec.impact.speed+' m/s':'');
          if(!isStrike()&&!calm){
            flash={x:id,y:lvl,age:0,wood:WOODEN.has(struck?.kind)};
            trail=[];
          }
          if(struck&&!calm){
            const m=metrics();
            raidFx.emit(WOODEN.has(struck.kind)?'dust':'sparks',m.sx(id),m.sy(lvl),14,m.scale/22);
          }
          if(raid.rules===2 && raid.currentAmmo==='firepot'){
            proj=null;
            const m=metrics();raidFx.emit('embers',m.sx(id),m.sy(lvl),25,m.scale/22);
          }
          continue;
        } // where the shot first came down
        if (type === 'crack') { // a hit that didn't bring it down: it cracks, and chips fly
          wear.set(id, lvl);
          const p = poses.get(id), kind = raid.level.cells.find((c) => c.id === id)?.kind;
          if (p) for (let k = 0; k < 4; k++) parts.push({ x: p[0] + (Math.random() - 0.5) * 0.5, y: p[1] + 0.2, vx: (Math.random() - 0.5) * 4, vy: 1 + Math.random() * 3, life: 0.9, size: 0.09, color: COLORS[kind] || '#8c857a', grav: 1 });
          play('hit');
          continue;
        }
        if(!isStrike()&&!calm)camera.target=focusZoom(canvas().clientWidth,canvas().clientHeight);
        gone.add(id); play('crumble');
        if(!replayMode && !isStrike()){
          const kind=raid.level.cells.find(b=>b.id===id)?.kind;
          $('raid-msg').textContent=(LABEL[kind]||kind)+' destroyed';
        }
        const fracture=rec.breaks?.[id];
        if(fracture)poses.set(id,[fracture[0],fracture[1],0]);
        const p = fracture||poses.get(id);
        if (p) {
          puffs.push({ x: p[0], y: p[1], life: 1 });
          const kind = raid.level.cells.find((c) => c.id === id)?.kind;
          const col = COLORS[kind] || '#8c857a';
          for (let k = 0; k < 12; k++) {
            if(fracture&&kind!=='banner'){
              const dx=(k%4-1.5)/4,dy=(1-Math.floor(k/4))/3;
              const light=WOODEN.has(kind),spin=Math.max(-5,Math.min(5,p[4]));
              parts.push({x:p[0]+dx,y:p[1]+dy,vx:p[2]-dy*spin+dx*(light?8:5),
                vy:p[3]+dx*spin+2.4+dy*5,life:1,size:.15,color:col,grav:1,
                masonry:kind,index:k,spin:spin*.25+dx*2,bounce:light?.38:.19});
              continue;
            }
            parts.push({ x: p[0] + (Math.random() - 0.5) * 0.6, y: p[1] + (Math.random() - 0.5) * 0.6,
              vx: (Math.random() - 0.5) * 7, vy: 2 + Math.random() * 6, life: 1, size: 0.12 + Math.random() * 0.16, color: col, grav: 1,
              ...(kind !== 'banner' ? { masonry:kind,index:k,size:.145+Math.random()*.06,spin:Math.random()*2-1 } : {}) });
          }
          for (let k = 0; k < 6; k++) {
            parts.push({ x: p[0], y: p[1], vx: (Math.random() - 0.5) * 2, vy: 0.5 + Math.random(), life: 1, size: 0.5 + Math.random() * 0.4, color: 'dust', grav: 0 });
          }
          shake = calm ? 0 : Math.min(14, shake + 7);
          const M = metrics(), X = M.sx(p[0]), Y = M.sy(p[1]);
          raidFx.emit('dust', X, Y, 6, M.scale / 22);
          if (kind === 'banner') { raidFx.emit('sparks', X, Y, 40, M.scale / 22); raidFx.emit('gold', X, Y - 10, 24, M.scale / 18); }
        }
        if (navigator.vibrate) navigator.vibrate(15);
      }
      puffs = puffs.map((pf) => ({ ...pf, life: pf.life - 0.06 })).filter((pf) => pf.life > 0);
      if (proj) {
        const fire = raid.currentAmmo === 'firepot';
        parts.push({ x: proj[0], y: proj[1], vx: 0, vy: 0.3, life: 0.7, size: fire ? 0.22 : 0.28, color: fire ? 'ember' : 'smoke', grav: 0 });
      }
      for (const id of burning) {
        const p = poses.get(id);
        if (p && Math.random() < 0.7) parts.push({ x: p[0] + (Math.random() - 0.5) * 0.8, y: p[1] + 0.3, vx: (Math.random() - 0.5) * 0.6, vy: 1.5 + Math.random() * 1.5, life: 0.8, size: 0.1, color: 'ember', grav: 0 });
      }
      stepParts(0.05);
      draw();
      const slow=camera.follow && !calm && rec.events.some(e=>e[1]==='land' && Math.abs(step-e[0])<11);
      setTimeout(tick, slow?95:50);
    };
    tick();
  });
}

function towersFire(rec) {
  if (!rec.towersFiring && !rec.engine) return Promise.resolve();
  const towers = raid.level.cells.filter(c=>c.kind==='tower'&&!gone.has(c.id)&&(!rec.battery||rec.battery.includes(c.id)));
  arrows = towers.map((t) => {
    const p = poses.get(t.id) || [t.bx + 0.5, t.by + 0.5];
    return { x0: p[0], y0: p[1] + 0.6, x1: raid.catapult.x, y1: 1, t: 0 };
  });
  // The war engine's stone: a high lob from behind the walls, landing on your catapult or in the dirt nearby.
  const miss = rec.engine === 'miss' ? ((rec.shot.angle * 1000) % 2 > 1 ? 3.5 : -3) : 0;
  engineStone = rec.engine ? { x0: fortressX(), y0: 2.5, x1: raid.catapult.x + miss, t: 0, hit: rec.engine === 'hit' } : null;
  const active=raid;
  const before = raid.catapultHp;
  if (arrows.length) play('arrow');
  if (engineStone) setTimeout(() => play('fire'), 120);
  return new Promise((resolve) => {
    const step = () => {
      if(raid!==active)return resolve();
      arrows.forEach((a) => { a.t += 0.06; });
      if (engineStone) engineStone.t += 0.025;
      draw();
      if ((arrows.length && arrows[0].t < 1) || (engineStone && engineStone.t < 1)) return requestAnimationFrame(step);
      if (engineStone) {
        const x = engineStone.x1;
        for (let k = 0; k < 14; k++) parts.push({ x: x + (Math.random() - 0.5) * 0.8, y: 0.3, vx: (Math.random() - 0.5) * 6, vy: 2 + Math.random() * 5,
          life: 1, size: 0.12 + Math.random() * 0.14, color: engineStone.hit ? '#8a5a30' : '#6a5641', grav: 1 });
        if (engineStone.hit) { shake = calm ? 0 : Math.min(14, shake + 9); play('hit'); } else play('knock');
        settleFx();
      }
      const lost = before - rec.catapultHp;
      $('raid-msg').textContent = rec.engine === 'hit'
        ? `Their war engine hit your catapult! ${towers.length ? `Arrows from ${towers.length} ${towers.length === 1 ? 'tower' : 'towers'} too. ` : ''}−${lost}`
        : rec.engine === 'miss' ? `Their war engine missed.${towers.length ? ` Arrows from ${towers.length} ${towers.length === 1 ? 'tower' : 'towers'}: −${lost}.` : ''}`
        : towers.length ? `Arrows from ${towers.length} ${towers.length === 1 ? 'tower' : 'towers'}: −${lost}. No engine shot.` : '';
      arrows = []; engineStone = null;
      raid.catapultHp = rec.catapultHp;
      draw();
      resolve();
    };
    step();
  });
}

// ---------- actions ----------
function show(r, replay) {
  if (r.mode !== 'strike') view = RAID_VIEW;
  raid = r;
  if(r.mode!=='strike' && !replay && !r.shotsFired){
    setting.deg=42;
    setting.power=Math.round(44-r.wind*2.7);
  }
  raid.icons = raid.icons || {};
  replayMode = replay;
  gone = new Set(replay ? [] : r.destroyed);
  plainBolt = false;
  wear = new Map(replay ? [] : Object.entries(r.wear || {}).map(([k, v]) => [Number(k), v]));
  setPoses(replay ? {} : r.poses);
  trail=[];flash=null;camera.pan=null;
  burning = new Set(); proj = null; puffs = []; arrows = []; aim = null; parts = []; shake = 0; lastShot = null; lastLand = null; lastContact=null; engineStone = null; camera.follow=false; camera.z = 1; camera.target = 1; showSetting();
  $('raid').classList.remove('hidden'); setTrack('raid');
  const portrait = window.innerHeight > window.innerWidth;
  if (r.mode === 'strike') { $('raid-result').classList.add('hidden'); requestAnimationFrame(draw); return; }
  $('raid-msg').textContent = replay ? '' : `Tap a building with Guide on, or set angle and power. Press Fire.${portrait ? ' Turn your phone sideways for a bigger view.' : ' Keys: ↑↓ angle, ←→ power, Space fires.'}`;
  renderHud();
  // A fresh raid opens close on their stronghold, then pulls back to your catapult.
  if (!replay && !r.shotsFired && !calm && window.innerWidth > window.innerHeight) { // (an upright phone has its close-up window instead)
    camera.z = camera.target = focusZoom(window.innerWidth, window.innerHeight);
    setTimeout(() => { if (raid === r) { camera.target = 1; draw(); } }, 1500);
  }
  requestAnimationFrame(draw);
  if (!replay) firstRaidTips();
}

// The first time you storm anything, a short card says how it works. Once only.
function firstRaidTips() {
  let seen = false; try { seen = localStorage.getItem('megalithRaidTips') === '1'; } catch {}
  if (seen) return;
  let el = $('raid-tips');
  if (!el) {
    el = document.createElement('div'); el.id = 'raid-tips'; el.className = 'raid-tips';
    el.innerHTML = '<b>How a raid works</b><ol>' +
      '<li><b>Aim:</b> Tap a building to aim with Guide on. ▲▼ change angle, − + change power. The dotted guide estimates first contact. A cross marks your last landing.</li>' +
      '<li><b>Check the ammo order.</b> boulders smash timber, fire pots burn wooden buildings, the bolt pierces stone.</li>' +
      '<li><b>Fire.</b> You have 5 shots. In keeper raids, break red-marked towers to cancel their arrows. The engine fires every second shot while the banner stands.</li>' +
      '<li><b>Topple the banner</b> for the biggest haul, or retreat any time and keep what you knocked down.</li></ol>' +
      '<button type="button">Got it</button>';
    $('raid').appendChild(el);
    el.querySelector('button').onclick = () => { el.remove(); try { localStorage.setItem('megalithRaidTips', '1'); } catch {} };
  }
}

export async function open(raidId, icons) {
  const r = await api(`/api/raid/${raidId}`);
  r.icons = icons;
  show(r, false);
}

export async function startRaid(targetId, icons) {
  const r = await api('/api/raid/start', { target: targetId });
  r.icons = icons;
  show(r, false);
  return r;
}

export async function replay(raidId, icons) {
  const r = await api(`/api/raid/${raidId}?replay=1`);
  r.icons = icons;
  show({ ...r, catapultHp: r.catapultMaxHp }, true);
  busy = true;
  const session=raid;
  for (const rec of r.records) {
    if(raid!==session)return;
    raid.currentAmmo = rec.shot.ammo;
    await playRecord(rec);
  }
  if(raid!==session)return;
  busy = false;
  $('raid-msg').textContent = 'End of replay.';
}

async function fire() {
  const shot = aimShot();
  if (!shot) return draw();
  lastShot = shot;
  busy = true;
  $('raid-fire').disabled=true;
  $('raid-retreat').disabled=true;
  $('raid-fire').textContent='Firing…';
  $('raid-msg').textContent='Shot away';
  try {
    const plain = raid.nextAmmo === 'bolt' && plainBolt;
    raid.currentAmmo = plain ? 'boulder' : raid.nextAmmo;
    play('fire');
    if(['bolt','firepot'].includes(raid.currentAmmo))play(raid.currentAmmo+'-shot');
    kickAt = performance.now(); shake = calm ? 0 : Math.max(shake, 3);
    for (let k = 0; k < 8; k++) parts.push({ x: raid.catapult.x + (Math.random() - 0.5) * 1.6, y: 0.15, vx: (Math.random() - 0.5) * 2.5, vy: 0.3 + Math.random() * 0.8, life: 1, size: 0.35 + Math.random() * 0.3, color: 'dust', grav: 0 });
    settleFx();
    const session=raid;
    const r = await api('/api/raid/shoot', { id: raid.id, angle: shot.angle, power: shot.power, plain });
    if(raid!==session)return;
    const before = gone.size,activeHp=raid.catapultHp;
    await playRecord(r.shot);
    if(raid!==session)return;
    if (r.destroyed.length > before) play('hit'); else play('knock');
    const broken=r.destroyed.length-before;
    const hit=raid.level.cells.find(b=>b.id===lastContact);
    const hp=r.integrity?.[lastContact];
    const report=hit?'Hit '+(LABEL[hit.kind]||hit.kind)+(hp===null?' · protected':hp!=null?' · '+hp+'% intact':''):
      landingNote().trim();
    const lost=activeHp-r.catapultHp;
    $('raid-msg').textContent=[report,broken?broken+' destroyed':'',lost?'Catapult −'+lost+' HP':
      r.shot.engine==='miss'?'Engine missed':'No return fire'].filter(Boolean).join(' · ');
    showSetting();
    const icons = raid.icons;
    raid = { ...r, icons };
    gone = new Set(r.destroyed); setPoses(r.poses);
    renderHud(); draw();
  } catch (e) { $('raid-msg').textContent = e.message; }
  busy = false;
  $('raid-fire').disabled=false;
  $('raid-retreat').disabled=false;
  $('raid-fire').textContent='Fire';
  if (raid && raid.status === 'live' && $('raid-msg').textContent.startsWith('Reloading')) $('raid-msg').textContent = 'Loaded. Set your aim and Fire.';
}

async function retreat() {
  if (busy) return;
  busy = true;
  try {
    const r = await api('/api/raid/finish', { id: raid.id });
    raid = { ...r, icons: raid.icons };
    renderHud();
  } catch (e) { $('raid-msg').textContent = e.message; }
  busy = false;
}

function close() {
  busy = false;
  setTrack('island');
  view = RAID_VIEW; water = null; groundOff = [0, 0]; stones = new Map();
  $('raid').classList.add('hidden');
  $('raid-result').classList.add('hidden');
  raid = null;
  onDone && onDone();
}

let guide=true;
try{guide=localStorage.getItem('arc')!=='off';}catch{}
const arcLabel=()=>$('arc').textContent=guide?'Guide on':'Guide off';
arcLabel();
$('arc').onclick=()=>{guide=!guide;arcLabel();try{localStorage.setItem('arc',guide?'on':'off');}catch{}draw();};
function person(g,x,y,h,t,run){
 g.save();g.translate(x,y);g.scale(h/24,h/24);g.lineCap='round';
 const a=Math.sin(t)* (run?5:1);
 for(const i of [-1,1]){
   g.strokeStyle='#392723';g.lineWidth=2.4;g.beginPath();g.moveTo(i,-8);g.lineTo(i*2+a*i,-4);g.lineTo(i*2-a*i,0);g.stroke();
 }
 g.fillStyle=run?'#ac4936':'#25585e';g.fill(new Path2D('M-3 -16H3L5 -6H-5Z'));
 g.fillStyle='#ffd585';g.fillRect(-4,-10,8,1);
 g.fillStyle='#c78e64';g.beginPath();g.arc(0,-19,3.3,0,7);g.fill();
 g.fillStyle='#562f24';g.fillRect(-4,-23,8,3);
 g.fillStyle='#b98043';g.beginPath();g.arc(0,-21,4,Math.PI,2*Math.PI);g.fill();
 g.fillStyle='#ffcf76';g.fillRect(-5,-22,10,1.6);g.fillRect(-4,-21,2,4);
 g.fillStyle='#291f21';g.fillRect(1,-20,1,1);
 g.fillStyle='#e2b062';g.fill(new Path2D('M-3 -16L3 -10H1L-4 -15Z'));
 g.strokeStyle='#edb279';g.lineWidth=2;g.beginPath();g.moveTo(0,-15);g.lineTo(4,-11+a);g.lineTo(7,-14+3*Math.cos(t));g.stroke();g.restore();
}

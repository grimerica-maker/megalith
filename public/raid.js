// Catapult raid screen: aim, fire, and watch the server's physics play out.
// Also plays replays of raids on your own settlement.
import { drawCatapult, CATAPULT_ART_WIDTH } from './catapult.js';
import { play } from './sound.js';

const COLORS = {
  wall_stone: '#a59a8a', tower: '#9b9184', temple: '#b8ad9c', observatory: '#a8a090',
  wall_timber: '#a06a35', workshop: '#9a6534', granary: '#b07a3e', home: '#c46a3c',
  shelter: '#d9b24c', vault: '#d9b24c', banner: '#d9b24c', ruin: '#6e665e',
};
const GRAV = 10;
const IMG = {};
for (const k of Object.keys(COLORS)) {
  const img = new Image();
  img.onload = () => { IMG[k] = img; };
  img.src = `/assets/${k}.png`;
}
const view = { x0: -19.5, x1: 13.5 }; // world metres shown across the screen

let api, onDone;
let raid = null;          // the raid as the server last described it
let poses = new Map();    // id -> [x, y, angle]
let gone = new Set();
let burning = new Set();
let proj = null;          // [x, y, angle] of the shot in flight
let puffs = [];           // little clouds where buildings fell
let parts = [];           // debris, embers and trail smoke: {x, y, vx, vy, life, size, color, grav}
let shake = 0;            // screen shake, in pixels, dying away
let lastShot = null;      // the previous throw, shown faintly so you can correct your aim
let fxTimer = null;
let arrows = [];          // tower shots flying back at the catapult
let aim = null;           // { sx, sy, x, y } while dragging
let busy = false;
let replayMode = false;

const $ = (id) => document.getElementById(id);
const canvas = () => $('raid-canvas');

export function setup(apiFn, done) {
  api = apiFn; onDone = done;
  const c = canvas();
  c.addEventListener('pointerdown', (e) => {
    if (busy && !replayMode && raid && raid.status === 'live') { $('raid-msg').textContent = 'Reloading… wait for the dust to settle.'; return; }
    if (busy || replayMode || !raid || raid.status !== 'live') return;
    c.setPointerCapture(e.pointerId);
    aim = { sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY };
    draw();
  });
  c.addEventListener('pointermove', (e) => { if (aim) { aim.x = e.clientX; aim.y = e.clientY; draw(); } });
  c.addEventListener('pointerup', () => { if (aim) fire(); });
  c.addEventListener('pointercancel', () => { aim = null; draw(); });
  $('raid-retreat').onclick = retreat;
  $('raid-close').onclick = close;
  window.addEventListener('resize', () => { if (raid) draw(); });
}

// ---------- screen geometry ----------
// The camera: wide while you aim; as a shot nears the settlement it leans in on the impact, then eases back out.
const camera = { z: 1, target: 1 };
function focusZoom(w, h) { return h > w ? 2.1 : 1.45; } // portrait screens gain the most
function fortressX() {
  const xs = raid ? raid.level.cells.map((c) => c.bx + 0.5) : [6];
  return (Math.min(...xs) + Math.max(...xs)) / 2;
}
function metrics() {
  const c = canvas();
  const w = c.clientWidth, h = c.clientHeight;
  // Fit the catapult and the settlement across the screen, with room above for high shots.
  const base = Math.min(w / (view.x1 - view.x0), (h - 150) / 11);
  const zMax = focusZoom(w, h);
  const k = Math.max(0, Math.min(1, (camera.z - 1) / (zMax - 1)));
  const scale = base * camera.z;
  const groundBase = h > w * 1.2 ? Math.min(h - 150, h * 0.66) : Math.min(h - 140, h / 2 + base * 5);
  const groundY = groundBase + k * (h * 0.12);
  const x0 = view.x0 + k * ((fortressX() - (w / scale) / 2) - view.x0);
  return { w, h, scale, groundY, sx: (x) => (x - x0) * scale, sy: (y) => groundY - y * scale };
}
function stepCamera() {
  const d = camera.target - camera.z;
  if (Math.abs(d) < 0.004) { camera.z = camera.target; return false; }
  camera.z += d * 0.14;
  return true;
}

function aimShot() {
  if (!aim) return null;
  const { scale } = metrics();
  const dx = (aim.sx - aim.x) / scale, dy = (aim.y - aim.sy) / scale; // pull back to throw forward
  const len = Math.hypot(dx, dy);
  const angle = Math.min(1.5, Math.max(0.05, Math.atan2(dy, dx)));
  const power = Math.min(1, Math.max(0.1, len / 6));
  return { angle, power };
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

function draw() {
  if (stepCamera()) requestAnimationFrame(draw);
  const c = canvas();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const { w, h, scale, groundY, sx, sy } = metrics();
  if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (shake) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

  const sky = g.createLinearGradient(0, 0, 0, groundY);
  sky.addColorStop(0, '#2a1010'); sky.addColorStop(0.6, '#5a2e22'); sky.addColorStop(1, '#8a5a3e');
  g.fillStyle = sky; g.fillRect(-20, -20, w + 40, groundY + 20);
  // The Dragon, low over the far hills.
  const kx = w * 0.84, ky = h * 0.13;
  const glow = g.createRadialGradient(kx, ky, 2, kx, ky, h * 0.35);
  glow.addColorStop(0, 'rgba(255,120,70,.55)'); glow.addColorStop(1, 'rgba(255,80,40,0)');
  g.fillStyle = glow; g.fillRect(0, 0, w, groundY);
  g.strokeStyle = 'rgba(255,190,140,.7)'; g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(kx, ky); g.lineTo(kx + 40, ky - 16); g.stroke();
  g.fillStyle = '#ffe0bc'; g.beginPath(); g.arc(kx, ky, 4, 0, Math.PI * 2); g.fill();
  // Far hills, two layers.
  for (const [col, base, amp, f] of [['#3e2a22', 0.72, 0.1, 0.011], ['#4a3428', 0.84, 0.06, 0.019]]) {
    g.fillStyle = col; g.beginPath(); g.moveTo(-20, groundY);
    for (let x = -20; x <= w + 20; x += 8) g.lineTo(x, groundY * base - Math.sin(x * f) * groundY * amp - Math.sin(x * f * 2.7) * groundY * amp * 0.4);
    g.lineTo(w + 20, groundY); g.fill();
  }
  drawGround(g, w, h, groundY);
  if (!raid) return;

  // The catapult: arm resting up and back, pulled low while you aim, thrown forward while a shot flies.
  const cx = sx(raid.catapult.x), cy = sy(0);
  const arm = aimShot();
  const armA = arm ? Math.PI + 0.1 + arm.power * 0.4 : proj ? Math.PI * 0.3 : Math.PI * 0.8;
  const px = Math.max(1, Math.round(scale * 3.2 / CATAPULT_ART_WIDTH));
  drawCatapult(g, cx, cy, px, armA, raid.catapultHp <= 4);
  // Catapult health
  const hpw = scale * 2.2;
  g.fillStyle = '#2a1e18'; g.fillRect(cx - hpw / 2, cy - scale * 3.9, hpw, 6);
  g.fillStyle = raid.catapultHp > 4 ? '#7fae5a' : '#c2553d';
  g.fillRect(cx - hpw / 2, cy - scale * 3.9, hpw * raid.catapultHp / raid.catapultMaxHp, 6);

  // Aiming line: where the shot will go (ignoring wind, which pushes it a little). Your last throw shows faintly.
  const arc = (shot, color, r, upTo) => {
    const speed = 9 + shot.power * 13;
    const vx = Math.cos(shot.angle) * speed, vy = Math.sin(shot.angle) * speed;
    g.fillStyle = color;
    for (let t = 0.1; t < upTo; t += 0.1) {
      const x = raid.catapult.x + vx * t, y = raid.catapult.y + vy * t - GRAV * t * t / 2;
      if (y < 0) break;
      g.beginPath(); g.arc(sx(x), sy(y), r, 0, Math.PI * 2); g.fill();
    }
  };
  if (lastShot && !proj) arc(lastShot, 'rgba(255,230,180,.28)', 1.6, 4);
  if (arm) {
    arc(arm, 'rgba(255,230,180,.85)', 2.2, 1.6);
    // power and angle, next to the catapult
    g.font = 'bold 13px Georgia, serif'; g.fillStyle = '#f3e6cf'; g.textAlign = 'left';
    g.fillText(`${Math.round(arm.power * 100)}% · ${Math.round(arm.angle * 180 / Math.PI)}°`, sx(raid.catapult.x) - 20, sy(raid.catapult.y) + scale * 1.6);
    if (lastShot) {
      const dp = Math.round((arm.power - lastShot.power) * 100), da = Math.round((arm.angle - lastShot.angle) * 180 / Math.PI);
      g.fillStyle = 'rgba(243,230,207,.6)'; g.font = '11px Georgia, serif';
      g.fillText(`last: ${dp >= 0 ? '+' : ''}${dp}% · ${da >= 0 ? '+' : ''}${da}°`, sx(raid.catapult.x) - 20, sy(raid.catapult.y) + scale * 1.6 + 14);
    }
  }

  // Buildings
  for (const cell of raid.level.cells) {
    if (gone.has(cell.id)) continue;
    const p = poses.get(cell.id) || [cell.bx + 0.5, cell.by + 0.5, 0];
    g.save();
    g.translate(sx(p[0]), sy(p[1]));
    g.rotate(-p[2]);
    const s = scale * 0.98;
    if (IMG[cell.kind]) {
      g.drawImage(IMG[cell.kind], -s / 2, -s / 2, s, s);
    } else if (cell.kind === 'banner') {
      g.fillStyle = '#6b4a2e'; g.fillRect(-s * 0.05, -s / 2, s * 0.1, s);
      g.fillStyle = '#d9b24c'; g.beginPath(); g.moveTo(0, -s / 2); g.lineTo(s * 0.45, -s * 0.32); g.lineTo(0, -s * 0.14); g.fill();
    } else {
      g.fillStyle = COLORS[cell.kind] || '#999';
      g.fillRect(-s / 2, -s / 2, s, s);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(-s / 2, s / 2 - s * 0.12, s, s * 0.12);
      g.fillStyle = '#1d1410'; g.font = `${Math.round(s * 0.55)}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(raid.icons[cell.kind] || '', 0, s * 0.03);
    }
    if (burning.has(cell.id)) {
      g.fillStyle = `rgba(255,${100 + Math.random() * 80},40,.55)`;
      g.beginPath(); g.ellipse(0, -s * 0.3, s * 0.45, s * 0.6, 0, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }

  // The shot in flight
  if (proj) {
    g.save(); g.translate(sx(proj[0]), sy(proj[1])); g.rotate(-proj[2]);
    const ammo = raid.currentAmmo;
    if (ammo === 'bolt') { g.fillStyle = '#e0bf5a'; g.fillRect(-scale * 0.4, -scale * 0.08, scale * 0.8, scale * 0.16); }
    else {
      g.fillStyle = ammo === 'firepot' ? '#d0603a' : '#6f665c';
      g.beginPath(); g.arc(0, 0, scale * (ammo === 'firepot' ? 0.3 : 0.4), 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  for (const q of parts) {
    const r = Math.max(1, scale * q.size);
    if (q.color === 'dust' || q.color === 'smoke') {
      g.fillStyle = q.color === 'dust' ? `rgba(200,180,150,${q.life * 0.5})` : `rgba(170,160,150,${q.life * 0.45})`;
      g.beginPath(); g.arc(sx(q.x), sy(q.y), r * (1.6 - q.life), 0, Math.PI * 2); g.fill();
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
  for (const a of arrows) {
    g.strokeStyle = '#f3e6cf'; g.lineWidth = 2;
    const x = a.x0 + (a.x1 - a.x0) * a.t, y = a.y0 + (a.y1 - a.y0) * a.t + Math.sin(a.t * Math.PI) * 3;
    g.beginPath(); g.moveTo(sx(x), sy(y)); g.lineTo(sx(x - 0.6), sy(y + 0.2)); g.stroke();
  }
  // On an upright phone the sky is mostly empty: use it for a close-up window on the stronghold while you aim.
  if (h > w * 1.2 && camera.z < 1.05 && raid) {
    const xs = raid.level.cells.map((cl) => cl.bx + 0.5), ys = raid.level.cells.map((cl) => cl.by + 1);
    const x0 = Math.min(...xs) - 1.2, x1 = Math.max(...xs) + 1.2, top = Math.max(...ys) + 1.5;
    const srcX = sx(x0), srcW = sx(x1) - sx(x0), srcY = sy(top), srcH = sy(-0.4) - sy(top);
    const dw = w - 24, dh = Math.min(h * 0.3, dw * srcH / srcW), dx = 12, dy = 54;
    g.save();
    g.fillStyle = 'rgba(15,9,7,.55)'; g.fillRect(dx - 3, dy - 3, dw + 6, dh + 6);
    g.imageSmoothingEnabled = false;
    g.drawImage(c, srcX * dpr, srcY * dpr, srcW * dpr, srcH * dpr, dx, dy, dw, dh);
    g.strokeStyle = 'rgba(217,178,76,.7)'; g.lineWidth = 1.5; g.strokeRect(dx - 1.5, dy - 1.5, dw + 3, dh + 3);
    g.fillStyle = 'rgba(243,230,207,.75)'; g.font = '11px Georgia, serif'; g.textAlign = 'left';
    g.fillText('The stronghold, up close', dx + 6, dy + dh - 6);
    g.restore();
  }
}

function renderHud() {
  if (!raid) return;
  $('raid-title').textContent = replayMode ? `Replay: ${raid.attacker} raids ${raid.defender}` : `Raiding ${raid.defender}`;
  const wind = raid.wind;
  $('raid-wind').textContent = Math.abs(wind) < 0.3 ? 'No wind' : `Wind ${wind > 0 ? '→' : '←'} ${Math.abs(wind).toFixed(1)}`;
  const left = raid.shotsTotal - raid.shotsFired;
  $('raid-ammo').textContent = raid.status === 'live' && raid.nextAmmo
    ? `Shot ${raid.shotsFired + 1} of ${raid.shotsTotal}: ${raid.ammo[raid.nextAmmo].label} (${raid.ammo[raid.nextAmmo].note})`
    : raid.status === 'live' ? `${left} shots left` : raid.catapultHp <= 0 ? 'Your catapult was wrecked by their towers.' : 'All shots fired.';
  $('raid-retreat').classList.toggle('hidden', replayMode || raid.status !== 'live');
  $('raid-close').classList.toggle('hidden', !replayMode && raid.status === 'live');
  if (raid.status === 'done' && raid.result && !replayMode) {
    const r = raid.result;
    const loot = Object.entries(r.loot).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k === 'ore' ? 'orichalcum' : k}`).join(', ') || 'nothing';
    $('raid-msg').textContent = `Raid over. ${r.buildingsLost} buildings down${r.bannerDown ? ', banner toppled' : ''}. Loot: ${loot}.` +
      (r.secret ? ` In the inner room: a sealed text, "${r.secret.title}". It is in your Codex under Fragments.` : '');
  }
}

// ---------- playing back what the server worked out ----------
function setPoses(p) {
  poses = new Map(Object.entries(p || {}).map(([k, v]) => [Number(k), v]));
}

// Move debris, embers and smoke along, and keep animating until they settle.
function stepParts(dt) {
  for (const q of parts) {
    q.x += q.vx * dt; q.y += q.vy * dt;
    if (q.grav) { q.vy -= GRAV * dt; if (q.y < q.size) { q.y = q.size; q.vy *= -0.3; q.vx *= 0.6; } }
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
  return new Promise((resolve) => {
    const events = rec.events.slice();
    let i = 0;
    const tick = () => {
      if (i >= rec.frames.length) {
        proj = null; burning = new Set();
        settleFx();
        // hold on the wreckage a moment, ease back out, then the towers answer
        return new Promise((r) => setTimeout(r, 900)).then(() => { camera.target = 1; draw(); return new Promise((r) => setTimeout(r, 450)); })
          .then(() => towersFire(rec)).then(resolve);
      }
      const [step, changes, burn] = rec.frames[i++];
      for (const ch of changes) {
        if (ch[0] === 'p') { proj = [ch[1], ch[2], ch[3]]; if (proj[0] > (raid.catapult.x + fortressX()) / 2) { const cv = canvas(); camera.target = focusZoom(cv.clientWidth, cv.clientHeight); } }
        else poses.set(ch[0], [ch[1], ch[2], ch[3]]);
      }
      burning = new Set(burn);
      while (events.length && events[0][0] <= step) {
        const [, , id] = events.shift();
        gone.add(id);
        const p = poses.get(id);
        if (p) {
          puffs.push({ x: p[0], y: p[1], life: 1 });
          const kind = raid.level.cells.find((c) => c.id === id)?.kind;
          const col = COLORS[kind] || '#8c857a';
          for (let k = 0; k < 12; k++) {
            parts.push({ x: p[0] + (Math.random() - 0.5) * 0.6, y: p[1] + (Math.random() - 0.5) * 0.6,
              vx: (Math.random() - 0.5) * 7, vy: 2 + Math.random() * 6, life: 1, size: 0.12 + Math.random() * 0.16, color: col, grav: 1 });
          }
          for (let k = 0; k < 6; k++) {
            parts.push({ x: p[0], y: p[1], vx: (Math.random() - 0.5) * 2, vy: 0.5 + Math.random(), life: 1, size: 0.5 + Math.random() * 0.4, color: 'dust', grav: 0 });
          }
          shake = Math.min(14, shake + 7);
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
      setTimeout(tick, 50);
    };
    tick();
  });
}

function towersFire(rec) {
  if (!rec.towersFiring) return Promise.resolve();
  const towers = raid.level.cells.filter((c) => c.kind === 'tower' && !gone.has(c.id));
  arrows = towers.map((t) => {
    const p = poses.get(t.id) || [t.bx + 0.5, t.by + 0.5];
    return { x0: p[0], y0: p[1] + 0.6, x1: raid.catapult.x, y1: 1, t: 0 };
  });
  return new Promise((resolve) => {
    const step = () => {
      arrows.forEach((a) => { a.t += 0.06; });
      draw();
      if (arrows.length && arrows[0].t < 1) return requestAnimationFrame(step);
      arrows = [];
      raid.catapultHp = rec.catapultHp;
      draw();
      resolve();
    };
    step();
  });
}

// ---------- actions ----------
function show(r, replay) {
  raid = r;
  raid.icons = raid.icons || {};
  replayMode = replay;
  gone = new Set(replay ? [] : r.destroyed);
  setPoses(replay ? {} : r.poses);
  burning = new Set(); proj = null; puffs = []; arrows = []; aim = null; parts = []; shake = 0; lastShot = null; camera.z = 1; camera.target = 1;
  $('raid').classList.remove('hidden');
  const portrait = window.innerHeight > window.innerWidth;
  $('raid-msg').textContent = replay ? '' : `Drag back from anywhere and let go to fire.${portrait ? ' Turn your phone sideways for a bigger view.' : ''}`;
  renderHud();
  requestAnimationFrame(draw);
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
  for (const rec of r.records) {
    raid.currentAmmo = rec.shot.ammo;
    await playRecord(rec);
  }
  busy = false;
  $('raid-msg').textContent = 'End of replay.';
}

async function fire() {
  const shot = aimShot();
  aim = null;
  if (!shot) return draw();
  lastShot = shot;
  busy = true;
  try {
    raid.currentAmmo = raid.nextAmmo;
    play('fire');
    const r = await api('/api/raid/shoot', { id: raid.id, angle: shot.angle, power: shot.power });
    const before = gone.size;
    await playRecord(r.shot);
    if (r.destroyed.length > before) play('hit'); else play('knock');
    const icons = raid.icons;
    raid = { ...r, icons };
    gone = new Set(r.destroyed); setPoses(r.poses);
    renderHud(); draw();
  } catch (e) { $('raid-msg').textContent = e.message; }
  busy = false;
  if (raid && raid.status === 'live' && $('raid-msg').textContent.startsWith('Reloading')) $('raid-msg').textContent = 'Loaded. Drag back and let go to fire.';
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
  $('raid').classList.add('hidden');
  raid = null;
  onDone && onDone();
}

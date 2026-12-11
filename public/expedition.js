// Expedition screen: a point-and-click room. Tap a thing to look at it, take it or go through it.
// Tap an item you carry to pick it up, then tap something in the room to use it there.
// Each room is drawn at 192 x 112 pixels and scaled up, so everything shares the same chunky pixels.

import { play } from './sound.js';

const $ = (id) => document.getElementById(id);
const T = 16, COLS = 12, ROWS = 7, W = COLS * T, H = ROWS * T;

let exp = null;          // the room as the server last described it
let picked = null;       // the item chosen to use
let onClose = null;
let busy = false;
// The explorer: a little figure who walks to whatever you tap, in the manner of the old point-and-click games.
const ex = { x: 28, tx: 28, face: 1, step: 0, last: 0 };
let hoverProp = null;

const tiles = {};
for (const n of ['112']) {
  const img = new Image();
  img.onload = () => { tiles[n] = img; if (exp) draw(); };
  img.src = `/assets/exp/t${n}.png`;
}
// Each place has its own stone: damp blue brick and carved panels in the drowned temple, rounded rock in the
// scribe's cave, dressed brown blocks under the watchers' hill. 32-pixel tiles from Dungeon Crawl Stone Soup (CC0).
const WALLS = { 'drowned-temple': { n: 4, frieze: 3 }, 'scribes-cave': { n: 4, frieze: 0 }, 'watchers-hill': { n: 4, frieze: 3 } };
const wallSheets = {};
for (const id of Object.keys(WALLS)) {
  const img = new Image();
  img.onload = () => { wallSheets[id] = img; if (exp) draw(); };
  img.src = `/assets/exp/walls-${id}.png`;
}

async function post(path, data) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Something went wrong.');
  return json;
}

export async function openExpedition(id, done) {
  onClose = done;
  exp = await post('/api/expedition/open', { id });
  picked = null;
  bagSeen = new Set(exp.items.map((it) => it.id)); bagReady = true;
  ex.x = ex.tx = 28; ex.face = 1;
  $('exp').classList.remove('hidden');
  render();
}

$('exp-ask').onclick = async () => {
  if (!exp) return;
  try { const r = await post('/api/expedition/hint', { id: exp.id }); $('exp-msg').innerHTML = `<b class="keeper-inline">Ena:</b> ${r.hint}`; }
  catch (e) { $('exp-msg').textContent = e.message; }
};

function close() {
  $('exp').classList.add('hidden');
  exp = null;
  if (onClose) onClose();
}

// ---------- drawing ----------
const C = {
  ink: '#1a110b', stoneD: '#4a4640', stone: '#8c857a', stoneL: '#b9b0a3', bronze: '#8a5a24', bronzeL: '#c08a3e',
  verd: '#4f8a76', ember: '#ff8a3a', emberY: '#ffd27a', emberR: '#c2402a', wood: '#7a5230', woodL: '#a8794a',
  paper: '#e8dcc0', paperD: '#b9a882', jade: '#3f7a5e', jadeL: '#8fd0b0', clay: '#a0583a', water: 'rgba(30,70,95,.82)',
};

function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
function disc(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }

// Little sign pictures used on the carving and the dial: 0 lion, 1 water-bearer, 2 bull, 3 scorpion.
function sign(g, i, x, y, c) {
  g.fillStyle = c;
  if (i === 0) { disc(g, x, y, 2.2, c); for (let a = 0; a < 8; a++) rect(g, x + Math.cos(a * 0.785) * 3.4 - 0.5, y + Math.sin(a * 0.785) * 3.4 - 0.5, 1, 1, c); }
  if (i === 1) { for (const dy of [-2, 1]) for (let k = -3; k <= 3; k++) rect(g, x + k, y + dy + (k % 2 ? 1 : 0), 1, 1, c); }
  if (i === 2) { disc(g, x, y + 1, 2, c); rect(g, x - 4, y - 3, 2, 1, c); rect(g, x + 2, y - 3, 2, 1, c); rect(g, x - 3, y - 2, 1, 1, c); rect(g, x + 2, y - 2, 1, 1, c); }
  if (i === 3) { for (let k = -3; k <= 1; k++) rect(g, x + k, y + 1, 1, 1, c); rect(g, x + 2, y, 1, 1, c); rect(g, x + 3, y - 1, 1, 1, c); rect(g, x + 3, y - 2, 1, 1, c); rect(g, x + 2, y - 3, 1, 1, c); }
}

function drawProp(g, p) {
  const x = p.x * T, y = p.y * T, w = p.w * T, h = p.h * T;
  const [kind, name] = p.sprite.split(':');
  if (kind === 'tile') { if (tiles[name]) g.drawImage(tiles[name], x, y, w, h); return; }
  switch (name) {
    case 'arch': case 'door': case 'alcove': {
      // A stone frame with a round top; inside, darkness or a bronze-bound door.
      const top = Math.min(w / 2, h * 0.4);
      const shape = (inset) => { g.beginPath(); g.moveTo(x + inset, y + h); g.lineTo(x + inset, y + top); g.arc(x + w / 2, y + top, w / 2 - inset, Math.PI, 0); g.lineTo(x + w - inset, y + h); g.closePath(); };
      g.fillStyle = C.stoneD; shape(0); g.fill();
      g.fillStyle = C.stoneL; shape(1); g.fill();
      g.fillStyle = name === 'door' ? C.wood : '#0b0705'; shape(3); g.fill();
      if (name === 'door') {
        for (let k = x + 5; k < x + w - 3; k += 3) rect(g, k, y + top * 0.6, 1, h - top * 0.6, '#5e3d22');
        rect(g, x + 3, y + h * 0.35, w - 6, 1.5, C.bronze); rect(g, x + 3, y + h * 0.75, w - 6, 1.5, C.bronze);
        sign(g, 0, x + w / 2, y + h * 0.56, C.bronzeL); // the star-shaped lock
      }
      break;
    }
    case 'wall_torch': {
      rect(g, x + w * 0.42, y + h * 0.35, w * 0.16, h * 0.55, C.wood);
      rect(g, x + w * 0.34, y + h * 0.2, w * 0.32, h * 0.2, C.ink);
      rect(g, x + w * 0.3, y + h * 0.55, w * 0.4, 2, C.bronze);
      break;
    }
    case 'brazier': {
      rect(g, x + w * 0.42, y + h * 0.45, w * 0.16, h * 0.45, C.bronze);
      rect(g, x + w * 0.25, y + h * 0.88, w * 0.5, h * 0.12, C.bronze);
      rect(g, x, y + h * 0.3, w, h * 0.18, C.bronzeL);
      rect(g, x + 1, y + h * 0.46, w - 2, 1, C.bronze);
      for (let k = 0; k < 5; k++) rect(g, x + 2 + k * 3, y + h * 0.18 + (k % 2) * 2, 2, 3, k % 2 ? C.ember : C.emberY);
      rect(g, x + 3, y + h * 0.26, w - 6, 2, C.emberR);
      break;
    }
    case 'statue': case 'statue_jar': {
      rect(g, x + w * 0.2, y + h * 0.9, w * 0.6, h * 0.1, C.stoneD);            // plinth
      rect(g, x + w * 0.25, y + h * 0.12, w * 0.5, h * 0.8, C.stone);         // robe
      rect(g, x + w * 0.1, y + h * 0.14, w * 0.8, h * 0.12, C.stoneL);        // shoulders
      rect(g, x + w * 0.4, y + h * 0.06, w * 0.2, h * 0.08, C.stoneD);        // broken neck
      rect(g, x + w * 0.35, y + h * 0.3, 1, h * 0.55, C.stoneD);              // folds
      rect(g, x + w * 0.6, y + h * 0.3, 1, h * 0.55, C.stoneD);
      rect(g, x + w * 0.72, y + h * 0.26, w * 0.18, h * 0.22, C.stoneL);      // arm
      if (name === 'statue_jar') { rect(g, x + w * 0.74, y + h * 0.44, w * 0.26, h * 0.12, C.clay); rect(g, x + w * 0.8, y + h * 0.41, w * 0.12, 2, C.paperD); }
      break;
    }
    case 'water': {
      g.fillStyle = C.water; g.fillRect(x, y, w, h);
      for (let k = 0; k < 14; k++) rect(g, x + ((k * 37) % Math.floor(w)), y + 2 + ((k * 13) % Math.floor(h - 3)), 4, 1, 'rgba(160,210,230,.5)');
      rect(g, x, y, w, 1, 'rgba(180,220,235,.7)');
      break;
    }
    case 'wheel': {
      const cx = x + w / 2, cy = y + h / 2, r = Math.min(w, h) / 2 - 1;
      disc(g, cx, cy, r, C.bronze); disc(g, cx, cy, r - 2, C.ink);
      for (let a = 0; a < 6; a++) {
        g.strokeStyle = C.bronzeL; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(a * 1.047) * (r - 1), cy + Math.sin(a * 1.047) * (r - 1)); g.stroke();
      }
      disc(g, cx, cy, 2, C.verd);
      break;
    }
    case 'carving': {
      rect(g, x, y, w, h, C.stoneD); rect(g, x + 1, y + 1, w - 2, h - 2, C.stone);
      for (let i = 0; i < 4; i++) {
        const cx = x + w * (0.14 + 0.24 * i), cy = y + h * 0.32;
        disc(g, cx, cy, 5.5, C.stoneD); disc(g, cx, cy, 4.5, C.stoneL); sign(g, i, cx, cy, C.ink);
      }
      // Under the lion only: a rising sun and waves.
      const lx = x + w * 0.14, ly = y + h * 0.72;
      g.fillStyle = C.ink; g.beginPath(); g.arc(lx, ly, 3, Math.PI, 0); g.fill();
      for (let k = -5; k <= 5; k++) rect(g, lx + k, ly + 3 + (Math.abs(k) % 2), 1, 1, C.ink);
      break;
    }
    case 'chest': case 'chest_open': {
      const open = name === 'chest_open';
      rect(g, x, y + h * 0.35, w, h * 0.65, C.wood);
      rect(g, x, y + h * 0.55, w, 1, C.verd);
      rect(g, x + w * 0.45, y + h * 0.5, 2, 3, C.bronzeL);
      if (open) { rect(g, x, y, w, h * 0.3, C.woodL); rect(g, x + 2, y + h * 0.35, w - 4, 2, C.ink); }
      else rect(g, x, y + h * 0.2, w, h * 0.2, C.woodL);
      break;
    }
    case 'scroll': rect(g, x, y + 2, w, h - 3, C.paper); for (let k = 0; k < 3; k++) rect(g, x + 2, y + 4 + k * 2, w - 5, 1, C.paperD); break;
    case 'socket': case 'dial': {
      const cx = x + w / 2, cy = y + h / 2, r = Math.min(w, h) / 2 - 1;
      disc(g, cx, cy, r, C.stoneD); disc(g, cx, cy, r - 2, name === 'dial' ? C.bronze : C.ink);
      if (name === 'dial') {
        disc(g, cx, cy, r - 5, C.bronzeL);
        // the four signs around the rim, lion at the top, going clockwise
        for (let i = 0; i < 4; i++) {
          const a = -Math.PI / 2 + i * Math.PI / 2;
          sign(g, i, cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9), C.ink);
        }
        const a = -Math.PI / 2 + (p.dial ?? 0) * Math.PI / 2;
        g.strokeStyle = C.emberR; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14)); g.stroke();
        disc(g, cx, cy, 2.5, C.ink);
      }
      break;
    }
    case 'lever_up': case 'lever_down': {
      rect(g, x + w * 0.2, y + h * 0.7, w * 0.6, h * 0.3, C.stoneD);
      const down = name === 'lever_down';
      g.strokeStyle = C.wood; g.lineWidth = 2; g.beginPath(); g.moveTo(x + w / 2, y + h * 0.75);
      g.lineTo(x + (down ? w * 0.95 : w * 0.3), y + (down ? h * 0.6 : h * 0.05)); g.stroke();
      disc(g, x + (down ? w * 0.95 : w * 0.3), y + (down ? h * 0.6 : h * 0.05), 2, C.emberR);
      break;
    }
    case 'tablet': {
      g.fillStyle = C.jade; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + 4); g.quadraticCurveTo(x + w / 2, y - 2, x + w, y + 4); g.lineTo(x + w, y + h); g.fill();
      for (let k = 0; k < 4; k++) rect(g, x + 3, y + 6 + k * 3, w - 6, 1, C.jadeL);
      break;
    }
    case 'ladder_up': case 'ladder_down': {
      rect(g, x + w * 0.15, y, 1.5, h, C.wood); rect(g, x + w * 0.8, y, 1.5, h, C.wood);
      for (let k = y + 3; k < y + h; k += 5) rect(g, x + w * 0.15, k, w * 0.66, 1.5, C.woodL);
      if (name === 'ladder_up') rect(g, x + w * 0.1, y + h - 3, w * 0.8, 2, C.paperD); // tied off
      break;
    }
    case 'rope': for (let k = 0; k < 3; k++) { g.strokeStyle = C.paperD; g.lineWidth = 1.5; g.beginPath(); g.ellipse(x + w / 2, y + h * 0.6 - k * 1.5, w / 2 - k, h * 0.3, 0, 0, Math.PI * 2); g.stroke(); } break;
    case 'shards': for (let k = 0; k < 7; k++) rect(g, x + (k * 5) % w, y + h * 0.4 + (k % 3) * 2, 3, 2, k % 2 ? C.clay : '#7a3f28'); break;
    case 'plain': { rect(g, x, y + h * 0.55, w, h * 0.45, '#7f9a52'); rect(g, x, y + h * 0.8, w, h * 0.2, '#2f6079'); rect(g, x, y + h * 0.8, w, 1, '#9cc3cf'); break; }
    case 'mouth': { const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, '#e0b080'); gr.addColorStop(1, 'rgba(224,176,128,0)'); g.fillStyle = gr; g.fillRect(x, y, w, h); break; }
    case 'beam': { g.fillStyle = 'rgba(255,220,160,.18)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * 0.5, y); g.lineTo(x + w, y + h); g.lineTo(x + w * 0.55, y + h); g.fill(); break; }
    case 'stand': case 'stand_mirror': {
      rect(g, x + w * 0.3, y + h * 0.4, w * 0.4, h * 0.6, C.stoneD); rect(g, x + w * 0.15, y + h * 0.35, w * 0.7, 3, C.stone);
      if (name === 'stand_mirror') { disc(g, x + w / 2, y + h * 0.18, w * 0.38, C.bronze); disc(g, x + w / 2, y + h * 0.18, w * 0.28, '#f3d9a4'); }
      break;
    }
    case 'mirror_floor': g.fillStyle = C.bronze; g.beginPath(); g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2.5, 0, 0, Math.PI * 2); g.fill(); rect(g, x + w * 0.3, y + h * 0.4, w * 0.3, 1, '#f3d9a4'); break;
    case 'sky_dark': rect(g, x, y, w, h, 'rgba(0,0,0,.25)'); break;
    case 'sky_lit': {
      rect(g, x, y, w, h, '#20263a'); rect(g, x + 1, y + 1, w - 2, h - 2, '#2a3350');
      const st = exp.stars;
      if (st) st.pos.forEach(([sx, sy], i) => {
        const px = x + 6 + sx / 2.6 * (w - 22), py = y + 4 + sy / 2.9 * (h - 10);
        rect(g, px - 1, py - 1, 3, 3, '#ffe9a8'); rect(g, px, py - 2, 1, 5, '#ffe9a8'); rect(g, px - 2, py, 5, 1, '#ffe9a8');
        const n = st.order.indexOf(i) + 1;
        for (let k = 0; k < n; k++) rect(g, px + 4 + k * 2, py + 1, 1, 1, '#f3e6cf');
      });
      break;
    }
    case 'stone_door': rect(g, x, y, w, h, C.stoneD); rect(g, x + 2, y + 2, w - 4, h - 2, C.stone); rect(g, x + w / 2, y + 2, 1, h - 2, C.stoneD); break;
    case 'star': case 'star_on': {
      const c = name === 'star_on' ? C.emberY : C.stoneL, cx = x + w / 2, cy = y + h / 2;
      if (name === 'star_on') disc(g, cx, cy, 4, 'rgba(255,200,120,.35)');
      rect(g, cx - 1, cy - 3, 2, 6, c); rect(g, cx - 3, cy - 1, 6, 2, c); rect(g, cx - 2, cy - 2, 4, 4, c);
      break;
    }
    case 'crack': { rect(g, x + w * 0.45, y, 1, h * 0.4, '#0b0705'); g.fillStyle = 'rgba(255,230,170,.35)'; g.beginPath(); g.moveTo(x + w * 0.45, y + h * 0.35); g.lineTo(x + w * 0.55, y + h * 0.35); g.lineTo(x + w * 2.6, y + h * 1.25); g.lineTo(x + w * 2.3, y + h * 1.25); g.fill(); break; }
    case 'niches': for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) { rect(g, x + q * (w / 3) + 2, y + r * (h / 3) + 2, w / 3 - 5, h / 3 - 5, '#0b0705'); } break;
    case 'niche': rect(g, x, y, w, h, C.stoneD); rect(g, x + 2, y + 2, w - 4, h - 3, '#0b0705'); break;
    case 'jar_sealed': case 'jar_open': {
      rect(g, x + w * 0.1, y + h * 0.3, w * 0.8, h * 0.7, C.clay); rect(g, x + w * 0.3, y + h * 0.1, w * 0.4, h * 0.25, C.clay);
      rect(g, x + w * 0.25, y, w * 0.5, h * 0.14, name === 'jar_open' ? C.paper : C.ink);
      rect(g, x + w * 0.1, y + h * 0.55, w * 0.8, 1, '#7a3f28');
      break;
    }
    case 'campfire': case 'campfire_lit': {
      for (let k = 0; k < 4; k++) rect(g, x + 2 + k * 3, y + h * 0.7 - (k % 2), 4, 2, '#5e3d22');
      for (let k = 0; k < 6; k++) rect(g, x + (k * 3) % w, y + h * 0.85, 2, 2, C.stoneD);
      if (name === 'campfire_lit') { rect(g, x + w * 0.35, y + h * 0.3, 3, 5, C.ember); rect(g, x + w * 0.5, y + h * 0.2, 3, 7, C.emberY); rect(g, x + w * 0.62, y + h * 0.4, 2, 4, C.emberR); }
      break;
    }
    case 'holed_stone': {
      g.fillStyle = '#8a8274'; g.beginPath(); g.moveTo(x + 2, y + h); g.lineTo(x, y + h * 0.2); g.quadraticCurveTo(x + w / 2, y - 3, x + w, y + h * 0.25); g.lineTo(x + w - 1, y + h); g.fill();
      disc(g, x + w / 2, y + h * 0.3, 3, '#070912');
      rect(g, x + 3, y + h * 0.5, 1, h * 0.4, '#6e665e');
      break;
    }
    case 'standing': {
      g.fillStyle = '#7d7668'; g.beginPath(); g.moveTo(x + 1, y + h); g.lineTo(x, y + 4); g.lineTo(x + w * 0.4, y); g.lineTo(x + w, y + 3); g.lineTo(x + w - 1, y + h); g.fill();
      rect(g, x + w * 0.3, y + 8, 1, h * 0.6, '#5e584e'); rect(g, x + w - 3, y + 6, 1, h * 0.4, '#9a9284');
      break;
    }
    case 'hole': g.fillStyle = '#0b0705'; g.beginPath(); g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); g.fill(); rect(g, x + 3, y + h * 0.3, w - 6, 1, '#4a3a2a'); break;
    case 'cairn': for (let r = 0; r < 4; r++) for (let q = 0; q <= 3 - r; q++) disc(g, x + 3 + q * 4.5 + r * 2.2, y + h - 3 - r * 4, 2.6, r % 2 ? '#8c857a' : '#a39a8d'); rect(g, x + w * 0.55, y + 1, 1, 7, C.wood); break;
    case 'jars': rect(g, x + 1, y + h * 0.4, w * 0.35, h * 0.6, C.clay); rect(g, x + w * 0.45, y + h * 0.15, w * 0.5, h * 0.85, C.clay); rect(g, x + w * 0.55, y + h * 0.3, w * 0.3, 1, '#7a3f28'); break;
    case 'spring': {
      rect(g, x + w * 0.35, y, w * 0.3, 3, '#0b0705');
      g.fillStyle = 'rgba(150,200,220,.75)'; g.fillRect(x + w * 0.44, y + 2, 2, h - 2);
      for (let k = 0; k < 5; k++) rect(g, x + w * 0.4 + (k % 2), y + 6 + k * 9, 1, 3, '#e0f0f5');
      break;
    }
    case 'grate': rect(g, x, y, w, h, '#2a2420'); for (let k = x + 2; k < x + w - 1; k += 3) rect(g, k, y + 1, 1, h - 2, '#0b0705'); break;
    case 'tablet_wall': { rect(g, x, y, w, h, C.stoneD); rect(g, x + 1, y + 1, w - 2, h - 2, C.stoneL); for (let k = 0; k < 4; k++) rect(g, x + 4 + k * 4, y + 4, 2, h * 0.4, C.ink); rect(g, x + w - 8, y + 4, 5, h * 0.5, C.stoneD); break; }
    case 'basin': case 'basin_some': case 'basin_full': {
      g.fillStyle = C.stone; g.beginPath(); g.moveTo(x, y + h * 0.35); g.lineTo(x + w, y + h * 0.35); g.lineTo(x + w * 0.85, y + h); g.lineTo(x + w * 0.15, y + h); g.fill();
      rect(g, x + 2, y + h * 0.35, w - 4, 3, C.stoneD);
      rect(g, x + 3, y + h * 0.5, w - 6, 1, C.ink); // the line
      if (name !== 'basin') rect(g, x + 3, y + h * (name === 'basin_full' ? 0.5 : 0.6), w - 6, name === 'basin_full' ? 3 : 2, 'rgba(120,180,210,.9)');
      break;
    }
    case 'star_stone': {
      rect(g, x, y + 3, w, h - 3, '#5e584e'); rect(g, x + 1, y + 4, w - 2, h - 5, '#8a8274');
      g.strokeStyle = '#3e3a35'; g.lineWidth = 1; g.beginPath(); g.arc(x + w / 2, y + h * 0.55, h * 0.38, 0, Math.PI * 2); g.stroke();
      rect(g, x + w * 0.62, y + h * 0.3, 2, 2, C.emberR);
      for (let k = 0; k < 10; k++) rect(g, x + 3 + k * 2.5, y + h - 4, 1, 2, '#3e3a35');
      break;
    }
    case 'plinth': rect(g, x, y, w, h, C.stoneD); rect(g, x + 1, y + 1, w - 2, 2, C.stone); break;
    default: rect(g, x, y, w, h, '#f0f');
  }
}

const layers = () => [...exp.props.filter((q) => q.back), ...exp.props.filter((q) => !q.back && !q.under), ...exp.props.filter((q) => q.under)];

// Outdoors on a cliff: evening sky, the Dragon in it, rock face, the ledge.
function drawCliff(g) {
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#3a1a1a'); sky.addColorStop(0.6, '#8a4a32'); sky.addColorStop(1, '#c9875a');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  disc(g, W * 0.86, 12, 2.5, '#ffe0bc');
  g.strokeStyle = 'rgba(255,200,150,.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(W * 0.86, 12); g.lineTo(W * 0.86 + 22, 3); g.stroke();
  // rock face on the left two thirds
  g.fillStyle = '#6b5544'; g.beginPath(); g.moveTo(0, 0); g.lineTo(W * 0.62, 0); g.lineTo(W * 0.58, H * 0.3); g.lineTo(W * 0.64, H * 0.55); g.lineTo(W * 0.6, H); g.lineTo(0, H); g.fill();
  for (let k = 0; k < 60; k++) rect(g, (k * 53) % (W * 0.58), (k * 29) % H, 3 + (k % 3), 1, k % 2 ? '#5a4637' : '#7d6552');
  // the cave mouth high above, where the ladder hangs from
  g.fillStyle = '#120c08'; g.beginPath(); g.ellipse(5.5 * T, 0.5 * T, 18, 9, 0, 0, Math.PI * 2); g.fill();
  // the ledge you stand on
  rect(g, 0, 6 * T - 2, W * 0.82, T + 2, '#5a4637'); rect(g, 0, 6 * T - 2, W * 0.82, 2, '#8a7058');
}

// A bare hilltop. By night: stars, and the Dragon low over the third stone of the ring.
function drawHill(g, night) {
  const sky = g.createLinearGradient(0, 0, 0, H);
  if (night) { sky.addColorStop(0, '#070912'); sky.addColorStop(1, '#1b2340'); }
  else { sky.addColorStop(0, '#6f8fb0'); sky.addColorStop(1, '#d9b48a'); }
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  if (night) {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let k = 0; k < 70; k++) rect(g, Math.floor(rnd() * W), Math.floor(rnd() * H * 0.55), 1, 1, rnd() < 0.2 ? '#ffffff' : '#a8b2cc');
    // The Dragon, framed right over the third stone (x about 9 tiles).
    const cx = 9.05 * T, cy = 1.1 * T;
    disc(g, cx, cy, 6, 'rgba(255,90,50,.25)'); disc(g, cx, cy, 2.5, '#ffb08a');
    g.strokeStyle = 'rgba(255,140,90,.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + 18, cy - 7); g.stroke();
  } else {
    disc(g, 1.2 * T, 1.2 * T, 9, '#ffe9b0');
  }
  // Clouds drifting by day; distant ridges fading into the haze behind the hill.
  const t = performance.now() / 1000;
  if (!night) {
    for (let i = 0; i < 4; i++) {
      const cx = ((i * 61 + t * (1.5 + i * 0.4)) % (W + 60)) - 30, cy = 10 + i * 9;
      g.fillStyle = 'rgba(255,255,255,.55)';
      for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(cx + k * 6, cy + (k % 2), 7 - Math.abs(k - 1.5) * 1.5, 3, 0, 0, Math.PI * 2); g.fill(); }
    }
  }
  for (const [col, base, amp, f] of night ? [['#141a2a', 0.5, 6, 0.05], ['#18211c', 0.56, 4, 0.08]] : [['#9fb0bf', 0.5, 6, 0.05], ['#7f9a8a', 0.56, 4, 0.08]]) {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) g.lineTo(x, H * base - Math.sin(x * f + base * 10) * amp - Math.sin(x * f * 2.3) * amp * 0.4);
    g.lineTo(W, H); g.fill();
  }
  // the hill, with a lighter crown, tufts of grass and a few wildflowers
  g.fillStyle = night ? '#1f2a1c' : '#5d7a3e';
  g.beginPath(); g.moveTo(0, H * 0.62); g.quadraticCurveTo(W * 0.5, H * 0.48, W, H * 0.62); g.lineTo(W, H); g.lineTo(0, H); g.fill();
  g.fillStyle = night ? 'rgba(80,100,140,.12)' : 'rgba(220,230,150,.18)';
  g.beginPath(); g.moveTo(W * 0.2, H * 0.6); g.quadraticCurveTo(W * 0.5, H * 0.47, W * 0.8, H * 0.6); g.quadraticCurveTo(W * 0.5, H * 0.56, W * 0.2, H * 0.6); g.fill();
  for (let k = 0; k < 60; k++) {
    const x = (k * 53 + (k % 7) * 11) % W, y = H * 0.64 + ((k * 17) % (H * 0.32));
    const sway = Math.round(Math.sin(t * 1.6 + k) * 0.6);
    rect(g, x + sway, y, 1, 2, night ? '#2c3a28' : '#78994c'); rect(g, x + 1 + sway, y - 1, 1, 3, night ? '#2a3826' : '#6f8f47');
    if (!night && k % 9 === 0) rect(g, x + 3, y - 1, 1, 1, k % 2 ? '#f0e070' : '#e8a0c0');
  }
}

function drawRoom() {
  const c = $('exp-canvas');
  const g = c.getContext('2d');
  c.width = W; c.height = H;
  g.imageSmoothingEnabled = false;
  if (exp.bg === 'cliff') drawCliff(g);
  else if (exp.bg === 'hill') drawHill(g, exp.env && exp.env.night);
  else {
    // Walls and floor.
    let seed = exp.id.length * 977 + exp.scene.length * 131;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const floorY = (ROWS - 1) * T + 6;
    const bh = 9;
    const sheet = wallSheets[exp.id], spec = WALLS[exp.id];
    if (sheet) {
      // Big 32-pixel stones, each picked from the set at random; in a temple, a band of carved panels near the top.
      for (let y = 0, row = 0; y < floorY; y += 32, row++) for (let x = 0; x < W; x += 32) {
        const frieze = spec.frieze && row === 0 && !(exp.scene === 'gate' && x >= W - 64);
        const v = frieze ? spec.n + Math.floor(rnd() * spec.frieze) : Math.floor(rnd() * spec.n);
        g.drawImage(sheet, v * 32, 0, 32, 32, x, y, 32, 32);
      }
      rect(g, 0, 0, W, floorY, exp.id === 'drowned-temple' ? 'rgba(20,35,40,.28)' : exp.id === 'watchers-hill' ? 'rgba(30,20,12,.4)' : 'rgba(40,24,12,.3)');
    } else {
      for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) {
        if (tiles['112']) g.drawImage(tiles['112'], q * T, r * T, T, T); else rect(g, q * T, r * T, T, T, C.stone);
      }
      rect(g, 0, 0, W, H, 'rgba(70,45,25,.5)');
    }
    if (!sheet && exp.id === 'scribes-cave') { // a cave: rough living rock, not masonry
      for (let k = 0; k < 140; k++) {
        const x = Math.floor(rnd() * W), y = Math.floor(rnd() * floorY), w = 6 + Math.floor(rnd() * 16), h = 4 + Math.floor(rnd() * 9);
        const v = rnd();
        g.fillStyle = v < 0.5 ? 'rgba(0,0,0,.09)' : 'rgba(255,235,200,.05)';
        g.beginPath(); g.ellipse(x, y, w / 2, h / 2, rnd() * 3, 0, Math.PI * 2); g.fill();
      }
      for (let k = 0; k < 14; k++) { // fissures
        let x = Math.floor(rnd() * W), y = Math.floor(rnd() * floorY * 0.8);
        for (let j = 0; j < 8; j++) { rect(g, x, y, 1, 2, 'rgba(15,10,6,.4)'); x += Math.round(rnd() * 2 - 1); y += 2; }
      }
    }
    for (let y = 0, row = 0; !sheet && exp.id !== 'scribes-cave' && y < floorY; y += bh, row++) {
      const bw = 16 + (row % 3) * 3, off = (row % 2) * (bw / 2);
      for (let x = -off; x < W; x += bw) {
        const v = rnd();
        rect(g, x + 1, y + 1, bw - 1, bh - 1, v < 0.33 ? 'rgba(255,240,210,.05)' : v < 0.66 ? 'rgba(0,0,0,.06)' : 'rgba(0,0,0,0)');
        rect(g, x, y, bw, 1, 'rgba(20,12,8,.28)');
        rect(g, x, y, 1, bh, 'rgba(20,12,8,.22)');
        if (v > 0.93) rect(g, x + 3 + Math.floor(rnd() * (bw - 8)), y + 3, 2 + Math.floor(rnd() * 3), 1, 'rgba(20,12,8,.35)'); // a crack
      }
    }
    // Stains: green damp in the drowned temple, soot and age elsewhere, running down from the ceiling.
    const stain = exp.id === 'drowned-temple' ? 'rgba(60,90,60,.16)' : 'rgba(30,20,12,.16)';
    for (let k = 0; k < 9; k++) {
      const x = Math.floor(rnd() * W), len = 12 + Math.floor(rnd() * 40), wd = 2 + Math.floor(rnd() * 5);
      for (let j = 0; j < len; j += 2) rect(g, x + Math.round(Math.sin(j / 6 + k) * 1.5), j, wd - Math.floor(j / len * wd), 2, stain);
    }
    // A darker ceiling and floor, so the room has depth.
    const ceil = g.createLinearGradient(0, 0, 0, 22); ceil.addColorStop(0, 'rgba(0,0,0,.45)'); ceil.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = ceil; g.fillRect(0, 0, W, 22);
    rect(g, 0, floorY, W, T, 'rgba(20,14,10,.55)');
    for (let x = 0; x < W; x += 12) rect(g, x + ((x / 12) % 2) * 6, floorY + 4, 7, 1, 'rgba(255,235,200,.06)'); // flagstones
    rect(g, 0, floorY, W, 1, 'rgba(0,0,0,.6)');
  }
  // Things in the room: the back layer, things standing behind the explorer, the explorer, things in front of
  // them (anything whose foot is nearer the viewer), then water over everything it covers, so they wade.
  const feet = feetY();
  const L = layers(), standing = L.filter((q) => !q.back && !q.under);
  for (const p of L.filter((q) => q.back)) drawProp(g, p);
  for (const p of standing.filter((q) => (q.y + q.h) * T <= feet + 1)) drawProp(g, p);
  drawExplorer(g, feet);
  for (const p of standing.filter((q) => (q.y + q.h) * T > feet + 1)) drawProp(g, p);
  for (const p of L.filter((q) => q.under)) drawProp(g, p);
  if (exp.bg === 'cliff' || exp.bg === 'hill') return; // outdoors: the sky is the light
  // Torch on the wall when you're carrying a lit one, for atmosphere.
  // Darkness, with holes where the light is.
  const dark = document.createElement('canvas'); dark.width = W; dark.height = H;
  const d = dark.getContext('2d');
  d.fillStyle = exp.dark ? 'rgba(4,3,2,.9)' : 'rgba(4,3,2,.35)'; d.fillRect(0, 0, W, H);
  d.globalCompositeOperation = 'destination-out';
  // Flames breathe: each light swells and shrinks a little, on its own beat.
  const now = performance.now() / 1000;
  const lights = exp.props.filter((p) => p.light).map((p, i) => [(p.x + p.w / 2) * T, (p.y + p.h / 2) * T, 40 * (0.92 + 0.05 * Math.sin(now * 9 + i * 2) + 0.03 * Math.sin(now * 23 + i))]);
  if (exp.lit) lights.push([ex.x + ex.face * 4, feet - 12, 90 * (0.96 + 0.04 * Math.sin(now * 7))]); // the torch you carry
  for (const [lx, ly, r] of lights) {
    const grad = d.createRadialGradient(lx, ly, 2, lx, ly, r);
    grad.addColorStop(0, 'rgba(0,0,0,1)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = grad; d.fillRect(0, 0, W, H);
  }
  g.drawImage(dark, 0, 0);
  // A warm tint where the light falls.
  g.globalCompositeOperation = 'lighter';
  for (const [lx, ly, r] of lights) {
    const grad = g.createRadialGradient(lx, ly, 1, lx, ly, r * 0.6);
    grad.addColorStop(0, 'rgba(120,60,20,.35)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
  }
  g.globalCompositeOperation = 'source-over';
}

function feetY() { return exp.bg === 'cliff' || exp.bg === 'hill' ? H - 7 : (ROWS - 1) * T + 9; }
// Pixel by pixel: hood, face, tunic in a House-neutral ochre, two legs that swap while walking, and a torch if lit.
function drawExplorer(g, feet) {
  const x = Math.round(ex.x), f = ex.face, walking = Math.abs(ex.tx - ex.x) > 0.5;
  const leg = walking ? Math.floor(ex.step / 4) % 2 : 0, bob = walking && leg ? 1 : 0;
  const y = feet - 14 - bob;
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x - 3, feet - 1, 7, 1);           // shadow
  rect(g, x - 1, feet - 4, 1, 4 - (leg ? 1 : 0), '#3a2a1c');                     // legs
  rect(g, x + 1, feet - 4, 1, 4 - (leg ? 0 : 1), '#3a2a1c');
  rect(g, x - 2, y + 5, 5, 6, '#a87a3a'); rect(g, x - 2, y + 9, 5, 1, '#6b4a22'); // tunic and belt
  rect(g, x - 2, y, 5, 5, '#5a3a24');                                            // hood
  rect(g, x + (f > 0 ? 0 : -1), y + 2, 2, 2, '#e8c9a0');                          // face
  rect(g, x + (f > 0 ? 3 : -3), y + 6, 1, 3, '#e8c9a0');                          // a hand
  if (picked && !exp.lit) { // holding out whatever you chose from the bag, ready to use
    rect(g, x + (f > 0 ? 3 : -5), y + 4, 3, 3, '#d9b24c');
    if (Math.sin(performance.now() / 200) > 0.6) rect(g, x + (f > 0 ? 4 : -4), y + 3, 1, 1, '#fff8d0');
  }
  if (exp.lit) {
    rect(g, x + (f > 0 ? 3 : -3), y + 2, 1, 5, '#6b4a2a');                        // torch
    const fl = Math.sin(performance.now() / 70) > 0;
    rect(g, x + (f > 0 ? 3 : -3), y - (fl ? 1 : 0), 1, 2, '#ffd36a'); rect(g, x + (f > 0 ? 2 : -4) + (fl ? 1 : 0), y + 1, 1, 1, '#ff8a3a');
  }
}
// Walk towards the target at about 50 pixels a second (the room is 192 wide).
function stepExplorer(now) {
  const dt = Math.min(0.1, (now - (ex.last || now)) / 1000); ex.last = now;
  const d = ex.tx - ex.x;
  if (Math.abs(d) <= 0.5) { ex.x = ex.tx; return; }
  ex.face = Math.sign(d); ex.x += Math.sign(d) * Math.min(Math.abs(d), 50 * dt); ex.step++;
  if (ex.step % 4 === 0) play('step'); // footsteps on the stone
}
function walkTo(px) {
  ex.tx = Math.max(6, Math.min(W - 6, px));
  const ms = Math.min(700, Math.abs(ex.tx - ex.x) / 50 * 1000);
  return new Promise((r) => setTimeout(r, ms));
}

// Item pictures for the bag, drawn the same way at 16 x 16.
function itemIcon(icon, level = 0) {
  const c = document.createElement('canvas'); c.width = 16; c.height = 16;
  const g = c.getContext('2d');
  switch (icon) {
    case 'torch': rect(g, 7, 6, 2, 9, C.wood); rect(g, 6, 3, 4, 4, C.ink); break;
    case 'lit': rect(g, 7, 7, 2, 8, C.wood); rect(g, 6, 5, 4, 3, C.ink); rect(g, 6, 1, 4, 4, C.ember); rect(g, 7, 0, 2, 3, C.emberY); break;
    case 'jar': rect(g, 4, 5, 8, 9, C.clay); rect(g, 6, 2, 4, 3, C.clay); rect(g, 5, 1, 6, 2, C.paperD); rect(g, 5, 7, 6, 1, '#7a3f28'); break;
    case 'key': rect(g, 3, 7, 9, 2, C.bronzeL); rect(g, 10, 9, 2, 3, C.bronzeL); rect(g, 8, 9, 1, 2, C.bronzeL);
      disc(g, 4, 8, 3, C.bronzeL); rect(g, 1, 7, 1, 2, C.bronzeL); rect(g, 3, 4, 2, 1, C.bronzeL); rect(g, 3, 11, 2, 1, C.bronzeL); break;
    case 'disc': disc(g, 8, 8, 6.5, C.bronze); disc(g, 8, 8, 4.5, C.bronzeL); for (let i = 0; i < 4; i++) rect(g, 8 + Math.cos(i * 1.57) * 5.5 - 1, 8 + Math.sin(i * 1.57) * 5.5 - 1, 2, 2, C.ink); break;
    case 'rope': for (let k = 0; k < 3; k++) { g.strokeStyle = C.paperD; g.lineWidth = 1.5; g.beginPath(); g.ellipse(8, 9 - k, 6 - k, 4 - k * 0.6, 0, 0, Math.PI * 2); g.stroke(); } break;
    case 'hook': g.strokeStyle = C.bronzeL; g.lineWidth = 2; g.beginPath(); g.moveTo(8, 1); g.lineTo(8, 10); g.arc(5, 10, 3, 0, Math.PI); g.stroke(); break;
    case 'grapnel': g.strokeStyle = C.paperD; g.lineWidth = 1.5; g.beginPath(); g.moveTo(2, 15); g.quadraticCurveTo(2, 4, 9, 4); g.stroke();
      g.strokeStyle = C.bronzeL; g.lineWidth = 2; g.beginPath(); g.moveTo(9, 3); g.lineTo(12, 3); g.arc(12, 6, 3, -Math.PI / 2, Math.PI / 2); g.stroke(); break;
    case 'stick': g.strokeStyle = C.woodL; g.lineWidth = 2; g.beginPath(); g.moveTo(3, 14); g.lineTo(13, 2); g.stroke(); rect(g, 11, 2, 3, 3, C.ink); break;
    case 'jar3': case 'jar5': {
      const big = icon === 'jar5';
      const x0 = big ? 3 : 5, w0 = big ? 10 : 6, top = big ? 3 : 6;
      rect(g, x0, top, w0, 15 - top, C.clay); rect(g, x0 + 1, top - 2, w0 - 2, 2, C.clay);
      const lv = Math.max(0, Math.min(1, level || 0));
      if (lv) rect(g, x0 + 1, 15 - Math.round((14 - top) * lv), w0 - 2, Math.round((14 - top) * lv), 'rgba(120,180,210,.95)');
      break;
    }
    case 'mirror': disc(g, 8, 7, 6, C.bronze); disc(g, 8, 7, 4.5, '#f3d9a4'); rect(g, 7, 12, 2, 4, C.wood); break;
    default: rect(g, 2, 2, 12, 12, '#f0f');
  }
  return c.toDataURL();
}

let bagSeen = new Set(), bagReady = false; // what was in the bag last time, so new finds can glow
function render() {
  if (!exp) return;
  $('exp-title').textContent = exp.title;
  $('exp-room').textContent = exp.sceneCount > 1 ? `${exp.sceneName} (room ${exp.sceneNo} of ${exp.sceneCount})` : exp.sceneName;
  $('exp-msg').textContent = exp.message || '';
  $('exp-goal').innerHTML = exp.done ? '' : `<b>You came for ${exp.prize}.</b> ${exp.aim || ''}`;
  drawRoom();
  const fresh = exp.items.filter((it) => !bagSeen.has(it.id)).map((it) => it.id);
  bagSeen = new Set(exp.items.map((it) => it.id));
  $('exp-bag').innerHTML = exp.items.length
    ? exp.items.map((it) => `<button data-i="${it.id}" class="${picked === it.id ? 'sel' : ''}${fresh.includes(it.id) && bagReady ? ' fresh' : ''}" aria-label="${it.label}"><img src="${itemIcon(it.icon, it.level)}" alt=""><small>${it.label}</small></button>`).join('')
    : '<p class="hint">Your bag is empty. Tap things in the room to look closer.</p>';
  $('exp-bag').querySelectorAll('button').forEach((b) => {
    b.onclick = async () => {
      if (picked && picked !== b.dataset.i) { // use one carried thing on another
        busy = true;
        try { exp = await post('/api/expedition/act', { id: exp.id, prop: `bag:${b.dataset.i}`, item: picked }); play('chime'); } catch (err) { exp.message = err.message; }
        busy = false; picked = null; render(); return;
      }
      picked = picked === b.dataset.i ? null : b.dataset.i;
      $('exp-hint').textContent = picked ? `Now tap where to use the ${exp.items.find((i) => i.id === picked).label.toLowerCase()}, in the room or on something in your bag.` : '';
      render();
    };
  });
  $('exp-hint').textContent = picked ? `Now tap where to use the ${exp.items.find((i) => i.id === picked)?.label.toLowerCase()}, in the room or on something in your bag.` : '';
  $('exp-done').classList.toggle('hidden', !exp.done);
  if (exp.done && exp.fragment) {
    const r = Object.entries(exp.reward).map(([k, n]) => `${n} ${k === 'ore' ? 'orichalcum' : k}`).join(', ');
    $('exp-done').innerHTML = `<b>${exp.fragment.title}.</b> ${exp.fragment.text}<br><small>You brought back ${r}. ${exp.learned || ''} The fragment is in your Codex.</small>`;
  }
}

// Which thing is under a tap, front-most first.
function hit(px, py) {
  const L = layers();
  const front = L.filter((p) => !p.back && !p.under).reverse().concat(L.filter((p) => p.back).reverse(), L.filter((p) => p.under));
  return front.find((p) => px >= p.x && px <= p.x + p.w && py >= p.y && py <= p.y + p.h);
}

async function tapRoom(e) {
  if (!exp || busy) return;
  const r = e.target.getBoundingClientRect();
  const px = (e.clientX - r.left) / r.width * COLS, py = (e.clientY - r.top) / r.height * ROWS;
  const p = hit(px, py);
  if (!p) { // empty floor: just walk there
    walkTo(px * T);
    if (picked) { exp.message = 'Use it where? Tap something in the room.'; render(); }
    return;
  }
  tapped = { p, at: performance.now() };
  busy = true;
  try {
    const had = exp.items.length, scene = exp.scene;
    const cx = (p.x + p.w / 2) * T;
    await walkTo(p.w > 8 ? px * T : cx + (cx > ex.x ? -6 : 6)); // stop just short of it, or where you tapped a big one
    ex.face = Math.sign(cx - ex.x) || ex.face;
    exp = await post('/api/expedition/act', { id: exp.id, prop: p.id, item: picked });
    if (exp.scene !== scene) { ex.x = ex.tx = cx > W / 2 ? 14 : W - 14; ex.face = cx > W / 2 ? 1 : -1; } // through the door, in from the other side
    picked = null;
    play(exp.done ? 'success' : exp.items.length > had ? 'chime' : exp.scene !== scene ? 'door' : 'ui');
    if (navigator.vibrate) navigator.vibrate(8);
  } catch (err) { exp.message = err.message; }
  busy = false;
  render();
}

// A little life in the room: a glint now and then on something you can touch, and an outline on what you just tapped.
let tapped = null, glint = null, lastGlint = 0;
function overlay() {
  if (!exp || $('exp').classList.contains('hidden')) return;
  const now = performance.now();
  const props = layers().filter((p) => p.w * p.h < 30); // skip the big backdrops
  if (!glint && now - lastGlint > 3500 && props.length) { glint = { p: props[Math.floor(Math.random() * props.length)], at: now }; lastGlint = now; }
  stepExplorer(now);
  drawRoom();
  const g = $('exp-canvas').getContext('2d');
  // Dust drifting in the air (pollen and seeds outdoors), catching the light.
  const outdoors = exp.bg === 'cliff' || exp.bg === 'hill';
  for (let i = 0; i < 26; i++) {
    const sp = 0.5 + (i % 5) * 0.15;
    const x = ((i * 37.7 + now / 1000 * 6 * sp) % (W + 10)) - 5, y = ((i * 23.3 + Math.sin(now / 1500 + i) * 6 + now / 1000 * (outdoors ? -2 : 1.5) * sp) % H + H) % H;
    g.fillStyle = outdoors ? `rgba(255,250,220,${0.25 + 0.2 * Math.sin(now / 700 + i)})` : `rgba(255,225,170,${0.15 + 0.15 * Math.sin(now / 600 + i * 3)})`;
    g.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
  // Drips of water in the drowned temple.
  if (exp.id === 'drowned-temple') {
    for (let i = 0; i < 3; i++) {
      const k = ((now / 1000 + i * 1.3) % 2.6) / 2.6, x = 30 + i * 61;
      if (k < 0.7) { g.fillStyle = 'rgba(170,210,230,.7)'; g.fillRect(x, Math.round(k / 0.7 * (H - 20)), 1, 2); }
      else { g.fillStyle = `rgba(170,210,230,${1 - (k - 0.7) / 0.3})`; g.fillRect(x - 2, H - 19, 1, 1); g.fillRect(x + 2, H - 19, 1, 1); }
    }
  }
  // A soft vignette.
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.62);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.4)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
  if (glint) {
    const k = (now - glint.at) / 700;
    if (k > 1) glint = null;
    else {
      const x = (glint.p.x + glint.p.w * 0.7) * T, y = (glint.p.y + glint.p.h * 0.3) * T, r = 1 + 3 * Math.sin(k * Math.PI);
      g.fillStyle = `rgba(255,245,210,${Math.sin(k * Math.PI)})`;
      g.fillRect(Math.round(x - r), Math.round(y), Math.round(r * 2 + 1), 1); g.fillRect(Math.round(x), Math.round(y - r), 1, Math.round(r * 2 + 1));
    }
  }
  if (hoverProp && !tapped) { // what's under the pointer, as the old adventure games named it
    g.strokeStyle = 'rgba(255,240,200,.45)'; g.lineWidth = 1;
    g.strokeRect(hoverProp.x * T - 0.5, hoverProp.y * T - 0.5, hoverProp.w * T + 1, hoverProp.h * T + 1);
  }
  if (tapped) {
    const k = (now - tapped.at) / 450;
    if (k > 1) tapped = null;
    else { g.strokeStyle = `rgba(255,215,112,${1 - k})`; g.lineWidth = 1; g.strokeRect(tapped.p.x * T - 0.5, tapped.p.y * T - 0.5, tapped.p.w * T + 1, tapped.p.h * T + 1); }
  }
}

export function initExpedition() {
  setInterval(overlay, 70);
  $('exp-canvas').addEventListener('click', tapRoom);
  $('exp-canvas').addEventListener('pointermove', (e) => {
    if (!exp || e.pointerType === 'touch') return;
    const r = e.target.getBoundingClientRect();
    const p = hit((e.clientX - r.left) / r.width * COLS, (e.clientY - r.top) / r.height * ROWS);
    hoverProp = p && p.w * p.h < 30 ? p : null;
    const verb = picked ? `Use the ${(exp.items.find((i) => i.id === picked) || {}).label?.toLowerCase() || 'thing'} on` : 'Look at';
    $('exp-label').textContent = hoverProp ? `${verb} ${hoverProp.label}` : '';
    e.target.style.cursor = hoverProp ? 'pointer' : 'default';
  });
  $('exp-canvas').addEventListener('pointerleave', () => { hoverProp = null; $('exp-label').textContent = ''; });
  $('exp-leave').onclick = close;
}
function draw() { if (exp) drawRoom(); }

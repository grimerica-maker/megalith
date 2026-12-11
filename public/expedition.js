// Expedition screen: a point-and-click room. Tap a thing to look at it, take it or go through it.
// Tap an item you carry to pick it up, then tap something in the room to use it there.
// Each room is drawn at 192 x 112 pixels and scaled up, so everything shares the same chunky pixels.

const $ = (id) => document.getElementById(id);
const T = 16, COLS = 12, ROWS = 7, W = COLS * T, H = ROWS * T;

let exp = null;          // the room as the server last described it
let picked = null;       // the item chosen to use
let onClose = null;
let busy = false;

const tiles = {};
for (const n of ['112']) {
  const img = new Image();
  img.onload = () => { tiles[n] = img; if (exp) draw(); };
  img.src = `/assets/exp/t${n}.png`;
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
  $('exp').classList.remove('hidden');
  render();
}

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

function drawRoom() {
  const c = $('exp-canvas');
  const g = c.getContext('2d');
  c.width = W; c.height = H;
  g.imageSmoothingEnabled = false;
  if (exp.bg === 'cliff') drawCliff(g);
  else {
    // Walls and floor.
    for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) {
      if (tiles['112']) g.drawImage(tiles['112'], q * T, r * T, T, T); else rect(g, q * T, r * T, T, T, C.stone);
    }
    rect(g, 0, 0, W, H, 'rgba(70,45,25,.5)');
    rect(g, 0, (ROWS - 1) * T + 6, W, T, 'rgba(20,14,10,.55)');
    rect(g, 0, (ROWS - 1) * T + 6, W, 1, 'rgba(0,0,0,.6)');
  }
  // Things in the room: the back layer, then the rest, then water over everything it covers.
  for (const p of layers()) drawProp(g, p);
  if (exp.bg === 'cliff') return; // daylight: no darkness
  // Torch on the wall when you're carrying a lit one, for atmosphere.
  // Darkness, with holes where the light is.
  const dark = document.createElement('canvas'); dark.width = W; dark.height = H;
  const d = dark.getContext('2d');
  d.fillStyle = exp.dark ? 'rgba(4,3,2,.9)' : 'rgba(4,3,2,.35)'; d.fillRect(0, 0, W, H);
  d.globalCompositeOperation = 'destination-out';
  const lights = exp.props.filter((p) => p.light).map((p) => [(p.x + p.w / 2) * T, (p.y + p.h / 2) * T, 40]);
  if (exp.lit) lights.push([W * 0.5, H * 0.55, 90]);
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

// Item pictures for the bag, drawn the same way at 16 x 16.
function itemIcon(icon) {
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
    case 'mirror': disc(g, 8, 7, 6, C.bronze); disc(g, 8, 7, 4.5, '#f3d9a4'); rect(g, 7, 12, 2, 4, C.wood); break;
    default: rect(g, 2, 2, 12, 12, '#f0f');
  }
  return c.toDataURL();
}

function render() {
  if (!exp) return;
  $('exp-title').textContent = exp.title;
  $('exp-room').textContent = exp.sceneName;
  $('exp-msg').textContent = exp.message || '';
  drawRoom();
  $('exp-bag').innerHTML = exp.items.length
    ? exp.items.map((it) => `<button data-i="${it.id}" class="${picked === it.id ? 'sel' : ''}" aria-label="${it.label}"><img src="${itemIcon(it.icon)}" alt=""><small>${it.label}</small></button>`).join('')
    : '<p class="hint">Your bag is empty. Tap things in the room to look closer.</p>';
  $('exp-bag').querySelectorAll('button').forEach((b) => {
    b.onclick = async () => {
      if (picked && picked !== b.dataset.i) { // use one carried thing on another
        busy = true;
        try { exp = await post('/api/expedition/act', { id: exp.id, prop: `bag:${b.dataset.i}`, item: picked }); } catch (err) { exp.message = err.message; }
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
    $('exp-done').innerHTML = `<b>${exp.fragment.title}.</b> ${exp.fragment.text}<br><small>You brought back ${r}. The fragment is in your Codex.</small>`;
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
  if (!p) { exp.message = picked ? 'Use it where? Tap something in the room.' : 'Nothing there. Try tapping the things in the room.'; render(); return; }
  busy = true;
  try {
    exp = await post('/api/expedition/act', { id: exp.id, prop: p.id, item: picked });
    picked = null;
    if (navigator.vibrate) navigator.vibrate(8);
  } catch (err) { exp.message = err.message; }
  busy = false;
  render();
}

export function initExpedition() {
  $('exp-canvas').addEventListener('click', tapRoom);
  $('exp-leave').onclick = close;
}
function draw() { if (exp) drawRoom(); }

import {prefs,change,density} from './preferences.js';
import {ocean,cloudShade,falls,overview} from './seascape.js';
import {ancestors} from './ancestors.js';
import {inherit} from './inheritance.js';
import {updateWatch,atmosphere} from './watch.js';
import {renderTreaties,pending} from './treaties.js';
import {islands,panorama} from './discoveries.js';
import {openingKey,milestones} from './first-steps.js';
import {omenDay,horizon} from './omens.js';
import {challenge,playPairs,best} from './leisure.js';
import {outlook,research} from './economy.js';
import {seasonGuide, thickFor} from './season-guide.js';
import {updateBook} from './season-book.js';
import {planDay, countdown, shortfall, guardNote} from './today.js';
import {newCells,citySprite,cityAsset,styles,numerals} from './architecture.js';
import {paintRelief,paintGroves} from './landscape.js';
let breakers=[];
// Megalith client: draws the island and talks to the server.
import {visit,explore} from './field.js';
import {chart} from './routes.js';
import * as raidUI from './raid.js';
import { openExpedition, initExpedition } from './expedition.js';
import { mixLevels, play, setEnabled as setSound, isEnabled as soundOn, initSound, isMusicOn, setMusic } from './sound.js';
import { pickTile } from './pick.js';
import { Particles } from './particles.js';

// A tip on the loading screen while the island rises.
{
  const tips = ['Building in your settlement never costs a move.', 'Fields beside a river give half as much food again.',
    'Use Test my defences in your Settlement to watch the next disaster before it comes.', 'Tap anything in the top bar to see what it is for.',
    'Your crews keep working while you sleep.', 'Topple a Priesthood banner to find what they are hiding.',
    'A work party hauls a great stone without a move, once a day.', 'Every myth you read goes into your Fragments.',
    'Every villager eats 1 food a day. Keep some of them on the fields.', 'The market swaps 3 of one supply for 1 of another, once a day.',
    'A stack stands in a quake if it is at least half as wide as it is tall.', 'Retreat from a raid while your catapult still stands, and you keep the loot.'];
  const el = document.querySelector('#loading .loading-sub');
  if (el) el.insertAdjacentHTML('afterend', `<div class="loading-tip">${tips[Math.floor(Math.random() * tips.length)]}</div>`);
}

// Report errors from players' browsers to the server log (a handful per page at most).
{
  let sent = 0;
  const report = (msg, src, line) => {
    if (sent++ >= 5 || location.hostname === 'localhost') return;
    try { navigator.sendBeacon('/api/client-error', new Blob([JSON.stringify({ msg, src, line, ua: navigator.userAgent })], { type: 'application/json' })); } catch {}
  };
  window.addEventListener('error', (e) => report(e.message, e.filename, e.lineno));
  window.addEventListener('unhandledrejection', (e) => report(`unhandled: ${e.reason && (e.reason.message || e.reason)}`, '', 0));
}
const $ = (id) => document.getElementById(id);

const COLORS = {
  water: ['#167888', '#115564'], sand: ['#d8c08a', '#a9915f'], grass: ['#80a56a', '#5d7440'],
  farm: ['#e1b664', '#968840'], forest: ['#35694f', '#2c4727'], quarry: ['#ac9b83', '#7b7266'],
  ore: ['#945c40', '#5a3f28'], peak: ['#8b8178', '#625a53'],
};
const HEIGHT = { water: 0, sand: 2, grass: 4, farm: 4, forest: 5, quarry: 7, ore: 8, peak: 12 };
const TW = 32, TH = 16; // tile width and height in base pixels

let world = null;
let me = null;
let selected = null, hover = null;
let crewSize = null; // defaults to all your villagers
let plotTool = 'wall_stone';
let islandImage = null;
let waterSparks = [];
let oreGlints = [];
let riverPoints = [];
let fireflyPts = []; // spots in the forests where fireflies blink at night
const fish = []; // points along the rivers, for the current's glints // spots on orichalcum seams that flash gold now and then

// Kenney sprites (CC0), loaded once.
const SPRITES = {};
function loadSprites() {
  const names = ['tree', 'rocks', 'gold', 'hut', 'tower', 'tree2', 'tree3', 'tree4', 'tree5', 'rocks2', 'rocks3', 'rocks4',
    'gold2', 'gold3', 'gold4', 'bush', 'bush2', 'log', 'castle', 'millbase', 'millblades', 'stall'];
  return Promise.all(names.map((n) => new Promise((res) => {
    const img = new Image();
    img.onload = () => { SPRITES[n] = img; res(); };
    img.onerror = res;
    img.src = `/assets/${n}.png`;
  })));
}
const cam = { x: 0, y: 0, zoom: 1.4 };

// ---------- talking to the server ----------
async function api(path, data) {
  let res;
  try {
    res = await fetch(path, data === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
  } catch {
    $('offline').classList.remove('hidden');
    throw new Error('No connection. Check your signal and try again.');
  }
  $('offline').classList.add('hidden');
  const json = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(json.error || 'Something went wrong.'); e.status = res.status; throw e; }
  // Anchor once on receipt. Re-rendering a stale view must never extend a day.
  if (json.dayClock) json.dayClock.deadline = Date.now() + (json.dayClock.nextAt - json.dayClock.serverNow);
  return json;
}

function say(el, text, isError = false) {
  el.textContent = text || '';
  el.classList.toggle('err', isError);
}

// ---------- drawing ----------
const canvas = $('map');
const ctx = canvas.getContext('2d');

function iso(x, y) { return [(x - y) * TW / 2, (x + y) * TH / 2]; }

// ---------- ground texture: a few pixels of detail on each tile ----------
function tileRng(x, y) {
  let a = (Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function decoSprite(g, name, fx, fy, h) {
  const img = SPRITES[name]; if (!img) return;
  if (['tree', 'rocks', 'gold'].includes(name)) { const sz = h * 1.75; g.drawImage(img, fx - sz / 2, fy - sz + 2, sz, sz); return; }
  const w = img.width / img.height * h;
  g.drawImage(img, Math.round(fx - w / 2), Math.round(fy - h), w, h);
}

// Batched tiny rects: queue them by colour and (rounded) alpha, then fill each batch as one path.
const rectBatches = new Map();
function rq(x, y, rw, rh, rgb, a) {
  if (a <= 0.03) return;
  const k = `${rgb},${Math.min(1, Math.round(a * 10) / 10)}`;
  let L = rectBatches.get(k); if (!L) rectBatches.set(k, (L = []));
  L.push(x, y, rw, rh);
}
function rflush() {
  for (const [k, L] of rectBatches) {
    ctx.fillStyle = `rgba(${k})`; ctx.beginPath();
    for (let i = 0; i < L.length; i += 4) ctx.rect(L[i], L[i + 1], L[i + 2], L[i + 3]);
    ctx.fill();
  }
  rectBatches.clear();
}

function buildIslandImage() {
  const n = world.size;
  const w = n * TW + TW, h = n * TH + TH + 40;
  const off = document.createElement('canvas');
  off.width = w; off.height = h;
  const g = off.getContext('2d');
  const ox = w / 2, oy = 30;
  const tides=Array.from({length:2},()=>{
    const mask=document.createElement('canvas');mask.width=w;mask.height=h;
    return mask.getContext('2d');
  });
  breakers=paintRelief(g,world,ox,oy,tides);
  paintGroves(g,world,ox,oy,tileRng,decoSprite);
  // Rivers: a ribbon from the spring to the sea, thin in the hills and wider near the mouth.
  riverPoints = [];
  for (const path of world.rivers || []) {
    const pts = path.map(([x, y],i) => { const [cx, cy] = iso(x, y); return [ox + cx, oy + cy + TH / 2 - (i?HEIGHT[world.tiles[y * n + x]]:11)]; });
    const ribbon = (w0, w1, color) => {
      for (let i = 1; i < pts.length; i++) {
        const a = i === 1 ? pts[0] : [(pts[i - 2][0] + pts[i - 1][0]) / 2, (pts[i - 2][1] + pts[i - 1][1]) / 2];
        const b = i===pts.length-1?pts[i]:[(pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2];
        // Let the final bends dissolve into the shallows.
        g.globalAlpha=Math.min(1,(pts.length-i-.5)/3);
        g.strokeStyle = color; g.lineCap = 'round'; g.lineWidth = w0 + (w1 - w0) * i / pts.length;
        g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(pts[i - 1][0], pts[i - 1][1], b[0], b[1]); g.stroke();
      }
    };
    g.save();
    ribbon(5, 10, '#23494395');   // banks, darker
    ribbon(3, 7.4, '#227e91');
    ribbon(1.8,5.6,'#36bcbe'); // the water
    ribbon(0.8, 2, 'rgba(170,220,235,.5)'); // a bright thread down the middle
    g.restore();
    for (let i = 1; i < pts.length - 1; i++) riverPoints.push([pts[i][0] - ox, pts[i][1] - oy, i * 0.9]);
  }
  g.globalCompositeOperation='destination-in';
  for(const dx of [-1,1])for(const dy of [-1,1]){
    const y=oy+(dy===1?0:1024);
    const a=g.createLinearGradient(ox,y,ox+dx*18,y+dy*36);
    a.addColorStop(0,'#0000');a.addColorStop(1,'#000');g.fillStyle=a;g.fillRect(0,0,w,h);
  }
  islandImage = { canvas: off, ox, oy, tides:tides.map(t=>t.canvas) };
  // Spots on the water that glint now and then (about one tile in three).
  waterSparks = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (world.tiles[y * n + x] !== 'water') continue;
    const r = tileRng(x + 101, y + 307);
    if (r() > 0.35) continue;
    const [px, py] = iso(x, y);
    waterSparks.push([px + (r() - 0.5) * TW * 0.6, py + TH / 2 + (r() - 0.5) * TH * 0.5, r() * 6.28, 0.6 + r() * 0.8]);
  }
  fireflyPts = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (world.tiles[y * n + x] !== 'forest') continue;
    const r = tileRng(x + 211, y + 97);
    if (r() > 0.4) continue;
    const [px, py] = iso(x, y);
    fireflyPts.push([px + (r() - 0.5) * TW * 0.6, py - HEIGHT.forest + TH / 2 - r() * 10, r() * 6.28, 0.6 + r()]);
  }
  // Orichalcum catches the light: two glint spots on every seam.
  oreGlints = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (world.tiles[y * n + x] !== 'ore') continue;
    const r = tileRng(x + 53, y + 911);
    const [px, py] = iso(x, y);
    for (let k = 0; k < 2; k++) oreGlints.push([px + (r() - 0.5) * TW * 0.5, py - HEIGHT.ore + TH / 2 + (r() - 0.5) * TH * 0.45, r() * 6.28, 0.5 + r() * 0.6]);
  }
}


// How far the sea has crept in: 0 until two weeks before the Flood, then rising to 1 on its eve.
function seaRise() {
  const f = me && me.dragon ? me.dragon.floodIn : 99;
  return Math.max(0, Math.min(1, 1 - (f - 1) / 14));
}

// The sea-gate of a drowned temple: two broken columns and a lintel, with surf at the foot.
function drawRuin([tx, ty]) {
  const g = ctx, b = ty + TH / 2;
  const block = (x, y, w, h, c) => { g.fillStyle = '#3e3a35'; g.fillRect(tx + x - 0.5, b + y - 0.5, w + 1, h + 1); g.fillStyle = c; g.fillRect(tx + x, b + y, w, h); };
  block(-7, -12, 3, 12, '#a49a8a'); block(4, -9, 3, 9, '#a49a8a'); block(-8, -14, 12, 2, '#c2b8a6');
  g.fillStyle = '#120c08'; g.fillRect(tx - 4, b - 10, 8, 10);
  g.fillStyle = 'rgba(200,230,240,.8)'; for (let k = -9; k <= 9; k += 3) g.fillRect(tx + k, b + 1 + (k % 2 ? 1 : 0), 2, 1);
  g.fillStyle = '#ffb070'; g.fillRect(tx - 1, b - 5, 2, 2); // a faint glow inside
}

// A small ring of standing stones on a hilltop.
function drawRing([tx, ty]) {
  const g = ctx, b = ty + TH / 2;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, x = tx + Math.cos(a) * 9, y = b - 4 + Math.sin(a) * 4;
    g.fillStyle = '#3e3a35'; g.fillRect(x - 1.5, y - 8, 4, 9);
    g.fillStyle = '#9a9284'; g.fillRect(x - 1, y - 8, 3, 8);
  }
}

// A cliff with a cave mouth high up and a ladder hanging from it.
function drawCave([tx, ty]) {
  const g = ctx, b = ty + TH / 2;
  g.fillStyle = '#3e3229'; g.beginPath(); g.moveTo(tx - 10, b); g.lineTo(tx - 6, b - 20); g.lineTo(tx + 5, b - 22); g.lineTo(tx + 10, b); g.fill();
  g.fillStyle = '#7d6552'; g.beginPath(); g.moveTo(tx - 9, b - 1); g.lineTo(tx - 5, b - 19); g.lineTo(tx + 4, b - 21); g.lineTo(tx + 9, b - 1); g.fill();
  g.fillStyle = '#120c08'; g.fillRect(tx - 2, b - 17, 5, 4);
  g.fillStyle = '#a8794a'; g.fillRect(tx - 1, b - 13, 1, 9); g.fillRect(tx + 2, b - 13, 1, 9);
  for (let k = b - 12; k < b - 4; k += 2) g.fillRect(tx - 1, k, 4, 1);
}

// A House megalith, drawn in a few chunky pixels, growing with each finished stage.
function drawMegalith(wk, [tx, ty], color) {
  const g = ctx, st = wk.stage;
  // A ring on the ground filling toward the next stage, in the House's colour.
  const stages = (me && me.work && me.work.stages) || [];
  const next = stages[st], prevAt = st ? (stages[st - 1] || { at: 0 }).at : 0;
  if (next) {
    const k = Math.max(0, Math.min(1, (wk.stones - prevAt) / (next.at - prevAt)));
    g.save(); g.translate(tx, ty + TH / 2); g.scale(1, 0.5);
    g.strokeStyle = 'rgba(20,14,10,.45)'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 24, 0, Math.PI * 2); g.stroke();
    if (k > 0) { g.strokeStyle = color; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 24, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); g.stroke(); }
    g.restore();
  }
  g.save(); g.translate(tx, ty + TH / 2); g.scale(1.7, 1.7);
  const cx = 0, base = 0;
  try { drawMegalithAt(g, st, cx, base, color); } finally { g.restore(); }
}
function drawMegalithAt(g, st, cx, base, color) {
  // A Stonehenge-like monument that grows stage by stage, drawn in iso so the ring sits on the ground.
  const stone = '#b9b0a3', dark = '#5e574f', light = '#ddd5c8', shade = '#9a9184';
  const block = (x, y, w, h, c = stone) => {
    g.fillStyle = dark; g.fillRect(cx + x - 0.5, base + y - 0.5, w + 1, h + 1);
    g.fillStyle = c; g.fillRect(cx + x, base + y, w, h);
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(cx + x + w - 1, base + y, 1, h); // the shaded side
  };
  // A stake with the House pennant marks the site at every stage.
  const pennant = (x, y) => {
    g.fillStyle = '#4a3220'; g.fillRect(cx + x, base + y, 1, 9);
    g.fillStyle = color; g.beginPath(); g.moveTo(cx + x + 1, base + y); g.lineTo(cx + x + 6, base + y + 2); g.lineTo(cx + x + 1, base + y + 4); g.fill();
  };
  if (st === 0) { // a marked site: a rope outline and stones waiting
    g.strokeStyle = 'rgba(200,170,120,.7)'; g.lineWidth = 0.6; g.beginPath(); g.ellipse(cx, base, 11, 5.5, 0, 0, Math.PI * 2); g.stroke();
    block(-7, -3, 3, 2); block(4, -2, 4, 2); block(-2, 1, 3, 2);
    pennant(9, -10);
    return;
  }
  // 1: the foundation, a two-step platform
  g.fillStyle = '#8e857a'; g.beginPath(); g.ellipse(cx, base + 1, 14, 6.5, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#a39a8d'; g.beginPath(); g.ellipse(cx, base, 13, 6, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = shade; g.beginPath(); g.ellipse(cx, base - 1, 9, 4, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = color; g.fillRect(cx - 13, base + 2, 26, 1); // a band of the House colour
  // 2: the ring of standing stones, back half first, the centre between, the front half last
  const ring = [];
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; ring.push([Math.cos(a) * 11, Math.sin(a) * 5]); }
  const ringStone = ([x, y], tall) => block(Math.round(x) - 1, Math.round(y) - tall, 2, tall, light);
  const back = ring.filter(([, y]) => y < 0), front = ring.filter(([, y]) => y >= 0);
  const h = st >= 4 ? 8 : 6;
  if (st >= 2) back.forEach((p) => ringStone(p, h));
  if (st >= 4) { // lintels resting on the ring, back half
    for (let k = 0; k < back.length - 1; k++) { const [x1, y1] = back[k], [x2, y2] = back[k + 1]; block(Math.round(Math.min(x1, x2)) - 1, Math.round(Math.min(y1, y2)) - h - 1, Math.round(Math.abs(x2 - x1)) + 2, 1.5, light); }
  }
  // 3: the great trilithon in the middle
  if (st >= 3) { block(-4, -16, 3, 15, stone); block(2, -16, 3, 15, stone); }
  if (st >= 4) block(-5, -18, 11, 3, light); // its lintel
  if (st >= 5) { // the sky stone on top, glowing, with a thin beam to the sky
    const pulse = 0.35 + 0.15 * Math.sin(performance.now() / 600);
    g.fillStyle = `rgba(255,190,120,${pulse})`; g.beginPath(); g.arc(cx + 0.5, base - 22, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,220,170,.18)'; g.fillRect(cx - 0.5, base - 60, 2, 38);
    block(-1, -23, 3, 5, '#f3e6cf');
  }
  if (st >= 2) front.forEach((p) => ringStone(p, h));
  if (st >= 4) {
    for (let k = 0; k < front.length - 1; k++) { const [x1, y1] = front[k], [x2, y2] = front[k + 1]; block(Math.round(Math.min(x1, x2)) - 1, Math.round(Math.min(y1, y2)) - h - 1, Math.round(Math.abs(x2 - x1)) + 2, 1.5, light); }
  }
  pennant(13, -12);
}

// The light over the island follows the clock in Mountain time, the game's clock: dawn, day, dusk and night.
const HOUR_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
function daylight() {
  let h;
  const force = location.hostname === 'localhost' && new URLSearchParams(location.search).get('hour');
  if (force) h = Number(force);
  else if (me && me.board && me.board.daySecs < 3600 && dawnAt) { // a live game: its own sun, a day every 75 seconds or so
    const frac = 1 - Math.max(0, Math.min(1, (dawnAt - Date.now()) / (me.board.daySecs * 1000)));
    h = (6 + 24 * frac) % 24;
  } else { const [hh, mm] = HOUR_FMT.format(new Date()).split(':').map(Number); h = hh + mm / 60; }
  // night 0..1: full from 21:30 to 5:30, fading over an hour and a half each side
  const night = h >= 21.5 || h < 5.5 ? 1 : h >= 20 ? (h - 20) / 1.5 : h < 7 ? (7 - h) / 1.5 : 0;
  // warm 0..1: the orange of sunrise and sunset
  const warm = Math.max(0, 1 - Math.abs(h - 7.2) / 1.4, 1 - Math.abs(h - 19.3) / 1.4);
  return { night, warm, west:h>=12 };
}
const SKY_STARS = Array.from({ length: 70 }, (_, i) => { const r = tileRng(i * 7 + 3, i * 13 + 5); return [r(), r() * 0.6, r(), 0.5 + r()]; });

// A settlement seen from afar grows with what is built there: more roofs, a wall, a tower, a temple.
// A settlement as it really stands, block by block: the plot's columns run along the tile from back left to front
// right, and every block is a tiny cube in its own colour, so walls, towers and homes rise on the map as you build.
const BLOCK_COLOR = { t: '#a3713e', s: '#b9b3a7', S: '#6f8796', h: '#cdb48c', g: '#d9b46c', w: '#9c7a4e', T: '#d6d0c6', p: '#f0e8d6',
  o: '#cfd9e2', H: '#8e8a80', v: '#e0b84c', r: '#6f675c' };
const tone = (hex, k) => { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
function decodeBlocks(s) {
  const out = [];
  for (let i = 0; i + 2 < (s || '').length; i += 3) out.push([parseInt(s[i], 36), parseInt(s[i + 1], 36), s[i + 2]]);
  return out;
}
function drawPlotBlocks(list, cx, cy,house,stage) {
  const sx = 2.4, sy = 1.2, rh = 2.7, dx = 1.5, dy = -0.75, ox = cx - 15, oy = cy + 2;
  const at = new Set(list.map(([c, r]) => c + ',' + r));
  const quad = (pts, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < 8; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.closePath(); ctx.fill(); };
  for (const [c, r, k] of list.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    if (k === 'b') continue; // the House banner flies from the flagpole instead
    const base = BLOCK_COLOR[k] || '#8e857a', x0 = ox + c * sx, y0 = oy + c * sy - r * rh;
    quad([x0, y0, x0 + sx, y0 + sy, x0 + sx, y0 + sy - rh, x0, y0 - rh], tone(base, 0.92)); // the face toward you
    if (!at.has(c + 1 + ',' + r)) quad([x0 + sx, y0 + sy, x0 + sx + dx, y0 + sy + dy, x0 + sx + dx, y0 + sy + dy - rh, x0 + sx, y0 + sy - rh], tone(base, 0.68));
    if (!at.has(c + ',' + (r + 1))) { // the top, or a roof on a home
      quad([x0, y0 - rh, x0 + sx, y0 + sy - rh, x0 + sx + dx, y0 + sy + dy - rh, x0 + dx, y0 + dy - rh], k === 'h' ? styles[house]?.roof||'#a24e34' : k === 'g' ? '#b98a3e' : tone(base, 1.12));
      const kind=({h:'home',g:'granary',T:'tower',w:'workshop',p:'temple',o:'observatory',H:'shelter',v:'vault',r:'ruin'})[k];
      if(kind)citySprite(ctx,house,stage,kind,x0+2,y0+1,5);

    }
    if (k === 'p' || k === 'o' || k === 'v') { ctx.fillStyle = k === 'o' ? '#5a7a9a' : '#8a6a2a'; ctx.fillRect(Math.round(x0 + 0.8), Math.round(y0 - rh * 0.6), 1, 1); }
  }
}

function screenToTile(sx, sy) {
  const r = canvas.getBoundingClientRect();
  const wx = (sx - r.width / 2) / cam.zoom + cam.x;
  const wy = (sy - r.height / 2) / cam.zoom + cam.y;
  const n = world.size;
  const things = [
    ...world.plots.map((p) => ({ x: p.x, y: p.y, kind: 'plot' })),
    ...(world.works || []).map((w) => ({ x: w.x, y: w.y, kind: 'work' })),
    ...(world.expeditions || []).map((e) => ({ x: e.x, y: e.y, kind: 'site' })),
  ];
  return pickTile(wx, wy, n, (x, y) => HEIGHT[world.tiles[y * n + x]] || 0, things);
}

// Pan, zoom, refresh and particle effects can all invalidate the same frame.
// Read the latest camera and world once, and let draw schedule the next frame.
let mapPending = false;
function requestMapDraw() {
  if (mapPending) return;
  mapPending = true;
  requestAnimationFrame(() => {
    mapPending = false;
    draw();
  });
}

function draw() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const dpr=density(w,h,window.devicePixelRatio);
  const pixelW = Math.round(w * dpr), pixelH = Math.round(h * dpr);
  if (canvas.width !== pixelW) canvas.width = pixelW;
  if (canvas.height !== pixelH) canvas.height = pixelH;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // A darkening sky with the Dragon's red glow.
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#3a1612'); sky.addColorStop(0.5, '#1c2f3d'); sky.addColorStop(1, '#16303f');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  const light = daylight();
  if (light.night > 0) { // stars come out
    for (const [sx, sy, ph, sz] of SKY_STARS) {
      const a = light.night * (0.45 + 0.4 * Math.sin(performance.now() / 1300 + ph * 9));
      ctx.fillStyle = `rgba(235,240,255,${a})`; ctx.fillRect(Math.round(sx * w), Math.round(sy * h), sz > 1.2 ? 2 : 1, sz > 1.2 ? 2 : 1);
    }
  }
  // The Dragon grows brighter and bigger as the season runs out.
  const near = me && me.dragon ? me.dragon.day / me.dragon.days : 0.05;
  const kx = w * 0.82, ky = h * 0.08, kr = 2.5 + 9 * near;
  const glow = ctx.createRadialGradient(kx, ky, 2, kx, ky, Math.max(w, h) * (0.25 + 0.55 * near));
  glow.addColorStop(0, `rgba(255,120,70,${0.45 + 0.35 * near})`); glow.addColorStop(1, 'rgba(255,80,40,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
  const tail = 18 + 160 * near;
  const tg = ctx.createLinearGradient(kx, ky, kx + tail, ky - tail * 0.45);
  tg.addColorStop(0, 'rgba(255,200,150,.8)'); tg.addColorStop(1, 'rgba(255,120,70,0)');
  ctx.strokeStyle = tg; ctx.lineWidth = kr * 1.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(kx + tail, ky - tail * 0.45); ctx.stroke();
  ctx.fillStyle = '#ffe0bc';
  ctx.beginPath(); ctx.arc(kx, ky, kr, 0, Math.PI * 2); ctx.fill();

  if (!world || !islandImage) return;
  const seaTime=reduceEffects?0:performance.now()/1000;
  ocean(ctx,w,h,skyTop,cam,light,seaTime);
  ctx.save();
  ctx.translate(w / 2 + shakeNow().x, h / 2 + shakeNow().y);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  ctx.imageSmoothingEnabled = true;
  // Zoomed out, draw from a half-size copy: the same picture on screen for a quarter of the pixels.
  const dprNow = dpr;
  if (cam.zoom * dprNow < 0.95) {
    if (!islandImage.half) {
      const c = document.createElement('canvas'), src = islandImage.canvas;
      c.width = Math.ceil(src.width / 2); c.height = Math.ceil(src.height / 2);
      const g2 = c.getContext('2d'); g2.imageSmoothingQuality = 'high'; g2.drawImage(src, 0, 0, c.width, c.height);
      islandImage.half = c;
    }
    ctx.drawImage(islandImage.half, -islandImage.ox, -islandImage.oy, islandImage.canvas.width, islandImage.canvas.height);
  } else ctx.drawImage(islandImage.canvas, -islandImage.ox, -islandImage.oy);

  const houseColor = Object.fromEntries(world.houses.map((h) => [h.id, h.color]));
  const tileTop = (x, y) => { const [cx, cy] = iso(x, y); return [cx, cy - HEIGHT[world.tiles[y * world.size + x]]]; };

  const t = performance.now();
  const tideTime=reduceEffects?0:t;
  // Water glints, each fading in and out on its own beat.
  // Swell: faint wave lines rolling slowly across the open sea.
  // (Thousands of tiny rects: only those in view, and batched into one fill per shade.)
  const vw = w / 2 / cam.zoom + 40, vh = h / 2 / cam.zoom + 40;
  const seen = (x, y) => Math.abs(x - cam.x) < vw && Math.abs(y - cam.y) < vh;
  for (let i = 0; i < waterSparks.length; i += 2) {
    const [sx, sy, ph] = waterSparks[i];
    if (!seen(sx, sy)) continue;
    rq(Math.round(sx + Math.sin(tideTime / 1800 + ph) * 3 - 3), Math.round(sy + 3), 6, 1, '200,225,240', 0.1);
  }
  for (const [sx, sy, ph, sp] of waterSparks) {
    const a = Math.sin(tideTime / 900 * sp + ph);
    if (a < 0.6 || !seen(sx, sy)) continue;
    rq(Math.round(sx), Math.round(sy), 2, 1, '210,235,245', (a - 0.6) * 2);
  }
  // The borders between the four Houses' lands: a faint dashed line over land, brighter around your own.
  {
    const n = world.size, X = n / 2, land = (x, y) => world.tiles[y * n + x] !== 'water';
    const hAt = (x, y) => HEIGHT[world.tiles[y * n + x]];
    const lw = Math.max(1, 1.6 / cam.zoom);
    ctx.save(); ctx.setLineDash([4 * lw, 4 * lw]); ctx.lineWidth = lw;
    const seg = (a, b, h, own) => {
      ctx.strokeStyle = own ? 'rgba(255,228,150,.7)' : 'rgba(255,240,210,.35)';
      ctx.beginPath(); ctx.moveTo(a[0], a[1] - h); ctx.lineTo(b[0], b[1] - h); ctx.stroke();
    };
    for (let i = 0; i < n; i++) {
      if (land(X - 1, i) && land(X, i)) seg(iso(X, i), iso(X, i + 1), Math.max(hAt(X - 1, i), hAt(X, i)), [regionOf(X - 1, i), regionOf(X, i)].includes(me && me.house));
      if (land(i, X - 1) && land(i, X)) seg(iso(i, X), iso(i + 1, X), Math.max(hAt(i, X - 1), hAt(i, X)), [regionOf(i, X - 1), regionOf(i, X)].includes(me && me.house));
    }
    ctx.restore();
  }
  for(const [x,y,phase] of breakers){
    if(!seen(x,y))continue;
    const wave=Math.sin((reduceEffects?0:t*.0017)+phase);
    rq(x,y+wave*.6,1.6,.85,'226,255,238',.3+.28*wave);
  }
  // The current: glints drifting down each river.
  for (const [rx, ry, ph] of riverPoints) {
    const a = Math.sin(tideTime / 420 - ph);
    if (a < 0.55 || !seen(rx, ry)) continue;
    rq(Math.round(rx - 1), Math.round(ry), 2, 1, '220,240,250', (a - 0.55) * 1.6);
  }
  rflush();
  // Now and then a fish leaps from the sea and drops back with a splash.
  if (!reduceEffects && waterSparks.length && Math.random() < 0.03 && fish.length < 3) {
    const [fx0, fy0] = waterSparks[Math.floor(Math.random() * waterSparks.length)];
    fish.push({ x: fx0, y: fy0, t0: t, dir: Math.random() < 0.5 ? -1 : 1 });
    mapFx.emit('splash', fx0, fy0, 4, 0.4);
  }
  for (let i = fish.length - 1; i >= 0; i--) {
    const f = fish[i], k = (t - f.t0) / 650;
    if (k > 1) { mapFx.emit('splash', f.x + f.dir * 7, f.y, 5, 0.45); fish.splice(i, 1); continue; }
    const fx1 = f.x + f.dir * 7 * k, fy1 = f.y - Math.sin(k * Math.PI) * 7;
    ctx.save(); ctx.translate(fx1, fy1); ctx.rotate(f.dir * (k - 0.5) * 2.2);
    ctx.fillStyle = '#b8cfd8'; ctx.fillRect(-1.5, -0.5, 3, 1); ctx.fillStyle = '#7f98a3'; ctx.fillRect(f.dir > 0 ? -2.5 : 1.5, -1, 1, 2);
    ctx.restore();
  }
  // Gold glints on the orichalcum seams: a brief four-point twinkle.
  for (const [gx, gy, ph, sp] of oreGlints) {
    const a = Math.sin(t / 1100 * sp + ph);
    if (a < 0.82) continue;
    const k = (a - 0.82) / 0.18, X = Math.round(gx), Y = Math.round(gy);
    ctx.fillStyle = `rgba(255,226,130,${k})`;
    ctx.fillRect(X, Y, 1, 1);
    if (k > 0.4) { ctx.fillStyle = `rgba(255,214,110,${(k - 0.4) * 1.4})`; ctx.fillRect(X - 2, Y, 5, 1); ctx.fillRect(X, Y - 2, 1, 5); }
  }
  const rise=seaRise();
  if(rise>0){
    ctx.save();
    const lap=reduceEffects?0:Math.sin(t/1100);
    const opacity=[Math.max(0,Math.min(.88,rise*1.6-.08+.04*lap)),Math.max(0,(rise-.7)*1.8)];
    islandImage.tides.forEach((mask,i)=>{
      if(!opacity[i])return;
      ctx.globalAlpha=opacity[i];
      ctx.drawImage(mask,-islandImage.ox,-islandImage.oy);
    });
    ctx.restore();
  }
  drawCoasts(seaTime);
  ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);
  cloudShade(ctx,w,h,skyTop,seaTime,light);
  ctx.restore();
  const myTiles = new Set((me && me.crews || []).filter((c) => c.villagers > 0).map((c) => `${c.x},${c.y}`));
  const myColor = me && houseColor[me.house];
  for (const c of world.crews) { // work crews: little villagers swinging their tools; yours wear your House's colour
    const [cx, cy] = tileTop(c.x, c.y);
    const kind = world.tiles[c.y * world.size + c.x];
    const tool = kind === 'forest' ? '#a8794a' : kind === 'farm' ? '#c9b07a' : '#9a9a9a';
    const chip = kind === 'forest' ? '#d8b27a' : kind === 'farm' ? '#e8d890' : kind === 'ore' ? '#ffd36a' : '#d8d4cc';
    const mine = myTiles.has(`${c.x},${c.y}`);
    for (let i = 0; i < Math.min(c.villagers, 6); i++) {
      const fx = Math.round(cx - 9 + (i % 3) * 8), fy = Math.round(cy + 3 + Math.floor(i / 3) * 5);
      const phase = ((t / 180 + i * 1.7) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const swing = Math.sin(phase) > 0;
      if (phase > Math.PI && phase < Math.PI + 0.9) { // a chip flies off as the tool comes down
        const k = (phase - Math.PI) / 0.9;
        ctx.fillStyle = chip; ctx.globalAlpha = 1 - k;
        ctx.fillRect(Math.round(fx - 2 - k * 4), Math.round(fy + 1 - Math.sin(k * Math.PI) * 4), 1, 1);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(fx - 1, fy + 4, 5, 1);  // shadow
      ctx.fillStyle = mine && myColor ? myColor : '#7a4f2e'; ctx.fillRect(fx, fy, 3, 4); // tunic
      ctx.fillStyle = '#e8c9a0'; ctx.fillRect(fx, fy - 3, 3, 3);             // head
      ctx.fillStyle = tool; ctx.fillRect(fx + (swing ? 3 : -1), fy - (swing ? 3 : 0), 1, 4); // tool
    }
  }
  for (const wk of world.works || []) drawMegalith(wk, tileTop(wk.x, wk.y), houseColor[wk.house]);
  for (const ex of world.expeditions || []) {
    ({ 'scribes-cave': drawCave, 'watchers-hill': drawRing }[ex.id] || drawRuin)(tileTop(ex.x, ex.y));
    // Your House's unexplored places catch the eye: a slow sparkle above the entrance.
    const st = me && ex.house === me.house && (me.expeditions || []).find((e) => e.id === ex.id);
    if (st && st.status !== 'done') {
      const [ex0, ey0] = tileTop(ex.x, ex.y), k = 0.5 + 0.5 * Math.sin(t / 380 + ex.x);
      ctx.fillStyle = `rgba(255,235,160,${0.35 + 0.6 * k})`;
      const r = 1 + 2 * k, y0 = ey0 - 14 - Math.sin(t / 900) * 2;
      ctx.fillRect(Math.round(ex0 - r), Math.round(y0), Math.round(r * 2 + 1), 1); ctx.fillRect(Math.round(ex0), Math.round(y0 - r), 1, Math.round(r * 2 + 1));
    }
  }
  // The moment a disaster strikes (the first time you see it): stones of fire, a wave, the ground heaving.
  const fx = strikeFx();
  if (fx) {
    const el = performance.now() - fx.t0;
    for (const p of world.plots) {
      if (!fx.houses.includes(p.house)) continue;
      const [cx, cy] = tileTop(p.x, p.y), delay = ((p.id * 397) % 900), e = el - delay;
      if (e < 0) continue;
      if (fx.kind === 'fire') {
        const k = Math.min(1, e / 650);
        if (k < 1) { // a burning stone falling from the sky, its tail behind it
          const x = cx + 70 * (1 - k), y = cy + 6 - 170 * (1 - k);
          const tail = ctx.createLinearGradient(x, y, x + 22, y - 52);
          tail.addColorStop(0, 'rgba(255,230,150,.95)'); tail.addColorStop(1, 'rgba(255,90,30,0)');
          ctx.strokeStyle = tail; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 22, y - 52); ctx.stroke();
          ctx.fillStyle = '#fff3c0'; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
        } else { const b = Math.min(1, (e - 650) / 900); // the burst
          ctx.fillStyle = `rgba(255,${Math.round(200 - 120 * b)},60,${0.8 * (1 - b)})`; ctx.beginPath(); ctx.arc(cx, cy + 6, 4 + 18 * b, 0, Math.PI * 2); ctx.fill(); }
      } else if (fx.kind === 'surge') {
        for (let ring = 0; ring < 3; ring++) {
          const b = (e - ring * 300) / 1500; if (b < 0 || b > 1) continue;
          ctx.strokeStyle = `rgba(200,235,250,${0.9 * (1 - b)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx, cy + 8, 6 + 30 * b, 3 + 15 * b, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = `rgba(60,120,160,${0.35 * (1 - b)})`; ctx.fill();
        }
      } else if (fx.kind === 'quake') {
        for (let i = 0; i < 6; i++) { const b = Math.min(1, e / 1800), r = tileRng(p.id, i);
          ctx.fillStyle = `rgba(150,130,110,${0.6 * (1 - b)})`; ctx.beginPath(); ctx.arc(cx - 14 + r() * 28, cy + 8 - b * (8 + r() * 14), 1.5 + b * 4, 0, Math.PI * 2); ctx.fill(); }
      }
    }
  }
  // The marks of the latest disaster, for a day after it strikes.
  const af = world.aftermath;
  if (af) {
    const fade = af.daysAgo ? 0.5 : 1;
    for (const p of world.plots) {
      if (!af.houses.includes(p.house)) continue;
      const [cx, cy] = tileTop(p.x, p.y);
      const r = tileRng(p.x * 3 + 1, p.y * 5 + 2);
      if (af.kind === 'fire') {
        for (let i = 0; i < 4; i++) { ctx.fillStyle = `rgba(30,18,12,${0.45 * fade})`; ctx.fillRect(Math.round(cx - 14 + r() * 26), Math.round(cy + 2 + r() * 12), 3 + Math.round(r() * 3), 2); }
        for (let i = 0; i < 5; i++) { // embers rising from the ashes
          const life = ((t / 1600 + i / 5 + p.id * 0.13) % 1);
          ctx.fillStyle = `rgba(255,${120 + Math.round(80 * (1 - life))},60,${(1 - life) * fade})`;
          ctx.fillRect(Math.round(cx - 10 + ((i * 37 + p.id * 11) % 20) + Math.sin(life * 6 + i) * 2), Math.round(cy + 6 - life * 22), 1, 1);
        }
      } else if (af.kind === 'quake') {
        ctx.strokeStyle = `rgba(40,28,20,${0.6 * fade})`; ctx.lineWidth = 1; ctx.beginPath();
        let x0 = cx - 16 + r() * 6, y0 = cy + 8 + r() * 4; ctx.moveTo(x0, y0);
        for (let i = 0; i < 5; i++) { x0 += 4 + r() * 3; y0 += (r() - 0.5) * 4; ctx.lineTo(x0, y0); }
        ctx.stroke();
        for (let i = 0; i < 3; i++) { ctx.fillStyle = `rgba(120,110,100,${0.7 * fade})`; ctx.fillRect(Math.round(cx - 12 + r() * 24), Math.round(cy + 10 + r() * 6), 2, 2); }
      } else if (af.kind === 'surge') {
        for (let i = 0; i < 4; i++) {
          const pulse = 0.5 + 0.5 * Math.sin(t / 700 + i * 2 + p.id);
          ctx.fillStyle = `rgba(70,120,150,${0.5 * fade})`; ctx.beginPath();
          ctx.ellipse(cx - 12 + ((i * 29 + p.id * 7) % 24), cy + 8 + ((i * 13) % 8), 4 + pulse, 1.5, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = `rgba(220,235,240,${0.6 * pulse * fade})`; ctx.fillRect(Math.round(cx - 13 + ((i * 29 + p.id * 7) % 24)), Math.round(cy + 7 + ((i * 13) % 8)), 2, 1);
        }
      }
    }
  }
  // Draw the local landmark last so neighbours cannot cover it.
  const ordered=world.plots.slice().sort((a,b)=>Number(a.id===me?.id)-Number(b.id===me?.id));
  for (const p of ordered) { // player plots: a hut with a House banner. Priesthood strongholds: a dark tower.
    const [cx, cy] = tileTop(p.x, p.y);
    if (p.npc) {
      if (SPRITES.castle) ctx.drawImage(SPRITES.castle, cx - 16, cy - 8, 32, 20.5); // Kenney's castle (CC0)
      else if (SPRITES.tower) ctx.drawImage(SPRITES.tower, cx - 12, cy - 14, 24, 24);
      const stormed = me && (me.raidedToday || []).includes(p.id);
      ctx.fillStyle = '#7a1f2b';
      ctx.fillRect(cx + 9, cy - 20, 1, 12);
      if (stormed) { // you stormed it today: its flag hangs at half-mast and smoke rises until it's rebuilt at dawn
        ctx.fillStyle = '#5a3a3a'; ctx.beginPath(); ctx.moveTo(cx + 10, cy - 14); ctx.lineTo(cx + 13, cy - 9); ctx.lineTo(cx + 10, cy - 10); ctx.fill();
        for (let k = 0; k < 3; k++) {
          const life = ((t / 2200 + k / 3 + p.id * 0.13) % 1);
          ctx.fillStyle = `rgba(70,62,58,${0.5 * (1 - life)})`;
          ctx.beginPath(); ctx.arc(cx - 4 + k * 5 + Math.sin(life * 5 + k) * 2, cy - 6 - life * 18, 1.5 + life * 3, 0, Math.PI * 2); ctx.fill();
        }
      } else { ctx.beginPath(); ctx.moveTo(cx + 10, cy - 20); ctx.lineTo(cx + 16, cy - 17); ctx.lineTo(cx + 10, cy - 14); ctx.fill(); }
      continue;
    }
    const blocks = decodeBlocks(p.blocks).filter((b) => b[2] !== 'b');
    const stage=p.id===me?.id&&me.civ?me.civ.stage:p.stage;
    if(p.look?.granary&&SPRITES.millbase){
      ctx.drawImage(SPRITES.millbase,cx-21,cy-11,10,12.5);
      if(SPRITES.millblades){
        ctx.save();ctx.translate(cx-16,cy-8);ctx.rotate(reduceEffects?0:t/1400+cx);
        ctx.drawImage(SPRITES.millblades,-8,-8,16,16);ctx.restore();
      }
    }
    ctx.fillStyle='#182e3055';ctx.beginPath();ctx.ellipse(cx,cy+6,14,5,0,0,7);ctx.fill();
    const size=[0,12,16,19,21,24][stage]||12;
    citySprite(ctx,p.house,stage,'landmark',cx,cy+6,size);
    if(blocks.length)drawPlotBlocks(blocks,cx,cy+2,p.house,stage);
    ctx.fillStyle = houseColor[p.house];
    ctx.fillRect(cx + 6, cy - 9, 1, 9);
    const flap = Math.sin(performance.now() / 260 + p.id) * 1.2;
    ctx.beginPath(); ctx.moveTo(cx + 7, cy - 9); ctx.lineTo(cx + 12, cy - 7 + flap); ctx.lineTo(cx + 7, cy - 5); ctx.fill();
    if (me && p.id === me.id) {
      ctx.strokeStyle = '#f3e6cf'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(cx,cy+7,16,8,0,0,Math.PI*2);ctx.stroke();
    }
  }
  // Chimney smoke from every hut, rising and fading.
  for (const p of world.plots) {
    if (p.npc) continue;
    const [cx, cy] = tileTop(p.x, p.y);
    for (let k = 0; k < 3; k++) {
      const life = ((t / 2600 + k / 3 + (p.id % 7) / 7) % 1);
      ctx.fillStyle = `rgba(200,195,185,${0.45 * (1 - life)})`;
      const r = 1.2 + life * 2.5;
      ctx.beginPath(); ctx.arc(cx - 3 + Math.sin(life * 6 + p.id) * 2 + life * 4, cy - 6 - life * 14, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Cloud shadows drifting slowly across the island.
  for (let k = 0; k < 3; k++) {
    const span = world.size * TW;
    const cxw = ((t / 90 + k * span / 3) % (span * 1.4)) - span * 0.7;
    const cyw = world.size * TH * (0.25 + 0.25 * k);
    const g = ctx.createRadialGradient(cxw, cyw, 10, cxw, cyw, 140);
    g.addColorStop(0, 'rgba(10,15,25,.16)'); g.addColorStop(1, 'rgba(10,15,25,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cxw, cyw, 160, 80, 0, 0, Math.PI * 2); ctx.fill();
  }
  const target = me && me.tutorial && me.tutorial.target;
  if (target) {
    const [cx, cy] = tileTop(target.x, target.y);
    const a = 0.6 + 0.4 * Math.sin(Date.now() / 250);
    ctx.strokeStyle = `rgba(255, 140, 80, ${a})`; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 2); ctx.lineTo(cx + TW / 2 + 3, cy + TH / 2); ctx.lineTo(cx, cy + TH + 2); ctx.lineTo(cx - TW / 2 - 3, cy + TH / 2);
    ctx.closePath(); ctx.stroke();
  }
  // Night falls over the island; windows and the megaliths' sky stones glow through it.
  if (light.night > 0 || light.warm > 0) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    const r = Math.round(255 - 140 * light.night + 0 * light.warm), g = Math.round(255 - 112 * light.night - 31 * light.warm), b = Math.round(255 - 44 * light.night - 68 * light.warm);
    ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }
  if (light.night > 0.2) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const p of world.plots) {
      const [cx, cy] = tileTop(p.x, p.y);
      const flick = 0.75 + 0.25 * Math.sin(t / 140 + p.id * 3);
      const g2 = ctx.createRadialGradient(cx, cy + 4, 0, cx, cy + 4, 14);
      g2.addColorStop(0, p.npc ? `rgba(200,60,60,${0.5 * light.night * flick})` : `rgba(255,190,90,${0.45 * light.night * flick})`); g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2; ctx.fillRect(cx - 14, cy - 10, 28, 28);
      ctx.fillStyle = p.npc ? `rgba(255,90,80,${light.night})` : `rgba(255,220,130,${light.night * flick})`;
      ctx.fillRect(Math.round(cx + 2), Math.round(cy + 5), 2, 2); // a lit window
    }
    for (const wk of world.works || []) {
      if (wk.stage < 1) continue;
      const [cx, cy] = tileTop(wk.x, wk.y);
      const g3 = ctx.createRadialGradient(cx, cy - 8, 0, cx, cy - 8, 10 + 3 * wk.stage);
      g3.addColorStop(0, `rgba(255,200,140,${0.12 * wk.stage * light.night})`); g3.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g3; ctx.fillRect(cx - 26, cy - 34, 52, 52);
    }
    ctx.restore();
  }
  // Birds crossing the island by day, a few at a time, in loose V shapes (bats at night, flitting).
  {
    const span = world.size * TW, n = 3;
    for (let f = 0; f < n; f++) {
      const period = 60000 + f * 17000, k = ((t + f * 23000) % period) / period;
      const x0 = -span * 0.6 + k * span * 1.2, y0 = (f - 1) * world.size * TH * 0.28 + world.size * TH * 0.5 + Math.sin(k * 6 + f) * 12;
      const night = light.night > 0.5;
      for (let b = 0; b < 5; b++) {
        const bx = x0 - Math.abs(b - 2) * 6 + (night ? Math.sin(t / 90 + b) * 2 : 0), by = y0 + (b - 2) * 3 + (night ? Math.cos(t / 110 + b * 2) * 2 : 0);
        const flap = Math.sin(t / (night ? 60 : 160) + b + f) > 0;
        ctx.fillStyle = night ? 'rgba(20,16,24,.85)' : 'rgba(40,30,26,.75)';
        ctx.fillRect(Math.round(bx), Math.round(by), 1, 1);
        ctx.fillRect(Math.round(bx) - 2, Math.round(by) - (flap ? 1 : -1), 2, 1);
        ctx.fillRect(Math.round(bx) + 1, Math.round(by) - (flap ? 1 : -1), 2, 1);
      }
    }
  }
  // Names over the settlements when zoomed in close enough to read them.
  if (cam.zoom >= 2.2) {
    ctx.save();
    ctx.font = `${10 / cam.zoom * 1.6}px Georgia, serif`; ctx.textAlign = 'center';
    ctx.lineWidth = 2.4 / cam.zoom; ctx.strokeStyle = 'rgba(20,12,8,.8)';
    for (const p of world.plots) {
      const [cx, cy] = tileTop(p.x, p.y);
      const label = p.npc ? p.name.replace('Priesthood of the ', '') : p.name;
      ctx.strokeText(label, cx, cy + 22); ctx.fillStyle = p.npc ? '#ff9a8a' : (me && p.id === me.id ? '#ffd770' : '#f3e6cf'); ctx.fillText(label, cx, cy + 22);
    }
    ctx.restore();
  }
  // Zoomed out, each House's name lies faintly across its lands.
  if (cam.zoom < 1.15) {
    const n = world.size, at = { atlas: [n / 4, n / 4], gadeirus: [3 * n / 4, n / 4], mneseus: [3 * n / 4, 3 * n / 4], azaes: [n / 4, 3 * n / 4] };
    ctx.save(); ctx.textAlign = 'center'; ctx.font = `italic ${Math.round((cam.zoom<.32?10:15) / cam.zoom)}px Georgia, serif`;
    ctx.globalAlpha = Math.min(0.94, (1.15 - cam.zoom) * 3.4);
    for (const h of world.houses) {
      const [x, y] = iso(...at[h.id]);
      ctx.lineWidth = 3 / cam.zoom; ctx.strokeStyle = 'rgba(15,10,8,.7)'; ctx.strokeText(h.name, x, y);
      ctx.fillStyle = h.id === (me && me.house) ? '#ffe3a0' : '#fff0cd'; ctx.fillText(h.name, x, y);
    }
    ctx.restore();
  }
  // Hearth smoke drifting up from the settlements, now and then.
  if (Math.random() < 0.25) {
    const p = world.plots[Math.floor(Math.random() * world.plots.length)];
    if (p) { const [cx, cy] = tileTop(p.x, p.y); mapFx.emit('smoke', cx + 3, cy - 6, 1, 0.5); }
  }
  // Fireflies over the forests after dark.
  if (light.night > 0.3) {
    for (const [ffx, ffy, ph, sp] of fireflyPts) {
      const a = Math.sin(t / 500 * sp + ph);
      if (a < 0.4) continue;
      const k = (a - 0.4) / 0.6 * light.night;
      ctx.fillStyle = `rgba(220,255,120,${k})`;
      ctx.fillRect(Math.round(ffx + Math.sin(t / 900 + ph) * 3), Math.round(ffy + Math.cos(t / 1100 + ph) * 2), 1, 1);
      ctx.fillStyle = `rgba(200,255,100,${k * 0.25})`;
      ctx.fillRect(Math.round(ffx + Math.sin(t / 900 + ph) * 3) - 1, Math.round(ffy + Math.cos(t / 1100 + ph) * 2) - 1, 3, 3);
    }
  }
  drawOthers(t);
  mapFx.draw(ctx);
  if (mapFx.list.some((q) => q.p.gravity > 0 || q.p.additive)) requestMapDraw();
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i], age = (t - f.born) / 1800;
    if (age > 1) { floaters.splice(i, 1); continue; }
    const [cx, cy] = tileTop(f.x, f.y);
    ctx.save();
    ctx.globalAlpha = age < 0.15 ? age / 0.15 : 1 - (age - 0.15) / 0.85;
    ctx.font = `bold ${Math.max(5, 9 / Math.sqrt(cam.zoom))}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 2.5 / cam.zoom * 1.5; ctx.strokeStyle = 'rgba(20,12,8,.85)';
    const y0 = cy - 14 - age * 16;
    ctx.strokeText(f.text, cx, y0); ctx.fillStyle = f.color; ctx.fillText(f.text, cx, y0);
    ctx.restore();
  }
  const diamond = (cx, cy) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy); ctx.lineTo(cx + TW / 2, cy + TH / 2); ctx.lineTo(cx, cy + TH); ctx.lineTo(cx - TW / 2, cy + TH / 2);
    ctx.closePath();
  };
  if (hover && !(selected && hover.x === selected.x && hover.y === selected.y)) {
    const [cx, cy] = tileTop(hover.x, hover.y);
    diamond(cx, cy); ctx.fillStyle = 'rgba(255,240,200,.14)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,200,.5)'; ctx.lineWidth = 1; ctx.stroke();
  }
  if (selected) {
    const [cx, cy] = tileTop(selected.x, selected.y);
    const a = 0.22 + 0.1 * Math.sin(t / 300);
    diamond(cx, cy); ctx.fillStyle = `rgba(255,215,112,${a})`; ctx.fill();
    ctx.strokeStyle = '#ffd770'; ctx.lineWidth = 1.5; ctx.stroke();
    // corner ticks so the square still reads when something stands on it
    ctx.fillStyle = '#ffd770';
    for (const [dx, dy] of [[0, -1], [TW / 2 + 1, TH / 2], [0, TH + 1], [-TW / 2 - 1, TH / 2]]) ctx.fillRect(Math.round(cx + dx) - 1, Math.round(cy + dy) - 1, 3, 3);
  }

  ctx.restore();
  horizon(ctx,w,h,skyTop,omenDay(me),reduceEffects?0:performance.now()/1000);
  drawWeather(w, h,dpr);
  const watch=me?.civ?.watch;
  if(watch&&omenDay(me)){
    const current=watch.entries.find(e=>e.day===watch.day);
    if(current)atmosphere(ctx,w,h,skyTop,current.kind,reduceEffects?0:t/1000);
  }
  if (near > .5 && me?.house) {
    const heat=(near-.5)*2;
    const dusk=ctx.createLinearGradient(0,0,0,h*.75);
    dusk.addColorStop(0,`rgba(176,45,22,${.4*heat})`);dusk.addColorStop(1,'#e97c3600');
    ctx.fillStyle=dusk;ctx.fillRect(0,0,w,h);
    if (!reduceEffects) {
      ctx.save();ctx.lineWidth=1.3;
      for(let i=0;i<12*heat;i++){
        const f=(t/5500+i*.31)%1;
        const x=w*((i*.618)%1)+90-f*140,y=f*h*.58;
        ctx.strokeStyle=`rgba(255,215,146,${Math.sin(f*Math.PI)*heat*.75})`;
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+8,y-13);ctx.stroke();
      }
      ctx.restore();
    }
  }
  if(cam.zoom>1.12&&$('minimap').classList.contains('in-overview')){
    $('minimap').classList.remove('in-overview');
    $('btn-mini').classList.toggle('on',!$('minimap').classList.contains('hidden'));
  }
  drawMini();
}

// The day before a storm surge (and the day it strikes), rain sweeps across the island.
const drops = Array.from({ length: 90 }, () => [Math.random(), Math.random(), 0.6 + Math.random() * 0.8]);
// Signs of what is coming, two days out: clouds gather before a storm surge, the sky reddens before fire rain, the
// ground trembles before an earthquake. Stronger the day before, and stronger still before a cataclysm.
const embers = Array.from({ length: 7 }, (_, i) => [Math.random(), Math.random(), 0.7 + Math.random() * 0.6, i]);
const clouds = Array.from({ length: 6 }, () => [Math.random(), Math.random(), 0.6 + Math.random()]);
let shake = { until: 0, amp: 0 }, nextTremor = 0;
function shakeNow() {
  const now = performance.now();
  if (now > shake.until) return { x: 0, y: 0 };
  const k = (shake.until - now) / 600;
  return { x: Math.sin(now / 23) * shake.amp * Math.min(1, k), y: Math.cos(now / 31) * shake.amp * 0.5 * Math.min(1, k) };
}
// The strike itself plays once, the first time you look at the map after it came.
let fxState = null;
function strikeFx() {
  const af = world && world.aftermath;
  if (!af || af.daysAgo || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const key = `megalithFx:${(me && me.board && me.board.id) || 0}:${af.kind}:${af.label}:${me && me.dragon ? me.dragon.day : ''}`;
  if (!fxState || fxState.key !== key) {
    let seen = false; try { seen = localStorage.getItem('megalithFxSeen') === key; } catch {}
    fxState = { key, t0: performance.now() + 400, kind: af.kind, houses: af.houses, done: seen };
    if (!seen) { try { localStorage.setItem('megalithFxSeen', key); } catch {} if (af.kind === 'quake') shake = { until: performance.now() + 2600, amp: 5 }; }
  }
  if (fxState.done || performance.now() - fxState.t0 > 3200) { fxState.done = true; return null; }
  return fxState;
}
function drawWeather(w, h,dpr) {
  const d = me && me.dragon && me.dragon.next, af = world && world.aftermath;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const t = performance.now() / 1000, near = d ? (d.inDays <= 0 ? 1 : d.inDays === 1 ? 0.75 : d.inDays === 2 ? 0.4 : 0) * (d.cataclysm ? 1.4 : 1) : 0;

  ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (d && near) {
    if (d.kind === 'fire') { // a red haze, and burning stones streaking across the sky
      const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, `rgba(210,60,20,${0.4 * near})`); g.addColorStop(1, `rgba(200,70,20,${0.12 * near})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      if (near >= 0.7) for (const [ex, ey, sp, i] of embers) {
        const k = ((t * 0.25 * sp + ex) % 1), x = w * (1.1 - k * 1.3) + ey * 80, y = h * (k * 0.7) - 40 + i * 9;
        const tail = ctx.createLinearGradient(x, y, x + 30, y - 24); tail.addColorStop(0, 'rgba(255,220,140,.8)'); tail.addColorStop(1, 'rgba(255,80,20,0)');
        ctx.strokeStyle = tail; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 30, y - 24); ctx.stroke();
      }
    } else if (d.kind === 'surge') { // clouds gather, their shadows drifting over the land
      ctx.fillStyle = `rgba(30,40,60,${0.12 * near})`; ctx.fillRect(0, 0, w, h);
      for (const [cx0, cy0, s] of clouds) {
        const x = ((cx0 * (w + 300) + t * 14 * s) % (w + 300)) - 150, y = cy0 * h;
        ctx.fillStyle = `rgba(15,20,35,${0.16 * near})`; ctx.beginPath(); ctx.ellipse(x, y, 120 * s, 50 * s, -0.3, 0, Math.PI * 2); ctx.fill();
      }
    } else if (d.kind === 'quake') { // the ground trembles now and then, and dust hangs in the air
      ctx.fillStyle = `rgba(130,100,60,${0.16 * near})`; ctx.fillRect(0, 0, w, h);
      if (performance.now() > nextTremor) { nextTremor = performance.now() + 5000 + Math.random() * 6000; if (near >= 0.7) shake = { until: performance.now() + 700, amp: 1.2 * near }; }
    }
    if (d.cataclysm) { // and before a cataclysm the edges of the world darken
      const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
      v.addColorStop(0, 'rgba(20,6,24,0)'); v.addColorStop(1, `rgba(20,6,24,${0.7 * Math.min(1, near)})`);
      ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
    }
  }
  const storm = (d && d.kind === 'surge' && d.inDays <= 1) || (af && af.kind === 'surge' && !af.daysAgo);
  // A strike's day of storm: lightning now and then.
  if (af && af.kind === 'surge' && !af.daysAgo && (Math.floor(t * 10) % 97) === 0) { ctx.fillStyle = 'rgba(230,240,255,.35)'; ctx.fillRect(0, 0, w, h); }
  if (!storm) { ctx.restore(); return; }
  ctx.fillStyle = 'rgba(40,50,70,.12)'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(190,210,230,.35)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (const [dx, dy, sp] of drops) {
    const x = ((dx * w + t * 120 * sp) % (w + 40)) - 20, y = ((dy * h + t * 520 * sp) % (h + 40)) - 20;
    ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 12);
  }
  ctx.stroke(); ctx.restore();
}

// A gentle animation tick: about 15 frames a second, only while the map is what you're looking at.
const COVERS = ['deluge', 'exp', 'chat', 'raid', 'myth', 'supplies', 'today', 'codex', 'flood', 'plot', 'goals', 'tablet', 'report'];
// After a minute with no touch, the island idles at half the frame rate to spare the battery.
let lastInput = performance.now(), idleTick = 0;
for (const ev of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(ev, () => { lastInput = performance.now(); }, { passive: true });
setInterval(() => {
  if (document.hidden || document.querySelector('dialog[open]') || !world || !islandImage) return;
  if ((prefs.saver || performance.now()-lastInput>60000) && (idleTick++ % 2)) return;
  if (COVERS.some((id) => { const el = document.getElementById(id); return el && !el.classList.contains('hidden'); })) return;
  requestMapDraw();
}, 66);

function centreOn(x, y) {
  const [cx, cy] = iso(x, y);
  cam.x = cx; cam.y = cy + TH / 2;
}

// ---------- panning, zooming, tapping ----------
const pointers = new Map();
let dragStart = null, pinchStart = null, moved = false;

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved = false;
  if (pointers.size === 1) dragStart = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y };
  if (pointers.size === 2) startPinch();
});
// Two fingers: the map zooms about the point between them, and follows them as they move together.
function startPinch() {
  const [a, b] = [...pointers.values()], r = canvas.getBoundingClientRect();
  const mx = (a.x + b.x) / 2 - r.left - r.width / 2, my = (a.y + b.y) / 2 - r.top - r.height / 2;
  pinchStart = { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), zoom: cam.zoom, wx: cam.x + mx / cam.zoom, wy: cam.y + my / cam.zoom };
  dragStart = null;
}

// At a computer, a small label follows the pointer: what the square is, whose land, what it gives.
function hoverTip(t, x, y) {
  let el = $('hover-tip');
  if (!el) { el = document.createElement('div'); el.id = 'hover-tip'; document.body.appendChild(el); }
  if (!t) { el.classList.remove('on'); return; }
  const k = world.tiles[t.y * world.size + t.x], terr = world.terrain[k], h = world.houses.find((q) => q.id === regionOf(t.x, t.y));
  const plot = world.plots.find((p) => p.x === t.x && p.y === t.y);
  const wet = terr.yields === 'food' && riversideAt(t.x, t.y);
  el.innerHTML = plot ? `<b>${escapeHtml(plot.name)}</b>${plot.npc ? ' · stronghold' : ''}`
    : `<b>${terr.label}</b>${terr.yields ? ` · ${RES_LABEL[terr.yields].toLowerCase()}${wet ? ' +50%' : ''}` : ''}<small>${h ? h.name.replace('House of ', '') : ''}${h && h.id === me.house ? ' (yours)' : ''}</small>`;
  el.style.left = `${x + 14}px`; el.style.top = `${y + 14}px`;
  el.classList.add('on');
}
canvas.addEventListener('pointerleave', () => { const el = $('hover-tip'); if (el) el.classList.remove('on'); });

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' && !pointers.size && world && me && me.house) {
    const r = canvas.getBoundingClientRect();
    const t = screenToTile(e.clientX - r.left, e.clientY - r.top);
    if ((t && t.x) !== (hover && hover.x) || (t && t.y) !== (hover && hover.y)) { hover = t; requestMapDraw(); }
    hoverTip(t, e.clientX, e.clientY);
  }
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2 && pinchStart) {
    const [a, b] = [...pointers.values()], r = canvas.getBoundingClientRect();
    cam.zoom = Math.min(4, Math.max(Math.min(.5,pinchStart.zoom), pinchStart.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinchStart.d));
    const mx = (a.x + b.x) / 2 - r.left - r.width / 2, my = (a.y + b.y) / 2 - r.top - r.height / 2;
    cam.x = pinchStart.wx - mx / cam.zoom; cam.y = pinchStart.wy - my / cam.zoom; // the spot between the fingers stays under them
    moved = true;
  } else if (dragStart) {
    const dx = e.clientX - dragStart.x, dy = e.clientY - dragStart.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
    cam.x = dragStart.cx - dx / cam.zoom; cam.y = dragStart.cy - dy / cam.zoom;
  }
  requestMapDraw();
});
let lastTap = null;
function endPointer(e) {
  const wasTap = pointers.size === 1 && !moved;
  pointers.delete(e.pointerId);
  if (pointers.size < 2 && pinchStart) {
    pinchStart = null;
    // One finger lifted after a pinch: carry on dragging from where the other one is now, without a jump.
    const [rest] = [...pointers.values()];
    if (rest) dragStart = { x: rest.x, y: rest.y, cx: cam.x, cy: cam.y };
  }
  if (pointers.size === 2) startPinch();
  if (pointers.size === 0) dragStart = null;
  if (wasTap && world && me && me.house) {
    const r = canvas.getBoundingClientRect();
    // A quick second tap in the same spot zooms in there (zooms out again once fully in).
    const now = performance.now();
    if (lastTap && now - lastTap.at < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
      zoomAt(e.clientX - r.left, e.clientY - r.top, cam.zoom >= 3.9 ? 0.35 : 1.7);
      lastTap = null;
      return;
    }
    lastTap = { at: now, x: e.clientX, y: e.clientY };
    const t = screenToTile(e.clientX - r.left, e.clientY - r.top);
    if(t&&cam.zoom<.5){
      centreOn(t.x,t.y);cam.zoom=1.65;lastTap=null;requestMapDraw();return;
    }
    if (t) { selected = t; $('panel').classList.remove('min'); renderPanel(); firstTimeHint(t); requestMapDraw(); }
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => { if (hover) { hover = null; requestMapDraw(); } });
// Zoom keeping the point under the finger or pointer where it is.
function zoomAt(sx, sy, f) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const wx = cam.x + (sx - w / 2) / cam.zoom, wy = cam.y + (sy - h / 2) / cam.zoom;
  cam.zoom = Math.min(4, Math.max(Math.min(.5,cam.zoom), cam.zoom * f));
  cam.x = wx - (sx - w / 2) / cam.zoom; cam.y = wy - (sy - h / 2) / cam.zoom;
  requestMapDraw();
}
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.1 : 0.9);
}, { passive: false });
window.addEventListener('resize', () => requestMapDraw());

// ---------- interface ----------
// Text size for the panels and sheets (not the map), for anyone who finds the default small. Remembered.
function uiScale() { try { return Number(localStorage.getItem('megalithUi')) || 1; } catch { return 1; } }
function setUiScale(v) {
  v = Math.round(Math.min(1.3, Math.max(0.9, v)) * 10) / 10;
  try { localStorage.setItem('megalithUi', String(v)); } catch {}
  document.documentElement.style.setProperty('--ui', v);
}
setUiScale(uiScale());
const RES_LABEL = { food: 'Food', stone: 'Stone', timber: 'Timber', ore: 'Orichalcum' };
// Small line icons drawn in the page's own colour, for the top bar's resources and buttons.
const ICON_PATHS = {
  food: '<path d="M12 21V9"/><path d="M12 9c-3-1-4-4-4-6 3 0 4 3 4 6zm0 0c3-1 4-4 4-6-3 0-4 3-4 6z"/><path d="M12 15c-3-1-5-3-5-6 3 0 5 3 5 6zm0 0c3-1 5-3 5-6-3 0-5 3-5 6z"/>',
  stone: '<path d="M4 17l3-9 6-3 6 4 1 8-7 3z"/><path d="M7 8l5 4 7-3M12 12v8"/>',
  timber: '<ellipse cx="6" cy="12" rx="3" ry="5"/><path d="M6 7h12c1.7 0 3 2.2 3 5s-1.3 5-3 5H6"/><circle cx="6" cy="12" r="1.2"/>',
  ore: '<path d="M12 3l7 6-7 12-7-12z"/><path d="M5 9h14M9 9l3 12 3-12M9 9l3-6 3 6"/>',
  villagers: '<circle cx="9" cy="7" r="3"/><path d="M3 20c0-4 3-7 6-7s6 3 6 7"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 13.5c3 0 5.5 2.5 5.5 6"/>',
  walls: '<path d="M3 20h18V9h-3v3h-3V9h-3v3H9V9H6v3H3z"/><path d="M3 16h18M9 12v4M15 12v4M6 16v4M12 16v4M18 16v4"/>',
  home: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  raid: '<path d="M5 5l10 10M15 15l-1.5 3.5 1 1L20 14l-1-1-3.5 1.5"/><path d="M19 5L9 15M9 15l1.5 3.5-1 1L4 14l1-1 3.5 1.5"/>',
  myth: '<path d="M12 3l2.3 6.1L21 9.5l-5.2 4.2L17.6 21 12 17.3 6.4 21l1.8-7.3L3 9.5l6.7-.4z"/>',
  sound: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.5"/><circle cx="12" cy="17.3" r=".6"/>',
};
const icon = (k, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[k]}</svg>`;
for (const [id, k] of [['btn-home', 'home'], ['btn-raid', 'raid'], ['btn-myth', 'myth'], ['btn-sound', 'sound'], ['btn-chat', 'chat'], ['btn-help', 'help']]) {
  const b = document.getElementById(id), dot = b.querySelector('.dot');
  b.innerHTML = icon(k, 'bico'); if (dot) b.appendChild(dot);
}

// Remember what the top bar last showed, so changes can float up as +3 / -20.
let lastShown = null;
function hudDeltas() {
  const now = { ...me.resources, villagers: me.villagers, walls: me.seaWall ? me.seaWall.height : 0 };
  const out = {};
  if (lastShown) for (const k of Object.keys(now)) { const d = Math.floor(now[k]) - Math.floor(lastShown[k] ?? now[k]); if (d) out[k] = d; }
  lastShown = now;
  return out;
}

// Moments worth a banner: a megalith stage finished, a goal completed. Compared with what was last shown.
let lastMoments = null;
function moments() {
  const now = {
    stage: me.work ? me.work.stage : 0,
    goals: new Set((me.goals || []).filter((g) => g.done).map((g) => g.id)),
  };
  if (lastMoments) {
    if (now.stage > lastMoments.stage && me.work && me.work.stages) {
      const st = me.work.stages[now.stage - 1];
      toast(`Your House finished ${st.name.toLowerCase()} of its megalith!`, st.gives);
    }
    for (const g of me.goals || []) {
      if (!me.tutorial?.guided && g.done && !g.claimed && !lastMoments.goals.has(g.id)) toast(`Goal done: ${g.label}`, 'Claim your reward in Goals.');
    }
  }
  lastMoments = now;
}

// A banner that drops in at the top for a few seconds.
function toast(title, text = '') {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<b>${escapeHtml(title)}</b>${text ? `<br><span>${escapeHtml(text)}</span>` : ''}`;
  el.onclick = () => el.remove();
  $('toasts').appendChild(el);
  play('chime');
  setTimeout(() => el.classList.add('out'), 4200);
  setTimeout(() => el.remove(), 4800);
}

const openingStates=new Map();
function renderHud() {
  updateOpening();
  $("council-open").textContent="Council "+(["","I","II","III","IV","V"][me.civ?.stage]||"");
  if(pending(me))$('council-open').insertAdjacentHTML('beforeend','<i class="count">'+pending(me)+'</i>');
  moments();
  const deltas = hudDeltas();
  const pop = (k) => (deltas[k] ? `<i class="delta ${deltas[k] > 0 ? 'up' : 'down'}">${deltas[k] > 0 ? '+' : ''}${deltas[k]}</i>` : '');
  $('res').innerHTML = Object.entries(me.resources)
    .map(([k, v]) => {
      const full = me.storeCap && v >= me.storeCap;
      // What comes in a day; for food, after everyone has eaten.
      const perDay = Math.round(((me.income && me.income[k]) || 0) * 24 - (k === 'food' ? (me.eats || 0) * 24 : 0));
      const hungry = k === 'food' && me.hungry;
      const inc = hungry ? '<small class="inc hungry">hungry</small>' : full ? '<small class="inc full">full</small>' : perDay ? `<small class="inc${perDay < 0 ? ' neg' : ''}">${perDay > 0 ? '+' : ''}${perDay}/day</small>` : '';
      return `<span data-tip="${k}" class="r-${k}${full ? ' full' : hungry ? ' hungry' : ''}${perDay > 0 && !full && !hungry ? ' calm' : ''}">${icon(k)}<em class="lbl">${RES_LABEL[k]} </em><b>${v}</b>${inc}${pop(k)}</span>`;
    }).join('') +
    `<span data-tip="villagers" class="r-villagers">${icon('villagers')}<em class="lbl">Villagers </em><b>${me.villagers}</b>${me.idle ? ` <small>(${me.idle} free)</small>` : ''}${pop('villagers')}</span><span data-tip="walls" class="r-walls">${icon('walls')}<em class="lbl">Sea wall </em><b>${me.seaWall ? me.seaWall.height : 0}</b>${me.seaWall && me.seaWall.thick > 1 ? `<small>×${me.seaWall.thick}</small>` : ''}${pop('walls')}</span>`;
  $('moves').textContent = moveWords(me.movesLeft);
  const noRoom = me.villagers >= me.housing;
  // When the next villager costs more food than the stores can hold, say so: a granary comes first.
  const overCap = !noRoom && me.storeCap && me.nextRecruitCost > me.storeCap && me.resources.food < me.nextRecruitCost;
  $('btn-recruit').innerHTML = noRoom ? 'Recruit <small>build a home first</small>' : overCap ? `Recruit <small>${me.nextRecruitCost} food · build a granary</small>` : `Recruit <small>${me.nextRecruitCost} food</small>`;
  $('btn-recruit').classList.toggle('dim', noRoom || me.resources.food < me.nextRecruitCost);
  $('myth-dot').classList.toggle('hidden', !me.myth || me.myth.done);
  $('gather-dot').classList.toggle('hidden', !(me.idle > 0));
  $('btn-gather').innerHTML = (me.idle > 0 ? `Gather<span class="long"> supplies</span> <small>${me.idle}<span class="long"> ${me.idle === 1 ? 'villager' : 'villagers'}</span> idle</small>` : 'Gather<span class="long"> supplies</span>') + '<i class="dot" id="gather-dot"></i>';
  $('gather-dot').classList.toggle('hidden', !(me.idle > 0));
  // Rewards waiting to be claimed show as a number on Goals.
  const ready = (me.goals || []).filter((g) => g.done && !g.claimed).length;
  $('btn-goals').innerHTML = ready ? `Goals<i class="count">${ready}</i>` : 'Goals';
  $('btn-goals').title = ready ? `${ready} ${ready === 1 ? 'reward' : 'rewards'} ready to claim` : '';
  renderDragon();
  updateBook(me,world,doNext);
  updateWatch(me,async data=>{
    me=await api('/api/civilization',data);
    renderHud();renderPanel();
  },doNext);
  if(!me.dayClock){$('pairs').close();$('leisure').close();if($('field').dataset.practice)$('field').close();}
  else if($('leisure').open)showHarbour();
  renderNext();
  dawnAt = me.dayClock?.deadline || 0;
  if (!$('today').classList.contains('hidden')) {
    if (me.dayClock) renderToday();
    else closeToday();
  }
  renderDawn();
}

// Tap anything in the top bar to learn what it is for and where it comes from.
const RES_TIP = {
  food: ['Food', 'Every villager eats 1 a day: run out and they stop work. It also recruits villagers, and goes into every great stone hauled (10) and every raid (10).', 'Fields: the golden squares with furrows.', 'gather'],
  stone: ['Stone', 'Walls, homes, towers, the sea wall, and 10 per great stone hauled to the megalith.', 'Quarries: light grey squares with rock piles.', 'gather'],
  timber: ['Timber', 'Homes, granaries, workshops, 10 per great stone hauled, 15 to mount a raid, and 3 to put a fallen building back up.', 'Forest squares.', 'gather'],
  ore: ['Orichalcum', 'The rare metal: the temple, observatory and seed vault, clamps that brace a wall block against earthquakes (1 each), and the bolt in a raid (1).', 'Orichalcum seams: rust-brown squares flecked with gold, high in the hills. Also from reading the day\'s myth, expeditions and storming the Priesthood.', 'gather'],
  villagers: ['Villagers', 'Each one works a crew and brings in supplies day and night, and eats 1 food a day. Free villagers bring in nothing.', 'Recruit with food. Each home makes room for 2 more.', 'gather'],
  walls: ['Sea wall', 'Heavy stone on the sea side of your settlement. A wave no higher than your wall stops at it; a bigger one pours over. Waves of 4 or 5 need it 2 blocks thick (shown as ×2), a wave of 6 needs 3.', 'The Sea wall button raises it a block for 4 stone, no move. You can also build it in your Settlement.', 'fortify'],
};
function showResTip(k, anchor) {
  let el = $('res-tip');
  if (!el) { el = document.createElement('div'); el.id = 'res-tip'; document.body.appendChild(el); }
  {
    const t = RES_TIP[k]; if (!t) return;
    const full = me.storeCap && me.resources[k] >= me.storeCap ? `<p class="warn">Your stores are full (${me.storeCap}). Build a granary to hold more.</p>` : '';
    const rate = me.income && me.income[k] ? `<p>Coming in: <b>+${Math.round(me.income[k] * 24)} a day</b></p>` : '';
    el.innerHTML = `<b>${t[0]}</b><p>${t[1]}</p><p><i>Where:</i> ${t[2]}</p>${rate}${full}<button type="button">${t[3] === 'fortify' ? 'Raise the sea wall' : 'Gather supplies'}</button>`;
  }
  const r = anchor.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(innerWidth - 268, r.left)) + 'px';
  el.style.top = (r.bottom + 6) + 'px';
  el.classList.add('on');
  el.querySelector('button').onclick = () => { el.classList.remove('on'); doNext(RES_TIP[k][3]); };
}
$('res').addEventListener('click', (e) => {
  const sp = e.target.closest('[data-tip]'); if (!sp) return;
  e.stopPropagation();
  const el = $('res-tip');
  if (el && el.classList.contains('on') && el.dataset.k === sp.dataset.tip) { el.classList.remove('on'); return; }
  showResTip(sp.dataset.tip, sp);
  $('res-tip').dataset.k = sp.dataset.tip;
});
document.addEventListener('click', (e) => { const el = $('res-tip'); if (el && !el.contains(e.target)) el.classList.remove('on'); });

// ---------- what to do next, and today's list ----------
function jumpTo(x, y) {
  $('panel').classList.remove('min');
  selected = { x, y };
  const [cx, cy] = iso(x, y);
  cam.x = cx; cam.y = cy + ($('panel').offsetHeight * 0.45) / cam.zoom;
  $('panel').classList.remove('hidden');
  draw(); renderPanel();
}

// The next thing coming for this settlement: a disaster (with what it needs), or the Great Flood.
function nextThreat() {
  const d = me && me.dragon; if (!d) return null;
  const cut = me.waveCut || 0;
  if (d.next) {
    const n = d.next;
    const need = n.kind === 'surge' ? Math.max(1, n.strength.height - cut) : 0;
    return { ...n, words: n.kind === 'surge' ? `a wave ${need} ${need === 1 ? 'block' : 'blocks'} high` : n.words,
      need, thick: thickFor(need), spared: !!(n.houses && !n.houses.includes(me.house)) };
  }
  const need = Math.max(1, (d.floodHeight || 6) - cut);
  return { kind: 'surge', flood: true, label: 'The Great Flood', inDays: d.floodIn, need, thick: thickFor(need), words: `a wave ${need} blocks high`,
    defence: `A sea wall as tall as the wave and ${thickFor(need)} thick, a shelter for your people and a seed vault for next year.` };
}
// Is the sea wall up to the next wave? null when the next thing isn't a wave.
function wallReady(t) {
  if (!t || t.kind !== 'surge') return null;
  const w = me.seaWall || { height: 0, thick: 0 };
  // Tall enough in as many columns as the wave needs (a taller front column doesn't make the wall thinner).
  if (w.cols) return w.cols.length>=t.thick && w.cols.slice(0, t.thick).every((h) => h >= t.need);
  return w.height >= t.need && w.thick >= t.thick;
}
let rehearsedK = null;
try { rehearsedK = localStorage.getItem('megalithRehearsed'); } catch {}

function rehearsalKey(k) {
  return [me.id, me.boardId || 0, me.dragon.season, k].join('/');
}
function todayList() {
  if (!me?.house || !world) return [];
  const t = nextThreat();
  return planDay(me, world, t, wallReady(t), rehearsedK === rehearsalKey(t?.k || 'flood'));
}

function doNext(go) {
  $('today').classList.add('hidden');
  if (go === 'research') return openCouncil(0);
  if (go === 'voyages') return openCouncil(1);
  if (go === 'flood-test') return rehearse(true);
  if (go === 'gather') return $('btn-gather').click();
  if (go === 'myth') return openMyth();
  if (go === 'fortify') return $('btn-fortify').click();
  if (go === 'rehearse') return rehearse();
  if (go === 'goals') return openGoals();
  if (go.startsWith('build:')) { plotTool = go.slice(6); return $('btn-plot').click(); }
  if (go === 'settlement') return $('btn-plot').click();
  if (go === 'recruit') return $('btn-recruit').click();
  if (go === 'haul' && me.work) return jumpTo(me.work.x, me.work.y);
  if (go.startsWith('exp:')) {
    const site = (world.expeditions || []).find((e) => e.id === go.slice(4) && e.house === me.house);
    if (site) return jumpTo(site.x, site.y);
  }
  if (go === 'raid') {
    const home = world.plots.find((p) => p.id === me.id);
    const npcs = world.plots.filter((p) => p.npc && (me.admin || !(me.raidedToday || []).includes(p.id)))
      .sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y));
    if (npcs[0]) return jumpTo(npcs[0].x, npcs[0].y);
  }
}

// Suggestions you've waved away (↻) stay away until you reload.
const skippedNext = new Set();
function renderNext() {
  const bar = $('nextbar');
  const keeperOn = me.tutorial && !$('keeper').classList.contains('hidden');
  if (!me.house || keeperOn || !me.dayClock) { bar.classList.add('hidden'); return; }
  const day = [me.id, me.boardId, me.dragon.season, me.dragon.day].join('/');
  if (skippedNext.day !== day) { skippedNext.clear(); skippedNext.day = day; }
  const list = todayList();
  const next = list.find((i) => !i.done && i.can && !skippedNext.has(i.go + i.text.slice(0, 20)));
  bar.classList.remove('hidden');
  if (next) {
    const cost = next.move ? ' · 1 move' : ['fortify','recruit'].includes(next.go) ? ' · '+(next.go==='fortify' ? me.seawallCost+' stone' : next.note) : '';
    $('next-text').innerHTML = `<b>Next</b> · ${escapeHtml(next.text+cost)}<span class="next-skip" role="button" aria-label="Suggest something else" title="Suggest something else">↻</span>`;
    $('next-text').querySelector('.next-skip').onclick = (e) => { e.stopPropagation(); skippedNext.add(next.go + next.text.slice(0, 20)); renderNext(); };
    $('next-go').classList.remove('hidden');
    $('next-go').onclick = () => doNext(next.go);
  } else {
    $('next-text').innerHTML = me.movesLeft ? '<b>All caught up.</b> Tap for today\'s list.' : '<b>No moves left.</b> Open Today for other options.';
    $('next-go').classList.add('hidden');
  }
}

const moveWords = n => n + (n===1?' move':' moves');
const localDawn = new Intl.DateTimeFormat(undefined, {
  weekday:'short', hour:'numeric', minute:'2-digit', timeZoneName:'short'
});
const localFlood = new Intl.DateTimeFormat(undefined, {
  month:'short', day:'numeric', hour:'numeric', minute:'2-digit'
});
function renderToday() {
  const {day, days, final, saved, projected, nextAt} = me.dayClock;
  const left = me.movesLeft, max = me.movesMax, t = nextThreat();
  const fast = me.board && me.board.daySecs < 3600;
  const howLong = !me.board ? 'Shared island days begin at 6 AM Mountain time.' :
    fast ? 'One game day lasts '+me.board.daySecs+' seconds.' :
    'Each day lasts 24 hours from the time this game started.';
  $('today-mode').textContent = (me.board?.label || 'Shared island')+' · Day '+day+' of '+days;
  $('reset-label').textContent = final ? 'Great Flood in' : 'Next dawn in';
  $('reset-local').textContent = fast ? me.board.daySecs+'s per day' : localDawn.format(nextAt);
  $('bank-count').innerHTML = left+' <span>/ '+max+'</span>';
  $('bank-slots').innerHTML = Array.from({length:max},(_,i)=>
    '<i class="'+(i>=left?'empty':i>=me.movesPerDay?'carry':'')+'"></i>').join('');
  $('season-length').textContent = fast ? '' :
    (me.board ? '24 hours per day' : 'Dawn at 6 AM MT')+' · Flood '+localFlood.format(me.dayClock.floodAt);
  const bank = saved ? saved+' banked · ' : '';
  $('today-sub').textContent = bank + (final ? 'Last day. Spend remaining moves before the Flood.' :
    saved ? 'Spend '+saved+' now and still have '+max+' at dawn.' :
    left===0 ? moveWords(projected)+' at dawn. You can still build and manage crews.' :
    'Save your moves for '+projected+' at dawn (+'+me.movesPerDay+').');
  $('day-help').querySelector('p').textContent = howLong+' You start with '+moveWords(me.movesPerDay)+
    '. Each dawn adds '+me.movesPerDay+' up to '+max+' total. Unused moves carry over automatically within this game. Building and recruiting use supplies. Expanding an existing crew costs no moves.';
  const when = t?.inDays===1 ? 'next dawn' : 'in '+t?.inDays+' game days';
  const guard=me.tutorial?null:guardNote(me.villageGuard,me.peaceful);
  $('guard-today').hidden=!guard;
  $('guard-today').textContent=guard;
  $('today-threat').textContent = t ? t.label+' '+when+' · '+(t.spared?'Your House is safe':t.words) : '';
  $('leisure-open').hidden=!!me.tutorial;
  $('leisure-open').textContent=me.movesLeft?'Between moves · Play at the harbour ›':'Out of moves? Play at the harbour ›';
  const guiding = me.tutorial?.guided;
  const items = guiding ? [{text:'Continue First Landfall',note:'Resume your guided introduction',action:'Resume',can:true,go:'guide'}] : todayList();
  const available = items.filter(it=>!it.done && it.can);
  const focus = available[0];
  function row(it) {
    const badge = it.move?'1 move':'No move';
    return '<div class="plan-row"><div>'+escapeHtml(it.text)+
      '<small>'+badge+(it.note?' · '+escapeHtml(it.note):'')+'</small></div>'+
      '<button data-index="'+items.indexOf(it)+'" aria-label="'+escapeHtml(it.action+' — '+it.text)+'">'+it.action+'</button></div>';
  }
  $('day-focus').innerHTML = focus ? '<h3>Suggested next</h3>'+row(focus) : '';
  const group = (title, rows) => rows.length ? '<section><h3>'+title+'</h3>'+rows.map(row).join('')+'</section>' : '';
  const others = available.slice(1);
  const done = items.filter(it=>it.done);
  const waiting = items.filter(it=>!it.done && !it.can);
  const details = (title, rows, fn) => rows.length ?
    '<details><summary>'+title+' ('+rows.length+')</summary>'+rows.map(it=>'<p>'+escapeHtml(fn(it))+'</p>').join('')+'</details>' : '';
  const list = $('today-list');
  const opened = [...list.querySelectorAll('details[open]')].map(d=>d.querySelector('summary').textContent.split(' (')[0]);
  const focused = document.activeElement?.getAttribute('aria-label');
  list.innerHTML = '<div class="plan-columns">'+group('No move needed',others.filter(it=>!it.move))+
    group('Use a move',others.filter(it=>it.move))+'</div>'+
    details('Waiting for moves or supplies',waiting,it=>[it.text,it.missing,it.move&&!me.movesLeft?(final?'No moves before the Flood':'Moves refill at dawn'):''].filter(Boolean).join(' · '))+
    details('Already done',done,it=>'✓ '+it.text);
  list.querySelectorAll('details').forEach(d=>{d.open=opened.includes(d.querySelector('summary').textContent.split(' (')[0]);});
  if(waiting.some(it=>it.missing)){
    const gather=document.createElement('button');
    gather.textContent='Manage supplies';gather.onclick=()=>doNext('gather');
    list.querySelector('details').append(gather);
  }
  $('today').querySelectorAll('[data-index]').forEach(button=>{
    const it = items[Number(button.dataset.index)];
    button.onclick=()=>it.go==='guide' ? closeToday() : doNext(it.go);
    if (focused && focused===button.getAttribute('aria-label')) button.focus({preventScroll:true});
  });
  $('streak').textContent = me.streak ? 'Daily streak · '+me.streak+(me.streak===1?' day':' days')+
    (me.nextGift?' · Next gift on day '+me.nextGift:'') : '';
  $('day-email').hidden = !!me.board || me.guest || !me.emailReady;
  $('remind-on').checked = !!me.reminders;
  $('remind-note').textContent = me.reminders ? 'One email a day at most, only if you haven’t played since dawn.' : '';
  renderDawn();
}
function openToday() {
  if (!me?.dayClock) return;
  renderToday();
  $('today').classList.remove('hidden');
  $('today').querySelector('.day-scroll').scrollTop=0;
  $('today-close').focus({preventScroll:true});
}
function closeToday() {
  if ($('today').classList.contains('hidden')) return;
  $('today').classList.add('hidden');
  $('today-open').focus({preventScroll:true});
}
$('today').addEventListener('keydown', e=>{
  if(e.key!=='Tab')return;
  const controls=[...$('today').querySelectorAll('button, summary, input')].filter(el=>el.getClientRects().length);
  const first=controls[0],last=controls.at(-1);
  if(e.shiftKey && document.activeElement===first){e.preventDefault();last.focus();}
  else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus();}
});
$('today-open').onclick = $('next-text').onclick = openToday;

// ---------- the Great Flood: how you came through, and the next season ----------
const PART_LABEL = { walls: 'Sea wall held', megalith: 'House megalith', shelter: 'Shelter', vault: 'Seed vault', hauling: 'Great stones hauled', fragments: 'Fragments found', secrets: 'Priesthood secrets' };
function showFlood() {
  const f = me.flood;
  if (!f) return;
  $('flood-title').textContent = `The Great Flood · end of season ${f.season}`;
  $('flood-tier').textContent = f.tier.label;
  $('flood-tier').className = `tier ${f.tier.id}`;
  $('flood-text').textContent = f.tier.text;
  // What decided it: the facts of the wave. Points only rank those who came through alike.
  const sv = f.survival;
  $('flood-facts').innerHTML = sv ? [
    [sv.wallHeld, sv.wallHeld ? `Your sea wall kept out a wave ${sv.wave} high` : `The wave, ${sv.wave} high, got past your sea wall`],
    [sv.shelter, sv.shelter ? 'Your people had a shelter' : 'Your people had no shelter'],
    [sv.vault, sv.vault ? 'The seed was safe in the vault' : 'No seed vault'],
    [!sv.lost, sv.total ? (sv.lost ? `${sv.total - sv.lost} of ${sv.total} buildings still stand` : `All ${sv.total} buildings still stand`) : 'Nothing was built to lose'],
  ].map(([ok, t]) => `<li class="${ok ? '' : 'no'}">${t}</li>`).join('') : '';
  $('flood-parts').innerHTML = '<li class="total"><span>Points, for the rankings</span><b></b></li>' + Object.entries(f.parts).map(([k, v]) => `<li><span>${PART_LABEL[k] || k}</span><b>${v}</b></li>`).join('') +
    `<li class="total"><span>Score</span><b>${f.score}</b></li>`;
  $('flood-houses').innerHTML = f.houses.map((h, i) => `<li><span>${i + 1}. ${escapeHtml(h.name)}</span><small>${h.players} ${h.players === 1 ? 'player' : 'players'} · megalith stage ${h.stage}</small><b>${h.avg}</b></li>`).join('');
  $('flood-carry').textContent = `You keep ${Math.round(f.tier.keep * 100)}% of your stores. What stood still stands. ` +
    (sv && sv.lost ? 'What the water broke on the ground is ruins now: clear them in your settlement for stone. ' : '') +
    'The megalith starts again from nothing. Your fragments, expeditions and House stay with you.';
  $('flood-go').textContent = `Begin season ${f.season + 1}`;
  story($('island-story'),f.survival,f.tier.label,f.score,'Season '+f.season);
  $('flood').classList.remove('hidden');
  play('flood');
}
$('flood-go').onclick = async () => {
  me = await api('/api/flood/seen', {});
  me = await api('/api/me');
  $('flood').classList.add('hidden');
  renderHud(); renderPanel(); showReport();
};
$('today-close').onclick = closeToday;
$('remind-on').onchange = async () => {
  try { me = await api('/api/reminders', { on: $('remind-on').checked }); } catch (e) { $('remind-on').checked = !$('remind-on').checked; }
  $('remind-note').textContent = me.reminders ? 'One email a day at most, only if you haven\'t played yet that morning. Every email has an unsubscribe link.' : 'No emails.';
};

const HOUSE_SHORT = { atlas: 'Atlas', gadeirus: 'Gadeirus', mneseus: 'Mneseus', azaes: 'Azaes' };
function renderDragon() {
  const d = me.dragon, el = $('dragon');
  if (!d) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  el.style.setProperty('--season', `${Math.round(100 * d.day / d.days)}%`); // a thin line along the bottom: how far into the season
  const t = nextThreat();
  const small = innerWidth < 430;
  const w = me.seaWall || { height: 0, thick: 0 };
  const wallText = `${w.height}${w.thick > 1 ? ` ×${w.thick}` : ''}`;
  if (t.flood) {
    const ok = wallReady(t);
    el.innerHTML = `☄ <b>Day ${d.day}${small ? '/' : ' of '}${d.days}</b> · <b>The Great Flood</b> ${d.floodIn === 1 ? 'at dawn' : `in ${d.floodIn}${small ? 'd' : ' days'}`}: ${t.words}` +
      ` · your wall <b>${wallText}</b>${ok ? ' ✓' : w.height >= t.need ? ` (needs ${t.thick} thick)` : ''}`;
    el.classList.add('near');
    el.classList.toggle('urgent', d.floodIn <= 1 && !ok);
    return;
  }
  const when = t.inDays === 1 ? (small ? 'tomorrow' : 'tomorrow at dawn') : small ? `in ${t.inDays}d` : `in ${t.inDays} days`;
  const where = t.cataclysm ? (small ? ' · all' : ' on every House') : t.houses ? ` on ${t.houses.map((h) => HOUSE_SHORT[h]).join(' & ')}` : small ? '' : ', place unknown';
  if (t.spared) {
    el.innerHTML = small
      ? `☄ <b>Day ${d.day}/${d.days}</b> · ${t.label} ${when} · not on you ✓`
      : `☄ <b>Day ${d.day} of ${d.days}</b> · ${t.label} ${when}${where} · the omens say your House is spared`;
    el.classList.remove('near', 'urgent');
    return;
  }
  const ready = wallReady(t);
  const tail = ready === null ? (small ? ' · <u>test</u>' : ' · <u>test your defences</u>')
    : ready ? ` · your wall <b>${wallText}</b> ✓` : ` · your wall <b>${wallText}</b>${t.thick > 1 && w.height >= t.need ? ` (needs ${t.thick} thick)` : ''}`;
  el.innerHTML = `☄ <b>Day ${d.day}${small ? '/' : ' of '}${d.days}</b> · ${t.label} ${when}${where}: ${t.words}${tail}` +
    (t.cataclysm && t.inDays <= 2 && !small ? ' · <u>stores and roofs at risk</u>' : '');
  el.classList.toggle('near', (t.inDays <= 2 && ready !== true) || (t.cataclysm && t.inDays <= 2));
  // The day before a wave, with the wall short: the bar pulses and a tap goes straight to raising the wall.
  const urgent = t.inDays === 1 && ready === false;
  el.classList.toggle('urgent', urgent);
  if (urgent) el.innerHTML += me.resources.stone >= (me.seawallCost || 4) ? ' · <u>tap to raise it</u>' : ' · <u>gather stone</u>';
}
$('dragon').onclick = () => {
  const t = nextThreat();
  if ($('dragon').classList.contains('urgent')) return doNext(me.resources.stone >= (me.seawallCost || 4) ? 'fortify' : 'gather');
  if (t && !t.spared) return rehearse();
  codexPage = 0; renderCodex(); $('codex').classList.remove('hidden');
};

// Test my defences: run the next disaster (or the Flood) against the settlement as it stands. Changes nothing.
async function rehearse(flood = false) {
  try {
    say($('plot-msg'), 'Rehearsing…');
    const r = await api('/api/rehearse', { flood });
    say($('plot-msg'), '');
    const t = nextThreat();
    rehearsedK = rehearsalKey(flood || !t || t.flood ? 'flood' : t.k);
    try { localStorage.setItem('megalithRehearsed', rehearsedK); } catch {}
    raidUI.playStrike(r, icons());
  } catch (e) { say($('plot-msg'), e.message, true); say($('panel-msg'), e.message, true); }
}
window.addEventListener('megalith:open-plot', () => { $('plot').classList.remove('hidden'); renderPlot(); });


function renderPanel() {
  const info = $('tile-info'), acts = $('tile-actions');
  if (!selected) {
    info.innerHTML = '<span class="label">Tap the island</span> to look around. Your hut has the white ring.' + crewSummary();
    acts.innerHTML = '';
    wireCrewLinks();
    return;
  }
  const t = world.tiles[selected.y * world.size + selected.x];
  const terrain = world.terrain[t];
  const region = world.houses.find((h) => h.id === regionOf(selected.x, selected.y));
  const shore=world.shores?.find(a=>Math.hypot(a.x-selected.x,a.y-selected.y)<3.5);
  if(shore&&me.civ){info.textContent=shore.name;acts.innerHTML='<button>Plan voyage</button>';acts.firstChild.onclick=()=>openCouncil(1);return;}
  const plotHere = world.plots.find((p) => p.x === selected.x && p.y === selected.y);
  const workHere = (world.works || []).find((w) => w.x === selected.x && w.y === selected.y);
  if (workHere) { renderWorkPanel(workHere); return; }
  const expHere = (world.expeditions || []).find((e) => e.x === selected.x && e.y === selected.y);
  if (expHere) { renderExpeditionPanel(expHere); return; }
  const crew = world.crews.find((c) => c.x === selected.x && c.y === selected.y);
  const wet = terrain.yields === 'food' && riversideAt(selected.x, selected.y);
  const NOTHING = { grass: 'Nothing to gather: meadows are where homes stand.', sand: 'Nothing to gather: the sea takes beaches first.',
    peak: 'Nothing to gather, but the Priesthood builds on high ground.', water: 'The sea. Nothing to gather.' };
  const yields = terrain.yields ? `Gives <b>${RES_LABEL[terrain.yields].toLowerCase()}</b>.${wet ? ` <span class="river-note">Riverside: +${Math.round((world.riverBonus || 0.5) * 100)}% food.</span>` : ''}`
    : `${NOTHING[world.tiles[selected.y * world.size + selected.x]] || 'Nothing to gather.'}${plotHere ? '' : ' <span class="hint">Crews work fields, forests, quarries and orichalcum seams.</span>'}`;
  info.innerHTML = `<span class="label">${terrain.label}</span> · ${region.name} lands · ${selected.x},${selected.y}<br>${yields}` +
    (plotHere && plotHere.npc ? `<br><b>${escapeHtml(plotHere.name)}</b>. Rebuilt and restocked every dawn. Topple its banner to find what the priests are hiding.` : '') +
    (plotHere && !plotHere.npc ? `<br>Home of <b>${escapeHtml(plotHere.name)}</b>.` : '') +
    (crew ? `<br>${crew.villagers} ${crew.villagers === 1 ? 'villager' : 'villagers'} working here.` : '');
  acts.innerHTML = '';
  if (plotHere && plotHere.id !== me.id) {
    acts.innerHTML = '<p id="raid-check" class="hint">Checking…</p>';
    api('/api/raid/check', { target: plotHere.id }).then((r) => {
      if (!$('raid-check')) return;
      if (!r.ok) { $('raid-check').textContent = r.reason; return; }
      const price = r.cost ? `1 move · ${r.cost.timber} timber · ${r.cost.food} food · 5 shots` : '1 move · 5 shots';
      acts.innerHTML = (plotHere.npc
        ? `<button id="raid-go">Storm the stronghold <small>${r.practice ? 'practice: free and unlimited for admins' : price}</small></button>`
        : `<button id="raid-go">Raid ${escapeHtml(plotHere.name)}'s settlement <small>${price}</small></button>`) +
        (r.practice ? '' : `<p class="hint">${r.rebuild ? 'That includes 30 timber to rebuild your wrecked catapult. ' : ''}If their defenders wreck your catapult you come home with nothing: retreat in time and you keep what you took.</p>`);
      $('raid-go').onclick = async () => {
        try { await raidUI.startRaid(plotHere.id, icons()); me = await api('/api/me'); renderHud(); }
        catch (e) { say($('panel-msg'), e.message, true); }
      };
    }).catch(() => {});
    return;
  }
  if (plotHere && plotHere.id === me.id) {
    const wk = me.work;
    const exs = (world.expeditions || []).filter((e) => e.house === me.house);
    const exLink = (ex) => {
      const st = (me.expeditions || []).find((e) => e.id === ex.id);
      return `<button class="crew-link" data-x="${ex.x}" data-y="${ex.y}">Expedition: ${ex.title} <small>${st && st.status === 'done' ? 'explored' : st && st.status === 'active' ? 'under way' : 'unexplored'} →</small></button>`;
    };
    acts.innerHTML = crewSummary() + (wk ? `<button class="crew-link" data-x="${wk.x}" data-y="${wk.y}">Your House's megalith: ${wk.stones} stones <small>${wk.next ? wk.next.name : 'finished'} →</small></button>` : '') +
      exs.map(exLink).join('');
    wireCrewLinks();
    return;
  }
  if (terrain.yields && region.id !== me.house && me.house) {
    // Someone else's land: say so, and offer the nearest square of the same kind at home.
    const n = world.size, home = world.plots.find((p) => p.id === me.id) || { x: selected.x, y: selected.y };
    let best = null;
    for (let i = 0; i < n * n; i++) {
      const x = i % n, y = (i / n) | 0;
      if (world.tiles[i] !== world.tiles[selected.y * n + selected.x] || regionOf(x, y) !== me.house) continue;
      const d = Math.hypot(x - home.x, y - home.y);
      if (!best || d < best.d) best = { x, y, d };
    }
    const mine = world.houses.find((h) => h.id === me.house);
    acts.innerHTML = `<p class="hint">This is ${region.name} land. Crews can only work in your own House's lands (${mine.name}).</p>` +
      (best ? `<button class="crew-link" data-x="${best.x}" data-y="${best.y}">The nearest ${terrain.label.toLowerCase()} in your lands <small>→</small></button>` : '');
    wireCrewLinks();
    return;
  }
  if (terrain.yields && region.id === me.house) {
    const mine = me.crews.find((c) => c.x === selected.x && c.y === selected.y);
    const max = me.idle + (mine ? mine.villagers : 0);
    const res = RES_LABEL[terrain.yields].toLowerCase();
    if (!mine && max === 0) {
      acts.innerHTML = `<p class="hint">All ${me.villagers} of your villagers are working. Call a crew home, shrink one, or recruit more to work here.</p>` + crewSummary();
      wireCrewLinks();
      return;
    }
    crewSize = mine ? mine.villagers : Math.min(Math.max(1, crewSize ?? max), max);
    const label = () => {
      if (!mine) return `Start crew <small>1 move · about +${crewSize * 6} ${res} a day</small>`;
      if (crewSize === 0) return 'Call crew home <small>free</small>';
      if (crewSize === mine.villagers) return `Crew working <small>about +${crewSize * 6} ${res} a day</small>`;
      return `Change crew to ${crewSize} <small>free · about +${crewSize * 6} ${res} a day</small>`;
    };
    acts.innerHTML = `<p class="hint">${mine ? 'Your crew. Change its size or call it home, free.' : 'Start a crew here.'} ` +
      `${me.idle} of ${me.villagers} villagers free.</p>
      <div class="stepper">
      <button id="less" aria-label="Fewer villagers">−</button><span class="count" id="crew">${crewSize}</span>
      <button id="more" aria-label="More villagers">+</button>
      <button class="go" id="send"></button></div>`;
    const update = () => {
      $('crew').textContent = crewSize;
      $('send').innerHTML = label();
      $('send').disabled = (!mine && me.movesLeft < 1) || (mine && crewSize === mine.villagers);
    };
    const min = mine ? 0 : 1;
    $('less').onclick = () => { crewSize = Math.max(min, crewSize - 1); update(); };
    $('more').onclick = () => { crewSize = Math.min(max, crewSize + 1); update(); };
    $('send').onclick = () => act('/api/gather', { x: selected.x, y: selected.y, villagers: crewSize },
      !mine ? `Your crew heads out. They gather ${res} day and night until you call them home.`
        : crewSize === 0 ? 'Your crew is home. Those villagers are free for another job.'
          : `Crew changed. Now ${crewSize} on this ${terrain.label.toLowerCase()}.`);
    update();
  }
}

// An expedition entrance: what it is, and the way in.
function renderExpeditionPanel(site) {
  const info = $('tile-info'), acts = $('tile-actions');
  const st = (me.expeditions || []).find((e) => e.id === site.id) || { status: 'new' };
  const house = world.houses.find((h) => h.id === site.house);
  const brings = st.reward ? Object.entries(st.reward).map(([k, n]) => `${n} ${k === 'ore' ? 'orichalcum' : k}`).join(', ') : '';
  info.innerHTML = `<span class="label">${site.title}</span> · ${house.name} shore<br>${escapeHtml(st.blurb || '')}` +
    (st.why ? `<p class="exp-why"><b>${st.status === 'done' ? 'You read it:' : 'Why go:'}</b> ${escapeHtml(st.why)}</p>` : '') +
    (brings && st.status !== 'done' ? `<p class="hint">You also bring back ${brings}, and a fragment for your Codex. A puzzle of three rooms: it can take a few visits.</p>` : '');
  if (site.house !== me.house) {
    acts.innerHTML = '<p class="hint">Another House\'s way in. Your House has its own: tap your hut to find it.</p>';
    return;
  }
  const label = st.status === 'new' ? 'Set out <small>1 move · can be finished any day</small>'
    : st.status === 'active' ? 'Go back in <small>free</small>' : 'Walk the halls again <small>explored</small>';
  acts.innerHTML = `<button id="exp-go">${label}</button>`;
  $('exp-go').disabled = st.status === 'new' && me.movesLeft < 1;
  $('exp-go').onclick = async () => {
    try {
      await openExpedition(site.id, async () => { me = await api('/api/me'); renderHud(); renderPanel(); });
    } catch (e) { say($('panel-msg'), e.message, true); }
  };
}

// A House's megalith: progress, what each stage gives, and the haul button for your own House.
function renderWorkPanel(wk) {
  const info = $('tile-info'), acts = $('tile-actions');
  const house = world.houses.find((h) => h.id === wk.house);
  const mine = me.house === wk.house && me.work;
  const w = mine ? me.work : wk;
  const stages = (me.work && me.work.stages) || [];
  const next = stages[w.stage];
  const prevAt = w.stage ? stages[w.stage - 1].at : 0;
  const pct = next ? Math.round(100 * (w.stones - prevAt) / (next.at - prevAt)) : 100;
  info.innerHTML = `<span class="label">The megalith of the ${house.name}</span><br>${w.stones} great ${w.stones === 1 ? 'stone' : 'stones'} hauled` +
    (next ? ` · ${next.at - w.stones} more to finish ${next.name.toLowerCase()}` : ' · finished') +
    `<div class="bar"><i style="width:${pct}%"></i></div>`;
  const list = '<ul class="stages">' + stages.map((st, i) =>
    `<li class="${i < w.stage ? 'done' : i === w.stage ? 'now' : ''}"><b>${st.name}</b> <small>(${st.at})</small><br>${st.gives}</li>`).join('') + '</ul>';
  let html = '';
  if (mine) {
    html += `<button id="haul">Haul a great stone <small>1 move · ${Object.entries(me.haulCost).map(([k, n]) => `${n} ${RES_LABEL[k].toLowerCase()}`).join(' · ')}</small></button>`;
    const pc = me.partyCost;
    html += `<button id="party" class="secondary">${me.partyReady ? 'Send a work party' : 'Work party is out until dawn'} <small>no move · once a day · ${pc.stone} stone · ${pc.timber} timber · ${pc.food} food</small></button>`;
    if (me.work.top.length) html += '<p class="hint">Most stones: ' + me.work.top.map((t) => `${escapeHtml(t.name)} ${t.hauled}`).join(' · ') + `. You: ${me.hauled}.</p>`;
    html += `<details class="stage-box"${w.stones ? '' : ' open'}><summary>What each stage gives the House</summary>${list}</details>`;
  } else {
    html += '<p class="hint">Another House\'s work. Only its own people can raise it.</p>' + list;
  }
  acts.innerHTML = html;
  if (mine) {
    $('haul').disabled = me.movesLeft < 1 || Object.entries(me.haulCost).some(([k, n]) => me.resources[k] < n);
    $('haul').onclick = async () => {
      await act('/api/haul', {}, 'Your villagers drag the stone on rollers to the site. The House is a step closer.');
      await refreshWorld();
    };
    const pc = me.partyCost, r = me.resources;
    $('party').disabled = !me.partyReady || r.stone < pc.stone || r.timber < pc.timber || r.food < pc.food;
    // Say what's missing rather than leaving a grey button to puzzle over.
    const short = (cost) => Object.entries(cost).filter(([k, n]) => (r[k] || 0) < n).map(([k, n]) => `${n - Math.floor(r[k] || 0)} more ${RES_LABEL[k].toLowerCase()}`);
    const why = (btn, cost, needsMove) => {
      if (!btn.disabled) return;
      const miss = short(cost);
      const text = needsMove && me.movesLeft < 1 ? 'No moves left. Check Today for the next dawn.' : miss.length ? `Needs ${miss.join(' and ')}.` : '';
      if (text) btn.insertAdjacentHTML('afterend', `<p class="hint why">${text}</p>`);
    };
    why($('haul'), me.haulCost, true);
    if (me.partyReady) why($('party'), pc, false);
    $('party').onclick = async () => {
      await act('/api/haul/party', {}, 'A work party of your people, fed and equipped from your stores, hauls a great stone to the site.');
      await refreshWorld();
    };
  }
}

// A short list of your crews and what they bring in, with a tap to jump to each.
function crewSummary() {
  if (!me || !me.crews) return '';
  const inc = Object.entries(me.income || {}).map(([k, v]) => `+${Math.round(v * 24)} ${RES_LABEL[k].toLowerCase()}`).join(' · ');
  const working = me.crews.filter((c) => c.villagers > 0);
  if (!working.length) return `<div class="crews"><b>No crews working.</b> Tap <b>Gather supplies</b> below to put your villagers to work.</div>`;
  return `<div class="crews"><b>Your crews</b> <span class="hint">${inc} a day · ${me.idle} free</span>` +
    working.map((c) => `<button class="crew-link" data-x="${c.x}" data-y="${c.y}">${c.villagers} on ${c.label.toLowerCase()} <small>about +${c.villagers * 6} ${RES_LABEL[c.res].toLowerCase()} a day</small></button>`).join('') +
    '</div>';
}
function wireCrewLinks() {
  document.querySelectorAll('.crew-link').forEach((b) => {
    b.onclick = () => jumpTo(Number(b.dataset.x), Number(b.dataset.y));
  });
}

let riverSet = null;
function riversideAt(x, y) {
  if (!riverSet) {
    riverSet = new Set();
    for (const p of world.rivers || []) for (const [a, b] of p) for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) riverSet.add(`${a + dx},${b + dy}`);
  }
  return riverSet.has(`${x},${y}`);
}

function regionOf(x, y) {
  const n = world.size, left = x < n / 2, upper = y < n / 2;
  if (upper && left) return 'atlas';
  if (upper && !left) return 'gadeirus';
  if (!upper && !left) return 'mneseus';
  return 'azaes';
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const STEP_FOR_ACTION = { '/api/wall-plan':'build', '/api/fortify':'build', '/api/gather': 'gather', '/api/block': 'build', '/api/recruit': 'recruit' };

async function act(path, data, okText) {
  try {
    const movesBefore = me ? me.movesLeft : 0;
    const firstHome = me?.tutorial?.step==='home';
    const previousBlocks=me?.blocks||[];
    me = await api(path, data || {});
    const additions=['/api/block','/api/repair','/api/fortify'].includes(path)?newCells(previousBlocks,me.blocks):[];
    if (movesBefore > 0 && me.movesLeft === 0 && !me.tutorial) {
      setTimeout(() => toast('A full day\'s work', 'Open Today to play at the harbour. Practice costs no moves or supplies.'), 900);
    }
    play({ '/api/block': 'build', '/api/fortify': 'splash', '/api/haul': 'haul', '/api/haul/party': 'haul', '/api/gather': 'knock', '/api/recruit': 'recruit' }[path] || 'ui');
    say($('panel-msg'), okText);
    say($('plot-msg'), '');
    if(firstHome && path==='/api/block' && me.tutorial?.step!=='home') $('plot').classList.add('hidden');
    if (me.tutorial && me.tutorial.step === STEP_FOR_ACTION[path]) {
      me = await api('/api/tutorial', {});
      if (STEP_FOR_ACTION[path] === 'build') $('plot').classList.add('hidden');
    }
    renderHud(); renderPanel(); renderKeeper();
    if (!$('plot').classList.contains('hidden')) renderPlot(additions);
    // A word over the island where it happened.
    if (me.plot && path === '/api/fortify') { floatText(me.plot.x, me.plot.y, `sea wall ${me.seaWall ? me.seaWall.height : ''}`, '#e8d9c0'); burst(me.plot.x, me.plot.y, 'wall'); }
    if (me.plot && path === '/api/recruit') { floatText(me.plot.x, me.plot.y, '+1 villager', '#b8e07a'); burst(me.plot.x, me.plot.y, 'recruit'); }
    if (me.plot && path === '/api/block') burst(me.plot.x, me.plot.y, 'build');
    if (me.work && (path === '/api/haul' || path === '/api/haul/party')) { floatText(me.work.x, me.work.y, '+1 great stone', '#ffd770'); burst(me.work.x, me.work.y, 'haul'); }
    if (path === '/api/gather' && data) { floatText(data.x, data.y, `${data.villagers} at work`, '#b8e07a'); burst(data.x, data.y, 'gather'); }
  } catch (e) { play('fail'); say($('panel-msg'), e.message, true); say($('plot-msg'), e.message, true);
    if(me?.tutorial?.guided)say($('keeper-msg'),e.message,true);
  }
}

// Words that rise from a square of the island and fade, drawn with the map.
const floaters = [];
// ---------- who else is on the island ----------
// Each page reports the tile it is looking at (the tapped square, else the middle of the view); everyone sees a
// little cloaked figure for every other player, gliding to wherever they look.
let liveWs = null, lastLookSent = '', others = new Map();
const houseHex = (h) => (world && world.houses.find((x) => x.id === h) || {}).color || '#e8d9c0';
function lookTile() {
  if (selected) return [selected.x, selected.y];
  const a = cam.x / (TW / 2), b = cam.y / (TH / 2);
  return [Math.round((a + b) / 2), Math.round((b - a) / 2)];
}
function reportLook() {
  if (!liveWs || liveWs.readyState !== 1 || !me || !me.house || !world || document.hidden) return;
  const [x, y] = lookTile();
  const k = `${x},${y}`;
  if (k === lastLookSent) return;
  lastLookSent = k;
  liveWs.send(JSON.stringify({ type: 'look', x, y }));
}
setInterval(reportLook, 1500);
function setPresence(list) {
  const now = performance.now(), keep = new Map();
  for (const p of list) {
    if (me && p.pid === me.id) continue;
    const o = others.get(p.pid);
    const [tx, ty] = [p.x, p.y];
    if (o) { o.fx = o.x; o.fy = o.y; o.tx = tx; o.ty = ty; o.t0 = now; o.name = p.name; o.house = p.house; keep.set(p.pid, o); }
    else keep.set(p.pid, { x: tx, y: ty, fx: tx, fy: ty, tx, ty, t0: now - 2000, name: p.name, house: p.house, born: now });
  }
  others = keep;
  const n = others.size;
  $('online').classList.toggle('hidden', !n);
  $('online').innerHTML = n ? `<i></i>${n} here` : '';
  $('online').title = n ? `On the island now: ${[...others.values()].map((o) => o.name).join(', ')}` : '';
  requestMapDraw();
}
$('online').addEventListener('click', (e) => {
  e.stopPropagation();
  const names = [...others.values()].map((o) => `${o.name} (${(world.houses.find((h) => h.id === o.house) || {}).name || o.house})`);
  if (names.length) toast(`${names.length} on the island now`, names.join(', '));
});
const walking0 = (o, t) => t - o.t0 < 1400;
function drawOthers(t) {
  for (const o of others.values()) {
    const k = Math.min(1, (t - o.t0) / 1400), e = k * k * (3 - 2 * k); // ease along over 1.4 s
    o.x = o.fx + (o.tx - o.fx) * e; o.y = o.fy + (o.ty - o.fy) * e;
    const ix = Math.floor(o.x), iy = Math.floor(o.y);
    const hgt = HEIGHT[world.tiles[Math.max(0, Math.min(world.size - 1, iy)) * world.size + Math.max(0, Math.min(world.size - 1, ix))]] || 0;
    const onHut = !walking0(o, t) && world.plots.some((p) => p.x === o.tx && p.y === o.ty);
    const [cx0, cy0] = iso(o.x, o.y), cy = cy0 - hgt + TH / 2 + (onHut ? 4 : 0), cx = cx0 + (onHut ? 11 : 0); // stand beside a hut, not in it
    const walking = k < 1, bob = walking ? Math.abs(Math.sin(t / 110)) * 1.5 : 0;
    const col = houseHex(o.house);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(cx, cy + 1, 4, 1.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = col; ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t / 400); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(cx, cy + 1, 7, 3, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = col; ctx.fillRect(Math.round(cx - 2), Math.round(cy - 6 - bob), 5, 6);       // cloak
    ctx.fillStyle = '#e8c9a0'; ctx.fillRect(Math.round(cx - 1), Math.round(cy - 9 - bob), 3, 3); // head
    ctx.fillStyle = '#6b4a2a'; ctx.fillRect(Math.round(cx + 3), Math.round(cy - 10 - bob), 1, 10); // staff
    if (cam.zoom >= 1.3) {
      ctx.save(); ctx.font = `${Math.max(5, 9 / Math.sqrt(cam.zoom))}px Georgia, serif`; ctx.textAlign = 'center';
      ctx.lineWidth = 2 / cam.zoom; ctx.strokeStyle = 'rgba(20,12,8,.85)'; ctx.strokeText(o.name, cx, cy - 13 - bob);
      ctx.fillStyle = '#f3e6cf'; ctx.fillText(o.name, cx, cy - 13 - bob); ctx.restore();
    }
  }
}

// Your crews at work: now and then one of them sends up what it's bringing in, so the island feels productive.
setInterval(() => {
  if (document.hidden || !me || !world || !me.crews || COVERS.some((id) => { const el = document.getElementById(id); return el && !el.classList.contains('hidden'); })) return;
  const busy = me.crews.filter((c) => c.villagers > 0 && c.res);
  if (!busy.length || me.storeCap && busy.every((c) => me.resources[c.res] >= me.storeCap)) return;
  const c = busy[Math.floor(Math.random() * busy.length)];
  // This crew's share of what that resource brings in (bonuses included).
  const weight = (x) => x.villagers * (x.river ? 1.5 : 1);
  const total = busy.filter((x) => x.res === c.res).reduce((a, x) => a + weight(x), 0);
  const per = ((me.income && me.income[c.res]) || 0) * weight(c) / total;
  if (!per) return;
  floatText(c.x, c.y, `+${Math.round(per * 24)} ${RES_LABEL[c.res].toLowerCase()} a day`, { food: '#d8e07a', stone: '#e0ddd5', timber: '#d8b27a', ore: '#ffd36a' }[c.res]);
}, 25000);

// Little bursts on the map when something happens there.
const mapFx = new Particles();

function burst(x, y, kind) {
  const [cx, cy0] = iso(x, y), cy = cy0 - HEIGHT[world.tiles[y * world.size + x]];
  const by = cy + TH / 2;
  if (kind === 'wall') { mapFx.emit('splash', cx, by, 18); mapFx.emit('spray', cx, by, 8); }
  else if (kind === 'build') { mapFx.emit('dust', cx, by, 10, 0.8); }
  else if (kind === 'gather') { mapFx.emit('dust', cx, by, 6, 0.6); }
  else if (kind === 'haul') { mapFx.emit('dust', cx, by, 14); mapFx.emit('gold', cx, by - 8, 12); }
  else if (kind === 'recruit') { mapFx.emit('gold', cx, by - 6, 10, 0.8); }
  requestMapDraw();
}

function floatText(x, y, text, color) {
  floaters.push({ x, y, text, color, born: performance.now() });
  requestMapDraw();
}

$('btn-fortify').onclick = async () => {
  await act('/api/fortify', {}, null);
  const w = me.seaWall || { height: 0, thick: 0 }, t = nextThreat();
  const need = t && t.kind === 'surge' ? ` The ${t.flood ? 'Great Flood' : 'next wave'} is ${t.words}${t.thick > 1 ? ` and needs it ${t.thick} thick` : ''}.` : '';
  if (!$('panel-msg').classList.contains('err')) say($('panel-msg'), `Your sea wall stands ${w.height} high${w.thick > 1 ? `, ${w.thick} thick` : ''}, on the sea side of your settlement.${need}`);
};
$('btn-recruit').onclick = () => {
  // No room for another villager: take them straight to building a home.
  if (me.villagers >= me.housing) {
    plotTool = 'home'; $('plot').classList.remove('hidden'); renderPlot();
    say($('plot-msg'), `Every home is full (${me.villagers} of ${me.housing}). A home makes room for 2 more: tap a lit square to build one.`);
    return;
  }
  if (me.storeCap && me.nextRecruitCost > me.storeCap && me.resources.food < me.nextRecruitCost) {
    plotTool = 'granary'; $('plot').classList.remove('hidden'); renderPlot();
    say($('plot-msg'), `The next villager needs ${me.nextRecruitCost} food, but your stores only hold ${me.storeCap}. Each granary holds 100 more: tap a lit square to build one.`);
    return;
  }
  if (me.resources.food < me.nextRecruitCost) { say($('panel-msg'), `The next villager needs ${me.nextRecruitCost} food; you have ${Math.floor(me.resources.food)}. Put more villagers on the fields.`, true); return; }
  act('/api/recruit', {}, 'A new villager joins you.');
};
$('btn-plot').onclick = () => { $('plot').classList.remove('hidden'); renderPlot(); };
$('plot-close').onclick = () => $('plot').classList.add('hidden');

function flashOpen() {
  $('plot-grid').querySelectorAll('div.ground').forEach((c) => { c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); });
}

function renderPlot(additions=[]) {
  $('town-walk').hidden=!!me.tutorial||!me.civ;
  $('town-walk').textContent='Visit village · '+me.villagers+' villagers · '+me.idle+' idle ›';
  const firstHome=me.tutorial?.step==='home';
  $('plot').classList.toggle('first-home',firstHome);
  if(firstHome)plotTool='home';
  const stage=me.civ?.stage||1;
  const art=k=>cityAsset(me.house,stage,k);
  const title=$('plot').querySelector('h2');
  title.className='stage-heading';
  title.innerHTML='<img alt="" src="'+art('landmark')+'"><span><small>House of '+styles[me.house].name+' · '+numerals[stage]+'</small>'+escapeHtml(me.civ?.stageName||'Settlement')+'</span>';
  title.style.setProperty('--trim',styles[me.house].highlight);
  const kinds = Object.entries(world.buildings).filter(([, b]) => !b.fixed && !b.ruin);
  kinds.push(['clear', { label: 'Clear', icon: '✕', cost: {}, job: 'Remove a building. Full refund within 5 minutes of building it; after that, nothing back (ruins give 3 stone).' }]);
  $('palette').innerHTML = kinds.map(([k, b]) => {
    const cost = Object.entries(b.cost).map(([r, n]) => `${n} ${RES_LABEL[r].toLowerCase()}`).join(', ');
    const pic = k === 'clear' ? '✕ ' : `<img src="${art(k)}" alt="">`;
    const have = me.blocks.filter((x) => x.kind === k).length;
    const atLimit = b.limit && have >= b.limit;
    const short = Object.entries(b.cost).some(([r, n]) => (me.resources[r] || 0) < n);
    const note = atLimit ? `built ${have} of ${b.limit}` : cost;
    return `<button data-k="${k}" class="${k === plotTool ? 'sel' : ''}${atLimit || short ? ' dim' : ''}">${pic}${b.label}${note ? `<small>${note}</small>` : ''}</button>`;
  }).join('');
  $('palette').querySelectorAll('button').forEach((b) => { b.onclick = () => { plotTool = b.dataset.k; renderPlot(); }; });
  const sel = plotTool === 'clear' ? null : world.buildings[plotTool];
  $('build-info').textContent = sel ? `${sel.label}: ${sel.job}${sel.hp ? ` Strength ${sel.hp}${sel.flammable ? ', burns' : ''}.` : sel.protected ? ' Can\'t be damaged.' : ''}` : 'Tap a building to remove it.';
  const granaries = me.blocks.filter((b) => b.kind === 'granary').length;
  $('town-stats').textContent = `Housing ${me.villagers} of ${me.housing} villagers · gathering +${Math.round(me.gatherBonus * 100)}%` +
    ` · stores hold ${me.storeCap || 150} each · ${granaries * 50} food safe from raids`;
  // How a raider would find this settlement: towers shoot back, stone soaks up shots, timber burns.
  const n = (k) => me.blocks.filter((b) => b.kind === k).length;
  const towers = n('tower'), stoneW = n('wall_stone'), timberW = n('wall_timber'), temple = n('temple');
  const score = towers * 3 + stoneW * 2 + timberW + temple * 2;
  const rating = score >= 24 ? ['A fortress', 'strong'] : score >= 12 ? ['Well defended', 'good'] : score >= 5 ? ['Lightly defended', 'ok'] : ['Open to raiders', 'weak'];
  $('town-defence').innerHTML = `<b class="def ${rating[1]}">${rating[0]}</b> · ${towers} ${towers === 1 ? 'tower shoots' : 'towers shoot'} back · ${stoneW} stone ${stoneW === 1 ? 'wall' : 'walls'} · ${timberW} timber` +
    (towers === 0 ? ' <span class="hint">· tip: a tower or two makes raiders pay</span>' : '');
  // The sea, on the side it comes from, and what is coming next: test the settlement against it from here.
  const side = (me.dragon && me.dragon.side) || 'left';
  $('plot-sea').className = `plot-sea ${side}`;
  $('plot-sea').title = `The sea is on this side. Waves come in from here.`;
  const t = nextThreat();
  if (t) {
    const when = t.inDays === 1 ? 'tomorrow' : `in ${t.inDays} days`;
    const w = me.seaWall || { height: 0, thick: 0 };
    const wallNote = t.kind === 'surge' ? ` Your sea wall stands <b>${w.height}</b>${w.thick > 1 ? `, ${w.thick} thick` : ''}${wallReady(t) ? ' ✓' : ''}.` : '';
    $('plot-threat').innerHTML = `<p><b>${t.flood ? 'The Great Flood' : t.label}</b> ${when}: ${t.words}.${t.spared ? ' The omens say it spares your House.' : ''}${wallNote}</p>` +
      `<p class="hint">${t.defence || ''}</p><button id="plot-test" type="button">Test my defences <small>free · changes nothing</small></button>`;
    $('plot-test').onclick = () => rehearse(!!t.flood);
    const plan=me.wallPlan;
    if(plan) {
      const limit=me.tutorial?.guided ? 2 : 6;
      const count=Math.min(plan.spots.length,Math.floor(me.resources.stone/me.seawallCost),limit);
      const box=document.createElement('div');box.className='wall-plan';
      box.innerHTML=`<b>${plan.target} · ${plan.height} high × ${plan.width} thick</b>
        <progress max="${plan.height*plan.width}" value="${plan.height*plan.width-plan.missing}"></progress>
        <small>${plan.missing ? plan.missing+(plan.missing===1?' block':' blocks')+' left · '+plan.missing*me.seawallCost+' stone' : 'Wall complete · rehearse to see how it holds.'}${plan.blocked?' · Clear buildings in the wall path.':''}</small>`;
      if(count) {
        const build=document.createElement('button');build.textContent='Build '+count+' wall '+(count===1?'block':'blocks')+' · '+(count*me.seawallCost)+' stone';
        build.onclick=async()=>{ build.disabled=true;try{await act('/api/wall-plan',{count},'The sea wall rises.');}finally{build.disabled=false;} };
        box.append(build);
      }
      $('plot-threat').append(box);
    }
  } else $('plot-threat').innerHTML = '';
  // Putting back what fell (timber), and bracing the wall blocks a quake could topple (orichalcum).
  {
    const fallen = me.fallen || [], loose = me.looseWalls || 0, r = me.resources;
    const canFix = Math.min(fallen.length, Math.floor(r.timber / (me.repairCost || 3))), canBrace = Math.min(loose, Math.floor(r.ore / (me.braceCost || 1)));
    $('plot-fix').innerHTML =
      (fallen.length ? `<button id="plot-repair" type="button"${canFix ? '' : ' disabled'}>Put back ${canFix || fallen.length} fallen ${(canFix || fallen.length) === 1 ? 'building' : 'buildings'} <small>${(canFix || fallen.length) * (me.repairCost || 3)} timber${canFix && canFix < fallen.length ? ` · ${fallen.length - canFix} more wait for timber` : canFix ? '' : ` · you have ${Math.floor(r.timber)}`} · marked by rubble</small></button>` : '') +
      (loose ? `<button id="plot-brace" type="button" class="secondary"${canBrace ? '' : ' disabled'}>Brace ${canBrace || loose} wall ${(canBrace || loose) === 1 ? 'block' : 'blocks'} against earthquakes <small>${(canBrace || loose) * (me.braceCost || 1)} orichalcum${canBrace ? '' : ` · you have ${Math.floor(r.ore)}`} · ${loose} could topple</small></button>` : '');
    if ($('plot-repair')) $('plot-repair').onclick = () => act('/api/repair', {}, 'Your villagers put the fallen buildings back up.');
    if ($('plot-brace')) $('plot-brace').onclick = () => act('/api/brace', {}, 'Orichalcum clamps hold those blocks fast. No earthquake will bring them down.');
  }
  const braced = new Set(me.blocks.filter((b) => b.braced).map((b) => `${b.bx},${b.by}`));
  const fell = Object.fromEntries((me.fallen || []).map((b) => [`${b.bx},${b.by}`, b.kind]));
  const teach = me.tutorial && me.tutorial.step === 'build';
  if (teach && plotTool === 'wall_stone') $('build-info').innerHTML = '<b class="keeper-inline">Ena:</b> Tap a glowing square on the bottom row to raise your stone wall.';
  if(firstHome) $('build-info').innerHTML='<img alt="" src="'+art('home')+'"><strong>Your first home</strong>Tap a gold square inland. The outer columns are reserved for your sea wall.<br><b>2 stone · 4 timber · no move</b>';
  const at = Object.fromEntries(me.blocks.map((b) => [`${b.bx},${b.by}`, b.kind]));
  const grid = $('plot-grid');
  { const l = daylight(); grid.classList.remove('day', 'dusk', 'night'); grid.classList.add(l.night > 0.5 ? 'night' : l.warm > 0.3 || l.night > 0 ? 'dusk' : 'day'); }
  grid.innerHTML = '';
  for (let by = world.plotH - 1; by >= 0; by--) { // top row first, the ground last
    for (let bx = 0; bx < world.plotW; bx++) {
      const d = document.createElement('div');
      const k = at[`${bx},${by}`];
      // A square you can build on: the ground row, or right on top of something already built.
      const open = !k && (by === 0 || at[`${bx},${by - 1}`]);
      d.className = k || (open ? 'ground' : '');
      const site=firstHome && open && by===0 && bx>=3 && bx<world.plotW-3;
      if(site) {
        d.classList.add('home-site');
        d.tabIndex=0;
        d.setAttribute('role','button');
        d.setAttribute('aria-label','Place home in column '+(bx+1));
        d.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();d.click();}};
      }
      if (open && teach && by === 0) d.classList.add('beckon-cell');
      if (k) { d.dataset.k = k; d.style.backgroundImage = `url("${art(k)}")`; }
      if (k && braced.has(`${bx},${by}`)) d.classList.add('braced');
      const f = !k && fell[`${bx},${by}`];
      if (f) { d.classList.add('fell'); d.style.backgroundImage = `url("${art("rubble")}")`; }
      d.title = k ? world.buildings[k].label + (braced.has(`${bx},${by}`) ? ' (braced)' : '') : f ? `${world.buildings[f].label}: fell. Put it back for ${me.repairCost || 3} timber.` : 'Empty';
      if(k==='workshop'||k==='tower'||k==='observatory'){
        const fx=document.createElement('i');fx.className='building-light';d.append(fx);
      }
      d.dataset.cell = `${bx},${by}`;
      d.onclick = () => {
        if(firstHome && (!site || plotBusy))return;
        if (k && plotTool !== 'clear') { say($('plot-msg'), `${world.buildings[k].label}: ${world.buildings[k].job}`); return; }
        if (!k && plotTool === 'clear') { say($('plot-msg'), 'Nothing here to clear. Pick a building to place.'); return; }
        if (k && plotTool === 'clear' && at[`${bx},${by + 1}`]) { say($('plot-msg'), 'Clear what sits on top of it first.', true); return; }
        const lim = plotTool !== 'clear' && world.buildings[plotTool].limit;
        if (lim && me.blocks.filter((x) => x.kind === plotTool).length >= lim) { say($('plot-msg'), `You can only have ${lim === 1 ? 'one' : lim} ${world.buildings[plotTool].label.toLowerCase()}${lim === 1 ? '' : 's'}.`, true); return; }
        const b = plotTool !== 'clear' && world.buildings[plotTool];
        if (b && !open) { say($('plot-msg'), 'Build from the ground up: pick one of the lit squares.', true); flashOpen(); return; }
        if (b && b.ground && by > 0) { say($('plot-msg'), `The ${b.label.toLowerCase()} has to sit on the ground row.`, true); return; }
        const short = b && Object.entries(b.cost).filter(([r, n]) => (me.resources[r] || 0) < n);
        if (short && short.length) { say($('plot-msg'), `Not enough for a ${b.label.toLowerCase()}: need ${short.map(([r, n]) => `${n} ${RES_LABEL[r].toLowerCase()}`).join(' and ')}.`, true); return; }
        plotBusy = true;
        act('/api/block', { bx, by, kind: plotTool }, '').then(() => {
          plotBusy = false;
          if (plotTool !== 'clear' && me.blocks.some((c) => c.bx === bx && c.by === by && c.kind === plotTool)) offerUndo(bx, by, plotTool);
          else if (plotTool === 'clear' && lastPlaced && lastPlaced.bx === bx && lastPlaced.by === by) { lastPlaced = null; renderUndo(); }
        });
      };
      grid.appendChild(d);
    }
  }
  if(me.wallPlan){
    const wave=document.createElement('i');wave.className='waterline';
    const next=nextThreat(), incoming=next?.kind==='surge'&&!next.spared&&!next.flood;
    const height=incoming?next.need:me.wallPlan.height;
    wave.style.bottom=(height*100/world.plotH)+'%';
    wave.textContent=(incoming?'Next wave':me.wallPlan.target)+' · '+height;
    grid.append(wave);
  }
  // A few of your villagers going about their day along the ground, one figure for each, up to five.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const tones = ['#c9a27a', '#8d5f3e', '#e0b895', '#6e4a32', '#b07c55'], cloth = ['#7a5a9a', '#5a7a4a', '#9a4a3a', '#4a6a8a', '#a08a4a'];
    for (let i = 0; i < Math.min(5, me.villagers || 0); i++) {
      const w = document.createElement('i');
      w.className = 'walker';
      w.style.cssText = `--dur:${14 + i * 5}s;--delay:${-i * 3.7}s;--skin:${tones[i % 5]};--cloth:${cloth[i % 5]}`;
      grid.appendChild(w);
    }
  }
  for(const cell of additions){
    const tile=grid.querySelector('[data-cell="'+cell+'"]');
    if(!tile||matchMedia('(prefers-reduced-motion: reduce)').matches)continue;
    tile.classList.add('puff');
    const frame=document.createElement('span');
    frame.className='scaffold';
    frame.setAttribute('aria-hidden','true');
    tile.append(frame);
    setTimeout(()=>{frame.remove();tile.classList.remove('puff');},2100);
  }
}


// Drag across the settlement to build a row (or clear several) in one go: each square under your finger is
// tapped in turn, one at a time, as the last one finishes.
let plotBusy = false, painting = null;
$('plot-grid').addEventListener('pointerdown', (e) => { const c = e.target.closest('[data-cell]'); painting = c ? { last: c.dataset.cell } : null; });
$('plot-grid').addEventListener('pointermove', (e) => {
  if (!painting || plotBusy || me.tutorial?.step==='home') return;
  const el = document.elementFromPoint(e.clientX, e.clientY), c = el && el.closest && el.closest('#plot-grid [data-cell]');
  if (!c || c.dataset.cell === painting.last) return;
  painting.last = c.dataset.cell;
  const want = plotTool === 'clear' ? !!c.dataset.k : c.classList.contains('ground');
  if (want) c.click();
});
window.addEventListener('pointerup', () => { painting = null; });
$('plot-grid').style.touchAction = 'pan-y'; // sideways drags build a row; up and down still scroll the sheet

// Put something in the wrong spot? Undo gives it all back for a few minutes.
let lastPlaced = null, undoTimer = null;
function offerUndo(bx, by, kind) {
  lastPlaced = { bx, by, kind, at: Date.now() };
  renderUndo();
  clearInterval(undoTimer);
  undoTimer = setInterval(renderUndo, 15000);
}
function renderUndo() {
  const b = $('plot-undo');
  const live = lastPlaced && Date.now() - lastPlaced.at < 4.5 * 60 * 1000 &&
    me.blocks.some((c) => c.bx === lastPlaced.bx && c.by === lastPlaced.by && c.kind === lastPlaced.kind);
  if (!live) { b.classList.add('hidden'); lastPlaced = null; clearInterval(undoTimer); return; }
  const name = world.buildings[lastPlaced.kind].label.toLowerCase();
  b.textContent = `↶ Undo that ${name} (everything back)`;
  b.classList.remove('hidden');
}
$('plot-undo').onclick = async () => {
  if (!lastPlaced) return;
  const { bx, by, kind } = lastPlaced;
  if (me.blocks.some((c) => c.bx === bx && c.by === by + 1)) { say($('plot-msg'), 'Something sits on top of it now. Clear that first.', true); return; }
  lastPlaced = null;
  await act('/api/block', { bx, by, kind: 'clear' }, '');
  say($('plot-msg'), `The ${world.buildings[kind].label.toLowerCase()} came down. Everything it cost is back in your stores.`);
  renderUndo();
};

function showReport() {
  const away = me.away && Object.keys(me.away.gathered || {}).length ? me.away : null;
  if (me.tutorial || (!me.report.length && !away)) return;
  const hrs = away ? (away.hours >= 48 ? `${Math.round(away.hours / 24)} days` : `${away.hours} ${away.hours === 1 ? 'hour' : 'hours'}`) : '';
  $('report-away').innerHTML = away ? `You were away ${hrs}. Your crews brought in about ` +
    Object.entries(away.gathered).map(([k, n]) => `<b>+${n}</b> ${RES_LABEL[k].toLowerCase()}`).join(', ') + '.' +
    (Object.values(me.resources).some((v) => me.storeCap && v >= me.storeCap) ? ' <span class="warn">Some of your stores are full: build a granary, or spend.</span>' : '') : '';
  $('report-list').innerHTML = me.report.map((r) => {
    const m = r.text.match(/\[replay:(\d+)\]/), st = r.text.match(/\[strike:(\d+)\]/);
    const text = escapeHtml(r.text.replace(/\s*\[(replay|strike):\d+\]/, ''));
    const kind = /raided your/.test(r.text) ? 'bad' : /lost|flooded|burned|shook|ruins/.test(r.text) ? 'warn' : /gift|held|spared|found/.test(r.text) ? 'good' : '';
    const icon = /raided your/.test(r.text) ? '⚔' : kind === 'warn' ? '☄' : kind === 'good' ? '✦' : /hauled|great stone/.test(r.text) ? '◆' : /villager/.test(r.text) ? '☺' : '·';
    return `<li class="${kind}"><i class="ri">${icon}</i>${text}${m ? `<br><button data-replay="${m[1]}">Watch the replay</button>` : ''}${st ? `<br><button data-strike="${st[1]}">Watch what happened</button>` : ''}</li>`;
  }).join('');
  $('report-list').querySelectorAll('button[data-strike]').forEach((b) => {
    b.onclick = async () => { try { raidUI.playStrike(await api(`/api/strike/${b.dataset.strike}`), icons()); } catch (e) { say($('panel-msg'), e.message, true); } };
  });
  $('report-list').querySelectorAll('button[data-replay]').forEach((b) => {
    b.onclick = () => raidUI.replay(Number(b.dataset.replay), icons());
  });
  $('report').classList.remove('hidden');
  if (me.report.some((r) => /lost|flooded|burned|shook/.test(r.text))) play('dragon');
  else if (me.report.some((r) => /raided your/.test(r.text))) play('crumble');
}
$('report-close').onclick = async () => {
  $('report').classList.add('hidden');
  await api('/api/seen', {}).catch(() => {});
};

// ---------- sign-in and joining ----------
$('signin-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const r = await api('/api/login', { email: $('email').value.trim() });
    if (r.devLink) $('signin-msg').innerHTML = `Test mode: <a href="${r.devLink}" style="color:#d9b24c">open your sign-in link</a>`;
    else say($('signin-msg'), 'Check your email for your sign-in link. It works once and expires in 20 minutes.');
  } catch (err) { say($('signin-msg'), err.message, true); }
};

// Before entering the game, frame the whole island in the top half of the screen.
function showIslandBehind() {
  cam.zoom = Math.min(innerWidth / (world.size * TW), innerHeight / (world.size * TH)) * 1.76;
  const [cx, cy] = iso(world.size / 2, world.size / 2);
  cam.x = cx; cam.y = cy + innerHeight * 0.22 / cam.zoom;
  requestMapDraw();
}

// Invites: a link with ?house=…&from=… remembers which House a friend asked you into, through the sign-in email.
{
  const q = new URLSearchParams(location.search);
  if (q.get('house')) {
    try { localStorage.setItem('megalithInvite', JSON.stringify({ house: q.get('house'), from: (q.get('from') || '').slice(0, 24) })); } catch {}
    history.replaceState(null, '', location.pathname);
  }
}
function invite() { try { return JSON.parse(localStorage.getItem('megalithInvite') || 'null'); } catch { return null; } }
$('invite-btn').onclick = async () => {
  const h = world.houses.find((x) => x.id === me.house);
  const url = `${location.origin}/?house=${me.house}&from=${encodeURIComponent(me.name || '')}`;
  const text = `Join me in the ${h.name} on Megalith: Before the Flood. We're raising a megalith before the Dragon returns.`;
  try {
    if (navigator.share) { await navigator.share({ title: 'Megalith: Before the Flood', text, url }); return; }
    await navigator.clipboard.writeText(`${text} ${url}`);
    say($('goals-msg'), 'Invite link copied. Paste it to a friend.');
  } catch { say($('goals-msg'), `Send them this link: ${url}`); }
};

function renderJoin() {
  const people = (id) => (world.plots || []).filter((p) => p.house === id && !p.npc).length;
  const fewest = Math.min(...world.houses.map((h) => people(h.id)));
  const mid = world.size / 2;
  // Directions as the island appears on screen.
  const side = (w) => { if (!w) return ''; const sx = w.x - w.y, sy = w.x + w.y - 2 * mid; return Math.abs(sx) > Math.abs(sy) ? (sx < 0 ? 'west' : 'east') : (sy < 0 ? 'north' : 'south'); };
  $('houses').innerHTML = world.houses.map((h) => {
    const w = (world.works || []).find((x) => x.house === h.id);
    const n = people(h.id);
    const inv = invite();
    const asked = inv && inv.house === h.id;
    return `<button class="house-card${asked ? ' invited' : ''}" data-h="${h.id}" style="--hc:${h.color}">` +
      `<span class="hc-flag"></span><b>${h.name}</b>${asked ? `<em>${inv.from ? `${escapeHtml(inv.from)} invited you` : 'You were invited'}</em>` : n === fewest ? '<em>Needs people</em>' : ''}` +
      `<span class="hc-lore">${h.lore || ''}</span>` +
      `<small>${side(w) ? `The ${side(w)} of the island · ` : ''}${n} ${n === 1 ? 'keeper' : 'keepers'} · megalith ${w ? w.stones : 0} stones</small></button>`;
  }).join('');
  $('houses').querySelectorAll('button').forEach((b) => {
    b.onclick = async () => {
      try {
        me = await api('/api/join', { name: $('name').value, house: b.dataset.h });
        await refreshWorld();
        enterGame();
      } catch (err) { say($('join-msg'), err.message, true); }
    };
  });
}

// ---------- the lobby: games to join, your last results, the leaderboard ----------
let lobbyData = null, lobbyTimer = null, lobbyHouse = null;
const HOUSE_LIST = () => (world && world.houses) || [];
const mmss = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

async function openLobby() {
  try { sessionStorage.removeItem('megalithPlaying'); } catch {}
  for (const id of ['hud', 'panel', 'mapctl', 'join', 'signin', 'plot', 'report', 'flood', 'results', 'keeper', 'goals', 'supplies', 'codex', 'today', 'raids']) if ($(id)) $(id).classList.add('hidden');
  document.querySelectorAll('.news').forEach((n) => n.remove());
  $('minimap').classList.add('hidden');
  showIslandBehind();
  $('lobby').classList.remove('hidden');
  if (!lobbyHouse) { const inv = invite(); lobbyHouse = (inv && inv.house) || (me && me.house) || (HOUSE_LIST()[0] || {}).id; }
  if (!$('lobby-name').value) $('lobby-name').value = (me && me.name) || (me?.guest ? 'Keeper '+me.id : '');
  await refreshLobby();
  clearInterval(lobbyTimer);
  lobbyTimer = setInterval(() => { if (!$('lobby').classList.contains('hidden') && !document.hidden) refreshLobby(); }, 3000);
}
function closeLobby() { clearInterval(lobbyTimer); lobbyTimer = null; lobbyWaiting = false; $('lobby').classList.add('hidden'); }

async function refreshLobby() {
  try { [lobbyData, me] = await Promise.all([api('/api/lobby'), api('/api/me')]); } catch (e) { say($('lobby-msg'), e.message, true); return; }
  // The game you were waiting for has started: in you go.
  if (me.board && me.board.status === 'live' && lobbyWaiting) { lobbyWaiting = false; closeLobby(); await refreshWorld(); enterGame(); return; }
  lobbyWaiting = !!(me.board && me.board.status === 'open');
  if (inGame()) { try { homeFlood = await api('/api/flood/preview'); } catch {} }
  renderLobby();
}
let lobbyWaiting = false, homeFlood = null, homeNew = false;
// In a game that is running: a board that has started, or the island everyone shares.
const inGame = () => !!me && ((me.board && me.board.status === 'live') || (!me.board && !!me.house));

// The card at the top of the home page for a game in progress: where it stands, and one button back into it.
function continueHtml() {
  const b = me.board, d = me.dragon || {};
  const house = (HOUSE_LIST().find((h) => h.id === me.house) || {});
  const clock = me.dayClock;
  const dawn = clock ? ' · '+(clock.final?'Flood':'Dawn')+' in '+countdown(clock.deadline-Date.now()) : '';
  const when = `${b ? b.label : 'Shared island'} · day ${b?.day || d.day} of ${b?.days || d.days}${dawn}`;
  const t = nextThreat();
  const facts = [];
  const guide=seasonGuide(me,world);
  if (guide) facts.push(`<b>Week ${guide.active+1} · ${guide.current.label}</b> · ${guide.current.done}/3 ready. Open Today for chapters.`);
  if (t && !t.flood) facts.push(`<b>${t.label}</b> ${t.inDays <= 0 ? 'today' : t.inDays === 1 ? 'tomorrow' : `in ${t.inDays} days`}: ${t.words}${t.kind === 'surge' ? (wallReady(t) ? '. Your sea wall is ready.' : '. Your sea wall is not ready.') : '.'}`);
  if (d.floodIn != null) facts.push(`<b>The Great Flood</b> in ${d.floodIn} ${d.floodIn === 1 ? 'day' : 'days'}.` + (homeFlood && homeFlood.tier ? ` As you stand: <span class="tier ${homeFlood.tier.id}">${homeFlood.tier.label}</span>.` : ''));
  if (me.work) facts.push(`Your House's megalith: stage <b>${me.work.stage}</b> of 5.`);
  facts.push(`<b>${me.movesLeft}</b> ${me.movesLeft === 1 ? 'move' : 'moves'} left today` + (me.myth && !me.myth.done ? ', and today\'s myth is unread.' : '.'));
  return `<div class="home-continue" style="--hc:${house.color || '#d9b24c'}">` +
    `<p class="home-kicker">Your game</p><h2>${b ? escapeHtml(b.name) : 'The Island'}</h2>` +
    `<p class="home-when">${when}</p>` +
    `<p class="home-who">${escapeHtml(me.name || '')} of the ${escapeHtml(house.name || 'House')}</p>` +
    `<ul>${facts.map((f) => `<li>${f}</li>`).join('')}</ul>` +
    '<button id="home-go" type="button">Continue</button></div>';
}

function seatsHtml(b) {
  return `<div class="lobby-seats">${HOUSE_LIST().map((h) => {
    const here = b.players.filter((p) => p.house === h.id);
    const names = here.map((p) => `${escapeHtml(p.name)}${p.bot ? ` <i>(computer${p.level ? `, ${p.level}` : ''})</i>` : ''}`);
    while (names.length < b.perHouse) names.push('<i>open seat</i>');
    return `<div style="--hc:${h.color}"><b>${escapeHtml(h.name.replace('House of ', ''))}</b><br>${names.join('<br>')}</div>`;
  }).join('')}</div>`;
}

function renderLobby() {
  document.querySelectorAll('.save-game').forEach(el=>el.classList.toggle('hidden',!me.guest));
  $('gift').textContent = (HOUSE_LIST().find(h=>h.id===lobbyHouse)?.gift || '')+' · applies in 28-day games';
  $('long-cycle').classList.toggle('hidden',!!me.house || !!lobbyData?.islandSaved);
  const L = lobbyData; if (!L) return;
  $('home-hello').innerHTML = L.games ? `<div class="lobby-me">Rating ${L.rating} · ${L.games} games · ${L.wins} wins</div>` : '';
  showIdentity();
  const b = me.board;
  // A game in progress comes first, with one button back into it.
  const playing = inGame();
  const saved = L.islandSaved, waiting = b && b.status === 'open';
  $('home-continue').innerHTML = playing ? continueHtml() : saved && !waiting
    ? `<div class="home-continue" style="--hc:${(HOUSE_LIST().find((h) => h.id === saved.house) || {}).color || '#d9b24c'}">` +
      `<p class="home-kicker">Your island settlement</p><h2>The Island</h2><p class="home-who">${escapeHtml(saved.name || '')} of the ${escapeHtml((HOUSE_LIST().find((h) => h.id === saved.house) || {}).name || 'House')}</p>` +
      `<ul><li>Put away while you played, ${saved.buildings} ${saved.buildings === 1 ? 'building' : 'buildings'} and all. Your crews kept working while you were gone, and any disasters that came are waiting in your report.</li></ul>` +
      '<button id="home-island" type="button">Back to the island</button></div>'
    : '';
  if ($('home-go')) $('home-go').onclick = async () => { closeLobby(); await refreshWorld(); enterGame(); };
  if ($('home-island')) $('home-island').onclick = async () => {
    try { await api('/api/board/leave', {}); } catch (e) { say($('lobby-msg'), e.message, true); return; }
    me = await api('/api/me'); closeLobby(); await refreshWorld(); enterGame();
  };
  // Starting another: hidden behind a button while a game is running. A board must be finished or left first;
  // from the island you can go, but the settlement there is given up.
  const onBoard = !!(b && b.status === 'live');
  $('home-newbar').innerHTML = playing ? (onBoard
    ? '<p class="hint">To start another game, finish this one or leave it (Goals, inside the game).</p>'
    : `<button id="home-new" class="secondary" type="button">${homeNew ? 'Hide' : 'Play a game against others'} <small>17 minutes · 35 minutes · four weeks</small></button>`) : '';
  if ($('home-new')) $('home-new').onclick = () => { homeNew = !homeNew; renderLobby(); };
  $('home-island-warn').classList.toggle('hidden', !L.onIsland);
  // Waiting for a game to start.
  if (b && b.status === 'open') {
    const humans = b.players.filter((p) => !p.bot).length;
    $('lobby-mine').innerHTML = `<h2>${escapeHtml(b.name)} · ${b.label}</h2>` +
      `<p>${humans} of ${b.seats} seats taken. ${b.daySecs < 3600 ? `Starts in <b>${mmss(b.startsIn)}</b>, or as soon as it's full.` : `Starts within <b>${Math.ceil(b.startsIn / 3600000)} hours</b> or when full. ${b.createdBy===me.id ? "You can start immediately below." : "You can close this tab and return later."}`} Computer-run players take the empty seats.</p>` +
      seatsHtml(b) + (b.code ? `<p>Invitation code</p><input aria-label="Your invitation code" readonly onclick="this.select()" value="${b.id}-${b.code}"><button id="copy-room" class="secondary">Copy invitation</button>` : '') +
      (b.createdBy === me.id ? '<button id="lobby-start">Start now with computer players</button>' : '') +
      '<button id="lobby-leave" class="secondary">Leave this game</button>';
    $('lobby-new').classList.add('hidden');
    if ($('copy-room')) $('copy-room').onclick=async()=>{
      const code=b.id+'-'+b.code;
      try { await navigator.clipboard.writeText(code);say($('lobby-msg'),'Invitation code copied. Friends can paste it under Join by invitation code.'); }
      catch { window.prompt('Copy the invitation code',code); }
    };
    if ($('lobby-start')) $('lobby-start').onclick = () => lobbyAct('/api/board/start', {});
    $('lobby-leave').onclick = () => lobbyAct('/api/board/leave', {});
  } else {
    $('lobby-new').classList.toggle('hidden', playing && (onBoard || !homeNew));
    $('lobby-mine').innerHTML = b && b.status === 'done' && b.results ? lastGameHtml(b) : '';
    if ($('see-results')) $('see-results').onclick = () => showResults(b);
  }
  $('lobby-house').innerHTML = HOUSE_LIST().map((h) => `<button type="button" data-h="${h.id}" class="${h.id === lobbyHouse ? 'sel' : ''}" style="--hc:${h.color}">${escapeHtml(h.name)}</button>`).join('');
  $('lobby-house').querySelectorAll('button').forEach((x) => { x.onclick = () => { lobbyHouse = x.dataset.h; renderLobby(); }; });
  // Games waiting for players.
  const open = (L.open || []).filter((o) => !b || o.id !== b.id);
  $('lobby-open').innerHTML = open.length ? `<h3>Games waiting for players</h3><ul class="lobby-list">${open.map((o) => {
    const humans = o.players.filter((p) => !p.bot).length;
    return `<li><span><b>${escapeHtml(o.name)}</b> · ${o.label}<small><br>${humans} of ${o.seats} · ${o.daySecs < 3600 ? `starts in ${mmss(o.startsIn)}` : 'starts within a day'}</small></span>` +
      (b && b.status === 'open' ? '' : `<button data-join="${o.id}">Join</button>`) + '</li>';
  }).join('')}</ul>` : '';
  $('lobby-open').querySelectorAll('button[data-join]').forEach((x) => {
    x.onclick = () => {
      const o = open.find((g) => g.id === Number(x.dataset.join));
      const full = (h) => o.players.filter((p) => p.house === h).length >= o.perHouse;
      if(full(lobbyHouse)) return say($('lobby-msg'),'That House is full. Choose another House or start a new game.',true);
      const house=lobbyHouse;
      lobbyAct('/api/board/join', { id: o.id, house, name: $('lobby-name').value });
    };
  });
  // Your recent games and the leaderboard.
  const hist = L.history || [];
  $('lobby-history').innerHTML = hist.length ? `<h3>Your games</h3><ul class="lobby-list">${hist.map((g) =>
    `<li><span><b>${ordinal(g.place)}</b> of ${g.players} · ${escapeHtml(g.name)}<small><br>${g.score} points · ${TIER_LABEL[g.tier] || g.tier}</small></span>` +
    `<small>${g.rating_after - g.rating_before >= 0 ? '+' : ''}${g.rating_after - g.rating_before}</small></li>`).join('')}</ul>` : '';
  const lb = L.leaderboard || [];
  $('lobby-board').innerHTML = lb.length ? `<h3>Leaderboard</h3><ul class="lobby-list">${lb.map((r, i) =>
    `<li${r.id === me.id ? ' class="me"' : ''}><span>${i + 1}. <b>${escapeHtml(r.name || '?')}</b><small> · ${r.games} ${r.games === 1 ? 'game' : 'games'}, ${r.wins} ${r.wins === 1 ? 'win' : 'wins'}</small></span><b>${r.rating}</b></li>`).join('')}</ul>` : '';
  $('lobby-island').classList.add('hidden'); // the Continue card at the top does this now
}
$('home-rules').onclick = () => { renderCodex(); $('codex').classList.remove('hidden'); };
$('home-news').onclick = () => openNews();
$('home-out').onclick = async () => { if(me?.guest && !confirm('Signing out loses this guest game. Save with email first to keep it. Sign out anyway?')) return; await api('/api/logout', {}).catch(() => {}); location.reload(); };
$('btn-home').onclick = () => openLobby();
const TIER_LABEL = { unbroken: 'Unbroken', survived: 'Survived', scattered: 'Scattered', lost: 'Washed away' };
const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;

function lastGameHtml(b) {
  const mine = b.results.players.find((p) => p.id === me.id);
  return `<h2>Your last game: ${escapeHtml(b.name)}</h2>` +
    (mine ? `<p>You came <b>${ordinal(mine.place)}</b> of ${b.results.players.length}, with ${mine.score} points (${TIER_LABEL[mine.tier] || mine.tier}). Rating ${mine.rating} → <b>${mine.after}</b>.</p>` : '') +
    '<p class="hint">Find your previous settlement in Council → Ancestors after joining your next game.</p><button id="see-results" class="secondary">See the full results</button>';
}

async function lobbyAct(path, data) {
  try {
    say($('lobby-msg'), '');
    me = await api(path, data);
    await refreshWorld();
    if (me.board && me.board.status === 'live') { closeLobby(); enterGame(); return; }
    await refreshLobby();
  } catch (e) { say($('lobby-msg'), e.message, true); }
}
function showIdentity() {
  const house = HOUSE_LIST().find(h=>h.id===lobbyHouse);
  $('identity-summary').textContent = 'Change name or House · ' + ($('lobby-name').value.trim() || 'Choose name') + ' · ' + (house?.name || '');
}
$('lobby-name').oninput = showIdentity;
async function chooseGame(kind, privateRoom=false, solo=false) {
  const name = $('lobby-name').value.trim();
  if(name.length<2) {
    $('identity').open=true;
    $('lobby-name').focus();
    return say($('lobby-msg'),'Enter a name with at least two characters.',true);
  }
  const buttons=['play-quick','play-slow','host-room','find-room','accept-code'].map($);
  buttons.forEach(b=>b.disabled=true);
  try {
    await lobbyAct(privateRoom ? '/api/board/create' : '/api/board/quick',
      {kind,private:privateRoom,house:lobbyHouse,name,solo});
  } finally { buttons.forEach(b=>b.disabled=false); }
}
$('play-quick').onclick=()=>chooseGame('quick',true,true);
$('play-slow').onclick=()=>chooseGame('slow');
$('host-room').onclick=()=>chooseGame($('match-speed').value,true);
$('find-room').onclick=()=>chooseGame($('match-speed').value);
$('accept-code').onclick = () => {
  const match = /^(\d+)-([a-f0-9]{16})$/i.exec($('invite-code').value.trim());
  if (!match) return say($('lobby-msg'),'Paste the full invitation code.',true);
  lobbyAct('/api/board/join',{id:Number(match[1]),code:match[2].toLowerCase(),house:lobbyHouse,name:$('lobby-name').value});
};
$('island-new').onclick = async () => {
  if (me.board) { try { me = await api('/api/board/leave',{}); } catch(e) { return say($('lobby-msg'),e.message,true); } }
  closeLobby(); await refreshWorld();
  if (me.house) return enterGame();
  $('name').value = $('lobby-name').value;
  renderJoin(); $('join').classList.remove('hidden');
};
$('lobby-island').onclick = async () => { closeLobby(); await refreshWorld(); enterGame(); };

// The end of a game: where everyone placed, and what it did to ratings.
function showResults(b) {
  if (!b || !b.results) return;
  const r = b.results;
  $('results-card').innerHTML = `<h2>The Flood has come · ${escapeHtml(b.name)}</h2>` +
    `<ol class="results-list">${r.players.map((p) => {
      const d = (p.after ?? p.rating) - p.rating;
      return `<li class="${p.id === me.id ? 'me' : ''}"><span class="pl">${p.place}</span><span>${escapeHtml(p.name)}${p.bot ? ` <i>(computer${p.level ? `, ${p.level}` : ''})</i>` : ''}` +
        `<small>${escapeHtml((HOUSE_LIST().find((h) => h.id === p.house) || {}).name || '')} · ${TIER_LABEL[p.tier] || p.tier}</small></span>` +
        `<span><b>${p.score}</b>${p.bot ? '' : `<span class="rt ${d >= 0 ? 'up' : 'down'}"><br>${d >= 0 ? '+' : ''}${d}</span>`}</span></li>`;
    }).join('')}</ol>` +
    '<p class="hint">Placed by how each came through the Flood, then by points.</p>' +
    `<p class="hint">Houses: ${r.houses.map((h, i) => `${i + 1}. ${escapeHtml(h.name.replace('House of ', ''))} (${h.avg})`).join(' · ')}</p>` +
    '<button id="results-again">Play again</button><button id="results-look" class="secondary">Look around the island</button>';
  const mine = r.players.find(p=>p.id===me.id);
  if (mine) {
    const container=document.createElement('div');
    $('results-card').prepend(container);
    container.insertAdjacentHTML('afterend','<p class="hint">In your next settlement, open Council → Ancestors to find your monument.</p>');
    story(container,me.chronicle || me.flood?.survival,TIER_LABEL[mine.tier]||mine.tier,mine.score,b.name+' · #'+mine.place);
  }
  $('results').classList.remove('hidden');
  $('results-again').onclick = () => { $('results').classList.add('hidden'); openLobby(); };
  $('results-look').onclick = () => $('results').classList.add('hidden');
}

// Both clocks use the server's deadline, including the shared island.
let dawnAt = 0, dawnBusy = false, retryDawn = 0;
function renderDawn() {
  const clock = me?.dayClock;
  $('today-open').classList.toggle('hidden',!clock);
  if (!clock) return;
  const left = clock.deadline - Date.now();
  const time = left > 0 ? countdown(left) : 'Updating…';
  $('dawn').textContent = (clock.final ? 'Flood ' : 'Dawn ') + time;
  $('today-open').classList.toggle('soon', left < 10000);
  $('day-timer').textContent = time;
}
async function catchUp() {
  if (dawnBusy || !me) return;
  dawnBusy = true;
  try {
    const before = me.movesLeft;
    const prevWeek=seasonGuide(me,world)?.active;
    const oldMyth=me.myth?.myth?.id;
    me = await api('/api/me');
    if (!$('myth').classList.contains('hidden') && oldMyth!==me.myth?.myth?.id) openMyth();
    await refreshWorld();
    renderHud(); renderPanel();
    if(council.open && tab===0)renderCouncil();
    if(me.tutorial?.guided)renderKeeper();
    if (!$('plot').classList.contains('hidden')) renderPlot();
    if (me.board && me.board.status === 'done') { if (me.flood) api('/api/flood/seen', {}).catch(() => {}); showResults(me.board); return; }
    if (!me.board && me.flood) { closeToday(); showFlood(); return; }
    const season=seasonGuide(me,world);
    // A disaster or a raid takes precedence over the week announcement.
    if (me.report.some((r) => /\[strike:|raided your/.test(r.text))) showReport();
    else if (season && prevWeek!=null && season.active!==prevWeek && !$('season-book').open)
      toast('Week '+(season.active+1)+' · '+season.current.label, season.current.purpose);
    else if (me.movesLeft > before) toast('Day '+me.dayClock.day, moveWords(me.movesLeft)+' available. Open Today to plan your day.');
  } catch {} finally { dawnBusy = false; }
}
setInterval(() => {
  if (!me?.dayClock || document.hidden || $('hud').classList.contains('hidden')) return;
  renderDawn();
  if (Date.now() >= me.dayClock.deadline && Date.now() >= retryDawn && !dawnBusy) {
    retryDawn = Date.now()+3000;
    catchUp();
  }
}, 1000);

async function refreshWorld() {
  world = await api('/api/world');
  if (!islandImage) buildIslandImage();
  requestMapDraw();
}

// "New on the island": once per update, a short card of what changed, for players who were here before.
const NEWS_VERSION = 'today-063';
const NEWS = [
  'Tap Today for the next dawn, your saved moves and a suggested action. Each dawn adds three moves up to six.',
  'Civilization days last 24 hours from the start of the game. The shared island still resets at 6 AM Mountain time.',
  'Visit your streets from Council. Steer your ship through storms and explore buried cities with the arrow keys or touch controls.',
  'Learn Sailing to explore offshore ruins. Look under Ancestors to excavate old settlements.',
  'In 28-day games Atlas gathers extra stone, Gadeirus extra timber and Azaes extra food. Mneseus reads the targets of upcoming disasters.',
  'The dashed line shows the projected waterline. Try the dotted aim guide when raiding a keeper.',
  'After the Flood, replay the wave and save a record of your people before starting a new game.'
];
function showNews() {
  let seen = null; try { seen = localStorage.getItem('megalithNews'); } catch {}
  if (seen !== NEWS_VERSION && me && !me.tutorial && (!$('report').classList.contains('hidden') || !$('flood').classList.contains('hidden'))) {
    setTimeout(showNews, 3000); // wait until the overnight report is closed
    return;
  }
  if (seen === NEWS_VERSION || !me || me.tutorial) {
    if (!seen) try { localStorage.setItem('megalithNews', NEWS_VERSION); } catch {} // brand-new players learn it all as they go
    return;
  }
  openNews();
}
function openNews() {
  document.querySelectorAll('.news').forEach((n) => n.remove());
  const el = document.createElement('div'); el.className = 'news';
  el.innerHTML = `<b>New on the island</b><ul>${NEWS.map((n) => `<li>${n}</li>`).join('')}</ul><button type="button">Got it</button>`;
  document.body.appendChild(el);
  el.querySelector('button').onclick = () => { el.remove(); try { localStorage.setItem('megalithNews', NEWS_VERSION); } catch {} };
}

function enterGame() {
  closeLobby();
  try { sessionStorage.setItem('megalithPlaying', '1'); } catch {}
  $('join').classList.add('hidden');
  $('signin').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('panel').classList.remove('hidden');
  $('mapctl').classList.remove('hidden');
  { let saved = null; try { saved = localStorage.getItem('megalithMini'); } catch {}
    setMini(saved ? saved === '1' : innerWidth >= 900); }
  if (me.plot) {
    centreOn(me.plot.x, me.plot.y);
    cam.zoom = 2;
    selected = { ...me.plot };
  }
  renderHud(); renderPanel(); renderKeeper();
  if (me.board && me.board.status === 'done') { if (me.flood) api('/api/flood/seen', {}).catch(() => {}); showResults(me.board); }
  else if (me.flood) showFlood(); else showReport();
  if(me.tutorial) { try { localStorage.setItem('megalithNews',NEWS_VERSION); } catch {} }
  else if(!me.board || me.board.daySecs>=3600) setTimeout(showNews,1500);
  loadChat();
  if (me.liveRaid) raidUI.open(me.liveRaid, icons());
  requestMapDraw();
}

function icons() {
  return Object.fromEntries(Object.entries(world.buildings).map(([k, b]) => [k, b.icon]));
}

raidUI.setup(api, async () => {
  if (shorePlaying) {
    const retry=shorePlaying==='retry';
    shorePlaying=false;
    if (retry) return renderKeeper();
    try { await finishShoreStep('drill'); }
    catch(err) { say($('keeper-msg'),err.message,true); }
    return;
  }
  if (demoActive) { demoActive=false; return lesson(3); }
  if (returnScreen) { $(returnScreen).classList.remove('hidden'); returnScreen=null; }
  try { me = await api('/api/me'); renderHud(); renderPanel(); await refreshWorld(); } catch {}
});

// ---------- House chat ----------
let chatLog = [];
let chatSeen = Number((() => { try { return localStorage.getItem('chatSeen'); } catch { return 0; } })() || 0);
const hidden = new Set((() => { try { return JSON.parse(localStorage.getItem('chatHide') || '[]'); } catch { return []; } })());
function chatTime(at) {
  const d = new Date(at), mins = Math.round((Date.now() - at) / 60000);
  return mins < 1 ? 'now' : mins < 60 ? `${mins}m` : mins < 1440 ? `${Math.round(mins / 60)}h` : d.toLocaleDateString();
}
// One-tap phrases for chat on a phone: the things a House most often needs to say.
const QUICK = ['Wall up: the storm is coming!', 'Haul with me today?', 'Who has spare stone?', 'Raiding the Priesthood now.', 'Good night, keepers.'];
$('chat-quick').innerHTML = QUICK.map((q, i) => `<button type="button" data-q="${i}">${q}</button>`).join('');
$('chat-quick').querySelectorAll('button').forEach((b) => {
  b.onclick = () => { $('chat-input').value = QUICK[Number(b.dataset.q)]; chatReady(); $('chat-input').focus(); };
});

function renderChat() {
  const list = chatLog.filter((m) => !hidden.has(m.pid));
  $('chat-log').innerHTML = list.length ? list.map((m) => `<div class="m ${m.pid === me.id ? 'mine' : ''}">` +
    `<div class="who"><span>${escapeHtml(m.name)} <small>${chatTime(m.at)}</small></span>` +
    (m.pid === me.id ? '' : `<button class="rep" data-id="${m.id}" data-pid="${m.pid}" aria-label="Report or hide">⚑</button>`) + '</div>' +
    `${escapeHtml(m.text)}</div>`).join('') : '<p class="empty">Nobody has said anything yet. Say hello.</p>';
  $('chat-log').scrollTop = $('chat-log').scrollHeight;
  $('chat-log').querySelectorAll('.rep').forEach((b) => {
    b.onclick = async () => {
      if (!confirmChat(b)) return;
      try { await api('/api/chat/report', { id: Number(b.dataset.id) }); } catch (e) { say($('chat-msg'), e.message, true); }
      hidden.add(Number(b.dataset.pid));
      try { localStorage.setItem('chatHide', JSON.stringify([...hidden])); } catch {}
      say($('chat-msg'), 'Reported, and you won\'t see this person\'s messages any more.');
      renderChat();
    };
  });
}
// A second tap on the flag confirms, instead of a browser dialog.
function confirmChat(b) {
  if (b.dataset.armed) return true;
  b.dataset.armed = '1'; b.textContent = 'Report and hide?';
  setTimeout(() => { delete b.dataset.armed; b.textContent = '⚑'; }, 3000);
  return false;
}
function markChatSeen() {
  const last = chatLog.length ? chatLog[chatLog.length - 1].id : 0;
  chatSeen = Math.max(chatSeen, last);
  try { localStorage.setItem('chatSeen', String(chatSeen)); } catch {}
  $('chat-dot').classList.add('hidden');
}
async function loadChat() {
  if (!me || !me.house) return;
  try {
    chatLog = (await api('/api/chat')).messages;
    const last = chatLog.length ? chatLog[chatLog.length - 1] : null;
    $('chat-dot').classList.toggle('hidden', !last || last.id <= chatSeen || last.pid === me.id);
  } catch {}
}
function renderSoundBtn() {
  const b = $('btn-sound'), on = soundOn(), mus = isMusicOn();
  b.classList.toggle('off', !on); b.classList.toggle('fx-only', on && !mus);
  const mode=!on?0:mus?2:1;
  b.title='Sound and display · '+['Muted','Effects only','Full sound'][mode];
  b.setAttribute('aria-label',b.title);
  for(const button of $('device').querySelectorAll('[data-mode]')){
    button.setAttribute('aria-pressed',String(Number(button.dataset.mode)===mode));
  }
  $('test-fx').disabled=!on;
  for(const slider of $('levels').querySelectorAll('input')){
    slider.disabled=!on||(slider.name==='music'&&!mus);
  }
}
for(const [id,label] of Object.entries({music:'Music',effects:'Effects',ambience:'Ambience'})){
 const row=document.createElement('label');
 row.innerHTML='<span>'+label+'</span><output></output><input type="range" min="0" max="100" step="5" name="'+id+'" aria-label="'+label+'">';
 const slider=row.querySelector('input'),value=row.querySelector('output');
 slider.value=prefs[id];value.value=prefs[id]+'%';
 slider.oninput=()=>{
   change(id,slider.valueAsNumber);value.value=prefs[id]+'%';mixLevels();
 };
 $('levels').append(row);
}
$('save-power').checked=prefs.saver;
$('save-power').onchange=e=>{change('saver',e.target.checked);requestMapDraw();};
$('btn-sound').onclick=()=>{renderSoundBtn();$('device').showModal();};
for(const button of $('device').querySelectorAll('[data-mode]')){
 button.onclick=()=>{
   const mode=Number(button.dataset.mode);
   if(mode)setMusic(mode===2);
   setSound(mode!==0);renderSoundBtn();play('ui');
 };
}
$('test-fx').onclick=()=>play('build');
initSound(); renderSoundBtn();

$('btn-chat').onclick = async () => {
  await loadChat();
  const h = world.houses.find((x) => x.id === me.house);
  $('chat-title').textContent = h ? `${h.name}: chat` : 'House chat';
  say($('chat-msg'), '');
  $('chat').classList.remove('hidden');
  renderChat(); markChatSeen();
};
$('chat-close').onclick = () => $('chat').classList.add('hidden');
// Send only lights up when there is something to send.
const chatReady = () => { $('chat-send').disabled = !$('chat-input').value.trim(); };
$('chat-input').addEventListener('input', chatReady);
chatReady();
$('chat-form').onsubmit = async (e) => {
  e.preventDefault();
  const text = $('chat-input').value;
  if (!text.trim()) return;
  try {
    const r = await api('/api/chat', { text });
    $('chat-input').value = ''; chatReady();
    if (!chatLog.some((m) => m.id === r.message.id)) chatLog.push(r.message);
    say($('chat-msg'), ''); renderChat(); markChatSeen();
  } catch (err) { say($('chat-msg'), err.message, true); }
};

function connectLive() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onmessage = (m) => {
    const data = JSON.parse(m.data);
    if (data.type === 'world') refreshWorld();
    if (me?.civ && (data.type==='treaties' && data.board===(me.boardId||0) ||
        data.type==='act' && data.kind==='haul' && data.pid!==me.id && data.house===me.house)){
      refreshDiplomacy(data.type==='treaties');
    }
    if (data.type === 'dawn' && me && me.board && data.board === me.board.id && !$('hud').classList.contains('hidden')) catchUp();
    if (data.type === 'presence') setPresence(data.list);
    if (data.type === 'act' && me && data.pid !== me.id && world) {
      burst(data.x, data.y, data.kind);
      const what = { gather: 'set a crew to work', wall: 'raised a sea wall', haul: 'hauled a great stone', recruit: 'took in a villager', build: 'built' }[data.kind];
      if (what) floatText(data.x, data.y, `${data.name} ${what}`, houseHex(data.house));
    }
    if (data.type === 'chat') {
      if (!chatLog.some((x) => x.id === data.message.id)) chatLog.push(data.message);
      if (!$('chat').classList.contains('hidden')) { renderChat(); markChatSeen(); }
      else if (data.message.pid !== me?.id) $('chat-dot').classList.remove('hidden');
    }
  };
  liveWs = ws;
  ws.onopen = () => { lastLookSent = ''; reportLook(); };
  ws.onclose = () => { liveWs = null; setTimeout(connectLive, 5000); };
}

// Back to the game after a while away (the phone slept, or the tab was hidden): catch up at once,
// so moves that came back at dawn, and anything that happened overnight, show straight away.
let hiddenAt = 0;
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (!me || !me.house || Date.now() - hiddenAt < 20_000) return;
  try {
    const before = me.movesLeft;
    const oldMyth=me.myth?.myth?.id;
    me = await api('/api/me');
    if (!$('myth').classList.contains('hidden') && oldMyth!==me.myth?.myth?.id) openMyth();
    await refreshWorld();
    renderHud(); renderPanel();
    if (me.board?.status === 'done') { showResults(me.board); return; }
    if (me.flood) showFlood(); else showReport();
    if (me.movesLeft > before) say($('panel-msg'), `Dawn came while you were away. You have ${moveWords(me.movesLeft)} available.`);
  } catch {}
});
window.addEventListener('online', () => $('offline').classList.add('hidden'));

async function start() {
  // Terrain composition needs both, but the downloads can overlap.
  [world]=await Promise.all([api('/api/world'),loadSprites()]);
  if(!islandImage)buildIslandImage();
  centreOn(world.size / 2, world.size / 2);
  cam.zoom = Math.min(innerWidth / (world.size * TW), innerHeight / (world.size * TH)) * 1.6;
  requestMapDraw();
  if (new URLSearchParams(location.search).get('link') === 'expired') {
    $('login').open=true; say($('signin-msg'), 'That sign-in link has expired or was already used. Ask for a new one.', true);
  }
  try {
    me = await api('/api/me');
    // Every visit begins on the home page. A reload in the middle of play (same tab) goes straight back in.
    let playing = false; try { playing = sessionStorage.getItem('megalithPlaying') === '1'; } catch {}
    if (playing && inGame()) enterGame();
    else openLobby();
  } catch {
    // Signed out: show the island big in the top half, behind the title.
    showIslandBehind();
    $('signin').classList.remove('hidden');
  }
  connectLive();
  // Refresh resources every minute so gathering shows up without reloading.
  setInterval(async () => {
    if (!me || !me.house) return;
    if (document.hidden || $('hud').classList.contains('hidden')) return;
    if (me.dayClock && Date.now()+1500 >= me.dayClock.deadline) return;
    try { me = await api('/api/me'); renderHud(); } catch {}
  }, 60_000);
}

initExpedition();
start().catch((e) => { $('loading').querySelector('.loading-sub').textContent = 'Could not reach the island. Check your connection and reload.'; throw e; })
  .finally(() => { const l = $('loading'); if (l && !l.querySelector('.loading-sub').textContent.startsWith('Could')) { l.classList.add('gone'); setTimeout(() => l.remove(), 600); } });


// ---------- the Keeper's prologue ----------
const KEEPER = {
  // The short lessons for a newcomer in a live game.
  live: {
    text: () => {
      const b = me.board || {}, secs = b.daySecs || 75, days = (me.dragon && me.dragon.days) || 28;
      return `A day lasts ${secs} seconds. The Flood comes after day ${days}. Your crews are gathering supplies. Building costs materials. Use your three moves to explore, haul or raid.`;
    },
    button: 'Ready',
  },
  live_end: {
    text: 'Good. That is all you need. Goals (bottom right) always shows what to do next. Before the Flood: a sea wall as tall as the wave, a shelter for your people and a seed vault. Granaries and homes carry you through the cataclysms. Go, quickly!',
    button: 'Go',
  },
  sky: {
    text: 'Apprentice. Look up, at the red light over the sea. The old songs call it the Dragon. It is coming back, and our people are not ready. I am Ena, last Keeper of this shore. Let me show you how we prepare.',
    button: 'I see it',
  },
  gather: {
    text: 'Your three villagers are already at work: one in the quarry, one in the forest and one in the fields, by a river if there is one nearby. Each brings in about 6 a day (fields by a river, half as much again), even while you sleep, and each eats 1 food a day. Tap Gather supplies at the bottom whenever you want to change who does what.',
    button: 'Good',
  },
  moves: {
    text: 'You get three moves a day, at each game dawn, and unused ones are saved (up to six). Moves change the island: starting a new crew, hauling the great stones, setting out to explore, raiding. Building, including your sea wall, never costs a move. Not sure what to do? The bar at the top always shows your next step.',
    button: 'Understood',
  },
  build: {
    text: 'Open Settlement. Start the sea wall using the plan, or place one building on the ground. This costs materials, never a move.',
  },
  recruit: {
    text: 'More hands, more stone. Press Recruit and trade food for a villager. Each one after costs more, so keep a crew on the fields. New villagers wait at home until you add them to a crew, and changing a crew is free.',
  },
  decode: {
    text: 'Now the real work. This tablet came from the old city. The marks are a language, and I know a few of them. Use my list to read it.',
    button: 'Read the tablet',
  },
  farewell: {
    text: '"When the star returns, the waters return." So it begins. Every dawn brings a new myth to read: tap the ✶ at the top. Watch the red bar, too: it counts down to the next disaster. Your goals are under Goals. If you are lost, press ? for my Codex. The rest is yours to find.',
    button: 'Begin',
  },
};

// Only the new prologue uses this card. Saved legacy lessons keep their original controls.
let shoreBusy = false, shorePlaying = false;
async function shoreAction(fn) {
  if (shoreBusy) return;
  shoreBusy = true;
  const panel = $('shore');
  panel.setAttribute('aria-busy','true');
  try {
    await fn();
  } catch (err) {
    say($('keeper-msg'),err.message,true);
  } finally {
    panel.removeAttribute('aria-busy');
    shoreBusy = false;
  }
}
async function finishShoreStep(step) {
  me = await api('/api/tutorial',{step});
  renderHud(); renderPanel(); renderKeeper();
}
function renderShore(t) {
  const panel=$('shore');
  panel.replaceChildren();
  const node=(tag,txt,cls,parent=panel)=>{
    const el=document.createElement(tag);
    el.textContent=txt; el.className=cls; parent.append(el);
    return el;
  };
  const bar=node('div','','shore-bar');
  node('span','ENA  /  FIRST LANDFALL','shore-tag',bar);
  node('span', (t.index+1)+' of '+t.total,'shore-count',bar);
  const track=node('div','','shore-track');
  for(let i=0;i<t.total;i++)node('i','',i<t.index?'passed':i===t.index?'here':'',track);
  const badge=node('img','','shore-badge');
  badge.alt='';
  badge.src=cityAsset(me.house,me.civ?.stage||1,({home:'home',hire:'home',staff:'workshop',decode:'temple',drill:'seawall',launch:'landmark'})[t.step]);
  const title=node('h3','','');
  const body=node('p','','');
  const actions=node('div','','shore-options');
  const add=(txt,fn,cls='')=>{
    const btn=node('button',txt,cls,actions);
    btn.onclick=()=>shoreAction(fn);
    return btn;
  };
  const fast=me.board && me.board.daySecs<3600;
  if(t.step==='home'){
    title.textContent='Make a home on the shore';
    body.textContent='Your three villagers are gathering supplies. Build a home inland to make room for two more.';
    add('Place a home  ·  2 stone + 4 timber',()=>$('btn-plot').click());
  } else if(t.step==='hire'){
    title.textContent='Welcome a fourth villager';
    body.textContent='You have room for '+me.housing+' people. Spend food to bring another pair of hands to the settlement.';
    add('Recruit  ·  '+me.nextRecruitCost+' food',()=>act('/api/recruit',{},'A new villager joins you.'));
  } else if(t.step==='staff'){
    title.textContent='Choose a crew';
    body.textContent='Send an idle villager to an existing site. Stone builds sea walls, timber builds homes and food supports recruits.';
    actions.classList.add('crew-options');
    for(const crew of me.crews){
      const label=RES_LABEL[crew.res] || crew.res;
      add(label+' +1',()=>act('/api/gather',{x:crew.x,y:crew.y,villagers:crew.villagers+1},'Crew assigned.'),crew.res==='stone'?'':'secondary');
    }
    if (!me.crews.length) add('Open Gather',()=>$('btn-gather').click());
  } else if(t.step==='decode'){
    title.textContent='A tablet in the sand';
    body.textContent='Your crews keep working while you’re away. They found four marks in the ruins. Match each one to a word.';
    add('Read the tablet  ✶  ↺  ≈  ↺',openTablet);
  } else if(t.step==='drill'){
    const missing=Math.max(0,2-me.seaWall.height);
    const price=missing*me.seawallCost;
    const coast=me.seaWall.side==='right'?'east':'west';
    title.textContent=missing?'The waters return':'Put the wall to the test';
    body.textContent=missing?'“The star returns. The waters return.” Prepare the '+coast+' shore for a two-block practice wave. Your wall will stay in the settlement.':'A two-block wave is coming from the '+coast+'. Watch it hit your settlement safely. The final Flood will be stronger.';
    const edge=coast==='east'?world.plotW-1:0;
    const buildable=missing && !me.blocks.some(b=>b.bx===edge && b.by>=me.seaWall.height && b.by<2);
    if(buildable && me.resources.stone>=price){
      add('Build '+missing+' wall '+(missing===1?'block':'blocks')+'  ·  '+price+' stone',()=>act('/api/wall-plan',{count:missing,lesson:true},'The wall rises.'));
    } else if(missing){
      body.textContent+=buildable?' You need '+price+' stone.':' Clear the sea edge to build here.';
      add('Open settlement',()=>$('btn-plot').click());
    }
    add(missing?'Test before building':'Watch the practice wave',async()=>{
      const trial=await api('/api/rehearse',{lesson:true});
      shorePlaying=trial.flooded>0 && me.seaWall.height<2 ? 'retry' : 'done';
      trial.retry=shorePlaying==='retry';
      try { await raidUI.playStrike(trial,icons()); }
      catch(err){shorePlaying=false;throw err;}
    },missing?'secondary':'');
  } else if(t.step==='launch'){
    const goal=me.goals.find(g=>g.id==='home');
    const claim=goal?.done && !goal.claimed;
    title.textContent='The island is yours to explore';
    const next=nextThreat();
    const warning=next && !next.spared ? next.label+' in '+next.inDays+' game '+(next.inDays===1?'day':'days')+'. ' : '';
    body.textContent=warning+'You have '+moveWords(me.movesLeft)+'. Choose your next goal after First Landfall.';
    add(claim?'Claim 8 stone + 4 timber':'Continue exploring',async()=>{
      await finishShoreStep('launch');
      showOpening(true,claim);
    });
  }
  const foot=node('div','','shore-foot');
  node('span',t.step==='launch'?'First landfall complete':fast?'No move · '+me.board.daySecs+'s per day':'No move required','',foot);
  const skip=node('button','Skip guide','link',foot);
  if(t.step==='launch')skip.hidden=true;
  skip.onclick=()=>shoreAction(async()=>{
    me=await api('/api/tutorial',{skip:true});
    renderKeeper(); renderHud(); renderPanel();
  });
}

function renderKeeper() {
  setTimeout(() => me && renderNext(), 0);
  const t = me && me.tutorial;
  $('keeper').classList.toggle('hidden', !t);
  if (!t) { document.querySelectorAll('.beckon').forEach((el) => el.classList.remove('beckon')); return; }
  $('keeper').classList.toggle('guided',!!t.guided);
  if(t.guided){
    say($('keeper-msg'),'');
    renderShore(t);
    return;
  }
  let k = KEEPER[t.step];
  // Players from before starter crews may have no stone crew yet: send them to the Gather sheet.
  if (t.step === 'gather' && !me.crews.some((c) => c.res === 'stone' && c.villagers > 0)) {
    k = { text: 'First, stone. Everything we raise begins with it. Tap Gather supplies at the bottom, then Start on Stone. Put two or three villagers on it.' };
  }
  $('keeper-text').textContent = typeof k.text === 'function' ? k.text() : k.text;
  $('keeper-step').textContent = `· ${t.index + 1} of ${t.total}`;
  say($('keeper-msg'), '');
  const next = $('keeper-next');
  // Ring the button the Keeper is talking about, and offer a "take me there" in the bubble itself.
  const beckon = { build: 'btn-plot', recruit: 'btn-recruit' }[t.step] || (t.step === 'gather' && !k.button ? 'btn-gather' : null);
  const goLabel = beckon && !k.button ? { 'btn-plot': 'Open my settlement', 'btn-recruit': 'Recruit a villager', 'btn-gather': 'Open Gather supplies' }[beckon] : '';
  next.dataset.go = goLabel ? beckon : '';
  next.classList.toggle('hidden', !k.button && !goLabel);
  next.textContent = k.button || (goLabel ? `${goLabel} →` : '');
  $('keeper-skip').classList.toggle('hidden', t.index !== 0 && !me.admin);
  document.querySelectorAll('.beckon').forEach((el) => el.classList.remove('beckon'));
  if (beckon) $(beckon).classList.add('beckon');
  if (t.target) {
    centreOn(t.target.x, t.target.y);
    startPulse();
  }
}

let pulseTimer = null;
function startPulse() {
  if (pulseTimer) return;
  pulseTimer = setInterval(() => {
    if (!me || !me.tutorial || !me.tutorial.target) { clearInterval(pulseTimer); pulseTimer = null; }
    requestMapDraw();
  }, 80);
}

$('keeper-next').onclick = async () => {
  if ($('keeper-next').dataset.go) return $($('keeper-next').dataset.go).click();
  if (me.tutorial.step === 'decode') return openTablet();
  try {
    me = await api('/api/tutorial', {});
    renderHud(); renderKeeper();
    if (!me.tutorial) { renderPanel(); openGoals(); }
  } catch (e) { say($('keeper-msg'), e.message, true); }
};
$('keeper-skip').onclick = async () => {
  me = await api('/api/tutorial', { skip: true });
  renderKeeper(); renderHud();
};

// ---------- the glyph tablet ----------
let reading = [];
let activeGlyph = 0;

function openTablet() {
  $('tablet-msg').textContent='';
  reading = me.tutorial.tablet.glyphs.map(() => null);
  activeGlyph = 0;
  renderTablet();
  $('tablet').classList.remove('hidden');
}

function renderTablet() {
  const { glyphs, lexicon } = me.tutorial.tablet;
  $('tablet-glyphs').innerHTML = glyphs.map((g, i) =>
    `<button data-i="${i}" class="${i === activeGlyph ? 'active' : ''}">${g}<small>${reading[i] ? '✓' : ''}</small></button>`).join('');
  $('tablet-glyphs').querySelectorAll('button').forEach((b) => {
    b.onclick = () => { activeGlyph = Number(b.dataset.i); renderTablet(); };
  });
  $('tablet-lexicon').innerHTML = lexicon.map((l) => `<button data-w="${l.word}"><b>${l.glyph}</b>${l.word}</button>`).join('');
  $('tablet-lexicon').querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      reading[activeGlyph] = b.dataset.w;
      activeGlyph = Math.min(glyphs.length - 1, activeGlyph + 1);
      renderTablet();
    };
  });
  $('tablet-reading').textContent = reading.map((w) => w || '…').join(' · ');
  $('tablet-check').disabled = reading.includes(null);
}

$('tablet-back').onclick=()=>$('tablet').classList.add('hidden');
$('tablet-check').onclick = async () => {
  if (reading.includes(null)) return say($('tablet-msg'), 'Every mark needs a meaning first.', true);
  try {
    $('tablet-check').disabled=true;
    me = await api('/api/tutorial', { answer: reading, step:'decode' });
    $('tablet').classList.add('hidden');
    say($('tablet-msg'), '');
    renderHud(); renderKeeper();
  } catch (e) { say($('tablet-msg'), e.message, true); $('tablet-check').disabled=false; }
};

// ---------- the Codex: how to play ----------
const CODEX = [
  ['The Dragon', 'A great comet returns about every 13,000 years. When it strikes, fire falls, the seas rise and the land shifts. The old peoples hid the warning in their stories, carvings and star alignments. The season ends with the Great Flood (84 days on the island, 28 in a game). Watch it grow in the sky.<br><br>' +
    '<b>Every few dawns a disaster strikes</b> (every 7th on the island, every 3rd in a game): an earthquake, fire rain or a storm surge. Each one falls on the lands of one or two Houses. <b>At each quarter of the season a cataclysm falls on every House at once</b> (days 7, 14 and 21 of a game; 21, 42 and 63 on the island): stronger, and it reaches your stores and your people too. The red bar at the top counts down to the next one and says what it is. It really strikes your settlement: a wave rolls in from the sea, the ground shakes, or burning stones fall. A sea wall as tall as the wave keeps the water out; low, wide buildings ride out a quake; stone roofs stop the fire. Whatever it knocks down is lost, with some of your stores. Your shelter, seed vault and banner always survive.<br><br>' +
    '<b>The season ahead</b> (above) lists every disaster still to come. Only the next one is known to all. The three expeditions on your House\'s lands each fill in more of it, and an observatory shows where they land.'],
  ['Every day', 'A good day takes five minutes. (At a computer: G gathers, S opens your settlement, W raises the sea wall, M the myth, R opens the raid list, T today\'s list, H takes you home, N shows the whole island, the arrow keys move around, Esc closes things. The ◈ button by the zoom buttons shows the whole island too; tap it to go anywhere.)<br><br> Read the myth (✶ at the top). Spend your 3 moves: the bar at the top always suggests the next one. Put idle villagers to work in Gather supplies. Build with what you have; building never costs a move. Send your work party if your stores are full.<br><br>' +
    '<b>Streak:</b> come back the next day and your streak grows. The Keepers send gifts at 3, 7, 14 and 28 days in a row. Tap the bar at the top to see it.<br><br>' +
    '<b>When does a day start?</b> The shared island resets at 6 AM Mountain time. Civilization resets every 24 hours from the start of the board. Quick and Live games follow their own countdowns. Tap Today for your local time. In the last two weeks before the Flood, watch the sea creep over the beaches.'],
  ['The land', 'What the squares on the island are. Tap any square to see its name.<br><br>' +
    [['quarry', 'Quarry', 'Light grey, with little rock piles. Gives <b>stone</b>.'],
     ['forest', 'Forest', 'Dark green, with pines. Gives <b>timber</b>.'],
     ['farm', 'Fields', 'Yellow, striped. Gives <b>food</b>, half as much again beside a river.'],
     ['ore', 'Orichalcum seam', 'Brown, flecked with gold. Gives <b>orichalcum</b>, rare and precious.'],
     ['peak', 'High ground', 'Tall, darker grey. Gives nothing, but the Priesthood builds its strongholds here.'],
     ['grass', 'Meadow', 'Plain green. Where huts are built.'],
     ['sand', 'Beach', 'Pale sand. The first land the sea takes before the Flood.'],
     ['water', 'Sea', 'It will not stay where it is.']]
      .map(([k, n, d]) => `<span class="swatch" style="background:${COLORS[k][0]};border-color:${COLORS[k][1]}"></span><b>${n}</b>: ${d}`).join('<br>') +
    '<br><br><b>On the land:</b> pale grey towers with red flags are Priesthood strongholds (storm them with ⚔). Stone circles with a pennant are the Houses\' megaliths. Huts with a flag are players; yours has a white ring.'],
  ['Moves', 'Each game dawn adds 3 moves up to a total of 6. Open Today to see how many you will have at dawn. Moves change the shared island: starting a work crew, hauling great stones, setting out on an expedition and raiding. Decoding, reading and building on your own plot (the sea wall included) never cost a move.'],
  ['Gathering', 'Everything comes from your villagers. <b>The easy way: tap Gather supplies</b> at the bottom, pick food, timber, stone or orichalcum, and set how many villagers work on it. The game picks the nearest right land for you. (You can also tap a patch of your House\'s land on the map and start a crew there.)<br><br>' +
    '<b>Fields</b> give food · <b>Forest</b> gives timber · <b>Quarry</b> gives stone · <b>Orichalcum seams</b> (rare, flecked with gold) give orichalcum. Meadow, beach and high ground give nothing.<br><br>' +
    'Each villager brings in about 6 a day, day and night, while you are away, and <b>eats 1 food a day</b>. If the food runs out they stop work until the fields bring in more than they eat, so keep some of them on the fields. You can run several crews at once, say 2 on the fields and 1 in the quarry.<br><br>' +
    '<b>Starting a crew costs 1 move.</b> Adding or removing villagers from a crew you already have is free, and so is calling a crew home. Tap your hut (the one with the white ring) to see all your crews.<br><br>' +
    '<b>Stores:</b> you can keep 150 of each resource. Each granary holds 100 more. When a store is full, that crew\'s work is wasted, so spend it or build.<br><br><b>More, faster:</b> recruit villagers with food (each costs more than the last, and they need homes). Workshops in your settlement add 10% to everything gathered, 15% beside a granary, up to 60%.<br><br>' +
    '<b>The market</b> (at the bottom of Gather supplies): once a day, swap 3 of one supply for 1 of another, up to 30 at a time.<br><br><b>Other ways:</b> decoding tablets and finishing goals pay out, and raiding a rival takes a share of their stockpile.'],
  ['Your settlement', 'Press Settlement to build, from the ground up: walls, homes (room for 2 more villagers each), granaries (each holds 100 more of every resource and keeps food safe from raiders), workshops (faster gathering, more beside a granary), towers (shoot at raiders), a temple (sturdier neighbours), an observatory, a shelter and a seed vault. Building costs materials but never moves. Your settlement is also the level raiders attack, so plan it well. The shelter and seed vault can never be damaged.'],
  ['The Great Flood', 'On the dawn after the last day the Dragon strikes and the sea comes over the land: a wave 6 blocks high, or 5 if your House\'s megalith has its stone ring. You watch it hit your settlement, and <b>how you come through follows what it does</b>:<br><br>' +
    '<b>Unbroken:</b> your sea wall kept the water out, nothing fell, and you have a shelter and a seed vault. You keep half your stores.<br><b>Survived:</b> the wall kept the water out; or the water got in but your people had a shelter and at least half of what you built still stands. 30% of stores.<br><b>Scattered:</b> the water got in, and you had either a shelter or half your buildings left. 15% of stores.<br><b>Washed away:</b> the water got in, no shelter, and most of it fell.<br><br>' +
    'The wall the Flood needs: as tall as the wave, 2 thick for a wave of 5, 3 thick for a wave of 6. Goals shows where you stand, and Test my defences in your Settlement runs the wave itself.<br><br>' +
    '<b>Points</b> rank players who came through alike: a sea wall that holds 60 · each finished megalith stage 25 · a shelter 40 · a seed vault 25 · each great stone you hauled 3 · each fragment found 2 · each Priesthood secret 8.<br><br>' +
    'Then the next season begins on the same island. What stood still stands; what the water broke on the ground is left as ruins to clear for stone. The megalith starts again; your fragments, expeditions and House carry on.'],
  ['Megaliths', 'Each House has a site near the middle of the island where it raises its megalith. Tap it on the map (or tap your hut and follow the link).<br><br>' +
    '<b>Haul a great stone</b>: 1 move, and 10 each of stone, timber and food (rollers, ropes and a fed crew). Everyone in your House adds to the same monument, and you can raise it alone if you have to.<br><br>' +
    '<b>Send a work party</b>: once a day, without a move, a party fed and equipped from your stores hauls a stone for you: 25 each of stone, timber and food.<br><br>' +
    'Goals shows the race of the Houses: whose megalith stands highest.<br><br>' +
    '<b>Each finished stage helps the whole House, for the rest of the season:</b><br>' +
    '8 stones, the foundation: gathering +5%.<br>20, the stone ring: every wave on your House\'s lands comes in a block lower, the Flood\'s too.<br>36, the pillars: everyone sees where the next disaster lands.<br>56, the lintels: gathering +10% more.<br>80, the sky stone: counts the most when the Flood comes.'],
  ['Expeditions', 'There are places to explore on your House\'s lands: broken columns at the water\'s edge, a cave high in a cliff. Tap your hut to find them.<br><br>' +
    'Setting out costs 1 move. After that, come and go as you like until you finish. Tap things in a room to look at them, take them or go through them. Tap something in your bag, then tap something in the room to use it there, or tap another thing in your bag to put the two together. Everything you need is in the rooms.<br><br>' +
    'Each expedition pays out once, and brings back a fragment of the hidden story. Stuck? Press <b>Ask Ena</b> at the top for a nudge toward the next step.'],
  ['Disasters and the sea wall', 'Every few dawns a disaster strikes one or two of the four Houses, and it strikes your real settlement, block by block, the same as a raid. You can watch it afterwards from the report (Watch what happened), and before it comes with <b>Test my defences</b> in your Settlement: a free rehearsal that changes nothing.<br><br>' +
    '<b>Storm surge:</b> a wave comes in from the sea side (the water strip beside your settlement). A sea wall at least as tall as the wave stops it; a lower one only slows it. Waves of 4 or 5 need the wall 2 blocks thick, and a wave of 6 needs 3: the Great Flood is 6 high unless your House\'s megalith has its stone ring, which makes it 5. The Sea wall button raises it a block for 4 stone, no move.<br>' +
    '<b>Earthquake:</b> the ground shakes. A stack stands as long as it is at least half as wide as it is tall: anything one or two high stands, three or four high needs two side by side, five or six high needs three. Taller, thinner stacks topple. Wall blocks can be braced with orichalcum clamps (1 each, in your Settlement) and then no quake moves them.<br>' +
    '<b>Fire rain:</b> burning stones fall. Wood catches and fire spreads to wood touching it; stone doesn\'t burn. Roof wooden buildings with stone and keep gaps between them.<br><br>' +
    'They grow stronger as the Dragon nears, and the Great Flood at the end of the season is the biggest wave of all. No House is struck by more than half of a season\'s disasters. What falls takes some of your stores with it, though never below what you started with, and for three days it can be put back for 3 timber a building (Put back, in your Settlement).<br><br>' +
    '<b>Cataclysms</b> come at each quarter of the season and fall on every House. Besides what falls, a cataclysm takes from a sixth to two fifths of every store, more the harder it hits you: each granary still standing keeps 50 of each safe, and a seed vault keeps all your food. And villagers with no roof left over them are lost: your hut houses 4, each standing home 2 more, a shelter 6 more (never fewer than 3 are left).'],
  ['Houses', 'There are four Houses, named for the kings of Atlantis: Atlas, Gadeirus, Mneseus and Azaes. Each holds a quarter of the island, and every quarter has the same land. Work with your House; compete with the others.'],
  ['Raids', 'Tap a rival House\'s hut on the island to raid it. A raid costs a move, 15 timber and 10 food, and gives you 5 catapult shots at their real settlement: boulders smash timber, fire pots burn wooden buildings, and the last shot can be an orichalcum bolt that pierces stone (1 orichalcum, or fire a boulder and keep it). Set the angle with ▲▼ and the power with − +, then Fire (on a keyboard: arrow keys and Space). Use Guide for a dotted flight preview. A cross marks your last landing. They fight back: arrows from every standing tower, and a stone from their war engine while their banner stands. Every building you knock down adds to your loot (3% of their stores each, up to 20%, and 5% more for the banner; half that from the Priesthood, whose stores are restocked daily), and toppling their banner sends their villagers running. Your raiders carry at most 30 each of stone, timber and food and 2 orichalcum, and nothing past what your stores hold. <b>If they wreck your catapult you come home with nothing</b>, the 15 timber and 10 food you brought are theirs, and it takes 30 timber to rebuild before your next raid: Retreat while it still stands and you keep what you took. What a raid knocks down, the defender can put back for 3 timber a building. Shelters and seed vaults can never be damaged, and peaceful mode blocks village raids in both directions. In Civilization, villages are protected on days 1 and 2. From day 3, each village can be targeted once per day, even if the attackers retreat. The shared island has its own new-player shield.<br><br>' +
    '<b>The Priesthood</b> holds a dark-towered stronghold in each House\'s lands. Anyone can storm them, even in peaceful mode, once a day each. They are rebuilt and restocked every dawn and grow stronger as the weeks pass. Topple a stronghold\'s banner and you find one of the secrets the priests keep, plus a little orichalcum.'],
  ['Decoding', 'The texts and carvings of the old peoples hold the warning: when the Dragon comes, from where, and what to build.<br><br>' +
    '<b>Every dawn there is a new myth</b>, the same one for everyone. Tap the ✶ at the top (it glows when today\'s is waiting). Some are glyph tablets to read with the Keeper\'s list, some are old stories with a question. Everything you need is on the screen. You get three tries; the first is worth the most. Each one you read goes into your Fragments.'],
  ['Fragments', ''],
];
let codexPage = 0;

// Search: pages whose title or text mention every word typed, with a line of context around the first hit.
$('codex-search').addEventListener('input', () => {
  const q = $('codex-search').value.trim().toLowerCase();
  if (!q) { renderCodex(); return; }
  const words = q.split(/\s+/);
  const plain = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ');
  const hits = CODEX.map(([t, x], i) => ({ i, t, p: plain(`${t} ${x}`) })).filter((c) => words.every((w) => c.p.toLowerCase().includes(w)));
  $('codex-page').innerHTML = hits.length ? hits.map((c) => {
    const at = c.p.toLowerCase().indexOf(words[0]), from = Math.max(0, at - 50);
    const snip = (from ? '…' : '') + escapeHtml(c.p.slice(from, at + 90)) + '…';
    return `<button class="codex-hit" data-i="${c.i}"><b>${c.t}</b><small>${snip}</small></button>`;
  }).join('') : '<p class="hint">Nothing in the Codex mentions that. Try a single word.</p>';
  $('codex-page').querySelectorAll('.codex-hit').forEach((b) => { b.onclick = () => { codexPage = Number(b.dataset.i); $('codex-search').value = ''; renderCodex(); }; });
});

// The season ahead: every disaster to come before the Flood, as much as your expeditions have read.
function forecastHtml() {
  const fc = me.forecast || [], st = Object.fromEntries((me.expeditions || []).map((e) => [e.reveals, e.status]));
  const d = me.dragon;
  const rows = fc.map((x) => {
    const when = x.inDays === 1 ? 'Tomorrow' : `In ${x.inDays} days`;
    const what = x.kind ? `<b>${x.label}</b>: ${x.words}` : x.cataclysm ? '<b>Cataclysm</b>: <span class="unknown">kind unknown</span>' : '<span class="unknown">Unknown</span>';
    const where = x.cataclysm ? 'Every House' : x.houses ? x.houses.map((h) => HOUSE_SHORT[h]).join(' & ') + (x.houses.includes(me.house) ? ' <b class="you">(you)</b>' : '') : '<span class="unknown">?</span>';
    return `<tr${x.cataclysm ? ' class="cataclysm"' : ''}><td>${when}</td><td>${what}</td><td>${where}</td></tr>`;
  }).join('');
  const missing = [];
  if (st.surge !== 'done') missing.push('the Drowned Temple shows every storm surge');
  if (st['quake+fire'] !== 'done') missing.push('the Scribe\'s Cave every earthquake and fire rain');
  if (st.houses !== 'done') missing.push('the Watchers\' Hill where each one lands');
  return '<p class="hint">'+insight()+'</p><h3>The season ahead</h3><table class="forecast"><tr><th>When</th><th>What</th><th>Where</th></tr>' + rows +
    (d ? `<tr class="flood"><td>In ${d.floodIn} days</td><td><b>The Great Flood</b>: a wave ${d.floodHeight} blocks high</td><td>Everyone</td></tr>` : '') + '</table>' +
    (missing.length ? `<p class="hint">Fill in the blanks on an expedition: ${missing.join(', ')}. Tap the ruin, cave or stone ring on your House's lands.</p>` : '');
}

function renderCodex() {
  $('codex-tabs').innerHTML = CODEX.map(([t], i) => `<button data-i="${i}" class="${i === codexPage ? 'sel' : ''}">${t}</button>`).join('');
  $('codex-tabs').querySelectorAll('button').forEach((b) => { b.onclick = () => { codexPage = Number(b.dataset.i); renderCodex(); }; });
  const [title, text] = CODEX[codexPage];
  $('codex-page').innerHTML = (me && codexPage === 0 && me.forecast ? forecastHtml() : '') + `<h3>${title}</h3><p>${text}</p>`;
  if (me && me.admin && codexPage === 0) $('codex-page').innerHTML += '<p class="hint"><a href="/admin" target="_blank" style="color:var(--gold)">Open the admin dashboard →</a></p>';
  if (me && codexPage === 0) {
    $('codex-page').innerHTML += `<p class="hint">Signed in as <b>${escapeHtml(me.name || '')}</b>. <button id="sign-out" class="link">Sign out</button></p>` +
      '<p class="hint credits">Art: <a href="https://www.kenney.nl" target="_blank" rel="noopener">Kenney</a> (CC0). ' +
      'Music and recorded sounds: <a href="https://www.wildfiregames.com/" target="_blank" rel="noopener">Wildfire Games</a>, from 0 A.D. ' +
      '(<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC BY-SA 3.0</a>). ' +
      'Sound effects made with ZzFX by Frank Force (MIT).</p>' +
      `<p class="hint">Text size: <button class="link" data-ui="-1">A−</button> · <b>${Math.round(uiScale() * 100)}%</b> · <button class="link" data-ui="1">A+</button></p>`;
    $('sign-out').onclick = async () => { if(me?.guest && !confirm('Signing out loses this guest game. Save with email first to keep it. Sign out anyway?')) return; await api('/api/logout', {}).catch(() => {}); location.reload(); };
    $('codex-page').querySelectorAll('[data-ui]').forEach((b) => { b.onclick = () => { setUiScale(uiScale() + 0.1 * Number(b.dataset.ui)); renderCodex(); }; });
  }
  if (title === 'Fragments') {
    const lore = (me && me.lore) || [];
    $('codex-page').innerHTML = `<h3>Fragments</h3><p class="hint">${lore.length} found. Read a myth each day and storm the Priesthood to find more. Together they tell what really happened, and when the Dragon comes.</p>` +
      '<div class="fragments">' + lore.map((l) => `<p class="${l.sealed ? 'sealed' : ''}"><b>${escapeHtml(l.title)}</b>${l.sealed ? ' <small>(sealed text of the Priesthood)</small>' : ''}<br>${escapeHtml(l.text)}</p>`).join('') + '</div>';
  }
  if (title === 'Raids' && me) {
    $('codex-page').innerHTML += `<button id="peace">${me.peaceful ? 'Leave peaceful mode' : 'Turn on peaceful mode'}</button>`;
    $('peace').onclick = async () => { me = await api('/api/peaceful', { on: !me.peaceful }); renderCodex(); };
  }
}
$('btn-help').onclick = () => { renderCodex(); $('codex').classList.remove('hidden'); };
$('codex-close').onclick = () => $('codex').classList.add('hidden');

// ---------- first-week goals ----------
function rewardText(r) {
  return Object.entries(r).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${RES_LABEL[k].toLowerCase()}`).join(', ');
}
function renderStandings() {
  const stages = (me.work && me.work.stages) || [];
  const rows = world.houses.map((h) => {
    const w = (world.works || []).find((x) => x.house === h.id) || { stones: 0, stage: 0 };
    const keepers = world.plots.filter((p) => p.house === h.id && !p.npc).length;
    return { h, w, keepers };
  }).sort((a, b) => b.w.stones - a.w.stones);
  const top = Math.max(1, ...rows.map((r) => r.w.stones), stages.length ? stages[stages.length - 1].at : 1);
  $('standings').innerHTML = rows.map((r, i) => {
    const stage = r.w.stage ? stages[r.w.stage - 1] : null;
    const mine = r.h.id === me.house;
    return `<div class="stand${mine ? ' mine' : ''}" style="--hc:${r.h.color}"><span class="rank">${i + 1}</span>` +
      `<div><b>${r.h.name}</b>${mine ? ' <small>(yours)</small>' : ''}<div class="bar"><i style="width:${Math.round(100 * r.w.stones / top)}%;background:${r.h.color}"></i></div>` +
      `<small>${r.w.stones} stones · ${stage ? stage.name.toLowerCase() : 'no stage yet'} · ${r.keepers} ${r.keepers === 1 ? 'keeper' : 'keepers'}</small></div></div>`;
  }).join('');
}

function openGoals() {
  document.querySelectorAll('.save-game').forEach(el=>el.classList.toggle('hidden',!me.guest));
  $('wisdom').textContent = (me.board ? HOUSE_LIST().find(h=>h.id===me.house)?.gift+' · ' : '') + insight();
  renderStandings();
  // If the Flood came today: the same reckoning as the real one, and how far to the next tier.
  api('/api/flood/preview').then((f) => {
    if (f.score == null) return;
    const parts = Object.entries(f.parts).filter(([, n]) => n > 0).map(([k, n]) => `${PART_LABEL[k] || k} ${n}`).join(' · ') || 'nothing yet';
    const tick = (ok, t) => `<span class="${ok ? 'yes' : 'no'}">${ok ? '✓' : '✗'} ${t}</span>`;
    const need = [!f.wallHeld && `a sea wall ${f.wave} high${f.thick > 1 ? ` and ${f.thick} thick` : ''}`, !f.shelter && 'a shelter', !f.vault && 'a seed vault'].filter(Boolean);
    $('flood-preview').innerHTML = `<b>If the Flood came today</b> (a wave ${f.wave} high): <span class="tier ${f.tier.id}">${f.tier.label}</span>` +
      `<small>${tick(f.wallHeld, 'sea wall')} · ${tick(f.shelter, 'shelter')} · ${tick(f.vault, 'seed vault')}${need.length ? ` · for <i>Unbroken</i> you still need ${need.join(', ')}` : ''}</small>` +
      `<small>How you come through follows what the wave does to your settlement. Points only rank players who came through alike: ${f.score} so far (${parts}).</small>` +
      '<small>Sea wall holding 60 · each megalith stage 25 · shelter 40 · seed vault 25 · each great stone 3 · each fragment 2 · each secret 8</small>';
  }).catch(() => {});
  // Who else is in your House: stones hauled, roughly when they were last here, and a dot if they're on now.
  api('/api/house').then((r) => {
    const h = world.houses.find((x) => x.id === me.house);
    $('roster-sum').textContent = `${h ? h.name : 'Your House'}: ${r.members.length} ${r.members.length === 1 ? 'keeper' : 'keepers'}`;
    $('roster').innerHTML = r.members.map((m) => `<li${m.id === me.id ? ' class="me"' : ''}>${m.online ? '<i class="on"></i>' : '<i></i>'}<b>${escapeHtml(m.name)}</b>` +
      `<small>${m.hauled} ${m.hauled === 1 ? 'stone' : 'stones'} hauled · ${m.online ? 'on the island now' : `last here ${m.seen}`}</small></li>`).join('');
  }).catch(() => {});
  const list = me.goals || [];
  const firstLater = list.findIndex((g) => g.later);
  // This game: which board, what day, and the way out to the lobby (or, on the island, the way to a game).
  { const b = me.board, box = $('game-box');
    box.innerHTML = b ? `<b>${escapeHtml(b.name)}</b> · ${b.label} · day ${b.day} of ${b.days}${b.status === 'done' ? ' · finished' : ''}` +
        `<p class="hint">${b.status === 'done' ? 'The Flood has come.' : 'The game ends when the Great Flood comes, and everyone is ranked by how they came through.'}</p>` +
        (b.status === 'done' ? '<button id="game-results">See the results</button>' : '') +
        `<button id="game-lobby" class="secondary">${b.status === 'done' ? 'Play again' : 'Leave this game'}</button>`
      : '<b>Play a game</b><p class="hint">Play Quick Adventure (17 minutes), Live (35 minutes) or Civilization (four weeks) with up to 7 others, and see how you rank.</p><button id="game-lobby">Games and leaderboard</button>';
    if ($('game-results')) $('game-results').onclick = () => showResults(b);
    $('game-lobby').onclick = async () => {
      if (b && b.status === 'live') {
        if ($('game-lobby').dataset.sure !== '1') { $('game-lobby').dataset.sure = '1'; $('game-lobby').textContent = 'Leave for good? It counts as a game played. Tap again'; return; }
        try { me = await api('/api/board/leave', {}); } catch (e) { say($('goals-msg'), e.message, true); return; }
      }
      $('goals').classList.add('hidden'); openLobby();
    }; }
  $('goals-list').innerHTML = list.map((g, i) => (i === firstLater ? '<li class="goal-head">Preparing for the Flood</li>' : '') + `<li class="${g.done ? 'done' : ''}">
    <span>${g.label}<small>Reward: ${rewardText(g.reward)}</small>` +
    (!g.done && g.need > 1 ? `<i class="gbar"><i style="width:${Math.round(100 * g.have / g.need)}%"></i></i><small>${g.have} of ${g.need}</small>` : '') + `</span>
    ${g.claimed ? '<span class="hint">Claimed</span>' : g.done ? `<button data-g="${g.id}">Claim</button>` : ''}
  </li>`).join('');
  $('goals-list').querySelectorAll('button').forEach((b) => {
    b.onclick = async () => {
      try { me = await api('/api/goal', { id: b.dataset.g }); renderHud(); openGoals(); }
      catch (e) { say($('goals-msg'), e.message, true); }
    };
  });
  $('goals').classList.remove('hidden');
}
$('btn-goals').onclick = openGoals;
$('panel-min').onclick = () => {
  const min = $('panel').classList.toggle('min');
  try { localStorage.setItem('panelMin2', min ? '1' : '0'); } catch {}
};
// Short screens start with the panel folded so the island shows; tapping a square opens it. A saved choice wins.
// Phones start with it folded to one row of buttons, so the island fills the screen.
try {
  const saved = localStorage.getItem('panelMin2');
  if (saved === '1' || (saved === null && (innerWidth < 800 || innerHeight < 720))) $('panel').classList.add('min');
} catch {}

// ---------- Gather sheet: the easy way to get supplies ----------
const SUPPLIES = [
  { res: 'food', from: 'Fields (half as much again beside a river)', use: 'Feeds your villagers, recruits, hauling, raids' },
  { res: 'timber', from: 'Forest', use: 'Buildings, hauling, raids, repairs' },
  { res: 'stone', from: 'Quarries', use: 'Walls, towers, the sea wall, hauling' },
  { res: 'ore', from: 'Rare gold-flecked seams, myths, expeditions, the Priesthood', use: 'Temple, observatory, seed vault, bracing walls against quakes, the bolt in a raid' },
];
function renderSupplies() {
  const rows = SUPPLIES.map((s) => {
    const crew = me.crews.find((c) => c.res === s.res);
    const n = crew ? crew.villagers : 0;
    const label = RES_LABEL[s.res];
    let ctl;
    if (crew) {
      ctl = `<button data-r="${s.res}" data-n="${n - 1}" ${n < 1 ? 'disabled' : ''} aria-label="One fewer on ${label}">−</button><span class="n">${n}</span>` +
        `<button data-r="${s.res}" data-n="${n + 1}" ${me.idle < 1 ? 'disabled' : ''} aria-label="One more on ${label}">+</button>`;
    } else {
      ctl = `<span class="n">0</span><button class="start" data-r="${s.res}" data-n="1" ${me.idle < 1 || me.movesLeft < 1 ? 'disabled' : ''}>Start <small>1 move</small></button>`;
    }
    const day = Math.round((me.income[s.res] || 0) * 24), eat = Math.round((me.eats || 0) * 24);
    const rate = crew ? (n ? `+${day} ${label.toLowerCase()} a day${s.res === 'food' ? `, and your ${me.villagers} villagers eat ${eat}: ${day - eat >= 0 ? `${day - eat} to spare` : `${eat - day} short`}` : ''}` : 'Site kept, nobody working. Adding people is free.')
      : s.res === 'food' ? `Nobody in the fields: your ${me.villagers} villagers eat ${eat} a day from the stores.` : '';
    return `<div class="supply"><div><b>${label}</b> <small>· you have ${Math.floor(me.resources[s.res])}</small><br><span class="from">From: ${s.from} · For: ${s.use}</span></div>` +
      `<div class="ctl">${ctl}</div>${rate ? `<div class="rate">${rate}</div>` : ''}</div>`;
  }).join('');
  // One tap for the usual case: idle villagers onto the crew that needs them most, free.
  let quick = '';
  if (me.idle > 0) {
    const t = nextThreat();
    const want = (t && wallReady(t) === false) ? 'stone'
      : me.resources.food < me.nextRecruitCost && me.housing > me.villagers ? 'food'
      : ['stone', 'timber', 'food'].sort((a, b) => (me.income[a] || 0) - (me.income[b] || 0))[0];
    const has = me.crews.find((c) => c.res === want) || me.crews.find((c) => c.res === 'stone') || me.crews[0];
    if (has) {
      quick = `<button id="supply-quick" class="gather-btn" data-r="${has.res}" data-n="${has.villagers + me.idle}">Put ${me.idle} idle ${me.idle === 1 ? 'villager' : 'villagers'} on ${RES_LABEL[has.res].toLowerCase()} <small>free · no move</small></button>`;
    }
  }
  // The market: once a day, 3 of one supply for 1 of another.
  const opt = (sel) => ['food', 'timber', 'stone'].map((k) => `<option value="${k}"${k === sel ? ' selected' : ''}>${RES_LABEL[k]}</option>`).join('');
  const rich = ['food', 'timber', 'stone'].sort((a, b) => me.resources[b] - me.resources[a])[0], poor = ['food', 'timber', 'stone'].sort((a, b) => me.resources[a] - me.resources[b])[0];
  const market = `<div class="supply market"><div><b>Market</b> <small>· once a day</small><br><span class="from">Swap ${me.tradeRate || 3} of one supply for 1 of another, up to ${me.tradeMax || 30} at a time.</span></div>` +
    (me.tradeReady === false ? '<div class="rate">The market has traded with you today. Come back after dawn.</div>'
      : `<div class="trade">Give <select id="trade-give">${opt(rich)}</select> for <input id="trade-n" type="number" min="1" max="${me.tradeMax || 30}" value="10" inputmode="numeric" aria-label="How many to get"> <select id="trade-get">${opt(poor === rich ? 'stone' : poor)}</select> <button id="trade-go" type="button">Swap</button></div><div class="rate" id="trade-note"></div>`) + '</div>';
  $('supplies-rows').innerHTML = (me.hungry ? '<p class="msg err">Your food has run out and your villagers have stopped work. Put more of them on the fields, or swap for food at the market below.</p>' : '') + quick + rows + market;
  $('supplies-status').innerHTML = `<b>${me.idle}</b> of ${me.villagers} villagers free · <b>${me.movesLeft}</b> ${me.movesLeft === 1 ? 'move' : 'moves'} left today.` +
    (me.idle < 1 ? ' Need more hands? Recruit villagers with food.' : '');
  if ($('trade-go')) {
    const note = () => {
      const n = Math.max(1, Math.min(me.tradeMax || 30, Math.floor(Number($('trade-n').value) || 0))), give = $('trade-give').value, get = $('trade-get').value, cost = n * (me.tradeRate || 3);
      $('trade-note').textContent = give === get ? 'Pick two different supplies.' : `${cost} ${RES_LABEL[give].toLowerCase()} for ${n} ${RES_LABEL[get].toLowerCase()}. You have ${Math.floor(me.resources[give])} ${RES_LABEL[give].toLowerCase()}.`;
      $('trade-go').disabled = give === get || me.resources[give] < cost;
      return { give, get, amount: n };
    };
    for (const id of ['trade-give', 'trade-get', 'trade-n']) $(id).oninput = note;
    note();
    $('trade-go').onclick = async () => {
      try { me = await api('/api/trade', note()); play('ui'); say($('supplies-msg'), 'Swapped at the market.'); renderSupplies(); renderHud(); }
      catch (e) { say($('supplies-msg'), e.message, true); }
    };
  }
  $('supplies-rows').querySelectorAll('.supply:not(.market) button, #supply-quick').forEach((b) => {
    b.onclick = async () => {
      try {
        me = await api('/api/gather/resource', { res: b.dataset.r, villagers: Number(b.dataset.n) });
        play('knock');
        if (me.tutorial && me.tutorial.step === 'gather' && me.crews.some((c) => c.res === 'stone' && c.villagers > 0)) me = await api('/api/tutorial', {});
        say($('supplies-msg'), '');
        renderKeeper();
        renderSupplies(); renderHud(); refreshWorld();
      } catch (e) { say($('supplies-msg'), e.message, true); }
    };
  });
}
$('btn-gather').onclick = () => { say($('supplies-msg'), ''); renderSupplies(); $('supplies').classList.remove('hidden'); };
$('supplies-close').onclick = () => { $('supplies').classList.add('hidden'); renderPanel(); };
$('goals-close').onclick = () => $('goals').classList.add('hidden');

// ---------- one-line hints the first time you look at a kind of land ----------
const HINTS = {
  quarry: 'Quarries give stone, the backbone of every wall and megalith. Start a crew here to gather it.',
  forest: 'Forests give timber for homes, ships and scaffolds. Start a crew here to gather it.',
  farm: 'Fields give food. Food recruits villagers. Start a crew here to gather it.',
  ore: 'Orichalcum is rare. The old city used it for its finest work.',
  peak: 'High ground. When the waters rise, height is life.',
  water: 'The sea. It will not stay where it is.',
};
function firstTimeHint(t) {
  const terrain = world.tiles[t.y * world.size + t.x];
  const key = `megalith-hint-${terrain}`;
  let seen = true;
  try { seen = localStorage.getItem(key) === '1'; localStorage.setItem(key, '1'); } catch { seen = false; }
  if (!seen && HINTS[terrain]) say($('panel-msg'), HINTS[terrain]);
}

// ---------- the daily myth ----------
let mythPick = null;     // riddle: the option index chosen
let mythWrong = { id: null, set: new Set() }; // riddle options already tried and wrong today
let mythRight = null;    // the option that turned out right
let mythReading = [];    // glyphs: the word chosen for each mark
let mythActive = 0;      // glyphs: which mark is being read

function openMyth() {
  if (!me.myth) return;
  mythPick = null;
  if (mythWrong.id !== me.myth.myth.id) { mythWrong = { id: me.myth.myth.id, set: new Set() }; mythRight = null; }
  mythReading = me.myth.myth.kind === 'glyphs' ? me.myth.myth.glyphs.map(() => null) : [];
  mythActive = 0;
  say($('myth-msg'), '');
  renderMyth();
  $('myth').classList.remove('hidden');
}

function renderMyth() {
  const t = me.myth, m = t.myth;
  $('myth-kicker').textContent = `Today's myth · ${m.kind === 'glyphs' ? 'a tablet to read' : 'an old story'}`;
  $('myth-title').textContent = m.title;
  let html = '';
  if (m.kind === 'riddle') {
    html += `<p class="source">${escapeHtml(m.source)}</p><div class="passage">${escapeHtml(m.passage)}</div>` +
      `<p class="question">${escapeHtml(m.question)}</p><div class="options">` +
      m.options.map((o, i) => {
        const cls = mythWrong.set.has(i) ? 'wrong' : (t.done && (i === mythRight || o === t.answer)) ? 'right' : mythPick === i ? 'sel' : '';
        return `<button data-i="${i}" class="${cls}" ${t.done || mythWrong.set.has(i) ? 'disabled' : ''}>${escapeHtml(o)}${cls === 'wrong' ? ' <small>✗</small>' : cls === 'right' ? ' <small>✓</small>' : ''}</button>`;
      }).join('') + '</div>';
  } else {
    // The Keeper's list holds the marks you've learned. Marks you haven't (marked ?) must be worked out: their
    // possible words are listed without their marks, and the tablet's name and the rest of the sentence decide.
    const unknown = new Set(m.unknown || []);
    html += `<p class="hint">Tap each mark, then pick its meaning.${unknown.size ? ` <b>${unknown.size === 1 ? 'One mark is' : 'Two marks are'} new to you</b> (shown with a ?): work out ${unknown.size === 1 ? 'its' : 'their'} word from the tablet's name and the rest of the line. Finishing a tablet teaches you its marks.` : ' You know every mark on this one.'}</p>` +
      '<div class="tablet-glyphs">' + m.glyphs.map((g, i) =>
        `<button data-g="${i}" class="${i === mythActive && !t.done ? 'active' : ''}${unknown.has(g) && !t.done ? ' unknown' : ''}" ${t.done ? 'disabled' : ''}>${g}${unknown.has(g) && !t.done ? '<sup>?</sup>' : ''}<br><small>${escapeHtml(mythReading[i] || '')}</small></button>`).join('') + '</div>' +
      '<p class="lex-head">The Keeper\'s list</p><div class="lexicon">' + m.lexicon.map((l) => `<button data-w="${escapeHtml(l.word)}" ${t.done ? 'disabled' : ''}><b>${l.glyph}</b>${escapeHtml(l.word)}</button>`).join('') + '</div>' +
      ((m.unread || []).length ? '<p class="lex-head">Words whose marks you haven\'t learned</p><div class="lexicon unread">' + m.unread.map((w) => `<button data-w="${escapeHtml(w)}" ${t.done ? 'disabled' : ''}><b>?</b>${escapeHtml(w)}</button>`).join('') + '</div>' : '') +
      `<p class="reading">${mythReading.map((w) => w || '…').join(' · ')}</p>` +
      (t.glyphsKnown ? `<p class="hint">You can read ${t.glyphsKnown} of the ${t.glyphsAll} marks.</p>` : '');
  }
  if (t.done) {
    html += t.solved
      ? `<div class="fragment"><b>Fragment found.</b> ${escapeHtml(t.fragment)}</div>`
      : `<div class="fragment">The answer was: <b>${escapeHtml(t.answer)}</b>. Tomorrow brings another.</div>`;
  }
  $('myth-body').innerHTML = html;
  $('offering').classList.toggle('hidden',t.done);
  $('myth-status').textContent = t.done
    ? (me.dayClock?.final ? 'The Flood ends this game at dawn.' : me.board ? 'A new myth comes at the next game dawn.' : 'A new myth comes at 6 AM Mountain time.')
    : `${t.triesLeft} ${t.triesLeft === 1 ? 'try' : 'tries'} left · reward now: ${rewardText(t.offerings?.[$('reward-choice').value] || t.reward)}`;
  $('myth-check').classList.toggle('hidden', t.done);
  $('myth-check').textContent = m.kind === 'glyphs' ? 'Read it aloud' : 'Answer';

  $('myth-body').querySelectorAll('.options button').forEach((b) => {
    b.onclick = () => { mythPick = Number(b.dataset.i); renderMyth(); };
  });
  $('myth-body').querySelectorAll('.tablet-glyphs button').forEach((b) => {
    b.onclick = () => { mythActive = Number(b.dataset.g); renderMyth(); };
  });
  $('myth-body').querySelectorAll('.lexicon button').forEach((b) => {
    b.onclick = () => {
      mythReading[mythActive] = b.dataset.w;
      const next = mythReading.findIndex((w) => !w);
      if (next >= 0) mythActive = next;
      renderMyth();
    };
  });
}

$('reward-choice').onchange = renderMyth;
$('myth-check').onclick = async () => {
  const kind = me.myth.myth.kind;
  if (kind === 'riddle' && mythPick === null) return say($('myth-msg'), 'Pick an answer first.', true);
  if (kind === 'glyphs' && mythReading.includes(null)) return say($('myth-msg'), 'Every mark needs a meaning first.', true);
  try {
    const r = await api('/api/myth', { mythId: me.myth.myth.id, choice:$('reward-choice').value, answer: kind === 'riddle' ? mythPick : mythReading });
    me = r;
    const res = r.mythResult;
    if (kind === 'riddle') { if (res.right) mythRight = mythPick; else mythWrong.set.add(mythPick); mythPick = null; }
    play(res.right ? 'success' : 'fail');
    if (!res.right) { const card = $('myth').querySelector('.card'); card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); }
    if (res.right) say($('myth-msg'), `Right. The Keeper pays you ${rewardText(res.paid)}. ${insight()}`);
    else if (me.myth.done) say($('myth-msg'), `Not this time. The Keeper gives you ${rewardText(res.paid)} for trying.`, true);
    else say($('myth-msg'), `Not quite.${res.marksRight != null ? ` You read ${res.marksRight} of the ${me.myth.myth.glyphs.length} marks right.` : ''} ${me.myth.triesLeft} ${me.myth.triesLeft === 1 ? 'try' : 'tries'} left.`, true);
    renderMyth(); renderHud();
  } catch (e) { say($('myth-msg'), e.message, true); }
};
$('btn-myth').onclick = openMyth;
// Map buttons for mice and for anyone who doesn't pinch: zoom in and out, and back home.
const zoomBy = (f) => { cam.zoom = Math.min(4, Math.max(Math.min(.5,cam.zoom), cam.zoom * f)); requestMapDraw(); };
$('zoom-in').onclick = () => zoomBy(1.25);
$('zoom-out').onclick = () => zoomBy(0.8);
$('fit-island').onclick=()=>{
  if(!world)return;
  $('panel').classList.add('min');
  $('minimap').classList.add('in-overview');
  $('btn-mini').classList.remove('on');
  const top=$('hud').getBoundingClientRect().bottom;
  const bottom=Math.max(18,innerHeight-$('panel').getBoundingClientRect().top);
  Object.assign(cam,overview(canvas.clientWidth,canvas.clientHeight,top,bottom));
  requestMapDraw();
};
$('go-home').onclick = () => {
  if (!me?.plot)return;
  cam.zoom=2;centreOn(me.plot.x,me.plot.y);
  selected={...me.plot};renderPanel();requestMapDraw();
};
window.addEventListener('megalith:raid-next', async () => { try { me = await api('/api/me'); renderHud(); } catch {} doNext('raid'); });

// The whole island at a glance: each House's lands tinted, every settlement a dot (yours white, strongholds red),
// and a box for what you're looking at. Tap it to go there. Remembered between visits.
let miniBase = null;
function buildMini() {
  const n = world.size, c = document.createElement('canvas');
  c.width = 160; c.height = 96;
  const g = c.getContext('2d'), sx = 160 / (2 * n), sy = 96 / (2 * n);
  if(!islandImage)return;
  g.fillStyle='#0d394a';g.fillRect(0,0,160,96);
  g.imageSmoothingQuality='high';
  g.drawImage(islandImage.canvas,islandImage.ox-n*16,islandImage.oy,n*32,n*16,0,0,160,96);
  miniBase = c;
}
function drawMini() {
  const m = $('minimap'); if (m.classList.contains('hidden') || !world) return;
  if (!miniBase) buildMini();
  if(!miniBase)return;
  const g = m.getContext('2d'), n = world.size, sx = 160 / (2 * n), sy = 96 / (2 * n);
  g.clearRect(0, 0, 160, 96); g.drawImage(miniBase, 0, 0);
  for (const p of world.plots) {
    g.fillStyle = p.npc ? '#d9534f' : me && p.id === me.id ? '#ffffff' : '#f2d28a';
    const s = me && p.id === me.id ? 3 : 2;
    g.fillRect((p.x - p.y + n) * sx + sx - s / 2, (p.x + p.y) * sy + sy - s / 2, s, s);
  }
  for (const o of others.values()) { g.fillStyle = houseHex(o.house); g.fillRect((o.x - o.y + n) * sx + sx - 1, (o.x + o.y) * sy + sy - 1, 2, 2); }
  // The view: the map's screen rectangle in island coordinates.
  const w = canvas.clientWidth / cam.zoom, h = canvas.clientHeight / cam.zoom;
  const toMini = (wx, wy) => [(wx / (TW / 2) + n) * sx, (wy / (TH / 2)) * sy];
  const [ax, ay] = toMini(cam.x - w / 2, cam.y - h / 2), [bx, by] = toMini(cam.x + w / 2, cam.y + h / 2);
  g.strokeStyle = 'rgba(255,240,200,.9)'; g.lineWidth = 1; g.strokeRect(Math.round(ax) + 0.5, Math.round(ay) + 0.5, Math.round(bx - ax), Math.round(by - ay));
}
function setMini(on) {
  $('minimap').classList.remove('in-overview');
  $('minimap').classList.toggle('hidden', !on);
  $('btn-mini').classList.toggle('on', on);
  try { localStorage.setItem('megalithMini', on ? '1' : '0'); } catch {}
  drawMini();
}
$('btn-mini').onclick = () => setMini($('minimap').classList.contains('hidden')||$('minimap').classList.contains('in-overview'));
$('minimap').addEventListener('click', (e) => {
  const r = e.target.getBoundingClientRect(), n = world.size;
  const mx = (e.clientX - r.left) / r.width * 160, my = (e.clientY - r.top) / r.height * 96;
  const sx = 160 / (2 * n), sy = 96 / (2 * n);
  cam.x = (mx / sx - n) * (TW / 2); cam.y = (my / sy) * (TH / 2);
  requestMapDraw();
});
// ⚔: the raid list. Every stronghold and rival settlement, the ones you can raid now first, with what a scout sees.
$('btn-raid').onclick = async () => {
  if (!me || !me.house) return;
  $('raids').classList.remove('hidden');
  $('raids-list').innerHTML = '<li><span class="t hint">Scouting…</span></li>';
  let list = [];
  const box=$('raid-readiness');
  box.hidden=true;box.replaceChildren();
  try {
    const info=await api('/api/raid/targets');
    list=info.targets;
    const notice=guardNote(info.guard,info.peaceful);
    const missing=shortfall(info.cost,info.stock);
    function line(tag,value){
      const el=document.createElement(tag);el.textContent=value;box.append(el);return el;
    }
    if(notice)line('strong',notice);
    line('span','Raid cost · 1 move · '+info.cost.timber+' timber · '+info.cost.food+' food');
    if(!missing&&info.stock.stone>=world.buildings.home.cost.stone&&info.stock.timber-info.cost.timber<world.buildings.home.cost.timber&&!me.blocks.some(b=>b.kind==='home')&&!me.admin){
      line('button','Build a home first · A raid leaves too little timber').onclick=()=>{$('raids').classList.add('hidden');doNext('build:home');};
    }
    if(missing)line('button','Gather · '+missing).onclick=()=>{$('raids').classList.add('hidden');doNext('gather');};
    if(!info.moves)line('span',me.dayClock?.final?'No moves before the Flood.':'Moves refill at dawn.');
    box.hidden=false;
  } catch (e) { $('raids-list').innerHTML = `<li><span class="t">${escapeHtml(e.message)}</span></li>`; return; }
  const houses = Object.fromEntries(HOUSE_LIST().map((h) => [h.id, h]));
  $('raids-list').innerHTML = list.length ? list.map((t, i) => {
    const h = houses[t.house] || {};
    const who = t.npc ? 'Priesthood stronghold' : `${escapeHtml((h.name || '').replace('House of ', ''))}${t.bot ? ' · computer' : ''}`;
    const seen = [t.towers ? `${t.towers} ${t.towers === 1 ? 'tower' : 'towers'}` : 'no towers', `${t.stone} stone`, `${t.wood} timber`,
      t.banner ? 'banner up' : 'banner down', t.stores ? `stores ${t.stores}` : 'holds secrets'].join(' · ');
    return `<li class="${t.why ? 'no' : ''}" style="--hc:${t.npc ? '#e0a070' : h.color || '#eee'}"><span class="t"><b>${escapeHtml(t.name || '?')}</b> · ${who}` +
      `<small>${seen}</small>${t.why ? `<small class="why">${escapeHtml(t.why)}</small>` : ''}</span><button type="button" data-i="${i}">${t.why ? 'Look' : 'Go'}</button></li>`;
  }).join('') : '<li><span class="t">No one to raid here.</span></li>';
  $('raids-list').querySelectorAll('button[data-i]').forEach((b) => { b.onclick = () => { const t = list[Number(b.dataset.i)]; $('raids').classList.add('hidden'); jumpTo(t.x, t.y); }; });
};
$('raids-close').onclick = () => $('raids').classList.add('hidden');
$('myth-close').onclick = () => $('myth').classList.add('hidden');

// A peek into the client for local test scripts only.
if (location.hostname === 'localhost') {
  window.__m = { get cam() { return cam; }, get world() { return world; }, get me() { return me; }, get selected() { return selected; }, iso, HEIGHT, TW, TH, draw, doNext, todayList, get sparks() { return waterSparks.length; }, get others() { return [...others.values()]; } };
}

// Keyboard, for players at a computer: Esc closes whatever sheet is open; letters open the main screens.
//   G gather · S settlement · W sea wall · M myth · R raid list · T today · H home · N minimap · ? Codex · + − zoom · arrows pan
window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches('input, textarea')) { if (e.key !== 'Escape') return; e.target.blur(); } // Esc still closes the sheet you're typing in
  if (!$('raid').classList.contains('hidden') || !$('exp').classList.contains('hidden')) {
    if (e.key === 'Escape' && !$('exp').classList.contains('hidden')) $('exp-leave').click();
    return;
  }
  if (e.key === 'Escape') {
    const open = ['report', 'flood', 'myth', 'supplies', 'today', 'raids', 'codex', 'goals', 'plot', 'chat', 'tablet'].find((id) => !$(id).classList.contains('hidden'));
    if (open) { const btn = $(`${open}-close`) || $(open).querySelector('button.secondary, button.link'); if (btn) btn.click(); else $(open).classList.add('hidden'); }
    return;
  }
  if (!me || !me.house || [...document.querySelectorAll('section.screen')].some((s) => !s.classList.contains('hidden'))) return;
  if(e.key==='/'&&!$('hud').classList.contains('hidden')){e.preventDefault();$('wayfinder').click();return;}
  const keys = { g: 'btn-gather', s: 'btn-plot', w: 'btn-fortify', m: 'btn-myth', r: 'btn-raid', h: 'go-home', n: 'btn-mini', '?': 'btn-help', '+': 'zoom-in', '=': 'zoom-in', '-': 'zoom-out', t: 'today-open' };
  const pan = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (pan) { e.preventDefault(); cam.x += pan[0] * 80 / cam.zoom; cam.y += pan[1] * 60 / cam.zoom; requestMapDraw(); return; }
  const id = keys[e.key.toLowerCase()];
  if (id && $(id)) { e.preventDefault(); $(id).click(); }
});

// First Dawn and account controls.
let demoActive = false, returnScreen = null;
async function guest() {
  $('guest').disabled=true;
  try {
    await api('/api/guest',{});
    location.reload(); // reconnect the live channel with the new session
  } catch(e) { $('guest').disabled=false; say($('signin-msg'),e.message,true); }
}
$('guest').onclick=guest;
$('learn').onclick=()=>lesson(1);
$('skip').onclick=()=>$('lesson').close();
const dawnTrials=new Map();
function lesson(step) {
  const modal=$('lesson'), area=$('lesson-step');
  if (!modal.open) modal.showModal();
  area.innerHTML='<small>FIRST DAWN &nbsp; / &nbsp; '+step+' OF 3</small>';
  area.insertAdjacentHTML('beforeend','<progress max="3" value="'+step+'" aria-label="Lesson progress"></progress>');
  const add=(label,fn)=>{
    const btn=document.createElement('button');
    btn.textContent=label; btn.onclick=fn; area.append(btn);
  };
  if (step===1) {
    area.innerHTML+='<h2>Read the warning</h2><p>On a cracked stone, the Keeper finds three marks.</p><div class="marks">≈ ≈ ≈</div><p>Each ≈ means one block of rising water. How high will the wave be?</p>';
    add('One block',e=>{e.target.textContent='Count each mark once. Try again.';e.target.disabled=true;});
    add('Three blocks',()=>lesson(2));
  } else if (step===2) {
    area.innerHTML+='<h2>The shore is exposed</h2><p>You have enough stone for three blocks. Choose a defence and watch the wave hit this practice settlement.</p>';
    for(const wall of [true,false]) add(wall?'Build a sea wall on the coast':'Build a lookout tower inland', async()=>{
      area.querySelectorAll('button').forEach(b=>b.disabled=true);
      try {
        const d=await api('/api/dawn?wall='+Number(wall));
        if (!modal.open || !area.querySelector('button:disabled')) return;
        dawnTrials.set(wall,d.lost.length);modal.close(); demoActive=true;
        await raidUI.playStrike(d,icons());
      } catch(e) { demoActive=false; lesson(2); area.append(e.message); }
    });
  } else {
    area.innerHTML+='<h2>Remember the tide</h2><p>A three-block sea wall stops this wave. Taller waves need thicker walls too. In your game, test your defences for free in Settlement.</p>';
    for(const [wall,n] of dawnTrials){
      const result=document.createElement('div');result.className='trial-result';
      result.textContent=(wall?'Coastal wall':'Inland tower')+' · '+n+(n===1?' block lost':' blocks lost');area.append(result);
    }
    add('Play free',()=>{ modal.close();guest(); });
    add('Try another defence',()=>lesson(2));
  }
}
document.querySelectorAll('.save-game').forEach(b=>b.onclick=()=>$('save-dialog').showModal());
$('cancel-save').onclick=()=>$('save-dialog').close();
$('claim').onsubmit=async e=>{
  e.preventDefault();
  const msg=$('claim-msg');
  try {
    const r=await api('/api/claim',{email:$('save-email').value.trim()});
    say(msg,'Open the link in this browser to keep playing. ');
    if(r.devLink) { const a=document.createElement('a');a.href=r.devLink;a.textContent='Test save link';msg.append(a); }
  } catch(err){ say(msg,err.message,true); }
};

function insight() {
  const n=me.readings||0;
  return n+(n===1?' myth':' myths')+' solved · '+(n===0?'Solve one to see two disasters ahead.':n<3?'Two disasters visible. At 3, see who the next one hits.':n<6?'Next target revealed. At 6, see three disasters ahead.':'Three disasters and the next target revealed.')+' Check the Codex.';
}

// Render the player's recorded survival statistics. Never reconstruct these from a later settlement.
function story(el,s,tier,score,title) {
  el.className='story';
  const house=HOUSE_LIST().find(h=>h.id===me.house)?.name||'The island';
  const details=s?.saved!=null ? [s.saved+' of '+s.population+' people survived',s.hauled+' great stones hauled',s.lore+(s.lore===1?' fragment recovered':' fragments recovered'),s.wallHeld?'The sea wall held':'The sea breached the wall'] : [];
  const lines=[title,me.name+' · '+house,tier+' · '+score+' points',...details];
  el.innerHTML='<small>CHRONICLE OF THE FLOOD</small><h2>'+escapeHtml(lines[1])+'</h2><strong>'+escapeHtml(lines[2])+'</strong><p>'+details.join(' · ')+'</p>';
  const button=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.onclick=fn;el.append(b);};
  if(s?.strikeId) button('Replay the Flood',async e=>{
    const b=e.currentTarget;b.disabled=true;
    try {
      const d=await api('/api/strike/'+s.strikeId);
      d.history=lines;d.saved=s.saved;d.survival=s;d.house=me.house;
      returnScreen=el.closest('.screen').id; $(returnScreen).classList.add('hidden');
      await raidUI.playStrike(d,icons());
    } catch { if(returnScreen) $(returnScreen).classList.remove('hidden');returnScreen=null;b.textContent='Replay unavailable'; }
    finally {b.disabled=false;}
  });
  button('Save chronicle image',async()=>{
    const c=document.createElement('canvas');c.width=1000;c.height=1200;
    const g=c.getContext('2d'),img=new Image();img.src='/assets/dragon.webp';
    g.fillStyle='#071b22';g.fillRect(0,0,1000,1200);
    try { await img.decode();g.drawImage(img,0,0,1000,563); } catch {}
    const shade=g.createLinearGradient(0,220,0,563);shade.addColorStop(0,'#071b2200');shade.addColorStop(1,'#071b22');g.fillStyle=shade;g.fillRect(0,220,1000,343);
    g.textAlign='center';g.strokeStyle='#d7b270';g.lineWidth=3;g.strokeRect(26,26,948,1148);
    ['M E G A L I T H',...lines,location.host].forEach((line,i)=>{
      g.fillStyle=i===0||i===3?'#ffd490':'#fff1d8';g.font=(i===0?68:i===2?50:37)+'px Georgia';g.fillText(line,500,485+i*79,870);
    });
    const a=document.createElement('a');a.download='Megalith-Chronicle.png';a.href=c.toDataURL();a.click();
  });
  button('Share result',async()=>{
    const text=['Megalith · Before the Flood',...lines,location.origin].join('\n');
    try { if(navigator.share) await navigator.share({text});else {await navigator.clipboard.writeText(text);toastResult();} }
    catch(e){if(e.name!=='AbortError')window.prompt('Copy your chronicle',text);}
    function toastResult(){el.lastElementChild.textContent='Result copied';}
  });
}

const reduceEffects=matchMedia('(prefers-reduced-motion: reduce)').matches;
const council=$('council'), ranks=['','I','II','III','IV','V'];
let tab=0,acting=false;
$('council-open').onclick=()=>openCouncil(0);
$('council-x').onclick=()=>council.close();
async function refreshDiplomacy(notify){
 const prior=me;
 if(notify&&!(council.open&&tab===2))toast('Treaties updated','Open Council to review agreements.');
 try{
   const updated=await api('/api/me');
   if(acting||prior!==me||!updated.civ||updated.boardId!==prior.boardId)return;
   me=updated;renderHud();renderPanel();
   if(council.open&&tab===2){
     if(council.querySelector('.trade-editor[open]'))council.querySelector('p').textContent='New activity. Refresh when you finish editing.';
     else renderCouncil(notify?'Treaties updated.':'House progress updated.');
   }
 }catch{}
}
function openCouncil(i){
 if(!me.civ)return;
 tab=i;renderCouncil();council.showModal();council.scrollTop=0;
}
function renderCouncil(note=''){
 const c=me.civ, knows=k=>c.tech.includes(k), e=escapeHtml;
 const header=council.querySelector('h2'), nav=council.querySelector('nav'), body=council.querySelector('article');
 header.textContent=ranks[c.stage]+' · '+c.stageName;
 nav.replaceChildren();body.replaceChildren();
 council.querySelector('p').textContent=note||me.movesLeft+' moves · '+c.climate[0]+' · '+c.climate[3];
 function button(parent,text,fn,off=false){
   const b=document.createElement('button');b.textContent=text;b.disabled=off;b.onclick=fn;parent.append(b);return b;
 }
 function row(html){const r=document.createElement('section');r.innerHTML=html;body.append(r);return r;}
 async function send(data){
   if(acting)return;acting=true;
   try{
     me=await api(data?'/api/civilization':'/api/me',data);
     await refreshWorld();renderHud();renderPanel();renderCouncil(me.note);
     if(data?.op==='bequeath')council.scrollTop=0;
   }catch(err){council.querySelector('p').textContent=err.message;}
   finally{acting=false;}
 }
 async function claim(data){
   me=await api('/api/civilization',data);
   renderHud();renderPanel();renderCouncil(me.note);
   if(data.op==='dig')council.scrollTop=0;
   refreshWorld().catch(()=>{});
 }
 const action=(r,label,op,args={},off=false)=>button(r,label,()=>send({op,...args}),off);
 ['City','Voyages','Treaties'+(pending(me)?' · '+pending(me):''),'Ancestors'].forEach((label,i)=>button(nav,label,()=>openCouncil(i),i===tab));
 if(!tab){
   const {blocks,sacred,thresholds,haulTarget, hauled}=c.progress;
   const path=row(c.stages.map((name,i)=>`<button class="era" aria-pressed="${i+1===c.stage}" aria-label="${name}"><img alt="" src="${cityAsset(me.house,i+1,'landmark')}">${ranks[i+1]}</button>`).join('')+'<div></div>');
   path.className='eras';
   function preview(i){
     path.querySelectorAll('button').forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
     const tech=Object.values(c.tree).filter(t=>t[0]===i+1).map(t=>t[5]).join(' · ');
     const needs=[blocks+' / '+thresholds[i]+' blocks'];
     if(i>=3)needs.push((sacred?'✓ ':'')+'Temple or observatory');
     if(i===4)needs.push(hauled+' / '+haulTarget+' stones hauled');
     const state=i+1===c.stage?'Current':i<c.stage?'Reached':i===c.stage?'Next':'Later';
     path.querySelector('div').innerHTML='<b>'+state+' · '+c.stages[i]+'</b>'+
      (i>=c.stage?'<progress value="'+blocks+'" max="'+thresholds[i]+'"></progress>'+needs.join(' · '):'')+
      '<small>'+(tech||'Gathering · Construction · Exploration')+'</small>';
   }
   path.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>preview(i));
   preview(Math.min(c.stage,4));
   const {stocks,short}=outlook(me);
   const economy=row('<b>Stores now → in one game day</b><div>'+stocks.map(({key,have,end,full})=>
     `<span>${key==='ore'?'Ore':RES_LABEL[key]}<strong>${have} → ${+end.toFixed(1)}</strong>${full?'Full':''}</span>`).join('')+'</div>'+
     '<small>Estimate with current crews after meals · Capacity '+me.storeCap+' each</small>');
   economy.className='ledger';
   const warning=short?'Food will run out. Add workers to the fields.':stocks.some(r=>r.full)?'Build a granary or spend supplies to make room.':me.idle?me.idle+' idle · Assign workers in Gather.':'';
   if(warning) economy.insertAdjacentHTML('beforeend','<aside>'+warning+'</aside>');
   const leave=go=>{council.close();doNext(go);};
   button(economy,'Gather',()=>leave('gather'));
   button(economy,'Build',()=>leave('settlement'));
   if(c.stage===4 && hauled<haulTarget)button(economy,'Find megalith',()=>leave('haul'));
   button(economy,'Visit settlement',()=>visit(me,()=>{council.close();$('btn-gather').click();}));
   if(knows('drill')){
    const r=row('<b>Formation</b> · Shields strengthen walls 30%. Towers gain 50% in tower formation.<br>');
    for(const key of ['standard','shields','towers'])action(r,key,'formation',{key},c.formation===key);
   }
   for(const [key,[stage,parent,s,t,o,title,desc]] of Object.entries(c.tree)){
    const r=row('<b>'+ranks[stage]+' · '+title+'</b> '+desc+'<br>');
    r.dataset.study=key;
    const {price,reason}=research(me,key);
    if(reason && !knows(key))r.insertAdjacentHTML('beforeend','<small>'+price+' · '+reason+'</small>');
    action(r,reason?(knows(key)?'Learned':'Locked'):'Learn · '+price,'learn',{key},!!reason);
   }
 }else if(tab===1){
   const count=world.shores.reduce((n,x)=>n+(c.logbook?.[x.house]?.found.length||0),0);
   const r=row('<b>Outer islands · '+c.visited.length+'/4 shores · '+count+'/8 discoveries</b><br><small>'+
     (knows('sail')?'Sail through mist or scout for a full chart. Follow the gold diamonds to find lost sites.':'Learn Sailing at stage II to visit the outer islands.')+'</small>');
   if(c.watch?.rough)r.insertAdjacentHTML('beforeend','<small>Storm until dawn · Half the catch and 4 fewer supplies on new landings.</small>');
   action(r,c.fished===c.day?'Returns at dawn':'Fish','fish',{},!knows('sail')||c.fished===c.day);
   if(!knows('sail'))button(r,'View research',()=>openCouncil(0));
   const atlas=document.createElement('div');atlas.className='atlas-cards';body.append(atlas);
   for(const [index,s] of world.shores.entries()){
     const mapped=c.survey.includes(s.house)||me.house===s.house, visited=c.visited.includes(s.house);
     const log=c.logbook?.[s.house],isle=islands[s.house];
     const card=row(panorama(s.house)+'<div><small>'+(visited?'Landed':mapped?'Charted':'In mist')+' · '+(log?.found.length||0)+'/2 sites</small><b>'+e(s.name)+'</b>'+
      '<small>'+(visited?e(s.relic):'Land · 1 move · relic + '+c.climate[1])+'</small></div>');
     atlas.append(card);
     const panel=card.querySelector('div');
     if(!visited&&!mapped)action(panel,'Scout · 1 move','survey',{key:s.house},!me.movesLeft);
     button(panel,visited?'Revisit free':'Set sail',()=>explore(chart(true,c.year+index),s.name,
       {op:visited?'retrace':'sail',key:s.house},claim,{house:me.house,mapped,player:me.id,resource:c.climate[1],base:c.climate[2]-(c.watch?.rough?4:0),
       site:s,found:log?.found||[],revisit:visited}),!knows('sail'));
     if(visited){
       const book=document.createElement('details');
       book.innerHTML='<summary>Ship’s log</summary><p>'+isle.tale+'</p>'+
         (log?'<small>Last voyage · '+log.steps+' steps · '+log.hull+'/4 hull · '+log.corsairs+' victories</small>':'')+
         isle.sites.map(([, ,name,note],i)=>log?.found.includes(i)?'<p><b>'+name+'</b> '+note+'</p>':'<small>Missing site · revisit to discover</small>').join('');
       card.append(book);
     }
   }
 }else if(tab===2){
   renderTreaties(me,{row,button,send,haul:async party=>{
     if(acting)return;
     acting=true;
     try{
       me=await api(party?'/api/haul/party':'/api/haul',{});
       play('haul');renderHud();renderPanel();renderCouncil('One stone delivered to your House.');
       refreshWorld().catch(()=>{});
     }catch(err){council.querySelector('p').textContent=err.message;}
     finally{acting=false;}
   }});
 }else{
   ancestors(me,{row,button,send,build:()=>{council.close();doNext('settlement');},
     explore:(m,record)=>{
       const eligible=scroll=>record?inherit(c.tree,c.stage,c.tech,record,scroll).map(k=>c.tree[k][5]).join(', '):'';
       explore(chart(false,m.id,m.buildings),record?.bequest?.title||m.name+' · '+m.house,{op:'dig',id:m.id},claim,
         {house:m.house,buildings:m.buildings,season:m.season,year:c.year,player:me.id,
          stage:record?.stage,artifact:record?.bequest?.artifact,cache:!c.gift&&record?.bequest?.artifact?record.bequest.supply:null,
          plans:eligible(true),tools:eligible(false)});
     }
   });
 }
}

let skyTop=0;
new ResizeObserver(([entry])=>{skyTop=entry.target.getBoundingClientRect().bottom;}).observe($('hud'));
function drawCoasts(time){
 const g=ctx;
 g.save();
 for(const path of world.rivers){
   const [x,y]=iso(...path[0]);
   falls(g,x,y-3,time);
 }
 const tide=omenDay(me);
 for(const s of world.shores){
   const [x,y]=iso(s.x,s.y);
   if(tide>=8){
     g.save();g.translate(x,y);
     for(let i=0;i<2+Math.floor(tide/7);i++){
       const f=(time*(.09+tide*.004)+i*.381)%1;
       g.globalAlpha=Math.sin(f*Math.PI)*tide/40;
       g.strokeStyle='#c7fbff';g.lineWidth=1+tide/14;
       g.beginPath();g.ellipse(0,0,135-90*f,67-45*f,0,.25+i%2*3,2.5+i%2*3);g.stroke();
     }
     g.restore();
   }
   g.save();g.translate(x,y+5);
   for(let i=0;i<4;i++){
     g.fillStyle=['#9a795b','#fee6b9'][i%2];g.fillRect(-14+i*2,-i*2,28-i*4,2);
     const h=[15,12,5,9][i];
     g.fillStyle='#ecd4a0';g.fillRect(-10+6*i,-h-5,4,h);g.fillStyle='#84644c';g.fillRect(-10+6*i,-h-5,1,h);
   }
   g.fillStyle='#ffe1aa';g.fillRect(-12,-22,12,3);
   g.restore();
   for(const j of [0,1]){
     const angle=time*.17+j*3+x*.1;
     g.save();g.translate(x+107*Math.sin(angle),y+54*Math.cos(angle));
     g.scale(Math.cos(angle)<0?-1:1,1);
     g.fillStyle='#c7ffff99';g.fillRect(-20,2,25,1);
     g.fillStyle='#502c23';g.fill(new Path2D('M-11 -3L12 -4L6 2H-7Z'));
     g.fillStyle='#b37a42';g.fillRect(-10,-3,20,2);
     if(j){g.fillRect(-2,-22,1.5,20);g.fillStyle='#fff0c7';g.fill(new Path2D('M0 -21Q10 -13 9 -6L0 -5ZM-3 -17L-10 -6H-3Z'));g.fillStyle='#de5036';g.fillRect(-7,-22,6,2);}
     else{g.fillStyle='#edb670';g.fillRect(-2,-8,3,5);g.rotate(.3*Math.sin(time*3));g.fillRect(-8,-6,13,1);}
     g.restore();
   }
   const cx=s.x<32?16:48,cy=s.y<32?16:48;
   const [u,v]=iso(cx,cy);
   if(me?.civ&&s.house!==me.house&&!me.civ.survey.includes(s.house)){
     g.save();g.translate(u,v);g.scale(1,.55);
     const mist=g.createRadialGradient(0,0,60,0,0,393);
     mist.addColorStop(0,'#94afbaba');mist.addColorStop(.52,'#a6bbc981');mist.addColorStop(1,'#a6c8d300');
     g.fillStyle=mist;g.fillRect(-400,-400,800,800);
     for(let j=0;j<26;j++){
       const dx=Math.sin(j*161+time*.026)*230,dy=Math.cos(j*33)*147;
       const fog=g.createRadialGradient(dx,dy,0,dx,dy,90);
       fog.addColorStop(0,'#d6f0ff1f');fog.addColorStop(1,'#d0e3f000');g.fillStyle=fog;g.fillRect(dx-90,dy-90,180,180);
     }
     g.restore();
   }
   g.strokeStyle='#e6ffff';g.lineWidth=1.2;
   for(let j=0;j<6;j++){
     const a=time*.18+j*.05+x,b=x+130*Math.sin(a),d=y-32+44*Math.cos(a)+j%3*6;
     const f=Math.sin(time*5+j)*3;g.beginPath();g.moveTo(b-4,d-f);g.lineTo(b,d);g.lineTo(b+4,d-f);g.stroke();
   }
 }
 g.restore();
}

// Launch existing game actions so costs and prerequisites stay in one place.
function showHarbour(){
 if(!me?.dayClock||me.tutorial)return;
 const day=challenge(me),hub=$('leisure');
 hub.querySelector('small').textContent='Day '+me.dayClock.day+' · '+moveWords(me.movesLeft);
 const pairs=best(day.key),sea=best(day.key+'/sea');
 $('play-pairs').querySelector('span').textContent=pairs?'Best today · '+pairs+' turns':'Find six pairs';
 $('play-crossing').querySelector('span').textContent=sea?'Best today · '+sea+' commands':'Reach the harbour in as few commands as possible';
 if(!hub.open)hub.showModal();
}
$('leisure-open').onclick=showHarbour;
$('pairs-back').onclick=()=>{$('pairs').close();showHarbour();};
function activity(id,fn){
 $(id).onclick=()=>{
  $('leisure').close();closeToday();
  if(me?.dayClock&&!me.tutorial)fn(challenge(me));
 };
}
activity('play-pairs',playPairs);
activity('play-walk',()=>visit(me,()=>$('btn-gather').click()));
activity('play-drill',()=>rehearse(true));
activity('play-crossing',day=>explore(chart(true,day.seed),'Practice voyage',{key:'practice'},null,
 {house:me.house,player:day.key,mapped:true,practice:n=>best(day.key+'/sea',n)}));
const destinations=[
 ['Harbour','Free daily challenges and practice','leisure-open'],
 ['Today','Moves, reset countdown and daily plan','today-open'],
 ['Gather','Assign workers and exchange supplies','btn-gather'],
 ['Settlement','Build and rehearse the Flood','btn-plot'],
 ['Research','Develop your city and learn Sailing',0],
 ['Voyages','Explore islands and fight corsairs',1],
 ['Treaties','Trade or agree a pact',2],
 ['Ancestors','Explore buried settlements',3],
 ['Raid','Attack a fortress','btn-raid'],
 ['Myth','Read today’s warning','btn-myth'],
 ['House chat','Talk to your allies','btn-chat'],
 ['Goals','Check your progress','btn-goals'],
 ['Find home','Centre the map on your plot','go-home'],
 ['Codex','Rules and keyboard shortcuts','btn-help']
];
const actions=$('actions'),filter=actions.querySelector('input');
function listActions(){
 const list=actions.querySelector('div');
 list.replaceChildren();
 for(const [title,description,target] of destinations){
  if(target==='leisure-open' && (me.tutorial||!me.dayClock))continue;
  if(!(title+' '+description).toLowerCase().includes(filter.value.trim().toLowerCase()))continue;
  const b=document.createElement('button'),hint=document.createElement('span');
  b.textContent=title;hint.textContent=description;b.append(hint);
  b.disabled=typeof target==='number'?!me.civ:$(target).disabled;
  b.onclick=()=>{actions.close();if(typeof target==='number')openCouncil(target);else $(target).click();};
  list.append(b);
 }
 actions.querySelector('p').textContent=list.childElementCount?'':'No matches. Try “build” or “trade”.';
}
$('wayfinder').onclick=()=>{
 filter.value='';listActions();actions.showModal();actions.scrollTop=0;
 if(matchMedia('(pointer:fine)').matches)filter.focus();
};
$('actions-x').onclick=()=>actions.close();
filter.oninput=listActions;
actions.onkeydown=e=>{
 e.stopPropagation();
 if(e.key==='Enter'&&e.target===filter){e.preventDefault();actions.querySelector('div button:enabled')?.click();}
};
function reflectFold(){
 const folded=$('panel').classList.contains('min');
 $('panel-min').setAttribute('aria-expanded',String(!folded));
 $('panel-min').setAttribute('aria-label',folded?'Show selected tile':'Fold tile details');
}
new MutationObserver(reflectFold).observe($('panel'),{attributes:true,attributeFilter:['class']});
reflectFold();

// Keep returning players and skipped guides out of the opening flow.

function updateOpening(start=false){
 const entry=$('first-open'), dialog=$('first-steps'), key=openingKey(me);
 entry.hidden=true;
 if(!key||!world){if(dialog.open)dialog.close();return;}
 if(!openingStates.has(key)){
   let ids=[];
   try{ids=JSON.parse(localStorage.getItem(key)||'null');}catch{ids=null;}
   openingStates.set(key,Array.isArray(ids)?new Set(ids):null);
 }
 if(start&&!openingStates.get(key))openingStates.set(key,new Set());
 const saved=openingStates.get(key);
 if(!saved){if(dialog.open)dialog.close();return;}
 const tasks=milestones(me,world);
 const before=saved.size;
 for(const task of tasks){
   if(task.done)saved.add(task.id);
   task.done=saved.has(task.id);
 }
 const count=tasks.filter(t=>t.done).length;
 if(start||before!==saved.size){
   try{localStorage.setItem(key,JSON.stringify([...saved]));}catch{}
   if(!start)toast(count===3?'First steps complete':'First steps · '+count+' / 3',count===3?'Your people are ready to explore.':'Choose another goal in Today.');
 }
 entry.hidden=false;
 entry.textContent='First steps · '+count+' / 3 complete ›';
 if(dialog.open&&before!==saved.size)drawOpening(tasks,count);
 return {tasks,count};
}
function drawOpening(tasks,count){
 $('first-status').textContent='FIRST STEPS  ·  '+count+' / 3  ·  '+moveWords(me.movesLeft);
 $('first-title').textContent=count===3?'Your village is ready':count?'Choose your next goal':'What will you do first?';
 const box=$('first-options');
 const focused=document.activeElement?.dataset.mission;
 box.replaceChildren();
 for(const t of tasks){
   const b=document.createElement('button');
   b.dataset.mission=t.id;b.disabled=t.done;
   const art=t.id==='sea'?'/assets/sunship.svg':cityAsset(me.house,me.civ.stage,t.id==='people'?'home':'shelter');
   b.innerHTML='<img alt="" src="'+art+'"><span><b>'+t.title+'</b><small>'+t.why+'</small><strong>'+(t.done?'✓ Complete':t.text+' ›')+'</strong></span>';
   b.onclick=()=>{
     $('first-steps').close();closeToday();doNext(t.go);
     if(t.go==='research'){
       const target=council.querySelector('[data-study="sail"] button');
       target?.focus();target?.scrollIntoView({block:'center'});
     }
   };
   box.append(b);
 }
 if(focused)(box.querySelector('button:enabled')||$('first-close')).focus();
}
function showOpening(start=false,claimed=false){
 const info=updateOpening(start);
 if(!info)return;
 drawOpening(info.tasks,info.count);
 $('first-intro').textContent=(claimed?'Home reward received · +8 stone and +4 timber. ':'')+
   (info.count===3?'Try a voyage in Council or visit the Harbour for practice.':'Spend supplies, save your moves. Return through Today.');
 $('first-close').textContent=info.count===3?'Back to the island':'Explore on my own';
 $('first-steps').showModal();
}
$('first-open').onclick=()=>showOpening();
$('first-close').onclick=()=>$('first-steps').close();
$('town-walk').onclick=()=>visit(me,()=>{
 $('plot').classList.add('hidden');
 $('btn-gather').click();
});

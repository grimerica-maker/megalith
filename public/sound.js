import {prefs} from './preferences.js';
// Recorded assets are fetched only after opt-in.
// Ambient: a low drone, wind, the sea, and now and then a soft plucked note.
// Effects: synthesized with ZzFX (MIT, public/zzfx.js), built once and cached, played through our own mixer.
import { zzfxBuild, ZZFX_RATE } from './zzfx.js';

// ZzFX settings: [volume, randomness, frequency, attack, sustain, release, shape, shapeCurve, slide, deltaSlide,
//   pitchJump, pitchJumpTime, repeatTime, noise, modulation, bitCrush, delay, sustainVolume, decay, tremolo, filter]
const FX = {
  ui: [0.25, 0, 880, 0, 0.01, 0.05, 1, , , , , , , , , , , , 0.5],
  knock: [0.7, 0.1, 140, , 0.02, 0.09, 4, 1.5, -5, , , , , 0.8, , , , 0.6],
  build: [0.9, 0.1, 80, 0.01, 0.05, 0.25, 4, 2, -2, , , , , 1.2, , 0.1, , 0.5],
  fire: [0.6, 0.1, 150, 0.05, 0.05, 0.3, 4, 1, 15, , , , , 3, , , , 0.5],
  hit: [1, 0.2, 60, , 0.1, 0.6, 4, 2, -1, , , , , 2, , 0.2, 0.1, 0.6],
  crumble: [0.9, 0.3, 45, 0.01, 0.2, 0.8, 4, 3, , , , , , 4, , 0.3, 0.15, 0.5, , 0.3],
  arrow: [0.35, 0.1, 900, , 0.02, 0.12, 4, 0, -40, , , , , , , , , 0.3],
  burn: [0.5, 0.2, 200, 0.1, 0.4, 0.6, 4, 1, , , , , , 5, , , , , 0.4, 0.6],
  chime: [0.4, 0, 1320, , 0.04, 0.3, , 2, , , , , , , , , 0.08, 0.5],
  loot: [0.5, , 1400, , 0.02, 0.2, 1, 1.5, , , 400, 0.05],
  fail: [0.4, , 200, 0.02, 0.08, 0.2, 2, 1, -3, , , , , , , , , 0.6],
  dragon: [0.9, 0.1, 40, 0.5, 1, 2, 0, 1, , , , , , 0.6, 5, , , 0.4, , 0.3],
  splash: [0.7, 0.2, 300, 0.01, 0.1, 0.5, 4, 1, -8, , , , , 4],
  door: [0.6, 0.1, 90, 0.02, 0.15, 0.3, 2, 2, -1, , , , , 0.5, , , , 0.6],
  recruit: [0.4, , 523, , 0.05, 0.2, 1, , , , 262, 0.06],
  haul: [0.9, 0.1, 55, 0.05, 0.4, 0.6, 2, 3, -0.5, , , , , 0.6, , 0.1, , 0.7],
  step: [0.12, 0.2, 110, , 0.01, 0.04, 4, 1, , , , , , 1.5],
};
// Recorded sounds and music from 0 A.D. (Wildfire Games, CC BY-SA 3.0; see assets/AUDIO-LICENSE.txt).
// Short sounds are decoded once into buffers; music streams from an <audio> element and loops quietly.
const SAMPLES = { catapult: 'snd-catapult.mp3', stone: 'snd-stone.mp3', thunder: 'snd-thunder.mp3', waves: 'snd-waves.mp3' };
const TRACKS = { island: 'snd-peaks-of-atlas.mp3', raid: 'snd-calm-before-the-storm.mp3' };
const buffers = {};
function loadSample(name) {
  if (buffers[name] !== undefined || !ctx) return;
  buffers[name] = null; // loading
  fetch(`/assets/${SAMPLES[name]}`).then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a))
    .then((b) => { buffers[name] = b; }).catch(() => { delete buffers[name]; });
}
function sample(name, vol = 1, rate = 1, bus = master) {
  const b = buffers[name];
  if (!b) { loadSample(name); return false; }
  const src = ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 0.06);
  const g = ctx.createGain(); g.gain.value = vol; src.connect(g).connect(bus); src.start();
  return true;
}
let music = null, track = 'island';
// Music can be off while effects stay on (the ♪ button: all on → effects only → off). Remembered.
let musicWanted = true;
try { musicWanted = localStorage.getItem('megalithMusic') !== '0'; } catch {}
export function isMusicOn() { return enabled && musicWanted; }
export function setMusic(on) {
  musicWanted = !!on;
  try { localStorage.setItem('megalithMusic', on ? '1' : '0'); } catch {}
  if (musicWanted) startMusic(); else stopMusic();
}
function startMusic() {
  if (!enabled || !musicWanted || document.hidden) return;
  if (!music) { music = new Audio(); music.loop = true; music.preload = 'none'; }
  const want = `/assets/${TRACKS[track]}`;
  if (!music.src.endsWith(want)) { music.src = want; }
  music.volume = (track === 'raid' ? 0.3 : 0.22)*prefs.music/100;
  music.play().catch(() => {});
}
function stopMusic() { if (music) music.pause(); }
// Which music fits what's on screen: the island, or a raid.
export function setTrack(name) {
  if (!TRACKS[name] || track === name) return;
  track = name;
  if (enabled && music) { music.pause(); startMusic(); }
}

const fxCache = {};
function fx(name, vol = 1) {
  if (!FX[name]) return false;
  let b=fxCache[name];
  if(!b){
    const samples=zzfxBuild(...FX[name]);
    b=fxCache[name]=ctx.createBuffer(1,samples.length,ZZFX_RATE);
    b.getChannelData(0).set(samples);
  }
  const src = ctx.createBufferSource(); src.buffer = b;
  src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.08; // a little variety each time
  const g = ctx.createGain(); g.gain.value = 0.55 * vol;
  src.connect(g).connect(master); src.start();
  return true;
}

let ctx = null, master = null, ambient = null, enabled = false;
const KEY = 'megalithSound';
let air,place='island',lastRubble=-1;
const noises=new Map();
export function mixLevels(){
 if(ctx){
   master.gain.setTargetAtTime(enabled ? .007*prefs.effects:0,ctx.currentTime,.018);
   air.gain.setTargetAtTime(enabled ? .007*prefs.ambience:0,ctx.currentTime,.018);
 }
 if(music)music.volume=(track==='raid' ? .30:.22)*prefs.music/100;
}
export function soundscape(name){
 place=name;
 if(!enabled||document.hidden||!ctx)return;
 if(place==='village'){pluck(392,.055,air);pluck(587,.04,air,.17);}
 if(place==='voyage')sample('waves',.19,1.08,air);
}

export function isEnabled() { return enabled; }

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  air=ctx.createGain();
  const limiter=ctx.createDynamicsCompressor();
  limiter.threshold.value=-9;limiter.ratio.value=5;
  master.connect(limiter);air.connect(limiter);limiter.connect(ctx.destination);
  master.gain.value=enabled ? .007*prefs.effects:0;
  air.gain.value=enabled ? .007*prefs.ambience:0;
  return ctx;
}

function noiseBuffer(seconds = 2) {
  if(noises.has(seconds))return noises.get(seconds);
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  noises.set(seconds,b);return b;
}

function startAmbient() {
  if (ambient || !ensure()) return;
  const out = ctx.createGain();
  out.gain.value = 0;
  out.gain.linearRampToValueAtTime(0.12, ctx.currentTime + 4); // quiet under the music
  out.connect(air);
  const nodes = [];
  // A low drone: two detuned voices through a soft filter that breathes.
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320; lp.connect(out);
  for (const [f, type, g] of [[55, 'sawtooth', 0.05], [82.4, 'triangle', 0.08], [55.4, 'sine', 0.12]]) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
    const gn = ctx.createGain(); gn.gain.value = g; o.connect(gn).connect(lp); o.start(); nodes.push(o);
  }
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 140; lfo.connect(lfoGain).connect(lp.frequency); lfo.start(); nodes.push(lfo);
  // Wind and sea: noise through slowly moving filters.
  const noise = ctx.createBufferSource(); noise.buffer = noiseBuffer(4); noise.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 0.6;
  const ng = ctx.createGain(); ng.gain.value = 0.05;
  noise.connect(bp).connect(ng).connect(out); noise.start(); nodes.push(noise);
  const swell = ctx.createOscillator(); swell.frequency.value = 0.09;
  const sg = ctx.createGain(); sg.gain.value = 0.045; swell.connect(sg).connect(ng.gain); swell.start(); nodes.push(swell);
  const sweep = ctx.createOscillator(); sweep.frequency.value = 0.03;
  const swg = ctx.createGain(); swg.gain.value = 300; sweep.connect(swg).connect(bp.frequency); sweep.start(); nodes.push(sweep);
  // Now and then, a soft note from an old scale.
  const scale = [220, 246.9, 293.7, 329.6, 392, 440, 493.9];
  const timer = setInterval(() => {
    if (!enabled||document.hidden||track==='raid'||!prefs.ambience) return;
    if(place==='village'){
      sample('stone',.10,.85,air);
      pluck(196,.024,air,.15);pluck(294,.021,air,.49);
      return;
    }
    if(place==='voyage'||Math.random()<.18)sample('waves',.12,.94,air); // the real sea, now and then
    if (Math.random() < 0.35) return;
    const f = scale[Math.floor(Math.random() * scale.length)] / (Math.random() < 0.5 ? 2 : 1);
    pluck(f, 0.05, out);
  }, 5200);
  ambient = { out, nodes, timer };
}

function stopAmbient() {
  if (!ambient) return;
  const a = ambient; ambient = null;
  a.out.gain.cancelScheduledValues(ctx.currentTime);
  a.out.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
  clearInterval(a.timer);
  setTimeout(() => a.nodes.forEach((n) => { try { n.stop(); } catch {} }), 2500);
}

function pluck(freq, vol = 0.12, dest = master, when = 0) {
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = freq;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
  o.connect(g).connect(dest); o.start(t); o.stop(t + 1.7);
}

function thud(freq = 90, vol = 0.35, len = 0.25, when = 0) {
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(freq * 1.8, t); o.frequency.exponentialRampToValueAtTime(freq, t + len * 0.6);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.05);
}

function hiss(from, to, vol, len, q = 1, when = 0) {
  const t = ctx.currentTime + when;
  const s = ctx.createBufferSource(); s.buffer = noiseBuffer(1); s.loop=true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + len + 0.05);
}

export function play(name) {
  if (!enabled || document.hidden || !prefs.effects || !ensure()) return;
  if (ctx.state === 'suspended') ctx.resume();
  switch (name) {
    case 'quake': thud(42,.28,1.4);thud(55,.19,.95,.44);hiss(180,65,.19,2,.7);break;
    case 'retreat': sample('waves',.26,.76);hiss(780,140,.14,2.3,.7);break;
    case 'dawn': [293.7,440,587.3].forEach((f,i)=>pluck(f,.065,master,i*.42));break;
    case 'bolt-shot': hiss(2200,340,.17,.55,3);fx('arrow');break;
    case 'firepot-shot': hiss(250,1300,.24,.8);fx('burn',.55);break;
    case 'crumble':
      if(ctx.currentTime-lastRubble<.105)return;
      lastRubble=ctx.currentTime;fx('crumble',.82);thud(48,.22,.52);sample('stone',.31,.74);break;
    case 'success': [392, 493.9, 587.3, 784].forEach((f, i) => pluck(f, 0.1, master, i * 0.09)); break;
    case 'flood': hiss(150, 60, 0.4, 3, 0.4); thud(40, 0.4, 2.5); fx('dragon'); sample('thunder', 0.7); break;
    case 'dragon': fx('dragon'); sample('thunder', 0.5); break;
    case 'hit': fx('hit'); thud(60, 0.35, 0.4); break;
    case 'fire': thud(73,.24,.38);hiss(1700,230,.12,.48);if (!sample('catapult', 0.9)) fx('fire'); break;
    case 'build': fx('build', 0.6); sample('stone', 0.8); break;
    case 'splash': fx('splash'); sample('waves', 0.35, 1.3); break;
    default: if (!fx(name)) pluck(660, 0.05);
  }
}

export function setEnabled(on) {
  enabled = !!on;
  try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch {}
  if (enabled) {
    if (ensure()) { if (ctx.state === 'suspended') ctx.resume(); startAmbient(); Object.keys(SAMPLES).forEach(loadSample); }
    startMusic();
  } else { stopAmbient(); stopMusic(); }
  mixLevels();
}

// Remembered choice. Browsers only allow sound after a tap, so a saved "on" waits for the first tap.
export function initSound() {
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){stopMusic();ctx?.suspend().catch(()=>{});}
    else if(enabled&&ctx){ctx.resume().catch(()=>{});startMusic();}
  });
  let saved = '0';
  try { saved = localStorage.getItem(KEY) || '0'; } catch {}
  if (saved === '1') {
    const once = () => { if(enabled)setEnabled(true); window.removeEventListener('pointerdown', once);window.removeEventListener('keydown',once); };
    window.addEventListener('pointerdown', once);window.addEventListener('keydown',once);
    enabled = true;
  }
}

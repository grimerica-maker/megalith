// Sound, made in the browser with Web Audio: no files to download. Off until the player turns it on.
// Ambient: a low drone, wind, the sea, and now and then a soft plucked note. Effects: short and quiet.

let ctx = null, master = null, ambient = null, enabled = false;
const KEY = 'megalithSound';

export function isEnabled() { return enabled; }

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.7;
  master.connect(ctx.destination);
  return ctx;
}

function noiseBuffer(seconds = 2) {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function startAmbient() {
  if (ambient || !ensure()) return;
  const out = ctx.createGain();
  out.gain.value = 0;
  out.gain.linearRampToValueAtTime(0.22, ctx.currentTime + 4);
  out.connect(master);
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
    if (!enabled || Math.random() < 0.35) return;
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
  const s = ctx.createBufferSource(); s.buffer = noiseBuffer(1);
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + len + 0.05);
}

export function play(name) {
  if (!enabled || !ensure()) return;
  if (ctx.state === 'suspended') ctx.resume();
  switch (name) {
    case 'ui': pluck(660, 0.05); break;
    case 'knock': thud(220, 0.2, 0.12); thud(180, 0.15, 0.12, 0.09); break;
    case 'build': thud(70, 0.4, 0.3); hiss(1200, 300, 0.12, 0.25, 0.8); break;
    case 'success': [392, 493.9, 587.3, 784].forEach((f, i) => pluck(f, 0.1, master, i * 0.09)); break;
    case 'fail': pluck(196, 0.1); pluck(185, 0.1, master, 0.18); break;
    case 'chime': pluck(987.8, 0.08); pluck(1318.5, 0.06, master, 0.06); break;
    case 'fire': hiss(300, 2400, 0.25, 0.5, 0.7); break;
    case 'hit': thud(60, 0.5, 0.4); hiss(900, 120, 0.25, 0.4, 0.6); break;
    case 'flood': hiss(150, 60, 0.4, 3, 0.4); thud(40, 0.4, 2.5); break;
    default: break;
  }
}

export function setEnabled(on) {
  enabled = !!on;
  try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch {}
  if (enabled) { if (ensure()) { if (ctx.state === 'suspended') ctx.resume(); startAmbient(); } }
  else stopAmbient();
}

// Remembered choice. Browsers only allow sound after a tap, so a saved "on" waits for the first tap.
export function initSound() {
  let saved = '0';
  try { saved = localStorage.getItem(KEY) || '0'; } catch {}
  if (saved === '1') {
    const once = () => { setEnabled(true); window.removeEventListener('pointerdown', once); };
    window.addEventListener('pointerdown', once);
    enabled = true;
  }
}

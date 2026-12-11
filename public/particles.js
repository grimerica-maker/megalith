// A small particle system, in the spirit of LittleJS's emitters (MIT, Frank Force): each effect is a preset of
// start and end colour, size, life, speed, spread, gravity and drag, and an emitter just spawns particles from it.
// Coordinates are whatever the caller draws in (map pixels, raid metres); the caller sets up the transform.

const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;
const rgba = ([r, g, b, a], [r2, g2, b2, a2], k) =>
  `rgba(${Math.round(lerp(r, r2, k))},${Math.round(lerp(g, g2, k))},${Math.round(lerp(b, b2, k))},${lerp(a, a2, k).toFixed(3)})`;

// up is negative y (screen pixels). angle 0 points up; spread is the cone either side, in radians.
export const PRESETS = {
  dust: { color: [[150, 130, 105, 0.55], [120, 105, 90, 0]], size: [3, 9], life: [0.7, 1.3], speed: [10, 28], spread: 1.5, gravity: -4, drag: 2.5, shape: 'circle' },
  splash: { color: [[220, 240, 250, 0.9], [120, 180, 210, 0]], size: [1.5, 1], life: [0.5, 0.9], speed: [30, 60], spread: 0.6, gravity: 140, drag: 0.5, shape: 'square' },
  spray: { color: [[235, 245, 250, 0.6], [200, 225, 240, 0]], size: [2, 6], life: [0.4, 0.8], speed: [15, 30], spread: 1.2, gravity: 30, drag: 2, shape: 'circle' },
  sparks: { color: [[255, 230, 140, 1], [255, 120, 40, 0]], size: [1.5, 0.5], life: [0.4, 0.9], speed: [25, 70], spread: Math.PI, gravity: 60, drag: 1, shape: 'square', additive: true },
  embers: { color: [[255, 190, 90, 0.9], [255, 80, 30, 0]], size: [1.5, 0.6], life: [0.8, 1.6], speed: [8, 20], spread: 0.6, gravity: -18, drag: 0.8, shape: 'square', additive: true, wobble: 14 },
  smoke: { color: [[60, 52, 48, 0.45], [90, 85, 80, 0]], size: [4, 14], life: [1.2, 2.2], speed: [6, 14], spread: 0.4, gravity: -10, drag: 0.6, shape: 'circle', wobble: 6 },
  gold: { color: [[255, 225, 120, 1], [255, 200, 80, 0]], size: [1.5, 1], life: [0.6, 1.1], speed: [12, 30], spread: Math.PI, gravity: -6, drag: 1.5, shape: 'star', additive: true },
};

// Players who ask their device for less motion get a third of the particles.
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Particles {
  constructor() { this.list = []; this.last = performance.now(); }
  // Spawn n particles of a preset at (x, y). scale multiplies sizes and speeds (for zoomed views).
  emit(name, x, y, n = 10, scale = 1) {
    const p = PRESETS[name]; if (!p) return;
    if (calm) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = (Math.random() * 2 - 1) * p.spread, sp = rand(...p.speed) * scale;
      this.list.push({ p, x, y, vx: Math.sin(a) * sp, vy: -Math.cos(a) * sp, age: 0, life: rand(...p.life), scale, seed: Math.random() * 6.28 });
    }
    if (this.list.length > 600) this.list.splice(0, this.list.length - 600);
  }
  get busy() { return this.list.length > 0; }
  step() {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    for (const q of this.list) {
      q.age += dt;
      const d = Math.max(0, 1 - q.p.drag * dt);
      q.vx *= d; q.vy = q.vy * d + q.p.gravity * q.scale * dt;
      q.x += (q.vx + (q.p.wobble ? Math.sin(q.age * 5 + q.seed) * q.p.wobble * q.scale * dt * 3 : 0)) * dt;
      q.y += q.vy * dt;
    }
    this.list = this.list.filter((q) => q.age < q.life);
  }
  draw(ctx) {
    this.step();
    for (const q of this.list) {
      const k = q.age / q.life, p = q.p, sz = lerp(p.size[0], p.size[1], k) * q.scale;
      ctx.globalCompositeOperation = p.additive ? 'lighter' : 'source-over';
      ctx.fillStyle = rgba(p.color[0], p.color[1], k);
      if (p.shape === 'circle') { ctx.beginPath(); ctx.arc(q.x, q.y, sz / 2, 0, Math.PI * 2); ctx.fill(); }
      else if (p.shape === 'star') { ctx.fillRect(q.x - sz, q.y - sz / 4, sz * 2, sz / 2); ctx.fillRect(q.x - sz / 4, q.y - sz, sz / 2, sz * 2); }
      else ctx.fillRect(q.x - sz / 2, q.y - sz / 2, sz, sz);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

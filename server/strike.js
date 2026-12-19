// Disasters striking a real settlement: a wave from the sea, an earthquake, and fire rain.
// Each runs in the same physics as raids, against the player's own buildings. Deterministic: the same level,
// event and seed always give the same result, which is how replays and rehearsals work.
import { planck, buildWorld, applyDamage, burn, needsFrame, recordFrame, startHp, STEP, DMG_PER_IMPULSE } from './physics.js';
import { BUILDINGS, PLOT_W, PLOT_H, hpOf, firmCells } from './settlement.js';
import { rng } from './world.js';

const MAX_STEPS = 60 * 12;
// A building that ends up this far from where it was built, or tipped this far over, has fallen.
const MOVED = 0.7, TIPPED = 0.5;

// ---------- water ----------
const RHO_G = 10 * 0.6;   // how hard still water presses (a little gentler than real water, so walls of honest height hold)
const SURGE = 4;          // how fast the wave runs, m/s
const DRAG = 1.6;         // how hard the wave's leading edge slams into what it reaches
const SOAK = 10;          // strength per second a submerged wooden building loses
// The water's height over time: rises fast, holds, then drains away.
function waveEnvelope(t, hold) {
  if (t < 0.8) return t / 0.8;
  if (t < 0.8 + hold) return 1;
  return Math.max(0, 1 - (t - 0.8 - hold) / 2);
}

// The column a point is in, counted from the sea: 0 is the edge the sea comes from.
const seaU = (x, side) => (side === 'right' ? PLOT_W - x : x);

// Walk the water in from the sea, column by column. Each column's stack either stops the water (if it stands
// at least as high as the water) or takes some of its force off as it spills over.
function waterLevels(bodies, side, W, front, tops, lin, lout) {
  // The front can recede or be stopped early. Clear even columns we won't reach.
  tops.fill(0);
  lin.fill(0);
  lout.fill(0);
  for (const body of bodies.values()) {
    const p = body.getPosition();
    const c = Math.floor(seaU(p.x, side));
    if (c >= 0 && c < PLOT_W) tops[c] = Math.max(tops[c], p.y + 0.5);
  }
  let L = W;
  for (let c = 0; c < PLOT_W; c++) {
    if (front < c || L <= 0.02) break;
    lin[c] = L;
    lout[c] = tops[c] >= L - 0.05 ? 0 : (L - 0.5 * tops[c]) * 0.97;
    L = lout[c];
  }
  return L;
}

function simWave(ctx, ev) {
  const { world, bodies, state, level } = ctx;
  const dir = ev.side === 'right' ? -1 : 1;
  const hold = ev.flood ? 4.5 : 2.8;
  const hits = [];
  hookImpacts(ctx, hits);
  const tops = new Float64Array(PLOT_W), lin = new Float64Array(PLOT_W), lout = new Float64Array(PLOT_W);
  let peakFlooded = 0, end = MAX_STEPS;
  for (let step = 0; step < end; step++) {
    const t = step * STEP;
    const W = ev.height * waveEnvelope(t, hold);
    const front = -4 + 7 * t;
    const beyond = waterLevels(bodies, ev.side, W, front, tops, lin, lout);
    let flooded = 0;
    for (let c = 0; c < PLOT_W; c++) if (lout[c] > 0.25) flooded++;
    peakFlooded = Math.max(peakFlooded, flooded);
    for (const [id, body] of bodies) {
      const p = body.getPosition();
      const c = Math.floor(seaU(p.x, ev.side));
      // Out at sea (before the edge) or beyond the plot, use the water there.
      const Lin = c < 0 ? W : c >= PLOT_W ? beyond : lin[c];
      const Lout = c < 0 ? W : c >= PLOT_W ? beyond : lout[c];
      if (Lin <= 0) continue;
      const yb = p.y - 0.5;
      const dIn = Math.min(1, Math.max(0, Lin - yb)), dOut = Math.min(1, Math.max(0, Lout - yb));
      if (!dIn && !dOut) continue;
      // Still water presses on the face toward the sea, minus whatever presses back from behind.
      const press = RHO_G * (dIn * Math.max(0, Lin - yb - dIn / 2) - dOut * Math.max(0, Lout - yb - dOut / 2));
      // The leading edge of the wave slams into what it reaches; behind it the water mostly just presses.
      const v = body.getLinearVelocity();
      const behind = front - seaU(p.x, ev.side);
      const slam = behind >= 0 && behind < 2.5 ? 1 : 0.15;
      const drag = DRAG * dIn * Math.max(0, SURGE * slam - v.x * dir);
      // Water holds things up: wood floats, stone gets lighter and slides more easily.
      const lift = 10 * 0.96 * dOut;
      body.applyForceToCenter(planck.Vec2(dir * (press + drag), lift), true);
      // Wood under water rots and breaks apart; stone barely minds.
      if (dOut > 0.2 && state.hp[id] !== Infinity) {
        const kind = level.byId[id].kind;
        hits.push([id, SOAK * dOut * STEP * (BUILDINGS[kind].flammable ? 1 : 0.1)]);
      }
    }
    world.step(STEP, 8, 3);
    applyDamage(ctx, step, hits.splice(0));
    // The water drawn in the replay: its height in every column, and where the front has got to.
    if (needsFrame(ctx, step)) {
      const waterCols = Array.from(lout, h => Math.round(h * 100) / 100);
      recordFrame(ctx, step, [], { w: [Math.round(W * 100) / 100, Math.round(front * 100) / 100, waterCols, Math.round(beyond * 100) / 100] });
    }
    if (W <= 0 && step > 120 && end === MAX_STEPS) end = Math.min(MAX_STEPS, step + 90); // let things settle once it drains
  }
  return { flooded: peakFlooded / PLOT_W };
}

// ---------- earthquake ----------
function simQuake(ctx, ev) {
  const { world, bodies, ground } = ctx;
  const hits = [];
  hookImpacts(ctx, hits);
  const w = 2 * Math.PI * 2.1, dur = 4.5;
  const env = (t) => (t < 0.6 ? t / 0.6 : t < dur - 1.2 ? 1 : Math.max(0, (dur - t) / 1.2));
  const target = (t) => [ev.amp * Math.sin(w * t) * env(t), 0.25 * ev.amp * Math.sin(1.7 * w * t) * env(t)];
  // Dug-in buildings ride with the ground.
  const anchored = [...bodies.entries()].filter(([, b]) => b.getType() === 'kinematic').map(([id, b]) => [b, b.getPosition().clone()]);
  for (let step = 0; step < MAX_STEPS; step++) {
    const t = step * STEP;
    const [x1, y1] = target(t + STEP);
    const gp = ground.getPosition();
    const vx = (x1 - gp.x) / STEP, vy = (y1 - gp.y) / STEP;
    ground.setLinearVelocity(planck.Vec2(vx, vy));
    for (const [b, home] of anchored) b.setLinearVelocity(planck.Vec2((home.x + x1 - b.getPosition().x) / STEP, (home.y + y1 - b.getPosition().y) / STEP));
    world.step(STEP, 8, 3);
    applyDamage(ctx, step, hits.splice(0));
    if (needsFrame(ctx, step)) {
      const g = ground.getPosition();
      recordFrame(ctx, step, [], { g: [Math.round(g.x * 100) / 100, Math.round(g.y * 100) / 100] });
    }
    if (t > dur + 1.5 && !moving(bodies)) break;
  }
  ground.setLinearVelocity(planck.Vec2(0, 0));
  return {};
}

// ---------- fire rain ----------
function simFire(ctx, ev, seed) {
  const { world, bodies, state, level } = ctx;
  const r = rng(seed + 31);
  ctx.spread = 0.35; ctx.rand = rng(seed + 77);
  const hits = [];
  const stones = [];
  for (let i = 0; i < ev.stones; i++) {
    stones.push({ key: `s${i}`, at: Math.round((0.2 + i * (3.2 / ev.stones) + r() * 0.3) * 60),
      x: -0.5 + r() * (PLOT_W + 1), vx: (r() - 0.5) * 2, body: null, landed: -1 });
  }
  const struck = new Set(); // stones that have hit something this step
  hookImpacts(ctx, hits, (stoneBody) => struck.add(stoneBody));
  let quiet = 0;
  for (let step = 0; step < MAX_STEPS; step++) {
    for (const s of stones) {
      if (s.at !== step) continue;
      s.body = world.createDynamicBody({ position: planck.Vec2(s.x, PLOT_H + 8), bullet: true });
      s.body.createFixture(planck.Circle(0.28), { density: 4, friction: 0.5, restitution: 0.1 });
      s.body.setLinearVelocity(planck.Vec2(s.vx, -7));
      s.body.setUserData({ kind: 'proj', key: s.key });
    }
    world.step(STEP, 8, 3);
    // A burning stone sets alight the wood it lands on, and the wood touching it.
    for (const s of stones) {
      if (!s.body || s.landed >= 0 || !struck.has(s.body)) continue;
      s.landed = step;
      const at = s.body.getPosition();
      for (const [id, body] of bodies) {
        if (BUILDINGS[level.byId[id].kind].flammable && planck.Vec2.distance(body.getPosition(), at) < 1.05) state.burning.add(id);
      }
    }
    struck.clear();
    burn(ctx, hits);
    applyDamage(ctx, step, hits.splice(0));
    for (const s of stones) if (s.body && s.landed >= 0 && step - s.landed === 40) { world.destroyBody(s.body); s.body = null; }
    if (needsFrame(ctx, step)) {
      const flying = stones.filter((s) => s.body && (s.landed < 0 || step - s.landed < 40));
      recordFrame(ctx, step, flying.map((s) => [s.key, s.body]), { s: flying.map((s) => s.key) });
    }
    const allDown = stones.every((s) => s.landed >= 0 || (s.body && s.body.getPosition().y < -2));
    quiet = allDown && !state.burning.size && !moving(bodies) ? quiet + 1 : 0;
    if (quiet > 30) break;
  }
  return {};
}

// ---------- shared ----------
function moving(bodies) {
  for (const b of bodies.values()) if (b.isAwake() && b.getLinearVelocity().length() > 0.05) return true;
  return false;
}

// Hard knocks break buildings: something falling on them, debris slamming into them, a burning stone landing.
// Counted when two things first meet, from how fast they were closing, so a wall simply holding its own weight,
// or leaning on the water, is never worn away by it.
const KNOCK = 1.5; // closing speed (m/s) below which a touch does no harm
function hookImpacts(ctx, hits, onProjectile) {
  const { world, state } = ctx;
  world.on('begin-contact', (contact) => {
    const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody();
    for (const body of [a, b]) if (onProjectile && body.getUserData()?.kind === 'proj') onProjectile(body);
    const va = a.getLinearVelocity(), vb = b.getLinearVelocity();
    const wm = contact.getWorldManifold(null);
    const n = wm && wm.normal ? wm.normal : planck.Vec2(0, 1);
    const closing = Math.abs((va.x - vb.x) * n.x + (va.y - vb.y) * n.y);
    if (closing < KNOCK) return;
    const ma = a.getType() === 'dynamic' ? a.getMass() : 0, mb = b.getType() === 'dynamic' ? b.getMass() : 0;
    const mu = ma && mb ? (ma * mb) / (ma + mb) : ma || mb;
    const impulse = mu * (closing - KNOCK * 0.5);
    for (const me of [a, b]) {
      const ud = me.getUserData();
      if (!ud || ud.kind !== 'cell' || state.hp[ud.id] === Infinity) continue;
      hits.push([ud.id, impulse * DMG_PER_IMPULSE]);
    }
  });
}

// The settlement as a physics level.
export function levelOf(cells) {
  const out = cells.map((c, i) => ({ id: i, bx: c.bx, by: c.by, kind: c.kind, hp: hpOf(cells, c), ...(c.braced ? { braced: 1 } : {}) }));
  return { cells: out, byId: Object.fromEntries(out.map((c) => [c.id, c])) };
}

// Run one event against a level. ev: { kind: 'surge' | 'quake' | 'fire', height, side, flood, amp, stones }.
// Returns which buildings were lost (broken, washed away or toppled) and, if asked, the frames to replay.
export function simulateStrike(level, ev, seed, withRecord = false) {
  if (!level.byId) level.byId = Object.fromEntries(level.cells.map((c) => [c.id, c]));
  const state = { destroyed: new Set(), hp: startHp(level), burning: new Set(), poses: new Map() };
  // In a quake, whatever is squat enough (or braced) rides with the ground; only tall thin stacks are loose.
  const anchored = ev.kind === 'quake' ? new Set([...firmCells(level.cells)].map((i) => level.cells[i].id)) : null;
  const { world, bodies, ground } = buildWorld(level, state.destroyed, state.poses, { shakeGround: ev.kind === 'quake', anchored });
  const record = withRecord ? { events: [], frames: [] } : null;
  const ctx = { world, bodies, ground, state, level, record, fireTimer: 0 };
  const out = ev.kind === 'surge' ? simWave(ctx, ev) : ev.kind === 'quake' ? simQuake(ctx, ev) : simFire(ctx, ev, seed);
  // Anything that moved well off its spot or tipped over has fallen, even if it didn't break.
  const lost = new Set(state.destroyed);
  let burned = 0;
  for (const c of level.cells) {
    const b = BUILDINGS[c.kind];
    if (b.fixed) { lost.delete(c.id); continue; } // the banner is raised again
    if (b.protected) continue;
    const body = bodies.get(c.id);
    if (!body) continue;
    const p = body.getPosition();
    if (Math.hypot(p.x - (c.bx + 0.5), p.y - (c.by + 0.5)) > MOVED || Math.abs(body.getAngle()) > TIPPED) {
      lost.add(c.id);
      if (record) record.events.push([record.frames.length ? record.frames[record.frames.length - 1][0] : 0, 'destroy', c.id]);
    }
  }
  for (const id of state.destroyed) if (BUILDINGS[level.byId[id].kind].flammable) burned++;
  const poses = {};
  for (const [id, body] of bodies) {
    const p = body.getPosition();
    poses[id] = [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(body.getAngle() * 100) / 100];
  }
  return { lost: [...lost], burned, flooded: out.flooded || 0, record, poses };
}

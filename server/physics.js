// The physics shared by raids and disasters: a settlement built as boxes in a planck world, damage from hard knocks,
// fire that eats wood and spreads to touching wood, and frames recorded for the replay viewer.
// Everything here is deterministic: the same level and the same inputs always give the same result.
import planck from 'planck';
import { BUILDINGS, PLOT_W } from './settlement.js';

export const STEP = 1 / 60;
export const FRAME_EVERY = 3;
export const DMG_PER_IMPULSE = 0.8;
export const FIRE_DPS = 18;

// Build the world as it stands: every building that is still up, where it last came to rest.
// A kinematic ground can be shaken (earthquakes); a static one is the usual edge.
export function buildWorld(level, destroyed, poses, { shakeGround = false, anchored = null } = {}) {
  const world = new planck.World({ gravity: planck.Vec2(0, -10) });
  let ground;
  if (shakeGround) {
    ground = world.createKinematicBody({ position: planck.Vec2(0, 0) });
    ground.createFixture(planck.Box(40, 0.5, planck.Vec2(0, -0.5), 0), { friction: 0.9 });
  } else {
    ground = world.createBody();
    ground.createFixture(planck.Edge(planck.Vec2(-40, 0), planck.Vec2(40, 0)), { friction: 0.8 });
  }
  ground.setUserData({ kind: 'ground' });
  const bodies = new Map();
  for (const c of level.cells) {
    if (destroyed.has(c.id)) continue;
    const b = BUILDINGS[c.kind];
    const pose = poses.get(c.id) || { x: c.bx + 0.5, y: c.by + 0.5, a: 0 };
    const at = { position: planck.Vec2(pose.x, pose.y), angle: pose.a };
    // Protected buildings (shelter, vault) are dug into the ground: nothing moves them. In a quake, so is
    // everything squat or braced enough to ride with the ground (anchored).
    const body = b.protected || (anchored && anchored.has(c.id)) ? (shakeGround ? world.createKinematicBody(at) : world.createBody(at)) : world.createDynamicBody(at);
    body.createFixture(planck.Box(0.49, 0.49), { density: b.density || 3, friction: 0.7, restitution: 0.05 });
    body.setUserData({ kind: 'cell', id: c.id });
    bodies.set(c.id, body);
  }
  return { world, bodies, ground };
}

// Apply what this step's knocks and fires did: lower strength, remove what breaks, and anything that falls off the world.
export function applyDamage(ctx, step, hits) {
  const { world, bodies, state, record } = ctx;
  for (const [id, dmg] of hits) {
    if (!bodies.has(id)) continue;
    state.hp[id] -= dmg;
    // How battered it looks: cracked at two thirds, badly broken at one third (only shown, never part of the rules).
    if (state.hp0 && state.hp[id] > 0) {
      const f = state.hp[id] / state.hp0[id], lvl = f < 0.34 ? 2 : f < 0.67 ? 1 : 0;
      if (lvl > (state.wear[id] || 0)) { state.wear[id] = lvl; if (record) record.events.push([step, 'crack', id, lvl]); }
    }
    if (state.hp[id] <= 0) {
      // Capture the departing block before removing its physics body. These
      // replay-only values never feed back into damage or disaster simulation.
      if(ctx.siege){
        const body=bodies.get(id),p=body.getPosition(),v=body.getLinearVelocity();
        state.poses.set(id,{x:p.x,y:p.y,a:body.getAngle()});
        if(record)(record.breaks??={})[id]=[p.x,p.y,v.x,v.y,body.getAngularVelocity()].map(n=>Math.round(n*100)/100);
      }
      world.destroyBody(bodies.get(id));
      bodies.delete(id);
      state.burning.delete(id);
      state.destroyed.add(id);
      if (record) record.events.push([step, 'destroy', id]);
    }
  }
  for (const [id, body] of bodies) {
    const p = body.getPosition();
    if (p.y < -3 || p.x < -30 || p.x > PLOT_W + 25) {
      world.destroyBody(body); bodies.delete(id); state.destroyed.add(id);
      if (record) record.events.push([step, 'destroy', id]);
    }
  }
}

// Burning buildings lose strength every step; every 0.6 s fire jumps to wood within reach
// (in a disaster only sometimes, ctx.spread being the chance, drawn from ctx.rand so it stays repeatable).
export function burn(ctx, hits) {
  const { bodies, state, level } = ctx;
  if (!state.burning.size) return;
  ctx.fireTimer = (ctx.fireTimer || 0) + STEP;
  for (const id of state.burning) if (bodies.has(id)) hits.push([id, FIRE_DPS * STEP]);
  if (ctx.fireTimer > 0.6) {
    ctx.fireTimer = 0;
    for (const id of [...state.burning]) {
      const src = bodies.get(id);
      if (!src) continue;
      for (const [oid, body] of bodies) {
        if (!state.burning.has(oid) && BUILDINGS[level.byId[oid].kind].flammable
          && planck.Vec2.distance(body.getPosition(), src.getPosition()) < 1.15
          && (ctx.spread == null || ctx.rand() < ctx.spread)) state.burning.add(oid);
      }
    }
  }
}

// One frame for the replay: only what moved since the last frame, plus what is burning and anything extra.
export function needsFrame(ctx, step) {
  return !!ctx.record && step % FRAME_EVERY === 0;
}
export function recordFrame(ctx, step, movers, extra) {
  const { record, bodies, state } = ctx;
  if (!needsFrame(ctx, step)) return;
  ctx.last = ctx.last || new Map();
  const f = [];
  const push = (key, body) => {
    const p = body.getPosition();
    const v = [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(body.getAngle() * 100) / 100];
    const prev = ctx.last.get(key);
    if (!prev || prev[0] !== v[0] || prev[1] !== v[1] || prev[2] !== v[2]) { f.push([key, ...v]); ctx.last.set(key, v); }
  };
  for (const [key, body] of movers) push(key, body);
  for (const [id, body] of bodies) push(id, body);
  const frame = [step, f, [...state.burning]];
  if (extra) frame.push(extra);
  record.frames.push(frame);
}

// Where everything came to rest.
export function savePoses(ctx) {
  for (const [id, body] of ctx.bodies) {
    const p = body.getPosition();
    ctx.state.poses.set(id, { x: p.x, y: p.y, a: body.getAngle() });
  }
}

export function startHp(level) {
  // Protected buildings are stored with no hp (JSON can't hold Infinity) and never take damage.
  return Object.fromEntries(level.cells.map((c) => [c.id, BUILDINGS[c.kind].protected || c.hp == null ? Infinity : c.hp]));
}

export { planck };

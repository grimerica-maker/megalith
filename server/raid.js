// Catapult raids: a physics shoot-out against a rival's real settlement.
// The client sends only aim and power. The server runs the physics, so results can't be faked,
// and the same shots replayed give the same result, which is how replays work.
import planck from 'planck';
import { BUILDINGS, PLOT_W, hpOf, protectedFood } from './settlement.js';
import { gameDay, cellsOf, GameError, movesLeft, MOVES_PER_DAY, settle } from './game.js';
import { rng } from './world.js';
import { restore, SECRETS } from './priesthood.js';

export const SHOTS = ['boulder', 'boulder', 'firepot', 'boulder', 'bolt'];
export const AMMO = {
  boulder: { label: 'Boulder', radius: 0.4, density: 5, note: 'Smashes timber.' },
  firepot: { label: 'Fire pot', radius: 0.3, density: 1.5, note: 'Sets wooden buildings alight.' },
  bolt: { label: 'Orichalcum bolt', w: 0.8, h: 0.16, density: 12, note: 'Pierces stone.' },
};
export const CATAPULT = { x: -16, y: 1.6, hp: 12 };
export const TOWER_DAMAGE = 1;      // each standing tower's arrows, every shot
export const ENGINE = { hit: 0.4, damage: 3 }; // the defenders' war engine lobs a stone back: sometimes it hits
const shieldDays = () => Number(process.env.NEW_PLAYER_SHIELD_DAYS ?? 14);
const STEP = 1 / 60;
const MAX_STEPS = 60 * 7;
const FRAME_EVERY = 3;
const DMG_PER_IMPULSE = 0.8;
const FIRE_DPS = 18;

class RaidError extends GameError {}
const fail = (m) => { throw new RaidError(m); };

// ---------- the physics ----------

function launchVelocity(angle, power) {
  const a = Math.min(Math.max(Number(angle) || 0, 0.05), 1.5);
  const p = Math.min(Math.max(Number(power) || 0, 0.1), 1);
  const speed = 9 + p * 13;
  return { a, p, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed };
}

// Build the world as it stands before a shot: every building that is still up.
function buildWorld(level, destroyed, poses) {
  const world = new planck.World({ gravity: planck.Vec2(0, -10) });
  const ground = world.createBody();
  ground.createFixture(planck.Edge(planck.Vec2(-40, 0), planck.Vec2(40, 0)), { friction: 0.8 });
  const bodies = new Map();
  for (const c of level.cells) {
    if (destroyed.has(c.id)) continue;
    const b = BUILDINGS[c.kind];
    // Where it ended up after the last shot, or where it was built.
    const pose = poses.get(c.id) || { x: c.bx + 0.5, y: c.by + 0.5, a: 0 };
    const at = { position: planck.Vec2(pose.x, pose.y), angle: pose.a };
    const body = b.protected ? world.createBody(at) : world.createDynamicBody(at);
    body.createFixture(planck.Box(0.49, 0.49), { density: b.density || 3, friction: 0.7, restitution: 0.05 });
    body.setUserData({ kind: 'cell', id: c.id });
    bodies.set(c.id, body);
  }
  return { world, bodies };
}

// Fire one shot into the world and record what happens.
function simulateShot(level, state, shot, wind, record) {
  const { world, bodies } = buildWorld(level, state.destroyed, state.poses);
  const hp = state.hp;
  const burning = state.burning;
  const ammo = AMMO[shot.ammo];
  const { vx, vy } = launchVelocity(shot.angle, shot.power);
  const proj = world.createDynamicBody({ position: planck.Vec2(CATAPULT.x, CATAPULT.y), bullet: true });
  proj.createFixture(ammo.radius ? planck.Circle(ammo.radius) : planck.Box(ammo.w / 2, ammo.h / 2), { density: ammo.density, friction: 0.5, restitution: 0.1 });
  proj.setLinearVelocity(planck.Vec2(vx, vy));
  if (!ammo.radius) proj.setAngle(Math.atan2(vy, vx));
  proj.setUserData({ kind: 'proj' });
  let ignited = false;
  const hits = [];

  world.on('post-solve', (contact, impulse) => {
    const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody();
    const total = impulse.normalImpulses.reduce((s, n) => s + n, 0);
    if (total < 0.6) return;
    for (const [me, other] of [[a, b], [b, a]]) {
      const ud = me.getUserData();
      if (!ud || ud.kind !== 'cell' || hp[ud.id] === Infinity) continue;
      const kind = level.byId[ud.id].kind;
      let mult = 1;
      if (other.getUserData()?.kind === 'proj') {
        if (shot.ammo === 'bolt' && !BUILDINGS[kind].flammable) mult = 3;
        if (shot.ammo === 'boulder' && BUILDINGS[kind].flammable) mult = 1.5;
        if (shot.ammo === 'firepot') mult = 0.5;
      }
      hits.push([ud.id, total * DMG_PER_IMPULSE * mult]);
    }
    if (shot.ammo === 'firepot' && !ignited && (a === proj || b === proj)) ignited = true;
  });

  const frames = [];
  const last = new Map();
  let fireTimer = 0;
  let quietSteps = 0;
  for (let step = 0; step < MAX_STEPS; step++) {
    if (wind && proj.isActive()) proj.applyForceToCenter(planck.Vec2(wind * proj.getMass(), 0));
    world.step(STEP, 8, 3);

    // Fire pot bursts on first contact: everything flammable nearby catches.
    if (ignited && !state.firedFrom) {
      const at = proj.getPosition();
      state.firedFrom = true;
      for (const [id, body] of bodies) {
        const kind = level.byId[id].kind;
        if (BUILDINGS[kind].flammable && planck.Vec2.distance(body.getPosition(), at) < 2.2) burning.add(id);
      }
    }
    // Burning buildings lose strength, and fire jumps to touching wood.
    if (burning.size) {
      fireTimer += STEP;
      for (const id of burning) if (bodies.has(id)) hits.push([id, FIRE_DPS * STEP]);
      if (fireTimer > 0.6) {
        fireTimer = 0;
        for (const id of [...burning]) {
          const src = bodies.get(id);
          if (!src) continue;
          for (const [oid, body] of bodies) {
            if (!burning.has(oid) && BUILDINGS[level.byId[oid].kind].flammable
              && planck.Vec2.distance(body.getPosition(), src.getPosition()) < 1.15) burning.add(oid);
          }
        }
      }
    }
    for (const [id, dmg] of hits.splice(0)) {
      if (!bodies.has(id)) continue;
      hp[id] -= dmg;
      if (hp[id] <= 0) {
        world.destroyBody(bodies.get(id));
        bodies.delete(id);
        burning.delete(id);
        state.destroyed.add(id);
        if (record) record.events.push([step, 'destroy', id]);
      }
    }
    // Things knocked off the edge of the world are lost too.
    for (const [id, body] of bodies) {
      const p = body.getPosition();
      if (p.y < -3 || p.x < -30 || p.x > PLOT_W + 25) {
        world.destroyBody(body); bodies.delete(id); state.destroyed.add(id);
        if (record) record.events.push([step, 'destroy', id]);
      }
    }
    if (proj.getPosition().y < -3 || proj.getPosition().x > PLOT_W + 30) proj.setActive(false);

    if (record && step % FRAME_EVERY === 0) {
      const f = [];
      const push = (key, body) => {
        const p = body.getPosition();
        const v = [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(body.getAngle() * 100) / 100];
        const prev = last.get(key);
        if (!prev || prev[0] !== v[0] || prev[1] !== v[1] || prev[2] !== v[2]) { f.push([key, ...v]); last.set(key, v); }
      };
      if (proj.isActive()) push('p', proj);
      for (const [id, body] of bodies) push(id, body);
      frames.push([step, f, [...burning]]);
    }

    const moving = [...bodies.values()].some((b) => b.isAwake() && b.getLinearVelocity().length() > 0.05);
    const projMoving = proj.isActive() && proj.getLinearVelocity().length() > 0.2;
    quietSteps = !moving && !projMoving && !burning.size ? quietSteps + 1 : 0;
    if (step > 60 && quietSteps > 30) break;
  }
  if (record) record.frames = frames;
  // Remember where everything came to rest, for the next shot.
  for (const [id, body] of bodies) {
    const p = body.getPosition();
    state.poses.set(id, { x: p.x, y: p.y, a: body.getAngle() });
  }
}

// Replay all shots so far from the start, recording the last one (or all of them).
export function simulate(level, shots, seed, recordAll = false) {
  // Protected buildings are stored with no hp (JSON can't hold Infinity) and never take damage.
  const hp = Object.fromEntries(level.cells.map((c) => [c.id, BUILDINGS[c.kind].protected || c.hp == null ? Infinity : c.hp]));
  const state = { destroyed: new Set(), hp, burning: new Set(), poses: new Map() };
  const wind = (rng(seed)() - 0.5) * 6;
  const records = [];
  let catapultHp = CATAPULT.hp;
  const luck = rng(seed + 7);
  shots.forEach((shot, i) => {
    state.firedFrom = false;
    state.burning = new Set();
    const record = recordAll || i === shots.length - 1 ? { shot, events: [] } : null;
    simulateShot(level, state, shot, wind, record);
    // The defenders fight back after every shot: arrows from each standing tower, and a stone from their war engine,
    // which only throws while their banner stands, and hits less often the more of the settlement lies in ruins.
    const towers = level.cells.filter((c) => c.kind === 'tower' && !state.destroyed.has(c.id)).length;
    const bannerUp = level.cells.some((c) => c.kind === 'banner' && !state.destroyed.has(c.id));
    const standing = level.cells.filter((c) => !state.destroyed.has(c.id)).length / level.cells.length;
    const roll = luck();
    const engine = bannerUp ? (roll < ENGINE.hit * (0.5 + 0.5 * standing) ? 'hit' : 'miss') : null;
    catapultHp -= towers * TOWER_DAMAGE + (engine === 'hit' ? ENGINE.damage : 0);
    if (record) { record.towersFiring = towers; record.engine = engine; record.catapultHp = Math.max(0, catapultHp); records.push(record); }
  });
  const poses = Object.fromEntries([...state.poses].map(([id, p]) => [id, [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.a * 100) / 100]]));
  return { destroyed: [...state.destroyed], catapultHp: Math.max(0, catapultHp), wind, records, poses };
}

// ---------- the rules around a raid ----------

function getPlayer(db, id) { return db.prepare('SELECT * FROM players WHERE id = ?').get(id); }

export function raidCheck(db, attacker, defender, now = Date.now(), { practice = false } = {}) {
  if (!attacker.house) return 'Join a House first.';
  if (!defender || !defender.house) return 'There is no settlement there to raid.';
  if (defender.id === attacker.id) return 'You can\'t raid yourself.';
  if (defender.npc && practice) return null; // admins testing: storm the Priesthood as often as they like, no move
  if (defender.npc) { // the Priesthood: anyone may storm them, even in peaceful mode
    const before = db.prepare(`SELECT created_at FROM raids WHERE attacker_id = ? AND defender_id = ? ORDER BY id DESC LIMIT 1`)
      .get(attacker.id, defender.id);
    if (before && gameDay(before.created_at) === gameDay(now)) return 'You already stormed this stronghold today. It is rebuilt at dawn.';
    if (movesLeft(attacker, now) < 1) return 'A raid takes a move, and you have none left today.';
    return null;
  }
  if (defender.house === attacker.house) return 'That settlement belongs to your own House.';
  if (attacker.peaceful) return 'You are in peaceful mode. Leave it to raid.';
  if (defender.peaceful) return 'That settlement is in peaceful mode.';
  if (now - defender.created_at < shieldDays() * 86400000) return 'That settlement is still under its new-player shield.';
  const already = db.prepare(`SELECT created_at FROM raids WHERE attacker_id = ? AND defender_id = ? ORDER BY id DESC LIMIT 1`)
    .get(attacker.id, defender.id);
  if (already && gameDay(already.created_at) === gameDay(now)) return 'You already raided them today.';
  if (movesLeft(attacker, now) < 1) return 'A raid takes a move, and you have none left today.';
  return null;
}

function levelFor(db, defenderId) {
  const cells = cellsOf(db, defenderId);
  const out = cells.map((c, i) => ({ id: i, bx: c.bx, by: c.by, kind: c.kind, hp: hpOf(cells, c) }));
  return { cells: out };
}
function withIndex(level) {
  level.byId = Object.fromEntries(level.cells.map((c) => [c.id, c]));
  return level;
}
const publicLevel = (level) => ({ cells: level.cells.map(({ id, bx, by, kind }) => ({ id, bx, by, kind })) });

export function start(db, attackerId, defenderId, now = Date.now(), { practice = false } = {}) {
  const attacker = settle(db, attackerId, now);
  restore(db, Number(defenderId), now);
  const defender = getPlayer(db, Number(defenderId));
  const free = practice && defender && defender.npc;
  const err = raidCheck(db, attacker, defender, now, { practice: free });
  if (err) fail(err);
  const live = db.prepare(`SELECT id FROM raids WHERE attacker_id = ? AND status = 'live'`).get(attackerId);
  if (live) fail('Finish your current raid first.');
  // A raid costs a move (not a practice storm of the Priesthood by an admin).
  const today = gameDay(now);
  const used = attacker.moves_day === today ? attacker.moves_used : 0;
  if (!free) db.prepare('UPDATE players SET moves_day = ?, moves_used = ? WHERE id = ?').run(today, used + 1, attackerId);
  const level = levelFor(db, defender.id);
  const seed = Math.floor(rng(now % 2147483647)() * 2147483647);
  const r = db.prepare('INSERT INTO raids (attacker_id, defender_id, level, seed, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(attackerId, defender.id, JSON.stringify(level), seed, now);
  return view(db, Number(r.lastInsertRowid), attackerId);
}

function loadRaid(db, raidId) {
  const raid = db.prepare('SELECT * FROM raids WHERE id = ?').get(Number(raidId));
  if (!raid) fail('No such raid.');
  raid.level = withIndex(JSON.parse(raid.level));
  raid.shots = JSON.parse(raid.shots);
  raid.result = raid.result ? JSON.parse(raid.result) : null;
  return raid;
}

export function view(db, raidId, playerId, replay = false) {
  const raid = loadRaid(db, raidId);
  if (playerId !== raid.attacker_id && playerId !== raid.defender_id) fail('That raid isn\'t yours to see.');
  const sim = simulate(raid.level, raid.shots, raid.seed, replay);
  const defender = getPlayer(db, raid.defender_id);
  const attacker = getPlayer(db, raid.attacker_id);
  return {
    id: raid.id, status: raid.status, wind: Math.round(sim.wind * 10) / 10,
    attacker: attacker.name, defender: defender.name, defenderHouse: defender.house,
    level: publicLevel(raid.level), catapult: CATAPULT, ammo: AMMO,
    shotsFired: raid.shots.length, nextAmmo: SHOTS[raid.shots.length] || null, shotsTotal: SHOTS.length, order: SHOTS,
    destroyed: sim.destroyed, poses: sim.poses, catapultHp: sim.catapultHp, catapultMaxHp: CATAPULT.hp,
    records: replay ? sim.records : [], result: raid.result,
  };
}

export function shoot(db, raidId, attackerId, angle, power) {
  const raid = loadRaid(db, raidId);
  if (raid.attacker_id !== attackerId) fail('That raid isn\'t yours.');
  if (raid.status !== 'live') fail('This raid is over.');
  const ammo = SHOTS[raid.shots.length];
  const { a, p } = launchVelocity(angle, power);
  raid.shots.push({ ammo, angle: a, power: p });
  db.prepare('UPDATE raids SET shots = ? WHERE id = ?').run(JSON.stringify(raid.shots), raid.id);
  const sim = simulate(raid.level, raid.shots, raid.seed);
  const over = raid.shots.length >= SHOTS.length || sim.catapultHp <= 0;
  if (over) finish(db, raid.id, attackerId);
  const v = view(db, raid.id, attackerId);
  v.shot = sim.records[0];
  return v;
}

// End the raid: work out the loot and make the damage stick.
export function finish(db, raidId, attackerId, now = Date.now()) {
  const raid = loadRaid(db, raidId);
  if (raid.attacker_id !== attackerId) fail('That raid isn\'t yours.');
  if (raid.status !== 'live') return raid.result;
  const sim = simulate(raid.level, raid.shots, raid.seed);
  const destroyed = new Set(sim.destroyed);
  const lost = raid.level.cells.filter((c) => destroyed.has(c.id));
  const bannerDown = lost.some((c) => c.kind === 'banner');
  const buildingsLost = lost.filter((c) => c.kind !== 'banner');
  const share = Math.min(0.4, 0.04 * buildingsLost.length) + (bannerDown ? 0.1 : 0);

  const defender = settle(db, raid.defender_id, now);
  settle(db, attackerId, now);
  const safeFood = protectedFood(cellsOf(db, raid.defender_id));
  const loot = {
    stone: Math.floor(defender.stone * share),
    timber: Math.floor(defender.timber * share),
    ore: Math.floor(defender.ore * share),
    food: Math.floor(Math.max(0, defender.food - safeFood) * share),
  };
  for (const [res, n] of Object.entries(loot)) {
    // The Priesthood's stores are restocked for every raider each day; only real players lose what is taken.
    if (!defender.npc) db.prepare(`UPDATE players SET ${res} = ${res} - ? WHERE id = ?`).run(n, raid.defender_id);
    db.prepare(`UPDATE players SET ${res} = ${res} + ? WHERE id = ?`).run(n, attackerId);
  }
  // Buildings knocked down are gone. The banner is raised again by the defender's people.
  for (const c of buildingsLost) {
    db.prepare('DELETE FROM plot_blocks WHERE player_id = ? AND bx = ? AND by = ? AND kind = ?').run(raid.defender_id, c.bx, c.by, c.kind);
  }
  // Anything left floating with nothing under it comes down too.
  let changed = true;
  while (changed) {
    const r = db.prepare(`DELETE FROM plot_blocks WHERE player_id = ? AND by > 0 AND kind != 'banner' AND NOT EXISTS (
      SELECT 1 FROM plot_blocks u WHERE u.player_id = plot_blocks.player_id AND u.bx = plot_blocks.bx AND u.by = plot_blocks.by - 1)`).run(raid.defender_id);
    changed = r.changes > 0;
  }
  if (bannerDown) db.prepare('UPDATE crews SET villagers = 0 WHERE player_id = ?').run(raid.defender_id); // they flee; the sites stay theirs

  // Toppling a Priesthood banner uncovers one of their secrets, and a little orichalcum.
  let secret = null;
  if (defender.npc && bannerDown) {
    const n = getPlayer(db, attackerId).secrets;
    if (n < SECRETS.length) {
      secret = SECRETS[n];
      db.prepare('UPDATE players SET secrets = secrets + 1, ore = ore + 3 WHERE id = ?').run(attackerId);
      db.prepare(`INSERT OR IGNORE INTO lore (player_id, key, at) VALUES (?, ?, ?)`).run(attackerId, `secret:${n}`, now);
    }
  }

  const attacker = getPlayer(db, attackerId);
  const lootText = Object.entries(loot).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k === 'ore' ? 'orichalcum' : k}`).join(', ') || 'nothing';
  const result = { buildingsLost: buildingsLost.length, bannerDown, loot, catapultHp: sim.catapultHp, secret };
  db.prepare(`UPDATE raids SET status = 'done', result = ? WHERE id = ?`).run(JSON.stringify(result), raid.id);
  const log = db.prepare('INSERT INTO events (player_id, at, text) VALUES (?, ?, ?)');
  log.run(attackerId, now, `You raided ${defender.name}: ${buildingsLost.length} buildings down${bannerDown ? ', banner toppled' : ''}. Loot: ${lootText}.` +
    (secret ? ` In the inner room you found a sealed text: "${secret.title}". It is in your Codex, with 3 orichalcum.` : ''));
  if (!defender.npc) log.run(raid.defender_id, now, `${attacker.name} raided your settlement: ${buildingsLost.length} buildings lost${bannerDown ? ', your banner fell and your villagers fled their work' : ''}. They took ${lootText}. [replay:${raid.id}]`);
  return result;
}

export function setPeaceful(db, playerId, on) {
  db.prepare('UPDATE players SET peaceful = ? WHERE id = ?').run(on ? 1 : 0, playerId);
}

export { MOVES_PER_DAY };

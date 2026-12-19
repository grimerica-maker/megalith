// Catapult raids: a physics shoot-out against a rival's real settlement.
// The client sends only aim and power. The server runs the physics, so results can't be faked,
// and the same shots replayed give the same result, which is how replays work.
import {launchVelocity,battery} from '../public/ballistics.js';
import {state as civilization} from './civilization.js';
import {calOf,boardRow} from './game.js';
import { planck, buildWorld, applyDamage, burn, needsFrame, recordFrame, savePoses, startHp, STEP, DMG_PER_IMPULSE } from './physics.js';
import { BUILDINGS, PLOT_W, hpOf, protectedFood, storeCap } from './settlement.js';
import { gameDay, cellsOf, GameError, movesLeft, useMove, MOVES_PER_DAY, settle, rememberFallen, dropFloating, REPAIR_TIMBER } from './game.js';
import { rng } from './world.js';
import { keeperFor, keeperHouse, restore, SECRETS } from './priesthood.js';

export const SHOTS = ['boulder', 'boulder', 'firepot', 'boulder', 'bolt'];
export const AMMO = {
  boulder: { label: 'Boulder', radius: 0.4, density: 5, note: 'Smashes timber.' },
  firepot: { label: 'Fire pot', radius: 0.3, density: 1.5, note: 'Sets wooden buildings alight.' },
  bolt: { label: 'Orichalcum bolt', w: 0.8, h: 0.16, density: 12, note: 'Pierces stone.' },
};
export const CATAPULT = { x: -16, y: 1.6, hp: 12 };
// Mounting a raid takes supplies as well as a move. A wrecked catapult comes home with nothing, and has to be
// rebuilt before the next raid. The orichalcum bolt costs orichalcum.
export const RAID_COST = { timber: 15, food: 10 };
export const CATAPULT_REBUILD = 30; // timber
export const BOLT_ORE = 1;
export const raidCostFor = (attacker) => ({ ...RAID_COST, timber: RAID_COST.timber + (attacker.catapult_wrecked ? CATAPULT_REBUILD : 0) });
export function costReason(attacker) {
  const cost = raidCostFor(attacker);
  if (attacker.timber >= cost.timber && attacker.food >= cost.food) return null;
  return `${attacker.catapult_wrecked ? `Your catapult was wrecked: rebuilding it takes ${CATAPULT_REBUILD} timber, on top of the ${RAID_COST.timber} timber and ${RAID_COST.food} food to mount a raid` : `Mounting a raid takes ${cost.timber} timber and ${cost.food} food`}. You have ${Math.floor(attacker.timber)} timber and ${Math.floor(attacker.food)} food.`;
}
export const TOWER_DAMAGE = 1;      // each standing tower's arrows, every shot
export const ENGINE = { hit: 0.5, damage: 4 }; // the defenders' war engine lobs a stone back: sometimes it hits
// What one raid can bring home: what the raiders can carry, and never more than your stores have room for.
export const CARRY = { stone: 30, timber: 30, food: 30, ore: 2 };
export const LOOT_PER_BUILDING = 0.03, LOOT_MAX = 0.2, LOOT_BANNER = 0.05;
const shieldDays = () => Number(process.env.NEW_PLAYER_SHIELD_DAYS ?? 14);
const MAX_STEPS = 60 * 7;

class RaidError extends GameError {}
const fail = (m) => { throw new RaidError(m); };

// ---------- the physics ----------

// The wind of a raid: the same every shot (the flag on the screen shows it).
export const windOf = (seed) => (rng(seed)() - 0.5) * 6;
// The power that drops a stone thrown at that angle onto a point, worked out the way a sharp-eyed player would:
// from the arc alone (gravity 10, the wind pushing it along), not by trying shots in the physics.
export function powerFor(angle, tx, ty, wind) {
  const at = (p) => {
    const { vx, vy: initial } = launchVelocity(angle, p);
    const vy = initial - 5 * STEP;
    const disc = vy * vy + 20 * (CATAPULT.y - ty);
    if (disc < 0) return -Infinity; // can't reach that height
    const t = (vy + Math.sqrt(disc)) / 10;
    return CATAPULT.x + vx * t + 0.5 * wind * t * (t + STEP);
  };
  let lo = 0.1, hi = 1;
  if (at(hi) < tx) return 1;
  if (at(lo) > tx) return 0.1;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (at(m) < tx) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

// Fire one shot into the world and record what happens.
function simulateShot(level, state, shot, wind, record) {
  const { world, bodies } = buildWorld(level, state.destroyed, state.poses);
  const ctx = { world, bodies, state, level, record, fireTimer: 0, siege: true };
  const hp = state.hp;
  const ammo = AMMO[shot.ammo];
  const { vx, vy } = launchVelocity(shot.angle, shot.power);
  const proj = world.createDynamicBody({ position: planck.Vec2(CATAPULT.x, CATAPULT.y), bullet: true });
  proj.createFixture(ammo.radius ? planck.Circle(ammo.radius) : planck.Box(ammo.w / 2, ammo.h / 2), { density: ammo.density, friction: 0.5, restitution: 0.1 });
  proj.setLinearVelocity(planck.Vec2(vx, vy));
  if (!ammo.radius) proj.setAngle(Math.atan2(vy, vx));
  proj.setUserData({ kind: 'proj' });
  let ignited = false, touched = null;
  const modern = level.rules === 2;
  // A grazing contact can burst a pot even when its impulse is too small to damage a wall.
  if (modern) world.on('begin-contact', contact=>{
    if (touched || (contact.getFixtureA().getBody()!==proj && contact.getFixtureB().getBody()!==proj)) return;
    const {x,y}=proj.getPosition();
    touched=[x,y];
    if(record){
      const a=contact.getFixtureA().getBody(),b=contact.getFixtureB().getBody();
      const other=(a===proj?b:a).getUserData();
      const v=proj.getLinearVelocity();
      record.impact={id:other?.kind==='cell'?other.id:null,speed:Math.round(v.length()*10)/10};
    }
    ignited=shot.ammo==='firepot';
  });
  // Resting weight produces support impulses on every tick. Only closing impacts may damage masonry.
  const impacts = new WeakSet();
  world.on("pre-solve", contact=>{
    impacts.delete(contact);
    const a=contact.getFixtureA().getBody(), b=contact.getFixtureB().getBody();
    const m=contact.getWorldManifold(null);
    if (!m || !m.points.length) return;
    const v=planck.Vec2.sub(a.getLinearVelocityFromWorldPoint(m.points[0]),b.getLinearVelocityFromWorldPoint(m.points[0]));
    if (planck.Vec2.dot(v,m.normal)>1.1) impacts.add(contact);
  });
  const hits = [];

  world.on('post-solve', (contact, impulse) => {
    const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody();
    if (!impacts.has(contact)) return;
    const total = impulse.normalImpulses.reduce((s, n) => s + n, 0);
    if (total < 0.6) return;
    for (const [me, other] of [[a, b], [b, a]]) {
      const ud = me.getUserData();
      if (!ud || ud.kind !== 'cell' || hp[ud.id] === Infinity) continue;
      const kind = level.byId[ud.id].kind;
      let mult = 1;
      if (other.getUserData()?.kind === 'proj') {
        if (shot.ammo === 'bolt' && !BUILDINGS[kind].flammable) mult = 3;
        if (shot.ammo === 'boulder') mult = BUILDINGS[kind].flammable ? 2.7 : 1.9;
        if (shot.ammo === 'firepot') mult = 0.5;
      }
      hits.push([ud.id, total * DMG_PER_IMPULSE * mult]);
    }
    if (shot.ammo === 'firepot' && !ignited && (a === proj || b === proj)) ignited = true;
    // Where the shot first came down (on the ground or on a building), before it rolled or bounced on.
    if (!touched && (a === proj || b === proj)) { const p = proj.getPosition(); touched = [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100]; }
  });

  let quietSteps = 0;
  for (let step = 0; step < MAX_STEPS; step++) {
    if (proj.isActive() && (!modern || !touched)) {
      if (wind) proj.applyForceToCenter(planck.Vec2(wind * proj.getMass(), 0));
      if (modern && !ammo.radius) {
        const v=proj.getLinearVelocity();
        proj.setAngle(Math.atan2(v.y-10*STEP,v.x+wind*STEP));
      }
    }
    world.step(STEP, 8, 3);

    // Fire pot bursts on first contact: everything flammable nearby catches.
    if (ignited && !state.firedFrom) {
      const at = modern ? planck.Vec2(...touched) : proj.getPosition();
      if (modern) proj.setActive(false);
      state.firedFrom = true;
      for (const [id, body] of bodies) {
        const kind = level.byId[id].kind;
        if (BUILDINGS[kind].flammable && planck.Vec2.distance(body.getPosition(), at) < 2.2) state.burning.add(id);
      }
    }
    if (touched && record && !touched.sent) { record.events.push([step, 'land', touched[0], touched[1]]); touched.sent = true; }
    burn(ctx, hits);
    applyDamage(ctx, step, hits.splice(0));
    if (proj.getPosition().y < -3 || proj.getPosition().x > PLOT_W + 30) proj.setActive(false);
    if (needsFrame(ctx, step)) recordFrame(ctx, step, proj.isActive() ? [['p', proj]] : []);

    const moving = [...bodies.values()].some((b) => b.isAwake() && b.getLinearVelocity().length() > 0.05);
    const projMoving = proj.isActive() && proj.getLinearVelocity().length() > 0.2;
    quietSteps = !moving && !projMoving && !state.burning.size ? quietSteps + 1 : 0;
    if (step > 60 && quietSteps > 30) break;
  }
  // A break on either unsampled tick after the final frame must still play.
  if(record && record.events.length && record.events.at(-1)[0]>record.frames.at(-1)[0]){
    const tick=record.events.at(-1)[0];
    record.frames.push([tick,[],[...state.burning]]);
  }
  // Remember where everything came to rest, for the next shot.
  savePoses(ctx);
}

// Replay all shots so far from the start, recording the last one (or all of them).
export function simulate(level, shots, seed, recordAll = false) {
  const hp = startHp(level);
  const state = { destroyed: new Set(), hp, hp0: { ...hp }, wear: {}, burning: new Set(), poses: new Map() };
  const wind = windOf(seed);
  const records = [];
  let catapultHp = CATAPULT.hp;
  const luck = rng(seed + 7);
  shots.forEach((shot, i) => {
    state.firedFrom = false;
    state.burning = new Set();
    const record = recordAll || i === shots.length - 1 ? { shot, events: [], frames: [] } : null;
    const active=level.keeper ? battery(level.cells,state.destroyed,i) : null;
    simulateShot(level, state, shot, wind, record);
    const survivors=active?.filter(id=>!state.destroyed.has(id));
    if(record && survivors) record.battery=survivors;
    // The defenders fight back after every shot: arrows from each standing tower, and a stone from their war engine,
    // which only throws while their banner stands, and hits less often the more of the settlement lies in ruins.
    const towers = survivors?.length ?? level.cells.filter((c) => c.kind === 'tower' && !state.destroyed.has(c.id)).length;
    const bannerUp = level.cells.some((c) => c.kind === 'banner' && !state.destroyed.has(c.id));
    const standing = level.cells.filter((c) => !state.destroyed.has(c.id)).length / level.cells.length;
    const roll = luck();
    const engine = bannerUp && (!level.keeper || i%2===1) ? (roll < ENGINE.hit * (0.5 + 0.5 * standing) ? 'hit' : 'miss') : null;
    catapultHp -= towers * TOWER_DAMAGE + (engine === 'hit' ? ENGINE.damage : 0);
    if (record) { record.towersFiring = towers; record.engine = engine; record.catapultHp = Math.max(0, catapultHp); records.push(record); }
  });
  const poses = Object.fromEntries([...state.poses].map(([id, p]) => [id, [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.a * 100) / 100]]));
  const wear = Object.fromEntries(Object.entries(state.wear).filter(([id]) => !state.destroyed.has(Number(id))));
  const integrity=Object.fromEntries(level.cells.filter(c=>!state.destroyed.has(c.id))
    .map(({id})=>[id,Number.isFinite(hp[id])?Math.max(1,Math.round(100*hp[id]/state.hp0[id])):null]));
  return { integrity, destroyed: [...state.destroyed], catapultHp: Math.max(0, catapultHp), wind, records, poses, wear };
}

// ---------- the rules around a raid ----------

function getPlayer(db, id) { return db.prepare('SELECT * FROM players WHERE id = ?').get(id); }

// Count launches, not hits. A retreat cannot reopen a village to another
// attack. The same record drives the scout list, direct starts and bots.
export function villageGuard(db,player,now){
  if(!player?.board_id||player.npc)return null;
  const board=boardRow(db,player);
  if(board?.kind!=='slow'||board.status!=='live')return null;
  const today=gameDay(now);
  const day=calOf(db,player).seasonDay(today);
  if(day<3)return 'opening';
  const last=db.prepare('SELECT created_at FROM raids WHERE defender_id=? ORDER BY created_at DESC LIMIT 1').get(player.id);
  return last&&gameDay(last.created_at)===today?'recovering':'open';
}

export function raidCheck(db, attacker, defender, now = Date.now(), { practice = false } = {}) {
  if (!attacker.house) return 'Join a House first.';
  if (!defender || !defender.house) return 'There is no settlement there to raid.';
  if ((defender.board_id || 0) !== (attacker.board_id || 0)) return 'That settlement is in another game.';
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
  const cal=calOf(db,attacker), season=attacker.board_id?1:cal.seasonOf(cal.seasonDay(gameDay(now)));
  if(db.prepare("SELECT 1 FROM diplomacy WHERE board=? AND season=? AND active=1 AND sender IN (?,?) AND receiver IN (?,?)").get(attacker.board_id||0,season,attacker.id,defender.id,attacker.id,defender.id))return 'An alliance protects this settlement.';
  if (attacker.peaceful) return 'You are in peaceful mode. Leave it to raid.';
  if (defender.peaceful) return 'That settlement is in peaceful mode.';
  const guard=villageGuard(db,defender,now);
  if(guard==='opening')return 'Protected until day 3.';
  if(guard==='recovering')return 'A rival already launched a raid here today. Protected until dawn.';
  // The new-player shield is for the island everyone shares. In a game everyone starts together (and a game's clock
  // runs behind real time, so a sign-up date there would always look like the future).
  if (!defender.board_id && now - defender.created_at < shieldDays() * 86400000) return 'That settlement is still under its new-player shield.';
  const already = db.prepare(`SELECT created_at FROM raids WHERE attacker_id = ? AND defender_id = ? ORDER BY id DESC LIMIT 1`)
    .get(attacker.id, defender.id);
  if (already && gameDay(already.created_at) === gameDay(now)) return 'You already raided them today.';
  if (movesLeft(attacker, now) < 1) return 'A raid takes a move, and you have none left today.';
  return null;
}

function levelFor(db, defenderId) {
  const cells = cellsOf(db, defenderId);
  const p=getPlayer(db,defenderId), s=civilization(db,p);
  const out=cells.map((c,id)=>{
    const reinforced=s.tech.includes('arches')&&['home','workshop'].includes(c.kind);
    const cover=s.formation==='shields'&&['wall_stone','seawall','wall_timber'].includes(c.kind);
    const high=s.formation==='towers'&&c.kind==='tower';
    return {id,bx:c.bx,by:c.by,kind:c.kind,hp:hpOf(cells,c)*(p.npc&&keeperFor(p)?.[1]===c.kind?1.4:1)*(reinforced?1.4:cover?1.3:high?1.5:1)};
  });
  return {cells:out,formation:s.formation,rules:2,keeper:p.npc ? keeperHouse(p) : null};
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
  // A raid costs a move and supplies (not a practice storm of the Priesthood by an admin).
  if (!free) {
    const cost = raidCostFor(attacker);
    const short = costReason(attacker);
    if (short) fail(short);
    useMove(db, attacker, now, 'A raid takes a move, and you have none left today.');
    db.prepare('UPDATE players SET timber = timber - ?, food = food - ?, catapult_wrecked = 0 WHERE id = ?').run(cost.timber, cost.food, attackerId);
  }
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
  return describeRaid(db, raid, sim, replay);
}

// Use the simulation from this request only. Read balances after spending ore or awarding loot.
function describeRaid(db, raid, sim, replay = false) {
  const defender = getPlayer(db, raid.defender_id);
  const attacker = getPlayer(db, raid.attacker_id);
  return {
    id: raid.id, status: raid.status, wind: sim.wind, boss:defender.npc?keeperFor(defender):null,
    rules:raid.level.rules || 1, keeper:raid.level.keeper,
    formation:raid.level.formation,attacker: attacker.name, defender: defender.name, defenderHouse: defender.house,
    level: publicLevel(raid.level), catapult: CATAPULT, ammo: AMMO,
    shotsFired: raid.shots.length, nextAmmo: SHOTS[raid.shots.length] || null, shotsTotal: SHOTS.length, order: SHOTS,
    ore: Math.floor(attacker.ore), boltOre: BOLT_ORE,
    integrity: sim.integrity, destroyed: sim.destroyed, poses: sim.poses, wear: sim.wear, catapultHp: sim.catapultHp, catapultMaxHp: CATAPULT.hp,
    records: replay ? sim.records : [], result: raid.result,
  };
}

export function shoot(db, raidId, attackerId, angle, power, now = Date.now(), { plain = false } = {}) {
  const raid = loadRaid(db, raidId);
  if (raid.attacker_id !== attackerId) fail('That raid isn\'t yours.');
  if (raid.status !== 'live') fail('This raid is over.');
  let ammo = SHOTS[raid.shots.length];
  // The bolt is a choice: it costs orichalcum. Without it (or if you'd rather keep it) the shot is a boulder.
  if (ammo === 'bolt') {
    if (plain || getPlayer(db, attackerId).ore < BOLT_ORE) ammo = 'boulder';
    else db.prepare('UPDATE players SET ore = ore - ? WHERE id = ?').run(BOLT_ORE, attackerId);
  }
  const { a, p } = launchVelocity(angle, power);
  raid.shots.push({ ammo, angle: a, power: p });
  db.prepare('UPDATE raids SET shots = ? WHERE id = ?').run(JSON.stringify(raid.shots), raid.id);
  const sim = simulate(raid.level, raid.shots, raid.seed);
  const over = raid.shots.length >= SHOTS.length || sim.catapultHp <= 0;
  if (over) completeRaid(db, raid, sim, now);
  const v = describeRaid(db, raid, sim);
  v.shot = sim.records[0];
  return v;
}

// End the raid: work out the loot and make the damage stick.
export function finish(db, raidId, attackerId, now = Date.now(), { withView = false } = {}) {
  const raid = loadRaid(db, raidId);
  if (raid.attacker_id !== attackerId) fail('That raid isn\'t yours.');
  if (raid.status !== 'live' && !withView) return raid.result;
  const sim = simulate(raid.level, raid.shots, raid.seed);
  if (raid.status === 'live') completeRaid(db, raid, sim, now);
  return withView ? describeRaid(db, raid, sim) : raid.result;
}

// Only called with an authorized live raid and the exact shots persisted for it.
function completeRaid(db, raid, sim, now) {
  const attackerId = raid.attacker_id;
  const destroyed = new Set(sim.destroyed);
  const lost = raid.level.cells.filter((c) => destroyed.has(c.id));
  const bannerDown = lost.some((c) => c.kind === 'banner');
  const buildingsLost = lost.filter((c) => c.kind !== 'banner');
  const wrecked = sim.catapultHp <= 0; // the catapult was smashed: the raiders run home with nothing
  const defender = settle(db, raid.defender_id, now);
  const raider = settle(db, attackerId, now);
  // The Priesthood's stores are restocked for every raider each day, so storming them pays half.
  const share = wrecked ? 0 : (Math.min(LOOT_MAX, LOOT_PER_BUILDING * buildingsLost.length) + (bannerDown ? LOOT_BANNER : 0)) * (defender.npc ? 0.5 : 1);
  const safeFood = protectedFood(cellsOf(db, raid.defender_id));
  const room = storeCap(cellsOf(db, attackerId));
  const take = (r, have) => Math.max(0, Math.min(Math.floor(have * share), CARRY[r], Math.floor(room - raider[r])));
  const loot = {
    stone: take('stone', defender.stone),
    timber: take('timber', defender.timber),
    ore: take('ore', defender.ore),
    food: take('food', Math.max(0, defender.food - safeFood)),
  };
  for (const [res, n] of Object.entries(loot)) {
    // The Priesthood's stores are restocked for every raider each day; only real players lose what is taken.
    if (!defender.npc) db.prepare(`UPDATE players SET ${res} = ${res} - ? WHERE id = ?`).run(n, raid.defender_id);
    db.prepare(`UPDATE players SET ${res} = ${res} + ? WHERE id = ?`).run(n, attackerId);
  }
  // Buildings knocked down are gone. The banner is raised again by the defender's people.
  for (const c of buildingsLost) {
    const r = db.prepare('DELETE FROM plot_blocks WHERE player_id = ? AND bx = ? AND by = ? AND kind = ?').run(raid.defender_id, c.bx, c.by, c.kind);
    if (r.changes && !defender.npc) rememberFallen(db, raid.defender_id, c, now); // the defender can put it back for timber
  }
  // Anything left floating with nothing under it comes down too.
  dropFloating(db, raid.defender_id, defender.npc ? null : now);
  if (bannerDown) db.prepare('UPDATE crews SET villagers = 0 WHERE player_id = ?').run(raid.defender_id); // they flee; the sites stay theirs

  // Toppling a Priesthood banner uncovers one of their secrets, and a little orichalcum.
  let secret = null;
  if (defender.npc && bannerDown && !wrecked) {
    const n = getPlayer(db, attackerId).secrets;
    if (n < SECRETS.length) {
      secret = SECRETS[n];
      db.prepare('UPDATE players SET secrets = secrets + 1, ore = ore + 3 WHERE id = ?').run(attackerId);
      db.prepare(`INSERT OR IGNORE INTO lore (player_id, key, at) VALUES (?, ?, ?)`).run(attackerId, `secret:${n}`, now);
    }
  }

  const attacker = getPlayer(db, attackerId);
  const lootText = Object.entries(loot).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k === 'ore' ? 'orichalcum' : k}`).join(', ') || 'nothing';
  const result = { buildingsLost: buildingsLost.length, bannerDown, loot, catapultHp: sim.catapultHp, secret, wrecked };
  if (wrecked) db.prepare('UPDATE players SET catapult_wrecked = 1 WHERE id = ?').run(attackerId);
  // A raid beaten off leaves its supplies behind: the defenders keep the timber and food the raiders brought.
  if (wrecked && !defender.npc) db.prepare('UPDATE players SET timber = timber + ?, food = food + ? WHERE id = ?').run(RAID_COST.timber, RAID_COST.food, raid.defender_id);
  db.prepare(`UPDATE raids SET status = 'done', result = ? WHERE id = ?`).run(JSON.stringify(result), raid.id);
  const log = db.prepare('INSERT INTO events (player_id, at, text) VALUES (?, ?, ?)');
  log.run(attackerId, now, wrecked ? `You raided ${defender.name}: ${buildingsLost.length} buildings down${bannerDown ? ', banner toppled' : ''}, but your catapult was wrecked and your raiders ran home with nothing. Rebuilding it takes ${CATAPULT_REBUILD} timber before your next raid.`
    : `You raided ${defender.name}: ${buildingsLost.length} buildings down${bannerDown ? ', banner toppled' : ''}. Loot: ${lootText}.` +
    (secret ? ` In the inner room you found a sealed text: "${secret.title}". It is in your Codex, with 3 orichalcum.` : ''));
  if (!defender.npc) log.run(raid.defender_id, now, `${attacker.name} raided your settlement: ${buildingsLost.length} buildings lost${bannerDown ? ', your banner fell and your villagers fled their work' : ''}. ${wrecked ? `Your defenders wrecked their catapult: they took nothing and left behind ${RAID_COST.timber} timber and ${RAID_COST.food} food, now yours` : `They took ${lootText}`}.${buildingsLost.length ? ` What fell can be put back for ${REPAIR_TIMBER} timber each in your Settlement.` : ''} [replay:${raid.id}]`);
  raid.result = result;
  raid.status = 'done';
}

// Everyone you might raid in your game (or on the island): the Priesthood's strongholds and the settlements of the
// other Houses, nearest first, each with whether you can raid it now (and why not), and what a scout would see from
// outside: towers, stone and timber buildings, whether the banner stands, and how full their stores look.
export function targets(db, playerId, now = Date.now(), practice=false) {
  const me = settle(db, playerId, now);
  if (!me.house) return [];
  const others = db.prepare(`SELECT * FROM players WHERE house IS NOT NULL AND id != ? AND COALESCE(board_id, 0) = ? AND (npc = 1 OR house != ?)`)
    .all(me.id, me.board_id || 0, me.house);
  const cost = costReason(me);
  return others.map((d) => {
    const cells = cellsOf(db, d.id);
    const count = (f) => cells.filter(f).length;
    const stores = d.stone + d.timber + d.food;
    return {
      id: d.id, name: d.name, house: d.house, npc: !!d.npc, x: d.plot_x, y: d.plot_y, bot: !!d.bot,
      why: raidCheck(db, me, d, now, {practice}) || (practice && d.npc ? null : cost),
      towers: count((c) => c.kind === 'tower'),
      stone: count((c) => !BUILDINGS[c.kind]?.flammable && !BUILDINGS[c.kind]?.fixed && !BUILDINGS[c.kind]?.protected && c.kind !== 'tower'),
      wood: count((c) => BUILDINGS[c.kind]?.flammable),
      banner: cells.some((c) => c.kind === 'banner'),
      stores: d.npc ? null : stores >= 400 ? 'rich' : stores >= 150 ? 'some' : 'poor',
      dist: Math.hypot((d.plot_x ?? 0) - (me.plot_x ?? 0), (d.plot_y ?? 0) - (me.plot_y ?? 0)),
    };
  }).filter((t) => t.x != null).sort((a, b) => (!!a.why - !!b.why) || a.dist - b.dist);
}

export function setPeaceful(db, playerId, on) {
  db.prepare('UPDATE players SET peaceful = ? WHERE id = ?').run(on ? 1 : 0, playerId);
}

export { MOVES_PER_DAY };

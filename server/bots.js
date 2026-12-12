// Computer-run players, who take the empty seats on a board. Each plays one turn a day on its board's clock.
// They come in three strengths, mixed on every board:
//   0 easy:   misses days, reads few myths right, hauls one stone a day, builds late and without roofs or towers.
//   1 steady: a sensible player. Reads most myths, hauls twice a day, walls for the next wave, roofs, one tower, repairs.
//   2 strong: plays every move. Balanced crews, the market, towers, braced walls, the wall the Flood needs in good time.
import * as game from './game.js';
import * as daily from './daily.js';
import * as myths from './myths.js';
import { rng } from './world.js';
import * as raid from './raid.js';

const NAMES = ['Evaimon', 'Mestor', 'Autochthon', 'Elasippus', 'Ampheres', 'Diaprepes', 'Leucippe', 'Cleito', 'Euenor', 'Amphisa',
  'Thera', 'Kyrene', 'Orestas', 'Nerin', 'Talos', 'Ilios', 'Pylas', 'Doria'];

export const LEVELS = ['easy', 'steady', 'strong'];
const LEVEL_OF_SEAT = [1, 0, 2, 1, 0, 2, 1];

export function seat(db, board, house, n, vnow) {
  const name = NAMES[(board.seed + n * 7) % NAMES.length];
  const id = Number(db.prepare(`INSERT INTO players (email, name, bot, bot_level, board_id, settled_at, created_at, tutorial_step, walls_moved, food, stone, timber)
    VALUES (?, ?, 1, ?, ?, ?, ?, 99, 1, 30, 20, 15)`).run(`bot-b${board.id}-${n}@npc.megalith`, name, LEVEL_OF_SEAT[(board.seed + n) % LEVEL_OF_SEAT.length], board.id, vnow, vnow).lastInsertRowid);
  game.joinHouse(db, id, name, house, vnow);
  game.starterCrews(db, id, vnow);
  return id;
}

const tryDo = (f) => { try { f(); return true; } catch { return false; } };

// ---------- raids ----------
// The steady and the strong raid: back at whoever raided them, the Priesthood's stronghold now and then, and (the
// strong) a rival with full stores every few days. Never the same human twice in a day from the whole table, and
// only with supplies to spare. They aim like a person: at a building they can see, with an error by strength.
const AIM_ERR = [null, { power: 0.035, deg: 5 }, { power: 0.012, deg: 2 }];
function gauss(r) { return Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()); }
export function raidOnce(db, botId, targetId, now, level, r) {
  let started;
  try { started = raid.start(db, botId, targetId, now); } catch { return null; }
  const row = db.prepare('SELECT level, seed FROM raids WHERE id = ?').get(started.id);
  const lv = JSON.parse(row.level), wind = raid.windOf(row.seed), err = AIM_ERR[level];
  let v = null;
  for (let k = 0; k < raid.SHOTS.length; k++) {
    const gone = new Set(v ? v.destroyed : []);
    const standing = lv.cells.filter((c) => !gone.has(c.id));
    if (!standing.length) break;
    const ammo = raid.SHOTS[k];
    // What to throw at: the banner with the bolt, wood with the fire pot, otherwise the tallest stack's top.
    const pick = (ammo === 'bolt' && standing.find((c) => c.kind === 'banner'))
      || (ammo === 'firepot' && standing.find((c) => ['home', 'granary', 'workshop', 'wall_timber'].includes(c.kind)))
      || standing.slice().sort((a, b) => b.by - a.by || a.bx - b.bx)[0];
    const deg = 45 + (r() - 0.5) * 20 + gauss(r) * err.deg;
    const angle = deg * Math.PI / 180;
    const power = Math.min(1, Math.max(0.1, raid.powerFor(angle, pick.bx + 0.5, pick.by + 0.5, wind) + gauss(r) * err.power));
    try { v = raid.shoot(db, started.id, botId, angle, power, now); } catch { break; }
    if (v.status !== 'live') break;
    if (v.catapultHp <= 4) break; // pull back with what they took while the catapult still stands
  }
  try { raid.finish(db, started.id, botId, now); } catch {}
  return db.prepare('SELECT result FROM raids WHERE id = ?').get(started.id);
}
function raidsToday(db, botId, L, today, now, r, v) {
  if (L === 0) return;
  const me = game.getPlayer(db, botId);
  const cost = raid.raidCostFor(me);
  const spare = () => { const p = game.getPlayer(db, botId); const c = raid.raidCostFor(p); return p.timber >= c.timber + 25 && p.food >= c.food + 25 && game.movesLeft(p, now) > 0; };
  const dayNo = Number(today.slice(-2));
  const others = db.prepare(`SELECT id, house, npc, bot, peaceful, stone, timber, food FROM players WHERE COALESCE(board_id, 0) = COALESCE(?, 0) AND id != ? AND house IS NOT NULL`).all(me.board_id, botId);
  const hitToday = (id) => db.prepare(`SELECT COUNT(*) AS n FROM raids r JOIN players a ON a.id = r.attacker_id WHERE r.defender_id = ? AND a.bot = 1 AND r.created_at > ?`).get(id, now - 86400000).n > 0;
  // 1. Back at whoever raided them in the last two days.
  // (One answer per raid: only raids made since they last hit that player.)
  const raiders = db.prepare(`SELECT DISTINCT r.attacker_id AS id FROM raids r WHERE r.defender_id = ? AND r.created_at > ? AND r.status = 'done'
    AND r.created_at > COALESCE((SELECT MAX(x.created_at) FROM raids x WHERE x.attacker_id = ? AND x.defender_id = r.attacker_id), 0)`).all(botId, now - 2 * 86400000, botId).map((x) => x.id);
  for (const id of raiders) {
    if (!spare()) return;
    const t = others.find((o) => o.id === id && !o.npc);
    if (t && !(t.bot === 0 && hitToday(t.id)) && !raid.raidCheck(db, game.getPlayer(db, botId), game.getPlayer(db, t.id), now)) raidOnce(db, botId, t.id, now, L, r);
  }
  // 2. Their own House's Priesthood stronghold: every third day for the steady, every other day for the strong.
  if (dayNo % (L === 2 ? 2 : 3) === botId % (L === 2 ? 2 : 3) && spare()) {
    const priest = others.find((o) => o.npc && o.house === me.house) || others.find((o) => o.npc);
    if (priest && !raid.raidCheck(db, game.getPlayer(db, botId), game.getPlayer(db, priest.id), now)) raidOnce(db, botId, priest.id, now, L, r);
  }
  // 3. The strong: every third day, the rival with the fullest stores (one bot raid a day on any human).
  if (L === 2 && dayNo % 3 === botId % 3 && spare()) {
    const rivals = others.filter((o) => !o.npc && o.house !== me.house && !o.peaceful && !(o.bot === 0 && hitToday(o.id)))
      .filter((o) => !raid.raidCheck(db, game.getPlayer(db, botId), game.getPlayer(db, o.id), now))
      .sort((a, b) => (b.stone + b.timber + b.food) - (a.stone + a.timber + a.food));
    if (rivals.length && rivals[0].stone + rivals[0].timber + rivals[0].food > 150) raidOnce(db, botId, rivals[0].id, now, L, r);
  }
  void cost; void v;
}

export function takeDay(db, p, now) {
  const today = game.gameDay(now);
  if (p.bot_day === today) return;
  db.prepare('UPDATE players SET bot_day = ? WHERE id = ?').run(today, p.id);
  const id = p.id, L = p.bot_level ?? 1;
  const r = rng(id * 7919 + Number(today.replace(/-/g, '')) % 100000);
  let v = game.playerView(db, id, now);
  if (L === 0 && r() < 0.3) return; // an easy player misses about one day in three
  // The day's myth.
  const m = daily.todayView(db, id, now);
  if (m && !m.done) {
    const full = myths.MYTHS.find((x) => x.id === m.myth.id);
    if (full) {
      const right = full.answer;
      const wrong = full.kind === 'glyphs' ? full.answer.slice().reverse() : (full.answer + 1) % full.options.length;
      if (r() < [0.35, 0.6, 0.85][L]) tryDo(() => daily.answer(db, id, right, now));
      else for (let i = 0; i < 3; i++) tryDo(() => daily.answer(db, id, wrong, now));
    }
  }
  v = game.playerView(db, id, now);
  if (v.housing > v.villagers && v.resources.food >= v.nextRecruitCost + 10) tryDo(() => game.recruit(db, id, now));
  // Crews. Hauling takes stone, timber and food alike, and everyone eats: the steady and strong share their
  // people out; the easy ones leave most in the quarry.
  v = game.playerView(db, id, now);
  const n = v.villagers;
  const want = L === 0 ? { food: 1, timber: n >= 4 ? 1 : 0 } : { food: Math.max(1, Math.round(n * 0.3)), timber: Math.max(1, Math.round(n * 0.3)) };
  if (v.resources.food < 15) want.food = Math.min(n - 1, want.food + 1); // hungry: more hands to the fields
  want.stone = Math.max(0, n - want.food - want.timber);
  const cur = (res) => (game.playerView(db, id, now).crews.find((c) => c.res === res) || { villagers: 0 }).villagers;
  for (const res of ['stone', 'timber', 'food']) if (cur(res) > want[res]) tryDo(() => game.gatherResource(db, id, res, want[res], now));
  for (const res of ['food', 'timber', 'stone']) if (cur(res) < want[res] && want[res] > 0) tryDo(() => game.gatherResource(db, id, res, want[res], now));
  // Put back what a disaster or a raid knocked down, and (the strong) brace the wall and use the market.
  if (L >= 1 && v.fallen.length) tryDo(() => game.repair(db, id, now));
  if (L === 2) {
    v = game.playerView(db, id, now);
    if (v.looseWalls && v.resources.ore >= 1) tryDo(() => game.brace(db, id, now));
    if (v.tradeReady) {
      const res = v.resources, rich = ['food', 'timber', 'stone'].sort((a, b) => res[b] - res[a])[0], poor = ['food', 'timber', 'stone'].sort((a, b) => res[a] - res[b])[0];
      if (res[rich] > 90 && res[poor] < 25) tryDo(() => game.trade(db, id, rich, poor, Math.min(game.TRADE_MAX, Math.floor((res[rich] - 45) / game.TRADE_RATE)), now));
    }
  }
  // The sea wall: as high as the next wave, and the Flood's own wall in the last week (the easy ones only in the
  // last three days, and a block short as often as not).
  const lateFor = L === 0 ? 3 : 7;
  for (let k = 0; k < 12; k++) {
    v = game.playerView(db, id, now);
    const next = v.dragon.next;
    let want2 = next && next.kind === 'surge' ? next.strength.height - v.waveCut : 0;
    if (v.dragon.floodIn <= lateFor) want2 = Math.max(want2, v.dragon.floodHeight - v.waveCut);
    if (L === 0 && (id + Number(today.slice(-2))) % 2) want2 -= 1;
    if (want2 <= 0 || v.seaWall.cols.slice(0, want2 >= 6 ? 3 : want2 >= 4 ? 2 : 1).every((h) => h >= want2)) break;
    if (!tryDo(() => game.fortify(db, id, now))) break;
  }
  // Raids first (they take a move each), then what is left goes to the megalith.
  raidsToday(db, id, L, today, now, r, v);
  // Moves: haul to the megalith. One a day for the easy, two for the steady, everything for the strong.
  v = game.playerView(db, id, now);
  const hauls = [1, 2, 6][L];
  for (let k = 0; k < Math.min(hauls, v.movesLeft); k++) {
    if (L === 1 && r() < 0.15) break;
    if (!tryDo(() => game.haul(db, id, now))) break;
  }
  if (L >= 1) tryDo(() => game.haul(db, id, now, { party: true }));
  // Build away from the sea wall: shelter, vault, homes, a workshop and a granary.
  v = game.playerView(db, id, now);
  const has = (k) => v.blocks.some((b) => b.kind === k);
  const count = (k) => v.blocks.filter((b) => b.kind === k).length;
  const used = () => new Set(game.playerView(db, id, now).blocks.map((b) => `${b.bx},${b.by}`));
  const ground = () => { const u = used(); for (let x = 3; x < 10; x++) if (!u.has(`${x},0`)) return [x, 0]; return null; };
  const plan = [];
  if (!has('shelter')) plan.push('shelter');
  if (!has('vault') && L >= 1) plan.push('vault');
  if (count('home') < (L === 0 ? 2 : 3)) plan.push('home');
  if (L >= 1 && count('workshop') < 1) plan.push('workshop');
  if (L >= 1 && count('granary') < (L === 2 ? 2 : 1)) plan.push('granary');
  for (const kind of plan) {
    const g = ground(); if (!g) break;
    tryDo(() => game.placeBlock(db, id, g[0], g[1], kind, now));
  }
  // Over each wooden building, something of stone against fire rain: towers first (one for the steady, two for the
  // strong), which also shoot at raiders, then plain stone. The easy ones leave their roofs bare.
  if (L === 0) return;
  v = game.playerView(db, id, now);
  const u = used();
  for (const b of v.blocks) {
    if (b.by !== 0 || !['home', 'granary', 'workshop'].includes(b.kind) || u.has(`${b.bx},1`)) continue;
    const kind = game.playerView(db, id, now).blocks.filter((c) => c.kind === 'tower').length < L ? 'tower' : 'wall_stone';
    if (!tryDo(() => game.placeBlock(db, id, b.bx, 1, kind, now)) && kind === 'tower') tryDo(() => game.placeBlock(db, id, b.bx, 1, 'wall_stone', now));
  }
}

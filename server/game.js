// Game rules: moves, villagers, gathering and your settlement.
import * as civ from './civilization.js';
import { isOffshore, shores, HOUSES, TERRAIN, SIZE, generateIsland, generateRivers, riversideSet, tileAt, rng } from './world.js';
import * as season from './season.js';
import * as works from './works.js';
import * as expeditions from './expeditions.js';
import * as town from './settlement.js';
import * as strike from './strike.js';

export const MOVES_PER_DAY = 3;
export const MOVES_MAX = 6; // unused moves are saved, up to this many
export const RESET_HOUR = 6; // 6 AM Mountain time, the same moment for everyone
export const RESET_TZ = 'America/Edmonton';
export const START_VILLAGERS = 3;
// Each villager brings in a quarter of a load an hour: six a day.
export const YIELD_PER_VILLAGER_HOUR = Number(process.env.YIELD || 0.25);

export function cellsOf(db, playerId) {
  return db.prepare('SELECT bx, by, kind, braced FROM plot_blocks WHERE player_id = ?').all(playerId);
}

export const island = generateIsland();
export const rivers = generateRivers(12900, island);
const riverside = riversideSet(rivers);
// Fields beside a river grow half as much again.
export const RIVER_FOOD_BONUS = 0.5;
export function isRiverside(x, y) { return riverside.has(`${x},${y}`); }

const HOUR = 3600 * 1000;


// Compare the wall clock with 06:00 before subtracting a calendar day.
// Subtracting six elapsed hours first gives the wrong reset on DST changes.
const mountain = new Intl.DateTimeFormat('en-CA', {
  timeZone: RESET_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', hourCycle: 'h23'
});
const dateKey = (ms) => new Date(ms).toISOString().slice(0,10);
const dayNo = (d) => Date.parse(`${d}T00:00:00Z`) / 86400000;
const previousDay = d => dateKey((dayNo(d)-1)*86400000);
export function gameDay(now = Date.now()) {
  const parts = Object.fromEntries(mountain.formatToParts(now).map(({type,value})=>[type,value]));
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  return Number(parts.hour) < RESET_HOUR ? previousDay(day) : day;
}

// Find the actual boundary using the same time zone rules as the ledger.
const dawnCache = new Map();
export function islandDawn(now = Date.now(), daysAhead = 1) {
  const day = dateKey((dayNo(gameDay(now))+daysAhead-1)*86400000);
  if (dawnCache.has(day)) return dawnCache.get(day);
  let lo = dayNo(day)*1440, hi = lo + 3*1440;
  while (hi-lo > 1) {
    const mid = Math.floor((lo+hi)/2);
    if (gameDay(mid*60000) === day) lo = mid;
    else hi = mid;
  }
  if (dawnCache.size >= 100) dawnCache.clear();
  dawnCache.set(day,hi*60000);
  return hi*60000;
}

// Food cost of the next villager: each one costs more than the last (a gentle climb: 10, 13, 17, 22 ...).
export function recruitCost(villagers) {
  return Math.round(10 * Math.pow(1.3, Math.max(0, villagers - START_VILLAGERS)));
}

// Anchor on joining, even if the first three moves go untouched.
// Keep one row per seat. Reading it never awards or spends moves.
export function movesLeft(p, now = Date.now()) {
  if (!p.moves_day) return MOVES_PER_DAY;
  const left = Math.max(0, (p.moves_banked ?? MOVES_PER_DAY) - p.moves_used);
  const days = Math.max(0, dayNo(gameDay(now)) - dayNo(p.moves_day));
  return Math.min(MOVES_MAX, left + MOVES_PER_DAY * days);
}

export function useMove(db, p, now = Date.now(), refusal = 'No moves left. Open Today to check the next dawn.') {
  // A stale snapshot cannot spend the same move twice.
  const row = getPlayer(db, p.id);
  const today = gameDay(now);
  if (row.moves_day > today) fail('A new day has begun. Refresh your game.');
  const left = movesLeft(row, now);
  if (left < 1) fail(refusal);
  if (row.moves_day === today) db.prepare('UPDATE players SET moves_used = moves_used + 1 WHERE id = ?').run(p.id);
  else db.prepare('UPDATE players SET moves_day = ?, moves_banked = ?, moves_used = 1 WHERE id = ?').run(today, left, p.id);
}

class GameError extends Error {}
export { GameError };

function fail(msg) { throw new GameError(msg); }

export function getPlayer(db, id) {
  return db.prepare('SELECT * FROM players WHERE id = ?').get(id);
}

// Which board a player is on (0: the island everyone shared), that board, and its calendar.
export const boardIdOf = (p) => (p && p.board_id) || 0;
export function boardRow(db, p) { return p && p.board_id ? db.prepare('SELECT * FROM boards WHERE id = ?').get(p.board_id) : null; }
export function calOf(db, p) { return season.boardCalendar(boardRow(db, p)); }
// SQL for "on the same board as ?".
const SAME_BOARD = 'COALESCE(board_id, 0) = ?';

function log(db, playerId, text, now) {
  db.prepare('INSERT INTO events (player_id, at, text) VALUES (?, ?, ?)').run(playerId, now, text);
}

// Spend one of today's moves, or refuse if none are left.
function spendMove(db, p, now) { useMove(db, p, now); }

// Add up what a player's villagers gathered since we last checked.
// Work is worked out when needed instead of on a timer, so it costs nothing while idle.
// A player's crews, each with what it gathers.
export function crewsOf(db, playerId) {
  return db.prepare('SELECT x, y, villagers FROM crews WHERE player_id = ? ORDER BY rowid').all(playerId).map((c) => {
    const tile = tileAt(island, c.x, c.y);
    const res = tile ? TERRAIN[tile.terrain].yields : null;
    return { ...c, res, label: tile ? TERRAIN[tile.terrain].label : '', river: res === 'food' && isRiverside(c.x, c.y) };
  });
}

// What a player's crews bring in per hour, by resource, with the workshop bonus.
export function incomeOf(db, playerId) {
  const house = db.prepare('SELECT house FROM players WHERE id = ?').get(playerId)?.house;
  const bid = db.prepare('SELECT board_id FROM players WHERE id = ?').get(playerId)?.board_id || 0;
  const bonus = 1 + town.gatherBonus(cellsOf(db, playerId)) + works.gatherBonus(works.houseStage(db, house, bid));
  const specialty = bid && ({atlas:'stone',gadeirus:'timber',azaes:'food'})[house];
  const out = {};
  for (const c of crewsOf(db, playerId)) {
    if (c.res && c.villagers) out[c.res] = (out[c.res] || 0) + c.villagers * YIELD_PER_VILLAGER_HOUR * bonus * (specialty === c.res ? 1.15 : 1) * (c.river ? 1 + RIVER_FOOD_BONUS : 1);
  }
  return out;
}

export function storeCapOf(db, playerId) {
  return town.storeCap(cellsOf(db, playerId));
}

// Every villager eats: 1 food a day each. While there is food they work; when it runs out they stop gathering
// everything but food until the fields bring in more than they eat.
export const EAT_PER_VILLAGER_DAY = 1;
export const eatsPerHour = (p) => (p && p.house && !p.npc ? p.villagers * EAT_PER_VILLAGER_DAY / 24 : 0);

export function settle(db, playerId, now = Date.now()) {
  const p = getPlayer(db, playerId);
  if (!p) return null;
  // Older saves had no ledger until the first spend. Use the original
  // joining event when available, otherwise the last known settlement time.
  if (p.house && !p.npc && !p.moves_day) {
    const joined = db.prepare("SELECT at FROM events WHERE player_id=? AND text LIKE 'You joined the %' ORDER BY at LIMIT 1").get(playerId);
    const first = p.board_id ? season.BOARD_START : gameDay(Math.min(now, joined?.at || p.settled_at || now));
    db.prepare('UPDATE players SET moves_day=? WHERE id=?').run(first, playerId);
  }
  const hours = Math.max(0, (now - p.settled_at) / HOUR);
  if (hours > 0) {
    const cap = storeCapOf(db, playerId);
    const income = incomeOf(db, playerId);
    const net = (income.food || 0) - eatsPerHour(p);
    // How long the food lasted: the hours everyone worked.
    const fed = net >= 0 ? hours : Math.min(hours, p.food / -net);
    for (const [res, perHour] of Object.entries(income)) {
      if (res === 'food') continue;
      // Fill up to the store's limit; never take away what loot or salvage put above it.
      db.prepare(`UPDATE players SET ${res} = MAX(${res}, MIN(?, ${res} + ?)) WHERE id = ?`).run(cap, perHour * fed, playerId);
    }
    if (net >= 0) db.prepare('UPDATE players SET food = MAX(food, MIN(?, food + ?)) WHERE id = ?').run(cap, net * hours, playerId);
    else db.prepare('UPDATE players SET food = MAX(0, food + ?) WHERE id = ?').run(net * hours, playerId);
    const hungry = net < 0 && fed < hours ? 1 : 0;
    if (hungry !== (p.hungry || 0)) {
      db.prepare('UPDATE players SET hungry = ? WHERE id = ?').run(hungry, playerId);
      if (hungry) log(db, playerId, 'Your food ran out. Your villagers have stopped work until the fields bring in more than they eat: put more of them on the fields.', now);
    }
  }
  db.prepare('UPDATE players SET settled_at = ? WHERE id = ?').run(now, playerId);
  moveOldWalls(db, playerId, now);
  catchUpDisasters(db, playerId, now);
  return getPlayer(db, playerId);
}

// Apply, in order, every weekly disaster and Great Flood that struck since this player last looked.
function catchUpDisasters(db, playerId, now) {
  const p = getPlayer(db, playerId);
  if (!p.house || p.npc) return;
  const board=boardRow(db,p);
  const cal = season.boardCalendar(board);
  const today = cal.seasonDay(gameDay(now));
  let k = p.disasters_seen, f = p.floods_seen;
  // A board ends with its first Flood.
  const dueK = cal.disastersBy(p.board_id ? Math.min(today, cal.floodDay(1)) : today), dueF = p.board_id ? Math.min(1, cal.floodsBy(today)) : cal.floodsBy(today);
  const local=board?.kind==='slow'&&cal.days===28 ? (civ.state(db,p).weather||[]).filter(e=>!e.result&&e.day<=today) : [];
  while (k < dueK || f < dueF || local.length) {
    if(local.length && (k>=dueK||local[0].day<cal.disasterDay(k+1)) && (f>=dueF||local[0].day<cal.floodDay(f+1))){
      civ.resolveWeather(db,playerId,local.shift().day,now);
      continue;
    }
    // Whichever comes first in time: the next disaster or the next flood.
    if (k < dueK && (f >= dueF || cal.disasterDay(k + 1) < cal.floodDay(f + 1))) {
      k++;
      applyDisaster(db, playerId, k, now);
      db.prepare('UPDATE players SET disasters_seen = ? WHERE id = ?').run(k, playerId);
    } else {
      f++;
      applyFlood(db, playerId, f, now);
      db.prepare('UPDATE players SET floods_seen = ? WHERE id = ?').run(f, playerId);
    }
  }
}

// What a settlement starts with. A disaster never takes anyone below this.
export const START_STOCK = { food: 20, stone: 5, timber: 5, ore: 0 };

const RES_NAME = (r) => (r === 'ore' ? 'orichalcum' : r);
const nameList = (kinds) => {
  const counts = {};
  for (const k of kinds) counts[k] = (counts[k] || 0) + 1;
  const plural = (label) => (label.endsWith('y') ? `${label.slice(0, -1)}ies` : `${label}s`);
  return Object.entries(counts).map(([k, n]) => { const l = town.BUILDINGS[k].label.toLowerCase(); return n === 1 ? `a ${l}` : `${n} ${plural(l)}`; });
};

// Take away what fell, and anything left hanging with nothing under it.
function removeFallen(db, playerId, cells, lostIds, now = null) {
  const lost = lostIds.map((id) => cells[id]);
  for (const c of lost) {
    db.prepare('DELETE FROM plot_blocks WHERE player_id = ? AND bx = ? AND by = ?').run(playerId, c.bx, c.by);
    if (now != null) rememberFallen(db, playerId, c, now);
  }
  dropFloating(db, playerId, now);
  return lost;
}

// The disaster (or Flood) as it would strike this player's settlement as it stands now.
function eventFor(db, p, dis) {
  return calOf(db, p).eventOf(dis, works.waveCut(works.houseStage(db, p.house, boardIdOf(p))));
}
const strikeSeed = (playerId, k) => playerId * 31 + k * 7 + 1;

// Run a disaster against a settlement and make it stick: what fell is gone, and some stores with it.
function strikeSettlement(db, playerId, dis, now, cut = null) {
  const cur = getPlayer(db, playerId);
  const cells = cellsOf(db, playerId);
  const ev = cut == null ? eventFor(db, cur, dis) : calOf(db, cur).eventOf(dis, cut);
  const level = strike.levelOf(cells);
  const seed = strikeSeed(playerId, dis.flood ? 1000 + dis.n : dis.k);
  const res = strike.simulateStrike(level, ev, seed);
  const lost = removeFallen(db, playerId, cells, res.lost, dis.flood ? null : now); // what a disaster knocks down can be repaired; the Flood ends the season
  // Stores lost with it: food spoiled where the water got in, stone and timber from what fell or burned.
  const standing = cells.filter((c) => !town.BUILDINGS[c.kind].fixed && !town.BUILDINGS[c.kind].protected).length;
  const share = dis.kind === 'surge' ? res.flooded : standing ? lost.length / standing : 0;
  const resKind = season.KINDS[dis.kind].res;
  const took = {};
  let villagersLost = 0;
  if (!dis.cataclysm) {
    const take = Math.max(0, Math.min(Math.floor(cur[resKind] * 0.3 * share), Math.floor(cur[resKind] - START_STOCK[resKind])));
    if (take > 0) took[resKind] = take;
  } else {
    // A cataclysm reaches every store: from a sixth to two fifths of each, by how hard it hit. Each granary still
    // standing keeps 50 of each safe, and a seed vault keeps all the food.
    const after = cellsOf(db, playerId);
    const granaries = after.filter((c) => c.kind === 'granary').length, vault = after.some((c) => c.kind === 'vault');
    for (const r of ['stone', 'timber', 'food']) {
      if (r === 'food' && vault) continue;
      const exposed = cur[r] - Math.max(50 * granaries, START_STOCK[r]);
      const t = Math.floor(Math.max(0, exposed) * (0.15 + 0.25 * Math.min(1, share)));
      if (t > 0) took[r] = t;
    }
    // And its people: whoever has no roof left over them when it is over. Homes still standing (2 each, and your
    // hut) and a shelter (6 more) keep them safe. Never fewer than three.
    const roof = town.housing(after) + (after.some((c) => c.kind === 'shelter') ? 6 : 0);
    villagersLost = Math.max(0, Math.min(cur.villagers - 3, cur.villagers - roof));
  }
  for (const [r, n] of Object.entries(took)) db.prepare(`UPDATE players SET ${r} = ${r} - ? WHERE id = ?`).run(n, playerId);
  if (villagersLost > 0) {
    const left = cur.villagers - villagersLost;
    db.prepare('UPDATE players SET villagers = ? WHERE id = ?').run(left, playerId);
    let room = left;
    for (const c of db.prepare('SELECT x, y, villagers FROM crews WHERE player_id = ? ORDER BY villagers DESC').all(playerId)) {
      const keep = Math.min(c.villagers, room); room -= keep;
      db.prepare('UPDATE crews SET villagers = ? WHERE player_id = ? AND x = ? AND y = ?').run(keep, playerId, c.x, c.y);
    }
  }
  const take = took[resKind] || 0;
  const result = { lost: lost.map((c) => c.kind), flooded: Math.round(res.flooded * 100) / 100, took, villagersLost };
  const id = db.prepare('INSERT INTO strikes (player_id, label, event, level, seed, result, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(playerId, dis.label, JSON.stringify(ev), JSON.stringify({ cells: level.cells }), seed, JSON.stringify(result), now).lastInsertRowid;
  return { id: Number(id), ev, lost, take, took, villagersLost, resKind, res, total: cells.filter(canFall).length };
}

function applyDisaster(db, playerId, k, now) {
  const dis = calOf(db, getPlayer(db, playerId)).disaster(k);
  const where = dis.houses.map((h) => HOUSES.find((x) => x.id === h).name).join(' and ');
  const cur = getPlayer(db, playerId);
  if (!dis.houses.includes(cur.house)) {
    log(db, playerId, `${dis.label} struck the lands of the ${where}. Your House was spared this time.`, now);
    return;
  }
  const s = strikeSettlement(db, playerId, dis, now);
  const what = dis.kind === 'surge' ? `A wave ${s.ev.height} ${s.ev.height === 1 ? 'block' : 'blocks'} high came in from the sea.` : `It brought ${dis.words}.`;
  const lostText = [...nameList(s.lost.map((c) => c.kind)), ...Object.entries(s.took).map(([r, n]) => `${n} ${RES_NAME(r)}`),
    s.villagersLost ? `${s.villagersLost} ${s.villagersLost === 1 ? 'villager' : 'villagers'} with no roof over them` : ''].filter(Boolean);
  const outcome = !lostText.length ? (dis.kind === 'surge' ? 'Your sea wall held. Nothing was lost.' : 'Your settlement stood. Nothing was lost.')
    : `You lost ${lostText.length > 1 ? `${lostText.slice(0, -1).join(', ')} and ${lostText[lostText.length - 1]}` : lostText[0]}.`;
  log(db, playerId, `${dis.label} struck ${dis.cataclysm ? 'every House' : `the lands of the ${where}`}. ${what} ${outcome} [strike:${s.id}]`, now);
}

// Players who raised the old counted sea wall get it as real stone on the sea side of their settlement.
function moveOldWalls(db, playerId, now) {
  const p = getPlayer(db, playerId);
  if (!p || p.walls_moved || !p.house) return;
  let n = p.fortify || 0, placed = 0;
  const cal = calOf(db, p);
  const side = cal.seaSide(cal.seasonOf(cal.seasonDay(gameDay(now))));
  while (n > 0) {
    const spot = town.seaWallSpot(cellsOf(db, playerId), side, 0);
    if (!spot) break;
    db.prepare('INSERT INTO plot_blocks (player_id, bx, by, kind, placed_at) VALUES (?, ?, ?, ?, 0)').run(playerId, spot.bx, spot.by, 'seawall');
    n--; placed++;
  }
  // Anything that didn't fit comes back as the stone it cost.
  db.prepare('UPDATE players SET walls_moved = 1, fortify = 0, stone = stone + ? WHERE id = ?').run(n * 3, playerId);
  if (placed || n) {
    log(db, playerId, `The sea wall now stands as real stone on the sea side of your settlement: ${placed} ${placed === 1 ? 'block' : 'blocks'} of it.` +
      (n ? ` ${n * 3} stone came back for what didn't fit.` : '') + ' Open your Settlement to see it, and use Test my defences to watch a disaster against it.', now);
  }
}

// How you'd come through if the Flood came today, judged from the settlement as it stands: is the sea wall
// what the wave needs, is there a shelter and a seed vault. (Test my defences runs the wave itself.)
export function floodPreview(db, playerId, now = Date.now()) {
  const p = getPlayer(db, playerId);
  if (!p || !p.house) return null;
  const cells = cellsOf(db, playerId);
  const cal = calOf(db, p);
  const stage = works.houseStage(db, p.house, boardIdOf(p));
  const wave = season.FLOOD_HEIGHT - works.waveCut(stage);
  const wallHeld = town.wallHolds(town.seaWallOf(cells, cal.seaSide(cal.seasonOf(cal.seasonDay(gameDay(now))))), wave);
  const shelter = cells.some((c) => c.kind === 'shelter'), vault = cells.some((c) => c.kind === 'vault');
  const total = cells.filter(canFall).length;
  const lore = db.prepare('SELECT COUNT(*) AS c FROM lore WHERE player_id = ?').get(playerId).c;
  const r = season.floodScore({ wallHeld, stage, shelter, vault, hauled: p.hauled, lore, secrets: p.secrets });
  // With the wall short the wave gets in: count on losing what stands in the open.
  const tier = season.floodOutcome({ wallHeld, lost: wallHeld ? 0 : total, total, shelter, vault });
  return { score: r.score, parts: r.parts, tier: { id: tier.id, label: tier.label }, wave, thick: town.thickFor(wave), wallHeld, shelter, vault };
}
const canFall = (c) => { const b = town.BUILDINGS[c.kind]; return b && !b.fixed && !b.protected && !b.ruin; };

// The Great Flood at the end of season n. Scores the settlement, then carries what survives into the next season:
// some stores and people, the shelter and vault, and the rest of the buildings as ruins to clear for stone.
export function applyFlood(db, playerId, n, now) {
  // The House's megalith as it stood when the Flood came. Each member's hauled stones are cleared as their own
  // flood is reckoned, so the first one to be reckoned writes the count down and the rest read it.
  const p0 = getPlayer(db, playerId);
  let stage = 0;
  if (p0.house) {
    const bid = boardIdOf(p0);
    db.prepare('INSERT OR IGNORE INTO house_floods (board_id, house, season, stones) VALUES (?, ?, ?, ?)').run(bid, p0.house, n, works.stonesOf(db, p0.house, bid));
    const stones = db.prepare('SELECT stones FROM house_floods WHERE board_id = ? AND house = ? AND season = ?').get(bid, p0.house, n).stones;
    stage = works.stageOf(stones, works.needScale(db, p0.house, bid));
  }
  // First the wave itself, against the settlement as it stands.
  const fl = calOf(db, p0).floodEvent(n);
  const before=cellsOf(db,playerId);
  const s = strikeSettlement(db, playerId, fl, now, works.waveCut(stage));
  log(db, playerId, `The Great Flood came: a wave ${s.ev.height} blocks high. ` +
    (s.lost.length ? `It took ${nameList(s.lost.map((c) => c.kind)).join(', ')}.` : 'Everything you built stood.') + ` [strike:${s.id}]`, now);
  const p = getPlayer(db, playerId);
  const cells = cellsOf(db, playerId);
  const lore = db.prepare('SELECT COUNT(*) AS c FROM lore WHERE player_id = ?').get(playerId).c;
  const shelter = cells.some((c) => c.kind === 'shelter'), hasVault = cells.some((c) => c.kind === 'vault');
  // What the wave did decides how you came through; points only rank players.
  const survival = { strikeId:s.id, population:p.villagers, hauled:p.hauled, lore, wallHeld: s.res.flooded === 0, lost: s.lost.filter(canFall).length, total: s.total, shelter, vault: hasVault, wave: s.ev.height };
  const t = season.floodOutcome(survival);
  const result = season.floodScore({ wallHeld: survival.wallHeld, stage, shelter, vault: hasVault, hauled: p.hauled, lore, secrets: p.secrets });
  // Stores: a share kept; a seed vault always saves at least half the food.
  const kept = {};
  for (const res of ['food', 'stone', 'timber', 'ore']) {
    kept[res] = Math.floor(p[res] * (res === 'food' && hasVault ? Math.max(0.5, t.keep) : t.keep));
  }
  const villagers = Math.max(3, Math.round(p.villagers*t.villagers), civ.state(db,p).tech.includes("refuge") ? Math.ceil(.9*p.villagers) : 0);
  survival.saved = villagers;
  civ.preserve(db,p,n,t.label,result.score,before,{
    saved:villagers,population:survival.population,lost:survival.lost,wave:survival.wave,
    wallHeld:survival.wallHeld,vault:survival.vault,standing:cells.map(c=>[c.bx,c.by]),
    hauled:survival.hauled,lore:survival.lore,shelter:survival.shelter
  });
  db.prepare(`UPDATE players SET food = ?, stone = ?, timber = ?, ore = ?, villagers = ?, fortify = 0, hauled = 0 WHERE id = ?`)
    .run(kept.food, kept.stone, kept.timber, kept.ore, villagers, playerId);
  // What stood still stands. Where something on the ground was swept away, a ruin is left to clear for stone.
  for (const c of s.lost) {
    if (c.by === 0 && canFall(c)) db.prepare('INSERT OR IGNORE INTO plot_blocks (player_id, bx, by, kind, placed_at) VALUES (?, ?, 0, ?, 0)').run(playerId, c.bx, 'ruin');
  }
  // Crews shrink to fit the people left.
  let room = villagers;
  for (const c of db.prepare('SELECT x, y, villagers FROM crews WHERE player_id = ? ORDER BY villagers DESC').all(playerId)) {
    const keep = Math.min(c.villagers, room);
    room -= keep;
    // Sites with nobody left stay yours, empty, so putting people back next season is free.
    db.prepare('UPDATE crews SET villagers = ? WHERE player_id = ? AND x = ? AND y = ?').run(keep, playerId, c.x, c.y);
  }
  db.prepare(`INSERT OR REPLACE INTO season_results (season, player_id, house, score, tier, parts, stage, at, seen, survival)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`).run(n, playerId, p.house, result.score, t.id, JSON.stringify(result.parts), stage, now, JSON.stringify(survival));
  log(db, playerId, `The Great Flood ended season ${n}: ${t.label}. ${t.text} (${result.score} points.)`, now);
}

// The latest flood result this player hasn't looked at yet, with how every House fared.
export function floodView(db, playerId) {
  const r = db.prepare('SELECT * FROM season_results WHERE player_id = ? AND seen = 0 ORDER BY season DESC LIMIT 1').get(playerId);
  if (!r) return null;
  const tier = season.FLOOD.tiers.find((t) => t.id === r.tier);
  const me = getPlayer(db, playerId);
  const houses = db.prepare(`SELECT s.house, COUNT(*) AS players, ROUND(AVG(s.score)) AS avg, MAX(s.stage) AS stage
                             FROM season_results s JOIN players p ON p.id = s.player_id
                             WHERE s.season = ? AND COALESCE(p.board_id, 0) = ? GROUP BY s.house ORDER BY avg DESC`).all(r.season, boardIdOf(me))
    .map((h) => ({ ...h, name: HOUSES.find((x) => x.id === h.house)?.name || h.house }));
  return { season: r.season, score: r.score, tier: { id: tier.id, label: tier.label, text: tier.text, keep: tier.keep }, parts: JSON.parse(r.parts), stage: r.stage, houses,
    survival: r.survival ? JSON.parse(r.survival) : null };
}

export function floodSeen(db, playerId) {
  db.prepare('UPDATE season_results SET seen = 1 WHERE player_id = ?').run(playerId);
  return getPlayer(db, playerId);
}

export function findPlot(db, house, boardId = 0) {
  const taken = new Set(
    db.prepare(`SELECT plot_x, plot_y FROM players WHERE plot_x IS NOT NULL AND ${SAME_BOARD}`).all(boardId)
      .map((r) => `${r.plot_x},${r.plot_y}`),
  );
  // Prefer meadow and beach, closest to the House's own corner of the island.
  const candidates = island
    .filter((t) => !isOffshore(t.x,t.y) && t.region === house && (t.terrain === 'grass' || t.terrain === 'sand') && !works.isSite(t.x, t.y) && !expeditions.isSite(t.x, t.y))
    .filter((t) => !taken.has(`${t.x},${t.y}`));
  const c = SIZE / 2;
  candidates.sort((a, b) => Math.hypot(a.x - c, a.y - c) - Math.hypot(b.x - c, b.y - c));
  return candidates[0] || null;
}

export function joinHouse(db, playerId, name, house, now = Date.now()) {
  const p = getPlayer(db, playerId);
  if (p.house) fail('You have already joined a House.');
  if (!HOUSES.some((h) => h.id === house)) fail('Unknown House.');
  const clean = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 24);
  if (clean.length < 2) fail('Pick a name of at least 2 characters.');
  const plot = findPlot(db, house, boardIdOf(p));
  if (!plot) fail('That House has no free land left. Try another.');
  const cal = calOf(db, p);
  const today = cal.seasonDay(gameDay(now));
  db.prepare('UPDATE players SET name = ?, house = ?, plot_x = ?, plot_y = ?, settled_at = ?, moves_day = ?, disasters_seen = ?, floods_seen = ?, walls_moved = 1 WHERE id = ?')
    .run(clean, house, plot.x, plot.y, now, gameDay(now), cal.disastersBy(today), cal.floodsBy(today), playerId);
  db.prepare('INSERT OR IGNORE INTO plot_blocks (player_id, bx, by, kind) VALUES (?, ?, ?, ?)')
    .run(playerId, town.BANNER_SPOT.bx, town.BANNER_SPOT.by, 'banner');
  log(db, playerId, `You joined the ${HOUSES.find((h) => h.id === house).name}. Your plot is ready.`, now);
  return getPlayer(db, playerId);
}

// Move: send villagers to work a tile in your House's region.
// Move: start a work crew on a tile of your House's land. You can run several crews at once.
// Resizing a crew you already have is free, and so is calling it home (0 villagers).
export function gather(db, playerId, x, y, villagers, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  const tile = tileAt(island, x, y);
  if (!tile) fail('That spot is off the map.');
  const res = TERRAIN[tile.terrain].yields;
  if (!res) fail(`${TERRAIN[tile.terrain].label} has nothing to gather.`);
  if (tile.region !== p.house) fail('For now your villagers can only work your own House lands.');
  const n = Math.floor(Number(villagers));
  const here = db.prepare('SELECT villagers FROM crews WHERE player_id = ? AND x = ? AND y = ?').get(playerId, x, y);
  if (n === 0) {
    if (!here || !here.villagers) fail('Nobody is working there.');
    // The work site stays yours, empty: sending people back later is free.
    db.prepare('UPDATE crews SET villagers = 0 WHERE player_id = ? AND x = ? AND y = ?').run(playerId, x, y);
    log(db, playerId, `You called your crew home from the ${TERRAIN[tile.terrain].label.toLowerCase()} at ${x},${y}. The site stays yours.`, now);
    return getPlayer(db, playerId);
  }
  const free = p.villagers - busyVillagers(db, playerId) + (here ? here.villagers : 0);
  if (!(n >= 1)) fail('Send at least 1 villager.');
  if (n > free) fail(free ? `You only have ${free} free ${free === 1 ? 'villager' : 'villagers'} for this crew.` : 'All your villagers are already working. Call a crew home or recruit more.');
  if (here && here.villagers === n) fail(`${n} ${n === 1 ? 'villager is' : 'villagers are'} already working there.`);
  if (!here) spendMove(db, p, now);
  db.prepare(`INSERT INTO crews (player_id, x, y, villagers) VALUES (?, ?, ?, ?)
              ON CONFLICT(player_id, x, y) DO UPDATE SET villagers = excluded.villagers`).run(playerId, x, y, n);
  log(db, playerId, `${n} villagers set to work the ${TERRAIN[tile.terrain].label.toLowerCase()} at ${x},${y}.`, now);
  return getPlayer(db, playerId);
}

// The best square of the right land for a new crew: the nearest to your hut, except that fields beside a river
// (half as much food again) win over dry ground.
function bestTile(p, kinds, res) {
  const score = (t) => Math.hypot(t.x - p.plot_x, t.y - p.plot_y) - (res === 'food' && isRiverside(t.x, t.y) ? 64 : 0);
  return island.filter((t) => t.region === p.house && kinds.includes(t.terrain)).sort((a, b) => score(a) - score(b))[0];
}

// The Gather sheet: set how many villagers gather one resource, without hunting the map.
// Uses your crew for that resource if you have one (changing it is free); otherwise starts one
// on the nearest tile of the right land to your hut (1 move).
export function gatherResource(db, playerId, res, villagers, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  const kinds = Object.entries(TERRAIN).filter(([, t]) => t.yields === res).map(([k]) => k);
  if (!kinds.length) fail('Nothing on the island gives that.');
  const crew = crewsOf(db, playerId).find((c) => c.res === res);
  if (crew) return gather(db, playerId, crew.x, crew.y, villagers, now);
  if (Number(villagers) === 0) fail('Nobody is gathering that.');
  const near = bestTile(p, kinds, res);
  if (!near) fail(`Your House's lands have no ${TERRAIN[kinds[0]].label.toLowerCase()}.`);
  return gather(db, playerId, near.x, near.y, villagers, now);
}

// New players start with their villagers already at work: two on stone, one on food.
// Free, so nobody begins the game idle or spends their first move finding a quarry.
export function starterCrews(db, playerId, now = Date.now()) {
  const p = getPlayer(db, playerId);
  if (!p.house || crewsOf(db, playerId).length) return p;
  const plan = [['stone', 1], ['timber', 1], ['food', 1]];
  for (const [res, n] of plan) {
    const kinds = Object.entries(TERRAIN).filter(([, t]) => t.yields === res).map(([k]) => k);
    const near = bestTile(p, kinds, res);
    if (near) db.prepare('INSERT OR IGNORE INTO crews (player_id, x, y, villagers) VALUES (?, ?, ?, ?)').run(playerId, near.x, near.y, n);
  }
  // On the island, a little extra timber to begin with: hauling a great stone and mounting a raid both take it.
  if (!p.board_id) db.prepare('UPDATE players SET timber = timber + 10 WHERE id = ?').run(playerId);
  log(db, playerId, 'Your three villagers went straight to work: one in the quarry, one in the forest, one in the fields.', now);
  return getPlayer(db, playerId);
}

function busyVillagers(db, playerId) {
  return db.prepare('SELECT COALESCE(SUM(villagers), 0) AS n FROM crews WHERE player_id = ?').get(playerId).n;
}

// Coming back day after day: the Keeper's favour. Each new game day you visit extends your streak; miss one and it
// starts again. Streak milestones bring a gift from the House stores.
export const STREAK_GIFTS = { 3: { food: 20, timber: 10 }, 7: { stone: 40, timber: 20, ore: 2 }, 14: { stone: 60, food: 40, ore: 4 }, 28: { stone: 100, timber: 60, ore: 8 } };
export function touchStreak(db, playerId, now = Date.now()) {
  const p = getPlayer(db, playerId);
  if (!p || !p.house) return null;
  const today = gameDay(now);
  if (p.streak_day === today) return null;
  const yesterday = previousDay(gameDay(now));
  const streak = p.streak_day === yesterday ? p.streak + 1 : 1;
  db.prepare('UPDATE players SET streak = ?, streak_day = ? WHERE id = ?').run(streak, today, playerId);
  const gift = STREAK_GIFTS[streak];
  if (gift) {
    for (const [res, n] of Object.entries(gift)) db.prepare(`UPDATE players SET ${res} = ${res} + ? WHERE id = ?`).run(n, playerId);
    const text = Object.entries(gift).map(([k, n]) => `${n} ${k === 'ore' ? 'orichalcum' : k}`).join(', ');
    log(db, playerId, `${streak} days in a row. The Keepers send a gift for your steadiness: ${text}.`, now);
  }
  return { streak, gift };
}

// Free: raise the sea wall by one block of heavy stone on the sea side of your settlement.
// It goes up the edge until it stands as high as the next wave, then thickens behind for the big ones.
export const SEAWALL_COST = town.BUILDINGS.seawall.cost.stone;
export function fortify(db, playerId, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  if (p.stone < SEAWALL_COST) fail(`A block of sea wall takes ${SEAWALL_COST} stone. You have ${Math.floor(p.stone)}.`);
  const d = calOf(db, p).dragonView(gameDay(now));
  // Aim for the next wave; with no more disasters before it, for the Great Flood itself.
  const cut = works.waveCut(works.houseStage(db, p.house, boardIdOf(p)));
  const want = Math.max(0, (d.next ? (d.next.kind === 'surge' ? d.next.strength.height : 0) : d.floodHeight) - cut);
  const spot = town.seaWallSpot(cellsOf(db, playerId), d.side, want, Math.max(0, d.floodHeight - cut));
  if (!spot) fail('Your sea wall fills the sea side of your plot. Clear something there to build it differently.');
  return placeBlock(db, playerId, spot.bx, spot.by, 'seawall', now);
}

// Free, and changes nothing: run the next disaster against your settlement as it stands, to watch what it would do.
export function rehearse(db, playerId, now = Date.now(), { flood = false } = {}) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  const cal = calOf(db, p);
  const day = cal.seasonDay(gameDay(now));
  const n = cal.seasonOf(day);
  const k = cal.disastersBy(day) + 1;
  const next = cal.disaster(k);
  const dis = flood || next.day >= cal.floodDay(n) ? cal.floodEvent(n) : next;
  const cells = cellsOf(db, playerId);
  const ev = eventFor(db, p, dis);
  const level = strike.levelOf(cells);
  const res = strike.simulateStrike(level, ev, strikeSeed(playerId, dis.flood ? 1000 + n : dis.k), true);
  return {
    label: dis.label, words: dis.flood ? season.describe('surge', ev) : dis.kind === 'surge' ? season.describe('surge', ev) : dis.words,
    event: ev, level: { cells: level.cells.map(({ id, bx, by, kind }) => ({ id, bx, by, kind })) },
    lost: res.lost, lostKinds: res.lost.map((id) => level.cells[id].kind), flooded: res.flooded, record: res.record, rehearsal: true,
    defence: season.KINDS[ev.kind].defence, inDays: dis.flood ? null : dis.day - day,
  };
}

// A disaster that struck you, to watch again.
export function strikeReplay(db, playerId, id) {
  const row = db.prepare('SELECT * FROM strikes WHERE id = ?').get(Number(id));
  if (!row || row.player_id !== playerId) fail('That isn\'t yours to see.');
  const ev = JSON.parse(row.event), level = JSON.parse(row.level);
  const res = strike.simulateStrike(level, ev, row.seed, true);
  const result = JSON.parse(row.result);
  return {
    label: row.label, words: season.describe(ev.kind, ev), event: ev,
    level: { cells: level.cells.map(({ id: cid, bx, by, kind }) => ({ id: cid, bx, by, kind })) },
    lost: res.lost, lostKinds: res.lost.map((i) => level.cells[i].kind), flooded: res.flooded, record: res.record, result, at: row.at,
    defence: season.KINDS[ev.kind].defence,
  };
}

const andList = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]);

// Move: haul a great stone to your House's megalith. Costs stone and timber (for the sledge and rollers).
export function haul(db, playerId, now = Date.now(), { party = false } = {}) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  const need = party ? works.PARTY_COST : works.HAUL_COST;
  if (party && p.party_day === gameDay(now)) fail('Your work party already went out today. Send another after dawn.');
  for (const [res, n] of Object.entries(need)) {
    if (p[res] < n) fail(`${party ? 'A work party needs' : 'Hauling a great stone takes'} ${andList(Object.entries(need).map(([r, k]) => `${k} ${r}`))}. You have ${andList(Object.keys(need).map((r) => `${Math.floor(p[r])} ${r}`))}.`);
  }
  const before = works.stonesOf(db, p.house, boardIdOf(p));
  if (party) db.prepare('UPDATE players SET party_day = ? WHERE id = ?').run(gameDay(now), playerId);
  else spendMove(db, p, now);
  db.prepare('UPDATE players SET stone = stone - ?, timber = timber - ?, food = food - ?, hauled = hauled + 1 WHERE id = ?')
    .run(need.stone || 0, need.timber || 0, need.food || 0, playerId);
  const after = before + 1;
  const house = HOUSES.find((h) => h.id === p.house);
  log(db, playerId, `${party ? 'Your work party' : 'You'} hauled a great stone to the ${house.name}'s megalith. It now has ${after}.`, now);
  const scale = works.needScale(db, p.house, boardIdOf(p));
  const was = works.stageOf(before, scale), is = works.stageOf(after, scale);
  if (is > was) {
    const st = works.STAGES[is - 1];
    for (const m of db.prepare(`SELECT id FROM players WHERE house = ? AND npc != 1 AND ${SAME_BOARD}`).all(p.house, boardIdOf(p))) {
      log(db, m.id, `The ${house.name} finished ${st.name.toLowerCase()} of its megalith. ${st.gives}`, now);
    }
  }
  return getPlayer(db, playerId);
}

// Free: recruit a villager with food. Each one costs more than the last.
export function recruit(db, playerId, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  if (p.villagers >= town.housing(cellsOf(db, playerId))) fail('No room. Build a home on your plot to house more villagers.');
  const cost = recruitCost(p.villagers);
  const cap = storeCapOf(db, playerId);
  if (p.food < cost && cost > cap) fail(`The next villager needs ${cost} food, but your stores only hold ${cap}. Build a granary in your Settlement: each holds 100 more.`);
  if (p.food < cost) fail(`The next villager needs ${cost} food. You have ${Math.floor(p.food)}.`);
  db.prepare('UPDATE players SET food = food - ?, villagers = villagers + 1 WHERE id = ?').run(cost, playerId);
  log(db, playerId, `A new villager joined you for ${cost} food.`, now);
  return getPlayer(db, playerId);
}

// How long after building something it can be cleared for a full refund.
export const UNDO_MS = 5 * 60 * 1000;

// Free: place or clear a building in your settlement. Buildings cost materials, not moves.
export function placeBlock(db, playerId, bx, by, kind, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  bx = Math.floor(Number(bx)); by = Math.floor(Number(by));
  const cells = cellsOf(db, playerId);
  if (kind === 'clear') {
    const err = town.clearError(cells, bx, by);
    if (err) fail(err);
    const was = cells.find((c) => c.bx === bx && c.by === by);
    const row = db.prepare('SELECT placed_at FROM plot_blocks WHERE player_id = ? AND bx = ? AND by = ?').get(playerId, bx, by);
    db.prepare('DELETE FROM plot_blocks WHERE player_id = ? AND bx = ? AND by = ?').run(playerId, bx, by);
    // Changed your mind? A building cleared soon after it went up gives everything back.
    const fresh = row && row.placed_at && now - row.placed_at < UNDO_MS;
    const back = fresh ? town.BUILDINGS[was.kind]?.cost : town.BUILDINGS[was.kind]?.salvage;
    if (back) for (const [res, n] of Object.entries(back)) db.prepare(`UPDATE players SET ${res} = ${res} + ? WHERE id = ?`).run(n, playerId);
    return getPlayer(db, playerId);
  }
  const err = town.placementError(cells, bx, by, kind);
  if (err) fail(err);
  const b = town.BUILDINGS[kind];
  for (const [res, amt] of Object.entries(b.cost)) {
    if (p[res] < amt) fail(`${b.label} needs ${amt} ${res === 'ore' ? 'orichalcum' : res}.` + (res === 'ore' ? ' Orichalcum comes from the rare seams in the hills (Gather supplies), from reading the day\'s myth, from expeditions and from storming the Priesthood.' : ''));
  }
  for (const [res, amt] of Object.entries(b.cost)) {
    db.prepare(`UPDATE players SET ${res} = ${res} - ? WHERE id = ?`).run(amt, playerId);
  }
  db.prepare('INSERT INTO plot_blocks (player_id, bx, by, kind, placed_at) VALUES (?, ?, ?, ?, ?)').run(playerId, bx, by, kind, now);
  if(kind==='seawall' && civ.state(db,p).tech.includes('craft')) db.prepare('UPDATE plot_blocks SET braced=1 WHERE player_id=? AND bx=? AND by=?').run(playerId,bx,by);
  db.prepare('DELETE FROM fallen WHERE player_id = ? AND bx = ? AND by = ?').run(playerId, bx, by);
  return getPlayer(db, playerId);
}

// ---------- the market ----------
// Once a day: swap 3 of one supply for 1 of another, up to 30 at a time.
export const TRADE_RATE = 3, TRADE_MAX = 30;
const SUPPLIES = ['food', 'stone', 'timber'];
export function trade(db, playerId, give, get, amount, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  if (!SUPPLIES.includes(give) || !SUPPLIES.includes(get) || give === get) fail('Swap food, stone or timber for one of the other two.');
  const n = Math.floor(Number(amount));
  if (!(n >= 1) || n > TRADE_MAX) fail(`The market swaps between 1 and ${TRADE_MAX} at a time.`);
  if (p.trade_day === gameDay(now)) fail('The market has already traded with you today. Come back after dawn.');
  if (p[give] < n * TRADE_RATE) fail(`${n} ${get} costs ${n * TRADE_RATE} ${give}. You have ${Math.floor(p[give])}.`);
  db.prepare(`UPDATE players SET ${give} = ${give} - ?, ${get} = ${get} + ?, trade_day = ? WHERE id = ?`).run(n * TRADE_RATE, n, gameDay(now), playerId);
  log(db, playerId, `At the market you swapped ${n * TRADE_RATE} ${give} for ${n} ${get}.`, now);
  return getPlayer(db, playerId);
}

// ---------- bracing ----------
// Orichalcum clamps: 1 orichalcum braces a wall block so an earthquake cannot bring it down. Only the blocks a
// quake could topple need it (see settlement.firmCells); the lowest are braced first, as far as the orichalcum goes.
export const BRACE_ORE = 1;
export function brace(db, playerId, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  let ore = Math.floor(p.ore), done = 0;
  for (;;) {
    const loose = town.looseWalls(cellsOf(db, playerId));
    // Brace the lowest loose block that stands on something firm.
    const firm = town.firmCells(cellsOf(db, playerId)), cells = cellsOf(db, playerId);
    const next = loose.find((c) => c.by === 0 || firm.has(cells.findIndex((x) => x.bx === c.bx && x.by === c.by - 1)));
    if (!next) { if (!done) fail(loose.length ? 'Those blocks stand on something loose. Brace or widen what is under them first.' : 'Every wall block you have already stands firm in a quake.'); break; }
    if (ore < BRACE_ORE) { if (!done) fail(`Bracing a wall block takes ${BRACE_ORE} orichalcum. You have ${ore}. It comes from the seams in the hills, the day's myth, expeditions and storming the Priesthood.`); break; }
    db.prepare('UPDATE plot_blocks SET braced = 1 WHERE player_id = ? AND bx = ? AND by = ?').run(playerId, next.bx, next.by);
    ore -= BRACE_ORE; done++;
  }
  db.prepare('UPDATE players SET ore = ore - ? WHERE id = ?').run(done * BRACE_ORE, playerId);
  const left = town.looseWalls(cellsOf(db, playerId)).length;
  log(db, playerId, `You braced ${done} wall ${done === 1 ? 'block' : 'blocks'} with orichalcum clamps. No earthquake will bring ${done === 1 ? 'it' : 'them'} down.${left ? ` ${left} more could still topple.` : ''}`, now);
  return { braced: done, left };
}

// ---------- repairs ----------
// What a disaster or a raid knocks down can be put back for timber, a few days after it fell, instead of
// paying for it again in full.
export const REPAIR_TIMBER = 3, REPAIR_DAYS = 3;
export function rememberFallen(db, playerId, c, now) {
  const b = town.BUILDINGS[c.kind];
  if (!b || b.fixed || b.ruin) return;
  db.prepare('INSERT OR REPLACE INTO fallen (player_id, bx, by, kind, braced, at) VALUES (?, ?, ?, ?, ?, ?)').run(playerId, c.bx, c.by, c.kind, c.braced ? 1 : 0, now);
}
// Take away anything left hanging with nothing under it (remembering it, if asked, as fallen).
export function dropFloating(db, playerId, now = null) {
  for (;;) {
    const rows = db.prepare(`SELECT bx, by, kind, braced FROM plot_blocks WHERE player_id = ? AND by > 0 AND kind != 'banner' AND NOT EXISTS (
      SELECT 1 FROM plot_blocks u WHERE u.player_id = plot_blocks.player_id AND u.bx = plot_blocks.bx AND u.by = plot_blocks.by - 1)`).all(playerId);
    if (!rows.length) return;
    for (const c of rows) {
      db.prepare('DELETE FROM plot_blocks WHERE player_id = ? AND bx = ? AND by = ?').run(playerId, c.bx, c.by);
      if (now != null) rememberFallen(db, playerId, c, now);
    }
  }
}
export function fallenOf(db, playerId) {
  return db.prepare('SELECT bx, by, kind FROM fallen WHERE player_id = ? ORDER BY by, bx').all(playerId);
}
export function repair(db, playerId, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  db.prepare('DELETE FROM fallen WHERE player_id = ? AND at < ?').run(playerId, now - REPAIR_DAYS * 86400000);
  const list = db.prepare('SELECT bx, by, kind, braced FROM fallen WHERE player_id = ? ORDER BY by, bx').all(playerId);
  if (!list.length) fail('Nothing is waiting to be repaired.');
  let timber = Math.floor(p.timber), done = 0;
  for (const c of list) {
    if (timber < REPAIR_TIMBER) break;
    const cells = cellsOf(db, playerId);
    if (cells.some((x) => x.bx === c.bx && x.by === c.by)) { db.prepare('DELETE FROM fallen WHERE player_id = ? AND bx = ? AND by = ?').run(playerId, c.bx, c.by); continue; }
    if (c.by > 0 && !cells.some((x) => x.bx === c.bx && x.by === c.by - 1)) continue; // nothing to stand on yet
    db.prepare('INSERT INTO plot_blocks (player_id, bx, by, kind, placed_at, braced) VALUES (?, ?, ?, ?, 0, ?)').run(playerId, c.bx, c.by, c.kind, c.braced);
    db.prepare('DELETE FROM fallen WHERE player_id = ? AND bx = ? AND by = ?').run(playerId, c.bx, c.by);
    timber -= REPAIR_TIMBER; done++;
  }
  if (!done) fail(Math.floor(p.timber) < REPAIR_TIMBER ? `Putting a fallen building back takes ${REPAIR_TIMBER} timber. You have ${Math.floor(p.timber)}.` : 'Nothing can be put back yet: what it stood on is gone too.');
  db.prepare('UPDATE players SET timber = timber - ? WHERE id = ?').run(done * REPAIR_TIMBER, playerId);
  const left = db.prepare('SELECT COUNT(*) AS n FROM fallen WHERE player_id = ?').get(playerId).n;
  log(db, playerId, `Your villagers put ${done} fallen ${done === 1 ? 'building' : 'buildings'} back up for ${done * REPAIR_TIMBER} timber.${left ? ` ${left} more ${left === 1 ? 'waits' : 'wait'} for timber.` : ''}`, now);
  return { repaired: done, left };
}

// Everything the client needs about one player.
export function playerView(db, playerId, now = Date.now(), opts = {}) {
  const p = settle(db, playerId, now);
  const crews = crewsOf(db, playerId);
  const income = Object.fromEntries(Object.entries(incomeOf(db, playerId)).map(([k, v]) => [k, Math.round(v * 1000) / 1000]));
  const blocks = cellsOf(db, playerId);
  const cal = calOf(db, p);
  const seaWall = town.seaWallOf(blocks, cal.seaSide(cal.seasonOf(cal.seasonDay(gameDay(now)))));
  const since = opts.since ?? (p.last_seen || 0);
  const report = db.prepare('SELECT at, text FROM events WHERE player_id = ? AND at > ? ORDER BY at DESC LIMIT 20')
    .all(playerId, since);
  const readings = db.prepare('SELECT COUNT(*) n FROM myth_days WHERE player_id=? AND solved=1').get(playerId).n;
  const sight = readings >= 3 || (!!p.board_id && p.house === 'mneseus');
  const charted=civ.state(db,p).tech.includes('stars');
  const omens = charted || blocks.some((b) => b.kind === 'observatory') || works.seesOmens(works.houseStage(db, p.house, boardIdOf(p)));
  const round = (n) => Math.floor(n);
  return {
    id: p.id, name: p.name, house: p.house, plot: p.plot_x == null ? null : { x: p.plot_x, y: p.plot_y },
    resources: { food: round(p.food), stone: round(p.stone), timber: round(p.timber), ore: round(p.ore) },
    wallPlan: p.house ? wallPlan(blocks,cal.dragonView(gameDay(now)),works.waveCut(works.houseStage(db,p.house,boardIdOf(p)))) : null,
    villagers: p.villagers, fortify: seaWall.height, seaWall,
    movesLeft: movesLeft(p, now), movesPerDay: MOVES_PER_DAY, movesMax: MOVES_MAX,
    nextRecruitCost: recruitCost(p.villagers),
    housing: town.housing(blocks), gatherBonus: town.gatherBonus(blocks), peaceful: !!p.peaceful,
    readings, dragon: cal.dragonView(gameDay(now), omens || sight),
    forecast: expeditions.forecast(db, playerId, cal.ahead(gameDay(now)), omens, readings, sight, !!p.board_id && p.house === 'mneseus',charted),
    work: p.house ? works.view(db, p.house, boardIdOf(p)) : null,
    waveCut: works.waveCut(works.houseStage(db, p.house, boardIdOf(p))), seawallCost: SEAWALL_COST, boardId: p.board_id || null,
    hauled: p.hauled, haulCost: works.HAUL_COST, storeCap: storeCapOf(db, playerId),
    partyCost: works.PARTY_COST, partyReady: p.party_day !== gameDay(now),
    streak: p.streak_day === gameDay(now) || p.streak_day === previousDay(gameDay(now)) ? p.streak : 0,
    nextGift: Object.keys(STREAK_GIFTS).map(Number).find((d) => d > (p.streak || 0)) || null,
    crews, idle: p.villagers - crews.reduce((a, c) => a + c.villagers, 0), income, blocks, report,
    eats: eatsPerHour(p), hungry: !!p.hungry && (income.food || 0) < eatsPerHour(p),
    tradeReady: p.trade_day !== gameDay(now), tradeRate: TRADE_RATE, tradeMax: TRADE_MAX,
    fallen: fallenOf(db, playerId), repairCost: REPAIR_TIMBER, looseWalls: town.looseWalls(blocks).length, braceCost: BRACE_ORE,
  };
}

// The shared map plus where everyone's plots and work crews are.
export function worldView(db, now = Date.now(), boardId = 0) {
  const plots = db.prepare(`SELECT id, name, house, npc, bot, hauled, plot_x AS x, plot_y AS y FROM players WHERE plot_x IS NOT NULL AND ${SAME_BOARD}`).all(boardId);
  // Derive the distant silhouette and exact layout from the same ordered rows.
  const look = new Map();
  const ranks=new Map(db.prepare("SELECT pid,json_extract(data,'$.stage') stage FROM civilizations WHERE board=?").all(boardId).map(r=>[r.pid,r.stage]));
  // And the settlement itself, block by block, so the map can draw it as it really stands: three characters a block
  // (column and row in base 36, then a letter for the kind).
  const code = { wall_timber: 't', wall_stone: 's', seawall: 'S', home: 'h', granary: 'g', workshop: 'w', tower: 'T', temple: 'p',
    observatory: 'o', shelter: 'H', vault: 'v', ruin: 'r', banner: 'b' };
  const blocks = new Map();
  for (const b of db.prepare(`SELECT b.player_id AS id, b.bx, b.by, b.kind FROM plot_blocks b JOIN players p ON p.id = b.player_id
                               WHERE COALESCE(p.board_id, 0) = ? ORDER BY b.player_id, b.bx, b.by`).all(boardId)) {
    const l = look.get(b.id) || { homes: 0, walls: 0, tower: 0, temple: 0, shelter: 0, ruins: 0, size: 0, granary: 0, workshop: 0 };
    if (b.kind === 'granary') l.granary++;
    if (b.kind === 'workshop') l.workshop++;
    if (b.kind === 'home' || b.kind === 'granary' || b.kind === 'workshop') l.homes++;
    else if (b.kind === 'wall_stone' || b.kind === 'wall_timber') l.walls++;
    else if (b.kind === 'tower') l.tower++;
    else if (b.kind === 'temple' || b.kind === 'observatory') l.temple++;
    else if (b.kind === 'shelter' || b.kind === 'vault') l.shelter++;
    else if (b.kind === 'ruin') l.ruins++;
    if (b.kind !== 'banner') l.size++;
    look.set(b.id, l);
    blocks.set(b.id, (blocks.get(b.id) || '') + b.bx.toString(36) + b.by.toString(36) + (code[b.kind] || 'r'));
  }
  for (const p of plots) {
    p.look = look.get(p.id) || null;
    p.blocks = blocks.get(p.id) || '';
    p.stage = Math.max(ranks.get(p.id) || 1, p.look ? civ.stageFromCounts(p.look.size - p.look.ruins, p.look.temple > 0, p.hauled) : 1);
    delete p.hauled;
  }
  // The most recent disaster, for a day after it strikes: the map shows its marks on the Houses it hit.
  const cal = season.boardCalendar(boardId ? db.prepare('SELECT * FROM boards WHERE id = ?').get(boardId) : null);
  const today = cal.seasonDay(gameDay(now));
  const k = cal.disastersBy(today);
  const last = k ? cal.disaster(k) : null;
  const aftermath = last && today - last.day <= 1 ? { kind: last.kind, label: last.label, houses: last.houses, daysAgo: today - last.day } : null;
  const crews = db.prepare(`SELECT o.x, o.y, SUM(o.villagers) AS villagers FROM crews o JOIN players p ON p.id = o.player_id
                            WHERE COALESCE(p.board_id, 0) = ? GROUP BY o.x, o.y HAVING SUM(o.villagers) > 0`).all(boardId);
  return {
    size: SIZE,
    houses: HOUSES, shores,
    terrain: TERRAIN,
    tiles: island.map((t) => t.terrain), rivers, riverBonus: RIVER_FOOD_BONUS,
    plots, crews, works: works.allViews(db, boardId), expeditions: expeditions.allSites(),
    buildings: town.BUILDINGS, plotW: town.PLOT_W, plotH: town.PLOT_H, aftermath,
  };
}

// The people of a House, for the roster: name, stones hauled, and roughly when they were last here (never exact times).
export function houseRoster(db, house, now = Date.now(), boardId = 0) {
  if (!house) return [];
  const rows = db.prepare(`SELECT id, name, hauled, last_seen, bot, bot_level FROM players WHERE house = ? AND npc = 0 AND ${SAME_BOARD} ORDER BY hauled DESC, name`).all(house, boardId);
  const ago = (t) => {
    if (!t) return 'not yet';
    const h = (now - t) / 3600000;
    return h < 1 ? 'within the hour' : h < 24 ? 'today' : h < 48 ? 'yesterday' : h < 24 * 7 ? 'this week' : 'a while ago';
  };
  return rows.map((r) => ({ id: r.id, name: r.name, hauled: r.hauled || 0, seen: r.bot ? `computer-run, ${['easy', 'steady', 'strong'][r.bot_level ?? 1]}` : ago(r.last_seen), bot: !!r.bot }));
}

// Two immutable scenarios. No player or world is created by the prologue.
const previews = new Map();
// The normal plan may stop at a forecast of just one block. The practice target
// stays two high on either coast. The wall-plan route wraps this in a transaction.
export function buildPracticeWall(db,pid,count,now) {
  const p=settle(db,pid,now);
  const side=calOf(db,p).dragonView(gameDay(now)).side;
  const {height}=town.seaWallOf(cellsOf(db,pid),side);
  if (!p.house || count!==2-height || count<1 || p.stone<count*SEAWALL_COST) {
    fail('Your wall or stone supply changed. Check your settlement.');
  }
  for(let by=height; by<2; by++) placeBlock(db,pid,town.seaColumn(side),by,'seawall',now);
}

// A two-block teaching wave uses the real terrain orientation and the current buildings.
export function shoreTrial(db, pid, now) {
  const p = getPlayer(db, pid);
  const event = {kind:'surge', side:calOf(db,p).dragonView(gameDay(now)).side, height:2};
  const level = strike.levelOf(cellsOf(db,pid));
  const {lost,record,flooded} = strike.simulateStrike(level,event,42,true);
  return {event,level:{cells:level.cells},lost,record,flooded,rehearsal:true,lesson:true,
    words:'a wave 2 blocks high',label:'Practice tide',lostKinds:lost.map(id=>level.cells[id].kind),
    defence:'Build a continuous wall on the sea edge. Higher waves may also need a thicker wall.'};
}
export function firstDawn(wall) {
  if (!previews.has(wall)) {
    const cells = ['home','granary','home','tower','banner'].map((kind,i)=>({kind,bx:i+4,by:0}));
    if (wall) for (let by=0;by<3;by++) cells.push({kind:'seawall',bx:0,by});
    else for (let by=0;by<3;by++) cells.push({kind:'tower',bx:10,by});
    const event = {kind:'surge',side:'left',height:3,flood:true};
    const level = strike.levelOf(cells);
    const {lost,record,flooded} = strike.simulateStrike(level,event,42,true);
    previews.set(wall, {event,level,lost,record,flooded,demo:true,words:'a wave 3 blocks high',
      label:'First Dawn',lostKinds:lost.map(i=>cells[i].kind),defence:'A wall at the sea edge stops the wave if it is high and thick enough.'});
  }
  return previews.get(wall);
}

// Forecast the next useful course without silently building on top of homes.
export function wallPlan(cells,dragon,cut) {
  const sw=town.seaWallOf(cells,dragon.side);
  const next=dragon.next?.kind==='surge' ? Math.max(1,dragon.next.strength.height-cut) : 0;
  const urgent=next>0 && !town.wallHolds(sw,next);
  const height=urgent ? next : Math.max(1,dragon.floodHeight-cut), width=town.thickFor(height);
  const spots=[];
  let missing=0;
  for(let col=0;col<width;col++){
    const bx=town.seaColumn(dragon.side,col);
    missing+=Math.max(0,height-sw.cols[col]);
    for(let by=sw.cols[col];by<height;by++){
      if(cells.some(c=>c.bx===bx&&c.by===by)) break;
      spots.push({bx,by});
    }
  }
  return {target:urgent?'Next wave':'Great Flood',height,width,missing,spots,blocked:spots.length<missing};
}

// The HTTP handler wraps the entire purchase in one transaction.
export function buildWallPlan(db,pid,count,now) {
  const p=settle(db,pid,now);
  if(!p.house || !Number.isInteger(count) || count<1 || count>6) fail('Choose one to six wall blocks.');
  const plan=wallPlan(cellsOf(db,pid),calOf(db,p).dragonView(gameDay(now)),works.waveCut(works.houseStage(db,p.house,boardIdOf(p))));
  if(plan.spots.length<count || p.stone<count*SEAWALL_COST) fail('Your settlement changed. Check the wall plan again.');
  for(const {bx,by} of plan.spots.slice(0,count)) placeBlock(db,pid,bx,by,'seawall',now);
}

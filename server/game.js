// Game rules: moves, villagers, gathering and your settlement.
import { HOUSES, TERRAIN, SIZE, generateIsland, tileAt, rng } from './world.js';
import * as season from './season.js';
import * as works from './works.js';
import * as expeditions from './expeditions.js';
import * as town from './settlement.js';

export const MOVES_PER_DAY = 3;
export const RESET_HOUR = 6; // 6 AM Mountain time, the same moment for everyone
export const RESET_TZ = 'America/Edmonton';
export const START_VILLAGERS = 3;
export const YIELD_PER_VILLAGER_HOUR = 1;

export function cellsOf(db, playerId) {
  return db.prepare('SELECT bx, by, kind FROM plot_blocks WHERE player_id = ?').all(playerId);
}

export const island = generateIsland();

const HOUR = 3600 * 1000;


// The game day a moment belongs to. A new day starts at 6 AM Mountain time.
export function gameDay(now = Date.now()) {
  const shifted = new Date(now - RESET_HOUR * HOUR);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: RESET_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(shifted);
}

// Food cost of the next villager: each one costs more than the last (soft cap).
export function recruitCost(villagers) {
  return Math.round(10 * Math.pow(1.5, Math.max(0, villagers - START_VILLAGERS)));
}

export function movesLeft(p, now = Date.now()) {
  return p.moves_day === gameDay(now) ? MOVES_PER_DAY - p.moves_used : MOVES_PER_DAY;
}

class GameError extends Error {}
export { GameError };

function fail(msg) { throw new GameError(msg); }

export function getPlayer(db, id) {
  return db.prepare('SELECT * FROM players WHERE id = ?').get(id);
}

function log(db, playerId, text, now) {
  db.prepare('INSERT INTO events (player_id, at, text) VALUES (?, ?, ?)').run(playerId, now, text);
}

// Spend one of today's moves, or refuse if none are left.
function spendMove(db, p, now) {
  const today = gameDay(now);
  const used = p.moves_day === today ? p.moves_used : 0;
  if (used >= MOVES_PER_DAY) fail('No moves left today. They come back at 6 AM Mountain time.');
  db.prepare('UPDATE players SET moves_day = ?, moves_used = ? WHERE id = ?').run(today, used + 1, p.id);
}

// Add up what a player's villagers gathered since we last checked.
// Work is worked out when needed instead of on a timer, so it costs nothing while idle.
// A player's crews, each with what it gathers.
export function crewsOf(db, playerId) {
  return db.prepare('SELECT x, y, villagers FROM crews WHERE player_id = ? ORDER BY rowid').all(playerId).map((c) => {
    const tile = tileAt(island, c.x, c.y);
    return { ...c, res: tile ? TERRAIN[tile.terrain].yields : null, label: tile ? TERRAIN[tile.terrain].label : '' };
  });
}

// What a player's crews bring in per hour, by resource, with the workshop bonus.
export function incomeOf(db, playerId) {
  const house = db.prepare('SELECT house FROM players WHERE id = ?').get(playerId)?.house;
  const bonus = 1 + town.gatherBonus(cellsOf(db, playerId)) + works.gatherBonus(works.houseStage(db, house));
  const out = {};
  for (const c of crewsOf(db, playerId)) {
    if (c.res) out[c.res] = (out[c.res] || 0) + c.villagers * YIELD_PER_VILLAGER_HOUR * bonus;
  }
  return out;
}

export function settle(db, playerId, now = Date.now()) {
  const p = getPlayer(db, playerId);
  if (!p) return null;
  const hours = Math.max(0, (now - p.settled_at) / HOUR);
  if (hours > 0) {
    for (const [res, perHour] of Object.entries(incomeOf(db, playerId))) {
      db.prepare(`UPDATE players SET ${res} = ${res} + ? WHERE id = ?`).run(perHour * hours, playerId);
    }
  }
  db.prepare('UPDATE players SET settled_at = ? WHERE id = ?').run(now, playerId);
  catchUpDisasters(db, playerId, now);
  return getPlayer(db, playerId);
}

// Apply any weekly disasters that struck since this player last looked.
function catchUpDisasters(db, playerId, now) {
  const p = getPlayer(db, playerId);
  if (!p.house || p.npc) return;
  const due = season.disastersBy(season.seasonDay(gameDay(now)));
  if (p.disasters_seen >= due) return;
  for (let k = p.disasters_seen + 1; k <= due; k++) {
    const dis = season.disaster(k);
    const where = dis.houses.map((h) => HOUSES.find((x) => x.id === h).name).join(' and ');
    if (!dis.houses.includes(p.house)) {
      log(db, playerId, `${dis.label} struck the lands of the ${where}. Your House was spared this time.`, now);
      continue;
    }
    const cur = getPlayer(db, playerId);
    const walls = cur.fortify + works.extraWalls(works.houseStage(db, cur.house));
    const hit = season.damage(dis, walls, cellsOf(db, playerId), cur, rng(playerId * 31 + k));
    if (hit.spared) {
      log(db, playerId, `${dis.label} struck the lands of the ${where}. Your ${walls} walls held. Nothing was lost.`, now);
      continue;
    }
    for (const c of hit.buildings) {
      db.prepare('DELETE FROM plot_blocks WHERE player_id = ? AND bx = ? AND by = ?').run(playerId, c.bx, c.by);
    }
    for (const [res, n] of Object.entries(hit.lost)) {
      db.prepare(`UPDATE players SET ${res} = MAX(0, ${res} - ?) WHERE id = ?`).run(n, playerId);
    }
    const names = hit.buildings.map((c) => town.BUILDINGS[c.kind].label.toLowerCase());
    const res = Object.entries(hit.lost).filter(([, n]) => n > 0).map(([k2, n]) => `${n} ${k2 === 'ore' ? 'orichalcum' : k2}`);
    const lostText = [names.length ? `${names.length === 1 ? 'a' : names.length} ${names.length === 1 ? names[0] : 'buildings (' + names.join(', ') + ')'}` : '', ...res].filter(Boolean).join(' and ');
    log(db, playerId, `${dis.label} ${season.KINDS[dis.kind].verb} the lands of the ${where}. You had ${walls} of the ${dis.wallsNeeded} walls needed, and lost ${lostText || 'little'}.`, now);
  }
  db.prepare('UPDATE players SET disasters_seen = ? WHERE id = ?').run(due, playerId);
}

function findPlot(db, house) {
  const taken = new Set(
    db.prepare('SELECT plot_x, plot_y FROM players WHERE plot_x IS NOT NULL').all()
      .map((r) => `${r.plot_x},${r.plot_y}`),
  );
  // Prefer meadow and beach, closest to the House's own corner of the island.
  const candidates = island
    .filter((t) => t.region === house && (t.terrain === 'grass' || t.terrain === 'sand') && !works.isSite(t.x, t.y) && !expeditions.isSite(t.x, t.y))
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
  const plot = findPlot(db, house);
  if (!plot) fail('That House has no free land left. Try another.');
  db.prepare('UPDATE players SET name = ?, house = ?, plot_x = ?, plot_y = ?, settled_at = ?, disasters_seen = ? WHERE id = ?')
    .run(clean, house, plot.x, plot.y, now, season.disastersBy(season.seasonDay(gameDay(now))), playerId);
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
    if (!here) fail('Nobody is working there.');
    db.prepare('DELETE FROM crews WHERE player_id = ? AND x = ? AND y = ?').run(playerId, x, y);
    log(db, playerId, `You called your crew home from the ${TERRAIN[tile.terrain].label.toLowerCase()} at ${x},${y}.`, now);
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
  const near = island
    .filter((t) => t.region === p.house && kinds.includes(t.terrain))
    .sort((a, b) => Math.hypot(a.x - p.plot_x, a.y - p.plot_y) - Math.hypot(b.x - p.plot_x, b.y - p.plot_y))[0];
  if (!near) fail(`Your House's lands have no ${TERRAIN[kinds[0]].label.toLowerCase()}.`);
  return gather(db, playerId, near.x, near.y, villagers, now);
}

// New players start with their villagers already at work: two on stone, one on food.
// Free, so nobody begins the game idle or spends their first move finding a quarry.
export function starterCrews(db, playerId, now = Date.now()) {
  const p = getPlayer(db, playerId);
  if (!p.house || crewsOf(db, playerId).length) return p;
  const plan = [['stone', 2], ['food', 1]];
  for (const [res, n] of plan) {
    const kinds = Object.entries(TERRAIN).filter(([, t]) => t.yields === res).map(([k]) => k);
    const near = island.filter((t) => t.region === p.house && kinds.includes(t.terrain))
      .sort((a, b) => Math.hypot(a.x - p.plot_x, a.y - p.plot_y) - Math.hypot(b.x - p.plot_x, b.y - p.plot_y))[0];
    if (near) db.prepare('INSERT OR IGNORE INTO crews (player_id, x, y, villagers) VALUES (?, ?, ?, ?)').run(playerId, near.x, near.y, n);
  }
  log(db, playerId, 'Your three villagers went straight to work: two in the quarry, one in the fields.', now);
  return getPlayer(db, playerId);
}

function busyVillagers(db, playerId) {
  return db.prepare('SELECT COALESCE(SUM(villagers), 0) AS n FROM crews WHERE player_id = ?').get(playerId).n;
}

// Move: strengthen your shelter and sea wall against the coming disasters.
export function fortify(db, playerId, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  if (p.stone < 3) fail('Fortifying takes 3 stone.');
  spendMove(db, p, now);
  db.prepare('UPDATE players SET stone = stone - 3, fortify = fortify + 1 WHERE id = ?').run(playerId);
  log(db, playerId, 'You strengthened your sea wall.', now);
  return getPlayer(db, playerId);
}

// Move: haul a great stone to your House's megalith. Costs stone and timber (for the sledge and rollers).
export function haul(db, playerId, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  const need = works.HAUL_COST;
  for (const [res, n] of Object.entries(need)) {
    if (p[res] < n) fail(`Hauling a great stone takes ${need.stone} stone and ${need.timber} timber. You have ${Math.floor(p.stone)} stone and ${Math.floor(p.timber)} timber.`);
  }
  const before = works.stonesOf(db, p.house);
  spendMove(db, p, now);
  db.prepare('UPDATE players SET stone = stone - ?, timber = timber - ?, hauled = hauled + 1 WHERE id = ?').run(need.stone, need.timber, playerId);
  const after = before + 1;
  const house = HOUSES.find((h) => h.id === p.house);
  log(db, playerId, `You hauled a great stone to the ${house.name}'s megalith. It now has ${after}.`, now);
  const was = works.stageOf(before), is = works.stageOf(after);
  if (is > was) {
    const st = works.STAGES[is - 1];
    for (const m of db.prepare('SELECT id FROM players WHERE house = ? AND npc = 0').all(p.house)) {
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
  if (p.food < cost) fail(`The next villager needs ${cost} food. You have ${Math.floor(p.food)}.`);
  db.prepare('UPDATE players SET food = food - ?, villagers = villagers + 1 WHERE id = ?').run(cost, playerId);
  log(db, playerId, `A new villager joined you for ${cost} food.`, now);
  return getPlayer(db, playerId);
}

// Free: place or clear a building in your settlement. Buildings cost materials, not moves.
export function placeBlock(db, playerId, bx, by, kind, now = Date.now()) {
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  bx = Math.floor(Number(bx)); by = Math.floor(Number(by));
  const cells = cellsOf(db, playerId);
  if (kind === 'clear') {
    const err = town.clearError(cells, bx, by);
    if (err) fail(err);
    db.prepare('DELETE FROM plot_blocks WHERE player_id = ? AND bx = ? AND by = ?').run(playerId, bx, by);
    return getPlayer(db, playerId);
  }
  const err = town.placementError(cells, bx, by, kind);
  if (err) fail(err);
  const b = town.BUILDINGS[kind];
  for (const [res, amt] of Object.entries(b.cost)) {
    if (p[res] < amt) fail(`${b.label} needs ${amt} ${res === 'ore' ? 'orichalcum' : res}.`);
  }
  for (const [res, amt] of Object.entries(b.cost)) {
    db.prepare(`UPDATE players SET ${res} = ${res} - ? WHERE id = ?`).run(amt, playerId);
  }
  db.prepare('INSERT INTO plot_blocks (player_id, bx, by, kind) VALUES (?, ?, ?, ?)').run(playerId, bx, by, kind);
  return getPlayer(db, playerId);
}

// Everything the client needs about one player.
export function playerView(db, playerId, now = Date.now()) {
  const p = settle(db, playerId, now);
  const crews = crewsOf(db, playerId);
  const income = Object.fromEntries(Object.entries(incomeOf(db, playerId)).map(([k, v]) => [k, Math.round(v * 10) / 10]));
  const blocks = cellsOf(db, playerId);
  const since = p.last_seen || 0;
  const report = db.prepare('SELECT at, text FROM events WHERE player_id = ? AND at > ? ORDER BY at DESC LIMIT 20')
    .all(playerId, since);
  const round = (n) => Math.floor(n);
  return {
    id: p.id, name: p.name, house: p.house, plot: p.plot_x == null ? null : { x: p.plot_x, y: p.plot_y },
    resources: { food: round(p.food), stone: round(p.stone), timber: round(p.timber), ore: round(p.ore) },
    villagers: p.villagers, fortify: p.fortify,
    movesLeft: movesLeft(p, now), movesPerDay: MOVES_PER_DAY,
    nextRecruitCost: recruitCost(p.villagers),
    housing: town.housing(blocks), gatherBonus: town.gatherBonus(blocks), peaceful: !!p.peaceful,
    dragon: season.dragonView(gameDay(now), blocks.some((b) => b.kind === 'observatory') || works.seesOmens(works.houseStage(db, p.house))),
    work: p.house ? works.view(db, p.house) : null,
    wallsBonus: works.extraWalls(works.houseStage(db, p.house)),
    hauled: p.hauled, haulCost: works.HAUL_COST,
    crews, idle: p.villagers - crews.reduce((a, c) => a + c.villagers, 0), income, blocks, report,
  };
}

// The shared map plus where everyone's plots and work crews are.
export function worldView(db) {
  const plots = db.prepare(`SELECT id, name, house, npc, plot_x AS x, plot_y AS y FROM players WHERE plot_x IS NOT NULL`).all();
  const crews = db.prepare(`SELECT o.x, o.y, SUM(o.villagers) AS villagers FROM crews o GROUP BY o.x, o.y`).all();
  return {
    size: SIZE,
    houses: HOUSES,
    terrain: TERRAIN,
    tiles: island.map((t) => t.terrain),
    plots, crews, works: works.allViews(db), expeditions: expeditions.allSites(),
    buildings: town.BUILDINGS, plotW: town.PLOT_W, plotH: town.PLOT_H,
  };
}

// Boards: games of Megalith that players join and play out, from the first dawn to the Great Flood.
// A board is the same island and the same rules, with a handful of players, its own Priesthood, and its own clock:
// a live board's day lasts 75 real seconds, so a game takes about 35 minutes; a slow board's day is a real day.
// Empty seats are taken by computer-run players. When the Flood comes the board ends, players are ranked by how
// their settlements came through, and ratings move.
import { randomBytes } from 'node:crypto';
import { HOUSES, rng } from './world.js';
import * as game from './game.js';
import * as priesthood from './priesthood.js';
import {enableWatch} from './civilization.js';
import * as bots from './bots.js';
import { BOARD_START, boardCalendar } from './season.js';
import * as season from './season.js';
import * as tut from './tutorial.js';

const DAY = 86400000;
// The first dawn of every board, on its own clock: the moment BOARD_START's game day begins (6 AM Mountain time,
// exactly aligned with move and myth resets).
export const EPOCH = (() => {
  let t = Date.parse(`${BOARD_START}T00:00:00Z`);
  while (game.gameDay(t) !== BOARD_START) t += 60000;
  return t;
})();

export const KINDS = {
  quick: { label: 'Quick Adventure', daySecs: 36, days: 28, every: 3, seats: 8, about: '28 days in 16 minutes 48 seconds.' },
  live: { label: 'Live game', daySecs: Number(process.env.LIVE_DAY_SECS || 75), days: 28, every: 3, seats: 8, about: 'About 35 minutes. A day passes every 75 seconds.' },
  slow: { label: 'Civilization', daySecs: 86400, days: 28, every: 3, seats: 8, about: 'Four weeks. Each day lasts 24 hours from the start of the game.' },
};
// How long a live board waits for players before computer-run players fill the empty seats.
export const LIVE_WAIT_MS = 90 * 1000;
export const SLOW_WAIT_MS = 24 * 3600 * 1000;

function waitTime(db,b) {
  if (b.day_secs>=3600) return SLOW_WAIT_MS;
  if (db.prepare('SELECT 1 FROM rooms WHERE board=?').get(b.id)) return 300000;
  return b.kind==='quick' ? 30000 : LIVE_WAIT_MS;
}

const fail = (m) => { throw new game.GameError(m); };
export const get = (db, id) => (id ? db.prepare('SELECT * FROM boards WHERE id = ?').get(Number(id)) : null);
const seatsPerHouse = (b) => Math.max(1, Math.floor(b.seats / HOUSES.length));
const people = (db, boardId) => db.prepare('SELECT * FROM players WHERE board_id = ? AND npc = 0').all(boardId);

// ---------- the clock ----------
// The moment a board's day ends with the Flood: dawn after its last day.
export const floodAt = (b) => EPOCH + b.days * DAY;
// A board's own time, for a real moment. Before it starts its clock stands at the first dawn; after the Flood it stops.
export function virtualNow(b, real = Date.now()) {
  if (!b) return real;
  if (!b.starts_at) return EPOCH;
  const v = EPOCH + (real - b.starts_at) * (86400 / b.day_secs);
  return Math.min(v, floodAt(b) + 60000);
}
// The time to use for a player: their board's clock, or the real clock on the island everyone shared.
export function nowFor(db, p, real = Date.now()) {
  return p && p.board_id ? virtualNow(get(db, p.board_id), real) : real;
}
// How long, in real milliseconds, until the board's next dawn.
export function nextDawnIn(b, real = Date.now()) {
  if (!b || !b.starts_at) return null;
  const length = b.day_secs * 1000;
  const elapsed = Math.floor((real - b.starts_at) / length);
  if (elapsed >= b.days || b.status === 'done') return null;
  return b.starts_at + (elapsed + 1) * length - real;
}

// One deadline for both the HUD and daily plan. Use the day actually
// settled, so a response crossing dawn cannot silently skip a refresh.
export function dayClock(b, view, now, serverNow = Date.now()) {
  if (!view.house || (b && b.status !== 'live')) return null;
  const day = b ? Math.min(b.days, boardCalendar(b).seasonDay(game.gameDay(now))) : view.dragon.day;
  const days = b?.days ?? view.dragon.days;
  const nextAt = b ? b.starts_at + day * b.day_secs * 1000 : game.islandDawn(now);
  const final = !!b && day === days;
  return {
    day, days, serverNow, nextAt, final,
    floodAt: b ? b.starts_at + days*b.day_secs*1000 : game.islandDawn(now,view.dragon.floodIn),
    saved: Math.max(0, view.movesLeft - view.movesPerDay),
    projected: final ? null : Math.min(view.movesMax, view.movesLeft + view.movesPerDay)
  };
}

// ---------- joining ----------
// Clear a player's seat, ready for a new game. Their name, rating and record stay.
const SEAT_TABLES = ['crews', 'plot_blocks', 'myth_days', 'lore', 'expedition_runs', 'goal_claims', 'events', 'season_results', 'strikes', 'fallen'];
export function resetSeat(db, playerId) {
  for (const t of SEAT_TABLES) db.prepare(`DELETE FROM ${t} WHERE player_id = ?`).run(playerId);
  db.prepare('DELETE FROM raids WHERE attacker_id = ? OR defender_id = ?').run(playerId, playerId);
  db.prepare(`UPDATE players SET house = NULL, plot_x = NULL, plot_y = NULL, food = 30, stone = 20, timber = 15, ore = 0, villagers = 3,
    fortify = 0, moves_day = NULL, moves_used = 0, moves_banked = 3, hauled = 0, secrets = 0, disasters_seen = 0, floods_seen = 0,
    party_day = NULL, streak = 0, streak_day = NULL, walls_moved = 1, peaceful = 0, board_id = NULL, bot_day = NULL,
    hungry = 0, trade_day = NULL, catapult_wrecked = 0 WHERE id = ?`).run(playerId);
}

// Your island settlement is yours to come back to: joining a game puts it away, whole, and leaving the game gives it
// back. The island's clock kept running meanwhile, so your crews' work and any disasters are caught up when you return.
const ISLAND_COLS = ['name', 'house', 'plot_x', 'plot_y', 'food', 'stone', 'timber', 'ore', 'villagers', 'fortify', 'moves_day', 'moves_used',
  'settled_at', 'tutorial_step', 'peaceful', 'disasters_seen', 'secrets', 'hauled', 'floods_seen', 'party_day', 'streak', 'streak_day',
  'walls_moved', 'moves_banked', 'hungry', 'trade_day', 'catapult_wrecked'];
export function saveIsland(db, playerId, real = Date.now()) {
  const p = game.getPlayer(db, playerId);
  if (!p || p.board_id || !p.house) return false; // only a settlement on the island is put away
  const data = { player: Object.fromEntries(ISLAND_COLS.map((c) => [c, p[c]])), rows: {} };
  for (const t of SEAT_TABLES) data.rows[t] = db.prepare(`SELECT * FROM ${t} WHERE player_id = ?`).all(playerId);
  data.rows.raids = db.prepare('SELECT * FROM raids WHERE attacker_id = ? OR defender_id = ?').all(playerId, playerId);
  db.prepare('INSERT OR REPLACE INTO island_saves (player_id, saved_at, data) VALUES (?, ?, ?)').run(playerId, real, JSON.stringify(data));
  return true;
}
export function islandSaved(db, playerId) {
  const row = db.prepare('SELECT saved_at, data FROM island_saves WHERE player_id = ?').get(playerId);
  if (!row) return null;
  const { player, rows } = JSON.parse(row.data);
  return { name: player.name, house: player.house, savedAt: row.saved_at, buildings: rows.plot_blocks.length };
}
export function restoreIsland(db, playerId) {
  const row = db.prepare('SELECT data FROM island_saves WHERE player_id = ?').get(playerId);
  if (!row) return false;
  const { player, rows } = JSON.parse(row.data);
  resetSeat(db, playerId);
  // Someone may have settled on your spot while you were away: then you get the nearest free one in your House.
  const taken = db.prepare('SELECT id FROM players WHERE board_id IS NULL AND plot_x = ? AND plot_y = ? AND id != ?').get(player.plot_x, player.plot_y, playerId);
  if (taken) { const spot = game.findPlot(db, player.house, 0); if (spot) { player.plot_x = spot.x; player.plot_y = spot.y; } }
  db.prepare(`UPDATE players SET ${ISLAND_COLS.map((c) => `${c} = ?`).join(', ')}, board_id = NULL WHERE id = ?`).run(...ISLAND_COLS.map((c) => player[c] ?? null), playerId);
  for (const [t, list] of Object.entries(rows)) {
    for (const r of list) {
      const cols = Object.keys(r);
      db.prepare(`INSERT OR IGNORE INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => r[c]));
    }
  }
  db.prepare('DELETE FROM island_saves WHERE player_id = ?').run(playerId);
  return true;
}

// What the lobby shows: games waiting for players, by kind, with who is in each House.
export function lobby(db, playerId, real = Date.now()) {
  for(const b of db.prepare("SELECT * FROM boards WHERE status='open'").all()) tick(db,b,real);
  const me = game.getPlayer(db, playerId);
  const open = db.prepare(`SELECT * FROM boards WHERE status = 'open' AND id NOT IN (SELECT board FROM rooms) ORDER BY id`).all().map((b) => boardSummary(db, b, real));
  const mine = me && me.board_id ? boardSummary(db, get(db, me.board_id), real) : null;
  return { kinds: KINDS, open, mine, rating: me ? me.rating : 1000, games: me ? me.games : 0, wins: me ? me.wins : 0,
    onIsland: !!(me && me.house && !me.board_id), islandSaved: me ? islandSaved(db, me.id) : null };
}

export function boardSummary(db, b, real = Date.now()) {
  if (!b) return null;
  const seats = db.prepare('SELECT id, name, house, bot FROM players WHERE board_id = ? AND npc = 0').all(b.id);
  const cal = boardCalendar(b);
  const v = virtualNow(b, real);
  const day = b.starts_at ? Math.min(b.days, cal.seasonDay(game.gameDay(v))) : 0;
  return {
    code: db.prepare('SELECT code FROM rooms WHERE board=?').get(b.id)?.code,
    id: b.id, kind: b.kind, label: KINDS[b.kind]?.label || b.kind, name: b.name, status: b.status, seats: b.seats, perHouse: seatsPerHouse(b), createdBy: b.created_by,
    days: b.days, day, daySecs: b.day_secs, nextDawnIn: b.status === 'live' ? nextDawnIn(b, real) : null,
    startsIn: b.status === 'open' ? Math.max(0, b.created_at + waitTime(db,b) - real) : null,
    players: seats.map((s) => ({ id: s.id, name: s.name, house: s.house, bot: !!s.bot, level: s.bot ? bots.LEVELS[s.bot_level ?? 1] : undefined })),
    results: b.results ? JSON.parse(b.results) : null,
  };
}

const NAMES = ['The Western Shore', 'Bay of Pillars', 'The Red Coast', 'Isle of Ash', 'The Sunken Steps', 'Harbour of Kings',
  'The Long Strand', 'Cape of Bulls', 'The Ninth Ring', 'Orichalcum Sound', 'The High Terraces', 'The Last Harbour'];

export function create(db, playerId, kind, real = Date.now(), privateGame = false) {
  const k = Object.hasOwn(KINDS, kind) && KINDS[kind] || fail('Pick a live or a slow game.');
  const me = game.getPlayer(db, playerId);
  if (me.board_id) { const b = get(db, me.board_id); if (b && b.status !== 'done') fail('Finish or leave your current game first.'); }
  const seed = Math.floor(rng(real % 2147483647)() * 1e9);
  const name = NAMES[seed % NAMES.length];
  const id = db.prepare(`INSERT INTO boards (kind, name, status, seats, days, every, day_secs, seed, created_by, created_at)
    VALUES (?, ?, 'open', ?, ?, ?, ?, ?, ?, ?)`).run(kind, name, k.seats, k.days, k.every, k.daySecs, seed, playerId, real).lastInsertRowid;
  if (privateGame) db.prepare('INSERT INTO rooms VALUES (?,?)').run(id,randomBytes(8).toString('hex'));
  return get(db, Number(id));
}

// Take a seat on a board that hasn't started, in a House with room.
export function join(db, playerId, boardId, house, name, real = Date.now(), code = '') {
  const room = db.prepare('SELECT code FROM rooms WHERE board=?').get(Number(boardId));
  if (room && room.code !== code) fail('Use the full invitation code for this game.');
  const b = get(db, boardId) || fail('No such game.');
  if (b.status !== 'open') fail('That game has already started. Pick another, or start a new one.');
  if (!HOUSES.some((h) => h.id === house)) fail('Pick a House.');
  const me = game.getPlayer(db, playerId);
  if (me.board_id === b.id) fail('You are already in this game.');
  if (me.board_id) { const cur = get(db, me.board_id); if (cur && cur.status === 'live') fail('Finish or leave your current game first.'); }
  const inHouse = db.prepare('SELECT COUNT(*) AS n FROM players WHERE board_id = ? AND house = ? AND npc = 0').get(b.id, house).n;
  if (inHouse >= seatsPerHouse(b)) fail('That House is full in this game. Pick another.');
  saveIsland(db, playerId, real);
  resetSeat(db, playerId);
  db.prepare('UPDATE players SET board_id = ? WHERE id = ?').run(b.id, playerId);
  game.joinHouse(db, playerId, name || me.name, house, EPOCH);
  game.starterCrews(db, playerId, EPOCH);
  // Do not carry a half-finished task into a different settlement.
  if (tut.lessonsOf(me.tutorial_step)?.guided) {
    db.prepare('UPDATE players SET tutorial_step=? WHERE id=?').run(tut.SHORE,playerId);
  }
  tut.begin(db, playerId);
  if (b.day_secs < 3600 && me.tutorial_step > 0 && me.tutorial_step < tut.DONE) {
    db.prepare('UPDATE players SET tutorial_step = ? WHERE id = ?').run(tut.LIVE_BASE, playerId);
  }
  const full = db.prepare('SELECT COUNT(*) AS n FROM players WHERE board_id = ? AND npc = 0').get(b.id).n >= b.seats;
  if (full) start(db, b.id, real);
  return get(db, b.id);
}

// Quick play: the open game of that kind with the most players and room in a House, or a new one.
export function quickPlay(db, playerId, kind, house, name, real = Date.now()) {
  const boards = db.prepare(`SELECT * FROM boards WHERE status = 'open' AND id NOT IN (SELECT board FROM rooms) AND kind = ? ORDER BY id`).all(kind);
  const withRoom = boards.map((b) => ({ b, n: people(db, b.id).length, room: HOUSES.filter((h) => db.prepare('SELECT COUNT(*) AS n FROM players WHERE board_id = ? AND house = ? AND npc = 0').get(b.id, h.id).n < seatsPerHouse(b)).map((h) => h.id) }))
    .filter((x) => x.room.length).sort((a, c) => c.n - a.n);
  const pick = withRoom.find(x=>x.room.includes(house));
  if (pick) return join(db, playerId, pick.b.id, house, name, real);
  const b = create(db, playerId, kind, real);
  return join(db, playerId, b.id, house, name, real);
}

// Leave a game. Before it starts, simply leave; during it, give up your seat (it counts as last place);
// after it ends, go back to the lobby.
export function leave(db, playerId, real = Date.now()) {
  const me = game.getPlayer(db, playerId);
  if (!me.board_id && !me.house) return null;
  const b = get(db, me.board_id);
  if(b) {
    db.prepare('DELETE FROM diplomacy WHERE board=? AND (sender=? OR receiver=?)').run(b.id,playerId,playerId);
    db.prepare('DELETE FROM civilizations WHERE pid=? AND board=?').run(playerId,b.id);
  }
  if (b && b.status === 'live') {
    db.prepare('UPDATE players SET games = games + 1 WHERE id = ?').run(playerId);
  }
  resetSeat(db, playerId);
  // Someone who learned in a live game has played a whole one: the island won't teach them from the start again.
  if (!restoreIsland(db, playerId) && game.getPlayer(db, playerId).tutorial_step >= tut.LIVE_BASE) {
    tut.skip(db, playerId);
  }
  if (b && b.status === 'open' && !people(db, b.id).some((p) => !p.bot)) db.prepare('DELETE FROM boards WHERE id = ?').run(b.id);
  return null;
}

// ---------- running a board ----------
// Start: computer-run players fill the empty seats, the Priesthood builds its strongholds, and the clock begins.
export function start(db, boardId, real = Date.now()) {
  const b = get(db, boardId);
  if (!b || b.status !== 'open') return b;
  let n = 0;
  for (const h of HOUSES) {
    const have = db.prepare('SELECT COUNT(*) AS n FROM players WHERE board_id = ? AND house = ? AND npc = 0').get(b.id, h.id).n;
    for (let i = have; i < seatsPerHouse(b); i++) bots.seat(db, b, h.id, n++, EPOCH);
  }
  priesthood.ensureStrongholds(db, EPOCH, b.id);
  db.prepare(`UPDATE boards SET status = 'live', starts_at = ? WHERE id = ?`).run(real, b.id);
  if(b.kind==='slow'){
    for(const bot of people(db,b.id).filter(p=>p.bot))enableWatch(db,bot,EPOCH);
  }
  return get(db, b.id);
}

// Keep a board moving: start it when it has waited long enough, let the computer-run players take their day,
// and end it when the Flood has come.
export function tick(db, b, real = Date.now()) {
  if (!b) return null;
  if (b.status === 'open') {
    const wait = waitTime(db,b);
    if (real - b.created_at >= wait && people(db, b.id).length) b = start(db, b.id, real);
    else return b;
  }
  if (b.status !== 'live') return b;
  const v = virtualNow(b, real);
  for (const p of db.prepare('SELECT * FROM players WHERE board_id = ? AND bot = 1').all(b.id)) bots.takeDay(db, p, v);
  if (v >= floodAt(b)) finish(db, b.id, real);
  return get(db, b.id);
}

export function tickAll(db, real = Date.now()) {
  for (const b of db.prepare(`SELECT * FROM boards WHERE status IN ('open', 'live')`).all()) tick(db, b, real);
}

// The Flood has come: every settlement is struck, then ranked by how it came through. Ratings move.
export function finish(db, boardId, real = Date.now()) {
  const b = get(db, boardId);
  if (!b || b.status !== 'live') return b;
  const after = floodAt(b) + 30000;
  const seats = people(db, b.id);
  for (const p of seats) game.settle(db, p.id, after);
  const rows = seats.map((p) => {
    const r = db.prepare('SELECT score, tier FROM season_results WHERE player_id = ? ORDER BY season DESC LIMIT 1').get(p.id) || { score: 0, tier: 'lost' };
    const fresh = game.getPlayer(db, p.id);
    return { id: p.id, name: p.name, house: p.house, bot: !!p.bot, level: p.bot ? bots.LEVELS[p.bot_level ?? 1] : undefined, score: r.score, tier: r.tier, hauled: fresh.hauled, rating: p.rating };
  }).sort((a, c) => season.tierRank(c.tier) - season.tierRank(a.tier) || c.score - a.score || c.hauled - a.hauled);
  rows.forEach((r, i) => { r.place = i + 1; });
  // Ratings: every pair of players is a match, the better score winning. Computer-run players stay at their rating.
  const K = 32 / Math.max(1, rows.length - 1);
  for (const r of rows) {
    if (r.bot) { r.after = r.rating; continue; }
    let d = 0;
    for (const o of rows) {
      if (o === r) continue;
      const expect = 1 / (1 + 10 ** ((o.rating - r.rating) / 400));
      const got = r.place < o.place ? 1 : 0; // placed by how they came through, then by points
      d += K * (got - expect);
    }
    r.after = Math.round(r.rating + d);
  }
  for (const r of rows) {
    db.prepare(`INSERT OR REPLACE INTO board_results (board_id, player_id, place, score, tier, rating_before, rating_after, at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(b.id, r.id, r.place, r.score, r.tier, r.rating, r.after, real);
    if (!r.bot) db.prepare('UPDATE players SET rating = ?, games = games + 1, wins = wins + ? WHERE id = ?').run(r.after, r.place === 1 ? 1 : 0, r.id);
  }
  const houses = HOUSES.map((h) => {
    const mine = rows.filter((r) => r.house === h.id);
    return { house: h.id, name: h.name, avg: mine.length ? Math.round(mine.reduce((a, r) => a + r.score, 0) / mine.length) : 0 };
  }).sort((a, c) => c.avg - a.avg);
  const results = { players: rows.map(({ id, name, house, bot, level, score, tier, place, rating, after }) => ({ id, name, house, bot, level, score, tier, place, rating, after })), houses };
  db.prepare(`UPDATE boards SET status = 'done', ended_at = ?, results = ? WHERE id = ?`).run(real, JSON.stringify(results), b.id);
  return get(db, b.id);
}

// The best players across every finished game.
export function leaderboard(db, limit = 50) {
  return db.prepare(`SELECT id, name, rating, games, wins FROM players WHERE npc = 0 AND bot = 0 AND games > 0
    ORDER BY rating DESC, wins DESC, games DESC LIMIT ?`).all(limit);
}

// A player's past games.
export function history(db, playerId, limit = 10) {
  return db.prepare(`SELECT r.board_id AS id, b.name, b.kind, r.place, r.score, r.tier, r.rating_before, r.rating_after, r.at,
    (SELECT COUNT(*) FROM board_results x WHERE x.board_id = r.board_id) AS players
    FROM board_results r JOIN boards b ON b.id = r.board_id WHERE r.player_id = ? ORDER BY r.at DESC LIMIT ?`).all(playerId, limit);
}

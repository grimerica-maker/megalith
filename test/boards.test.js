// Boards: games that players join and play out to the Flood, with computer-run players in the empty seats.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as season from '../server/season.js';
import { openDb } from '../server/db.js';
import * as auth from '../server/auth.js';
import * as game from '../server/game.js';
import * as boards from '../server/boards.js';
import * as raid from '../server/raid.js';
import * as chat from '../server/chat.js';

const mk = (db, e) => { const l = auth.createLoginLink(db, e, 'http://x'); return auth.redeemLoginToken(db, new URL(l).searchParams.get('token')).playerId; };
const T0 = Date.parse('2026-12-11T20:00:00Z');

test('a live board: join, wait, computer-run players fill the seats, the clock runs fast, the Flood ends it', () => {
  const db = openDb(':memory:');
  const a = mk(db, 'a@x.com'), c = mk(db, 'c@x.com');
  let b = boards.create(db, a, 'live', T0);
  boards.join(db, a, b.id, 'atlas', 'Ann', T0);
  assert.throws(() => boards.join(db, a, b.id, 'atlas', 'Ann', T0), /already in this game/);
  boards.quickPlay(db, c, 'live', 'atlas', 'Cal', T0 + 1000);
  assert.equal(game.getPlayer(db, c).board_id, b.id, 'quick play finds the open game');
  assert.equal(game.getPlayer(db, c).house, 'atlas');
  const d = mk(db, 'd@x.com');
  assert.throws(() => boards.join(db, d, b.id, 'atlas', 'Dee', T0), /House is full/);
  // Before it starts, its clock stands at the first dawn.
  assert.equal(boards.nowFor(db, game.getPlayer(db, a), T0 + 5000), boards.EPOCH);
  b = boards.tick(db, boards.get(db, b.id), T0 + 30000);
  assert.equal(b.status, 'open', 'still waiting for players');
  b = boards.tick(db, boards.get(db, b.id), T0 + boards.LIVE_WAIT_MS + 1);
  assert.equal(b.status, 'live');
  const seats = db.prepare('SELECT * FROM players WHERE board_id = ? AND npc = 0').all(b.id);
  assert.equal(seats.length, 8); assert.equal(seats.filter((p) => p.bot).length, 6);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM players WHERE board_id = ? AND npc = 1').get(b.id).n, 4, 'its own Priesthood');
  // 75 real seconds is a day.
  const start = b.starts_at;
  const day = (real) => game.gameDay(boards.nowFor(db, game.getPlayer(db, a), real));
  assert.notEqual(day(start + 74000), day(start + 76000));
  assert.ok(boards.nextDawnIn(b, start + 10000) <= 65000 && boards.nextDawnIn(b, start + 10000) > 60000);
  // The computer-run players take their days.
  boards.tick(db, b, start + 76000 * 3);
  const bot = seats.find((p) => p.bot);
  assert.ok(game.getPlayer(db, bot.id).bot_day, 'bots have played');
  // About 35 minutes later the Flood comes and the game ends, with places and ratings.
  for (let t = start; t <= start + 36 * 60000; t += 20000) boards.tick(db, boards.get(db, b.id), t);
  b = boards.get(db, b.id);
  assert.equal(b.status, 'done');
  const res = JSON.parse(b.results);
  assert.equal(res.players.length, 8);
  assert.deepEqual(res.players.map((p) => p.place), [1, 2, 3, 4, 5, 6, 7, 8]);
  // Placed by how they came through the Flood, then by points.
  const rank = (p) => season.tierRank(p.tier);
  assert.ok(res.players.every((p, i) => i === 0 || rank(res.players[i - 1]) > rank(p) || (rank(res.players[i - 1]) === rank(p) && res.players[i - 1].score >= p.score)));
  const ann = game.getPlayer(db, a);
  assert.equal(ann.games, 1);
  assert.notEqual(ann.rating, 1000, 'rating moved');
  assert.equal(boards.leaderboard(db).length, 2);
  assert.equal(boards.history(db, a)[0].players, 8);
  // Back to the lobby: the seat is cleared, the record stays.
  boards.leave(db, a);
  const fresh = game.getPlayer(db, a);
  assert.equal(fresh.board_id, null); assert.equal(fresh.house, null); assert.equal(fresh.games, 1);
  assert.equal(game.cellsOf(db, a).length, 0);
});

test('boards are separate: the map, raids and chat only reach players in the same game', () => {
  const db = openDb(':memory:');
  const a = mk(db, 'a@x.com'), c = mk(db, 'c@x.com');
  const b1 = boards.create(db, a, 'live', T0); boards.join(db, a, b1.id, 'atlas', 'Ann', T0);
  const b2 = boards.create(db, c, 'live', T0); boards.join(db, c, b2.id, 'gadeirus', 'Cal', T0);
  boards.start(db, b1.id, T0 + 1000); boards.start(db, b2.id, T0 + 1000);
  const w1 = game.worldView(db, boards.EPOCH, b1.id);
  assert.ok(w1.plots.some((p) => p.id === a) && !w1.plots.some((p) => p.id === c));
  assert.equal(w1.plots.filter((p) => p.npc).length, 4);
  const pa = game.getPlayer(db, a), pc = game.getPlayer(db, c);
  assert.match(raid.raidCheck(db, pa, pc, boards.EPOCH + 3 * 86400000), /another game/);
  chat.post(db, a, 'hello Atlas', T0 + 5000);
  assert.equal(chat.list(db, 'atlas', 60, b1.id).length, 1);
  assert.equal(chat.list(db, 'atlas', 60, 0).length, 0, 'not on the island');
  assert.equal(chat.list(db, 'atlas', 60, b2.id).length, 0);
  // Two players can share a plot square on different boards.
  assert.ok(pa.plot_x != null && pc.plot_x != null);
});

test('leaving: an open game you leave alone disappears; leaving mid-game counts as a game played', () => {
  const db = openDb(':memory:');
  const a = mk(db, 'a@x.com');
  const b = boards.create(db, a, 'live', T0); boards.join(db, a, b.id, 'atlas', 'Ann', T0);
  boards.leave(db, a);
  assert.equal(boards.get(db, b.id), undefined);
  const b2 = boards.create(db, a, 'live', T0); boards.join(db, a, b2.id, 'azaes', 'Ann', T0);
  boards.start(db, b2.id, T0);
  assert.throws(() => boards.create(db, a, 'live', T0), /Finish or leave/);
  boards.leave(db, a);
  assert.equal(game.getPlayer(db, a).games, 1);
  assert.equal(game.getPlayer(db, a).board_id, null);
});

test('your island settlement is put away when you join a game and given back when you leave it', () => {
  const db = openDb(':memory:');
  const a = mk(db, 'islander@example.com');
  game.joinHouse(db, a, 'Islander', 'mneseus', T0);
  db.prepare('UPDATE players SET stone = 120, timber = 90, villagers = 7 WHERE id = ?').run(a);
  game.placeBlock(db, a, 3, 0, 'home', T0);
  game.placeBlock(db, a, 4, 0, 'granary', T0);
  db.prepare('INSERT INTO lore (player_id, key, at) VALUES (?, ?, ?)').run(a, 'exp:drowned-temple', T0);
  const before = game.playerView(db, a, T0);
  const b = boards.create(db, a, 'live', T0);
  boards.join(db, a, b.id, 'atlas', 'Gamer', T0);
  const inGame = game.getPlayer(db, a);
  assert.equal(inGame.house, 'atlas'); assert.equal(inGame.name, 'Gamer');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM plot_blocks WHERE player_id = ?').get(a).n, 1, 'a fresh plot in the game: only the banner');
  assert.ok(boards.lobby(db, a, T0).islandSaved, 'the lobby knows the island is waiting');
  boards.start(db, b.id, T0);
  boards.leave(db, a, T0 + 60000);
  const back = game.getPlayer(db, a);
  assert.equal(back.board_id, null); assert.equal(back.house, 'mneseus'); assert.equal(back.name, 'Islander');
  assert.equal(back.villagers, 7);
  assert.deepEqual([back.plot_x, back.plot_y], [before.plot?.x ?? back.plot_x, before.plot?.y ?? back.plot_y]);
  const kinds = db.prepare('SELECT kind FROM plot_blocks WHERE player_id = ? ORDER BY bx').all(a).map((r) => r.kind);
  assert.ok(kinds.includes('home') && kinds.includes('granary') && kinds.includes('banner'), kinds.join());
  assert.ok(db.prepare('SELECT 1 FROM lore WHERE player_id = ? AND key = ?').get(a, 'exp:drowned-temple'), 'and what you had learned');
  assert.equal(boards.lobby(db, a, T0 + 60000).islandSaved, null);
  assert.ok(game.playerView(db, a, T0 + 60000).resources.stone >= 100, 'stores come back too');
});
